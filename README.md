# Faith Mountain Live

A simple app for volunteers to run the Faith Mountain Pentecostal Church livestream to YouTube.
Big obvious buttons, live chat with replies, full-screen slides, names on screen, and smart titles.

Built to run on an iMac (27-inch, Late 2015) with macOS 10.13 High Sierra.

## How updates reach the church computer

The installed app checks this repository for a newer version when it opens, and every few hours.
If there is one, it downloads it quietly (never while live) and uses it the next time the app opens.
If a new version ever fails to start, the app goes back to the last version that worked.

Only the app's own code (`main.js`, `preload.js`, `lib/`, `app/`) is updated this way. The engine
underneath (Electron 26, the last version that supports macOS 10.13, and ffmpeg) stays the same, so an
update runs exactly as well on the old iMac as the version before it.

## Publishing an update

1. Make the change and raise `version` in `package.json` (for example 1.2.0 → 1.2.1).
2. Run `node tools/make-update.js "What changed, in one line"`.
3. Commit and push to `main`, including the `updates/` folder.

## Files

- `boot.js`: starts the app; picks the newest downloaded update or the built-in code. Never updated.
- `main.js`: the main process: settings, YouTube, streaming through ffmpeg.
- `lib/`: YouTube API and chat, streaming output, settings, updater.
- `app/`: the volunteer screen, video and audio engine, overlays and names.
- `tools/make-update.js`: packs an update into `updates/`.
