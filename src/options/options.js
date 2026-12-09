// Options page: every setting, genre table, channel/video lists, key bindings, backup.
(function () {
  'use strict';
  const VSG = window.VSG;
  const { h, fmtSpeed: fmt } = VSG;
  const $ = (id) => document.getElementById(id);
  let store = null;

  function toast(text) {
    const t = $('toast');
    t.textContent = text;
    t.classList.add('show');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => t.classList.remove('show'), 1500);
  }

  async function saveSettings(fn) {
    store.settings = await VSG.store.updateSettings(fn);
    toast('Saved');
    render();
  }
  async function saveVideos(fn) {
    store.videoOverrides = await VSG.store.updateVideoOverrides(fn);
    toast('Saved');
    render();
  }

  const speedInput = (value, onSave, allowBlank) => h('input', {
    type: 'number', step: '0.05', min: '0.1', max: '16', value: value === null || value === undefined ? '' : value,
    placeholder: allowBlank ? 'default' : '',
    on: { change: (e) => {
      const raw = e.target.value.trim();
      if (raw === '' && allowBlank) return onSave(null);
      const v = VSG.cleanSpeed(raw, null);
      if (v === null) { toast('Not a valid speed'); return render(); }
      onSave(v);
    } },
  });

  // ---------- general ----------
  function renderGeneral() {
    const s = store.settings;
    const speedRow = (key, label, help) => [
      h('label', {}, label, help ? h('div', { class: 'muted small' }, help) : null),
      h('div', {}, speedInput(s[key], (v) => saveSettings((x) => { x[key] = v; }))),
    ];
    const numRow = (key, label, step, min, max) => [
      h('label', {}, label),
      h('div', {}, h('input', { type: 'number', step, min, max, value: s[key], on: { change: (e) => saveSettings((x) => { x[key] = Number(e.target.value); }) } })),
    ];
    const boolRow = (key, label) => [
      h('label', {}, label),
      h('div', {}, h('input', { type: 'checkbox', checked: s[key], on: { change: (e) => saveSettings((x) => { x[key] = e.target.checked; }) } })),
    ];
    $('general').textContent = '';
    $('general').append(h('div', { class: 'grid' },
      boolRow('enabled', 'Extension enabled'),
      speedRow('unsetGenreSpeed', 'Genre without a speed', 'YouTube video whose genre has no speed set, or has no genre'),
      speedRow('youtubeDefaultSpeed', 'YouTube default', 'When the video data could not be read, and on non-video YouTube pages'),
      speedRow('otherSitesSpeed', 'Other sites (outside YouTube)'),
      speedRow('liveSpeed', 'YouTube live streams', 'Start speed for live; keys still work'),
      [h('label', {}, 'YouTube Shorts', h('div', { class: 'muted small' }, 'Beats every genre/channel/video rule (live excepted); keys still work. Leave blank = Shorts use the normal rules')),
       h('div', {}, speedInput(s.shortsSpeed, (v) => saveSettings((x) => { x.shortsSpeed = v; }), true))],
      speedRow('preferredSpeed', 'Preferred speed (key G)'),
      numRow('step', 'Speed step for S / D', '0.05', '0.01', '4'),
      speedRow('minSpeed', 'Minimum speed'),
      speedRow('maxSpeed', 'Maximum speed'),
      numRow('seekSeconds', 'Rewind / advance seconds (Z / X)', '1', '1', '600'),
      boolRow('showOverlayOnChange', 'Show speed overlay when speed changes'),
    ));
  }

  // ---------- genres ----------
  function renderGenres() {
    const t = $('genres');
    t.textContent = '';
    t.append(h('tr', {}, h('th', {}, 'Genre'), h('th', {}, 'Speed'), h('th', {}, 'Type'), h('th', {}, '')));
    store.settings.genres.forEach((g, i) => {
      t.append(h('tr', {},
        h('td', {}, g.name),
        h('td', {}, speedInput(g.speed, (v) => saveSettings((s) => { s.genres[i].speed = v; }), true)),
        h('td', { class: 'muted' }, g.custom ? 'custom' : 'YouTube'),
        h('td', {}, g.custom ? h('button', { class: 'danger', on: { click: () => {
          if (!confirm(`Delete genre "${g.name}"? Videos/channels set to it will use the “genre without a speed” default.`)) return;
          saveSettings((s) => { s.genres.splice(i, 1); });
        } } }, 'Delete') : null),
      ));
    });
  }

  $('addGenre').addEventListener('click', () => {
    const name = $('newGenreName').value.trim();
    if (!name) return $('newGenreName').focus();
    if (store.settings.genres.some((g) => VSG.sameName(g.name, name))) return toast('Genre already exists');
    const sp = $('newGenreSpeed').value === '' ? null : VSG.cleanSpeed($('newGenreSpeed').value, null);
    $('newGenreName').value = ''; $('newGenreSpeed').value = '';
    saveSettings((s) => { s.genres.push({ name, speed: sp, custom: true }); });
  });

  function genreSelect(value, onSave) {
    return h('select', { on: { change: (e) => onSave(e.target.value || null) } },
      h('option', { value: '' }, '—'),
      store.settings.genres.map((g) => h('option', { value: g.name, selected: VSG.sameName(g.name, value || '') }, g.name)),
      value && !store.settings.genres.some((g) => VSG.sameName(g.name, value)) ? h('option', { value, selected: true }, value + ' (deleted)') : null,
    );
  }

  // ---------- channels ----------
  function renderChannels() {
    const t = $('channels');
    t.textContent = '';
    const entries = Object.entries(store.settings.channelRules).sort((a, b) => a[1].name.localeCompare(b[1].name));
    if (!entries.length) { t.append(h('tr', {}, h('td', { class: 'muted' }, 'None yet — add them from the popup on a YouTube video.'))); return; }
    t.append(h('tr', {}, h('th', {}, 'Channel'), h('th', {}, 'Speed'), h('th', {}, 'Genre'), h('th', {}, '')));
    for (const [id, r] of entries) {
      const set = (field, v) => saveSettings((s) => { if (v === null) delete s.channelRules[id][field]; else s.channelRules[id][field] = v; });
      t.append(h('tr', {},
        h('td', {}, h('a', { href: `https://www.youtube.com/channel/${encodeURIComponent(id)}`, target: '_blank' }, r.name)),
        h('td', {}, speedInput(r.speed, (v) => set('speed', v), true)),
        h('td', {}, genreSelect(r.genre, (v) => set('genre', v))),
        h('td', {}, h('button', { class: 'danger', on: { click: () => saveSettings((s) => { delete s.channelRules[id]; }) } }, 'Delete')),
      ));
    }
  }

  // ---------- videos ----------
  function renderVideos() {
    const t = $('videos');
    t.textContent = '';
    const q = $('videoFilter').value.trim().toLowerCase();
    const entries = Object.entries(store.videoOverrides)
      .filter(([id, o]) => !q || [id, o.title, o.channelName].some((x) => x && x.toLowerCase().includes(q)));
    if (!entries.length) { t.append(h('tr', {}, h('td', { class: 'muted' }, q ? 'No match.' : 'None yet — add them from the popup on a YouTube video.'))); return; }
    t.append(h('tr', {}, h('th', {}, 'Video'), h('th', {}, 'Channel'), h('th', {}, 'Speed'), h('th', {}, 'Genre'), h('th', {}, '')));
    for (const [id, o] of entries) {
      const set = (field, v) => saveVideos((all) => { if (v === null) delete all[id][field]; else all[id][field] = v; });
      t.append(h('tr', {},
        h('td', {}, h('a', { href: `https://www.youtube.com/watch?v=${encodeURIComponent(id)}`, target: '_blank' }, o.title || id)),
        h('td', {}, o.channelName || ''),
        h('td', {}, speedInput(o.speed, (v) => set('speed', v), true)),
        h('td', {}, genreSelect(o.genre, (v) => set('genre', v))),
        h('td', {}, h('button', { class: 'danger', on: { click: () => saveVideos((all) => { delete all[id]; }) } }, 'Delete')),
      ));
    }
  }
  $('videoFilter').addEventListener('input', () => renderVideos());

  // ---------- keys ----------
  let listening = null; // { action, button }
  function renderKeys() {
    const t = $('keys');
    t.textContent = '';
    for (const action of Object.keys(VSG.DEFAULT_KEYS)) {
      const code = store.settings.keys[action];
      const btn = h('button', { class: 'keybox', on: { click: () => {
        if (listening) listening.button.classList.remove('listening');
        listening = { action, button: btn };
        btn.classList.add('listening');
        btn.textContent = 'press a key…';
      } } }, VSG.codeLabel(code));
      t.append(h('tr', {}, h('td', {}, VSG.ACTION_LABELS[action]), h('td', {}, btn),
        h('td', { class: 'muted' }, 'default: ' + VSG.codeLabel(VSG.DEFAULT_KEYS[action]))));
    }
  }
  document.addEventListener('keydown', (e) => {
    if (!listening) return;
    e.preventDefault();
    const { action } = listening;
    listening = null;
    if (e.code === 'Escape') return render();
    if (e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) { toast('Modifier keys are not supported'); return render(); }
    const code = e.code === 'Backspace' || e.code === 'Delete' ? '' : e.code;
    const clash = code && Object.entries(store.settings.keys).find(([a, c]) => a !== action && c === code);
    saveSettings((s) => {
      if (clash) s.keys[clash[0]] = ''; // one key → one action
      s.keys[action] = code;
    });
    if (clash) toast(`${VSG.codeLabel(code)} was moved from “${VSG.ACTION_LABELS[clash[0]]}”`);
  }, true);

  // ---------- blocked sites ----------
  $('blocked').addEventListener('change', (e) => {
    const list = e.target.value.split(/\s+/).map((x) => x.trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/^www\./, '')).filter(Boolean);
    saveSettings((s) => { s.blockedSites = list; });
  });

  // ---------- backup ----------
  $('export').addEventListener('click', async () => {
    const blob = new Blob([await VSG.store.exportJson()], { type: 'application/json' });
    const a = h('a', { href: URL.createObjectURL(blob), download: `genre-aware-video-speed-${new Date().toISOString().slice(0, 10)}.json` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  });
  $('importBtn').addEventListener('click', () => $('importFile').click());
  $('importFile').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    if (!confirm('Import replaces ALL current settings, channel rules and video overrides. Continue?')) return;
    try {
      const n = await VSG.store.importJson(await f.text());
      await load();
      toast(`Imported: ${n.genres} genres, ${n.channels} channels, ${n.videos} videos`);
    } catch (err) {
      alert('Import failed: ' + err.message);
    }
  });
  $('reset').addEventListener('click', async () => {
    if (!confirm('Delete ALL settings, genres, channel rules and video overrides? (Export first if you want a backup.)')) return;
    await VSG.store.resetAll();
    await load();
    toast('Reset to defaults');
  });

  // ---------- main ----------
  function render() {
    renderGeneral();
    renderGenres();
    renderChannels();
    renderVideos();
    renderKeys();
    if (document.activeElement !== $('blocked')) $('blocked').value = store.settings.blockedSites.join('\n');
  }
  async function load() {
    store = await VSG.store.loadAll();
    render();
  }
  // Changes made in the popup while this page is open.
  VSG.store.onChange(() => { if (!document.activeElement || document.activeElement === document.body) load(); });
  load();
})();
