'use strict';
// Sends the finished program (H.264 video + stereo PCM sound) to YouTube through ffmpeg.
// The picture is already compressed by the computer's video hardware, so ffmpeg only
// copies it (very little CPU) and turns the sound into high-bitrate stereo AAC.
// If the internet drops, it reconnects on its own until the volunteer presses End.

const { spawn, execFile } = require('child_process');
const EventEmitter = require('events');
const { MkvWriter, parseAvcC, withParameterSets } = require('./mkv');

const AUDIO_BYTES_PER_SEC = 48000 * 2 * 4;

class Broadcaster extends EventEmitter {
  constructor(ffmpegPath, log) {
    super();
    this.ffmpegPath = ffmpegPath;
    this.log = log || (() => {});
    this.encoders = null;
    this.active = false;
    this.sess = null;
    this.desc = null;
    this.avcInfo = null;
  }

  probe() {
    if (this.encoders) return Promise.resolve(this.encoders);
    return new Promise((resolve) => {
      execFile(this.ffmpegPath, ['-hide_banner', '-encoders'], { timeout: 20000, maxBuffer: 4 << 20 }, (err, stdout) => {
        const s = String(stdout || '');
        this.encoders = {
          ok: !err && s.length > 0,
          aac_at: /\saac_at\s/.test(s),
          h264_videotoolbox: /\sh264_videotoolbox\s/.test(s),
          libx264: /\slibx264\s/.test(s),
        };
        if (err) this.log('ffmpeg probe failed: ' + err.message);
        resolve(this.encoders);
      });
    });
  }

  // opts: { urls: [..], width, height, fps, videoCodec: 'avc'|'vp8', videoBitrate }
  async start(opts) {
    await this.probe();
    this.opts = opts;
    this.active = true;
    this.urlIndex = 0;
    this.failures = 0;
    this.everLive = false;
    this.desc = null;
    this.avcInfo = null;
    this._spawn();
    clearInterval(this.statsTimer);
    this.statsTimer = setInterval(() => this._tick(), 1000);
  }

  _args(url) {
    const o = this.opts;
    const enc = this.encoders || {};
    const a = ['-hide_banner', '-loglevel', 'warning', '-stats', '-stats_period', '1',
      '-thread_queue_size', '4096', '-analyzeduration', '1000000', '-probesize', '4000000',
      '-f', 'matroska', '-i', 'pipe:0', '-map', '0:v:0', '-map', '0:a:0'];
    if (o.videoCodec === 'avc') {
      a.push('-c:v', 'copy');
    } else {
      const k = Math.round(o.videoBitrate / 1000);
      const rate = ['-b:v', `${k}k`, '-maxrate', `${k}k`, '-bufsize', `${k * 2}k`, '-g', String(o.fps * 2)];
      if (enc.h264_videotoolbox) a.push('-c:v', 'h264_videotoolbox', '-realtime', '1', '-profile:v', 'high', ...rate);
      else a.push('-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'zerolatency', '-pix_fmt', 'yuv420p', '-sc_threshold', '0', ...rate);
    }
    if (enc.aac_at) a.push('-c:a', 'aac_at', '-aac_at_mode', 'cbr', '-b:a', '320k');
    else a.push('-c:a', 'aac', '-b:a', '320k');
    a.push('-ar', '48000', '-ac', '2', '-max_muxing_queue_size', '4096',
      '-flvflags', 'no_duration_filesize', '-f', 'flv', url);
    return a;
  }

  _spawn() {
    if (!this.active) return;
    const url = this.opts.urls[this.urlIndex % this.opts.urls.length];
    const safeUrl = url.replace(/\/[^/]+$/, '/••••');
    this.log('Starting ffmpeg -> ' + safeUrl);
    this.emit('status', { state: this.everLive ? 'reconnecting' : 'connecting', detail: '' });
    let proc;
    try {
      proc = spawn(this.ffmpegPath, this._args(url), { stdio: ['pipe', 'ignore', 'pipe'] });
    } catch (e) {
      this.emit('status', { state: 'error', detail: 'The streaming engine (ffmpeg) could not start: ' + e.message });
      return;
    }
    const sess = { proc, writer: null, base: null, lastRel: -1, audioEnd: 0, startedAt: Date.now(), live: false, lines: [],
      lastTime: -1, lastProgressAt: Date.now(), stats: {} };
    this.sess = sess;
    proc.stdin.on('error', () => {});
    let buf = '';
    proc.stderr.on('data', (d) => {
      buf += d.toString();
      const parts = buf.split(/[\r\n]+/);
      buf = parts.pop();
      for (const line of parts) this._line(sess, line);
    });
    proc.on('error', (e) => {
      sess.lines.push(e.message);
      this.log('ffmpeg error: ' + e.message);
    });
    proc.on('exit', (code, signal) => this._exited(sess, code, signal));
    this.emit('needKeyframe');
  }

  _line(sess, line) {
    line = line.trim();
    if (!line) return;
    if (/^frame=|bitrate=.*speed=/.test(line)) {
      const m = (re) => { const r = line.match(re); return r ? r[1] : null; };
      const time = m(/time=\s*(\d+:\d+:\d+\.\d+)/);
      let t = 0;
      if (time) { const [h, mi, s] = time.split(':'); t = (+h) * 3600 + (+mi) * 60 + parseFloat(s); }
      sess.stats = { fps: parseFloat(m(/fps=\s*([\d.]+)/) || '0'), kbps: parseFloat(m(/bitrate=\s*([\d.]+)kbits/) || '0'),
        speed: parseFloat(m(/speed=\s*([\d.]+)x/) || '0'), time: t };
      if (t > sess.lastTime + 0.05) { sess.lastTime = t; sess.lastProgressAt = Date.now(); }
      if (!sess.live && t > 0.5) {
        sess.live = true;
        this.everLive = true;
        this.failures = 0;
        this.emit('status', { state: 'live', detail: '' });
      }
      return;
    }
    sess.lines.push(line);
    if (sess.lines.length > 40) sess.lines.shift();
    this.log('ffmpeg: ' + line);
  }

  _exited(sess, code, signal) {
    if (this.sess === sess) this.sess = null;
    const tail = sess.lines.slice(-6).join(' | ');
    this.log(`ffmpeg exited code=${code} signal=${signal} ${tail}`);
    if (sess.onExit) sess.onExit();
    if (!this.active) return;
    // Never made it on air with this address? Try the other one (plain RTMP) next time.
    if (!sess.live) this.urlIndex++;
    this.failures++;
    const delay = Math.min(10000, 1000 * Math.pow(2, Math.min(this.failures - 1, 4)));
    this.emit('status', { state: 'reconnecting', detail: friendlyError(tail), attempt: this.failures });
    clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => this._spawn(), delay);
  }

  _write(sess, buf) {
    if (!sess.proc.stdin.writable) return;
    sess.proc.stdin.write(buf);
  }

  pushVideo(v) {
    if (!this.active) return;
    if (v.desc && v.desc.byteLength) {
      this.desc = toBuffer(v.desc);
      if (this.opts.videoCodec === 'avc') {
        try { this.avcInfo = parseAvcC(this.desc); } catch (e) { this.log('bad avcC ' + e.message); }
      }
    }
    const sess = this.sess;
    if (!sess) return;
    if (sess.writer && this.rebasePending) {
      // The screen was reloaded mid-stream: its clock restarted, so continue the timeline from here.
      if (!v.key) return;
      sess.base = v.ts - (sess.lastRel + 33);
      sess.audioEnd = Math.max(sess.audioEnd, sess.lastRel + 33);
      this.rebasePending = false;
    }
    if (!sess.writer) {
      if (!v.key) return;
      this.rebasePending = false;
      if (this.opts.videoCodec === 'avc' && !this.desc) return;
      sess.writer = new MkvWriter({
        videoCodec: this.opts.videoCodec, width: this.opts.width, height: this.opts.height,
        codecPrivate: this.opts.videoCodec === 'avc' ? this.desc : null,
      });
      sess.base = v.ts;
      this._write(sess, sess.writer.header());
    }
    const rel = v.ts - sess.base;
    if (rel < 0 || rel <= sess.lastRel) return;
    sess.lastRel = rel;
    let data = toBuffer(v.data);
    if (v.key && this.avcInfo) data = withParameterSets(data, this.avcInfo);
    this._write(sess, sess.writer.block(1, rel, !!v.key, data));
  }

  // a: { idx: first sample number (48 kHz), data: Float32Array interleaved stereo }
  pushAudio(a) {
    const sess = this.sess;
    if (!this.active || !sess || !sess.writer || this.rebasePending) return;
    let data = toBuffer(a.data);
    const frames = data.length / 8;
    let rel = a.idx / 48 - sess.base;
    // Never overlap sound that was already sent (keeps timestamps moving forward).
    const floor = Math.max(0, sess.audioEnd);
    if (rel < floor) {
      const skip = Math.round((floor - rel) * 48);
      if (skip >= frames) return;
      data = data.subarray(skip * 8);
      rel = floor;
    }
    rel = Math.round(rel);
    sess.audioEnd = rel + (data.length / 8) / 48;
    this._write(sess, sess.writer.block(2, rel, true, data));
  }

  _tick() {
    const sess = this.sess;
    if (!this.active || !sess) return;
    const bytesPerSec = (this.opts.videoBitrate || 8e6) / 8 + AUDIO_BYTES_PER_SEC;
    const bufferedSec = sess.proc.stdin.writableLength / bytesPerSec;
    const now = Date.now();
    this.emit('stats', Object.assign({ bufferedSec, live: sess.live, uptime: (now - sess.startedAt) / 1000 }, sess.stats));
    // The internet can't keep up at all, or YouTube stopped accepting data: start a fresh connection.
    const stalled = sess.live && now - sess.lastProgressAt > 20000;
    const hopeless = sess.live && bufferedSec > 25;
    const neverConnected = !sess.live && now - sess.startedAt > 30000;
    if (stalled || hopeless || neverConnected) {
      this.log(`restarting connection stalled=${stalled} buffered=${bufferedSec.toFixed(1)} neverConnected=${neverConnected}`);
      sess.lines.push(hopeless ? 'Internet too slow' : 'No response from YouTube');
      try { sess.proc.kill('SIGKILL'); } catch (_) {}
    }
  }

  requestKeyframe() { this.emit('needKeyframe'); }

  rebase() { this.rebasePending = true; this.emit('needKeyframe'); }

  stop() {
    this.active = false;
    clearInterval(this.statsTimer);
    clearTimeout(this.retryTimer);
    const sess = this.sess;
    if (!sess) { this.emit('status', { state: 'stopped' }); return Promise.resolve(); }
    return new Promise((resolve) => {
      const done = () => { clearTimeout(killTimer); this.emit('status', { state: 'stopped' }); resolve(); };
      sess.onExit = done;
      const killTimer = setTimeout(() => { try { sess.proc.kill('SIGKILL'); } catch (_) {} }, 6000);
      try { sess.proc.stdin.end(); } catch (_) { try { sess.proc.kill('SIGKILL'); } catch (__) {} }
    });
  }
}

function toBuffer(x) {
  if (Buffer.isBuffer(x)) return x;
  if (x instanceof ArrayBuffer) return Buffer.from(x);
  return Buffer.from(x.buffer, x.byteOffset, x.byteLength);
}

function friendlyError(t) {
  if (!t) return 'Lost connection to YouTube.';
  if (/Internet too slow/.test(t)) return 'The internet is too slow right now.';
  if (/No response/.test(t)) return 'YouTube is not responding.';
  if (/Connection refused|Network is unreachable|Host is down|resolve|nodename|getaddrinfo|No route/i.test(t)) return 'No internet connection.';
  if (/Broken pipe|Connection reset|timed out|Input\/output error|End of file/i.test(t)) return 'The connection to YouTube dropped.';
  if (/Server error|NetStream\.Publish\.BadName|Authentication/i.test(t)) return 'YouTube refused the stream key.';
  return 'Lost connection to YouTube.';
}

module.exports = { Broadcaster };
