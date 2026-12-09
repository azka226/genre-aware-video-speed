// Options page: every setting, genre table, channel/video lists, key bindings, backup.
// Edits change a DRAFT only; nothing is stored until "Save settings" (or Ctrl+S).
// Typing never re-renders the page, so Tab moves between fields normally.
(function () {
  'use strict';
  const VSG = window.VSG;
  const { h, fmtSpeed: fmt } = VSG;
  const $ = (id) => document.getElementById(id);
  let store = null;      // the draft: { settings, videoOverrides }
  let dirty = false;
  let changedElsewhere = false;
  let saving = false;

  function toast(text) {
    const t = $('toast');
    t.textContent = text;
    t.classList.add('show');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => t.classList.remove('show'), 1500);
  }

  // ---------- draft + save bar ----------
  function updateBar() {
    const st = $('saveStatus');
    st.textContent = changedElsewhere && dirty
      ? 'Unsaved changes — settings were also changed in the popup; Save overwrites those, Discard loads them.'
      : dirty ? 'Unsaved changes' : 'All changes saved';
    st.className = dirty ? 'dirty' : 'muted';
    $('saveBtn').disabled = !dirty;
    $('discardBtn').disabled = !dirty;
  }
  function markDirty() { dirty = true; updateBar(); }

  // Change the draft. rerender only for structural changes (rows added/removed).
  function edit(fn, rerender) {
    fn(store);
    markDirty();
    if (rerender) render();
  }
  const editSettings = (fn, rerender) => edit((d) => fn(d.settings), rerender);
  const editVideos = (fn, rerender) => edit((d) => fn(d.videoOverrides), rerender);

  async function saveAll() {
    const bad = document.querySelector('input.invalid');
    if (bad) { bad.focus(); toast('Fix the fields marked in red first'); return; }
    saving = true;
    try {
      const settings = await VSG.store.saveSettings(store.settings);
      const videoOverrides = await VSG.store.saveVideoOverrides(store.videoOverrides);
      store = { settings, videoOverrides };
      dirty = false; changedElsewhere = false;
      render();
      toast('Settings saved');
    } finally {
      setTimeout(() => { saving = false; }, 300);
    }
  }
  async function discard() {
    dirty = false; changedElsewhere = false;
    await load();
    toast('Changes discarded');
  }

  // Number box for a speed. Updates the draft on every keystroke, no re-render.
  const speedInput = (value, onEdit, allowBlank) => h('input', {
    type: 'number', step: '0.05', min: '0.1', max: '16', value: value === null || value === undefined ? '' : value,
    placeholder: allowBlank ? 'default' : '',
    on: { input: (e) => {
      const raw = e.target.value.trim();
      const v = raw === '' ? null : VSG.cleanSpeed(raw, null);
      const ok = raw === '' ? allowBlank : v !== null;
      e.target.classList.toggle('invalid', !ok);
      e.target.title = ok ? '' : (allowBlank ? 'Enter a speed (0.07–16) or leave blank' : 'Enter a speed (0.07–16)');
      if (ok) onEdit(v); else markDirty();
    } },
  });

  // ---------- general ----------
  function renderGeneral() {
    const s = store.settings;
    const speedRow = (key, label, help) => [
      h('label', {}, label, help ? h('div', { class: 'muted small' }, help) : null),
      h('div', {}, speedInput(s[key], (v) => editSettings((x) => { x[key] = v; }))),
    ];
    const numRow = (key, label, step, min, max) => [
      h('label', {}, label),
      h('div', {}, h('input', { type: 'number', step, min, max, value: s[key], on: { input: (e) => editSettings((x) => { x[key] = Number(e.target.value); }) } })),
    ];
    const boolRow = (key, label) => [
      h('label', {}, label),
      h('div', {}, h('input', { type: 'checkbox', checked: s[key], on: { change: (e) => editSettings((x) => { x[key] = e.target.checked; }) } })),
    ];
    $('general').textContent = '';
    $('general').append(h('div', { class: 'grid' },
      boolRow('enabled', 'Extension enabled'),
      speedRow('unsetGenreSpeed', 'Genre without a speed', 'YouTube video whose genre has no speed set, or has no genre'),
      speedRow('youtubeDefaultSpeed', 'YouTube default', 'When the video data could not be read, and on non-video YouTube pages'),
      speedRow('otherSitesSpeed', 'Other sites (outside YouTube)'),
      speedRow('liveSpeed', 'YouTube live streams', 'Start speed for live; keys still work'),
      [h('label', {}, 'YouTube Shorts', h('div', { class: 'muted small' }, 'Beats every genre/channel/video rule (live excepted); keys still work. Leave blank = Shorts use the normal rules')),
       h('div', {}, speedInput(s.shortsSpeed, (v) => editSettings((x) => { x.shortsSpeed = v; }), true))],
      speedRow('preferredSpeed', 'Preferred speed (key G)'),
      numRow('step', 'Speed step for S / D', '0.05', '0.01', '4'),
      speedRow('minSpeed', 'Minimum speed'),
      speedRow('maxSpeed', 'Maximum speed'),
      numRow('seekSeconds', 'Rewind / advance seconds (Z / X)', '1', '1', '600'),
      boolRow('showOverlayOnChange', 'Show speed overlay when speed changes'),
      [h('label', {}, 'Remember speeds I set manually', h('div', { class: 'muted small' }, 'S/D keys, popup −/+ and the site’s own speed menu: 2 s after you stop, the speed is saved into the rule that decided it (genre, channel, video, Shorts or other-sites default). R/G and live streams are never saved.')),
       h('div', {}, h('input', { type: 'checkbox', checked: s.rememberManual, on: { change: (e) => editSettings((x) => { x.rememberManual = e.target.checked; }) } }))],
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
        h('td', {}, speedInput(g.speed, (v) => editSettings((s) => { s.genres[i].speed = v; }), true)),
        h('td', { class: 'muted' }, g.custom ? 'custom' : 'YouTube'),
        h('td', {}, g.custom ? h('button', { class: 'danger', title: 'Videos/channels set to this genre will use the “genre without a speed” default', on: { click: () => {
          editSettings((s) => { s.genres.splice(i, 1); }, true);
          toast(`“${g.name}” removed — Save to keep, Discard to undo`);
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
    editSettings((s) => { s.genres.push({ name, speed: sp, custom: true }); }, true);
    $('newGenreName').focus();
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
      const set = (field, v) => editSettings((s) => { if (v === null) delete s.channelRules[id][field]; else s.channelRules[id][field] = v; });
      t.append(h('tr', {},
        h('td', {}, h('a', { href: `https://www.youtube.com/channel/${encodeURIComponent(id)}`, target: '_blank' }, r.name)),
        h('td', {}, speedInput(r.speed, (v) => set('speed', v), true)),
        h('td', {}, genreSelect(r.genre, (v) => set('genre', v))),
        h('td', {}, h('button', { class: 'danger', on: { click: () => editSettings((s) => { delete s.channelRules[id]; }, true) } }, 'Delete')),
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
      const set = (field, v) => editVideos((all) => { if (v === null) delete all[id][field]; else all[id][field] = v; });
      t.append(h('tr', {},
        h('td', {}, h('a', { href: `https://www.youtube.com/watch?v=${encodeURIComponent(id)}`, target: '_blank' }, o.title || id)),
        h('td', {}, o.channelName || ''),
        h('td', {}, speedInput(o.speed, (v) => set('speed', v), true)),
        h('td', {}, genreSelect(o.genre, (v) => set('genre', v))),
        h('td', {}, h('button', { class: 'danger', on: { click: () => editVideos((all) => { delete all[id]; }, true) } }, 'Delete')),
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
    editSettings((s) => {
      if (clash) s.keys[clash[0]] = ''; // one key → one action
      s.keys[action] = code;
    }, true);
    if (clash) toast(`${VSG.codeLabel(code)} was moved from “${VSG.ACTION_LABELS[clash[0]]}”`);
  }, true);

  // ---------- blocked sites ----------
  $('blocked').addEventListener('input', (e) => {
    const list = e.target.value.split(/\s+/).map((x) => x.trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/^www\./, '')).filter(Boolean);
    editSettings((s) => { s.blockedSites = list; });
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
    if (!confirm('Import replaces ALL current settings, channel rules and video overrides' + (dirty ? ' (your unsaved changes are lost)' : '') + '. Continue?')) return;
    try {
      const n = await VSG.store.importJson(await f.text());
      dirty = false; changedElsewhere = false;
      await load();
      toast(`Imported: ${n.genres} genres, ${n.channels} channels, ${n.videos} videos`);
    } catch (err) {
      alert('Import failed: ' + err.message);
    }
  });
  $('reset').addEventListener('click', async () => {
    if (!confirm('Delete ALL settings, genres, channel rules and video overrides? (Export first if you want a backup.)')) return;
    await VSG.store.resetAll();
    dirty = false; changedElsewhere = false;
    await load();
    toast('Reset to defaults');
  });

  // ---------- main ----------
  function render() {
    updateBar();
    renderGeneral();
    renderGenres();
    renderChannels();
    renderVideos();
    renderKeys();
    $('blocked').value = store.settings.blockedSites.join('\n');
  }
  async function load() {
    store = await VSG.store.loadAll();
    render();
  }
  $('saveBtn').addEventListener('click', saveAll);
  $('discardBtn').addEventListener('click', discard);
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyS') { e.preventDefault(); if (dirty) saveAll(); }
  });
  window.addEventListener('beforeunload', (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });
  // Changes made in the popup while this page is open: reload if nothing is
  // being edited here, otherwise keep the draft and say so in the save bar.
  VSG.store.onChange(() => {
    if (saving) return;
    if (dirty) { changedElsewhere = true; updateBar(); } else load();
  });
  load();
})();
