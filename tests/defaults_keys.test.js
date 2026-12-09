const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../src/lib/defaults.js');
const K = require('../src/lib/keys.js');

test('normalizeSettings: garbage → defaults', () => {
  assert.deepEqual(D.normalizeSettings(null), D.defaultSettings());
  assert.deepEqual(D.normalizeSettings('x'), D.defaultSettings());
  assert.deepEqual(D.normalizeSettings({}), D.defaultSettings());
});

test('normalizeSettings: clamps and rounds speeds, string numbers accepted', () => {
  const s = D.normalizeSettings({ otherSitesSpeed: 99, unsetGenreSpeed: '1.333', liveSpeed: 'abc' });
  assert.equal(s.otherSitesSpeed, 16);
  assert.equal(s.unsetGenreSpeed, 1.33);
  assert.equal(s.liveSpeed, 1.0);
});

test('normalizeSettings: min > max resets both', () => {
  const s = D.normalizeSettings({ minSpeed: 5, maxSpeed: 2 });
  assert.deepEqual([s.minSpeed, s.maxSpeed], [0.1, 16]);
});

test('normalizeSettings: genres keep custom ones, dedupe, restore built-ins', () => {
  const s = D.normalizeSettings({ genres: [
    { name: 'Podcast', speed: 1.5 }, { name: 'podcast', speed: 2 }, { name: 'Music', speed: '1' }, { name: '' }, null,
  ] });
  const pod = s.genres.filter((g) => g.name.toLowerCase() === 'podcast');
  assert.equal(pod.length, 1);
  assert.deepEqual(pod[0], { name: 'Podcast', speed: 1.5, custom: true });
  assert.deepEqual(s.genres.find((g) => g.name === 'Music'), { name: 'Music', speed: 1, custom: false });
  for (const c of D.YOUTUBE_CATEGORIES) assert.ok(s.genres.some((g) => g.name === c), c);
});

test('normalizeSettings: empty channel rules are dropped', () => {
  const s = D.normalizeSettings({ channelRules: { A: { name: 'a' }, B: { name: 'b', speed: 2 }, C: { genre: 'Podcast' } } });
  assert.deepEqual(Object.keys(s.channelRules).sort(), ['B', 'C']);
  assert.equal(s.channelRules.C.name, 'C');
});

test('normalizeSettings: keys keep valid strings, empty = unbound', () => {
  const s = D.normalizeSettings({ keys: { faster: 'KeyE', slower: '', reset: 5 } });
  assert.equal(s.keys.faster, 'KeyE');
  assert.equal(s.keys.slower, '');
  assert.equal(s.keys.reset, 'KeyR');
});

test('normalizeVideoOverrides', () => {
  const v = D.normalizeVideoOverrides({ a: { speed: 2, title: 't' }, b: {}, c: { genre: ' Podcast ' }, d: 3 });
  assert.deepEqual(v, { a: { speed: 2, title: 't' }, c: { genre: 'Podcast' } });
});

test('actionForCode / codeLabel', () => {
  const keys = D.defaultSettings().keys;
  assert.equal(K.actionForCode('KeyD', keys), 'faster');
  assert.equal(K.actionForCode('KeyS', keys), 'slower');
  assert.equal(K.actionForCode('KeyQ', keys), null);
  assert.equal(K.actionForCode('', keys), null);
  assert.equal(K.actionForCode('KeyS', Object.assign({}, keys, { slower: '' })), null);
  assert.equal(K.codeLabel('KeyD'), 'D');
  assert.equal(K.codeLabel('Digit3'), '3');
  assert.equal(K.codeLabel('BracketLeft'), 'BracketLeft');
});

test('stepSpeed: no float drift, clamped', () => {
  const s = D.defaultSettings();
  let v = 1.0;
  for (let i = 0; i < 7; i++) v = K.stepSpeed(v, +1, s);
  assert.equal(v, 1.7);
  assert.equal(K.stepSpeed(0.1, -1, s), 0.1);
  assert.equal(K.stepSpeed(16, +1, s), 16);
  assert.equal(K.stepSpeed(1.25, -1, s), 1.15);
});

test('toggleSpeed: go to target, then back', () => {
  assert.deepEqual(K.toggleSpeed(1.5, 1.0, null), { speed: 1.0, remember: 1.5 });
  assert.deepEqual(K.toggleSpeed(1.0, 1.0, 1.5), { speed: 1.5, remember: null });
  assert.deepEqual(K.toggleSpeed(1.0, 1.0, null), { speed: 1.0, remember: 1.0 });
});

test('shortsSpeed: default 2.0, kept for old saved settings, null allowed, invalid → default', () => {
  assert.equal(D.defaultSettings().shortsSpeed, 2.0);
  assert.equal(D.normalizeSettings({ enabled: true }).shortsSpeed, 2.0); // settings saved before Shorts support
  assert.equal(D.normalizeSettings({ shortsSpeed: null }).shortsSpeed, null);
  assert.equal(D.normalizeSettings({ shortsSpeed: '' }).shortsSpeed, null);
  assert.equal(D.normalizeSettings({ shortsSpeed: 'abc' }).shortsSpeed, 2.0);
  assert.equal(D.normalizeSettings({ shortsSpeed: 1.5 }).shortsSpeed, 1.5);
});
