#!/usr/bin/env node
// Translates mods/translations/en.js into lang/<code>.json for every language in mods/translations/languages.js.
// Free. One translator: the maintainer's Cloudflare Worker (a Google Translate proxy, batches of TRANSLATE_BATCH (10), URL in TRANSLATE_WORKER_URL,
// optional key in GT_SECRET). Only strings that are new or changed since the last run are translated.
// lang/overrides/<code>.json (hand fixes, nested like en.js) always wins. A language the worker fails keeps its old file.
//
//   node scripts/translate.mjs                 all languages, changed strings only
//   node scripts/translate.mjs --langs fr,de   some languages
//   node scripts/translate.mjs --force         every string again
//   node scripts/translate.mjs --echo          no translation (for trying the pipeline)  no translation (for trying the pipeline)
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { workerBackend } from './lib/translateWorker.mjs';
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
    const backend = options.backend || workerBackend();
    const report = [];

    for (const code of wanted) {
        const file = join(dir, `lang/${code}.json`);
        const existingTree = readJson(file, {});
        // Keep what was machine-translated before; overrides are layered on top at the end, never stored as "generated".
        const existing = flatten(existingTree);
        const hashesPath = join(dir, `lang/_src/${code}.json`);
        const keys = plan(flatEnglish, readJson(hashesPath, {}), existing, options.force, hashStrings);
        let translated = {};
        let failed = [];
        if (keys.length) {
            try {
                ({ result: translated, failed } = await translateKeys(code, keys, flatEnglish, backend));
            } catch (err) {
                report.push({ code, error: String(err.message || err) });
                continue; // keep the old file for this language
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
        report.push({ code, translated: Object.keys(translated).length, failed: failed.length, total: Object.keys(finalFlat).length });
    }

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
        backend: args.includes('--echo') ? echoBackend : workerBackend({ log: (m) => console.warn(m) }),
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
