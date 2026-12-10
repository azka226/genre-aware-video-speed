# Genre-Aware Video Speed — Chrome/Brave extension

## Purpose
Chrome MV3 extension: sets HTML5 video speed. YouTube live → 1.0× (manual keys
still allowed); YouTube videos → speed from per-video / per-channel / genre
rules (custom genres, manual genre fixes); other sites → own default speed.
Keyboard control (S/D/R/G/Z/X/V) on all sites. Full plan: `doc/plan.md`.

## Tech stack
- Plain JavaScript, no build step, no npm dependencies.
- Node v24 only for tests (`node --test`). No Python in this project.

## Structure
```
manifest.json    extension manifest (MV3)
src/content/     content scripts (controller, youtube, page bridge)
src/lib/         pure logic (resolver, storage defaults, keys) — unit tested
src/popup/       toolbar popup
src/options/     options page
src/background.js
tests/           node --test suites (no internet)
doc/             plan + research notes
```

## Commands
```
node --test                 # unit tests (no internet). NOTE: `node --test tests/` fails on Node 24
node tests/e2e/e2e.js       # real browser test: headless Chrome, throwaway profile, needs internet
CHROME_PATH=/usr/bin/brave node tests/e2e/e2e.js   # on Linux (default path is Windows Chrome)
```
Manual test: chrome://extensions → Developer mode → Load unpacked → this folder.
Branded Chrome ≥137 ignores `--load-extension`; the e2e test uses the DevTools
`Extensions.loadUnpacked` command over `--remote-debugging-pipe` instead.

## Conventions
- Verify every change with tests or a real run in Chrome, not only by reading code.
- YouTube page data (field names, events) must be confirmed on real pages
  before use — record findings in `doc/youtube-data.md`.
- Commit only after the suite passes, and only when asked; push only when asked.
- Git remote: github.com/azka226/genre-aware-video-speed (HTTPS, login via `gh`).
  The GitHub account hides its email and declines pushes that expose it:
  commits must use the repo-local noreply `user.email` — check before committing.
- When corrected by the user, update this file instead of fixing silently.

## Rules and settings (`.claude/`) — per PC, not in git
`.claude/` is gitignored: its rules (`.claude/rules/`), settings
(`.claude/settings.json`: permissions, sandbox) and hooks differ from PC to PC,
so they are not shared through this repo. A fresh clone has no `.claude/`.
If you want to develop this project with help from Claude, build your own
`.claude/` on your PC to suit your machine and how you work.

Whatever `.claude/` exists on the current PC is the rule set to follow; don't
assume another PC's rules, hooks or sandbox are present.
