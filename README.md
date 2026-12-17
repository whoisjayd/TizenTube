# tube

<p align="center">
    <img width="420" src=".github/assets/logo.svg" alt="tube">
</p>

**tube** is a maintained version of the original [TizenTube](https://github.com/reisxd/TizenTube) by Reis Can. One userscript for Samsung Tizen and for Android TV, Google TV, Fire TV and other smart TVs.

The GitHub module name stays `whoisjayd/TizenTube`. That is the install id. The app on the TV is **tube**. Samsung and Android are both version 2.2.0. Moving from an older install is covered in [MIGRATION.md](./MIGRATION.md).

## Install

| TV | What you install | Where |
| --- | --- | --- |
| Samsung, any year | TizenBrew module `whoisjayd/TizenTube` | This repo. `dist/` is what the TV loads. |
| Samsung Tizen 6+ (2021 and later) | `TizenTubeCobalt.wgt` | [Releases](https://github.com/whoisjayd/TizenTube/releases) |
| Samsung Tizen 3–5.5 | `TizenTubeOld.wgt` | [Releases](https://github.com/whoisjayd/TizenTube/releases) |
| Any Android TV, Google TV or Fire TV (not sure which? use this) | `cobalt-universal.apk` | [Releases](https://github.com/whoisjayd/TizenTube/releases) |
| Smaller download for 64-bit TVs | `cobalt-arm64.apk` | [Releases](https://github.com/whoisjayd/TizenTube/releases) |
| Smaller download for 32-bit TVs | `cobalt-arm.apk` | [Releases](https://github.com/whoisjayd/TizenTube/releases) |

The Samsung app and the Android/smart-TV build run the same `dist/userScript.js`. Android remotes use Back (`4`) and D-pad center (`23`). Picture-in-picture uses the Cobalt `h5vcc` bridge when the device has it.

Install steps, proxy packages and the developer-mode IP are in the [installation guide](./docs/README.md).

## Features

- Ad blocking, including player responses and Home-feed slots
- SponsorBlock and DeArrow
- Video previews, speed, quality and per-channel speed
- Picture-in-picture, voice search, block channels
- Hide Shorts everywhere: shelves and grid views such as Subscriptions
- Hide fully watched videos everywhere (off by default): home, search, subscriptions, recommendations and watch-next hide videos you finished (95% or more); partly watched videos stay
- Sidebar Refresh entry (off by default): reloads the app, and only runs when you press OK on it, never when you scroll past
- PIN lock (off until you set a PIN in Misc): asks for a 4-digit PIN every time the app starts and keeps the video paused until it is entered. Five wrong tries cost a 30 second wait. It keeps casual users out; it does not protect against someone who can read the TV's storage, and the PIN is never part of a settings backup
- Caption rules (off by default): pick caption languages in order of preference (human captions before auto-generated ones), optionally translate when nothing matches, and your own caption choice on a video is never overridden
- Remove finished videos from Watch Later automatically (off by default): when a video you started from Watch Later ends, it is taken out of the list and a notice appears
- Progress-bar colour and a true-black background
- End time, dislike counts, sleep timer
- Settings backup as a QR code, restorable at launch
- OLED care: hide the YouTube logo, and shift the clock off the same pixels

Previews, DeArrow and the layout stay on when their settings are on, including 1 GB boxes. The device budget only limits cache size and how many requests run at once.

## Language

tube's own interface (settings, toasts and menus) is English only. YouTube's pages, titles and subtitles still follow your YouTube language. See [MIGRATION.md](./MIGRATION.md) for why the other languages were removed.

## Development

```sh
cd mods && npm ci && npm test
cd ../service && npm ci && npx rollup -c rollup.config.js
```

`npm test` in `mods/` rebuilds `dist/userScript.js` and runs the tests. CI does that on every push to `main`, then rebuilds `dist/service.js` and commits `dist/` if it changed. A tag `v*.*.*` publishes the userscript and, when the Tizen certificate is configured, the Samsung packages.

## Community

[r/TizenTube](https://www.reddit.com/r/TizenTube/) · [Discord](https://discord.gg/m2P7v8Y2qR) · [Telegram](https://t.me/tizentubeofficial) · [Matrix](https://matrix.to/#/!BLE5ubNYktI30e8K0j:matrix.6513006.xyz) · [Issues](https://github.com/whoisjayd/TizenTube/issues)
