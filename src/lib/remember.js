// "Remember speeds I set manually": decide WHERE a manual speed is saved, and
// apply it to settings / video overrides. Pure, no browser APIs.
// Rule (user's decision, 2026-12-09): save into whichever rule decided the
// current speed. Live is never saved. Outside YouTube → other-sites default.
(function (root) {
  'use strict';

  const D = (typeof module !== 'undefined' && module.exports) ? require('./defaults.js') : root.VSG;
  const isRealVideoId = (id) => typeof id === 'string' && /^[A-Za-z0-9_-]{11}$/.test(id);

  /**
   * @param {object} resolved  resolver output for the video ({ rule, genre })
   * @param {object} info      page info ({ site, videoId, channelId, channelName, title })
   * @returns {null | { kind: 'genre'|'channel'|'video'|'shorts'|'other', label: string, name?: string, id?: string }}
   */
  function saveTarget(resolved, info) {
    if (!resolved || !info) return null;
    const video = () => (isRealVideoId(info.videoId) ? { kind: 'video', id: info.videoId, label: 'this video' } : null);
    const genre = () => (resolved.genre ? { kind: 'genre', name: resolved.genre, label: `genre ${resolved.genre}` } : null);
    switch (resolved.rule) {
      case 'live': return null;
      case 'shorts': return { kind: 'shorts', label: 'Shorts speed' };
      case 'other': return { kind: 'other', label: 'other-sites default' };
      case 'video-speed': return video();
      case 'channel-speed':
        return info.channelId ? { kind: 'channel', id: info.channelId, label: 'this channel' } : null;
      case 'video-genre':
      case 'channel-genre':
      case 'category':
        return genre();
      case 'unset-genre':
        // The genre gets its own speed; the shared "genre without a speed"
        // default is left alone. No genre at all → this video.
        return genre() || video();
      case 'youtube-default':
        // Video data unreadable → this video. Non-video page → nothing.
        return video();
      default: return null;
    }
  }

  /**
   * Apply a save. Mutates and returns { settings, videoOverrides } (pass copies).
   * info supplies title/channel names for the lists in the settings page.
   */
  function applySave(target, speed, settings, videoOverrides, info) {
    const sp = D.cleanSpeed(speed, null);
    if (!target || sp === null) return { settings, videoOverrides };
    switch (target.kind) {
      case 'shorts': settings.shortsSpeed = sp; break;
      case 'other': settings.otherSitesSpeed = sp; break;
      case 'genre': {
        const g = settings.genres.find((x) => D.sameName(x.name, target.name));
        if (g) g.speed = sp; else settings.genres.push({ name: target.name, speed: sp, custom: true });
        break;
      }
      case 'channel': {
        const r = settings.channelRules[target.id] || { name: (info && info.channelName) || target.id };
        r.speed = sp;
        settings.channelRules[target.id] = r;
        break;
      }
      case 'video': {
        const o = videoOverrides[target.id] || {};
        if (info && info.title) o.title = info.title;
        if (info && info.channelName) o.channelName = info.channelName;
        o.speed = sp;
        videoOverrides[target.id] = o;
        break;
      }
    }
    return { settings, videoOverrides };
  }

  const api = { saveTarget, applySave };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.VSG = Object.assign(root.VSG || {}, api);
})(typeof globalThis !== 'undefined' ? globalThis : this);
