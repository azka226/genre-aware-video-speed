// YouTube helpers: video id from URL, player-response parsing.
// Field names verified on real pages — see doc/youtube-data.md.
(function (root) {
  'use strict';

  const ID_RE = /^[A-Za-z0-9_-]{11}$/;

  /** Video id from a YouTube URL (watch, shorts, live, embed, youtu.be), else null. */
  function videoIdFromUrl(href) {
    let u;
    try { u = new URL(href); } catch (e) { return null; }
    const host = u.hostname.toLowerCase();
    let id = null;
    if (host === 'youtu.be') {
      id = u.pathname.split('/')[1] || null;
    } else if (/(^|\.)youtube(-nocookie)?\.com$/.test(host)) {
      if (u.pathname === '/watch') id = u.searchParams.get('v');
      else {
        const m = u.pathname.match(/^\/(shorts|live|embed|v)\/([^/?#]+)/);
        if (m) id = m[2];
      }
    }
    return id && ID_RE.test(id) ? id : null;
  }

  /**
   * Channel "live" pages (/@name/live, /channel/ID/live, /c/name/live, /user/name/live)
   * play the channel's current stream without a video id in the URL.
   * Verified: www.youtube.com/@LofiGirl/live serves ytInitialPlayerResponse.
   */
  function isChannelLiveUrl(href) {
    let u;
    try { u = new URL(href); } catch (e) { return false; }
    if (!/(^|\.)youtube\.com$/i.test(u.hostname)) return false;
    return /^\/(@[^/]+|channel\/[^/]+|c\/[^/]+|user\/[^/]+)\/live\/?$/.test(u.pathname);
  }

  /** youtube.com/shorts/<id> */
  function isShortsUrl(href) {
    let u;
    try { u = new URL(href); } catch (e) { return false; }
    return /(^|\.)youtube\.com$/i.test(u.hostname) && /^\/shorts\/[A-Za-z0-9_-]{11}(\/|$)/.test(u.pathname);
  }

  function isYouTubeHost(hostname) {
    return /(^|\.)youtube(-nocookie)?\.com$/i.test(hostname || '');
  }

  /**
   * Find `<marker> = {...}` in a page's HTML and return the parsed object.
   * Walks the braces (respecting JSON strings) instead of using a regex, so
   * trailing JavaScript after the object does not matter.
   */
  function extractJsonAfter(html, marker) {
    const at = html.indexOf(marker);
    if (at < 0) return null;
    let i = html.indexOf('{', at + marker.length);
    if (i < 0) return null;
    // Only whitespace and '=' allowed between marker and '{'.
    if (!/^\s*=\s*$/.test(html.slice(at + marker.length, i))) return null;
    let depth = 0, inStr = false, esc = false;
    for (let j = i; j < html.length; j++) {
      const c = html[j];
      if (inStr) {
        if (esc) esc = false;
        else if (c === '\\') esc = true;
        else if (c === '"') inStr = false;
        continue;
      }
      if (c === '"') inStr = true;
      else if (c === '{') depth++;
      else if (c === '}') {
        depth--;
        if (depth === 0) {
          try { return JSON.parse(html.slice(i, j + 1)); } catch (e) { return null; }
        }
      }
    }
    return null;
  }

  function playerResponseFromHtml(html) {
    return extractJsonAfter(html, 'var ytInitialPlayerResponse');
  }

  /** Reduce a player response to what the extension needs, or null if unusable. */
  function infoFromPlayerResponse(pr) {
    if (!pr || typeof pr !== 'object' || !pr.videoDetails || !pr.videoDetails.videoId) return null;
    const vd = pr.videoDetails;
    const mf = (pr.microformat && pr.microformat.playerMicroformatRenderer) || {};
    const lbd = mf.liveBroadcastDetails || {};
    return {
      site: 'youtube',
      videoId: vd.videoId,
      title: typeof vd.title === 'string' ? vd.title : null,
      channelId: vd.channelId || mf.externalChannelId || null,
      channelName: vd.author || mf.ownerChannelName || null,
      category: typeof mf.category === 'string' && mf.category ? mf.category : null,
      // isLiveContent is also true for ended streams, so it is NOT used.
      isLive: vd.isLive === true || lbd.isLiveNow === true,
    };
  }

  const api = { videoIdFromUrl, isChannelLiveUrl, isShortsUrl, isYouTubeHost, extractJsonAfter, playerResponseFromHtml, infoFromPlayerResponse };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.VSG = Object.assign(root.VSG || {}, api);
})(typeof globalThis !== 'undefined' ? globalThis : this);
