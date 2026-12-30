/* Faith Mountain Live — volunteer screen */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // ---------- icons ----------
  const ICONS = {
    camera: '<rect x="2" y="6" width="14" height="12" rx="2"/><path d="M16 10.5l6-3.5v10l-6-3.5z"/>',
    cameraOff: '<rect x="2" y="6" width="14" height="12" rx="2"/><path d="M16 10.5l6-3.5v10l-6-3.5z"/><path d="M2 2l20 20" stroke-width="2.6"/>',
    mic: '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4M8 22h8"/>',
    micOff: '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4M8 22h8"/><path d="M2 2l20 20" stroke-width="2.6"/>',
    broadcast: '<circle cx="12" cy="12" r="2.5" fill="currentColor"/><path d="M8 8a5.6 5.6 0 0 0 0 8M16 8a5.6 5.6 0 0 1 0 8M5 5a9.9 9.9 0 0 0 0 14M19 5a9.9 9.9 0 0 1 0 14"/>',
    stop: '<rect x="5" y="5" width="14" height="14" rx="2.5" fill="currentColor"/>',
    pin: '<path d="M9 3h6M10 3v6l-4 4h12l-4-4V3M12 13v8"/>',
    reply: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 6 6v5"/>',
    send: '<path d="M22 2L11 13M22 2l-7 20-4-9-9-4z"/>',
    trash: '<path d="M3 6h18M8 6V4h8v2M6 6l1 15h10l1-15M10 11v6M14 11v6"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    person: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5"/>',
    screen: '<rect x="2" y="4" width="20" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>',
    chat: '<path d="M21 12a8 8 0 0 1-11.6 7.1L3 21l1.9-6.4A8 8 0 1 1 21 12z"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    x: '<path d="M18 6L6 18M6 6l12 12"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
    headphones: '<path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1v-6h3zM3 19a2 2 0 0 0 2 2h1v-6H3z"/>',
    warn: '<path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
    check: '<path d="M20 6L9 17l-5-5"/>',
    youtube: '<rect x="2" y="5" width="20" height="14" rx="4" fill="#ff1f1f" stroke="none"/><path d="M10 9l5 3-5 3z" fill="#fff" stroke="none"/>',
    play: '<rect x="2.5" y="5.5" width="19" height="13" rx="3.5"/><path d="M10 9l5 3-5 3z" fill="currentColor"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
    lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    speaker: '<path d="M11 5L6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/>',
    layers: '<path d="M12 2l10 5-10 5L2 7z"/><path d="M2 17l10 5 10-5M2 12l10 5 10-5"/>',
    text: '<path d="M4 6h16M4 12h16M4 18h10"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 16v-5M12 8h.01"/>',
  };
  const svg = (n) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[n] || ''}</svg>`;
  function fillIcons(root) {
    root.querySelectorAll('[data-icon]').forEach((el) => {
      if (el.dataset.filled !== el.dataset.icon) { el.innerHTML = svg(el.dataset.icon); el.dataset.filled = el.dataset.icon; }
    });
  }
  function setIcon(el, n) { el.dataset.icon = n; fillIcons(el.parentNode); }

  // ---------- small UI helpers (also used by Settings) ----------
  function toast(msg, type, ms) {
    const t = document.createElement('div');
    t.className = 'toast ' + (type || '');
    t.textContent = msg;
    $('toasts').appendChild(t);
    setTimeout(() => t.remove(), ms || 4500);
  }
  function modal(html, opts) {
    opts = opts || {};
    const bg = document.createElement('div');
    bg.className = 'modal-bg';
    bg.innerHTML = `<div class="modal ${opts.wide ? 'wide' : ''} ${opts.cls || ''}">${html}</div>`;
    $('modalRoot').appendChild(bg);
    fillIcons(bg);
    const m = bg.firstChild;
    m.close = () => { bg.remove(); if (m.onclose) m.onclose(); };
    m.q = (sel) => m.querySelector(sel);
    return m;
  }
  function confirmBox({ title, body, ok, okClass, cancel }) {
    return new Promise((resolve) => {
      const m = modal(`<h2>${title}</h2>${body ? `<p>${body}</p>` : ''}
        <div class="actions"><button class="btn" data-a="no">${cancel || 'Cancel'}</button><button class="btn ${okClass || 'primary'}" data-a="yes">${ok || 'OK'}</button></div>`);
      m.q('[data-a=no]').onclick = () => { m.close(); resolve(false); };
      m.q('[data-a=yes]').onclick = () => { m.close(); resolve(true); };
    });
  }
  function alertBox(title, body) {
    const m = modal(`<h2>${title}</h2><p>${body}</p><div class="actions"><button class="btn primary">OK</button></div>`);
    m.q('button').onclick = () => m.close();
  }
  // Pill slider with a moving thumb.
  function segHTML(id, opts, value, cls) {
    const i = Math.max(0, opts.findIndex((o) => String(o.v) === String(value)));
    return `<div class="seg ${cls === undefined ? 'small' : cls}" id="${id}" style="--n:${opts.length};--i:${i}"><span class="seg-thumb"></span>${
      opts.map((o, k) => `<button data-v="${esc(o.v)}" class="${k === i ? 'sel' : ''}">${o.icon ? `<span data-icon="${o.icon}"></span>` : ''}${esc(o.label)}</button>`).join('')}</div>`;
  }
  function setSeg(el, v) {
    const btns = Array.from(el.querySelectorAll('button[data-v]'));
    const i = Math.max(0, btns.findIndex((b) => b.dataset.v === String(v)));
    el.style.setProperty('--i', i);
    btns.forEach((b, k) => b.classList.toggle('sel', k === i));
  }
  function bindSeg(el, onChange) {
    el.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-v]');
      if (!b || !el.contains(b) || b.classList.contains('sel')) return;
      setSeg(el, b.dataset.v);
      onChange(b.dataset.v);
    });
  }
  const switchHTML = (id, on) => `<label class="switch"><input type="checkbox" id="${id}" ${on ? 'checked' : ''}><span></span></label>`;

  // ---------- state ----------
  let S = {};
  let engine;
  const state = {
    live: 'off', liveSince: 0, liveTitle: '', liveDesc: '', watchUrl: '', cameraOn: true, soundOn: true, screen: null, ltId: null,
    chatOn: false, replyTo: null, listen: false,
    camInfo: null, camError: '', camRestartAt: 0, micInfo: null, micError: '', lastSoundAt: performance.now(),
    stats: null, abr: null, encWindow: [], lost: {}, reconnectDetail: '',
  };
  const chat = { byId: new Map(), count: 0 };

  async function save(patch) { Object.assign(S, patch); S = Object.assign(S, await fm.invoke('settings:set', patch)); }
  const today = () => Titles.dayKey(new Date());
  const signedIn = () => !!(S.youtube && S.youtube.signedIn);

  // ---------- title & description ----------
  function currentTitle() {
    const auto = Titles.smartTitle(new Date(), S.churchName || 'Faith Mountain Pentecostal Church');
    const o = S.titleOverride;
    if (o && o.day === today() && o.title) return Object.assign({}, auto, { title: o.title, custom: true });
    return Object.assign({}, auto, { custom: false });
  }
  function autoDescription(t) {
    return Titles.description(S.descriptionTemplate, { church: S.churchName, place: S.churchPlace, service: t.service, date: t.date });
  }
  function currentDescription(t) {
    const o = S.descOverride;
    if (o && o.day === today() && typeof o.text === 'string') return o.text;
    return autoDescription(t || currentTitle());
  }
  function renderTitle() {
    const t = currentTitle();
    const live = state.live !== 'off' && state.liveTitle;
    $('titleText').textContent = live ? state.liveTitle : t.title;
    $('titleBadge').textContent = t.custom ? 'EDITED' : 'AUTO';
    $('titleBadge').classList.toggle('custom', t.custom);
    const d = live ? state.liveDesc : currentDescription(t);
    $('descText').textContent = 'Description';
    $('descLine').title = d || 'Add a description';
  }
  async function pushDetails() {
    if (state.live === 'off' || !signedIn()) return;
    const r = await fm.invoke('live:updateTitle', { title: state.liveTitle, description: state.liveDesc });
    toast(r.ok ? 'Updated on YouTube' : 'Could not update YouTube: ' + r.error, r.ok ? 'ok' : 'warn');
  }
  function editTitle() {
    const t = currentTitle();
    const cur = state.live !== 'off' && state.liveTitle ? state.liveTitle : t.title;
    const m = modal(`<h2>Title</h2>
      <div class="field"><input id="tIn" maxlength="100" value="${esc(cur)}"></div>
      <div class="actions">${t.custom ? '<button class="btn ghost left" data-a="auto">Back to automatic</button>' : ''}<button class="btn" data-a="cancel">Cancel</button><button class="btn primary" data-a="save">Save</button></div>`);
    const input = m.q('#tIn');
    input.focus(); input.select();
    const apply = async (title) => {
      m.close();
      await save({ titleOverride: title ? { day: today(), title } : null });
      if (state.live !== 'off') { state.liveTitle = currentTitle().title; await pushDetails(); }
      renderTitle();
    };
    if (m.q('[data-a=auto]')) m.q('[data-a=auto]').onclick = () => apply('');
    m.q('[data-a=cancel]').onclick = () => m.close();
    m.q('[data-a=save]').onclick = () => { const v = input.value.trim(); apply(v === Titles.smartTitle(new Date(), S.churchName).title ? '' : v); };
    input.onkeydown = (e) => { if (e.key === 'Enter') m.q('[data-a=save]').click(); };
  }
  function toTemplate(text, t) {
    const swap = (s, v, token) => (v ? s.split(v).join(token) : s);
    let s = swap(text, t.service, '{service}');
    s = swap(s, t.date, '{date}');
    s = swap(s, S.churchName, '{church}');
    return swap(s, S.churchPlace, '{place}');
  }
  function editDescription() {
    const t = currentTitle();
    const cur = state.live !== 'off' ? state.liveDesc : currentDescription(t);
    const o = S.descOverride;
    const custom = !!(o && o.day === today());
    const m = modal(`<h2>Description</h2>
      <div class="field"><textarea id="dIn" rows="9" maxlength="4900">${esc(cur)}</textarea></div>
      <label class="check">${switchHTML('dAll', false)}Use for every stream</label>
      <div class="actions">${custom ? '<button class="btn ghost left" data-a="auto">Back to automatic</button>' : ''}<button class="btn" data-a="cancel">Cancel</button><button class="btn primary" data-a="save">Save</button></div>`, { wide: true });
    m.q('#dIn').focus();
    const after = async () => {
      if (state.live !== 'off') { state.liveDesc = currentDescription(currentTitle()); await pushDetails(); }
      renderTitle();
    };
    if (m.q('[data-a=auto]')) m.q('[data-a=auto]').onclick = async () => { m.close(); await save({ descOverride: null }); after(); };
    m.q('[data-a=cancel]').onclick = () => m.close();
    m.q('[data-a=save]').onclick = async () => {
      const text = m.q('#dIn').value.replace(/\s+$/, '');
      const all = m.q('#dAll').checked;
      m.close();
      if (all) await save({ descriptionTemplate: toTemplate(text, t), descOverride: null });
      else await save({ descOverride: { day: today(), text } });
      toast(all ? 'Saved for every stream' : 'Saved for today', 'ok');
      after();
    };
  }

  // ---------- who can watch ----------
  const PRIVACY = ['public', 'unlisted', 'private'];
  const PRIVACY_NAME = { public: 'Public', unlisted: 'Unlisted', private: 'Private' };
  function renderPrivacy() {
    const seg = $('privacySeg');
    const v = PRIVACY.indexOf(S.privacy) >= 0 ? S.privacy : 'public';
    seg.dataset.v = v;
    setSeg(seg, v);
    seg.classList.toggle('locked', !signedIn());
    seg.title = signedIn() ? 'Who can watch' : 'Needs the YouTube sign-in (Settings → YouTube)';
  }
  async function setPrivacy(v) {
    if (v === S.privacy || PRIVACY.indexOf(v) < 0) return;
    if (!signedIn()) {
      renderPrivacy();
      toast('Who can watch is set by the YouTube sign-in. Open Settings → YouTube.', 'warn', 6000);
      return;
    }
    const prev = S.privacy;
    S.privacy = v; renderPrivacy();
    await save({ privacy: v });
    // Changes whatever is live on the channel now (even a stream-key stream), and is
    // remembered for the next stream.
    const r = await fm.invoke('live:setPrivacy', v);
    if (!r.ok) { await save({ privacy: prev }); renderPrivacy(); toast('YouTube did not change it: ' + r.error, 'err', 8000); }
    else if (r.updated) toast(`Now ${PRIVACY_NAME[v]} on YouTube`, 'ok');
    else toast(`Nothing is live right now. The next stream will be ${PRIVACY_NAME[v]}.`, 'ok', 6000);
  }

  // ---------- preview sizing ----------
  function fitPreview() {
    const area = $('previewArea');
    const W = area.clientWidth, H = area.clientHeight;
    let w = W, h = W * 9 / 16;
    if (h > H) { h = H; w = H * 16 / 9; }
    const f = $('previewFrame');
    f.style.width = Math.floor(w) + 'px';
    f.style.height = Math.floor(h) + 'px';
  }

  // ---------- devices ----------
  const VIRTUAL_CAM = /virtual|\bobs\b|snap camera|manycam|camtwist|\bndi\b|syphon|mmhmm|xsplit|droidcam|epoccam|iriun|\bcamo\b|ecamm|screen/i;
  const BUILTIN_CAM = /facetime|built-in|integrated|isight/i;
  const AVOID_MIC = /^default|communications|built-in|internal|facetime|virtual|soundflower|blackhole|zoom|teams/i;

  async function listDevices() {
    let d = await navigator.mediaDevices.enumerateDevices();
    if (!d.some((x) => x.label)) {
      const tmp = await navigator.mediaDevices.getUserMedia({ audio: true, video: true }).catch(() => null);
      if (tmp) tmp.getTracks().forEach((t) => t.stop());
      d = await navigator.mediaDevices.enumerateDevices();
    }
    return { cams: d.filter((x) => x.kind === 'videoinput'), mics: d.filter((x) => x.kind === 'audioinput' && x.deviceId !== 'communications') };
  }
  function pickSaved(list, id, label) {
    if (id) { const m = list.find((d) => d.deviceId === id); if (m) return m.deviceId; }
    if (label) { const m = list.find((d) => d.label === label); if (m) return m.deviceId; }
    return '';
  }
  // A real camera or capture card first, then the built-in one, virtual cameras last.
  function pickCam(list) {
    const saved = pickSaved(list, S.cameraId, S.cameraLabel);
    if (saved) return saved;
    const d = list.find((x) => !VIRTUAL_CAM.test(x.label) && !BUILTIN_CAM.test(x.label)) || list.find((x) => !VIRTUAL_CAM.test(x.label)) || list[0];
    return d ? d.deviceId : '';
  }
  function pickMic(list) {
    const saved = pickSaved(list, S.micId, S.micLabel);
    if (saved) return saved;
    const d = list.find((x) => x.deviceId !== 'default' && !AVOID_MIC.test(x.label)) || list[0];
    return d ? d.deviceId : '';
  }

  function decideOutput(info) {
    const want = Number(S.resolution) || 1080;
    const ch = info && info.height ? info.height : 1080;
    let h = ch >= 2100 ? 2160 : ch >= 1400 ? 1440 : 1080;
    h = Math.max(1080, Math.min(h, want));
    const w = Math.round(h * 16 / 9);
    let f = info && info.fps ? info.fps : 30;
    f = Math.min(f, (Number(S.frameRate) || 30) + 0.5);
    const near = (a, b) => Math.abs(a - b) < 1.5;
    const fps = f >= 47 ? (near(f, 50) ? 50 : 60) : near(f, 25) ? 25 : near(f, 24) ? 24 : 30;
    return { w, h, fps };
  }
  function targetBitrate(h, fps) {
    const hi = fps > 30;
    if (h >= 2160) return hi ? 35e6 : 25e6;
    if (h >= 1440) return hi ? 18e6 : 12e6;
    return hi ? 12e6 : 9e6;
  }
  const qualityName = (h) => (h >= 2160 ? '4K' : h >= 1440 ? '1440p' : '1080p');

  function cameraErrorText(e) {
    const n = e && e.name;
    if (n === 'NotReadableError' || n === 'AbortError' || n === 'TrackStartError') return 'The camera is busy in another app (like OBS). Quit that app, then pick the camera again.';
    if (n === 'NotAllowedError') return 'The Mac is blocking the camera. Allow it in System Preferences → Security & Privacy → Camera.';
    if (n === 'NotFoundError' || n === 'OverconstrainedError') return 'That camera is not connected.';
    return 'The camera did not start. Pick it again below.';
  }
  async function startCamera(id) {
    state.camError = '';
    try {
      engine.camHeight = Number(S.resolution) || 1080;
      engine.camFps = Number(S.frameRate) || 30;
      const info = await engine.openCamera(id);
      state.camInfo = info;
      delete state.lost.camera;
      save({ cameraId: info.deviceId, cameraLabel: info.label });
      if (state.live === 'off') { const o = decideOutput(info); engine.setOutput(o.w, o.h, o.fps); }
    } catch (e) {
      if (e && e.message === 'cancelled') return;
      fm.log('camera failed: ' + (e && e.name) + ' ' + (e && e.message));
      state.camInfo = null;
      state.camError = cameraErrorText(e);
    }
    refreshDeviceLists();
  }
  async function startMic(id) {
    state.micError = '';
    try {
      const info = await engine.openMic(id);
      state.micInfo = info;
      delete state.lost.mic;
      state.lastSoundAt = performance.now();
      save({ micId: info.deviceId, micLabel: info.label });
    } catch (e) {
      fm.log('mic failed: ' + (e && e.name) + ' ' + (e && e.message));
      state.micInfo = null;
      state.micError = (e && e.name) === 'NotReadableError' ? 'The sound input is busy in another app. Quit that app, then pick it again.' : 'The sound input did not start. Pick it again below.';
    }
    refreshDeviceLists();
  }
  async function refreshDeviceLists() {
    let d;
    try { d = await listDevices(); } catch (_) { return; }
    const fill = (sel, list, cur, kind) => {
      sel.innerHTML = '';
      list.forEach((x, i) => {
        const o = document.createElement('option');
        o.value = x.deviceId;
        o.textContent = x.label || `${kind} ${i + 1}`;
        sel.appendChild(o);
      });
      if (cur && list.some((x) => x.deviceId === cur)) sel.value = cur;
      if (!list.length) { const o = document.createElement('option'); o.textContent = `No ${kind.toLowerCase()} found`; o.value = ''; sel.appendChild(o); }
    };
    fill($('cameraSelect'), d.cams, engine.cam.deviceId, 'Camera');
    fill($('micSelect'), d.mics, engine.mic.deviceId, 'Sound input');
    state.devices = d;
    // A device that went missing came back: reconnect to it.
    if (state.lost.camera && d.cams.length) startCamera(pickCam(d.cams));
    if (state.lost.mic && d.mics.length) startMic(pickMic(d.mics));
  }
  async function openDevices() {
    let d = { cams: [], mics: [] };
    try { d = await listDevices(); } catch (e) { fm.log('enumerate failed ' + e.message); }
    await startCamera(pickCam(d.cams));
    await startMic(pickMic(d.mics));
  }
  function onDeviceLost(kind) {
    state.lost[kind] = Date.now();
    toast(kind === 'camera' ? 'The camera was unplugged. It reconnects when it comes back.' : 'The sound input was unplugged. It reconnects when it comes back.', 'warn', 7000);
    setTimeout(refreshDeviceLists, 1500);
  }
  function setListen(on) {
    state.listen = on;
    engine.resumeAudio();
    engine.setMonitor(on);
    $('listenBtn').classList.toggle('on', on);
    if (on) toast('Listening. Use headphones so the room speakers don\'t feed back.', 'warn', 6000);
  }

  // ---------- live ----------
  function fmtDur(ms) {
    const s = Math.max(0, Math.floor(ms / 1000));
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}`;
  }
  function setLive(st, detail) {
    state.live = st;
    if (detail !== undefined) state.reconnectDetail = detail;
    const btn = $('goLiveBtn');
    btn.classList.remove('live', 'busy');
    const pill = $('statusPill');
    pill.className = 'status-pill';
    const isOn = st === 'live' || st === 'reconnecting' || st === 'connecting';
    if (st === 'off') {
      setIcon(btn.querySelector('.big-icon'), 'broadcast');
      $('goLiveMain').textContent = 'GO LIVE';
      pill.classList.add('off'); $('statusText').textContent = 'OFF AIR';
    } else if (st === 'starting' || st === 'ending') {
      btn.classList.add('busy');
      $('goLiveMain').textContent = st === 'starting' ? 'STARTING…' : 'ENDING…';
      pill.classList.add('connecting'); $('statusText').textContent = st === 'starting' ? 'CONNECTING' : 'ENDING';
    } else {
      btn.classList.add('live');
      setIcon(btn.querySelector('.big-icon'), 'stop');
      $('goLiveMain').textContent = 'END STREAM';
      if (st === 'live') { pill.classList.add('live'); $('statusText').textContent = 'LIVE ' + fmtDur(Date.now() - state.liveSince); }
      else { pill.classList.add('reconnecting'); $('statusText').textContent = st === 'connecting' ? 'CONNECTING' : 'RECONNECTING'; }
    }
    $('previewLive').hidden = st !== 'live';
    pill.title = st === 'off' ? '' : 'Open the stream on YouTube';
    pill.style.cursor = st === 'off' ? '' : 'pointer';
    $('previewFrame').classList.toggle('is-live', isOn);
    renderTitle();
    renderChatEmpty();
  }

  async function goLiveClicked() {
    if (state.live === 'starting' || state.live === 'ending') return;
    if (state.live !== 'off') return endLive();
    engine.resumeAudio();
    S = await fm.invoke('settings:get');
    if (!signedIn() && !S.streamKeySet) {
      const go = await confirmBox({ title: 'YouTube is not connected', body: 'This needs to be set up once in Settings.', ok: 'Open Settings', cancel: 'Close' });
      if (go) openSettings('youtube');
      return;
    }
    const t = currentTitle();
    let o = engine.out;
    const probe = await engine.pickEncoder(targetBitrate(o.h, o.fps)).catch(() => null);
    if (probe && !probe.hardware && (o.h > 1080 || o.fps > 30)) { engine.setOutput(1920, 1080, Math.min(30, o.fps)); o = engine.out; }
    const notes = [];
    if (!state.cameraOn) notes.push('The camera is OFF. Viewers will see the church logo.');
    else if (!engine.cameraAlive()) notes.push('There is no camera picture. Viewers will see the church logo.');
    if (!state.soundOn) notes.push('Sound is MUTED.');
    else if (performance.now() - state.lastSoundAt > 8000) notes.push('No sound is coming in. Check the sound board.');
    const m = modal(`<h2>Ready to go live?</h2>
      <div class="summary">
        <div><b>Title</b><span>${esc(t.title)}</span></div>
        <div><b>Who can watch</b><span>${signedIn() ? PRIVACY_NAME[S.privacy] || 'Public' : 'Set in YouTube Studio'}</span></div>
        <div><b>Picture</b><span>${qualityName(o.h)} · ${o.fps} fps</span></div>
        <div><b>Sound</b><span>${state.micInfo && state.micInfo.channels < 2 && S.channelMode === 'stereo' ? 'Mono' : 'Stereo'}</span></div>
      </div>
      ${notes.map((n) => `<div class="notice">${esc(n)}</div>`).join('')}
      <p style="margin:12px 0 0">It starts on the <b>Starting Soon</b> screen.</p>
      <div class="actions"><button class="btn" data-a="no">Not yet</button><button class="btn primary" data-a="go" style="font-size:20px;padding:14px 28px">● GO LIVE NOW</button></div>`);
    m.q('[data-a=no]').onclick = () => m.close();
    m.q('[data-a=go]').onclick = () => { m.close(); startLive(t); };
  }

  async function startLive(t) {
    setLive('starting');
    try {
      let o = engine.out;
      let choice = await engine.pickEncoder(targetBitrate(o.h, o.fps));
      // Without a hardware encoder, above 1080p30 is too much for the computer. Keep it smooth.
      if (!choice.hardware && (o.h > 1080 || o.fps > 30)) {
        fm.log('no hardware encoder: using 1080p30');
        engine.setOutput(1920, 1080, Math.min(30, o.fps));
        o = engine.out;
        choice = await engine.pickEncoder(targetBitrate(o.h, o.fps));
      }
      // Every stream opens on the Starting Soon screen.
      state.screen = 'starting'; engine.showScreen('starting'); renderScreens();
      state.liveTitle = t.title;
      state.liveDesc = currentDescription(t);
      const r = await fm.invoke('live:start', {
        title: t.title, description: state.liveDesc, width: o.w, height: o.h, fps: o.fps,
        videoCodec: choice.codec, videoBitrate: choice.config.bitrate,
      });
      if (!r.ok) {
        setLive('off');
        if (r.error === 'NOT_CONFIGURED') { openSettings('youtube'); return; }
        alertBox('Could not go live', esc(r.error));
        return;
      }
      state.watchUrl = r.watchUrl || '';
      state.liveSince = 0;
      state.abr = { target: choice.config.bitrate, current: choice.config.bitrate, lastChange: 0, goodSince: 0, liveAt: 0 };
      await engine.startEncoding(choice, { fade: true });
      if (state.live === 'starting') setLive('connecting');
      if (r.warning) alertBox('Streaming without chat', esc(r.warning));
    } catch (e) {
      fm.log('go live failed: ' + (e && e.stack || e));
      engine.stopEncoding();
      await fm.invoke('live:stop');
      setLive('off');
      alertBox('Could not go live', esc(e.message || String(e)));
    }
  }

  async function endLive() {
    const ok = await confirmBox({ title: 'End the livestream?', body: 'The picture and sound fade to black, then the stream ends.',
      ok: '■ END STREAM', okClass: 'danger', cancel: 'Keep streaming' });
    if (!ok || state.live === 'off' || state.live === 'ending') return;
    const since = state.liveSince;
    setLive('ending');
    // Fade picture and sound to black, then keep sending black for a few seconds so every
    // viewer (YouTube plays a little behind) sees the whole fade before the stream closes.
    engine.fadeToBlack(2500);
    await sleep(2500 + 5000);
    await engine.flushEncoding();
    engine.stopEncoding();
    await fm.invoke('live:stop');
    state.screen = null; engine.showScreen(null); renderScreens();
    engine.clearFades();
    const watch = state.watchUrl;
    state.liveTitle = ''; state.liveDesc = '';
    setLive('off');
    const m = modal(`<h2>The livestream has ended ✓</h2>
      <p>Thank you for serving today!${since ? ` The stream ran for <b>${fmtDur(Date.now() - since)}</b>.` : ''}</p>
      <div class="actions">${watch ? '<button class="btn" data-a="yt">Open on YouTube</button>' : ''}<button class="btn primary" data-a="ok">Done</button></div>`);
    if (watch) m.q('[data-a=yt]').onclick = () => fm.invoke('open:external', watch);
    m.q('[data-a=ok]').onclick = () => m.close();
  }

  async function resumeLive(ls) {
    try {
      fm.log('resuming live after reload');
      state.liveTitle = ls.opts.title;
      state.liveDesc = ls.opts.description || '';
      engine.setOutput(ls.opts.width, ls.opts.height, ls.opts.fps);
      const choice = await engine.pickEncoder(ls.opts.videoBitrate);
      state.abr = { target: ls.opts.videoBitrate, current: ls.opts.videoBitrate, lastChange: 0, goodSince: 0, liveAt: 0 };
      state.watchUrl = ls.watchUrl || '';
      await fm.invoke('live:reattach');
      await engine.startEncoding(choice, { fade: false });
      state.liveSince = ls.since;
      setLive('live');
    } catch (e) { fm.log('resume failed ' + e.message); }
  }

  function onLiveStatus(s) {
    if (s.state === 'live') {
      if (state.live === 'off' || state.live === 'ending') return;
      if (!state.liveSince) { state.liveSince = Date.now(); toast("You're LIVE on YouTube!", 'ok'); }
      else if (state.live === 'reconnecting') toast('Reconnected. The stream is back on.', 'ok');
      setLive('live', '');
    } else if (s.state === 'reconnecting') {
      if (state.live === 'off' || state.live === 'ending') return;
      setLive('reconnecting', s.detail || '');
    } else if (s.state === 'connecting') {
      if (state.live === 'starting') setLive('connecting');
    } else if (s.state === 'error') {
      alertBox('Streaming problem', esc(s.detail || 'Unknown error'));
    }
  }

  // Adjusts picture quality automatically when the church internet can't keep up.
  function onStats(st) {
    state.stats = st;
    const a = state.abr;
    if (!a || state.live !== 'live' || !st.live) return;
    const now = Date.now();
    if (!a.liveAt) a.liveAt = now;
    if (now - a.liveAt < 10000) return;
    if (st.bufferedSec > 1.5 && now - a.lastChange > 4000) {
      const next = Math.max(a.target * 0.3, a.current * 0.7);
      if (next < a.current - 1000) { a.current = next; a.lastChange = now; a.goodSince = 0; engine.setBitrate(next); }
    } else if (st.bufferedSec < 0.3) {
      if (!a.goodSince) a.goodSince = now;
      if (a.current < a.target && now - a.goodSince > 30000 && now - a.lastChange > 30000) {
        a.current = Math.min(a.target, a.current * 1.2); a.lastChange = now; a.goodSince = now; engine.setBitrate(a.current);
      }
    } else a.goodSince = 0;
  }

  // ---------- camera / sound toggles ----------
  function setCamera(on) {
    state.cameraOn = on;
    engine.setCameraOn(on);
    const b = $('cameraBtn');
    b.classList.toggle('on', on); b.classList.toggle('off', !on);
    setIcon($('cameraIcon'), on ? 'camera' : 'cameraOff');
    $('cameraMain').textContent = on ? 'CAMERA ON' : 'CAMERA OFF';
  }
  function setSound(on) {
    state.soundOn = on;
    engine.setMuted(!on);
    const b = $('soundBtn');
    b.classList.toggle('on', on); b.classList.toggle('off', !on);
    setIcon($('soundIcon'), on ? 'mic' : 'micOff');
    $('soundMain').textContent = on ? 'SOUND ON' : 'MUTED';
    state.lastSoundAt = performance.now();
  }

  function meterLoop() {
    const toPct = (db) => Math.max(0, Math.min(100, ((db + 60) / 60) * 100));
    const L = $('meterL'), R = $('meterR');
    const bar = L.parentNode;
    const hold = { l: -100, r: -100 };
    const frame = () => {
      try {
        const lv = engine.levels();
        hold.l = Math.max(lv.l, hold.l - 1.2); hold.r = Math.max(lv.r, hold.r - 1.2);
        bar.parentNode.parentNode.style.setProperty('--meter-w', bar.clientWidth + 'px');
        L.style.width = toPct(hold.l) + '%';
        R.style.width = toPct(hold.r) + '%';
        if (Math.max(lv.l, lv.r) > -50 || !state.soundOn) state.lastSoundAt = performance.now();
      } catch (_) {}
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  // ---------- full screens ----------
  const SCREENS = [
    { id: 'starting', label: 'Starting Soon' }, { id: 'give', label: 'Give (Vanco)' },
    { id: 'logo', label: 'Church Logo' }, { id: 'ending', label: 'Ending Soon' },
  ];
  function renderScreens() {
    const box = $('screens');
    box.innerHTML = SCREENS.map((s) => {
      const on = state.screen === s.id;
      return `<button class="tile ${on ? 'on' : ''}" data-id="${s.id}"><img src="${SCREEN_IMAGES[s.id]}" alt="">
        ${on ? '<span class="onair">ON SCREEN</span>' : ''}
        <div class="tile-label">${s.label}<span class="tile-state">${on ? 'Tap to remove' : 'Tap to show'}</span></div></button>`;
    }).join('');
    box.querySelectorAll('.tile').forEach((el) => {
      el.onclick = () => {
        state.screen = state.screen === el.dataset.id ? null : el.dataset.id;
        engine.showScreen(state.screen);
        renderScreens();
      };
    });
  }

  // ---------- names ----------
  function renderNames() {
    const q = $('nameSearch').value.trim().toLowerCase();
    const list = (S.names || []).filter((n) => !q || (n.name + ' ' + (n.title || '')).toLowerCase().indexOf(q) >= 0);
    let html = '';
    for (const g of NAME_GROUPS) {
      const items = list.filter((n) => (n.group || 'church') === g.id);
      if (!items.length) continue;
      html += `<div class="group-label">${g.label}</div>`;
      for (const n of items) {
        const on = state.ltId === n.id;
        html += `<div class="name ${on ? 'on' : ''}" data-id="${esc(n.id)}">
          <div class="name-main"><span data-icon="person"></span>
            <span><div class="nm">${esc(n.name)}</div>${n.title ? `<div class="nt">${esc(n.title)}</div>` : ''}</span>
            ${on ? '<span class="nstate">ON SCREEN<br>tap to hide</span>' : ''}</div>
          <button class="name-edit" title="Edit this name"><span data-icon="edit"></span></button>
          ${on ? '<span class="prog"></span>' : ''}</div>`;
      }
    }
    if (!list.length) html = `<div class="chat-empty">No names found.${q ? ' Tap “Add” to add one.' : ''}</div>`;
    $('names').innerHTML = html;
    fillIcons($('names'));
    $('names').querySelectorAll('.name').forEach((el) => {
      el.onclick = (e) => {
        const id = el.dataset.id;
        const person = S.names.find((n) => n.id === id);
        if (!person) return;
        if (e.target.closest('.name-edit')) return editName(person);
        if (state.ltId === id) { engine.hideLowerThird(); state.ltId = null; }
        else { engine.showLowerThird(person, Number(S.lowerThirdSeconds) || 0); state.ltId = id; }
        renderNames();
      };
    });
  }
  function editName(person) {
    const isNew = !person;
    const p = person || { id: 'n' + Date.now(), name: '', title: '', group: 'church' };
    let group = p.group || 'church';
    const m = modal(`<h2>${isNew ? 'Add a name' : 'Edit name'}</h2>
      <div class="field"><label>Name</label><input id="nName" maxlength="60" value="${esc(p.name)}" placeholder="Bro. John Smith"></div>
      <div class="field"><label>Second line (optional)</label><input id="nTitle" maxlength="60" value="${esc(p.title)}" placeholder="Guest Speaker"></div>
      <div class="field"><label>List</label>${segHTML('nGroup', NAME_GROUPS.map((g) => ({ v: g.id, label: g.label })), group, '')}</div>
      <div class="actions">${isNew ? '' : '<button class="btn danger-outline left" data-a="del"><span data-icon="trash"></span>Delete</button>'}<button class="btn" data-a="cancel">Cancel</button><button class="btn primary" data-a="save">Save</button></div>`);
    bindSeg(m.q('#nGroup'), (v) => { group = v; });
    m.q('#nName').focus();
    m.q('[data-a=cancel]').onclick = () => m.close();
    if (m.q('[data-a=del]')) m.q('[data-a=del]').onclick = async () => {
      m.close();
      if (!await confirmBox({ title: 'Delete this name?', body: esc(p.name), ok: 'Delete', okClass: 'danger' })) return;
      if (state.ltId === p.id) { engine.hideLowerThird(); state.ltId = null; }
      await save({ names: S.names.filter((n) => n.id !== p.id) });
      renderNames();
    };
    m.q('[data-a=save]').onclick = async () => {
      const name = m.q('#nName').value.trim();
      if (!name) { m.q('#nName').focus(); return; }
      const upd = { id: p.id, name, title: m.q('#nTitle').value.trim(), group };
      const names = (S.names || []).slice();
      const i = names.findIndex((n) => n.id === p.id);
      if (i >= 0) names[i] = upd; else names.push(upd);
      m.close();
      await save({ names });
      renderNames();
      toast(isNew ? `Added ${name}` : 'Saved', 'ok');
    };
    m.q('#nName').onkeydown = m.q('#nTitle').onkeydown = (e) => { if (e.key === 'Enter') m.q('[data-a=save]').click(); };
  }

  // ---------- chat ----------
  function renderChatEmpty() {
    const el = $('chatEmpty');
    if (!el) return;
    if (!signedIn()) el.innerHTML = '<b>Chat needs the YouTube sign-in.</b><br>Settings → YouTube.';
    else if (state.live === 'off') el.innerHTML = '<b>Chat shows up here once you go live.</b>';
    else el.innerHTML = '<b>No messages yet.</b><br>Say hello to everyone watching!';
    el.hidden = chat.count > 0;
  }
  function chatTime(iso) {
    const d = new Date(iso);
    return isNaN(d) ? '' : d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  }
  function msgNode(m) {
    const el = document.createElement('div');
    el.className = 'msg' + (m.mine || m.isOwner ? ' mine' : '');
    el.dataset.id = m.id;
    const letter = esc((m.author || '?').trim().charAt(0).toUpperCase());
    const av = m.avatar ? `<img class="avatar" src="${esc(m.avatar)}" alt="">` : `<div class="avatar letter">${letter}</div>`;
    const badges = (m.isOwner ? '<span class="badge">CHURCH</span>' : '') + (m.isMod ? '<span class="badge mod">MOD</span>' : '') + (m.amount ? `<span class="badge money">${esc(m.amount)}</span>` : '');
    el.innerHTML = `${av}<div class="msg-body"><div class="msg-head"><span class="author">${esc(m.author)}</span>${badges}<span class="time">${chatTime(m.time)}</span></div>
      <div class="msg-text">${esc(m.text)}</div>
      <div class="msg-actions"><button class="act reply" data-a="reply"><span data-icon="reply"></span>Reply</button>
      <button class="act del" data-a="del" title="Remove this message"><span data-icon="trash"></span></button></div></div>`;
    const img = el.querySelector('img.avatar');
    if (img) img.onerror = () => { const d = document.createElement('div'); d.className = 'avatar letter'; d.textContent = (m.author || '?').trim().charAt(0).toUpperCase(); img.replaceWith(d); };
    fillIcons(el);
    el.querySelector('[data-a=reply]').onclick = () => replyTo(m);
    el.querySelector('[data-a=del]').onclick = () => removeMsg(m);
    return el;
  }
  function onChat({ messages, deleted }) {
    const list = $('chatList');
    const atBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 40;
    let added = 0;
    for (const m of messages || []) {
      if (chat.byId.has(m.id)) continue;
      const node = msgNode(m);
      chat.byId.set(m.id, { m, node });
      list.appendChild(node);
      chat.count++; added++;
    }
    for (const id of deleted || []) {
      const x = chat.byId.get(id);
      if (x) { x.node.remove(); chat.byId.delete(id); chat.count--; }
    }
    while (chat.count > 400) {
      const first = chat.byId.keys().next().value;
      chat.byId.get(first).node.remove(); chat.byId.delete(first); chat.count--;
    }
    renderChatEmpty();
    if (added) {
      if (atBottom) list.scrollTop = list.scrollHeight;
      else $('newMsgsBtn').hidden = false;
    }
  }
  function replyTo(m) {
    state.replyTo = m;
    const r = $('replyingTo');
    r.hidden = false;
    r.innerHTML = `Replying to <b>${esc(m.author)}</b> <button>Cancel</button>`;
    r.querySelector('button').onclick = () => { state.replyTo = null; r.hidden = true; $('chatInput').value = ''; };
    const input = $('chatInput');
    input.value = `@${m.author} `;
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
  }
  async function sendChat() {
    const input = $('chatInput');
    const text = input.value.trim();
    if (!text) return;
    if (!signedIn()) { toast('Chat needs the YouTube sign-in (Settings).', 'warn'); return; }
    if (state.live === 'off' || !state.chatOn) { toast('You can chat once the stream is live.', 'warn'); return; }
    const b = $('chatSendBtn');
    b.disabled = true;
    const r = await fm.invoke('chat:send', text);
    b.disabled = false;
    if (r.ok) { input.value = ''; state.replyTo = null; $('replyingTo').hidden = true; $('chatList').scrollTop = 1e9; }
    else toast('Message not sent: ' + r.error, 'err', 7000);
  }
  async function removeMsg(m) {
    if (!await confirmBox({ title: 'Remove this message?', body: `“${esc(m.text)}” from ${esc(m.author)}`, ok: 'Remove', okClass: 'danger' })) return;
    const r = await fm.invoke('chat:delete', m.id);
    if (!r.ok) toast('Could not remove: ' + r.error, 'err');
  }
  function onChatStatus(s) {
    state.chatOn = !!s.on;
    const el = $('chatState');
    el.className = 'chat-state';
    if (!s.on) { el.textContent = ''; return; }
    if (s.ok === false) { el.classList.add('err'); el.textContent = 'DELAYED'; el.title = s.error || ''; }
    else { el.classList.add('on'); el.textContent = 'CONNECTED'; el.title = ''; }
  }

  // ---------- settings ----------
  function renderYtChip() {
    const chip = $('ytChip');
    chip.classList.remove('warn');
    if (signedIn()) $('ytChipText').textContent = (S.youtube.channel && S.youtube.channel.title) || 'YouTube';
    else if (S.streamKeySet) $('ytChipText').textContent = 'Stream key';
    else { $('ytChipText').textContent = 'Not connected'; chip.classList.add('warn'); }
  }
  function renderAll() { renderTitle(); renderYtChip(); renderChatEmpty(); renderPrivacy(); renderNames(); }

  function openSettings(pane) {
    window.openSettingsUI({
      S: () => S, refreshS: async () => { S = await fm.invoke('settings:get'); return S; }, save, engine, state,
      startCamera, startMic, listDevices, setListen, renderAll, toast, alertBox, confirmBox,
      isLive: () => state.live !== 'off', currentTitle,
      onSignInView: (v) => { signInView = v; },
    }, pane);
  }
  let signInView = null; // the Settings sign-in step that shows the code

  // ---------- every second ----------
  function everySecond() {
    if (state.live === 'live') $('statusText').textContent = 'LIVE ' + fmtDur(Date.now() - state.liveSince);
    if (state.live === 'off') renderTitle();

    // Name on screen: progress bar + auto-clear when it finishes
    if (state.ltId) {
      const lt = engine.lowerThirdState();
      if (!lt) { state.ltId = null; renderNames(); }
      else if (lt.remaining) {
        const total = (Number(S.lowerThirdSeconds) || 10) * 1000;
        const el = document.querySelector(`.name[data-id="${state.ltId}"] .prog`);
        if (el) el.style.width = (100 * lt.remaining / total) + '%';
      }
    }

    // A camera that stops sending pictures is restarted on its own.
    const stalled = engine.cameraStalledMs();
    if (stalled > 5000 && Date.now() - state.camRestartAt > 15000) {
      state.camRestartAt = Date.now();
      fm.log('camera stalled ' + Math.round(stalled) + 'ms, restarting');
      startCamera(engine.cam.deviceId);
    }

    // Encoder keeping up?
    const es = engine.encoderStats();
    state.encWindow.push(es);
    if (state.encWindow.length > 10) state.encWindow.shift();
    const first = state.encWindow[0];
    const enc = es.encoded - first.encoded, drop = es.dropped - first.dropped;
    const struggling = engine.enc && state.encWindow.length >= 10 && drop > 0.1 * (enc + drop);

    // Stream card
    const st = state.stats;
    const hI = $('hInternet'), hQ = $('hQuality');
    hI.className = 'hdot'; hQ.className = 'hdot';
    const a = state.abr;
    const o = engine.out;
    if (state.live === 'off') {
      $('hInternetText').textContent = 'Ready';
      hI.classList.add('good');
      $('hQualityText').textContent = `${qualityName(o.h)} · ${o.fps} fps · ${S.channelMode === 'stereo' || !S.channelMode ? 'Stereo' : 'Mono'}`;
      hQ.classList.add('good');
    } else if (state.live === 'reconnecting') {
      hI.classList.add('bad');
      $('hInternetText').textContent = 'Reconnecting…';
      $('hQualityText').textContent = `${qualityName(o.h)} · ${o.fps} fps`;
    } else if (st && st.live) {
      const lowered = a && a.current < a.target * 0.95;
      hI.classList.add(st.bufferedSec > 1.5 ? 'bad' : lowered ? 'warn' : 'good');
      $('hInternetText').textContent = st.bufferedSec > 1.5 ? 'Internet struggling' : lowered ? 'Internet slow · quality lowered' : `Internet good · ${(st.kbps / 1000).toFixed(1)} Mbps`;
      hQ.classList.add(struggling ? 'warn' : 'good');
      $('hQualityText').textContent = struggling ? 'Computer struggling' : `${qualityName(o.h)} · ${o.fps} fps`;
    } else {
      hI.classList.add('warn');
      $('hInternetText').textContent = 'Connecting…';
      $('hQualityText').textContent = `${qualityName(o.h)} · ${o.fps} fps`;
    }

    // Big warning on the preview, most important first
    let warn = '';
    if (state.live === 'reconnecting') warn = 'Reconnecting to YouTube… the stream continues on its own.';
    else if (state.camError) warn = state.camError;
    else if (state.cameraOn && !engine.cameraAlive()) warn = state.camInfo ? 'The camera stopped sending a picture. Reconnecting…' : 'No camera. Pick one below the picture.';
    else if (state.micError) warn = state.micError;
    else if (state.soundOn && state.micInfo && performance.now() - state.lastSoundAt > 20000) warn = 'No sound coming in. Check the sound board and cable.';
    else if (!state.micInfo) warn = 'No sound input. Pick one below the picture.';
    else if (struggling) warn = 'This computer is struggling. In Settings → Video, pick 1080p.';
    const wb = $('warnBanner');
    if (warn) { wb.innerHTML = svg('warn') + '<span>' + esc(warn) + '</span>'; wb.querySelector('svg').style.width = '24px'; }
    wb.hidden = !warn;
  }

  // ---------- wiring ----------
  function bindUI() {
    $('goLiveBtn').onclick = goLiveClicked;
    $('cameraBtn').onclick = () => setCamera(!state.cameraOn);
    $('soundBtn').onclick = () => { engine.resumeAudio(); setSound(!state.soundOn); };
    $('cameraSelect').onchange = (e) => { if (e.target.value) { save({ cameraId: e.target.value, cameraLabel: '' }); startCamera(e.target.value); } };
    $('micSelect').onchange = (e) => { if (e.target.value) startMic(e.target.value); };
    $('listenBtn').onclick = () => setListen(!state.listen);
    $('settingsBtn').onclick = () => openSettings();
    $('ytChip').onclick = () => openSettings('youtube');
    $('statusPill').onclick = () => {
      if (state.live === 'off') return;
      if (state.watchUrl) fm.invoke('open:external', state.watchUrl);
      else toast('Streaming with the stream key: watch it in YouTube Studio.', 'warn');
    };
    $('titleLine').onclick = editTitle;
    $('descLine').onclick = editDescription;
    $('privacySeg').onclick = (e) => { const b = e.target.closest('button[data-v]'); if (b) setPrivacy(b.dataset.v); };
    $('nameSearch').oninput = renderNames;
    $('addNameBtn').onclick = () => editName(null);
    $('chatSendBtn').onclick = sendChat;
    $('chatInput').onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendChat(); } };
    $('newMsgsBtn').onclick = () => { $('chatList').scrollTop = $('chatList').scrollHeight; $('newMsgsBtn').hidden = true; };
    $('chatList').onscroll = () => {
      const l = $('chatList');
      if (l.scrollHeight - l.scrollTop - l.clientHeight < 40) $('newMsgsBtn').hidden = true;
    };
    document.addEventListener('click', () => engine.resumeAudio(), { once: true });
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      const bgs = document.querySelectorAll('.modal-bg');
      const top = bgs[bgs.length - 1];
      if (top && top.firstChild.dataset.esc !== 'no') top.firstChild.close();
    });

    fm.on('live-status', onLiveStatus);
    fm.on('live-stats', onStats);
    fm.on('need-keyframe', () => engine.requestKeyframe());
    fm.on('chat', onChat);
    fm.on('chat-status', onChatStatus);
    fm.on('settings', (s) => { S = s; renderYtChip(); renderChatEmpty(); renderPrivacy(); });
    fm.on('yt-device-code', (c) => { if (signInView) signInView.code(c); });
    fm.on('yt-browser-signin', () => { if (signInView) signInView.browser(); });
    fm.on('update-ready', (u) => toast(`Update ${u.version} is ready. It starts next time the app opens.`, 'ok', 8000));
  }

  // One-time fixes to a saved names list.
  async function migrateNames() {
    if (!Number(S.frameRate)) await save({ frameRate: 30 });
    if (S.namesFix1) return;
    // Bishop Vaughn Morton and Rev. Jeremy Wilbanks are guests: move them into Guests, in last-name order.
    const last = (n) => n.name.trim().split(/\s+/).pop().toLowerCase();
    const names = (S.names || []).slice();
    for (const who of ['Bishop Vaughn Morton', 'Rev. Jeremy Wilbanks']) {
      const i = names.findIndex((n) => n.name === who && (n.group || 'church') !== 'guest');
      if (i < 0) continue;
      const p = Object.assign({}, names.splice(i, 1)[0], { group: 'guest' });
      const at = names.findIndex((n) => n.group === 'guest' && last(n) > last(p));
      if (at >= 0) names.splice(at, 0, p); else names.push(p);
    }
    await save({ names, namesFix1: true });
  }

  async function init() {
    window.FMUI = { svg, fillIcons, modal, toast, confirmBox, alertBox, esc, segHTML, setSeg, bindSeg, switchHTML };
    fillIcons(document);
    S = await fm.invoke('settings:get');
    if (!Array.isArray(S.names) || !S.names.length) await save({ names: DEFAULT_NAMES, namesFix1: true });
    else await migrateNames();
    engine = new Engine($('program'), {
      log: (msg) => fm.log(msg),
      onVideo: (c) => fm.video(c),
      onAudio: (a) => fm.audio(a),
      onDeviceLost,
      onEncoderFailed: () => alertBox('Video problem', 'The video encoder stopped. End the stream and go live again.'),
    });
    engine.camHeight = Number(S.resolution) || 1080;
    engine.camFps = Number(S.frameRate) || 30;
    engine.syncOffsetMs = Number(S.syncOffsetMs) || 0;
    engine.fadeSec = Number(S.fadeSeconds) || 1.5;
    await engine.init();
    engine.setChannels(S.channelMode || 'stereo');
    fitPreview();
    new ResizeObserver(fitPreview).observe($('previewArea'));
    bindUI();
    renderScreens(); renderAll();
    setLive('off');
    await openDevices();
    navigator.mediaDevices.addEventListener('devicechange', () => setTimeout(refreshDeviceLists, 500));
    meterLoop();
    setInterval(everySecond, 1000);
    everySecond();
    const ls = await fm.invoke('live:state');
    if (ls.live) resumeLive(ls);
    window.__fm = { state, engine, chat, openSettings };
    fm.invoke('app:healthy');
  }

  init().catch((e) => { fm.log('init failed ' + (e && e.stack || e)); alertBox('Startup problem', esc(e.message || String(e))); });
})();
