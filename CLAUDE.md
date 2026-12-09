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

## Rules
Auto-loaded from `.claude/rules/`:
- `safety-rules.md` — what Claude must NOT do (deletes, git, secrets, system).
- `project-governance-rules.md` — never guess, small verified steps, report faithfully.

Mechanical guard rails: `.claude/settings.json` (`permissions.deny` / `ask`),
plus:
- `PreToolUse` hook `.claude/hooks/outside-project-guard.js`: forces a
  permission prompt for any tool call touching a path outside this folder or
  running a system/desktop program (user's rule: ask for every such command).
- Bash sandbox (`sandbox.enabled`, no unsandboxed escape): commands can only
  write inside this folder, and cannot read the home folder except this folder
  (`filesystem.denyRead: ["~"]`, `allowRead: ["."]`). `gh`/`git push` need
  `~/.config` → the user runs them with `!`.
- `template/` (git-ignored via `.git/info/exclude`, never commit): copy of all
  of the above for new projects; see `template/README.md`. Keep it in sync
  when the rules, hook or settings here change. The e2e test (launches a browser, needs internet)
  may fail inside it — the user runs it themselves with `! node tests/e2e/e2e.js`.
