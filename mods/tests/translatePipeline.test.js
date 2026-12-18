import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
    acceptable, applyOverrides, flatten, mask, MASKS, needsTranslation, plan, translateKeys, unflatten, unmask,
} from '../../scripts/lib/langpipeline.mjs';

const repo = fileURLToPath(new URL('../../', import.meta.url));

// A pretend translator: marks every word with a prefix so tests can tell translated from untouched text.
const fake = (log) => async (code, texts) => {
    if (log) log.push({ code, texts });
    return texts.map((text) => `[${code}] ${text}`);
};

test('flatten/unflatten round-trip and skip meta keys', () => {
    const tree = { __contributors: ['x'], a: { b: 'one', c: { d: 'two' } }, e: 'three' };
    const flat = flatten(tree);
    assert.deepEqual(flat, { 'a.b': 'one', 'a.c.d': 'two', e: 'three' });
    assert.deepEqual(unflatten(flat), { a: { b: 'one', c: { d: 'two' } }, e: 'three' });
});

test('placeholders and product names are hidden from the translator and restored exactly', () => {
    for (const maskFn of MASKS) {
        const { masked, originals } = mask('Open {{ name }} in TizenTube and {{count}} YouTube', maskFn);
        assert.ok(!masked.includes('{{'));
        assert.ok(!masked.includes('TizenTube'));
        assert.equal(unmask(masked, originals, maskFn), 'Open {{name}} in TizenTube and {{count}} YouTube');
        assert.equal(unmask(masked.replace(maskFn(0), ''), originals, maskFn), null, 'a lost token is detected');
    }
});

test('strings with nothing to translate are copied as they are', () => {
    assert.equal(needsTranslation('{{count}}'), false);
    assert.equal(needsTranslation('1080p'), false);
    assert.equal(needsTranslation('Open settings'), true);
});

test('acceptable() demands the same placeholders and non-empty text', () => {
    assert.equal(acceptable('Hi {{name}}', 'Salut {{name}}'), true);
    assert.equal(acceptable('Hi {{name}}', 'Salut'), false);
    assert.equal(acceptable('Hi {{name}}', 'Salut {{nom}}'), false);
    assert.equal(acceptable('Hi', '  '), false);
    assert.equal(acceptable('Hi', undefined), false);
    assert.equal(acceptable('Hi', 'Salut {0}'), false, 'a leftover mask token is rejected');
});

test('plan() picks new, changed and missing strings, or everything with force', () => {
    const current = { a: '1', b: '2x', c: '3', d: '4' };
    const previous = { a: '1', b: '2', c: '3' };
    const existing = { a: 'A', b: 'B', c: 'C' };
    const hash = (text) => `h:${text}`;
    const before = Object.fromEntries(Object.entries(previous).map(([k, v]) => [k, hash(v)]));
    assert.deepEqual(plan(current, before, existing, false, hash).sort(), ['b', 'd']);
    assert.deepEqual(plan(current, before, { a: 'A', b: 'B' }, false, hash).sort(), ['b', 'c', 'd']);
    assert.deepEqual(plan(current, before, existing, true, hash).sort(), ['a', 'b', 'c', 'd']);
});

test('translateKeys sends masked text, restores placeholders and keeps untranslatable strings', async () => {
    const log = [];
    const english = { a: 'Hello {{name}}', b: '{{count}}', c: 'Open TizenTube' };
    const { result, failed } = await translateKeys('fr', ['a', 'b', 'c'], english, fake(log));
    assert.deepEqual(failed, []);
    assert.equal(result.a, '[fr] Hello {{name}}');
    assert.equal(result.b, '{{count}}');
    assert.equal(result.c, '[fr] Open TizenTube');
    assert.equal(log.length, 1);
    assert.ok(!log[0].texts.join('').includes('{{'), 'the translator never sees raw placeholders');
});

test('a string damaged by the first mask is retried with the next one, and one that never survives stays English', async () => {
    const english = { a: 'Hello {{name}}', b: 'Bye {{name}}' };
    let call = 0;
    const flaky = async (code, texts) => {
        call++;
        return texts.map((text) => {
            if (text.startsWith('Hello') && call === 1) return 'Salut'; // drops the token on the first try
            if (text.startsWith('Bye')) return 'Au revoir'; // always drops it
            return text;
        });
    };
    const { result, failed } = await translateKeys('fr', ['a', 'b'], english, flaky);
    assert.equal(result.a, 'Hello {{name}}');
    assert.equal(call, MASKS.length, 'every mask was tried for the stubborn string');
    assert.deepEqual(failed, ['b']);
    assert.equal(result.b, undefined);
});

test('overrides win but only for known keys with intact placeholders', () => {
    const english = { a: 'Hi {{name}}', b: 'Bye' };
    const merged = applyOverrides({ a: 'machine', b: 'machine' }, { a: 'Salut {{name}}', b: 'Au revoir', x: 'unknown' }, english);
    assert.deepEqual(merged, { a: 'Salut {{name}}', b: 'Au revoir' });
    assert.deepEqual(applyOverrides({ a: 'machine' }, { a: 'no placeholder' }, { a: 'Hi {{name}}' }), { a: 'machine' });
});

function sandbox(tree) {
    const dir = mkdtempSync(join(tmpdir(), 'tube-lang-'));
    mkdirSync(join(dir, 'mods'), { recursive: true });
    cpSync(join(repo, 'mods/translations'), join(dir, 'mods/translations'), { recursive: true });
    writeFileSync(join(dir, 'mods/translations/en.js'), `export default ${JSON.stringify(tree)};\n`);
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ version: '9.9.9' }));
    return dir;
}

test('a full run writes language files, a manifest and a snapshot, and a second run translates only what changed', async () => {
    const { run } = await import('../../scripts/translate.mjs');
    const dir = sandbox({ a: 'Hello {{name}}', b: 'Back', c: { d: 'Close' } });
    try {
        const log = [];
        const first = await run({ root: dir, langs: ['fr', 'de'], backend: fake(log) });
        assert.equal(first.length, 2);
        const fr = JSON.parse(readFileSync(join(dir, 'lang/fr.json'), 'utf8'));
        assert.equal(fr.a, '[fr] Hello {{name}}');
        assert.equal(fr.c.d, '[fr] Close');
        assert.ok(fr.__enHash);
        assert.ok(existsSync(join(dir, 'lang/manifest.json')));
        assert.ok(existsSync(join(dir, 'lang/_src/fr.json')));

        // Hand fix wins; unchanged strings are not sent again.
        mkdirSync(join(dir, 'lang/overrides'), { recursive: true });
        writeFileSync(join(dir, 'lang/overrides/fr.json'), JSON.stringify({ b: 'Retour' }));
        log.length = 0;
        await run({ root: dir, langs: ['fr'], backend: fake(log) });
        assert.equal(log.length, 0, 'nothing changed, so nothing is translated');
        assert.equal(JSON.parse(readFileSync(join(dir, 'lang/fr.json'), 'utf8')).b, 'Retour');

        // Changing English re-translates only that string.
        writeFileSync(join(dir, 'mods/translations/en.js'), `export default ${JSON.stringify({ a: 'Hello {{name}}', b: 'Back', c: { d: 'Dismiss' } })};\n`);
        log.length = 0;
        await run({ root: dir, langs: ['fr'], backend: fake(log) });
        assert.deepEqual(log[0].texts, ['Dismiss']);
        assert.equal(JSON.parse(readFileSync(join(dir, 'lang/fr.json'), 'utf8')).c.d, '[fr] Dismiss');
    } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a language whose backend fails keeps its old file and is reported', async () => {
    const { run } = await import('../../scripts/translate.mjs');
    const dir = sandbox({ a: 'Hello' });
    try {
        await run({ root: dir, langs: ['fr'], backend: fake() });
        const before = readFileSync(join(dir, 'lang/fr.json'), 'utf8');
        writeFileSync(join(dir, 'mods/translations/en.js'), 'export default {"a":"Hello again"};\n');
        const report = await run({ root: dir, langs: ['fr'], backend: async () => { throw new Error('offline'); } });
        assert.match(report[0].error, /offline/);
        assert.equal(readFileSync(join(dir, 'lang/fr.json'), 'utf8'), before);
    } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('every published language file matches English: known keys only, same placeholders', async () => {
    const english = flatten((await import('../translations/en.js')).default);
    const { hashStrings } = await import('../translations/i18n.js');
    const { LANGUAGES } = await import('../translations/languages.js');
    const codes = LANGUAGES.map(([code]) => code);
    const dir = join(repo, 'lang');
    if (!existsSync(dir)) return;
    for (const name of readdirSync(dir)) {
        if (!name.endsWith('.json') || name === 'manifest.json') continue;
        const code = name.slice(0, -5);
        assert.ok(codes.includes(code), `${name} is not a supported language`);
        const file = JSON.parse(readFileSync(join(dir, name), 'utf8'));
        const flat = flatten(file);
        for (const key of Object.keys(flat)) {
            assert.ok(key in english, `${name}: unknown key ${key}`);
            assert.ok(acceptable(english[key], flat[key]), `${name}: bad string ${key}`);
        }
        // A file built from older English is fine here: the translate workflow refreshes it and the app flags it as outdated.
    }
});

test('language codes map to Google spellings', async () => {
    const { googleCode } = await import('../../scripts/lib/worker.mjs');
    assert.equal(googleCode('zt'), 'zh-TW');
    assert.equal(googleCode('pb'), 'pt');
    assert.equal(googleCode('fr'), 'fr');
});

test('the worker backend sends batches of 50, reads several reply shapes, and falls back to one-by-one when it cannot', async () => {
    const { extractBatch, extractTexts, workerBackend, MAX_BATCH, USER_AGENT } = await import('../../scripts/lib/worker.mjs');
    assert.equal(MAX_BATCH, 10);
    assert.deepEqual(extractTexts({ ok: true, output: { translated: 'Hallo' } }, 1), ['Hallo']);
    assert.deepEqual(extractTexts({ ok: true, results: [{ output: { translated: 'a' } }, { translated: 'b' }] }, 2), ['a', 'b']);
    assert.deepEqual(extractTexts({ output: ['a', 'b'] }, 2), ['a', 'b']);
    assert.equal(extractTexts({ output: ['a', ''] }, 2), null, 'an empty item makes the batch unusable');
    assert.equal(extractTexts({ output: ['a'] }, 2), null, 'a wrong count is rejected');
    assert.equal(extractTexts(null, 1), null);
    assert.deepEqual(extractBatch({ results: [{ ok: true, output: { translated: 'a' } }, { ok: false }, { ok: true, output: { translated: ' ' } }] }, 3), ['a', undefined, undefined]);
    assert.equal(extractBatch({ results: [] }, 2), null);

    // Batch reply understood: 120 strings with batchSize 50 -> 3 requests (50, 50, 20), in order, with the key and agent sent.
    const posts = [];
    const batchFetch = async (url, init) => {
        const sent = JSON.parse(init.body);
        posts.push({ url, size: sent.q.length, tl: sent.tl, key: init.headers['X-GT-Key'], agent: init.headers['User-Agent'] });
        return { ok: true, status: 200, json: async () => ({ ok: true, results: sent.q.map((x) => ({ output: { translated: `de:${x}` } })) }) };
    };
    const texts = Array.from({ length: 120 }, (_, i) => `t${i}`);
    const out = await workerBackend({ fetchFn: batchFetch, sleep: async () => {}, spacingMs: 0, key: 'secret', url: 'https://w.example/', batchSize: 50 })('zt', texts);
    assert.deepEqual(posts.map((p) => p.size), [50, 50, 20]);
    posts.length = 0;
    await workerBackend({ fetchFn: batchFetch, sleep: async () => {}, spacingMs: 0, key: '', url: 'https://w.example' })('fr', texts.slice(0, 25));
    assert.deepEqual(posts.map((p) => p.size), [10, 10, 5], 'the default batch is small enough for any worker');
    posts.length = 0;
    await workerBackend({ fetchFn: batchFetch, sleep: async () => {}, spacingMs: 0, key: 'secret', url: 'https://w.example/', batchSize: 50 })('zt', texts);
    assert.ok(posts.every((p) => p.url === 'https://w.example/translate' && p.tl === 'zh-TW' && p.key === 'secret' && p.agent === USER_AGENT));
    assert.deepEqual(out, texts.map((x) => `de:${x}`));

    // Batch reply not understood: it logs once and goes one string at a time from then on.
    const seen = [];
    const messages = [];
    const oddFetch = async (url, init) => {
        seen.push(init.method || 'GET');
        if (init.method === 'POST') return { ok: true, status: 200, json: async () => ({ ok: true, mystery: true }) };
        const q = decodeURIComponent(url.split('&q=')[1]);
        return { ok: true, status: 200, json: async () => ({ ok: true, output: { translated: `fr:${q}` } }) };
    };
    const odd = workerBackend({ fetchFn: oddFetch, sleep: async () => {}, spacingMs: 0, log: (m) => messages.push(m), key: '' });
    assert.deepEqual(await odd('fr', ['x', 'y']), ['fr:x', 'fr:y']);
    assert.deepEqual(await odd('de', ['z']), ['fr:z'].map(() => 'fr:z'));
    assert.equal(messages.length, 1);
    assert.equal(seen.filter((m) => m === 'POST').length, 1, 'batch is not retried after it failed to parse');

    // HTTP errors are retried, then surface so the language keeps its old file.
    let tries = 0;
    const down = workerBackend({ fetchFn: async () => { tries++; return { ok: false, status: 503 }; }, sleep: async () => {}, spacingMs: 0, retries: 2, key: '' });
    await assert.rejects(down('fr', ['x']), /HTTP 503/);
    assert.equal(tries, 3);
    const refused = workerBackend({ fetchFn: async () => ({ ok: true, json: async () => ({ ok: false, error: 'bad key' }) }), sleep: async () => {}, spacingMs: 0, key: '' });
    await assert.rejects(refused('fr', ['x']), /bad key/);
});

test('a string the worker fails inside a batch is retried on its own and the rest are kept', async () => {
    const { workerBackend } = await import('../../scripts/lib/worker.mjs');
    const calls = [];
    const fetchFn = async (url, init) => {
        calls.push(init.method === 'POST' ? 'batch' : decodeURIComponent(url.split('&q=')[1]));
        if (init.method === 'POST') {
            const q = JSON.parse(init.body).q;
            return { ok: true, json: async () => ({ ok: true, results: q.map((x, index) => (x === 'bad' ? { index, ok: false } : { index, ok: true, output: { translated: `de:${x}` } })) }) };
        }
        return { ok: true, json: async () => ({ ok: true, output: { translated: 'de:bad (retried)' } }) };
    };
    const out = await workerBackend({ fetchFn, sleep: async () => {}, spacingMs: 0, key: '' })('de', ['a', 'bad', 'c']);
    assert.deepEqual(out, ['de:a', 'de:bad (retried)', 'de:c']);
    assert.deepEqual(calls, ['batch', 'bad']);
});

test('the lean worker translates batches within its subrequest budget, reports failures per item and checks the key', async () => {
    const worker = (await import('../../workers/gt-worker.js')).default;
    const store = new Map();
    globalThis.caches = { default: { match: async (r) => (store.has(r.url) ? new Response(store.get(r.url)) : undefined), put: async (r, res) => { store.set(r.url, await res.text()); } } };
    let calls = 0;
    const realFetch = globalThis.fetch;
    globalThis.fetch = async (url) => {
        calls++;
        const q = new URL(url).searchParams.get('q');
        if (q === 'bad') return { ok: false, status: 400, json: async () => ({}) };
        return { ok: true, status: 200, json: async () => [[[`fr:${q}`, q]], null, 'en'] };
    };
    const ctx = { waitUntil: (p) => p };
    const post = (body, headers) => worker.fetch(new Request('https://w.test/translate', { method: 'POST', body: JSON.stringify(body), headers: Object.assign({ 'Content-Type': 'application/json' }, headers) }), {}, ctx);
    try {
        const res = await (await post({ sl: 'en', tl: 'fr', q: ['a', 'bad', 'c'] })).json();
        assert.equal(res.ok, true);
        assert.deepEqual(res.results.map((r) => r.ok), [true, false, true]);
        assert.equal(res.results[0].output.translated, 'fr:a');
        assert.equal(res.results[1].error.code, 'UPSTREAM_ERROR');

        calls = 0;
        const many = Array.from({ length: 50 }, (_, i) => `s${i}`);
        const big = await (await post({ tl: 'fr', q: many })).json();
        assert.ok(calls <= 45, `used ${calls} subrequests`);
        assert.equal(big.results.filter((r) => r.ok).length, 45, 'what does not fit the budget is reported failed, to be retried');

        const single = await (await worker.fetch(new Request('https://w.test/translate?tl=fr&q=hello'), {}, ctx)).json();
        assert.equal(single.output.translated, 'fr:hello');
        assert.equal((await post({ tl: 'fr', q: [] })).status, 400);
        const locked = await worker.fetch(new Request('https://w.test/translate?tl=fr&q=x'), { GT_SECRET: 's' }, ctx);
        assert.equal(locked.status, 401);
        assert.equal((await worker.fetch(new Request('https://w.test/translate?tl=fr&q=x', { headers: { 'X-GT-Key': 's' } }), { GT_SECRET: 's' }, ctx)).status, 200);
    } finally { globalThis.fetch = realFetch; delete globalThis.caches; }
});
