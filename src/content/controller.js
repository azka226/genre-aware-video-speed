// Main content script (every site, every frame): applies the resolved speed to
// <video> elements, handles keyboard shortcuts, shows the overlay, answers the
// popup.
(function (root) {
  'use strict';
  if (root.__vsgController) return;
  root.__vsgController = true;
  const VSG = root.VSG;

  const GUARD_MS = 3000; // after a video (re)loads, site-made rate changes are undone

  const state = {
    settings: VSG.defaultSettings(),
    videoOverrides: {},
    loaded: false,
    info: VSG.isYouTubeHost(location.hostname) ? { site: 'youtube', videoId: null, pending: true } : { site: 'other' },
    resolved: null,     // last resolver output
    desired: null,      // speed we keep on the videos; null = don't touch
    manual: false,      // desired was set by keys / the site's own speed menu
    prevReset: null,
    prevPreferred: null,
    overlayPinned: false,
    pendingSave: null,  // { resolved, info, speed } waiting to be remembered
    savedNote: '',      // "Saved to genre Music" shown in overlay/popup for a moment
    savedNoteUntil: 0,
  };
  const guardUntil = new WeakMap();
  const SAVE_DELAY_MS = 2000;   // remember a manual speed this long after the last change
  const USER_INPUT_MS = 2000;   // site speed-menu change counts as the user's if input was this recent
  let saveTimer = null;
  let lastUserInput = 0;
  let ytWatcher = null;

  // ---------- helpers ----------
  const now = () => Date.now();
  const near = (a, b) => Math.abs(a - b) < 0.005;
  const fmt = (x) => (Math.round(x * 100) / 100).toFixed(2).replace(/0$/, '') + '×';

  function blocked() {
    const h = location.hostname.toLowerCase();
    return state.settings.blockedSites.some((b) => h === b || h.endsWith('.' + b));
  }
  const active = () => state.loaded && state.settings.enabled && !blocked();

  // On YouTube only the real players are controlled (main player — also when
  // shrunk to the miniplayer — and the Shorts player), so hover previews on
  // the home page keep their own speed. Elsewhere: every <video>.
  function videos() {
    const all = Array.from(document.querySelectorAll('video'));
    if (state.info.site === 'youtube') {
      const players = all.filter((v) => v.closest('#movie_player, #shorts-player'));
      if (players.length) return players;
    }
    return all;
  }
  const managed = (v) => videos().includes(v);

  function targetVideo() {
    const vs = videos();
    if (!vs.length) return null;
    const visible = vs.filter((v) => { const r = v.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
    const playing = visible.find((v) => !v.paused && !v.ended);
    if (playing) return playing;
    const pool = visible.length ? visible : vs;
    return pool.reduce((a, b) => {
      const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
      return rb.width * rb.height > ra.width * ra.height ? b : a;
    });
  }

  function setRate(v, speed) {
    try { if (!near(v.playbackRate, speed)) v.playbackRate = speed; } catch (e) { /* out of range etc. */ }
  }

  function applyDesired() {
    if (!active() || state.desired === null) return;
    for (const v of videos()) setRate(v, state.desired);
    reportBadge();
  }

  function reasonText() {
    if (state.savedNote && now() < state.savedNoteUntil) return state.savedNote;
    if (state.manual) return state.info.isLive ? 'LIVE · manual' : 'Manual';
    return state.resolved ? state.resolved.reason : '';
  }

  // ---------- resolve + apply ----------
  function recompute(opts) {
    opts = opts || {};
    // Leaving a video with a manual speed still waiting to be remembered → save it now.
    if (opts.newVideo && state.pendingSave) commitSave();
    const info = state.info;
    if (info.site === 'youtube' && info.pending) {
      // New YouTube video, info still loading: leave the video alone for now.
      state.resolved = null;
      if (opts.newVideo) { state.desired = null; state.manual = false; state.prevReset = state.prevPreferred = null; }
      return;
    }
    const r = VSG.resolveSpeed(info, state.settings, state.videoOverrides);
    const changed = !state.resolved || !near(state.resolved.speed, r.speed) || state.resolved.rule !== r.rule || state.resolved.genre !== r.genre;
    state.resolved = r;
    // A manual speed still waiting to be remembered belongs to the OLD rule
    // (e.g. the wrong genre the user just fixed in the popup). Saving it now
    // would write it into that old genre/channel → drop it.
    if (changed && state.pendingSave) cancelSave();
    if (opts.newVideo || opts.force) { state.manual = false; state.prevReset = state.prevPreferred = null; }
    // Keep the user's manual speed unless the rule for this video really changed
    // (e.g. genre fixed in the popup). keepManual: info arrived after user
    // already pressed a key on this video.
    if (state.manual && (opts.keepManual || !changed)) return;
    state.manual = false;
    state.desired = r.speed;
    for (const v of videos()) guardUntil.set(v, now() + GUARD_MS);
    applyDesired();
    if (active() && (opts.newVideo || opts.announce || changed) && state.settings.showOverlayOnChange && videos().length) showOverlay();
  }

  // ---------- media events (capture: media events don't bubble) ----------
  function onLoad(e) {
    if (!(e.target instanceof HTMLMediaElement) || e.target.tagName !== 'VIDEO' || !managed(e.target)) return;
    guardUntil.set(e.target, now() + GUARD_MS);
    if (active() && state.desired !== null) setRate(e.target, state.desired);
  }

  function onRateChange(e) {
    const v = e.target;
    if (!(v instanceof HTMLMediaElement) || v.tagName !== 'VIDEO' || !managed(v)) return;
    if (!active() || state.desired === null || near(v.playbackRate, state.desired)) return;
    if (now() < (guardUntil.get(v) || 0)) {
      setRate(v, state.desired);                  // site reset the speed while loading → undo
    } else {
      state.desired = VSG.roundSpeed(v.playbackRate); // user used the site's own speed menu
      state.manual = true;
      applyDesired();
      // Remember it only if the user really did something just now (click /
      // key), so a speed reset made by the site itself is never saved.
      if (now() - lastUserInput < USER_INPUT_MS) scheduleSave();
      showOverlay();
    }
  }

  // ---------- keyboard ----------
  function isTyping(e) {
    const el = (e.composedPath && e.composedPath()[0]) || e.target;
    if (!el || el.nodeType !== 1) return false;
    if (el.isContentEditable) return true;
    const tag = el.tagName;
    if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (tag === 'INPUT') {
      const t = (el.type || 'text').toLowerCase();
      return !['button', 'checkbox', 'radio', 'range', 'submit', 'reset', 'color', 'file', 'image'].includes(t);
    }
    return false;
  }

  // remember: true for S/D and popup −/+; false for R/G (temporary jumps).
  function setManual(speed, remember) {
    state.desired = VSG.roundSpeed(VSG.clamp(speed, state.settings.minSpeed, state.settings.maxSpeed));
    state.manual = true;
    for (const v of videos()) guardUntil.delete(v);
    applyDesired();
    if (remember) scheduleSave();
    showOverlay();
  }

  // ---------- "Remember speeds I set manually" ----------
  // Saved SAVE_DELAY_MS after the last change, into the rule that decided the
  // speed (lib/remember.js). Live is never saved.
  function scheduleSave() {
    if (!state.settings.rememberManual || !state.resolved || state.desired === null) return;
    state.pendingSave = { resolved: state.resolved, info: state.info, speed: state.desired };
    clearTimeout(saveTimer);
    saveTimer = setTimeout(commitSave, SAVE_DELAY_MS);
  }

  function cancelSave() { clearTimeout(saveTimer); state.pendingSave = null; }

  async function commitSave() {
    clearTimeout(saveTimer);
    const p = state.pendingSave;
    state.pendingSave = null;
    if (!p) return;
    const target = VSG.saveTarget(p.resolved, p.info);
    if (!target) return;
    try {
      const all = await VSG.store.loadAll();
      const out = VSG.applySave(target, p.speed, all.settings, all.videoOverrides, p.info);
      if (target.kind === 'video') await VSG.store.saveVideoOverrides(out.videoOverrides);
      else await VSG.store.saveSettings(out.settings);
      state.savedNote = `Saved ${VSG.roundSpeed(p.speed)}× to ${target.label}`;
      state.savedNoteUntil = now() + 2500;
      if (p.info === state.info) showOverlay();
    } catch (e) {
      console.warn('[GenreAwareVideoSpeed] could not remember speed', e);
    }
  }

  function onKeyDown(e) {
    // Modifier combos are left to the site/browser (e.g. YouTube's Shift+> / Shift+<).
    if (!active() || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
    if (isTyping(e)) return;
    const action = VSG.actionForCode(e.code, state.settings.keys);
    if (!action) return;
    const v = targetVideo();
    if (!v) return; // no video on the page: leave the key alone
    e.preventDefault();
    e.stopImmediatePropagation();
    const s = state.settings;
    const cur = state.desired !== null ? state.desired : VSG.roundSpeed(v.playbackRate);
    switch (action) {
      case 'faster': setManual(VSG.stepSpeed(cur, +1, s), true); break;
      case 'slower': setManual(VSG.stepSpeed(cur, -1, s), true); break;
      case 'reset': {
        cancelSave(); // R/G are temporary jumps: never remembered
        const t = VSG.toggleSpeed(cur, 1.0, state.prevReset);
        state.prevReset = t.remember;
        setManual(t.speed);
        break;
      }
      case 'preferred': {
        cancelSave();
        const t = VSG.toggleSpeed(cur, s.preferredSpeed, state.prevPreferred);
        state.prevPreferred = t.remember;
        setManual(t.speed);
        break;
      }
      case 'rewind':
        v.currentTime = Math.max(0, v.currentTime - s.seekSeconds);
        showOverlay('−' + s.seekSeconds + ' s');
        break;
      case 'advance':
        v.currentTime = Math.min(Number.isFinite(v.duration) ? v.duration : Infinity, v.currentTime + s.seekSeconds);
        showOverlay('+' + s.seekSeconds + ' s');
        break;
      case 'toggleOverlay':
        state.overlayPinned = !state.overlayPinned;
        if (state.overlayPinned) showOverlay(); else hideOverlay();
        break;
    }
  }

  // ---------- overlay ----------
  let host = null, box = null, hideTimer = null, followTimer = null;
  function ensureOverlay() {
    if (host) return;
    host = document.createElement('div');
    host.setAttribute('data-vsg-overlay', '');
    host.style.cssText = 'all:initial;position:fixed;z-index:2147483647;pointer-events:none;top:0;left:0;';
    const sh = host.attachShadow({ mode: 'open' });
    sh.innerHTML = `<style>
      .b{font:600 15px/1.25 system-ui,Segoe UI,Arial,sans-serif;color:#fff;background:rgba(0,0,0,.72);
         padding:6px 10px;border-radius:8px;white-space:nowrap;box-shadow:0 1px 4px rgba(0,0,0,.4)}
      .r{font-weight:400;font-size:12px;opacity:.85}
      .live{color:#ff6b6b}</style><div class="b"><div class="s"></div><div class="r"></div></div>`;
    box = sh.querySelector('.b');
  }

  function placeOverlay() {
    if (!host) return;
    const parent = document.fullscreenElement || document.documentElement;
    if (host.parentNode !== parent) parent.appendChild(host);
    const v = targetVideo();
    const r = v ? v.getBoundingClientRect() : { top: 0, left: 0 };
    host.style.top = Math.max(0, r.top) + 10 + 'px';
    host.style.left = Math.max(0, r.left) + 10 + 'px';
  }

  function showOverlay(extra) {
    if (!active() || !document.documentElement) return;
    ensureOverlay();
    const speed = state.desired !== null ? state.desired : (targetVideo() || { playbackRate: 1 }).playbackRate;
    box.querySelector('.s').textContent = extra ? `${extra} · ${fmt(speed)}` : fmt(speed);
    const rEl = box.querySelector('.r');
    rEl.textContent = reasonText();
    rEl.className = 'r' + (state.info.isLive ? ' live' : '');
    host.style.display = 'block';
    placeOverlay();
    clearTimeout(hideTimer);
    if (!state.overlayPinned) hideTimer = setTimeout(hideOverlay, 1600);
    if (!followTimer) followTimer = setInterval(() => { if (host && host.style.display !== 'none') placeOverlay(); }, 500);
  }

  function hideOverlay() {
    if (state.overlayPinned) return;
    if (host) host.style.display = 'none';
    clearInterval(followTimer); followTimer = null;
  }

  // ---------- badge (toolbar icon text) ----------
  function reportBadge() {
    if (!videos().length) return;
    try {
      chrome.runtime.sendMessage({ type: 'badge', text: state.desired === null ? '' : String(VSG.roundSpeed(state.desired)), live: !!state.info.isLive })
        .catch(() => {});
    } catch (e) { /* extension reloaded: ignore */ }
  }

  // ---------- popup messages ----------
  function snapshot() {
    const v = targetVideo();
    return {
      host: location.hostname,
      url: location.href,
      enabled: state.settings.enabled,
      blocked: blocked(),
      hasVideo: !!v,
      info: state.info,
      resolved: state.resolved,
      speed: state.desired !== null ? state.desired : (v ? VSG.roundSpeed(v.playbackRate) : null),
      manual: state.manual,
      reason: reasonText(),
    };
  }

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'getState') { sendResponse(snapshot()); return; }
    if (msg.type === 'setSpeed' && typeof msg.speed === 'number') { setManual(msg.speed, true); sendResponse(snapshot()); return; }
    if (msg.type === 'useRule') { recompute({ force: true }); sendResponse(snapshot()); return; }
    if (msg.type === 'refreshInfo') { if (ytWatcher) ytWatcher.refresh(); sendResponse(snapshot()); return; }
  });

  // ---------- start ----------
  async function load() {
    const all = await VSG.store.loadAll();
    state.settings = all.settings;
    state.videoOverrides = all.videoOverrides;
    state.loaded = true;
  }

  // 'emptied' fires when YouTube creates/resets its <video> — sometimes long
  // before 'loadstart' (seen in tests: speed decided, video not loading yet).
  for (const ev of ['emptied', 'loadstart', 'loadedmetadata', 'play', 'playing']) {
    document.addEventListener(ev, onLoad, true);
  }
  document.addEventListener('ratechange', onRateChange, true);
  root.addEventListener('keydown', onKeyDown, true);
  for (const ev of ['pointerdown', 'keydown']) {
    root.addEventListener(ev, (e) => { if (e.isTrusted) lastUserInput = now(); }, true);
  }
  root.addEventListener('pagehide', () => { if (state.pendingSave) commitSave(); });
  // Settings may finish loading before the page's <video> tags are parsed; a
  // <video> without a source fires no media events, so apply once the HTML is in.
  document.addEventListener('DOMContentLoaded', () => applyDesired());
  root.addEventListener('load', () => applyDesired());

  load().then(() => {
    VSG.store.onChange(async () => {
      const wasEnabled = active();
      await load();
      if (!active() && wasEnabled) { hideOverlay(); return; }
      recompute();
    });
    if (state.info.site === 'youtube') {
      ytWatcher = VSG.youtube.start((info) => {
        // pending / no-video = a new page → forget manual speed.
        // info ready for the same video → apply rule, unless user already pressed a key.
        const ready = !info.pending && info.videoId && info.videoId === state.info.videoId;
        state.info = info;
        recompute(ready ? { keepManual: true, announce: true } : { newVideo: true });
      });
    } else {
      recompute({ newVideo: true });
    }
  }).catch((e) => console.warn('[GenreAwareVideoSpeed] failed to start', e));
})(globalThis);
