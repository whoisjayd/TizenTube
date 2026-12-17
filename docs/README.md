# Install

**tube** is a maintained version of the original [TizenTube](https://github.com/reisxd/TizenTube). On the TV the app is named tube. Samsung TVs get a TizenBrew module or a `.wgt`. Android TV, Google TV, Fire TV and other smart TVs get the same userscript from the same release.

Releases: https://github.com/whoisjayd/TizenTube/releases

## Which file do I need?

| Your TV | Easiest | Older or smaller alternatives (still published) |
| --- | --- | --- |
| Android TV, Google TV, Fire TV, other smart TVs | `cobalt-universal.apk` (one file for 32-bit and 64-bit) | `cobalt-arm64.apk` (64-bit), `cobalt-arm.apk` (32-bit) |
| Samsung 2021 or newer (Tizen 6+) | `TizenTubeCobalt.wgt` | `TizenTubeCobaltTizenTubeProxyAddress.wgt`, or the TizenBrew module |
| Samsung 2017 to 2020 (Tizen 3 to 5.5) | `TizenTubeOld.wgt` | the TizenBrew module |
| Any Samsung, no signing tools | TizenBrew module `whoisjayd/TizenTube` | none |

Why Samsung still has two `.wgt` files: the TV reads the package settings once, when the app is installed. A newer TV needs the native Cobalt settings, and an older TV refuses a package that has them. One file cannot carry both, so the old and the new package stay apart. The Android universal APK does not have this problem, because Android picks the matching native library by itself when the APK is installed.

If the combined `cobalt-universal.apk` gives you trouble (it will not install, storage is full, or it crashes), use the single-purpose APK for your TV instead. They are the same player and the same userscript.

## Samsung TV with TizenBrew

Works on Tizen 3 (2017) and later.

1. Install [TizenBrew](https://github.com/reisxd/TizenBrew).
2. Add a GitHub module: `whoisjayd/TizenTube`.
3. Launch it. If an old copy is cached, remove the module, add it again and restart TizenBrew.

TizenBrew reads `dist/userScript.js` and `dist/service.js` from this repository. You do not need a `.wgt` for this path.

## Samsung TV as a standalone app

Use [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung/releases) on a computer or Android phone.

1. On the TV, open **Apps** or **App Settings** and enter `12345`.
2. Turn **Developer mode** on. Set **Host PC IP** to the computer or phone that will install the app. On a right-to-left language, enter the IP backwards (`192.168.1.5` becomes `5.1.168.192`).
3. Hold the power button until the TV shows the startup logo.
4. In Apps2Samsung, pick the TV (or type its IP).
5. Download the package that matches the TV from this repo's Releases:
   - `TizenTubeCobalt.wgt` — Tizen 6 (2021) and later.
   - `TizenTubeCobaltTizenTubeProxyAddress.wgt` — same TVs, when `127.0.0.2` does not resolve. Your DNS must point the name `tizentube` at the TV's static IP.
   - `TizenTubeOld.wgt` — Tizen 3, 4, 5 and 5.5.
6. In Apps2Samsung settings, enable **Force Samsung Certificate** and **Partner** signing.
7. Choose **Custom WGT File**, select the file, and install.
8. On Tizen 5.5 and older, set Host PC IP to `127.0.0.1` after install and reboot. Playback fails if the debugger stays pointed at another machine.

The app injects `dist/userScript.js` from this repository. It does not download the upstream npm package.

### Standalone app will not start

"A network error has occurred" means the TV never reached the local proxy:

- Partner signing and Force Samsung Certificate were off during install.
- The TV cannot use `http://127.0.0.2:8101`. Install the `tizentube:8101` package and make DNS resolve `tizentube` to the TV.
- The TV is older than Tizen 6. Use `TizenTubeOld.wgt`.
- The TV is offline, or it was just powered on. Wait a few seconds and open the app again.

## Android TV, Google TV, Fire TV and other smart TVs

Download the APK from this repo's Releases and sideload it.

- `cobalt-universal.apk` runs on both 32-bit and 64-bit devices, so you do not have to know which you have. It is about 205 MB, so pick a single-ABI APK below on a TV with little free storage. The release workflow builds it by putting the 32-bit and 64-bit native libraries of the two APKs into one package (`scripts/merge-abis.js`). The merge refuses to continue if anything other than the native libraries and the build checksum of one dex file differs. The result is signed with the same key as the other APKs, so it updates them and they update it. It has been checked as an archive and signature, but not installed on a real TV yet.
- `cobalt-arm64.apk` for 64-bit devices. This is the one for almost every Android TV, Google TV and Fire TV from the last several years.
- `cobalt-arm.apk` for 32-bit devices.

The player package is `io.gh.reisxd.tizentube.cobalt` and it reports version 2.3.0, the same version as the Samsung app. It loads the userscript from this repository, not from the upstream npm package. The signature is this fork's, so uninstall an official TizenTube Cobalt install before installing this one. The name on the Android home screen stays TizenTube.

The in-app updater reads this repository's latest release and installs the `cobalt-arm64.apk` or `cobalt-arm.apk` that matches the TV when the release tag is newer than 2.2.0. That works over a universal install too, because all of the APKs share one signature.

`TizenTube-module.zip` in the same release is the TizenBrew package (`package.json`, `dist/userScript.js`, `dist/service.js`) if you install from a file instead of GitHub.

## Back up and restore settings

Settings live in the TV's local storage, so a factory reset, reinstall or new TV starts from the defaults.

**Back up.** Open the tube settings, then **Miscellaneous Settings → Back Up Settings**. The screen shows a QR code and the same text as a code starting with `tt1.`. Scan it with a phone or copy the text and keep it somewhere safe. The code holds only the settings you changed. It leaves out per-device state such as update reminders and caption key backups.

**Restore from the TV.** Open Search and submit one of these:

- `tt1.<code>` to restore from the code itself. Long codes are tedious to type, so use the next form for big backups.
- `ttrestore <link>` where the link points to a plain-text file holding the code, for example the raw link of a GitHub gist. The host must allow cross-origin requests. Keep the link short; a URL shortener works.

A toast says how many settings were applied, or that the code could not be read. The search itself still runs and shows ordinary results, which you can ignore. Only these exact forms trigger a restore; any other search is untouched.

**Restore from a launch parameter.** Launch tube with the launch parameter `ttSettings=<code>`. The parameter is read once at startup, applied, and removed from the address. Anything that is not a known setting of the right type is ignored, so a damaged or foreign code cannot break the app. Restart tube after restoring so every feature picks up the new values.

Where the parameter is forwarded:

- Standalone app (`TizenTube*.wgt`): the launch arguments are appended to the YouTube TV address, so the parameter arrives. This is the supported path.
- TizenBrew module: TizenBrew opens the module's fixed `websiteURL`. I found no evidence that it appends launch arguments, so restore may not work there. Use the standalone app, or restore on another TV and check.
- Android and other Cobalt builds: the DIAL launch payload is normally appended to the page address, but this has not been tested on a device.

Very large backups (many blocked channels) can exceed what a launch URL accepts. If a restore does nothing, check that the whole code was passed.

## Options added in this version

All of these are off until you switch them on, unless a note says otherwise. Open the tube settings to find them.

| Option | Where | What it does |
| --- | --- | --- |
| Hide Watched Videos | User Interface Settings | Hides videos you watched to 95% or more from home, search, subscriptions, recommendations and watch-next. Partly watched videos stay. A page of a grid that is entirely hidden may not load more items by itself. |
| Hide Live Streams, Hide Videos Under 4 Minutes | User Interface Settings | Hides live and upcoming streams, or videos shorter than 4 minutes, from the same lists. Uses the time badge on each tile; tiles without one stay visible. |
| Blocked Words | User Interface Settings | Hides videos whose title has a word you blocked. Type `ttblock word!` into the search box to add one and `ttunblock word!` to remove it (the closing `!` stops half-typed words from being saved). Words are listed in the same menu, where you can uncheck them. |
| More Long-Press Options | User Interface Settings | Adds Play next, Share link (QR code), Hide this video, Subscribe and Unsubscribe to the long-press menu of a video, plus Remove from history on the History page (it reuses the removal token that page already carries). Subscribe needs the channel id and a signed-in account. |
| Show Block Channel Button | Video Player Settings, Video Player Patching | Adds a Block Channel button to the player controls. It blocks the channel of the video that is playing; its videos then disappear from lists after the next refresh. Off by default. |
| Hide Shorts On Home Page Only | User Interface Settings | Keeps Shorts everywhere except the home page. Only matters when Shorts are enabled. |
| Pause When App Goes To Background | User Interface Settings | Pauses the video when the TV switches input or sends the app to the background. Depends on the TV reporting that change to the page. |
| Resume Videos Where I Left Off (On This TV) | User Interface Settings | Saves your position every 15 seconds in the TV's own storage and resumes there next time (last 100 videos). Does nothing when the app already resumed the video. Not shared with other devices. |
| Yellow Button Cycles Playback Speed | User Interface Settings | Yellow remote button switches between 1x, 1.25x, 1.5x and 2x. The blue button still opens the full speed menu. |
| Rewind And Fast-Forward Buttons | User Interface Settings | Sets how many seconds the remote's rewind and fast-forward buttons skip (5, 10, 30 or 60). Default leaves them alone. |
| Refresh Button in Sidebar | User Interface Settings | Adds a Refresh entry last in the sidebar. It reloads the app, and only when you press OK on it. |
| Remove Finished Videos from Watch Later | User Interface Settings | When a video you started from Watch Later ends, it is removed from the list. |
| Caption Rules | User Interface Settings | Pick caption languages in order. Human captions are tried for every language before auto-generated ones. Optionally translate when nothing matches, turn captions off when the spoken language is one you listed, and skip music "- Topic" channels or videos under a minute. Your own caption choice on a video is never overridden. Needs a player that offers caption track control. |
| Set PIN / Remove PIN | Miscellaneous Settings | Asks for a 4-digit PIN each time the app starts. Five wrong tries cost 30 seconds. The video stays paused until unlocked. It keeps casual users out and is not strong protection. The PIN is never part of a settings backup. Changing or removing it asks for the current PIN. |
| Shorts | Miscellaneous Settings | On by default. Switch off to hide Shorts in shelves, grids and the sidebar. |

On the first start of a fresh install, tube picks the best defaults for the TV (for example previews stay off on a TV with little memory). Existing installs keep their settings.
