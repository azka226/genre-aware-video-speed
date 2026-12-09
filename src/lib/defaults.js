// Default settings, genre list and settings normalisation.
// Classic script (no ES modules) so it works in content scripts, extension
// pages (<script src>) and Node tests (require).
(function (root) {
  'use strict';

  const SCHEMA_VERSION = 1;

  // Browser limits for HTMLMediaElement.playbackRate in Chrome: 0.0625 – 16.
  const HARD_MIN = 0.07;
  const HARD_MAX = 16;

  // YouTube's standard category names. Only "Music" and "News & Politics" were
  // confirmed on real pages (doc/youtube-data.md); a category that does not
  // match any genre is still shown in the popup and can be given a speed.
  const YOUTUBE_CATEGORIES = [
    'Film & Animation', 'Autos & Vehicles', 'Music', 'Pets & Animals', 'Sports',
    'Travel & Events', 'Gaming', 'People & Blogs', 'Comedy', 'Entertainment',
    'News & Politics', 'Howto & Style', 'Education', 'Science & Technology',
    'Nonprofits & Activism',
  ];

  // Default key bindings use KeyboardEvent.code (physical key).
  const DEFAULT_KEYS = {
    slower: 'KeyS',
    faster: 'KeyD',
    reset: 'KeyR',
    preferred: 'KeyG',
    rewind: 'KeyZ',
    advance: 'KeyX',
    toggleOverlay: 'KeyV',
  };

  const ACTION_LABELS = {
    slower: 'Decrease speed',
    faster: 'Increase speed',
    reset: 'Reset to 1.0× (press again to go back)',
    preferred: 'Preferred speed (press again to go back)',
    rewind: 'Rewind',
    advance: 'Advance',
    toggleOverlay: 'Show / hide speed overlay',
  };

  function defaultSettings() {
    return {
      schemaVersion: SCHEMA_VERSION,
      enabled: true,
      // Speed for a YouTube video whose genre is known (or unknown) but has no
      // speed set.
      unsetGenreSpeed: 1.0,
      // Speed for YouTube when nothing else applies (e.g. data not readable).
      youtubeDefaultSpeed: 1.0,
      // Speed on every site that is not YouTube.
      otherSitesSpeed: 1.0,
      liveSpeed: 1.0,
      // YouTube Shorts: beats every rule except live. null = Shorts use the normal rules.
      shortsSpeed: 2.0,
      step: 0.1,
      minSpeed: 0.1,
      maxSpeed: 16,
      preferredSpeed: 1.8,
      seekSeconds: 10,
      showOverlayOnChange: true,
      // Save manual speed changes (S/D, popup −/+, site speed menu) into the rule
      // that decided the speed, 2 s after the last change. Off by default.
      rememberManual: false,
      keys: Object.assign({}, DEFAULT_KEYS),
      blockedSites: [],
      // [{ name, speed: number|null, custom: bool }]
      genres: YOUTUBE_CATEGORIES.map((name) => ({ name, speed: null, custom: false })),
      // { [channelId]: { name, speed?: number, genre?: string } }
      channelRules: {},
    };
  }

  function isNum(x) {
    return typeof x === 'number' && Number.isFinite(x);
  }

  function clamp(x, lo, hi) {
    return Math.min(hi, Math.max(lo, x));
  }

  function roundSpeed(x) {
    return Math.round(x * 100) / 100;
  }

  function cleanSpeed(x, fallback) {
    if (typeof x === 'string' && x.trim() !== '') x = Number(x);
    if (!isNum(x)) return fallback;
    return roundSpeed(clamp(x, HARD_MIN, HARD_MAX));
  }

  function sameName(a, b) {
    return String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
  }

  // Take anything (stored / imported data, possibly old or broken) and return a
  // complete, valid settings object. Unknown fields are dropped.
  function normalizeSettings(raw) {
    const d = defaultSettings();          // read-only fallback values
    if (!raw || typeof raw !== 'object') return d;
    const s = defaultSettings();          // the object being built

    if (typeof raw.enabled === 'boolean') s.enabled = raw.enabled;
    if (typeof raw.showOverlayOnChange === 'boolean') s.showOverlayOnChange = raw.showOverlayOnChange;
    if (typeof raw.rememberManual === 'boolean') s.rememberManual = raw.rememberManual;
    for (const k of ['unsetGenreSpeed', 'youtubeDefaultSpeed', 'otherSitesSpeed', 'liveSpeed', 'preferredSpeed', 'minSpeed', 'maxSpeed']) {
      s[k] = cleanSpeed(raw[k], d[k]);
    }
    if ('shortsSpeed' in raw) s.shortsSpeed = raw.shortsSpeed === null || raw.shortsSpeed === '' ? null : cleanSpeed(raw.shortsSpeed, d.shortsSpeed);
    if (s.minSpeed > s.maxSpeed) { s.minSpeed = d.minSpeed; s.maxSpeed = d.maxSpeed; }
    s.step = isNum(Number(raw.step)) && Number(raw.step) > 0 ? roundSpeed(clamp(Number(raw.step), 0.01, 4)) : d.step;
    s.seekSeconds = isNum(Number(raw.seekSeconds)) && Number(raw.seekSeconds) > 0 ? clamp(Number(raw.seekSeconds), 1, 600) : d.seekSeconds;

    if (raw.keys && typeof raw.keys === 'object') {
      for (const action of Object.keys(DEFAULT_KEYS)) {
        const v = raw.keys[action];
        if (typeof v === 'string') s.keys[action] = v; // '' = unbound
      }
    }

    if (Array.isArray(raw.blockedSites)) {
      s.blockedSites = raw.blockedSites.filter((x) => typeof x === 'string' && x.trim())
        .map((x) => x.trim().toLowerCase());
    }

    if (Array.isArray(raw.genres)) {
      const out = [];
      for (const g of raw.genres) {
        if (!g || typeof g.name !== 'string' || !g.name.trim()) continue;
        const name = g.name.trim();
        if (out.some((o) => sameName(o.name, name))) continue;
        const speed = g.speed === null || g.speed === undefined || g.speed === '' ? null : cleanSpeed(g.speed, null);
        const builtin = YOUTUBE_CATEGORIES.some((c) => sameName(c, name));
        out.push({ name, speed, custom: !builtin });
      }
      // Built-in categories can't be lost.
      for (const c of YOUTUBE_CATEGORIES) {
        if (!out.some((o) => sameName(o.name, c))) out.push({ name: c, speed: null, custom: false });
      }
      s.genres = out;
    }

    if (raw.channelRules && typeof raw.channelRules === 'object') {
      for (const [id, r] of Object.entries(raw.channelRules)) {
        if (!r || typeof r !== 'object') continue;
        const rule = { name: typeof r.name === 'string' ? r.name : id };
        const sp = cleanSpeed(r.speed, null);
        if (sp !== null) rule.speed = sp;
        if (typeof r.genre === 'string' && r.genre.trim()) rule.genre = r.genre.trim();
        if (rule.speed !== undefined || rule.genre !== undefined) s.channelRules[id] = rule;
      }
    }
    return s;
  }

  // { [videoId]: { title?, channelName?, speed?, genre? } }
  function normalizeVideoOverrides(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object') return out;
    for (const [id, r] of Object.entries(raw)) {
      if (!r || typeof r !== 'object') continue;
      const o = {};
      if (typeof r.title === 'string') o.title = r.title;
      if (typeof r.channelName === 'string') o.channelName = r.channelName;
      const sp = cleanSpeed(r.speed, null);
      if (sp !== null) o.speed = sp;
      if (typeof r.genre === 'string' && r.genre.trim()) o.genre = r.genre.trim();
      if (o.speed !== undefined || o.genre !== undefined) out[id] = o;
    }
    return out;
  }

  const api = {
    SCHEMA_VERSION, HARD_MIN, HARD_MAX, YOUTUBE_CATEGORIES, DEFAULT_KEYS, ACTION_LABELS,
    defaultSettings, normalizeSettings, normalizeVideoOverrides,
    clamp, roundSpeed, cleanSpeed, sameName,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.VSG = Object.assign(root.VSG || {}, api);
})(typeof globalThis !== 'undefined' ? globalThis : this);
