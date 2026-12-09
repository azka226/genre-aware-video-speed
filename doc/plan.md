# Plan — Chrome extension: video speed by genre + keyboard control

Status: **All phases (0–7) done** (2026-12-09): 60 unit tests + real-browser e2e checks pass (Shorts, Save-button settings, miniplayer, remember-manual-speed added 2026-12-09). Published: https://github.com/azka226/genre-aware-video-speed (MIT). Decisions in §5.

---

## 1. Goal

A Chrome extension (Manifest V3) that sets the playback speed of HTML5 videos:

1. **YouTube live stream → speed starts at 1.0×**; manual keys still work
   (e.g. to catch up after pausing). Rules never raise it.
2. **YouTube normal video → speed chosen from your rules**, based on the video's
   genre (YouTube category), the channel, or a manual override.
3. **If the genre is wrong or missing, you can fix it by hand** — for this video
   or for the whole channel — and the extension remembers it.
4. **Keyboard control on any site**:
   `D` faster, `S` slower, `R` reset, etc. Keys are configurable.


---

## 2. Features

### 2.1 Speed rules (YouTube)
Resolution order — the first match wins:

| Priority | Rule | Example |
|---|---|---|
| 1 | **Live stream** → 1.0× (manual keys still allowed) | any live broadcast |
| 1b | **YouTube Short** → Shorts speed (default 2.0×; beats all rules below; blank = off) | any `/shorts/` video |
| 2 | **Speed saved for this video** | this lecture → 1.75× |
| 3 | **Genre set for this video** → that genre's speed | this video is *Podcast* |
| 4 | **Speed saved for this channel** | channel "X" → 1.5× |
| 5 | **Genre set for this channel** → that genre's speed | you tag channel "X" as *Education* |
| 6 | **YouTube's own category** → that genre's speed (if you set one) | *Music* → 1.0×, *Education* → 1.5× |
| 7 | **"Genre without a speed" default** — genre known (or no category), but no speed set for it | 1.25× |
| 8 | **YouTube default speed** — video data could not be read, or not a video page | 1.0× |

(Implementation note: anything set for one video beats anything set for its
channel. A manually set genre replaces YouTube's category completely.)

Outside YouTube a separate **"other sites" default speed** is used (§2.6).

- Genre list = YouTube's standard categories (Music, Gaming, Education,
  Science & Technology, News & Politics, Entertainment, Comedy, Howto & Style,
  People & Blogs, Film & Animation, Sports, Travel & Events, Pets & Animals,
  Autos & Vehicles, Nonprofits & Activism) **plus custom genres you create**
  (e.g. "Podcast", "Tutorial", "ASMR").
- Manual keyboard speed changes during a video are temporary (only that video),
  unless you press "save for this video / channel" in the popup.
- Three separate default settings: *genre without a speed*, *YouTube default*,
  *other sites default*.

### 2.2 Live-stream lock
- Detect live (not premieres already finished / not past-live VODs — those are
  normal videos).
- While live: speed starts at 1.0×; keys still work, overlay shows
  "LIVE · 1.3× (manual)". Rule-based speeds are never applied to live.
- YouTube sometimes resets speed itself; the extension listens for
  `ratechange` and re-applies the intended speed.

### 2.3 Keyboard shortcuts (all sites with `<video>`)
Defaults (all re-bindable in Options):

| Key | Action |
|---|---|
| `D` | speed +0.1 |
| `S` | speed −0.1 |
| `R` | reset to 1.0× (press again → back to previous speed) |
| `G` | jump to your "preferred speed" (e.g. 1.8×) |
| `Z` | rewind 10 s |
| `X` | forward 10 s |
| `V` | show / hide the speed overlay |

- Step size (0.1), min (0.1×) and max (16×, the browser limit) are settings.
- Keys are ignored while typing in a text box, search bar, or comment field.
- Small on-video overlay shows current speed + *why* (e.g. "1.5× · Education",
  "1.0× · LIVE", "1.75× · video override").
- Can be disabled per site (blocklist).

### 2.4 Popup (click the toolbar icon)
- Current video: detected genre, channel, live yes/no, current speed + reason.
- Buttons: **Set genre for this video**, **Set genre for this channel**,
  **Save current speed for this video / channel**, **Clear override**.
- Global on/off switch.

### 2.5 Options page
- Genre → speed table (add/rename/delete custom genres).
- Channel rules list, video overrides list (search, edit, delete).
- Default speed, step, min/max, preferred speed, key bindings, site blocklist.
- **Export / import settings as JSON** (backup, move to another PC).

### 2.6 Non-YouTube sites
- Keyboard control + **"other sites" default speed** (its own setting, e.g.
  1.0×). Optional per-site speed (e.g. udemy.com → 1.5×) can be added later.
- No genre detection outside YouTube.

---

## 3. Technical design

### 3.1 Stack
- Manifest V3, plain JavaScript (ES modules), **no build step**, no frameworks.
- Tests: Node's built-in test runner (`node --test`) — Node v24.18.0 is already
  installed, so no packages needed. Pure logic (rule resolver, key handling,
  storage migration) is tested; page interaction is tested manually in Chrome.

> Note: the current `CLAUDE.md` is the Python template (venv, pytest).
> If you approve this plan I will rewrite `CLAUDE.md` for this JS project.

### 3.2 Files
```
manifest.json
src/
  content/
    controller.js     find <video> elements, apply speed, keys, overlay (all sites)
    youtube.js        YouTube-specific: genre, channel, live detection, SPA navigation
    page-bridge.js    runs in the page ("MAIN" world) to read YouTube's player data
  lib/
    resolver.js       pure function: (video info, settings) → {speed, reason}
    storage.js        load/save settings, defaults, schema version
    keys.js           key binding parsing/matching
  popup/              popup.html / .js / .css
  options/            options.html / .js / .css
  background.js       service worker (messages, badge text)
tests/                node --test suites for lib/
doc/plan.md           this file
```

### 3.3 Getting YouTube data — **to be verified first, not assumed**
Per the project rule "never guess", these are candidate sources that I will
confirm on real YouTube pages (Phase 0) before writing code that depends on them:

| Need | Candidate source(s) |
|---|---|
| Category / genre | player response `microformat.playerMicroformatRenderer.category`; `<meta itemprop="genre">` |
| Live now | player response `videoDetails.isLive`; live badge in player; `video.duration === Infinity` |
| Channel id / name | player response `videoDetails.channelId` / `author` |
| Video id | URL `?v=` / `/shorts/` / `/live/` |
| Page change (YouTube is a single-page app) | `yt-navigate-finish` event; fallback: URL change watcher |

Known pitfall: `ytInitialPlayerResponse` in the page HTML is **stale** after you
click to another video (SPA navigation), so data must be read fresh from the
player after each navigation, and checked to belong to the current video id.

Also handle: ads (don't apply genre speed to ads, re-apply after), Shorts,
embedded YouTube players on other sites, miniplayer, multiple tabs.

### 3.4 Storage
- Everything in `chrome.storage.local` (changed during build: `storage.sync`
  allows only 8 KB per item, which the channel/video lists would exceed).
  Use Export/Import in the options page to move settings to another PC.
- Settings carry a `schemaVersion` so future changes can migrate old data.

### 3.5 Permissions (keep minimal)
`storage`, content scripts on `<all_urls>` (needed for keyboard control on every
site). No network access, no tracking, no remote code.

---

## 4. Phases (small, verified steps)

| Phase | Work | How it's verified |
|---|---|---|
| **0. Research** | Confirm on live YouTube pages where category / live / channel data really is; note exact field names. | Short findings note in `doc/youtube-data.md` with what was observed. |
| **1. Skeleton** | `manifest.json`, empty content script, load unpacked in Chrome. | Extension loads with no errors. |
| **2. Core speed control** | Find videos (incl. ones added later), apply speed, `D/S/R/G/Z/X/V` keys, overlay. Works on any site. | Manual test on YouTube + 1 other video site; unit tests for key logic. |
| **3. Resolver + storage** | Rule priority table (§2.1), defaults, schema. | `node --test` with cases: live, override, channel, manual genre, category, default. |
| **4. YouTube integration** | Read genre/channel/live, SPA navigation, ads, re-apply on `ratechange`. | Manual checklist: normal video, music video, live, past live, Short, ad, clicking video→video. |
| **5. Popup** | Show info, set genre/speed for video/channel. | Manual test: fix a wrong genre → speed changes immediately and is remembered after reload. |
| **6. Options page** | Genre table, custom genres, lists, key re-binding, import/export. | Manual test + unit tests for import validation. |
| **7. Polish** | Icons, edge cases, README with install steps. | Full manual checklist pass. |

Each phase ends with a short report of what was tested and what wasn't.

---

## 5. Decisions (2026-12-09)

1. Live: starts at 1.0×, **manual keys allowed**.
2. Manual genre fix: **per video + per channel** is enough (no title rules).
3. **Custom genres: yes.** Plus a default speed for genres with no speed set,
   and a separate default speed outside YouTube.
4. Not answered → assumed: keyboard control on **all sites**.
5. Not answered → assumed: default keys S/D/R/G/Z/X/V.
6. Not answered → assumed: D/S changes are **temporary** (this video only)
   unless saved from the popup.
7. Not answered → assumed: personal use (load unpacked).
8. Not answered → **no `git init`** until you ask.

## 6. Later decisions (2026-12-09)

- **Shorts:** own speed (default 2.0×), beats every saved rule; only live is above it.
- **Settings page:** edits are a draft; *Save settings* bar at the bottom (Ctrl+S).
- **Miniplayer:** keeps the video's speed (and manual speed) while browsing.
- **Remember manual speeds** (toggle, off by default): S/D, popup −/+ and the
  site's speed menu are saved 2 s after the last change, into the rule that
  decided the speed. R/G never saved. Live never saved. Outside YouTube →
  other-sites default. Site-made speed changes (no user click/key in the last
  2 s) are not saved.
