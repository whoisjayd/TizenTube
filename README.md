# tube

<p align="center">
    <img width="420" src=".github/assets/logo.svg" alt="tube">
</p>

tube is a YouTube userscript for TV. One build runs on Samsung Tizen TVs (through TizenBrew or as a standalone app) and on Android TV, Google TV, Fire TV and other smart TVs. It blocks ads, skips sponsor segments, restores dislike counts, and adds a long list of playback and layout options.

It is a maintained fork of [TizenTube](https://github.com/reisxd/TizenTube) by Reis Can (reisxd). The original license (GPL-3.0) and copyright notices are kept; see [NOTICE](./NOTICE) and [GRATITUDE.md](./GRATITUDE.md). The GitHub module id stays `whoisjayd/TizenTube`, the app on the TV is called **tube**, and the current version is 2.3.0.

## Install

| TV | Install | From |
| --- | --- | --- |
| Any Samsung | TizenBrew module `whoisjayd/TizenTube` | this repository |
| Samsung 2021 and later (Tizen 6+) | `TizenTubeCobalt.wgt` | [Releases](https://github.com/whoisjayd/TizenTube/releases) |
| Samsung 2017 to 2020 (Tizen 3 to 5.5) | `TizenTubeOld.wgt` | [Releases](https://github.com/whoisjayd/TizenTube/releases) |
| Android TV, Google TV, Fire TV | `cobalt-universal.apk` | [Releases](https://github.com/whoisjayd/TizenTube/releases) |

If the universal APK is too large for the TV, use `cobalt-arm64.apk` (64-bit) or `cobalt-arm.apk` (32-bit). Step-by-step instructions, the developer-mode setup for Samsung, and fixes for the usual errors are in [docs/INSTALL.md](./docs/INSTALL.md). Coming from the original app or an older tube: [MIGRATION.md](./MIGRATION.md).

TizenBrew can keep an old copy for up to half a day. If the TV does not show new features after an update, add the module as `whoisjayd/TizenTube@v2.3.0` (the version you want), which skips the cache. tube also tells you on screen when a newer version exists.

## What it does

- **Blocking and skipping:** ads in the player and the home feed, SponsorBlock segments, DeArrow titles and thumbnails.
- **Playback:** maximum resolution, codec and 60 FPS preferences, automatic frame rate on supported TVs, per-channel speed, resume where you left off, sleep timer, picture-in-picture.
- **Feeds:** hide Shorts, live streams, short videos and watched videos; block channels and words; sort and trim the sidebar; choose the page the app opens on.
- **Captions:** pick languages in order, with rules for translation and music channels.
- **Appearance:** true-black background, progress-bar color, clock, screen dimming and burn-in care for OLED TVs.
- **Access:** an optional PIN lock at startup.
- **Settings backup:** a QR code or short text code that restores every setting on another TV.
- **Languages:** menus and messages in about 45 languages, downloaded once and cached on the TV.

Every option, grouped the way the settings menu is, is listed in [docs/SETTINGS.md](./docs/SETTINGS.md).

## Tested on

| Where | How |
| --- | --- |
| Chrome 47 (the Tizen 3 engine) and Chrome 69 (Tizen 5) | Real browsers: the script loads, restores settings from a launch parameter and the search box, removes ads, and runs the PIN lock with real key events |
| Current Chromium (newer TVs and Cobalt) | Real browser, same checks |
| Everything else | The Node test suite in `mods/tests` (`cd mods && npm test`), which also guards the Chrome 47 syntax limit and the bundle size |

Not tested on a physical TV, a physical Android device, or Chrome 56 (Tizen 4); the script is compiled for Chrome 47, which Chrome 69 also ran.

## Support the project

tube is free and has no ads. The maintenance is funded by [GitHub Sponsors](https://github.com/sponsors/whoisjayd). Starring the repository, sharing it and reporting problems help as much.

## Documentation

| | |
| --- | --- |
| [docs/INSTALL.md](./docs/INSTALL.md) | Installing on each kind of TV, settings backup and restore |
| [docs/SETTINGS.md](./docs/SETTINGS.md) | Every setting, by menu |
| [docs/TRANSLATIONS.md](./docs/TRANSLATIONS.md) | How languages are built, cached and refreshed |
| [docs/DEVELOPMENT.md](./docs/DEVELOPMENT.md) | Code layout, building, testing |
| [docs/RELEASING.md](./docs/RELEASING.md) | Versions, releases, CI and upstream syncing |
| [CONTRIBUTING.md](./CONTRIBUTING.md) | Reporting problems and sending changes |
| [CHANGELOG.md](./CHANGELOG.md) | What changed |

## License

GPL-3.0. See [LICENSE](./LICENSE) and [NOTICE](./NOTICE).
