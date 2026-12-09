const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Y = require('../src/lib/ytparse.js');

const fx = (name) => fs.readFileSync(path.join(__dirname, 'fixtures', name), 'utf8');

test('videoIdFromUrl: supported URL shapes', () => {
  assert.equal(Y.videoIdFromUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(Y.videoIdFromUrl('https://www.youtube.com/watch?list=PL1&v=dQw4w9WgXcQ&t=10s'), 'dQw4w9WgXcQ');
  assert.equal(Y.videoIdFromUrl('https://m.youtube.com/watch?v=dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(Y.videoIdFromUrl('https://www.youtube.com/shorts/abcdefghijk'), 'abcdefghijk');
  assert.equal(Y.videoIdFromUrl('https://www.youtube.com/live/4t4AQ15yj1M?si=x'), '4t4AQ15yj1M');
  assert.equal(Y.videoIdFromUrl('https://www.youtube.com/embed/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(Y.videoIdFromUrl('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(Y.videoIdFromUrl('https://youtu.be/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
});

test('videoIdFromUrl: non-video pages return null', () => {
  assert.equal(Y.videoIdFromUrl('https://www.youtube.com/'), null);
  assert.equal(Y.videoIdFromUrl('https://www.youtube.com/@LofiGirl/live'), null);
  assert.equal(Y.videoIdFromUrl('https://www.youtube.com/results?search_query=x'), null);
  assert.equal(Y.videoIdFromUrl('https://www.youtube.com/watch?v=short'), null);
  assert.equal(Y.videoIdFromUrl('https://example.com/watch?v=dQw4w9WgXcQ'), null);
  assert.equal(Y.videoIdFromUrl('not a url'), null);
});

test('isChannelLiveUrl', () => {
  assert.equal(Y.isChannelLiveUrl('https://www.youtube.com/@aljazeeraenglish/live'), true);
  assert.equal(Y.isChannelLiveUrl('https://www.youtube.com/@LofiGirl/live/'), true);
  assert.equal(Y.isChannelLiveUrl('https://www.youtube.com/channel/UCSJ4gkVC6NrvII8umztf0Ow/live'), true);
  assert.equal(Y.isChannelLiveUrl('https://www.youtube.com/c/Name/live?x=1'), true);
  assert.equal(Y.isChannelLiveUrl('https://www.youtube.com/@LofiGirl/videos'), false);
  assert.equal(Y.isChannelLiveUrl('https://www.youtube.com/live/4t4AQ15yj1M'), false); // has an id → videoIdFromUrl
  assert.equal(Y.isChannelLiveUrl('https://example.com/@x/live'), false);
});

test('real page (normal video): Music, not live', () => {
  const info = Y.infoFromPlayerResponse(Y.playerResponseFromHtml(fx('yt_normal.html')));
  assert.equal(info.videoId, 'dQw4w9WgXcQ');
  assert.equal(info.category, 'Music');
  assert.equal(info.channelId, 'UCuAXFkgsw1L7xaCfnd5JJOw');
  assert.equal(info.channelName, 'Rick Astley');
  assert.equal(info.isLive, false);
});

test('real page (ended live stream): NOT live even though isLiveContent=true', () => {
  const pr = Y.playerResponseFromHtml(fx('yt_ended_live.html'));
  assert.equal(pr.videoDetails.isLiveContent, true);
  const info = Y.infoFromPlayerResponse(pr);
  assert.equal(info.isLive, false);
});

test('real pages (live now): live, category read', () => {
  const a = Y.infoFromPlayerResponse(Y.playerResponseFromHtml(fx('yt_live_now.html')));
  assert.equal(a.isLive, true);
  assert.equal(a.category, 'Music');
  const b = Y.infoFromPlayerResponse(Y.playerResponseFromHtml(fx('yt_live_news.html')));
  assert.equal(b.isLive, true);
  assert.equal(b.category, 'News & Politics');
});

test('isLiveNow alone is enough to mark live', () => {
  const info = Y.infoFromPlayerResponse({
    videoDetails: { videoId: 'abcdefghijk' },
    microformat: { playerMicroformatRenderer: { liveBroadcastDetails: { isLiveNow: true } } },
  });
  assert.equal(info.isLive, true);
  assert.equal(info.category, null);
});

test('extractJsonAfter: braces inside strings and trailing JS', () => {
  const html = 'x <script>var ytInitialPlayerResponse = {"a":"}{\\"","b":{"c":1}};var z={};</script>';
  assert.deepEqual(Y.extractJsonAfter(html, 'var ytInitialPlayerResponse'), { a: '}{"', b: { c: 1 } });
});

test('missing / broken data returns null', () => {
  assert.equal(Y.playerResponseFromHtml('<html></html>'), null);
  assert.equal(Y.playerResponseFromHtml('var ytInitialPlayerResponse = {"a": '), null);
  assert.equal(Y.infoFromPlayerResponse(null), null);
  assert.equal(Y.infoFromPlayerResponse({ playabilityStatus: {} }), null);
});

test('isShortsUrl', () => {
  assert.equal(Y.isShortsUrl('https://www.youtube.com/shorts/abcdefghijk'), true);
  assert.equal(Y.isShortsUrl('https://m.youtube.com/shorts/abcdefghijk?feature=share'), true);
  assert.equal(Y.isShortsUrl('https://www.youtube.com/shorts/'), false);
  assert.equal(Y.isShortsUrl('https://www.youtube.com/watch?v=abcdefghijk'), false);
  assert.equal(Y.isShortsUrl('https://example.com/shorts/abcdefghijk'), false);
});
