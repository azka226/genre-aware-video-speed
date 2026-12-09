# YouTube page data — verified findings

Checked 2026-12-09 by downloading real watch pages (desktop Chrome UA, en-US)
and parsing `var ytInitialPlayerResponse = {...}` from the HTML.

| Page | `videoDetails.isLive` | `videoDetails.isLiveContent` | `microformat…liveBroadcastDetails.isLiveNow` | `microformat…category` |
|---|---|---|---|---|
| Normal video (dQw4w9WgXcQ) | *absent* | `false` | *absent* | `Music` |
| Ended live stream / past-live VOD (jfKfPfyJRdk) | *absent* | `true` | `false` | `Music` |
| Live now (@LofiGirl/live → 4t4AQ15yj1M) | `true` | `true` | `true` | `Music` |
| Live now (@aljazeeraenglish/live → gCNeDWCI0vo) | `true` | `true` | `true` | `News & Politics` |

## Conclusions used in the code
- **Live now** = `videoDetails.isLive === true` OR
  `microformat.playerMicroformatRenderer.liveBroadcastDetails.isLiveNow === true`.
- **NOT usable for "live now"**: `isLiveContent` and
  `<meta itemprop="isLiveBroadcast" content="True">` — both are also true for an
  ended stream.
- **Category** = `microformat.playerMicroformatRenderer.category`
  (also in `<meta itemprop="genre" content="...">` in the initial HTML).
- **Channel** = `videoDetails.channelId` + `videoDetails.author`
  (same as `microformat…externalChannelId` / `ownerChannelName`).
- **Video id** = `videoDetails.videoId`.

## Verified in a real browser (headless Chrome 158, 2026-12-09, `tests/e2e/e2e.js`)
- `#movie_player.getPlayerResponse()` works and returns the current video
  after an in-page (no reload) navigation. On the very first page load it was
  not ready in time once, and the fetch fallback was used — both paths work.
- Channel live pages (`/@name/live`) keep that URL in the address bar (no
  `watch?v=`), so the id is not in the URL. Handled by fetching that URL.
- Category `People & Blogs` seen on a real page (third confirmed name).
- **Shorts** (`/shorts/`): one `<video>` inside `#shorts-player`, reused for
  every Short; ArrowDown moves to the next Short and changes the URL to
  `/shorts/<id>` without a page reload. `#shorts-player.getPlayerResponse()`
  returns the current Short's `videoId` and `category` (`Entertainment`,
  `Pets & Animals` seen). A hidden, empty `#movie_player` `<video>` (0×0) also
  exists on the page. Shorts are recognised by the `/shorts/<id>` URL.

- **Miniplayer** (click the YouTube logo while a video plays): the address
  becomes `/`, the SAME `<video>` inside `#movie_player` keeps playing (now
  inside `<ytd-miniplayer>`), and `<ytd-app>` gets the attribute
  `miniplayer-is-active`. `#movie_player.getPlayerResponse()` still reports
  the playing video. When the next video starts in the miniplayer, the same
  element fires `ended` → `emptied` → `loadstart`, the address stays `/`, and
  `getPlayerResponse()` reports the new video id.
- The address changes to `/` a moment BEFORE `miniplayer-is-active` is set, so
  a still-playing `#movie_player` video is also treated as "miniplayer".
- The `i` key also opens the miniplayer (verified in the e2e test).
- Closing the miniplayer (button aria-label "Close") removes the attribute;
  the page then counts as a normal non-video page (verified in the e2e test).
- YouTube's top bar is sometimes still a loading "shell" 10 s after page load,
  and the logo markup varies between loads — tests must wait for it.

## Not verified (handled defensively)
- Home-page hover previews (none appeared in headless Chrome). On YouTube the
  extension only changes speed on videos inside `#movie_player` /
  `#shorts-player`, so previews are left alone either way.
- `yt-navigate-finish` event — listened to, but URL polling is the real trigger.
- Full list of category names: only `Music`, `News & Politics`,
  `People & Blogs`, `Entertainment`, `Pets & Animals` were seen.
  The built-in genre list uses YouTube's standard category names; any category
  that does not match is still shown in the popup and can be given a speed.
- Ad detection — not implemented; ads currently play at the resolved speed.
