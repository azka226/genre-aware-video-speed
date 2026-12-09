// End-to-end test of the extension in headless Chrome with a throwaway profile.
// Needs internet (real YouTube pages). Run:  node tests/e2e/e2e.js
// Not picked up by `node --test` (file name has no .test.js).
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
const http = require('node:http');
const { launch } = require('./cdp.js');

const CHROME = process.env.CHROME_PATH || 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe';
const EXT = path.resolve(__dirname, '..', '..');
// Throwaway Chrome profile in the OS temp folder (never your real profile).
const PROFILE = fs.mkdtempSync(path.join(os.tmpdir(), 'vsg-e2e-'));
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail !== undefined ? '  → ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''}`);
}

// Local non-YouTube page with a <video> element.
const server = http.createServer((req, res) => {
  res.writeHead(200, { 'content-type': 'text/html' });
  res.end('<!doctype html><title>local</title><body><input id="txt"><video id="v" width="320" height="240" muted></video></body>');
}).listen(0, '127.0.0.1');

(async () => {
  const c = launch(CHROME, [
    '--headless=new', '--remote-debugging-pipe', '--enable-unsafe-extension-debugging',
    `--user-data-dir=${PROFILE}`, '--no-first-run', '--no-default-browser-check', '--mute-audio',
    '--autoplay-policy=no-user-gesture-required', `--user-agent=${UA}`, '--lang=en-US', '--window-size=1280,900', 'about:blank',
  ]);
  const pageErrors = [];
  c.on((m) => {
    if (m.method === 'Runtime.exceptionThrown') pageErrors.push((m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text).slice(0, 200));
  });

  async function open(url) {
    const { targetId } = await c.send('Target.createTarget', { url });
    const { sessionId } = await c.send('Target.attachToTarget', { targetId, flatten: true });
    return { targetId, sessionId };
  }
  async function ev(sessionId, expression) {
    const r = await c.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, sessionId);
    if (r.exceptionDetails) throw new Error('eval: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
    return r.result.value;
  }
  async function waitFor(sessionId, expression, timeoutMs) {
    const end = Date.now() + timeoutMs;
    let v;
    while (Date.now() < end) {
      try { v = await ev(sessionId, expression); if (v) return v; } catch (e) { /* page loading */ }
      await sleep(300);
    }
    return v;
  }
  async function key(sessionId, code) {
    const k = code.replace('Key', '').toLowerCase();
    const vk = k.toUpperCase().charCodeAt(0);
    await c.send('Input.dispatchKeyEvent', { type: 'keyDown', code, key: k, text: k, windowsVirtualKeyCode: vk }, sessionId);
    await c.send('Input.dispatchKeyEvent', { type: 'keyUp', code, key: k, windowsVirtualKeyCode: vk }, sessionId);
    await sleep(250);
  }
  const rate = (s) => ev(s, `(() => { const v = document.querySelector('video'); return v ? v.playbackRate : null; })()`);

  try {
    const { id } = await c.send('Extensions.loadUnpacked', { path: EXT });
    const opt = await open(`chrome-extension://${id}/src/options/options.html`);
    await sleep(800);
    // Settings under test.
    await ev(opt.sessionId, `(async () => {
      const s = VSG.defaultSettings();
      s.genres.find(g => g.name === 'Music').speed = 1.5;
      s.genres.push({ name: 'Podcast', speed: 2, custom: true });
      s.unsetGenreSpeed = 1.25; s.youtubeDefaultSpeed = 1.05; s.otherSitesSpeed = 1.1;
      await chrome.storage.local.set({ settings: s });
      return true; })()`);
    // Popup-equivalent query: ask every tab, keep the one whose URL matches.
    const state = (urlPart) => ev(opt.sessionId, `(async () => {
      for (const t of await chrome.tabs.query({})) {
        try { const s = await chrome.tabs.sendMessage(t.id, { type: 'getState' }, { frameId: 0 });
              if (s && s.url.includes(${JSON.stringify(urlPart)})) return s; } catch (e) {}
      }
      return null; })()`);

    // ---------- 1. Other site ----------
    const port = server.address().port;
    const loc = await open(`http://127.0.0.1:${port}/`);
    check('other site: default 1.1×', await waitFor(loc.sessionId, `document.querySelector('video')?.playbackRate === 1.1`, 8000), await rate(loc.sessionId));
    await c.send('Page.bringToFront', {}, loc.sessionId).catch(() => {});
    await key(loc.sessionId, 'KeyD');
    check('other site: D → 1.2×', (await rate(loc.sessionId)) === 1.2, await rate(loc.sessionId));
    await key(loc.sessionId, 'KeyS'); await key(loc.sessionId, 'KeyS');
    check('other site: S S → 1.0×', (await rate(loc.sessionId)) === 1.0, await rate(loc.sessionId));
    await ev(loc.sessionId, `document.getElementById('txt').focus()`);
    await key(loc.sessionId, 'KeyD');
    check('other site: D while typing in text box is ignored', (await rate(loc.sessionId)) === 1.0, await ev(loc.sessionId, `[document.querySelector('video').playbackRate, document.getElementById('txt').value]`));
    await ev(loc.sessionId, `document.getElementById('txt').blur()`);
    check('other site: overlay element exists', await ev(loc.sessionId, `!!document.querySelector('[data-vsg-overlay]')`));
    await c.send('Target.closeTarget', { targetId: loc.targetId });

    // ---------- 2. YouTube normal video (Music) ----------
    const yt = await open('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    const ok15 = await waitFor(yt.sessionId, `document.querySelector('video')?.playbackRate === 1.5`, 25000);
    let st = await state('dQw4w9WgXcQ');
    check('YT Music video → 1.5× (genre Music)', !!ok15, { rate: await rate(yt.sessionId), reason: st && st.reason, source: st && st.info.source, cat: st && st.info.category, title: await ev(yt.sessionId, 'document.title') });
    await sleep(4000);
    check('YT: speed still 1.5× after 4 s (YouTube did not reset it)', (await rate(yt.sessionId)) === 1.5, await rate(yt.sessionId));
    await c.send('Page.bringToFront', {}, yt.sessionId).catch(() => {});
    await ev(yt.sessionId, `document.activeElement && document.activeElement.blur && document.activeElement.blur()`);
    await key(yt.sessionId, 'KeyD');
    check('YT: D → 1.6×', (await rate(yt.sessionId)) === 1.6, await rate(yt.sessionId));
    await key(yt.sessionId, 'KeyS'); await key(yt.sessionId, 'KeyS');
    check('YT: S S → 1.4×', (await rate(yt.sessionId)) === 1.4, await rate(yt.sessionId));
    await key(yt.sessionId, 'KeyR');
    check('YT: R → 1.0×', (await rate(yt.sessionId)) === 1.0, await rate(yt.sessionId));
    await key(yt.sessionId, 'KeyR');
    check('YT: R again → back to 1.4×', (await rate(yt.sessionId)) === 1.4, await rate(yt.sessionId));
    await key(yt.sessionId, 'KeyG');
    check('YT: G → preferred 1.8×', (await rate(yt.sessionId)) === 1.8, await rate(yt.sessionId));
    st = await state('dQw4w9WgXcQ');
    check('YT: state says manual', st && st.manual === true, st && st.reason);
    const t0 = await ev(yt.sessionId, `document.querySelector('video').currentTime`);
    await ev(yt.sessionId, `document.querySelector('video').currentTime = 60`);
    await sleep(300);
    await key(yt.sessionId, 'KeyZ');
    const t1 = await ev(yt.sessionId, `document.querySelector('video').currentTime`);
    check('YT: Z rewinds ~10 s (from 60)', t1 > 48 && t1 < 52.5, { t0, t1 });

    // Fix the genre for the whole channel → speed follows immediately (no reload).
    await ev(opt.sessionId, `VSG.store.updateSettings(s => { s.channelRules['UCuAXFkgsw1L7xaCfnd5JJOw'] = { name: 'Rick Astley', genre: 'Podcast' }; }).then(() => true)`);
    const ok2 = await waitFor(yt.sessionId, `document.querySelector('video')?.playbackRate === 2`, 5000);
    st = await state('dQw4w9WgXcQ');
    check('YT: channel genre → Podcast gives 2.0× live', !!ok2, { rate: await rate(yt.sessionId), reason: st && st.reason, genre: st && st.resolved.genre });
    // Per-video speed beats channel.
    await ev(opt.sessionId, `VSG.store.updateVideoOverrides(v => { v['dQw4w9WgXcQ'] = { speed: 1.35 }; }).then(() => true)`);
    check('YT: per-video speed 1.35× beats channel', !!(await waitFor(yt.sessionId, `document.querySelector('video')?.playbackRate === 1.35`, 5000)), await rate(yt.sessionId));

    // In-page (SPA) navigation to another video.
    // Pick a related-video link outside the player that is really under the mouse.
    const pickLink = `(() => {
      for (const a of document.querySelectorAll('a[href^="/watch?v="]')) {
        if (a.closest('#movie_player') || a.href.includes('dQw4w9WgXcQ')) continue;
        a.scrollIntoView({ block: 'center' });
        const r = a.getBoundingClientRect();
        if (r.width < 20 || r.height < 20) continue;
        const x = r.left + r.width / 2, y = r.top + r.height / 2;
        const hit = document.elementFromPoint(x, y);
        if (hit && hit.closest('a') === a) return { href: a.href, x, y };
      }
      return null; })()`;
    const link = await waitFor(yt.sessionId, pickLink, 30000); // sidebar can load slowly
    const nextHref = link && link.href;
    if (nextHref) {
      await sleep(500);
      const pt = await ev(yt.sessionId, pickLink.replace("a.href.includes('dQw4w9WgXcQ')", `a.href !== ${JSON.stringify(nextHref)}`));
      await ev(yt.sessionId, 'window.__spaMarker = 1');
      for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) {
        await c.send('Input.dispatchMouseEvent', { type, x: pt.x, y: pt.y, button: 'left', clickCount: 1 }, yt.sessionId);
      }
      const newId = new URL(nextHref).searchParams.get('v');
      const reloaded = await waitFor(yt.sessionId, `location.href.includes(${JSON.stringify(newId)})`, 10000);
      let st2 = null;
      for (let i = 0; i < 30; i++) { st2 = await state(newId); if (st2 && st2.resolved) break; await sleep(500); }
      const r2 = await rate(yt.sessionId);
      check('YT SPA nav: new video resolved, rate matches resolver', !!st2 && !!st2.resolved && r2 === st2.resolved.speed && !st2.manual,
        { url: reloaded, rate: r2, reason: st2 && st2.reason, cat: st2 && st2.info.category, source: st2 && st2.info.source, noPageReload: await ev(yt.sessionId, 'window.__spaMarker === 1') });
    } else check('YT SPA nav: found a related video link', false, 'no link found');
    await c.send('Target.closeTarget', { targetId: yt.targetId });

    // ---------- 3. Live stream ----------
    const live = await open('https://www.youtube.com/@aljazeeraenglish/live');
    let stl = null;
    for (let i = 0; i < 40; i++) { stl = await state('youtube.com/'); if (stl && stl.resolved && !stl.info.pending) break; await sleep(500); }
    await waitFor(live.sessionId, `document.querySelector('video')?.readyState > 0`, 15000);
    check('YT live: detected, 1.0×', stl && stl.info.isLive === true && (await rate(live.sessionId)) === 1.0, { url: stl && stl.url, id: stl && stl.info.videoId, isLive: stl && stl.info.isLive, rate: await rate(live.sessionId), reason: stl && stl.reason, source: stl && stl.info.source });
    await c.send('Page.bringToFront', {}, live.sessionId).catch(() => {});
    await ev(live.sessionId, `document.activeElement && document.activeElement.blur && document.activeElement.blur()`);
    await key(live.sessionId, 'KeyD');
    check('YT live: D still works → 1.1×', (await rate(live.sessionId)) === 1.1, await rate(live.sessionId));
    await c.send('Target.closeTarget', { targetId: live.targetId });

    // ---------- 4. Ended live stream (should be a normal video) ----------
    const ended = await open('https://www.youtube.com/watch?v=jfKfPfyJRdk');
    let ste = null;
    for (let i = 0; i < 40; i++) { ste = await state('jfKfPfyJRdk'); if (ste && ste.resolved) break; await sleep(500); }
    await waitFor(ended.sessionId, `document.querySelector('video')?.playbackRate === 1.5`, 10000);
    check('YT ended live: not live, Music → 1.5×', ste && ste.info.isLive === false && (await rate(ended.sessionId)) === 1.5, { isLive: ste && ste.info.isLive, rate: await rate(ended.sessionId), reason: ste && ste.reason, source: ste && ste.info.source });

    // ---------- 5. Popup buttons (popup opened as a page aimed at the YouTube tab) ----------
    const tabId = await ev(opt.sessionId, `(async () => {
      for (const t of await chrome.tabs.query({})) {
        try { const s = await chrome.tabs.sendMessage(t.id, { type: 'getState' }, { frameId: 0 });
              if (s && s.url.includes('jfKfPfyJRdk')) return t.id; } catch (e) {}
      } return null; })()`);
    const pop = await open(`chrome-extension://${id}/src/popup/popup.html?tab=${tabId}`);
    const popText = await waitFor(pop.sessionId, `(() => { const t = document.getElementById('main').innerText; return t.includes('Lofi Girl') ? t : null; })()`, 8000);
    check('popup: shows channel, YouTube category and reason', !!popText && /Music/.test(popText) && /Genre Music/.test(popText), (popText || '').replace(/\s+/g, ' ').slice(0, 160));
    const clickBtn = (label) => ev(pop.sessionId, `(() => { const b = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === ${JSON.stringify(label)}); if (!b) return false; b.click(); return true; })()`);
    const erate = () => rate(ended.sessionId);

    await ev(pop.sessionId, `(() => { const s = document.querySelector('section select'); s.value = 'Podcast'; s.dispatchEvent(new Event('change')); return true; })()`);
    const c1 = await clickBtn('For whole channel');
    check('popup: genre Podcast for whole channel → 2.0×', c1 && !!(await waitFor(ended.sessionId, `document.querySelector('video')?.playbackRate === 2`, 5000)), await erate());

    await waitFor(pop.sessionId, `!!document.querySelector('input[type=number]')`, 3000);
    await ev(pop.sessionId, `(() => { const sec = [...document.querySelectorAll('section')].find(x => x.querySelector('h3')?.textContent === 'Save a speed'); const i = sec.querySelector('input[type=number]'); i.value = '1.7'; return true; })()`);
    const c2 = await clickBtn('This video');
    check('popup: save 1.7× for this video', c2 && !!(await waitFor(ended.sessionId, `document.querySelector('video')?.playbackRate === 1.7`, 5000)), await erate());

    await sleep(600); // popup re-renders after saving
    const saved = await ev(pop.sessionId, `document.getElementById('main').innerText`);
    check('popup: lists saved video + channel rules', /Video: 1\.7×/.test(saved) && /Channel: genre Podcast/.test(saved), saved.replace(/\s+/g, ' ').slice(-120));
    await clickBtn('Clear'); // first Clear = video rule
    check('popup: clear video rule → back to channel genre 2.0×', !!(await waitFor(ended.sessionId, `document.querySelector('video')?.playbackRate === 2`, 5000)), await erate());
    await sleep(600);
    await clickBtn('Clear'); // now only the channel rule is left
    check('popup: clear channel rule → back to Music 1.5×', !!(await waitFor(ended.sessionId, `document.querySelector('video')?.playbackRate === 1.5`, 5000)), await erate());

    // ---------- 6. YouTube Shorts (default Shorts speed 2.0×, beats saved rules) ----------
    const sh = await open('https://www.youtube.com/shorts/');
    await sleep(8000);
    const arrowDown = async () => {
      await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 640, y: 450 }, sh.sessionId);
      await c.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40 }, sh.sessionId);
      await c.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40 }, sh.sessionId);
    };
    const shortsRate = (s) => ev(s, `(() => { const v = document.querySelector('#shorts-player video'); return v ? v.playbackRate : null; })()`);
    const SHORT_ID = `(() => { const p = location.pathname.split('/'); return p[1] === 'shorts' && p[2] && p[2].length === 11 ? p[2] : null; })()`;
    const shortId = () => ev(sh.sessionId, SHORT_ID);
    if (!(await shortId())) { await arrowDown(); await waitFor(sh.sessionId, SHORT_ID, 10000); }
    const id1 = await shortId();
    // Saved rules for this Short + its genre must NOT win over the Shorts speed.
    if (id1) await ev(opt.sessionId, `VSG.store.updateVideoOverrides(v => { v[${JSON.stringify(id1)}] = { speed: 1.3 }; }).then(() => true)`);
    let ss = null;
    for (let i = 0; i < 30 && id1; i++) { ss = await state('/shorts/' + id1); if (ss && ss.resolved && !ss.info.pending) break; await sleep(500); }
    await waitFor(sh.sessionId, `document.querySelector('#shorts-player video')?.playbackRate === 2`, 8000);
    check('Shorts: 2.0× even with a saved 1.3× for this Short', !!id1 && (await shortsRate(sh.sessionId)) === 2 && ss && ss.resolved.rule === 'shorts',
      { id: id1, rate: await shortsRate(sh.sessionId), reason: ss && ss.reason, isShort: ss && ss.info.isShort, cat: ss && ss.info.category, source: ss && ss.info.source });
    await c.send('Page.bringToFront', {}, sh.sessionId).catch(() => {});
    await key(sh.sessionId, 'KeyD');
    check('Shorts: D still works → 2.1×', (await shortsRate(sh.sessionId)) === 2.1, await shortsRate(sh.sessionId));
    await arrowDown();
    const moved = await waitFor(sh.sessionId, `!location.pathname.includes(${JSON.stringify(String(id1))})`, 10000);
    const id2 = await shortId();
    await sleep(1500);
    const okNext = await waitFor(sh.sessionId, `document.querySelector('#shorts-player video')?.playbackRate === 2`, 8000);
    check('Shorts: next Short (no reload) back to 2.0×', !!moved && !!okNext && id2 !== id1, { id2, rate: await shortsRate(sh.sessionId) });
    await c.send('Target.closeTarget', { targetId: sh.targetId });

    // ---------- 7. Settings page: draft + Save button, Tab between genre boxes ----------
    const op2 = await open(`chrome-extension://${id}/src/options/options.html`);
    await waitFor(op2.sessionId, `document.querySelectorAll('#genres input[type=number]').length > 3`, 5000);
    const stored = (expr) => ev(op2.sessionId, `chrome.storage.local.get('settings').then(d => { const s = d.settings; return ${expr}; })`);
    const genreSpeed = (name) => stored(`(s.genres.find(g => g.name === ${JSON.stringify(name)}) || {}).speed ?? null`);
    const before = [await genreSpeed('Film & Animation'), await genreSpeed('Autos & Vehicles')];
    await ev(op2.sessionId, `document.querySelectorAll('#genres input[type=number]')[0].focus()`);
    const typeText = async (t) => { await c.send('Input.insertText', { text: t }, op2.sessionId); };
    const pressKey = async (key, code, vk) => {
      await c.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code, windowsVirtualKeyCode: vk }, op2.sessionId);
      await c.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk }, op2.sessionId);
    };
    await typeText('1.5');
    await pressKey('Tab', 'Tab', 9);
    const focusIdx = await ev(op2.sessionId, `[...document.querySelectorAll('#genres input[type=number]')].indexOf(document.activeElement)`);
    check('settings: Tab moves from genre 1 to genre 2 speed box', focusIdx === 1, { focusIdx });
    await typeText('1.25');
    await sleep(300);
    const notYet = [await genreSpeed('Film & Animation'), await genreSpeed('Autos & Vehicles')];
    check('settings: nothing stored before Save', JSON.stringify(notYet) === JSON.stringify(before) && (await ev(op2.sessionId, `document.getElementById('saveStatus').textContent`)) === 'Unsaved changes',
      { stored: notYet, bar: await ev(op2.sessionId, `document.getElementById('saveStatus').textContent`) });
    await ev(op2.sessionId, `document.getElementById('saveBtn').click()`);
    await sleep(600);
    const after = [await genreSpeed('Film & Animation'), await genreSpeed('Autos & Vehicles')];
    check('settings: Save stores both speeds', after[0] === 1.5 && after[1] === 1.25 && (await ev(op2.sessionId, `document.getElementById('saveStatus').textContent`)) === 'All changes saved', after);
    // Discard: edit, then discard → box restored, storage unchanged.
    await ev(op2.sessionId, `document.querySelectorAll('#genres input[type=number]')[0].focus()`);
    await ev(op2.sessionId, `document.querySelectorAll('#genres input[type=number]')[0].select()`);
    await typeText('3');
    await ev(op2.sessionId, `document.getElementById('discardBtn').click()`);
    await sleep(600);
    const box = await ev(op2.sessionId, `document.querySelectorAll('#genres input[type=number]')[0].value`);
    check('settings: Discard restores the box, storage unchanged', box === '1.5' && (await genreSpeed('Film & Animation')) === 1.5, { box, stored: await genreSpeed('Film & Animation') });
    // Ctrl+S saves.
    await ev(op2.sessionId, `document.querySelectorAll('#genres input[type=number]')[1].focus()`);
    await ev(op2.sessionId, `document.querySelectorAll('#genres input[type=number]')[1].select()`);
    await typeText('1.75');
    await c.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 's', code: 'KeyS', windowsVirtualKeyCode: 83, modifiers: 2 }, op2.sessionId);
    await c.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 's', code: 'KeyS', windowsVirtualKeyCode: 83, modifiers: 2 }, op2.sessionId);
    await sleep(600);
    check('settings: Ctrl+S saves', (await genreSpeed('Autos & Vehicles')) === 1.75, await genreSpeed('Autos & Vehicles'));

    // ---------- 8. Miniplayer: speed is kept after clicking the YouTube logo ----------
    await c.send('Target.closeTarget', { targetId: ended.targetId }).catch(() => {});
    const mp = await open('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=RDdQw4w9WgXcQ');
    let stm = null;
    for (let i = 0; i < 40; i++) { stm = await state('dQw4w9WgXcQ'); if (stm && stm.resolved && !stm.info.pending) break; await sleep(500); }
    await waitFor(mp.sessionId, `document.querySelector('#movie_player video')?.readyState > 0`, 15000);
    const mrate = () => ev(mp.sessionId, `document.querySelector('#movie_player video')?.playbackRate ?? null`);
    await ev(mp.sessionId, `(() => { const v = document.querySelector('#movie_player video'); v.currentTime = 30; v.play(); return 1; })()`);
    await c.send('Page.bringToFront', {}, mp.sessionId).catch(() => {});
    await ev(mp.sessionId, `document.activeElement && document.activeElement.blur && document.activeElement.blur()`);
    await key(mp.sessionId, 'KeyD');
    const beforeMini = await mrate();
    // Enter the miniplayer: click the YouTube logo (wait until the top bar is rendered); fallback: 'i' key.
    const LOGO = `(() => { const e = [...document.querySelectorAll('a[href="/"], a[href="/"] *')].find(e => { const r = e.getBoundingClientRect(); return r.width > 20 && r.left >= 0 && r.top < 80; }); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`;
    const isMini = `document.querySelector('ytd-app')?.hasAttribute('miniplayer-is-active') && location.pathname === '/'`;
    const lp = await waitFor(mp.sessionId, LOGO, 30000);
    if (lp) for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await c.send('Input.dispatchMouseEvent', { type, x: lp.x, y: lp.y, button: 'left', clickCount: 1 }, mp.sessionId);
    let how = lp ? 'logo' : 'none';
    if (!(await waitFor(mp.sessionId, isMini, 6000))) {
      how += '+i-key';
      await ev(mp.sessionId, `document.activeElement && document.activeElement.blur && document.activeElement.blur()`);
      await c.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'i', code: 'KeyI', text: 'i', windowsVirtualKeyCode: 73 }, mp.sessionId);
      await c.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'i', code: 'KeyI', windowsVirtualKeyCode: 73 }, mp.sessionId);
    }
    const inMini = await waitFor(mp.sessionId, isMini, 8000);
    await sleep(2000); // > 500 ms polling + a few re-checks
    const inMiniRate = await mrate();
    const stMini = await state('youtube.com/');
    check('miniplayer: speed kept (incl. manual D) after leaving the watch page', !!inMini && beforeMini !== 1 && inMiniRate === beforeMini && stMini && stMini.info.videoId === 'dQw4w9WgXcQ',
      { how, inMini: !!inMini, url: stMini && stMini.url, before: beforeMini, after: inMiniRate, reason: stMini && stMini.reason });
    if (inMini) {
      // Next video inside the miniplayer: address stays "/", new video gets its own rule.
      await ev(mp.sessionId, `(() => { const v = document.querySelector('#movie_player video'); v.currentTime = v.duration - 1.5; v.play(); return 1; })()`);
      const nextId = await waitFor(mp.sessionId, `(() => { try { const id = document.getElementById('movie_player').getPlayerResponse().videoDetails.videoId; return id !== 'dQw4w9WgXcQ' ? id : null; } catch (e) { return null; } })()`, 15000);
      let stN = null;
      for (let i = 0; i < 30 && nextId; i++) { stN = await state('youtube.com/'); if (stN && stN.info.videoId === nextId && stN.resolved && !stN.info.pending) break; await sleep(500); }
      await sleep(800);
      const nRate = await mrate();
      check('miniplayer: next video gets its own rule (not the previous manual speed)', !!nextId && stN && stN.info.videoId === nextId && !stN.manual && nRate === stN.resolved.speed,
        { nextId, url: await ev(mp.sessionId, 'location.pathname'), rate: nRate, reason: stN && stN.reason, cat: stN && stN.info.category });
      // Close the miniplayer if a close button can be found (YouTube layouts vary).
      const closed = await ev(mp.sessionId, `(() => { const b = [...document.querySelectorAll('ytd-miniplayer button, ytd-miniplayer [role=button], #movie_player button')].find(b => b.getBoundingClientRect().width > 0 && /close/i.test((b.getAttribute('aria-label') || '') + (b.getAttribute('title') || ''))); if (!b) return null; b.click(); return b.getAttribute('aria-label') || b.getAttribute('title'); })()`);
      if (closed) {
        await waitFor(mp.sessionId, `!document.querySelector('ytd-app')?.hasAttribute('miniplayer-is-active')`, 5000);
        await sleep(1500);
        const stC = await state('youtube.com/');
        check('miniplayer: after closing, home page uses YouTube default', stC && stC.info.videoId === null && stC.resolved && stC.resolved.rule === 'youtube-default', { closed, reason: stC && stC.reason, id: stC && stC.info.videoId });
      } else console.log('SKIP  miniplayer close: no close button found in this YouTube layout');
    }
    await c.send('Target.closeTarget', { targetId: mp.targetId });

    // ---------- 9. "Remember speeds I set manually" ----------
    const genreSp = (name) => ev(opt.sessionId, `chrome.storage.local.get('settings').then(d => (d.settings.genres.find(g => g.name === ${JSON.stringify(name)}) || {}).speed ?? null)`);
    const setting = (k) => ev(opt.sessionId, `chrome.storage.local.get('settings').then(d => d.settings[${JSON.stringify(k)}] ?? null)`);
    check('remember: off by default — earlier D/S presses saved nothing', (await genreSp('Music')) === 1.5 && (await setting('rememberManual')) === false, { music: await genreSp('Music'), remember: await setting('rememberManual') });
    await ev(opt.sessionId, `VSG.store.updateSettings(s => { s.rememberManual = true; }).then(() => true)`);

    const rm = await open('https://www.youtube.com/watch?v=jfKfPfyJRdk');
    for (let i = 0; i < 40; i++) { const st = await state('jfKfPfyJRdk'); if (st && st.resolved && !st.info.pending) break; await sleep(500); }
    await waitFor(rm.sessionId, `document.querySelector('#movie_player video')?.playbackRate === 1.5`, 10000);
    const rmRate = () => ev(rm.sessionId, `document.querySelector('#movie_player video')?.playbackRate ?? null`);
    await c.send('Page.bringToFront', {}, rm.sessionId).catch(() => {});
    await ev(rm.sessionId, `document.activeElement && document.activeElement.blur && document.activeElement.blur()`);
    await key(rm.sessionId, 'KeyD'); await key(rm.sessionId, 'KeyD');
    check('remember: not saved before 2 s', (await genreSp('Music')) === 1.5, await genreSp('Music'));
    await sleep(2800);
    const stR = await state('jfKfPfyJRdk');
    check('remember: D D on a Music video → genre Music saved as 1.7×', (await genreSp('Music')) === 1.7 && (await rmRate()) === 1.7,
      { music: await genreSp('Music'), rate: await rmRate(), reason: stR && stR.reason, rule: stR && stR.resolved.rule });
    await key(rm.sessionId, 'KeyR');
    await sleep(2800);
    check('remember: R (temporary) → 1.0× playing, nothing saved, no jump back', (await genreSp('Music')) === 1.7 && (await rmRate()) === 1.0, { music: await genreSp('Music'), rate: await rmRate() });
    // Slow down, then fix the genre before the save fires: the pending speed
    // belonged to the old (wrong) genre and must not be written into it.
    await key(rm.sessionId, 'KeyS');
    await ev(opt.sessionId, `VSG.store.updateVideoOverrides(v => { v['jfKfPfyJRdk'] = { genre: 'Podcast' }; }).then(() => true)`);
    await sleep(2800);
    const stF = await state('jfKfPfyJRdk');
    check('remember: genre fixed while a save is pending → old genre untouched, new genre speed plays', (await genreSp('Music')) === 1.7 && (await rmRate()) === 2,
      { music: await genreSp('Music'), rate: await rmRate(), reason: stF && stF.reason });
    await ev(opt.sessionId, `VSG.store.updateVideoOverrides(v => { delete v['jfKfPfyJRdk']; }).then(() => true)`);
    await c.send('Target.closeTarget', { targetId: rm.targetId });

    const lp2 = await open(`http://127.0.0.1:${port}/`);
    const other0 = await setting('otherSitesSpeed');
    await waitFor(lp2.sessionId, `document.querySelector('video')?.playbackRate === ${other0}`, 8000);
    await c.send('Page.bringToFront', {}, lp2.sessionId).catch(() => {});
    await key(lp2.sessionId, 'KeyD');
    await sleep(2800);
    const other1 = await setting('otherSitesSpeed');
    check('remember: D on another site → other-sites default saved', other1 === Math.round((other0 + 0.1) * 100) / 100, { before: other0, after: other1 });
    // A speed change made by the page itself (no click/key in the last 2 s) must not be saved.
    await ev(lp2.sessionId, `document.querySelector('video').playbackRate = 2.4`);
    await sleep(2800);
    check('remember: speed change by the site itself is NOT saved', (await setting('otherSitesSpeed')) === other1, { otherSites: await setting('otherSitesSpeed') });
    await c.send('Target.closeTarget', { targetId: lp2.targetId });

    const lv2 = await open('https://www.youtube.com/@aljazeeraenglish/live');
    let stL2 = null;
    for (let i = 0; i < 40; i++) { stL2 = await state('youtube.com/'); if (stL2 && stL2.resolved && !stL2.info.pending) break; await sleep(500); }
    await waitFor(lv2.sessionId, `document.querySelector('#movie_player video')?.readyState > 0`, 15000);
    await c.send('Page.bringToFront', {}, lv2.sessionId).catch(() => {});
    await ev(lv2.sessionId, `document.activeElement && document.activeElement.blur && document.activeElement.blur()`);
    await key(lv2.sessionId, 'KeyD');
    await sleep(2800);
    check('remember: live → D works but nothing saved', stL2 && stL2.info.isLive && (await setting('liveSpeed')) === 1 && (await genreSp('News & Politics')) === null,
      { isLive: stL2 && stL2.info.isLive, live: await setting('liveSpeed'), news: await genreSp('News & Politics') });
    await c.send('Target.closeTarget', { targetId: lv2.targetId });
  } catch (e) {
    console.error('ERROR', e.stack, '\nstderr tail:', c.stderr().slice(-1000));
  } finally {
    const ext = pageErrors.filter((x) => /chrome-extension|vsg|VSG/.test(x));
    console.log(`\n${results.filter((r) => r.ok).length}/${results.length} passed. Extension-related page exceptions: ${ext.length ? ext.join(' | ') : 'none'} (all page exceptions: ${pageErrors.length})`);
    c.proc.kill();
    server.close();
  }
})();
