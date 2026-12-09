// Runs in the YouTube page's own JS world ("MAIN"), so it can read the player
// object. Answers requests from the content script with a trimmed player
// response. Data is passed as a JSON string (safe across JS worlds).
//
// UNVERIFIED API: #movie_player.getPlayerResponse(). The content script only
// trusts a result whose videoId equals the id in the URL, and otherwise falls
// back to fetching the watch page (verified method, doc/youtube-data.md).
(function () {
  'use strict';
  if (window.__vsgBridge) return;
  window.__vsgBridge = true;

  function trim(pr) {
    if (!pr || !pr.videoDetails) return null;
    const vd = pr.videoDetails;
    const mf = (pr.microformat && pr.microformat.playerMicroformatRenderer) || {};
    return {
      videoDetails: {
        videoId: vd.videoId, title: vd.title, author: vd.author, channelId: vd.channelId,
        isLive: vd.isLive, isLiveContent: vd.isLiveContent,
      },
      microformat: { playerMicroformatRenderer: {
        category: mf.category, ownerChannelName: mf.ownerChannelName,
        externalChannelId: mf.externalChannelId, liveBroadcastDetails: mf.liveBroadcastDetails,
      } },
    };
  }

  function candidates() {
    const out = [];
    for (const id of ['movie_player', 'shorts-player']) {
      const p = document.getElementById(id);
      try {
        if (p && typeof p.getPlayerResponse === 'function') out.push({ src: id + '.getPlayerResponse', pr: p.getPlayerResponse() });
      } catch (e) { /* ignore */ }
    }
    if (window.ytInitialPlayerResponse) out.push({ src: 'ytInitialPlayerResponse', pr: window.ytInitialPlayerResponse });
    return out;
  }

  document.addEventListener('vsg-request', (e) => {
    let req;
    try { req = JSON.parse(e.detail); } catch (err) { return; }
    let found = null;
    const seen = [];
    for (const c of candidates()) {
      const id = c.pr && c.pr.videoDetails && c.pr.videoDetails.videoId;
      seen.push(c.src + '=' + id);
      // '*' = "whatever the main player holds now" (miniplayer). Only the live
      // player object is trusted for that, never the stale initial data.
      const any = req.videoId === '*' && c.src === 'movie_player.getPlayerResponse';
      if (id && (any || id === req.videoId)) { found = c; break; }
    }
    document.dispatchEvent(new CustomEvent('vsg-response', {
      detail: JSON.stringify({ reqId: req.reqId, source: found ? found.src : null, seen, pr: found ? trim(found.pr) : null }),
    }));
  });
})();
