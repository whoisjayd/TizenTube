/**
 * gt-worker (lean) — Cloudflare Worker, Google Translate proxy used by scripts/translate.mjs.
 *
 *   npx wrangler deploy workers/gt-worker.js --name gt-worker --compatibility-date 2024-05-01
 *
 * Why lean: Cloudflare allows 50 subrequests per invocation (free plan). One attempt per string, one retry, and a hard
 * budget keep a batch inside that limit, so a batch is fast instead of failing with "Too many subrequests".
 * Plain requests to Google's public endpoint, no disguises: if Google throttles, the string is reported as failed and
 * the build retries it later.
 *
 * Env (all optional): GT_SECRET (require X-GT-Key), GT_CACHE_TTL seconds (default 86400)
 *
 *   GET  /translate?sl=en&tl=fr&q=Hello            -> { ok, output: { translated } }
 *   POST /translate {sl,tl,q:["a","b"]}  (<=50)    -> { ok, results: [{ index, ok, output: { translated } | error }] }
 *   GET  /health
 */
const ENDPOINT = 'https://translate.googleapis.com/translate_a/single';
const MAX_BATCH = 50;
const MAX_TEXT = 5000;
const BUDGET = 45; // subrequests per invocation, under Cloudflare's 50
const CONCURRENCY = 6;
const TIMEOUT_MS = 8000;

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type, X-GT-Key' },
});
const fail = (code, message, status = 400) => json({ ok: false, error: { code, message } }, status);

async function upstream(sl, tl, text, budget) {
  const url = `${ENDPOINT}?${new URLSearchParams({ client: 'gtx', sl, tl, dt: 't', q: text })}`;
  let last = 'upstream error';
  for (let attempt = 0; attempt < 2; attempt++) {
    if (budget.left <= 0) throw new Error('subrequest budget used up');
    budget.left--;
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), cf: { cacheTtl: 0 } });
      if (res.ok) {
        const body = await res.json();
        if (!Array.isArray(body) || !Array.isArray(body[0])) throw new Error('unexpected reply');
        const translated = body[0].map((s) => (s && s[0]) || '').join('');
        if (!translated.trim()) throw new Error('empty translation');
        return { translated, detectedLanguage: typeof body[2] === 'string' ? body[2] : sl };
      }
      last = `HTTP ${res.status}`;
      if (res.status !== 429 && res.status < 500) break; // not worth a retry
    } catch (err) { last = String(err.message || err); }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(last);
}

async function one(sl, tl, text, ttl, ctx, budget) {
  const key = new Request(`https://gt-cache.local/${sl}/${tl}/${encodeURIComponent(text)}`);
  const hit = await caches.default.match(key);
  if (hit) return { ...(await hit.json()), cached: true };
  const out = await upstream(sl, tl, text, budget);
  ctx.waitUntil(caches.default.put(key, new Response(JSON.stringify(out), { headers: { 'Cache-Control': `public, max-age=${ttl}` } })));
  return out;
}

export default {
  async fetch(request, env, ctx) {
    if (request.method === 'OPTIONS') return json(null, 204);
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';
    if (path === '/health') return json({ ok: true, ts: Date.now() });
    if (env.GT_SECRET && (request.headers.get('X-GT-Key') || url.searchParams.get('key')) !== env.GT_SECRET) return fail('UNAUTHORIZED', 'Send X-GT-Key', 401);
    if (path !== '/translate') return fail('NOT_FOUND', 'Use /translate', 404);

    let sl = url.searchParams.get('sl') || 'auto', tl = url.searchParams.get('tl'), q = url.searchParams.get('q');
    if (request.method === 'POST') {
      try { const b = await request.json(); sl = b.sl || 'auto'; tl = b.tl; q = b.q; } catch { return fail('PARSE_ERROR', 'Body must be JSON'); }
    } else if (request.method !== 'GET') return fail('METHOD_NOT_ALLOWED', 'GET or POST', 405);
    if (!tl) return fail('MISSING_PARAM', 'tl is required');
    const batch = Array.isArray(q);
    const texts = batch ? q : [q];
    if (!texts.length || texts.length > MAX_BATCH) return fail('INVALID_PARAM', `1 to ${MAX_BATCH} texts`);
    if (texts.some((x) => typeof x !== 'string' || !x.trim() || x.length > MAX_TEXT)) return fail('INVALID_PARAM', `each text must be a non-empty string up to ${MAX_TEXT} characters`);

    const ttl = parseInt(env.GT_CACHE_TTL || '86400', 10);
    const budget = { left: BUDGET };
    const results = new Array(texts.length);
    let next = 0;
    const worker = async () => {
      while (next < texts.length) {
        const index = next++;
        try {
          const out = await one(sl, tl, texts[index], ttl, ctx, budget);
          results[index] = { index, ok: true, input: { text: texts[index], sl }, output: { tl, translated: out.translated, detectedLanguage: out.detectedLanguage } };
        } catch (err) {
          results[index] = { index, ok: false, error: { code: 'UPSTREAM_ERROR', message: String(err.message || err) } };
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, texts.length) }, worker));

    if (!batch) return results[0].ok ? json({ ok: true, input: results[0].input, output: results[0].output }) : json({ ok: false, error: results[0].error }, 502);
    return json({ ok: true, sl, tl, count: results.length, results });
  },
};
