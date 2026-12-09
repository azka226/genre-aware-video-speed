// YouTube: watch for video changes (YouTube is a single-page app) and get the
// video's info (genre, channel, live) for the resolver.
(function (root) {
  'use strict';
  const VSG = root.VSG;
  const cache = new Map(); // videoId -> info
  let reqSeq = 0;

  function askBridge(videoId, timeoutMs) {
    return new Promise((resolve) => {
      const reqId = 'r' + (++reqSeq) + '-' + Date.now();
      const onResp = (e) => {
        let d;
        try { d = JSON.parse(e.detail); } catch (err) { return; }
        if (d.reqId !== reqId) return;
        document.removeEventListener('vsg-response', onResp);
        clearTimeout(timer);
        resolve(d);
      };
      const timer = setTimeout(() => { document.removeEventListener('vsg-response', onResp); resolve(null); }, timeoutMs);
      document.addEventListener('vsg-response', onResp);
      document.dispatchEvent(new CustomEvent('vsg-request', { detail: JSON.stringify({ reqId, videoId }) }));
    });
  }

  async function fetchWatchPage(videoId) {
    // Same-origin on www.youtube.com (verified page format). From other YouTube
    // hosts (m., youtube-nocookie embeds) this is cross-origin and may fail →
    // caller then uses the YouTube default speed.
    const url = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
    const res = await fetch(url, { credentials: 'include' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return VSG.infoFromPlayerResponse(VSG.playerResponseFromHtml(await res.text()));
  }

  async function getInfo(videoId, isCurrent) {
    if (cache.has(videoId)) return cache.get(videoId);
    // 1) Live player object (fast). The player may still hold the previous
    //    video right after navigation, so retry for a short while.
    for (let i = 0; i < 8 && isCurrent(); i++) {
      const d = await askBridge(videoId, 300);
      const info = d && d.pr ? VSG.infoFromPlayerResponse(d.pr) : null;
      if (info && info.videoId === videoId) {
        info.source = d.source;
        cache.set(videoId, info);
        return info;
      }
      await new Promise((r) => setTimeout(r, 250));
    }
    if (!isCurrent()) return null;
    // 2) Fallback: fetch the watch page and parse it (verified method).
    try {
      const info = await fetchWatchPage(videoId);
      if (info && info.videoId === videoId) {
        info.source = 'fetch';
        cache.set(videoId, info);
        return info;
      }
    } catch (e) {
      console.debug('[GenreAwareVideoSpeed] fetch fallback failed', e);
    }
    return { site: 'youtube', videoId, dataUnavailable: true, source: 'none' };
  }

  // Miniplayer: the address is a non-video page (e.g. "/") while the video keeps
  // playing. Verified: <ytd-app> gets the 'miniplayer-is-active' attribute and
  // #movie_player.getPlayerResponse() still reports the playing video (also
  // after the next video starts in the miniplayer). See doc/youtube-data.md.
  function miniplayerActive() {
    const app = document.querySelector('ytd-app');
    return !!(app && app.hasAttribute('miniplayer-is-active'));
  }

  function mainVideoPlaying() {
    const v = document.querySelector('#movie_player video');
    return !!(v && v.currentSrc && !v.paused && !v.ended);
  }

  async function playerVideoId() {
    const d = await askBridge('*', 300);
    return (d && d.pr && d.pr.videoDetails && d.pr.videoDetails.videoId) || null;
  }

  // /@channel/live etc. — no id in the URL. The live player object may still
  // hold a previous video, so use the verified method: fetch this URL, parse it.
  async function getChannelLiveInfo(href, key) {
    if (cache.has(key)) return cache.get(key);
    try {
      const res = await fetch(href, { credentials: 'include' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const info = VSG.infoFromPlayerResponse(VSG.playerResponseFromHtml(await res.text()));
      if (info) {
        info.source = 'fetch-channel-live';
        cache.set(key, info);
        return info;
      }
    } catch (e) {
      console.debug('[GenreAwareVideoSpeed] channel live fetch failed', e);
    }
    return { site: 'youtube', videoId: key, dataUnavailable: true, source: 'none' };
  }

  /**
   * Start watching. onInfo(info) is called with:
   *   { site:'youtube', videoId:null }                        – no video page
   *   { site:'youtube', videoId, pending:true }               – new video, info loading
   *   { site:'youtube', videoId, category, isLive, ... }      – info ready
   */
  function start(onInfo) {
    let current; // undefined = not checked yet; else video id, 'live:<url>' or null
    let busy = false, again = false;
    const check = async () => {
      if (busy) { again = true; return; }
      busy = true;
      try {
        const href = location.href.split('#')[0];
        let id = VSG.videoIdFromUrl(href);
        // No video in the address, but the miniplayer is playing one: keep
        // following that video (same id as before → speed is kept as it was).
        // The address changes a moment BEFORE YouTube sets 'miniplayer-is-active'
        // (seen in tests), so a main-player video that is still playing counts too.
        if (!id && !VSG.isChannelLiveUrl(href) && (miniplayerActive() || mainVideoPlaying())) id = await playerVideoId();
        const key = id || (VSG.isChannelLiveUrl(href) ? 'live:' + href : null);
        if (key === current) return;
        current = key;
        if (!key) { onInfo({ site: 'youtube', videoId: null }); return; }
        const isShort = VSG.isShortsUrl(href);
        onInfo({ site: 'youtube', videoId: key, pending: true, isShort });
        const isCurrent = () => current === key;
        const job = id ? getInfo(id, isCurrent) : getChannelLiveInfo(href, key);
        job.then((info) => { if (info && isCurrent()) onInfo(Object.assign({}, info, { isShort })); });
      } finally {
        busy = false;
        if (again) { again = false; check(); }
      }
    };
    check();
    setInterval(check, 500);
    document.addEventListener('yt-navigate-finish', check); // unverified event, harmless if never fired
    root.addEventListener('popstate', check);
    // A new video starting (e.g. next video inside the miniplayer, where the
    // address does not change) → check right away instead of waiting ≤500 ms.
    document.addEventListener('loadstart', check, true);
    return { refresh: () => { cache.delete(current); const c = current; current = undefined; if (c !== undefined) check(); } };
  }

  root.VSG = Object.assign(root.VSG || {}, { youtube: { start } });
})(globalThis);
