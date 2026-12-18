# Translations

tube's own screens, menus and messages (not YouTube's) are available in 47 languages besides English. English is part of the script. Every other language is a separate file that the TV downloads the first time it is needed, so the script stays small and starts fast.

## For users

Open **Language** in the tube settings.

- **Automatic** follows the TV's language and uses English when tube has no file for it.
- A language you pick is downloaded once (about 8 KB) and kept on the TV. If the download fails, tube shows English and tries again next start.
- **Re-cache translations** throws the saved copy away and downloads it again. Use it if a language looks half-translated.
- The saved copy is replaced by itself after an update of tube, or when the English text changed since the copy was made.
- Strings missing from a language show in English, so a gap is never a blank.

YouTube's own pages, titles and subtitles follow your YouTube account, not this setting.

## How it works

```
mods/translations/en.js ──► scripts/translate.mjs ──► lang/<code>.json ──► jsDelivr / GitHub raw ──► TV (localStorage)
```

1. `mods/translations/en.js` holds all English text. `t('dotted.key', { name })` looks a string up in `mods/translations/t.js`: the loaded language first, then English.
2. `mods/translations/languages.js` lists the languages (code and native name). Adding a line there is all it takes to add a language.
3. `.github/workflows/translate.yaml` runs `scripts/translate.mjs` when English or the language list changes, or by hand. It writes:
   - `lang/<code>.json`, the translated strings plus `__enHash`, a hash of the English text the file was built from;
   - `lang/_src/<code>.json`, a hash of each English string at translation time, so the next run only touches strings that are new or changed;
   - `lang/manifest.json`, the app version, the English hash and the languages built.
4. On the TV, `mods/translations/i18n.js` fetches `lang/<code>.json` from jsDelivr, falling back to raw.githubusercontent.com, with an 8 second timeout per source. It checks that every placeholder survived and ignores keys English does not have.
5. The copy is saved in `localStorage` under `tube-i18n:<code>` with the app version and the English hash. A copy is trusted only while both still match. At most three languages are kept; if storage is full the others are dropped.
6. At startup a fresh copy is applied synchronously, before the first screen is built. A stale copy is applied right away and replaced when the download finishes. A missing copy shows English until the download lands.

## Building the files

```sh
pip install -r scripts/requirements.txt     # Argos Translate, once
node scripts/translate.mjs                  # every language, changed strings only
node scripts/translate.mjs --langs de,fr    # some languages
node scripts/translate.mjs --force          # every string again
node scripts/translate.mjs --jobs 4         # languages in parallel (default: one per CPU core, at most 6)
node scripts/translate.mjs --echo           # no translation, to try the pipeline
```

The only translator is [Argos Translate](https://github.com/argosopentech/argos-translate), open source and offline. It runs on the build machine, so there is no key, no account and no rate limit, and nothing leaves the machine except the one-time download of each language model (about 100 MB, from argos-net.com). The workflow caches the models between runs. If `python3` is not the Python that has Argos installed, set `PYTHON=/path/to/python`.

Languages are translated in parallel, one Argos process each. A language is written only when it finished, so a failure keeps the previous file for that language and is reported; the run then exits non-zero.

Placeholders (`{{name}}`) and product names (TizenTube, TizenBrew, SponsorBlock, DeArrow, YouTube, GitHub, Cobalt) are masked before translation and checked after. A string whose placeholders do not come back intact is retried with a different masking, and if it still fails it stays in English.

Machine translation of short interface text is not perfect. Fix a bad string with an override, below, rather than by editing the generated file.

## Fixing a translation by hand

Put the corrected strings in `lang/overrides/<code>.json`, nested like `en.js`:

```json
{ "common": { "back": "Retour" } }
```

Overrides always win over the machine translation, survive re-translation, and are ignored if they use a key English does not have or drop a placeholder.

## Adding text

Add the English string to `en.js` and use `t()` in the code. A test fails if code uses a key that `en.js` lacks. Plural keys end in `_one` and `_other` and are chosen by `count`; there is no `Intl.PluralRules` on the oldest TVs, so only those two forms exist. When the change reaches `main`, the translate workflow updates every language.

## Tests

`mods/tests/i18n.test.js` covers the loader, cache and staleness rules; `translatePipeline.test.js` covers masking, planning, overrides and the Argos client, and checks the published files; `i18nPerf.test.js` keeps startup from waiting on the network.
