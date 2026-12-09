// Decide which speed a video should get, and why. Pure function, no browser APIs.
(function (root) {
  'use strict';

  const D = (typeof module !== 'undefined' && module.exports) ? require('./defaults.js') : root.VSG;

  function findGenre(settings, name) {
    if (!name) return null;
    return settings.genres.find((g) => D.sameName(g.name, name)) || null;
  }

  /**
   * @param {object|null} info  { site: 'youtube'|'other', videoId, channelId,
   *                              channelName, category, isLive, isShort, dataUnavailable }
   *                            For YouTube, null/undefined fields mean "not known yet".
   * @param {object} settings   normalised settings (defaults.normalizeSettings)
   * @param {object} videoOverrides  { [videoId]: { speed?, genre? } }
   * @returns {{speed:number, reason:string, rule:string, genre:string|null, genreSource:string|null}}
   *   rule: 'other' | 'youtube-default' | 'live' | 'shorts' | 'video-speed' | 'video-genre'
   *         | 'channel-speed' | 'channel-genre' | 'category' | 'unset-genre'
   */
  function resolveSpeed(info, settings, videoOverrides) {
    videoOverrides = videoOverrides || {};
    if (!info || info.site !== 'youtube') {
      return { speed: settings.otherSitesSpeed, reason: 'Other-site default', rule: 'other', genre: null, genreSource: null };
    }
    if (!info.videoId) {
      return { speed: settings.youtubeDefaultSpeed, reason: 'YouTube default', rule: 'youtube-default', genre: null, genreSource: null };
    }

    const vo = videoOverrides[info.videoId] || {};
    const cr = (info.channelId && settings.channelRules[info.channelId]) || {};

    // Effective genre: video > channel > YouTube category.
    let genre = null, genreSource = null;
    if (vo.genre) { genre = vo.genre; genreSource = 'video'; }
    else if (cr.genre) { genre = cr.genre; genreSource = 'channel'; }
    else if (info.category) { genre = info.category; genreSource = 'youtube'; }
    const out = (speed, reason, rule) => ({ speed, reason, rule, genre, genreSource });

    if (info.isLive === true) return out(settings.liveSpeed, 'LIVE', 'live');

    // User's choice: the Shorts speed beats every saved rule (only live is above it).
    if (info.isShort === true && typeof settings.shortsSpeed === 'number') return out(settings.shortsSpeed, 'Shorts', 'shorts');

    if (typeof vo.speed === 'number') return out(vo.speed, 'Saved for this video', 'video-speed');

    const vg = vo.genre ? findGenre(settings, vo.genre) : null;
    if (vg && typeof vg.speed === 'number') return out(vg.speed, `Genre ${vg.name} (set for video)`, 'video-genre');

    if (typeof cr.speed === 'number') return out(cr.speed, 'Saved for this channel', 'channel-speed');

    if (!vo.genre && cr.genre) {
      const cg = findGenre(settings, cr.genre);
      if (cg && typeof cg.speed === 'number') return out(cg.speed, `Genre ${cg.name} (set for channel)`, 'channel-genre');
    }

    if (genreSource === 'youtube') {
      const g = findGenre(settings, info.category);
      if (g && typeof g.speed === 'number') return out(g.speed, `Genre ${g.name}`, 'category');
    }

    if (info.dataUnavailable === true && !genre) {
      // Player data could not be read at all (only the video id is known).
      return out(settings.youtubeDefaultSpeed, 'YouTube default (genre not detected)', 'youtube-default');
    }
    return out(settings.unsetGenreSpeed, genre ? `Genre ${genre} has no speed` : 'No genre', 'unset-genre');
  }

  const api = { resolveSpeed, findGenre };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.VSG = Object.assign(root.VSG || {}, api);
})(typeof globalThis !== 'undefined' ? globalThis : this);
