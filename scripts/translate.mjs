#!/usr/bin/env node
// Translates mods/translations/en.js into lang/<code>.json for every language in mods/translations/languages.js.
// One translator: Argos Translate, open source and offline. It runs on the build machine, needs no key and has no rate limit;
// each language model is downloaded once and cached. Only strings that are new or changed since the last run are translated.
// lang/overrides/<code>.json (hand fixes, nested like en.js) always wins. A language that fails keeps its old file.
//
//   node scripts/translate.mjs                 all languages, changed strings only
//   node scripts/translate.mjs --langs fr,de   some languages
//   node scripts/translate.mjs --force         every string again
//   node scripts/translate.mjs --echo          no translation (for trying the pipeline)
//   --jobs 4                                  languages at a time (default: one per CPU core, at most 6)
//   PYTHON=/path/to/python node ...            the Python that has argostranslate installed (default python3)
import { spawn } from 'node:child_process';
import { cpus } from 'node:os';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { applyOverrides, flatten, plan, translateKeys, unflatten } from './lib/translationPlan.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function readJson(path, fallback) {
    try {
        return JSON.parse(readFileSync(path, 'utf8'));
    } catch (err) {
        return fallback;
    }
}

function writeJson(path, value) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, JSON.stringify(value, null, 2) + '\n');
}

export function argosBackend(code, texts, options = {}) {
    return new Promise((resolve, reject) => {
        const python = options.python || process.env.PYTHON || 'python3';
        const script = options.script || join(root, 'scripts/argos_translate.py');
        const child = spawn(python, [script, code], { stdio: ['pipe', 'pipe', 'inherit'] });
        let out = '';
        child.stdout.on('data', (chunk) => {
            out += chunk;
        });
        child.on('error', reject);
        child.on('close', (status) => {
            if (status !== 0) return reject(new Error(status === 3 ? `Argos has no English to ${code} model` : `argos exited ${status}`));
            try {
                resolve(JSON.parse(out));
            } catch (err) {
                reject(err);
            }
        });
        child.stdin.end(JSON.stringify(texts));
    });
}

const echoBackend = async (code, texts) => texts;

export async function run(options) {
    const dir = options.root || root;
    // A query string makes Node re-read en.js when run() is called twice in one process (tests do this).
    const fresh = `?run=${Date.now()}-${Math.random()}`;
    const english = (await import(pathToFileURL(join(dir, 'mods/translations/en.js')).href + fresh)).default;
    const { LANGUAGES } = await import(pathToFileURL(join(dir, 'mods/translations/languages.js')).href);
    const { hashStrings } = await import(pathToFileURL(join(dir, 'mods/translations/i18n.js')).href);
    const pkg = readJson(join(dir, 'package.json'), { version: 'dev' });
    const flatEnglish = flatten(english);
    const enHash = hashStrings(english);
    const wanted = options.langs && options.langs.length ? options.langs : LANGUAGES.map(([code]) => code);
    const backend = options.backend || argosBackend;
    const jobs = Math.max(1, options.jobs || 1);

    // One language end to end. Returns its report entry; never throws, so one bad language cannot stop the others.
    const startedAt = Date.now();
    const stamp = () => `[${((Date.now() - startedAt) / 1000).toFixed(1).padStart(6)}s]`;
    async function translateLanguage(code) {
        const began = Date.now();
        const log = (message) => options.quiet || console.log(`${stamp()} ${code.padEnd(3)} ${message}`);
        const file = join(dir, `lang/${code}.json`);
        const existingTree = readJson(file, {});
        // Keep what was machine-translated before; overrides are layered on top at the end, never stored as "generated".
        const existing = flatten(existingTree);
        const hashesPath = join(dir, `lang/_src/${code}.json`);
        const keys = plan(flatEnglish, readJson(hashesPath, {}), existing, options.force, hashStrings);
        let translated = {};
        let failed = [];
        log(
            keys.length
                ? `start: ${keys.length} of ${Object.keys(flatEnglish).length} strings to translate`
                : 'up to date, nothing to translate'
        );
        if (keys.length) {
            try {
                ({ result: translated, failed } = await translateKeys(code, keys, flatEnglish, backend));
            } catch (err) {
                log(`FAILED after ${((Date.now() - began) / 1000).toFixed(1)}s: ${String(err.message || err).split('\n')[0]}`);
                return { code, error: String(err.message || err) }; // keep the old file for this language
            }
        }
        // Drop strings English no longer has, keep the rest, add the new ones.
        const merged = {};
        for (const key of Object.keys(flatEnglish)) {
            if (Object.prototype.hasOwnProperty.call(translated, key)) merged[key] = translated[key];
            else if (Object.prototype.hasOwnProperty.call(existing, key) && !keys.includes(key)) merged[key] = existing[key];
        }
        const overrides = flatten(readJson(join(dir, `lang/overrides/${code}.json`), {}));
        const finalFlat = applyOverrides(merged, overrides, flatEnglish);
        const tree = Object.assign({ __enHash: enHash }, unflatten(finalFlat));
        writeJson(file, tree);
        // What each string looked like in English when it was translated, so the next run only touches what changed.
        const hashes = {};
        for (const key of Object.keys(finalFlat)) hashes[key] = hashStrings(flatEnglish[key]);
        writeJson(hashesPath, hashes);
        log(
            `done in ${((Date.now() - began) / 1000).toFixed(1)}s: ${Object.keys(translated).length} translated, ${failed.length} kept in English`
        );
        return { code, translated: Object.keys(translated).length, failed: failed.length, total: Object.keys(finalFlat).length };
    }

    // A small pool: `jobs` languages at a time (each one is its own Argos process). Results keep the order of `wanted`.
    console.log(`Translating ${wanted.length} languages, ${jobs} at a time`);
    const report = new Array(wanted.length);
    let next = 0;
    const lane = async () => {
        while (next < wanted.length) {
            const index = next++;
            report[index] = await translateLanguage(wanted[index]);
        }
    };
    await Promise.all(Array.from({ length: Math.min(jobs, wanted.length) }, lane));

    writeJson(join(dir, 'lang/manifest.json'), {
        version: pkg.version,
        enHash,
        languages: report
            .filter((r) => !r.error)
            .map((r) => ({ code: r.code, strings: r.total }))
            .concat(
                readJson(join(dir, 'lang/manifest.json'), { languages: [] }).languages.filter(
                    (l) => !report.some((r) => r.code === l.code && !r.error)
                )
            )
            .sort((a, b) => a.code.localeCompare(b.code)),
    });
    return report;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
    const args = process.argv.slice(2);
    const get = (name) => {
        const i = args.indexOf(name);
        return i >= 0 ? args[i + 1] : undefined;
    };
    const options = {
        force: args.includes('--force'),
        langs: get('--langs') ? get('--langs').split(',') : null,
        backend: args.includes('--echo') ? echoBackend : argosBackend,
        jobs: parseInt(get('--jobs'), 10) || Math.min(cpus().length, 6),
    };
    run(options).then((report) => {
        for (const r of report)
            console.log(
                r.error
                    ? `${r.code}: FAILED ${r.error}`
                    : `${r.code}: ${r.translated} translated, ${r.failed} kept in English, ${r.total} total`
            );
        if (report.some((r) => r.error)) process.exitCode = 1;
    });
}
