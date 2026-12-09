// chrome.storage wrapper (browser only). Everything lives in storage.local:
// storage.sync has an 8 KB-per-item limit that channel/video lists would hit.
(function (root) {
  'use strict';
  const VSG = root.VSG;
  const KEY_SETTINGS = 'settings';
  const KEY_VIDEOS = 'videoOverrides';

  async function loadAll() {
    const data = await chrome.storage.local.get([KEY_SETTINGS, KEY_VIDEOS]);
    return {
      settings: VSG.normalizeSettings(data[KEY_SETTINGS]),
      videoOverrides: VSG.normalizeVideoOverrides(data[KEY_VIDEOS]),
    };
  }

  async function saveSettings(settings) {
    const clean = VSG.normalizeSettings(settings);
    await chrome.storage.local.set({ [KEY_SETTINGS]: clean });
    return clean;
  }

  async function saveVideoOverrides(v) {
    const clean = VSG.normalizeVideoOverrides(v);
    await chrome.storage.local.set({ [KEY_VIDEOS]: clean });
    return clean;
  }

  /** Read-modify-write. fn receives a copy and may mutate it or return a new one. */
  async function updateSettings(fn) {
    const { settings } = await loadAll();
    const r = fn(settings);
    return saveSettings(r === undefined ? settings : r);
  }

  async function updateVideoOverrides(fn) {
    const { videoOverrides } = await loadAll();
    const r = fn(videoOverrides);
    return saveVideoOverrides(r === undefined ? videoOverrides : r);
  }

  function onChange(cb) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && (changes[KEY_SETTINGS] || changes[KEY_VIDEOS])) cb();
    });
  }

  /** Export file content (pretty JSON). */
  async function exportJson() {
    const all = await loadAll();
    return JSON.stringify({ app: 'genre-aware-video-speed', exportedAt: new Date().toISOString(), ...all }, null, 2);
  }

  /** Import from file text; throws on invalid JSON. Returns counts for the UI. */
  async function importJson(text) {
    const data = JSON.parse(text);
    if (!data || typeof data !== 'object' || !data.settings) throw new Error('Not a settings export file (no "settings" field).');
    const settings = await saveSettings(data.settings);
    const videos = await saveVideoOverrides(data.videoOverrides || {});
    return { channels: Object.keys(settings.channelRules).length, videos: Object.keys(videos).length, genres: settings.genres.length };
  }

  async function resetAll() {
    await chrome.storage.local.remove([KEY_SETTINGS, KEY_VIDEOS]);
  }

  root.VSG = Object.assign(root.VSG || {}, {
    store: { loadAll, saveSettings, saveVideoOverrides, updateSettings, updateVideoOverrides, onChange, exportJson, importJson, resetAll },
  });
})(globalThis);
