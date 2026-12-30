/* Faith Mountain Live — Settings: a sidebar of sections and short grouped rows. */
(function () {
  'use strict';

  const PANES = [
    { id: 'youtube', label: 'YouTube', icon: 'play', color: '#e1251b' },
    { id: 'video', label: 'Video', icon: 'camera', color: '#2f6fde' },
    { id: 'sound', label: 'Sound', icon: 'speaker', color: '#d6416f' },
    { id: 'screen', label: 'On Screen', icon: 'layers', color: '#b8892a' },
    { id: 'info', label: 'Stream Info', icon: 'text', color: '#5b6474' },
    { id: 'about', label: 'About', icon: 'info', color: '#454b57' },
  ];

  window.openSettingsUI = function (ctx, startPane) {
    const U = window.FMUI;
    const esc = U.esc;
    const m = U.modal(`<nav class="s-side"><h2>Settings</h2>${PANES.map((p) =>
      `<button class="s-item" data-p="${p.id}"><span class="s-ico" style="background:${p.color}">${U.svg(p.icon)}</span>${p.label}</button>`).join('')}
      <button class="btn done" id="sDone">Done</button></nav><section class="s-pane" id="sPane"></section>`, { cls: 'settings' });
    const pane = m.q('#sPane');
    let cur = PANES.some((p) => p.id === startPane) ? startPane : 'youtube';
    let journey = null; // connecting YouTube: null | 'keys' | 'code'
    let keyEditing = false;

    m.querySelectorAll('.s-item').forEach((b) => { b.onclick = () => show(b.dataset.p); });
    m.q('#sDone').onclick = () => m.close();
    m.onclose = () => {
      if (journey === 'code') fm.invoke('yt:cancelSignIn');
      ctx.onSignInView(null);
      ctx.renderAll();
    };

    // ---------- building blocks ----------
    function show(id) {
      cur = id;
      m.querySelectorAll('.s-item').forEach((b) => b.classList.toggle('sel', b.dataset.p === id));
      render();
    }
    const head = (id) => { const p = PANES.find((x) => x.id === id); return `<h3><span class="s-ico" style="background:${p.color}">${U.svg(p.icon)}</span>${p.label}</h3>`; };
    const row = (label, ctl, sub) => `<div class="srow"><div class="slabel">${label}${sub ? `<small>${sub}</small>` : ''}</div><div class="sctl">${ctl}</div></div>`;
    const group = (rows, title) => `${title ? `<div class="group-title">${title}</div>` : ''}<div class="group">${rows.join('')}</div>`;
    const stepper = (id, v, unit) => `<div class="stepper" id="${id}"><button data-d="-1">−</button><span>${v}${unit}</span><button data-d="1">+</button></div>`;
    const q = (sel) => pane.querySelector(sel);
    const on = (sel, fn) => { const el = q(sel); if (el) el.onclick = fn; };
    const seg = (sel, fn) => { const el = q(sel); if (el) U.bindSeg(el, fn); };
    const sw = (sel, fn) => { const el = q(sel); if (el) el.onchange = () => fn(el.checked); };
    const changed = (sel, fn) => { const el = q(sel); if (el) el.onchange = () => fn(el.value); };
    function bindStepper(id, min, max, step, unit, fn) {
      const el = q('#' + id);
      if (!el) return;
      el.onclick = (e) => {
        const b = e.target.closest('[data-d]'); if (!b) return;
        const v = Math.max(min, Math.min(max, (parseInt(el.querySelector('span').textContent, 10) || 0) + Number(b.dataset.d) * step));
        el.querySelector('span').textContent = v + unit;
        fn(v);
      };
    }
    const options = (list, current, kind) => list.map((d, i) =>
      `<option value="${esc(d.deviceId)}" ${d.deviceId === current ? 'selected' : ''}>${esc(d.label || kind + ' ' + (i + 1))}</option>`).join('')
      || `<option value="">No ${kind.toLowerCase()} found</option>`;

    function render() {
      const S = ctx.S();
      const builders = { youtube: youtubeHTML, video: videoHTML, sound: soundHTML, screen: screenHTML, info: infoHTML, about: aboutHTML };
      pane.innerHTML = head(cur) + builders[cur](S);
      U.fillIcons(pane);
      ({ youtube: bindYoutube, video: bindVideo, sound: bindSound, screen: bindScreen, info: bindInfo, about: bindAbout })[cur](S);
    }

    // ---------- YouTube ----------
    function youtubeHTML(S) {
      const yt = S.youtube || {};
      let top;
      if (yt.signedIn) {
        const ch = yt.channel || {};
        top = `<div class="group"><div class="account">${ch.thumb ? `<img src="${esc(ch.thumb)}" alt="">` : '<span class="ph"></span>'}
          <div class="who"><b>${esc(ch.title || 'YouTube')}</b><span>Connected</span></div>
          <button class="btn small" id="yOut">Sign out</button></div></div>`;
      } else if (journey === 'keys') {
        top = `<div class="group journey"><div class="steps"><i class="on"></i><i></i></div>
          <h4>Paste the app keys</h4><p>From the church's Google Cloud project. <a href="#" id="yGuide">Show me how</a></p>
          <div class="field"><label>Client ID</label><input class="tf" id="yCid" placeholder="${yt.clientIdSet ? 'Saved ✓' : '…apps.googleusercontent.com'}"></div>
          <div class="field"><label>Client Secret</label><input class="tf" id="ySec" type="password" placeholder="${yt.clientIdSet ? 'Saved ✓' : ''}"></div>
          <div class="row"><button class="btn" id="yBack">Back</button><button class="btn primary" id="yNext">Continue</button></div></div>`;
      } else if (journey === 'code') {
        top = `<div class="group journey"><div class="steps"><i class="on"></i><i class="on"></i></div>
          <div id="yCodeBody"><h4>Getting a code…</h4><p>One moment.</p></div>
          <div class="row" id="yCodeBtns"><button class="btn" id="yCancel">Cancel</button></div></div>`;
      } else {
        top = `<div class="group journey"><h4>Connect the church channel</h4>
          <p>Do this once. Titles, chat and who can watch then work by themselves.</p>
          <div class="row"><button class="btn primary big-yt" id="yStart"><span data-icon="youtube"></span>Connect YouTube</button></div></div>`;
      }
      const latency = U.segHTML('yLat', [{ v: 'normal', label: 'Normal' }, { v: 'low', label: 'Low' }, { v: 'ultraLow', label: 'Ultra-low' }], S.latency || 'low');
      return top
        + group([row('Viewer delay', latency), row('Rewind while live', U.switchHTML('yDvr', S.dvr !== false))], 'Stream')
        + group([keyRow(S)], 'Backup');
    }
    function keyRow(S) {
      if (keyEditing) {
        return `<div class="srow"><div class="slabel">Stream key</div><div class="sctl"><input class="tf" id="kIn" type="password" placeholder="Paste from YouTube Studio" style="width:260px">
          <button class="btn small primary" id="kSave">Save</button><button class="btn small" id="kCancel">Cancel</button></div></div>`;
      }
      return row('Stream key', `<span class="sval">${S.streamKeySet ? 'Saved' : 'Not set'}</span><button class="btn small" id="kEdit">${S.streamKeySet ? 'Change' : 'Add'}</button>${
        S.streamKeySet ? '<button class="btn small ghost" id="kDel">Remove</button>' : ''}`, 'Streams without sign-in, but no chat');
    }
    function bindYoutube(S) {
      on('#yOut', async () => {
        if (!await ctx.confirmBox({ title: 'Sign out of YouTube?', body: 'Chat and automatic titles stop until someone signs in again.', ok: 'Sign out', okClass: 'danger' })) return;
        await fm.invoke('yt:signOut');
        await ctx.refreshS(); render();
      });
      on('#yStart', () => { journey = S.youtube.clientIdSet ? 'code' : 'keys'; render(); if (journey === 'code') runSignIn(); });
      on('#yGuide', (e) => { e.preventDefault(); fm.invoke('open:guide'); });
      on('#yBack', () => { journey = null; render(); });
      on('#yNext', async () => {
        const patch = {};
        const cid = q('#yCid').value.trim(), sec = q('#ySec').value.trim();
        if (cid) patch.clientId = cid;
        if (sec) patch.clientSecret = sec;
        if (Object.keys(patch).length) await fm.invoke('settings:set', patch);
        const S2 = await ctx.refreshS();
        if (!S2.youtube.configured) { ctx.toast('Paste both the Client ID and the Client Secret.', 'warn'); return; }
        journey = 'code'; render(); runSignIn();
      });
      on('#yCancel', () => { fm.invoke('yt:cancelSignIn'); journey = null; ctx.onSignInView(null); render(); });
      seg('#yLat', (v) => ctx.save({ latency: v }));
      sw('#yDvr', (v) => ctx.save({ dvr: v }));
      on('#kEdit', () => { keyEditing = true; render(); const el = q('#kIn'); if (el) el.focus(); });
      on('#kCancel', () => { keyEditing = false; render(); });
      on('#kSave', async () => {
        const v = q('#kIn').value.trim();
        if (!v) { q('#kIn').focus(); return; }
        await ctx.save({ streamKey: v });
        keyEditing = false; await ctx.refreshS(); render();
        ctx.toast('Stream key saved', 'ok');
      });
      on('#kDel', async () => { await ctx.save({ streamKey: '' }); await ctx.refreshS(); render(); });
    }
    async function runSignIn() {
      const body = (html) => { const el = q('#yCodeBody'); if (el) el.innerHTML = html; };
      const btns = (html) => { const el = q('#yCodeBtns'); if (el) { el.innerHTML = html; U.fillIcons(el); } };
      ctx.onSignInView({
        code: (c) => body(`<h4>Allow it on your phone</h4><p>On a phone or any computer, open</p>
          <div class="code-box" style="font-size:26px;letter-spacing:1px;padding:10px">${esc(c.url || 'google.com/device')}</div>
          <p>and enter this code</p><div class="code-box">${esc(c.code)}</div><p>Pick the church channel, then press Allow.</p>`),
        browser: () => body('<h4>Finish in the browser</h4><p>Sign in, pick the church channel, then press Allow. Come back here after.</p>'),
      });
      const r = await fm.invoke('yt:signIn');
      ctx.onSignInView(null);
      if (journey !== 'code') return; // cancelled or closed
      if (r.ok) {
        journey = null;
        await ctx.refreshS();
        ctx.toast(`Connected to ${(r.channel && r.channel.title) || 'YouTube'} ✓`, 'ok');
        if (document.body.contains(pane)) { render(); ctx.renderAll(); }
        return;
      }
      if (/cancel/i.test(r.error || '')) { journey = null; render(); return; }
      body(`<h4>That didn't work</h4><p>${esc(r.error)}</p>`);
      btns('<button class="btn" id="yKeys">Change keys</button><button class="btn primary" id="yRetry">Try again</button>');
      on('#yKeys', () => { journey = 'keys'; render(); });
      on('#yRetry', () => { render(); runSignIn(); });
    }

    // ---------- Video ----------
    function videoHTML(S) {
      const d = ctx.state.devices || { cams: [] };
      const info = ctx.state.camInfo;
      return group([
        row('Camera', `<select id="vCam">${options(d.cams, ctx.engine.cam.deviceId, 'Camera')}</select>`),
        row('Resolution', U.segHTML('vRes', [{ v: 1080, label: '1080p' }, { v: 1440, label: '1440p' }, { v: 2160, label: '4K' }], Number(S.resolution) || 1080), 'Higher needs a faster Mac'),
        row('Frame rate', U.segHTML('vFps', [{ v: 30, label: '30' }, { v: 60, label: '60' }], Number(S.frameRate) || 30)),
        row('Camera sends', `<span class="sval">${info ? `${info.width} × ${info.height} · ${Math.round(info.fps)} fps` : '—'}</span>`),
      ]) + group([
        row('Lip sync', stepper('vSync', Number(S.syncOffsetMs) || 0, ' ms'), 'Picture earlier, if mouths lag the words'),
      ], 'Timing');
    }
    function bindVideo() {
      const applyCamera = async () => {
        if (ctx.isLive()) { ctx.toast('This takes effect the next time you go live.', 'warn'); return; }
        await ctx.startCamera(ctx.engine.cam.deviceId);
        render();
      };
      changed('#vCam', async (v) => { if (!v) return; await ctx.save({ cameraId: v, cameraLabel: '' }); await ctx.startCamera(v); render(); });
      seg('#vRes', async (v) => { await ctx.save({ resolution: Number(v) }); applyCamera(); });
      seg('#vFps', async (v) => { await ctx.save({ frameRate: Number(v) }); applyCamera(); });
      bindStepper('vSync', 0, 500, 20, ' ms', (v) => { ctx.engine.syncOffsetMs = v; ctx.save({ syncOffsetMs: v }); });
    }

    // ---------- Sound ----------
    function soundHTML(S) {
      const d = ctx.state.devices || { mics: [] };
      const mi = ctx.state.micInfo;
      return group([
        row('Input', `<select id="aMic">${options(d.mics, ctx.engine.mic.deviceId, 'Sound input')}</select>`),
        row('Channels', U.segHTML('aCh', [{ v: 'stereo', label: 'Stereo' }, { v: 'left', label: 'Left only' }, { v: 'right', label: 'Right only' }], S.channelMode || 'stereo'), 'Left or Right copies one side to both'),
        row('Listen on headphones', U.switchHTML('aListen', ctx.state.listen)),
      ]) + group([
        row('Input', `<span class="sval">${mi ? `${mi.channels >= 2 ? 'Stereo' : 'Mono'} · ${Math.round(mi.sampleRate / 100) / 10} kHz` : '—'}</span>`),
        row('Sent to YouTube', '<span class="sval">AAC 320 kbps · no filters</span>'),
      ], 'Details');
    }
    function bindSound() {
      changed('#aMic', async (v) => { if (!v) return; await ctx.startMic(v); render(); });
      seg('#aCh', (v) => { ctx.engine.setChannels(v); ctx.save({ channelMode: v }); });
      sw('#aListen', (v) => ctx.setListen(v));
    }

    // ---------- On Screen ----------
    function screenHTML(S) {
      const lt = S.lowerThirdSeconds === undefined ? 10 : Number(S.lowerThirdSeconds);
      return group([
        row('Names stay up', U.segHTML('oLt', [{ v: 6, label: '6s' }, { v: 10, label: '10s' }, { v: 15, label: '15s' }, { v: 0, label: 'Until hidden' }], lt)),
        row('Fade speed', U.segHTML('oFade', [{ v: 0.75, label: 'Quick' }, { v: 1.5, label: 'Normal' }, { v: 3, label: 'Slow' }], Number(S.fadeSeconds) || 1.5), 'Camera and sound fades'),
      ]);
    }
    function bindScreen() {
      seg('#oLt', (v) => ctx.save({ lowerThirdSeconds: Number(v) }));
      seg('#oFade', (v) => { ctx.engine.fadeSec = Number(v); ctx.save({ fadeSeconds: Number(v) }); });
    }

    // ---------- Stream Info ----------
    function infoHTML(S) {
      return group([
        row('Church name', `<input class="tf" id="iChurch" value="${esc(S.churchName)}">`),
        row('Location', `<input class="tf" id="iPlace" value="${esc(S.churchPlace)}">`),
      ]) + `<div class="group-title">Description for every stream</div><div class="group"><div class="srow block">
        <textarea class="tf" id="iDesc" rows="6">${esc(S.descriptionTemplate)}</textarea>
        <div class="slabel" style="margin-top:8px"><small>{service}, {date}, {church} and {place} fill in by themselves.</small></div></div></div>`;
    }
    function bindInfo() {
      changed('#iChurch', async (v) => { await ctx.save({ churchName: v.trim() || 'Faith Mountain Pentecostal Church' }); ctx.renderAll(); });
      changed('#iPlace', async (v) => { await ctx.save({ churchPlace: v.trim() }); ctx.renderAll(); });
      changed('#iDesc', async (v) => { await ctx.save({ descriptionTemplate: v }); ctx.renderAll(); });
    }

    // ---------- About ----------
    function aboutHTML(S) {
      return group([
        row('Version', `<span class="sval">${esc(S.version || '')}</span>`),
        row('Updates', S.updateReady
          ? `<span class="sval">${esc(S.updateReady)} ready</span><button class="btn small primary" id="abRestart">Restart now</button>`
          : '<span class="sval" id="abUpd"></span><button class="btn small" id="abCheck">Check now</button>', 'Install by themselves, never while live'),
        row('Setup guide', '<button class="btn small" id="abGuide">Open</button>'),
        row('Log files', '<button class="btn small" id="abLogs">Show</button>'),
      ]);
    }
    function bindAbout() {
      on('#abGuide', () => fm.invoke('open:guide'));
      on('#abLogs', () => fm.invoke('open:logs'));
      on('#abCheck', async () => {
        const el = q('#abUpd'); if (el) el.textContent = 'Checking…';
        const r = await fm.invoke('update:check');
        const text = { current: 'Up to date', live: 'Not while live', ready: 'Update ready', needsDownload: 'Needs a new download', busy: 'Checking…' }[r.status] || ('Could not check: ' + (r.error || ''));
        await ctx.refreshS();
        if (r.status === 'ready') render(); else if (q('#abUpd')) q('#abUpd').textContent = text;
      });
      on('#abRestart', async () => {
        const r = await fm.invoke('update:restart');
        if (!r.ok) ctx.toast(r.error, 'warn');
      });
    }

    show(cur);
  };
})();
