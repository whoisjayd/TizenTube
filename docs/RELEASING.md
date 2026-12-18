# Releasing and CI

## Version

`package.json` `"version"` is the version for Samsung and Android. Change it, then:

```sh
node scripts/sync-version.js
```

Use one digit per part (`2.3.0`, then `2.3.1`, up to `9.9.9`). The Android manifest stores the old Cobalt version in a fixed-width field, and the release refuses any other shape. The tag is `v` plus the version (`v2.3.0`). Android's integer version is derived from it (`2.3.0` is `20300`).

## Release

Push a tag `v*.*.*` that matches `package.json`. `.github/workflows/build-release.yaml` checks the match, copies the version onto the Samsung widget, tests the userscript, rebuilds both bundles and attaches:

- `cobalt-universal.apk`, `cobalt-arm64.apk`, `cobalt-arm.apk`. The universal one is `scripts/merge-abis.js` applied to the two patched APKs, then signed. Keep publishing the single-ABI files; they are the fallback for TVs that cannot take a 205 MB APK. The workflow downloads Cobalt `v2.0.3`, rewrites the userscript URL and stamps the version. Signing uses `signing/tube.keystore` (alias `tube`, password `tubeapk`).
- `TizenTube-userScript.js` and `TizenTube-module.zip` for TizenBrew.
- `TizenTubeCobalt.wgt`, `TizenTubeCobaltTizenTubeProxyAddress.wgt`, `TizenTubeOld.wgt`, signed with `signing/tizen-author.p12` (password `tubewgt`), this fork's author certificate. Set `TIZEN_AUTHOR_KEY` (base64 `.p12`) and `TIZEN_AUTHOR_KEY_PW` only to sign with a different key.

The signer tool and the source APKs are cached between runs. A release still publishes the userscript and the APKs if the widget step fails.

## Workflows

| Workflow | Runs on | Does |
| --- | --- | --- |
| `ci.yaml` | push to `main`, pull requests | Builds and tests on Node 20 and 22, checks that `dist` carries the package version, enforces the size budget, builds the DIAL service, validates the workflow files, and runs a translation smoke test (de and fr, built in parallel with Argos, then checked for placeholders). On `main` it also commits a rebuilt `dist/` and purges the jsDelivr cache. |
| `translate.yaml` | changes to English text or the language list, or by hand | Builds `lang/*.json` and commits them. See [TRANSLATIONS.md](./TRANSLATIONS.md). |
| `build-release.yaml` | version tags | Builds and attaches the release files above. |
| `codeql.yaml` | push, pull requests, weekly | Code scanning. |
| `upstream-sync.yaml` | Mondays | Opens a pull request when the original TizenTube moves. |
| `dependabot.yml` | weekly | Updates for Actions and the three npm projects. Babel and Rollup major versions are ignored. |

## Why TizenBrew can show old features

TizenBrew loads the module through the jsDelivr CDN. jsDelivr caches a branch (`@main`) for up to 12 hours, and it caches `package.json` and `dist/` separately, so a TV can see the new version number with the old script. Two things reduce this: the CI purges the cache for `package.json`, `dist/*` and `lang/*` after publishing `dist/`, and tube shows a notice at startup when the published version is newer than the one running. A TV can also skip the cache by adding the module as `whoisjayd/TizenTube@v<version>`.

## Upstream

`upstream-sync.yaml` opens a PR from `upstream-sync` when `reisxd/TizenTube` main moves. By hand:

```sh
git remote add upstream https://github.com/reisxd/TizenTube.git
git fetch upstream
git checkout -b upstream-sync main
git merge upstream/main
cd mods && npm test
cd ../service && npx rollup -c rollup.config.js
```

Rebuild `dist/` after a merge. Keep both sides of `mods/tests/startup.test.js` when it conflicts.

## Dependencies

Dependencies are at the latest releases that work together. Babel 8 and Rollup 5 are held back: `@rollup/plugin-babel` needs Babel 7, and Rollup 5 produced a bundle with a missing helpers global. Rollup 4 with Babel 7 is verified on real Chrome 47 and 69. Re-check on both before bumping Express or any build tool.

## Sponsors and credit

`.github/FUNDING.yml` points GitHub Sponsors at `whoisjayd`. `NOTICE`, `GRATITUDE.md` and the About screen credit TizenTube by Reis Can, and `LICENSE` stays GPL-3.0. Keep all of them when changing the branding.
