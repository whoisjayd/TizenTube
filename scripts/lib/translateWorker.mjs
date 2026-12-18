// Backend for the maintainer's own Cloudflare Worker (a Google Translate proxy, https://gt.wru.workers.dev by default).
//   GET/POST /translate  { sl, tl, q: string | string[] }   up to 50 strings per request
// The worker is the only translator. A string it cannot translate is retried alone, and a language that still fails keeps its
// previous file, so the next run picks it up.
//   TRANSLATE_WORKER_URL  base URL (default https://gt.wru.workers.dev)
//   GT_SECRET             sent as X-GT-Key when the worker is locked
// Our language codes that Google spells differently.
export const GOOGLE_CODES = { zh: 'zh-CN', zt: 'zh-TW', pb: 'pt', nb: 'no' };
export const googleCode = (code) => GOOGLE_CODES[code] || code;

export const DEFAULT_WORKER_URL = 'https://gt.wru.workers.dev';
// Strings per request. 10 stays inside Cloudflare's 50 subrequests per invocation; TRANSLATE_BATCH overrides it (max 50).
export const MAX_BATCH = 10;
export const USER_AGENT = 'tube-translate-ci (+https://github.com/whoisjayd/TizenTube)';

// A single result is { output: { translated } }; a batch may come back as an array under output/results/translations whose
// items are strings or objects like the single result. Anything else is "unknown shape" and the caller goes one by one.
export function extractTexts(body, expected) {
    const pick = (item) => {
        if (typeof item === 'string') return item;
        if (item && typeof item === 'object') {
            if (typeof item.translated === 'string') return item.translated;
            if (item.output && typeof item.output.translated === 'string') return item.output.translated;
        }
        return undefined;
    };
    if (!body || typeof body !== 'object') return null;
    const candidates = [body.output, body.results, body.translations, body.data, body.items, body.output && body.output.translated];
    for (const candidate of candidates) {
        if (Array.isArray(candidate) && candidate.length === expected) {
            const texts = candidate.map(pick);
            if (texts.every((text) => typeof text === 'string' && text.trim())) return texts;
        }
    }
    if (expected === 1) {
        const single = pick(body.output || body);
        if (typeof single === 'string' && single.trim()) return [single];
    }
    return null;
}

// Batch answer from the worker: { ok, results: [{ index, ok, output: { translated } }] }. One entry per input, in order; an entry
// can fail on its own (ok: false), so the result has `undefined` there and only that string is asked for again.
// Returns null when the answer is not in a shape we know.
export function extractBatch(body, expected) {
    if (!body || typeof body !== 'object' || !Array.isArray(body.results) || body.results.length !== expected) return null;
    return body.results.map((item) => {
        if (item && item.ok === false) return undefined;
        const text =
            typeof item === 'string'
                ? item
                : item && item.output && item.output.translated !== undefined
                  ? item.output.translated
                  : item && item.translated;
        return typeof text === 'string' && text.trim() ? text : undefined;
    });
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function workerBackend(options) {
    const o = options || {};
    const fetchFn = o.fetchFn || fetch;
    const wait = o.sleep || sleep;
    const base = (o.url || process.env.TRANSLATE_WORKER_URL || DEFAULT_WORKER_URL).replace(/\/+$/, '');
    const key = o.key !== undefined ? o.key : process.env.GT_SECRET;
    const spacing = o.spacingMs === undefined ? 300 : o.spacingMs;
    const retries = o.retries === undefined ? 3 : o.retries;
    const batchSize = Math.max(1, Math.min(50, o.batchSize || parseInt(process.env.TRANSLATE_BATCH, 10) || MAX_BATCH));
    const log = o.log || (() => {});
    let batchWorks = true; // turned off for the run if the worker's batch answer cannot be understood
    let last = 0;

    const headers = () => {
        const h = { 'User-Agent': USER_AGENT, 'Content-Type': 'application/json' };
        if (key) h['X-GT-Key'] = key;
        return h;
    };

    const timeoutMs = o.timeoutMs || 60000; // the worker occasionally takes 20 s or more for a string

    async function send(url, init) {
        for (let attempt = 0; ; attempt++) {
            const gap = last + spacing - Date.now();
            if (gap > 0) await wait(gap);
            last = Date.now();
            let response;
            try {
                response = await fetchFn(
                    url,
                    typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? { ...init, signal: AbortSignal.timeout(timeoutMs) } : init
                );
            } catch (err) {
                if (attempt >= retries) throw err;
                await wait(1000 * Math.pow(2, attempt));
                continue;
            }
            if (response.ok) return response.json();
            const retryable = response.status === 429 || response.status >= 500;
            if (!retryable || attempt >= retries) throw new Error(`worker HTTP ${response.status}`);
            await wait(1000 * Math.pow(2, attempt));
        }
    }

    async function viaBatch(code, texts) {
        const body = await send(`${base}/translate`, {
            method: 'POST',
            headers: headers(),
            body: JSON.stringify({ sl: 'en', tl: googleCode(code), q: texts }),
        });
        if (body && body.ok === false) throw new Error(`worker error: ${body.error || 'unknown'}`);
        return extractBatch(body, texts.length) || extractTexts(body, texts.length);
    }

    async function viaSingle(code, text) {
        const url = `${base}/translate?sl=en&tl=${encodeURIComponent(googleCode(code))}&q=${encodeURIComponent(text)}`;
        const body = await send(url, { headers: headers() });
        if (body && body.ok === false) throw new Error(`worker error: ${body.error || 'unknown'}`);
        const texts = extractTexts(body, 1);
        if (!texts) throw new Error('worker reply not understood');
        return texts[0];
    }

    return async function translate(code, texts) {
        const out = new Array(texts.length);
        for (let start = 0; start < texts.length; start += batchSize) {
            const slice = texts.slice(start, start + batchSize);
            let results = null;
            if (batchWorks) {
                results = await viaBatch(code, slice);
                if (!results) {
                    batchWorks = false;
                    log('worker batch reply not understood; translating one string at a time');
                }
            }
            if (!results) {
                results = [];
                for (const text of slice) results.push(await viaSingle(code, text));
            } else {
                // Entries the worker could not translate are retried one at a time.
                for (let i = 0; i < results.length; i++) if (results[i] === undefined) results[i] = await viaSingle(code, slice[i]);
            }
            results.forEach((text, i) => {
                out[start + i] = text;
            });
        }
        return out;
    };
}
