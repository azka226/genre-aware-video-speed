const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../src/lib/defaults.js');
const { resolveSpeed } = require('../src/lib/resolver.js');

function settings(patch) {
  const raw = D.defaultSettings();
  raw.unsetGenreSpeed = 1.25;
  raw.youtubeDefaultSpeed = 1.1;
  raw.otherSitesSpeed = 1.3;
  raw.genres.find((g) => g.name === 'Education').speed = 1.5;
  raw.genres.find((g) => g.name === 'Music').speed = 1.0;
  raw.genres.push({ name: 'Podcast', speed: 1.75, custom: true });
  raw.genres.push({ name: 'NoSpeedCustom', speed: null, custom: true });
  return D.normalizeSettings(Object.assign(raw, patch || {}));
}
const yt = (o) => Object.assign({ site: 'youtube', videoId: 'aaaaaaaaaaa', channelId: 'UC1', channelName: 'Chan', category: 'Education', isLive: false }, o);

test('other sites use the other-site default', () => {
  const r = resolveSpeed({ site: 'other' }, settings(), {});
  assert.equal(r.speed, 1.3);
  assert.equal(r.rule, 'other');
  assert.equal(resolveSpeed(null, settings(), {}).speed, 1.3);
});

test('YouTube page without a video id → YouTube default', () => {
  assert.equal(resolveSpeed({ site: 'youtube', videoId: null }, settings(), {}).rule, 'youtube-default');
});

test('category with a speed', () => {
  const r = resolveSpeed(yt(), settings(), {});
  assert.deepEqual([r.speed, r.rule, r.genre, r.genreSource], [1.5, 'category', 'Education', 'youtube']);
});

test('category lookup ignores case/spacing', () => {
  assert.equal(resolveSpeed(yt({ category: ' education ' }), settings(), {}).speed, 1.5);
});

test('category without a speed → unset-genre default', () => {
  const r = resolveSpeed(yt({ category: 'Gaming' }), settings(), {});
  assert.deepEqual([r.speed, r.rule], [1.25, 'unset-genre']);
});

test('unknown category (not in list) → unset-genre default', () => {
  const r = resolveSpeed(yt({ category: 'Something New' }), settings(), {});
  assert.deepEqual([r.speed, r.rule, r.genre], [1.25, 'unset-genre', 'Something New']);
});

test('no category in data → unset-genre default', () => {
  assert.equal(resolveSpeed(yt({ category: null }), settings(), {}).rule, 'unset-genre');
});

test('player data unreadable → YouTube default', () => {
  const r = resolveSpeed({ site: 'youtube', videoId: 'aaaaaaaaaaa', dataUnavailable: true }, settings(), {});
  assert.deepEqual([r.speed, r.rule], [1.1, 'youtube-default']);
});

test('player data unreadable but video override exists → override', () => {
  const r = resolveSpeed({ site: 'youtube', videoId: 'aaaaaaaaaaa', dataUnavailable: true }, settings(), { aaaaaaaaaaa: { speed: 2 } });
  assert.equal(r.speed, 2);
});

test('LIVE beats every rule', () => {
  const s = settings({ channelRules: { UC1: { name: 'Chan', speed: 2 } } });
  const r = resolveSpeed(yt({ isLive: true }), s, { aaaaaaaaaaa: { speed: 3 } });
  assert.deepEqual([r.speed, r.rule], [1.0, 'live']);
});

test('video speed beats channel speed and genre', () => {
  const s = settings({ channelRules: { UC1: { name: 'Chan', speed: 2 } } });
  const r = resolveSpeed(yt(), s, { aaaaaaaaaaa: { speed: 2.5 } });
  assert.deepEqual([r.speed, r.rule], [2.5, 'video-speed']);
});

test('video genre (with speed) beats channel speed', () => {
  const s = settings({ channelRules: { UC1: { name: 'Chan', speed: 2 } } });
  const r = resolveSpeed(yt(), s, { aaaaaaaaaaa: { genre: 'Podcast' } });
  assert.deepEqual([r.speed, r.rule, r.genre, r.genreSource], [1.75, 'video-genre', 'Podcast', 'video']);
});

test('channel speed beats category', () => {
  const s = settings({ channelRules: { UC1: { name: 'Chan', speed: 2 } } });
  assert.equal(resolveSpeed(yt(), s, {}).rule, 'channel-speed');
});

test('channel genre fixes a wrong category', () => {
  const s = settings({ channelRules: { UC1: { name: 'Chan', genre: 'Podcast' } } });
  const r = resolveSpeed(yt({ category: 'Music' }), s, {});
  assert.deepEqual([r.speed, r.rule, r.genre, r.genreSource], [1.75, 'channel-genre', 'Podcast', 'channel']);
});

test('manual genre without a speed → unset-genre default (does not fall back to category)', () => {
  const s = settings({ channelRules: { UC1: { name: 'Chan', genre: 'NoSpeedCustom' } } });
  const r = resolveSpeed(yt({ category: 'Education' }), s, {});
  assert.deepEqual([r.speed, r.rule, r.genre], [1.25, 'unset-genre', 'NoSpeedCustom']);
});

test('video genre overrides channel genre', () => {
  const s = settings({ channelRules: { UC1: { name: 'Chan', genre: 'Podcast' } } });
  const r = resolveSpeed(yt(), s, { aaaaaaaaaaa: { genre: 'Music' } });
  assert.deepEqual([r.speed, r.genre, r.genreSource], [1.0, 'Music', 'video']);
});

test('overrides for a different video / channel do not apply', () => {
  const s = settings({ channelRules: { UC9: { name: 'Other', speed: 3 } } });
  assert.equal(resolveSpeed(yt(), s, { bbbbbbbbbbb: { speed: 3 } }).speed, 1.5);
});

test('Shorts: Shorts speed (default 2.0) beats every saved rule', () => {
  const s = settings({ channelRules: { UC1: { name: 'Chan', speed: 3, genre: 'Podcast' } } });
  const r = resolveSpeed(yt({ isShort: true, category: 'Music' }), s, { aaaaaaaaaaa: { speed: 1.2, genre: 'Music' } });
  assert.deepEqual([r.speed, r.rule, r.reason], [2.0, 'shorts', 'Shorts']);
});

test('Shorts: live still wins over Shorts', () => {
  assert.equal(resolveSpeed(yt({ isShort: true, isLive: true }), settings(), {}).rule, 'live');
});

test('Shorts: applies even when the video data could not be read', () => {
  const r = resolveSpeed({ site: 'youtube', videoId: 'aaaaaaaaaaa', isShort: true, dataUnavailable: true }, settings(), {});
  assert.deepEqual([r.speed, r.rule], [2.0, 'shorts']);
});

test('Shorts: shortsSpeed null → normal rules', () => {
  const r = resolveSpeed(yt({ isShort: true }), settings({ shortsSpeed: null }), {});
  assert.deepEqual([r.speed, r.rule], [1.5, 'category']);
});

test('Shorts: custom Shorts speed', () => {
  assert.equal(resolveSpeed(yt({ isShort: true }), settings({ shortsSpeed: 1.75 }), {}).speed, 1.75);
});

test('normal video is not affected by Shorts speed', () => {
  assert.equal(resolveSpeed(yt({ isShort: false }), settings(), {}).rule, 'category');
});
