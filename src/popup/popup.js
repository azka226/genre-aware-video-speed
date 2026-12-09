// Toolbar popup: shows what the extension decided for the current tab and lets
// the user fix the genre / save speeds for this video or channel.
(function () {
  'use strict';
  const VSG = window.VSG;
  const $ = (id) => document.getElementById(id);
  let tabId = null;
  let page = null;   // snapshot from the content script
  let store = null;  // { settings, videoOverrides }

  const h = VSG.h;
  const fmt = VSG.fmtSpeed;

  async function send(msg) {
    try { return await chrome.tabs.sendMessage(tabId, msg, { frameId: 0 }); } catch (e) { return null; }
  }

  async function refresh(delay) {
    if (delay) await new Promise((r) => setTimeout(r, delay));
    store = await VSG.store.loadAll();
    $('enabled').checked = store.settings.enabled;
    page = await send({ type: 'getState' });
    render();
  }

  // ---------- storage actions ----------
  const saveSettings = (fn) => VSG.store.updateSettings(fn).then(() => refresh(250));
  const saveVideos = (fn) => VSG.store.updateVideoOverrides(fn).then(() => refresh(250));

  function videoMeta(info) {
    return { title: info.title || undefined, channelName: info.channelName || undefined };
  }

  function setVideoField(info, field, value) {
    return saveVideos((v) => {
      const o = Object.assign({}, v[info.videoId] || {}, videoMeta(info));
      if (value === null || value === '') delete o[field]; else o[field] = value;
      v[info.videoId] = o; // empty overrides are dropped by normalisation
    });
  }

  function setChannelField(info, field, value) {
    return saveSettings((s) => {
      const r = Object.assign({ name: info.channelName || info.channelId }, s.channelRules[info.channelId] || {});
      if (value === null || value === '') delete r[field]; else r[field] = value;
      s.channelRules[info.channelId] = r;
    });
  }

  function setGenreSpeed(name, speed) {
    return saveSettings((s) => {
      const g = VSG.findGenre(s, name);
      if (g) g.speed = speed; else s.genres.push({ name, speed, custom: true });
    });
  }

  // ---------- render ----------
  function render() {
    const main = $('main');
    main.textContent = '';
    if (!page) {
      main.append(h('p', { class: 'muted' }, 'Not available on this page (browser pages, the Web Store, or the tab was open before the extension was installed — reload the tab).'));
      return;
    }
    main.append(nowSection());
    const info = page.info || {};
    if (info.site === 'youtube' && info.videoId && !info.pending) {
      main.append(videoSection(info), genreSection(info), speedSection(info), savedSection(info));
    } else if (info.site === 'youtube' && info.pending) {
      main.append(h('section', {}, h('p', { class: 'muted' }, 'Reading video info…')));
      refresh(600);
    } else {
      main.append(otherSiteSection());
    }
  }

  function nowSection() {
    const info = page.info || {};
    const reason = !store.settings.enabled ? 'Extension is off' : page.blocked ? 'Disabled on this site' : page.reason;
    return h('section', {},
      h('div', { class: 'row' },
        h('span', { class: 'speed' }, page.speed === null ? '—' : fmt(page.speed)),
        info.isLive ? h('span', { class: 'badge live' }, 'LIVE') : null,
        info.isShort ? h('span', { class: 'badge' }, 'SHORTS') : null,
        h('span', { class: 'muted' }, reason || (page.hasVideo ? '' : 'No video found in this page')),
      ),
      h('div', { class: 'row' },
        h('button', { title: 'Slower', on: { click: () => nudge(-1) } }, '−' + store.settings.step),
        h('button', { title: 'Faster', on: { click: () => nudge(+1) } }, '+' + store.settings.step),
        h('label', { class: 'muted', title: 'Save S/D (and −/+) changes into the rule that decided the speed, 2 s after you stop. R/G and live are never saved.' },
          h('input', { type: 'checkbox', checked: store.settings.rememberManual, on: { change: (e) => saveSettings((s) => { s.rememberManual = e.target.checked; }) } }), ' Remember'),
        page.manual ? h('button', { on: { click: async () => { await send({ type: 'useRule' }); refresh(); } } },
          'Back to rule speed' + (page.resolved ? ` (${fmt(page.resolved.speed)})` : '')) : null,
      ),
    );
  }

  async function nudge(dir) {
    const cur = typeof page.speed === 'number' ? page.speed : 1;
    const s = store.settings;
    const next = Math.round(Math.min(s.maxSpeed, Math.max(s.minSpeed, cur + dir * s.step)) * 100) / 100;
    await send({ type: 'setSpeed', speed: next });
    refresh();
  }

  function videoSection(info) {
    const r = page.resolved || {};
    const src = { video: 'set for this video', channel: 'set for this channel', youtube: 'from YouTube' }[r.genreSource] || '';
    return h('section', {},
      h('div', { class: 'title', title: info.title || '' }, info.title || info.videoId),
      h('div', { class: 'kv' },
        h('div', {}, 'Channel'), h('div', {}, info.channelName || (info.dataUnavailable ? 'unknown' : '—')),
        h('div', {}, 'YouTube'), h('div', {}, info.category || (info.dataUnavailable ? 'could not read video data' : 'no category')),
        h('div', {}, 'Genre'), h('div', {}, r.genre ? `${r.genre}${src ? ' (' + src + ')' : ''}` : '—'),
      ),
    );
  }

  function genreOptions(selected) {
    const opts = [h('option', { value: '' }, '— none / use YouTube category —')];
    for (const g of store.settings.genres) {
      opts.push(h('option', { value: g.name, selected: VSG.sameName(g.name, selected || '') }, `${g.name} (${g.speed === null ? 'no speed' : fmt(g.speed)})`));
    }
    opts.push(h('option', { value: '__new__' }, '+ New genre…'));
    return opts;
  }

  function genreSection(info) {
    const vo = store.videoOverrides[info.videoId] || {};
    const cr = (info.channelId && store.settings.channelRules[info.channelId]) || {};
    const sel = h('select', {}, genreOptions(vo.genre || cr.genre || (page.resolved && page.resolved.genre)));
    const newName = h('input', { type: 'text', placeholder: 'Genre name', style: 'width:120px' });
    const newSpeed = h('input', { type: 'number', step: '0.05', min: '0.1', max: '16', placeholder: 'speed' });
    const newRow = h('div', { class: 'row', style: 'display:none' }, newName, newSpeed,
      h('button', { on: { click: async () => {
        const name = newName.value.trim();
        if (!name) return newName.focus();
        const sp = newSpeed.value === '' ? null : VSG.cleanSpeed(newSpeed.value, null);
        await saveSettings((s) => { if (!VSG.findGenre(s, name)) s.genres.push({ name, speed: sp, custom: true }); });
      } } }, 'Add'));
    sel.addEventListener('change', () => { newRow.style.display = sel.value === '__new__' ? 'flex' : 'none'; });
    const chosen = () => (sel.value === '__new__' ? null : sel.value);
    return h('section', {},
      h('h3', {}, 'Wrong or missing genre? Set it'),
      h('div', { class: 'row' }, sel),
      newRow,
      h('div', { class: 'row' },
        h('button', { on: { click: () => { const g = chosen(); if (g !== null) setVideoField(info, 'genre', g); } } }, 'For this video'),
        info.channelId ? h('button', { on: { click: () => { const g = chosen(); if (g !== null) setChannelField(info, 'genre', g); } } }, 'For whole channel') : null,
      ),
    );
  }

  function speedSection(info) {
    const r = page.resolved || {};
    const input = h('input', { type: 'number', step: '0.05', min: '0.1', max: '16', value: page.speed ?? '' });
    const val = () => VSG.cleanSpeed(input.value, null);
    return h('section', {},
      h('h3', {}, 'Save a speed'),
      h('div', { class: 'row' }, input,
        h('button', { on: { click: () => { const v = val(); if (v !== null) setVideoField(info, 'speed', v); } } }, 'This video'),
        info.channelId ? h('button', { on: { click: () => { const v = val(); if (v !== null) setChannelField(info, 'speed', v); } } }, 'This channel') : null,
        r.genre ? h('button', { title: `Every video of genre ${r.genre}`, on: { click: () => { const v = val(); if (v !== null) setGenreSpeed(r.genre, v); } } }, `Genre ${r.genre}`) : null,
      ),
      info.isLive ? h('div', { class: 'muted' }, 'Live streams always start at ' + fmt(store.settings.liveSpeed) + '; keys still work.') : null,
      info.isShort && typeof store.settings.shortsSpeed === 'number' ? h('div', { class: 'muted' }, `Shorts always play at ${fmt(store.settings.shortsSpeed)} — this beats saved rules. Change it in Settings (blank = normal rules).`) : null,
    );
  }

  function savedSection(info) {
    const vo = store.videoOverrides[info.videoId];
    const cr = info.channelId && store.settings.channelRules[info.channelId];
    if (!vo && !cr) return h('section', {}, h('span', { class: 'muted' }, 'No saved rules for this video or channel.'));
    const desc = (o) => [o.speed !== undefined ? fmt(o.speed) : null, o.genre ? 'genre ' + o.genre : null].filter(Boolean).join(', ');
    return h('section', {},
      h('h3', {}, 'Saved rules'),
      vo ? h('div', { class: 'row' }, 'Video: ' + desc(vo), h('button', { class: 'danger', on: { click: () => saveVideos((v) => { delete v[info.videoId]; }) } }, 'Clear')) : null,
      cr ? h('div', { class: 'row' }, 'Channel: ' + desc(cr), h('button', { class: 'danger', on: { click: () => saveSettings((s) => { delete s.channelRules[info.channelId]; }) } }, 'Clear')) : null,
    );
  }

  function otherSiteSection() {
    const s = store.settings;
    const isYt = page.info && page.info.site === 'youtube';
    const key = isYt ? 'youtubeDefaultSpeed' : 'otherSitesSpeed';
    const input = h('input', { type: 'number', step: '0.05', min: '0.1', max: '16', value: s[key] });
    const host = page.host.replace(/^www\./, '');
    return h('section', {},
      h('h3', {}, isYt ? 'YouTube default speed' : 'Default speed outside YouTube'),
      h('div', { class: 'row' }, input,
        h('button', { on: { click: () => { const v = VSG.cleanSpeed(input.value, null); if (v !== null) saveSettings((x) => { x[key] = v; }); } } }, 'Save')),
      h('div', { class: 'row' },
        page.blocked
          ? h('button', { on: { click: () => saveSettings((x) => { x.blockedSites = x.blockedSites.filter((b) => !(page.host === b || page.host.endsWith('.' + b))); }) } }, `Enable on ${host}`)
          : h('button', { on: { click: () => saveSettings((x) => { x.blockedSites.push(host); }) } }, `Disable on ${host}`)),
    );
  }

  // ---------- init ----------
  $('enabled').addEventListener('change', (e) => saveSettings((s) => { s.enabled = e.target.checked; }));
  $('openOptions').addEventListener('click', (e) => { e.preventDefault(); chrome.runtime.openOptionsPage(); });
  // ?tab=<id> lets the e2e test open the popup as a page aimed at a given tab.
  const forced = Number(new URLSearchParams(location.search).get('tab'));
  if (forced) { tabId = forced; refresh(); }
  else chrome.tabs.query({ active: true, currentWindow: true }).then(([tab]) => {
    tabId = tab && tab.id;
    refresh();
  });
})();
