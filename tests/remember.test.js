const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../src/lib/defaults.js');
const { resolveSpeed } = require('../src/lib/resolver.js');
const { saveTarget, applySave } = require('../src/lib/remember.js');

const VID = 'aaaaaaaaaaa';
const info = (o) => Object.assign({ site: 'youtube', videoId: VID, channelId: 'UC1', channelName: 'Chan', title: 'T', category: 'Education', isLive: false }, o);
function settings(patch) {
  const s = D.defaultSettings();
  s.genres.find((g) => g.name === 'Education').speed = 1.5;
  s.genres.push({ name: 'Podcast', speed: 2, custom: true });
  return D.normalizeSettings(Object.assign(s, patch || {}));
}
// Resolve, save `speed` to the decided rule, resolve again → must give `speed`.
function roundTrip(i, s, vo, speed) {
  const r = resolveSpeed(i, s, vo);
  const t = saveTarget(r, i);
  const out = applySave(t, speed, s, vo, i);
  return { r, t, after: resolveSpeed(i, out.settings, out.videoOverrides), out };
}

test('genre from YouTube category → saved to that genre', () => {
  const { t, after, out } = roundTrip(info(), settings(), {}, 1.7);
  assert.deepEqual([t.kind, t.name, t.label], ['genre', 'Education', 'genre Education']);
  assert.equal(out.settings.genres.find((g) => g.name === 'Education').speed, 1.7);
  assert.equal(after.speed, 1.7);
});

test('genre set for channel → saved to that genre (not the channel)', () => {
  const s = settings({ channelRules: { UC1: { name: 'Chan', genre: 'Podcast' } } });
  const { t, after, out } = roundTrip(info(), s, {}, 2.3);
  assert.deepEqual([t.kind, t.name], ['genre', 'Podcast']);
  assert.equal(out.settings.channelRules.UC1.speed, undefined);
  assert.equal(after.speed, 2.3);
});

test('genre set for video → saved to that genre', () => {
  const { t, after } = roundTrip(info(), settings(), { [VID]: { genre: 'Podcast' } }, 1.9);
  assert.deepEqual([t.kind, t.name], ['genre', 'Podcast']);
  assert.equal(after.speed, 1.9);
});

test('channel speed → saved to the channel', () => {
  const s = settings({ channelRules: { UC1: { name: 'Chan', speed: 2 } } });
  const { t, after, out } = roundTrip(info(), s, {}, 1.25);
  assert.equal(t.kind, 'channel');
  assert.equal(out.settings.channelRules.UC1.speed, 1.25);
  assert.equal(after.speed, 1.25);
});

test('video speed → saved to the video', () => {
  const { t, after } = roundTrip(info(), settings(), { [VID]: { speed: 1.35 } }, 1.45);
  assert.equal(t.kind, 'video');
  assert.equal(after.speed, 1.45);
});

test('genre without a speed → that genre gets a speed; shared default unchanged', () => {
  const s = settings();
  const { t, after, out } = roundTrip(info({ category: 'Gaming' }), s, {}, 1.6);
  assert.deepEqual([t.kind, t.name], ['genre', 'Gaming']);
  assert.equal(out.settings.unsetGenreSpeed, 1.0);
  assert.equal(after.speed, 1.6);
});

test('unknown category → added as a custom genre with that speed', () => {
  const { after, out } = roundTrip(info({ category: 'Brand New' }), settings(), {}, 1.4);
  assert.deepEqual(out.settings.genres.find((g) => g.name === 'Brand New'), { name: 'Brand New', speed: 1.4, custom: true });
  assert.equal(after.speed, 1.4);
});

test('no genre at all → saved to this video, with title/channel for the lists', () => {
  const { t, after, out } = roundTrip(info({ category: null }), settings(), {}, 1.3);
  assert.equal(t.kind, 'video');
  assert.deepEqual(out.videoOverrides[VID], { title: 'T', channelName: 'Chan', speed: 1.3 });
  assert.equal(after.speed, 1.3);
});

test('video data unreadable → this video', () => {
  const { t, after } = roundTrip({ site: 'youtube', videoId: VID, dataUnavailable: true }, settings(), {}, 1.2);
  assert.equal(t.kind, 'video');
  assert.equal(after.speed, 1.2);
});

test('YouTube non-video page → nothing saved', () => {
  assert.equal(saveTarget(resolveSpeed({ site: 'youtube', videoId: null }, settings(), {}), { site: 'youtube', videoId: null }), null);
});

test('channel-live placeholder id is never saved as a video', () => {
  const i = { site: 'youtube', videoId: 'live:https://www.youtube.com/@x/live', dataUnavailable: true };
  assert.equal(saveTarget(resolveSpeed(i, settings(), {}), i), null);
});

test('live → never saved', () => {
  assert.equal(saveTarget(resolveSpeed(info({ isLive: true }), settings(), {}), info({ isLive: true })), null);
});

test('Shorts → Shorts speed', () => {
  const { t, after, out } = roundTrip(info({ isShort: true }), settings(), {}, 2.5);
  assert.equal(t.kind, 'shorts');
  assert.equal(out.settings.shortsSpeed, 2.5);
  assert.equal(after.speed, 2.5);
});

test('other sites → other-sites default', () => {
  const { t, after, out } = roundTrip({ site: 'other' }, settings(), {}, 1.15);
  assert.equal(t.kind, 'other');
  assert.equal(out.settings.otherSitesSpeed, 1.15);
  assert.equal(after.speed, 1.15);
});

test('invalid speed / no target → nothing changes', () => {
  const s = settings();
  const before = JSON.stringify(s);
  applySave(null, 2, s, {}, info());
  applySave({ kind: 'other' }, 'abc', s, {}, info());
  assert.equal(JSON.stringify(s), before);
});

test('rememberManual setting: default off, boolean kept', () => {
  assert.equal(D.defaultSettings().rememberManual, false);
  assert.equal(D.normalizeSettings({ rememberManual: true }).rememberManual, true);
  assert.equal(D.normalizeSettings({ rememberManual: 'yes' }).rememberManual, false);
});
