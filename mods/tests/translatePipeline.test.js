import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
    acceptable,
    applyOverrides,
    flatten,
    mask,
    MASKS,
    needsTranslation,
    plan,
    translateKeys,
    unflatten,
    unmask,
} from '../../scripts/lib/translationPlan.mjs';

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
        writeFileSync(
            join(dir, 'mods/translations/en.js'),
            `export default ${JSON.stringify({ a: 'Hello {{name}}', b: 'Back', c: { d: 'Dismiss' } })};\n`
        );
        log.length = 0;
        await run({ root: dir, langs: ['fr'], backend: fake(log) });
        assert.deepEqual(log[0].texts, ['Dismiss']);
        assert.equal(JSON.parse(readFileSync(join(dir, 'lang/fr.json'), 'utf8')).c.d, '[fr] Dismiss');
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
});

test('a language whose backend fails keeps its old file and is reported', async () => {
    const { run } = await import('../../scripts/translate.mjs');
    const dir = sandbox({ a: 'Hello' });
    try {
        await run({ root: dir, langs: ['fr'], backend: fake() });
        const before = readFileSync(join(dir, 'lang/fr.json'), 'utf8');
        writeFileSync(join(dir, 'mods/translations/en.js'), 'export default {"a":"Hello again"};\n');
        const report = await run({
            root: dir,
            langs: ['fr'],
            backend: async () => {
                throw new Error('offline');
            },
        });
        assert.match(report[0].error, /offline/);
        assert.equal(readFileSync(join(dir, 'lang/fr.json'), 'utf8'), before);
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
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

test('the Argos backend pipes texts through the script, and reports a missing model or a crash', async () => {
    const { argosBackend } = await import('../../scripts/translate.mjs');
    const { mkdtempSync, writeFileSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const dir = mkdtempSync(join(tmpdir(), 'argos-'));
    // A stand-in for argos_translate.py: Node instead of Python, same contract (code as argument, JSON list in and out, exit 3 = no model).
    const script = join(dir, 'fake.js');
    writeFileSync(script, `
        let input = '';
        process.stdin.on('data', (c) => { input += c; });
        process.stdin.on('end', () => {
            const code = process.argv[2];
            if (code === 'xx') process.exit(3);
            if (code === 'boom') process.exit(1);
            if (code === 'junk') { process.stdout.write('not json'); return; }
            process.stdout.write(JSON.stringify(JSON.parse(input).map((t) => code + ':' + t)));
        });
    `);
    const options = { python: process.execPath, script };
    assert.deepEqual(await argosBackend('fr', ['a {0}', 'b'], options), ['fr:a {0}', 'fr:b']);
    await assert.rejects(argosBackend('xx', ['a'], options), /no English to xx model/);
    await assert.rejects(argosBackend('boom', ['a'], options), /argos exited 1/);
    await assert.rejects(argosBackend('junk', ['a'], options));
});
