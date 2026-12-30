/* Faith Mountain Live — engine
 * Camera + sound capture (best quality the device offers, no audio processing),
 * the program picture (camera, full screens, names, pinned comment, fades),
 * and hardware H.264 encoding for YouTube.
 */
(function () {
  'use strict';

  const SCREEN_IMAGES = {
    starting: 'assets/starting.jpg',
    give: 'assets/give.jpg',
    logo: 'assets/logo-slate.jpg',
    ending: 'assets/ending.jpg',
  };
  const CAMERA_OFF_IMAGE = 'logo';
  const GOLD = ['#f6e7bb', '#d6b874', '#a9884b'];

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const ease = (t) => t * t * (3 - 2 * t);
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);
  const approach = (v, target, step) => (v < target ? Math.min(target, v + step) : Math.max(target, v - step));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function loadImage(src) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }

  // Timer in a worker: keeps ticking even when the window is hidden or minimized.
  function makeTicker(cb) {
    const src = 'let t=null;onmessage=function(e){clearInterval(t);if(e.data>0)t=setInterval(function(){postMessage(0)},e.data)}';
    const w = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
    w.onmessage = cb;
    return { set: (ms) => w.postMessage(ms) };
  }

  class Engine {
    constructor(canvas, hooks) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d', { alpha: false });
      this.hooks = hooks || {};
      this.images = {};
      this.out = { w: 1920, h: 1080, fps: 30 };
      this.frameMs = 1000 / 30;
      this.camHeight = 1080; // picture size asked from the camera
      this.camFps = 30;       // frame rate asked from the camera
      this.syncOffsetMs = 0;
      this.fadeSec = 1.5;     // camera and sound fades
      this.camGen = 0;
      this.cam = { stream: null, track: null, reader: null, lastFrameAt: 0, lastVfcAt: 0, openedAt: 0, frames: 0, info: null, deviceId: '' };
      // The camera plays into a tiny <video> under the preview. Drawing a playing video is the
      // fastest, smoothest path in Chromium (the GPU does the colour conversion, off the main thread).
      const v = document.createElement('video');
      v.muted = true; v.playsInline = true; v.autoplay = true;
      v.setAttribute('aria-hidden', 'true');
      v.style.cssText = 'position:absolute;left:0;top:0;width:16px;height:9px;pointer-events:none;z-index:0';
      (canvas.parentNode || document.body).insertBefore(v, canvas);
      canvas.style.position = 'relative'; canvas.style.zIndex = '1';
      this.camVideo = v;
      this.mic = { stream: null, source: null, info: null, deviceId: '' };
      this.cameraOn = true;
      this.vCamera = 1;
      this.vBlack = 0; this.blackTarget = 0; this.blackMs = 1000;
      this.screen = null;
      this.screenAlpha = {};
      this.lt = null;
      this.comment = null;
      this.nextRenderAt = 0;
      this.lastDrawAt = performance.now();
      this.enc = null;
      this.stats = { encoded: 0, dropped: 0 };
    }

    log(m) { if (this.hooks.log) this.hooks.log(m); }

    async init() {
      // Fonts for names on screen
      try {
        await Promise.all([
          document.fonts.load('600 60px Cinzel'), document.fonts.load('700 60px Cinzel'),
          document.fonts.load('600 24px "Josefin Sans"'), document.fonts.load('700 24px "Josefin Sans"'),
        ]);
      } catch (_) { /* system fonts will be used */ }
      for (const [id, src] of Object.entries(SCREEN_IMAGES)) this.images[id] = await loadImage(src);

      // Sound: 48 kHz, nothing added or removed. A muted volume fade and a master fade only.
      this.ac = new AudioContext({ sampleRate: 48000, latencyHint: 'playback' });
      this.upmix = new GainNode(this.ac, { channelCount: 2, channelCountMode: 'explicit', channelInterpretation: 'speakers' });
      this.muteGain = new GainNode(this.ac, { gain: 1, channelCount: 2, channelCountMode: 'explicit' });
      this.masterGain = new GainNode(this.ac, { gain: 1, channelCount: 2, channelCountMode: 'explicit' });
      this.upmix.connect(this.muteGain).connect(this.masterGain);
      const split = this.ac.createChannelSplitter(2);
      this.masterGain.connect(split);
      this.anL = new AnalyserNode(this.ac, { fftSize: 2048 });
      this.anR = new AnalyserNode(this.ac, { fftSize: 2048 });
      split.connect(this.anL, 0); split.connect(this.anR, 1);
      this.meterBuf = new Float32Array(2048);
      await this.ac.audioWorklet.addModule('recorder-worklet.js');
      this.recorder = new AudioWorkletNode(this.ac, 'fm-recorder', {
        numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1],
        channelCount: 2, channelCountMode: 'explicit', channelInterpretation: 'speakers',
      });
      this.masterGain.connect(this.recorder);
      const silent = new GainNode(this.ac, { gain: 0 });
      this.recorder.connect(silent).connect(this.ac.destination); // keeps the recorder running, makes no sound
      this.monitorGain = new GainNode(this.ac, { gain: 0 });
      this.masterGain.connect(this.monitorGain).connect(this.ac.destination);
      this.recorder.port.onmessage = (e) => this._onRecorder(e.data);
      // Channel routing (Stereo / Left only / Right only) between the input and the mute fade.
      this.route = { split: this.ac.createChannelSplitter(2), merge: this.ac.createChannelMerger(2), g: {} };
      this.upmix.disconnect();
      this.upmix.connect(this.route.split);
      for (const [k, from, to] of [['LL', 0, 0], ['LR', 0, 1], ['RL', 1, 0], ['RR', 1, 1]]) {
        const g = new GainNode(this.ac, { gain: k === 'LL' || k === 'RR' ? 1 : 0 });
        this.route.split.connect(g, from); g.connect(this.route.merge, 0, to);
        this.route.g[k] = g;
      }
      this.route.merge.connect(this.muteGain);
      if (this.ac.state !== 'running') this.ac.resume().catch(() => {});

      this.ticker = makeTicker(() => this._onTick());
      this.setOutput(1920, 1080, 30);
    }

    resumeAudio() { if (this.ac && this.ac.state !== 'running') this.ac.resume().catch(() => {}); }

    setOutput(w, h, fps) {
      if (this.enc) return; // never change size while live
      this.out = { w, h, fps };
      this.frameMs = 1000 / fps;
      this.canvas.width = w;
      this.canvas.height = h;
      this.ticker.set(Math.max(8, Math.floor(this.frameMs / 2)));
      this._render(true);
    }

    // ---------------- camera ----------------

    async openCamera(deviceId) {
      this.closeCamera();
      const gen = this.camGen;
      const H = this.camHeight || 1080;
      const W = Math.round(H * 16 / 9);
      const want = deviceId ? { deviceId: { exact: deviceId } } : {};
      const video = Object.assign({ width: { ideal: W }, height: { ideal: H }, frameRate: { ideal: this.camFps || 30 } }, want);
      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video });
      } catch (e) {
        if (e.name === 'NotAllowedError' || e.name === 'NotReadableError' || e.name === 'NotFoundError') throw e;
        this.log('camera retry without size: ' + e.name + ' ' + e.message);
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: Object.assign({}, want) });
      }
      if (gen !== this.camGen) { stream.getTracks().forEach((t) => t.stop()); throw new Error('cancelled'); }
      const track = stream.getVideoTracks()[0];
      const v = this.camVideo;
      v.srcObject = stream;
      try { await v.play(); } catch (e) { this.log('camera play: ' + e.message); }
      await new Promise((res) => {
        if (v.readyState >= 2) return res();
        const t = setTimeout(res, 5000);
        v.addEventListener('loadeddata', () => { clearTimeout(t); res(); }, { once: true });
      });
      const s = track.getSettings();
      const c = this.cam;
      c.stream = stream; c.track = track;
      c.deviceId = s.deviceId || deviceId || '';
      c.openedAt = performance.now(); c.lastFrameAt = performance.now(); c.frames = 0;
      c.info = { label: track.label, width: s.width || v.videoWidth, height: s.height || v.videoHeight, fps: s.frameRate || 30, deviceId: c.deviceId };
      this.log(`camera ${track.label} ${c.info.width}x${c.info.height}@${c.info.fps}`);
      track.onended = () => { if (gen === this.camGen) { this.log('camera ended'); if (this.hooks.onDeviceLost) this.hooks.onDeviceLost('camera'); } };

      // Draw each new camera picture the moment it is ready (while the window is on screen).
      if (v.requestVideoFrameCallback) {
        const onFrame = () => {
          if (gen !== this.camGen) return;
          c.lastVfcAt = performance.now();
          c.lastFrameAt = c.lastVfcAt;
          this._render(false);
          v.requestVideoFrameCallback(onFrame);
        };
        v.requestVideoFrameCallback(onFrame);
      }
      // Notice pictures arriving even when the window is covered (the frames are not touched).
      if (window.MediaStreamTrackProcessor) {
        try {
          const reader = new MediaStreamTrackProcessor({ track }).readable.getReader();
          c.reader = reader;
          (async () => {
            try {
              for (;;) {
                const { value, done } = await reader.read();
                if (done) break;
                value.close();
                if (gen !== this.camGen) break;
                c.lastFrameAt = performance.now(); c.frames++;
              }
            } catch (_) {}
          })();
        } catch (e) { this.log('frame watch unavailable: ' + e.message); }
      }
      return c.info;
    }

    closeCamera() {
      this.camGen++;
      const c = this.cam;
      if (c.reader) { try { c.reader.cancel(); } catch (_) {} c.reader = null; }
      if (c.stream) c.stream.getTracks().forEach((t) => { t.onended = null; t.stop(); });
      c.stream = null; c.track = null; c.lastVfcAt = 0;
      try { this.camVideo.srcObject = null; } catch (_) {}
    }

    cameraAlive() {
      const c = this.cam;
      if (!c.track || c.track.readyState !== 'live') return false;
      const v = this.camVideo;
      return v.readyState >= 2 && v.videoWidth > 0 && performance.now() - c.lastFrameAt < 3000;
    }

    // How long the camera has been open without sending a picture (0 when fine).
    cameraStalledMs() {
      const c = this.cam;
      if (!c.track || c.track.readyState !== 'live') return 0;
      return Math.max(0, performance.now() - c.lastFrameAt);
    }

    setCameraOn(on) { this.cameraOn = !!on; }

    // ---------------- sound ----------------

    async openMic(deviceId) {
      this.closeMic();
      const audio = {
        echoCancellation: false, noiseSuppression: false, autoGainControl: false,
        channelCount: { ideal: 2 }, sampleRate: { ideal: 48000 }, sampleSize: { ideal: 24 }, latency: { ideal: 0.01 },
      };
      if (deviceId) audio.deviceId = { exact: deviceId };
      const stream = await navigator.mediaDevices.getUserMedia({ audio, video: false });
      const track = stream.getAudioTracks()[0];
      const s = track.getSettings();
      this.mic.stream = stream;
      this.mic.deviceId = s.deviceId || deviceId || '';
      this.mic.source = this.ac.createMediaStreamSource(stream);
      this.mic.source.connect(this.upmix);
      this.mic.info = { label: track.label, channels: s.channelCount || 2, sampleRate: s.sampleRate || 48000, deviceId: this.mic.deviceId };
      this.log(`sound ${track.label} ch=${s.channelCount} ${s.sampleRate}Hz ec=${s.echoCancellation} ns=${s.noiseSuppression} agc=${s.autoGainControl}`);
      track.onended = () => { this.log('sound ended'); if (this.hooks.onDeviceLost) this.hooks.onDeviceLost('mic'); };
      this.resumeAudio();
      return this.mic.info;
    }

    closeMic() {
      const m = this.mic;
      if (m.source) { try { m.source.disconnect(); } catch (_) {} m.source = null; }
      if (m.stream) m.stream.getTracks().forEach((t) => { t.onended = null; t.stop(); });
      m.stream = null;
    }

    _fadeGain(param, target, seconds, fromValue) {
      const t = this.ac.currentTime;
      if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(t); else { param.cancelScheduledValues(t); param.setValueAtTime(param.value, t); }
      const from = fromValue !== undefined ? fromValue : param.value;
      const n = 64;
      const curve = new Float32Array(n);
      for (let i = 0; i < n; i++) curve[i] = from + (target - from) * (1 - Math.cos(Math.PI * i / (n - 1))) / 2;
      param.setValueCurveAtTime(curve, t + 0.005, seconds);
    }

    setMuted(muted) { this._fadeGain(this.muteGain.gain, muted ? 0 : 1, this.fadeSec); }

    // 'stereo' | 'left' (left channel on both sides) | 'right'
    setChannels(mode) {
      const g = this.route.g, t = this.ac.currentTime;
      const set = (k, v) => g[k].gain.setTargetAtTime(v, t, 0.03);
      set('LL', mode === 'right' ? 0 : 1); set('RR', mode === 'left' ? 0 : 1);
      set('LR', mode === 'left' ? 1 : 0); set('RL', mode === 'right' ? 1 : 0);
    }
    setMonitor(on) { this.monitorGain.gain.setTargetAtTime(on ? 1 : 0, this.ac.currentTime, 0.05); }

    levels() {
      const peak = (an) => {
        an.getFloatTimeDomainData(this.meterBuf);
        let p = 0;
        for (let i = 0; i < this.meterBuf.length; i++) { const v = Math.abs(this.meterBuf[i]); if (v > p) p = v; }
        return p > 0 ? 20 * Math.log10(p) : -100;
      };
      return { l: peak(this.anL), r: peak(this.anR) };
    }

    // ---------------- graphics ----------------

    showScreen(id) { this.screen = id || null; }

    showLowerThird(person, seconds) {
      this.lt = { name: person.name, title: person.title || '', p: this.lt ? Math.min(this.lt.p, 0.4) : 0, hiding: false,
        until: seconds > 0 ? performance.now() + seconds * 1000 : 0 };
    }
    hideLowerThird() { if (this.lt) this.lt.hiding = true; }
    lowerThirdState() {
      if (!this.lt || this.lt.hiding) return null;
      return { name: this.lt.name, remaining: this.lt.until ? Math.max(0, this.lt.until - performance.now()) : 0 };
    }

    async showComment(c) {
      if (!c) { if (this.comment) this.comment.hiding = true; return; }
      let avatar = null;
      if (c.avatarDataUrl) avatar = await loadImage(c.avatarDataUrl);
      this.comment = { author: c.author, text: c.text, avatar, p: 0, hiding: false };
    }

    fadeFromBlack(ms) { this.vBlack = 1; this.blackTarget = 0; this.blackMs = ms || 1000; }
    fadeToBlack(ms) {
      this.blackTarget = 1; this.blackMs = ms || 1500;
      this._fadeGain(this.masterGain.gain, 0, (ms || 1500) / 1000);
    }
    clearFades() {
      this.blackTarget = 0; this.blackMs = 800;
      this._fadeGain(this.masterGain.gain, 1, 0.3);
    }

    _onTick() {
      // Keeps the picture going when there is no camera, or when the window is covered
      // (then the newest camera picture is drawn on this steady clock instead).
      if (performance.now() - this.cam.lastVfcAt > this.frameMs * 2.5) this._render(true);
    }

    _render(fromTimer) {
      // A steady clock at the output frame rate: a faster camera (50/60 fps into a 30 fps
      // stream) has its extra pictures skipped evenly instead of being encoded too.
      const now = performance.now();
      if (now < this.nextRenderAt - this.frameMs * 0.35) return;
      this.nextRenderAt = Math.max(this.nextRenderAt + this.frameMs, now + this.frameMs * 0.5);
      try { this._draw(now); } catch (e) { this.log('draw error ' + e.message); }
      if (this.enc && this.enc.ready) this._encode();
    }

    _draw(now) {
      const dt = clamp(now - this.lastDrawAt, 0, 120);
      this.lastDrawAt = now;
      const c = this.ctx;
      const W = this.out.w;
      const H = this.out.h;
      const s = H / 1080;

      this.vCamera = approach(this.vCamera, this.cameraOn ? 1 : 0, dt / (this.fadeSec * 1000));
      this.vBlack = approach(this.vBlack, this.blackTarget, dt / this.blackMs);
      for (const id of Object.keys(SCREEN_IMAGES)) {
        this.screenAlpha[id] = approach(this.screenAlpha[id] || 0, this.screen === id ? 1 : 0, dt / 900);
      }

      // 1) Camera, with the church logo underneath for when it is faded out or missing.
      const frame = this.cameraAlive() ? this.camVideo : null;
      const camA = frame ? ease(this.vCamera) : 0;
      const fw = frame ? frame.videoWidth : 16;
      const fh = frame ? frame.videoHeight : 9;
      const fills = frame && Math.abs(fw / fh - W / H) < 0.01;
      if (camA < 1 || !fills) {
        const under = this.images[CAMERA_OFF_IMAGE];
        if (camA < 1 && under) c.drawImage(under, 0, 0, W, H);
        else { c.fillStyle = '#000'; c.fillRect(0, 0, W, H); }
      }
      if (frame && camA > 0) {
        let dw = W; let dh = W * fh / fw;
        if (dh > H) { dh = H; dw = H * fw / fh; }
        if (!fills && camA < 1) { c.globalAlpha = camA; c.fillStyle = '#000'; c.fillRect(0, 0, W, H); }
        c.globalAlpha = camA;
        c.drawImage(frame, (W - dw) / 2, (H - dh) / 2, dw, dh);
        c.globalAlpha = 1;
      }

      // 2) Full-screen pictures (Starting Soon, Give, Logo, Ending Soon) cross-fade over the camera.
      for (const id of Object.keys(SCREEN_IMAGES)) {
        const a = this.screenAlpha[id];
        if (a > 0 && this.images[id]) { c.globalAlpha = ease(a); c.drawImage(this.images[id], 0, 0, W, H); c.globalAlpha = 1; }
      }

      // 3) Name on screen and pinned comment.
      this._drawLowerThird(c, dt, now, W, H, s);
      this._drawComment(c, dt, W, H, s);

      // 4) Fade to / from black at the start and end of the stream.
      if (this.vBlack > 0) { c.globalAlpha = ease(this.vBlack); c.fillStyle = '#000'; c.fillRect(0, 0, W, H); c.globalAlpha = 1; }
    }

    _goldFill(c, y0, y1) {
      const g = c.createLinearGradient(0, y0, 0, y1);
      g.addColorStop(0, GOLD[0]); g.addColorStop(0.55, GOLD[1]); g.addColorStop(1, GOLD[2]);
      return g;
    }

    _drawLowerThird(c, dt, now, W, H, s) {
      const lt = this.lt;
      if (!lt) return;
      if (lt.until && now > lt.until) lt.hiding = true;
      lt.p = approach(lt.p, lt.hiding ? 0 : 1, dt / 650);
      if (lt.hiding && lt.p <= 0) { this.lt = null; return; }
      const e = easeOut(lt.p);
      const x = 110 * s;
      const bottom = H - 105 * s;
      const hasTitle = !!lt.title;
      let nameSize = 60 * s;
      c.font = `600 ${nameSize}px Cinzel, "Trajan Pro", Georgia, serif`;
      let nameW = c.measureText(lt.name).width;
      if (nameW > 1150 * s) { nameSize *= (1150 * s) / nameW; c.font = `600 ${nameSize}px Cinzel, Georgia, serif`; nameW = c.measureText(lt.name).width; }
      const titleText = lt.title.toUpperCase();
      c.font = `600 ${23 * s}px "Josefin Sans", "Helvetica Neue", Arial, sans-serif`;
      if ('letterSpacing' in c) c.letterSpacing = `${7 * s}px`;
      const titleW = hasTitle ? c.measureText(titleText).width : 0;
      if ('letterSpacing' in c) c.letterSpacing = '0px';
      const padX = 44 * s;
      const panelH = (hasTitle ? 148 : 112) * s;
      const panelW = Math.max(nameW, titleW) + padX * 2 + 10 * s;
      const top = bottom - panelH;

      c.save();
      c.beginPath();
      c.rect(x, top - 10 * s, (panelW + 200 * s) * e, panelH + 20 * s);
      c.clip();
      const bg = c.createLinearGradient(x, 0, x + panelW + 200 * s, 0);
      bg.addColorStop(0, 'rgba(8,8,8,0.92)');
      bg.addColorStop(panelW / (panelW + 200 * s), 'rgba(8,8,8,0.82)');
      bg.addColorStop(1, 'rgba(8,8,8,0)');
      c.fillStyle = bg;
      c.fillRect(x, top, panelW + 200 * s, panelH);
      c.fillStyle = this._goldFill(c, top, top + panelH);
      c.fillRect(x, top, 7 * s, panelH);
      const line = c.createLinearGradient(x, 0, x + panelW + 120 * s, 0);
      line.addColorStop(0, 'rgba(214,184,116,0.95)'); line.addColorStop(1, 'rgba(214,184,116,0)');
      c.fillStyle = line;
      c.fillRect(x, bottom - 3 * s, panelW + 120 * s, 3 * s);

      const ta = clamp((lt.p - 0.3) / 0.7, 0, 1);
      c.globalAlpha = ease(ta);
      const lift = (1 - ease(ta)) * 12 * s;
      c.textBaseline = 'alphabetic';
      c.shadowColor = 'rgba(0,0,0,0.65)'; c.shadowBlur = 8 * s; c.shadowOffsetY = 2 * s;
      const nameY = top + (hasTitle ? 74 : 76) * s + lift;
      c.font = `600 ${nameSize}px Cinzel, "Trajan Pro", Georgia, serif`;
      c.fillStyle = this._goldFill(c, nameY - nameSize * 0.8, nameY + 4 * s);
      c.fillText(lt.name, x + padX, nameY);
      if (hasTitle) {
        c.font = `600 ${23 * s}px "Josefin Sans", "Helvetica Neue", Arial, sans-serif`;
        if ('letterSpacing' in c) c.letterSpacing = `${7 * s}px`;
        c.fillStyle = 'rgba(255,255,255,0.94)';
        c.fillText(titleText, x + padX + 2 * s, top + 120 * s + lift);
        if ('letterSpacing' in c) c.letterSpacing = '0px';
      }
      c.restore();
    }

    _wrap(c, text, maxW, maxLines) {
      const words = String(text).split(/\s+/).filter(Boolean);
      const lines = [];
      let cur = '';
      for (const w of words) {
        const t = cur ? cur + ' ' + w : w;
        if (c.measureText(t).width <= maxW || !cur) cur = t;
        else { lines.push(cur); cur = w; }
      }
      if (cur) lines.push(cur);
      if (lines.length > maxLines) {
        const keep = lines.slice(0, maxLines);
        let last = keep[maxLines - 1];
        while (last.length && c.measureText(last + '…').width > maxW) last = last.slice(0, -1);
        keep[maxLines - 1] = last + '…';
        return keep;
      }
      return lines.map((l) => {
        while (c.measureText(l).width > maxW && l.length > 1) l = l.slice(0, -2) + '…';
        return l;
      });
    }

    _drawComment(c, dt, W, H, s) {
      const cm = this.comment;
      if (!cm) return;
      cm.p = approach(cm.p, cm.hiding ? 0 : 1, dt / 600);
      if (cm.hiding && cm.p <= 0) { this.comment = null; return; }
      const e = easeOut(cm.p);
      const textFont = `500 ${30 * s}px -apple-system, "Helvetica Neue", Helvetica, Arial, sans-serif`;
      c.font = textFont;
      const maxTextW = 600 * s;
      const lines = this._wrap(c, cm.text, maxTextW, 3);
      let textW = 0;
      for (const l of lines) textW = Math.max(textW, c.measureText(l).width);
      c.font = `700 ${24 * s}px -apple-system, "Helvetica Neue", Helvetica, Arial, sans-serif`;
      textW = Math.max(textW, c.measureText(cm.author).width);
      const av = 64 * s;
      const pad = 26 * s;
      const cardW = pad + av + 22 * s + textW + pad;
      const cardH = Math.max(av + pad * 2, pad + 34 * s + lines.length * 40 * s + pad - 6 * s);
      const x = W - 110 * s - cardW;
      const y = H - 105 * s - cardH + (1 - e) * 40 * s;
      c.save();
      c.globalAlpha = e;
      c.shadowColor = 'rgba(0,0,0,0.5)'; c.shadowBlur = 24 * s;
      c.fillStyle = 'rgba(12,12,12,0.92)';
      roundRect(c, x, y, cardW, cardH, 16 * s); c.fill();
      c.shadowBlur = 0;
      c.fillStyle = this._goldFill(c, y, y + 5 * s);
      roundRect(c, x, y, cardW, 5 * s, 3 * s); c.fill();
      // avatar
      const ax = x + pad; const ay = y + pad;
      c.save();
      c.beginPath(); c.arc(ax + av / 2, ay + av / 2, av / 2, 0, Math.PI * 2); c.clip();
      if (cm.avatar) c.drawImage(cm.avatar, ax, ay, av, av);
      else {
        c.fillStyle = '#c9a961'; c.fillRect(ax, ay, av, av);
        c.fillStyle = '#111'; c.font = `700 ${32 * s}px -apple-system, Helvetica, Arial, sans-serif`;
        c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText((cm.author || '?').trim().charAt(0).toUpperCase(), ax + av / 2, ay + av / 2 + 1 * s);
        c.textAlign = 'left'; c.textBaseline = 'alphabetic';
      }
      c.restore();
      const tx = ax + av + 22 * s;
      c.font = `700 ${24 * s}px -apple-system, "Helvetica Neue", Helvetica, Arial, sans-serif`;
      c.fillStyle = GOLD[1];
      c.fillText(cm.author, tx, y + pad + 24 * s);
      c.font = textFont;
      c.fillStyle = '#ffffff';
      lines.forEach((l, i) => c.fillText(l, tx, y + pad + 24 * s + 42 * s + i * 40 * s));
      c.restore();
    }

    // ---------------- encoding ----------------

    static levelFor(h, fps) {
      if (h <= 1080) return fps > 30 ? '2A' : '28';
      if (h <= 1440) return fps > 30 ? '33' : '32';
      return fps > 30 ? '34' : '33';
    }

    // Picks the best encoder this Mac offers: hardware H.264 first.
    async pickEncoder(bitrate) {
      const { w, h, fps } = this.out;
      const level = Engine.levelFor(h, fps);
      const base = { width: w, height: h, framerate: fps, bitrate, latencyMode: 'realtime', avc: { format: 'avc' } };
      const tries = [];
      for (const hw of ['prefer-hardware', 'no-preference']) {
        for (const prof of ['6400', '4D40', '42E0']) {
          for (const mode of ['constant', 'variable']) {
            tries.push(Object.assign({}, base, { codec: `avc1.${prof}${level}`, hardwareAcceleration: hw, bitrateMode: mode }));
          }
        }
      }
      for (const cfg of tries) {
        try {
          const r = await VideoEncoder.isConfigSupported(cfg);
          if (r.supported) { this.log('encoder ' + JSON.stringify(cfg)); return { codec: 'avc', config: cfg, hardware: cfg.hardwareAcceleration === 'prefer-hardware' }; }
        } catch (_) {}
      }
      const vp8 = { codec: 'vp8', width: w, height: h, framerate: fps, bitrate: Math.max(bitrate * 1.6, 12e6), latencyMode: 'realtime' };
      try {
        const r = await VideoEncoder.isConfigSupported(vp8);
        if (r.supported) { this.log('encoder fallback vp8'); return { codec: 'vp8', config: vp8, hardware: false }; }
      } catch (_) {}
      throw new Error('This computer could not start a video encoder.');
    }

    // Starts sending the program out. Resolves once sound and picture are flowing.
    async startEncoding(choice, { fade = true } = {}) {
      this.stopEncoding();
      const enc = { choice, config: Object.assign({}, choice.config), ready: false, lastKeyUs: -1e12, forceKey: true, lastTsUs: -1, t0: null, errors: 0 };
      this.enc = enc;
      this.stats = { encoded: 0, dropped: 0, since: performance.now() };
      this._makeEncoder(enc);
      this.resumeAudio();
      const started = new Promise((resolve) => { this._onStarted = resolve; });
      this.recorder.port.postMessage('start');
      const t0 = await Promise.race([started, sleep(3000).then(() => null)]);
      if (this.enc !== enc) return;
      enc.t0 = t0 !== null ? t0 : this.ac.currentTime;
      enc.ready = true;
      if (fade) { this.fadeFromBlack(1200); this._fadeGain(this.masterGain.gain, 1, 1.2, 0); }
    }

    _makeEncoder(enc) {
      enc.encoder = new VideoEncoder({
        output: (chunk, meta) => this._onChunk(enc, chunk, meta),
        error: (e) => this._onEncoderError(enc, e),
      });
      enc.encoder.configure(enc.config);
      enc.forceKey = true;
    }

    _onEncoderError(enc, e) {
      this.log('encoder error: ' + (e && e.message));
      if (this.enc !== enc) return;
      enc.errors++;
      // The hardware encoder said yes but would not start: carry on with the software one.
      if (enc.config.hardwareAcceleration === 'prefer-hardware' && enc.errors >= 2) {
        enc.config.hardwareAcceleration = 'no-preference';
        this.log('hardware encoder failed, switching to software');
      }
      if (enc.errors > 5) { if (this.hooks.onEncoderFailed) this.hooks.onEncoderFailed(e); return; }
      setTimeout(() => { if (this.enc === enc) { try { this._makeEncoder(enc); } catch (err) { this.log('encoder restart failed ' + err.message); } } }, 500);
    }

    _onRecorder(d) {
      if (d.type === 'started') { if (this._onStarted) this._onStarted(d.t0); this._onStarted = null; return; }
      if (d.type === 'pcm' && this.enc && this.hooks.onAudio) this.hooks.onAudio({ idx: d.idx, data: d.data });
    }

    _clockUs(enc) {
      const ac = this.ac;
      let t = ac.currentTime;
      const ots = ac.getOutputTimestamp ? ac.getOutputTimestamp() : null;
      if (ots && ots.performanceTime > 0 && ots.contextTime > 0) {
        t = ots.contextTime + (performance.now() - ots.performanceTime) / 1000 + (ac.baseLatency || 0) + (ac.outputLatency || 0);
      }
      return Math.round(((t - enc.t0) * 1000 - this.syncOffsetMs) * 1000);
    }

    _encode() {
      const enc = this.enc;
      const e = enc.encoder;
      if (!e || e.state !== 'configured') return;
      if (e.encodeQueueSize > 2) { this.stats.dropped++; return; }
      let ts = this._clockUs(enc);
      if (ts <= enc.lastTsUs + 1000) ts = enc.lastTsUs + 1000;
      if (ts < 0) return;
      enc.lastTsUs = ts;
      const key = enc.forceKey || ts - enc.lastKeyUs >= 2000000;
      let frame;
      try { frame = new VideoFrame(this.canvas, { timestamp: ts }); }
      catch (err) { this.log('frame error ' + err.message); return; }
      try {
        e.encode(frame, { keyFrame: key });
        if (key) { enc.forceKey = false; enc.lastKeyUs = ts; }
        this.stats.encoded++;
      } catch (err) { this.log('encode error ' + err.message); }
      frame.close();
    }

    _onChunk(enc, chunk, meta) {
      if (this.enc !== enc) return;
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      const msg = { data, ts: Math.round(chunk.timestamp / 1000), key: chunk.type === 'key' };
      const d = meta && meta.decoderConfig && meta.decoderConfig.description;
      if (d) msg.desc = d instanceof ArrayBuffer ? new Uint8Array(d.slice(0)) : new Uint8Array(d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength));
      if (this.hooks.onVideo) this.hooks.onVideo(msg);
    }

    requestKeyframe() { if (this.enc) this.enc.forceKey = true; }

    setBitrate(bps) {
      const enc = this.enc;
      if (!enc || !enc.encoder || enc.encoder.state !== 'configured') return;
      enc.config = Object.assign({}, enc.config, { bitrate: Math.round(bps) });
      try { enc.encoder.configure(enc.config); enc.forceKey = true; this.log('bitrate -> ' + Math.round(bps / 1000) + ' kbps'); }
      catch (e) { this.log('bitrate change failed ' + e.message); }
    }

    async flushEncoding() {
      const enc = this.enc;
      if (enc && enc.encoder && enc.encoder.state === 'configured') { try { await enc.encoder.flush(); } catch (_) {} }
    }

    stopEncoding() {
      const enc = this.enc;
      this.enc = null;
      if (this.recorder) this.recorder.port.postMessage('stop');
      if (enc && enc.encoder && enc.encoder.state !== 'closed') { try { enc.encoder.close(); } catch (_) {} }
    }

    encoderStats() {
      const st = this.stats;
      return { encoded: st.encoded, dropped: st.dropped };
    }
  }

  function roundRect(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  window.Engine = Engine;
  window.SCREEN_IMAGES = SCREEN_IMAGES;
})();
