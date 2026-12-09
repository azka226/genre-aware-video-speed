# Genre-Aware Video Speed

A Chrome / Brave extension (Manifest V3) that sets video playback speed:

- **YouTube live streams** start at **1.0×** (speed keys still work, e.g. to catch up).
- **YouTube Shorts** play at **2.0×** by default (changeable; beats saved rules).
- **Miniplayer** keeps the video's speed when you browse YouTube while it plays.
- **YouTube videos** get a speed from **your rules**: the video's genre
  (YouTube category), a genre you set yourself, or a speed you saved for the
  video or the channel.
- **Wrong or missing genre?** Fix it from the toolbar popup, for one video or
  for a whole channel. Create your own genres (e.g. *Podcast*, *Lecture*).
- **Keyboard control on every site** with a `<video>` (speed up/down, reset, skip).
- **Optional: remember manual speeds** — adjust with S/D and it is saved into the rule that decided the speed.
- **Other sites** use their own default speed.

> 🤖 Built by AI with human supervision — see [How this project was made](#how-this-project-was-made).

## Install (no Web Store)
See **[doc/install-unpacked-extension.md](doc/install-unpacked-extension.md)**
(Chrome and Brave). Short version: `chrome://extensions` → Developer mode →
**Load unpacked** → select this folder.

## Keyboard shortcuts (change them in Settings)
| Key | Action |
|---|---|
| `D` | speed + 0.1 |
| `S` | speed − 0.1 |
| `R` | reset to 1.0× (press again → back) |
| `G` | preferred speed, default 1.8× (press again → back) |
| `Z` / `X` | rewind / advance 10 s |
| `V` | keep the speed overlay visible / hide it |

Keys are ignored while you type in a text box, and when Ctrl/Alt/Shift is held.
A key press changes the speed of **this video only** — unless *Remember speeds I
set manually* is on (below). You can also save speeds from the popup.

### Remember speeds I set manually (off by default)
Turn it on in Settings or with the **Remember** checkbox in the popup. When you
change the speed with **S/D**, the popup's **−/+**, or the site's own speed menu,
the new speed is saved **2 s after you stop**, into the rule that decided the
speed — the overlay shows e.g. `Saved 1.7× to genre Music`:

| Speed came from | Saved to |
|---|---|
| a genre (YouTube category, or a genre you set) | that genre's speed |
| genre with no speed yet | that genre (the shared default is not changed) |
| channel speed / video speed | that channel / that video |
| Shorts | Shorts speed |
| other sites | other-sites default |
| live stream | never saved |

**R** and **G** are temporary jumps and are never saved. A speed change the
site makes by itself (without a click or key press from you) is not saved.

## How the speed is chosen (YouTube)
First match wins:

1. Live stream → live speed (1.0×)
2. YouTube Short → Shorts speed (2.0×; blank in Settings = use the rules below)
3. Speed saved for this video
4. Genre set for this video → that genre's speed
5. Speed saved for this channel
6. Genre set for this channel → that genre's speed
7. YouTube's category → that genre's speed
8. Genre has no speed set (or no category) → *"genre without a speed"* default
9. Video data could not be read / not a video page → *YouTube default*

Outside YouTube: the *other sites* default. The overlay and the popup always
show the speed **and the reason** (e.g. `1.5× · Genre Education`).

## Popup (toolbar icon)
Shows the current speed and why, the video's channel, YouTube category and
the genre used. Buttons: set genre for this video / whole channel, add a new
genre, save a speed for this video / channel / genre, clear saved rules,
turn the extension off, disable it on the current site.

## Settings page
Default speeds, genre table (custom genres), channel rules, video overrides,
key bindings, disabled sites, **export / import** (JSON backup), reset.

All data is stored locally in the browser (`chrome.storage.local`). The
extension makes no network requests except to YouTube itself (to read a
video's genre when the page's player data is not available).

## Development
Plain JavaScript, no build step, no npm dependencies. Node 24 for tests.

```
node --test               # unit tests (no internet)
node tests/e2e/e2e.js     # real-browser test: headless Chrome, throwaway profile, needs internet
```

```
manifest.json
src/lib/        pure logic: defaults, resolver (rule order), keys, YouTube parsing, storage
src/content/    content scripts: controller (all sites), youtube, page-bridge (YouTube page world)
src/popup/      toolbar popup
src/options/    settings page
tests/          unit tests, fixtures from real YouTube pages, e2e/
doc/            plan, YouTube data findings, install tutorial
```

YouTube field names were verified on real pages — see
[doc/youtube-data.md](doc/youtube-data.md).

## Known limits
- Ads play at the video's speed (ads are not detected).
- Not tested yet: youtube-nocookie embeds, m.youtube.com.
  On youtube-nocookie / m.youtube.com the genre may not be readable → the
  YouTube default speed is used.
- Videos inside shadow DOM (some custom players) are not found.

## How this project was made
- **Code:** written by AI (Claude, by Anthropic) under human supervision: a
  human defined the features, made the design decisions, tested the extension
  in the browser and reviewed every change before it was published.
- **Documentation:** this README and the install tutorial
  ([doc/install-unpacked-extension.md](doc/install-unpacked-extension.md))
  were written fully by AI.

## License
[MIT](LICENSE) — free to use, modify and share. Contributions welcome.
