# Maintaining this fork

**tube** is the maintained version of the original [TizenTube](https://github.com/reisxd/TizenTube). One tree for Samsung and Android/smart TVs. The repository path stays `whoisjayd/TizenTube`. The name on the TV is tube.

## Layout

- `mods/` builds `dist/userScript.js`. Tests are `mods/tests`.
- `service/` builds `dist/service.js`, the DIAL launcher. It starts the GitHub module `whoisjayd/TizenTube`.
- `standalone/` is the Samsung widget. Its proxy and debugger inject `standalone/service/utils/userScriptSource.js`, which points at this repo.
- `scripts/` holds the Android packaging: `patch-cobalt-apk.js` points a Cobalt APK at this repository, `merge-abis.js` joins the 32-bit and 64-bit APKs into the universal one, and `lib/zip.js` is the small ZIP reader and writer both use.
- `dist/` stays committed. TizenBrew loads it from the repository, and Releases attach the same files.

## Commands

```sh
cd mods && npm ci && npm test
cd ../service && npm ci && npx rollup -c rollup.config.js
```

## Upstream

`.github/workflows/upstream-sync.yaml` opens a PR from `upstream-sync` when `reisxd/TizenTube` main moves. To do it by hand:

```sh
git remote add upstream https://github.com/reisxd/TizenTube.git
git fetch upstream
git checkout -b upstream-sync main
git merge upstream/main
cd mods && npm test
cd ../service && npx rollup -c rollup.config.js
```

Rebuild `dist/` after a merge. Keep both sides of `mods/tests/startup.test.js` when that file conflicts.

## Version

`package.json` `"version"` is the version for Samsung and Android. Change that, then run:

```sh
node scripts/sync-version.js
```

Use one digit per part: `2.2.0`, then `2.2.1`, up to `9.9.9`. The Android manifest stores the old Cobalt version in a fixed-width field, and the release refuses any other shape. Tag `v` plus that version (`v2.2.0`). Android's integer version is derived from it (`2.2.0` is `20200`, `2.2.1` is `20201`).

## Releases

Push a tag `v*.*.*` matching `package.json`. The release workflow copies that version onto the Samsung widget, tests the userscript, rebuilds both bundles, and attaches:

- `cobalt-universal.apk`, `cobalt-arm64.apk` and `cobalt-arm.apk` for Android and other smart TVs. The universal one is `merge-abis.js` applied to the two patched single-ABI APKs, then signed. Keep publishing the single-ABI files: they are the fallback for TVs that cannot take a 205 MB APK. The workflow downloads Cobalt `v2.0.3`, rewrites the userscript URL, and stamps `package.json` version onto the player. Signing uses `signing/tube.keystore` (alias `tube`, password `tubeapk`).
- `TizenTube-userScript.js` and `TizenTube-module.zip` for TizenBrew
- `TizenTubeCobalt.wgt`, `TizenTubeCobaltTizenTubeProxyAddress.wgt` and `TizenTubeOld.wgt`, signed with `signing/tizen-author.p12` (password `tubewgt`). This is this fork's author certificate. Reis Can's certificate is not in the repository. Set `TIZEN_AUTHOR_KEY` (base64 `.p12`) and `TIZEN_AUTHOR_KEY_PW` only to sign with a different key.

A release still publishes the userscript and the APKs if the widget step fails.

Dependencies are at their latest releases that work together. Babel 8 and Rollup 5 are held back: `@rollup/plugin-babel` needs Babel 7, and Rollup 5 produced a bundle with a missing helpers global. Rollup 4 and Babel 7 are verified on real Chrome 47 and 69. Re-check on both before bumping Express or any build tool.

## Interface text

All text that tube shows lives in `mods/translations/en.js`, and `mods/translations/t.js` looks it up with `t('dotted.key', { name: value })`. A key ending in `_one` and `_other` is chosen by `count`. A missing key shows the English text, and a test fails if source code uses a key that `en.js` does not have.

Other languages are `lang/<code>.json`, built from `en.js` by `.github/workflows/translate.yaml` (run `node scripts/translate.mjs`). The only translator is a Cloudflare Worker that proxies Google Translate: set the repository variable `TRANSLATE_WORKER_URL` (default `https://gt.wru.workers.dev`) and, if the worker is locked, the secret `GT_SECRET`. `workers/gt-worker.js` is a lean worker you can deploy for this (`npx wrangler deploy workers/gt-worker.js --name gt-worker`); with it set `TRANSLATE_BATCH=40`. Any other worker must answer the same `/translate` API, and the default batch of 10 stays inside Cloudflare's 50-subrequest limit. Only new or changed strings are translated, and a hand fix in `lang/overrides/<code>.json` always wins. On the TV, `mods/translations/i18n.js` downloads one file, keeps it in `localStorage` keyed by the app version and a hash of `en.js`, and drops it when either changes. The list of languages is `mods/translations/languages.js`.

## Sponsors and credit

`.github/FUNDING.yml` points GitHub Sponsors at `whoisjayd`. `NOTICE` and the About screen keep the credit to TizenTube by Reis Can, and `LICENSE` stays GPL-3.0. Do not remove either when rebranding.

## Testing

`cd mods && npm test` builds the bundle and runs every test in `mods/tests`. They cover: the userscript in fake pages (including a version with the newer built-ins removed, to stand in for an old engine), the ES2015 syntax guard, settings backup and restore, the PIN lock, caption rules, hiding watched videos, the APK merge, and that every `t('...')` key exists.

Beyond that, check the built `dist/userScript.js` in real browsers before a release, because the fake pages cannot show engine problems:

- Chrome 47 (Tizen 3) and Chrome 69 (Tizen 5) from the Chromium snapshot archive, driven over the DevTools protocol: load the bundle, restore settings from a launch parameter, send a typed restore, parse an ad payload, and unlock a PIN with real key events. Chrome 56 and 57 snapshots crash at start on a current Linux kernel, so Tizen 4 is covered by the Chrome 47 build target and the Chrome 69 run.
- A current Chromium for newer TVs.
- The Samsung steps: `cd standalone/service && npm install && npm run build`, then `node build-service.js set-cobalt-proxy` and `node build-service.js remove-cobalt-flags` against a copy of `standalone/config.xml`, and check each result is well-formed. Packing the `.wgt` itself needs `tizenjs`, which the release workflow installs from GitHub.
- Not covered by anything here: a real TV, a real Android device, remote-control key codes on each brand.

## Bundle size

The bundle is about 408 KB (about 132 KB compressed; `scripts/check-size.mjs` fails CI above 440 KB and 140 KB). The biggest parts are `acorn` (about 110 KB, used once to find property names in YouTube's player class), core-js polyfills for Chrome 47 (about 45 KB after dropping ones our code does not use, see `exclude` in `rollup.config.js`), then our own code. Startup takes roughly 27 ms in desktop Chromium and uses about 1 MB of heap. Languages are downloaded on demand and cost nothing in the bundle. Dropping a polyfill is the way to make it smaller; there is no `fetch` polyfill because Chrome 47 has it natively.
