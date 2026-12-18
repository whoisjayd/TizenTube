# Changelog

## Unreleased

### Added
- Interface languages: 47 languages besides English, downloaded once and cached on the TV, with a **Language** menu and a **Re-cache translations** button. A copy is refreshed after an update or when the English text changes.
- **About tube** screen with the version, license and credit to the original project.
- A notice at startup when a newer version has been published than the one running.
- GitHub Sponsors (`whoisjayd`), `NOTICE` and `GRATITUDE.md`.
- CI: Node 20 and 22 builds, a bundle size budget, CodeQL, Dependabot, cached release tooling, and a jsDelivr cache purge after `dist/` is published.

### Changed
- The settings menu is regrouped by topic (Video quality, Playback and player, Captions, Home feeds and sidebar, Appearance, Privacy and access, This TV) in place of three catch-all menus.
- The settings backup screen no longer overlaps: long codes are broken into short lines, and the QR code is sized to the screen or left out when the data is too big.
- Documentation rewritten and split into install, settings, translations, development and releasing guides.
- Updater and welcome texts say tube instead of TizenTube Cobalt.
- Labels: "Shrinked Thumbnails" is now "Shrink Thumbnails", "Disable Enlarged Thumbnails" is "Do Not Enlarge Thumbnails on Focus", "Show TT Welcome Message" is "Show Welcome Message".

### Removed
- The original author's sponsor, Discord, Telegram and website links from the app. The original project is still linked and credited.

### Fixed
- Toast thumbnails passed to YouTube in the wrong shape.
- A restore code with spaces or line breaks (as shown on the backup screen) is accepted.
