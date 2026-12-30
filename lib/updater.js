'use strict';
// Downloads new versions of the app's own code from the church's GitHub repository.
// The engine underneath (Electron, ffmpeg) never changes this way, so an update runs
// exactly as well on the old iMac as the version before it.
//
// updates/latest.json in the repository says which version is newest:
//   { "version": "1.2.1", "file": "app-1.2.1.json.gz", "sha256": "…", "electron": "26", "notes": "…" }
// The package is gzip'd JSON: { "version": "1.2.1", "files": { "main.js": "<base64>", … } }.
// It is unpacked into <userData>/updates/<version>/ and used from the next start (see boot.js).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');
const { EventEmitter } = require('events');

const BASE = process.env.FM_UPDATE_BASE || 'https://raw.githubusercontent.com/elijahgerak/faith-mountain-live/main/updates';

function newer(a, b) {
  const x = String(a).split('.').map(Number); const y = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}

class Updater extends EventEmitter {
  constructor({ userData, version, log, isBusy }) {
    super();
    this.root = path.join(userData, 'updates');
    this.stateFile = path.join(this.root, 'state.json');
    this.version = version;   // the version running now
    this.log = log;
    this.isBusy = isBusy;     // true while live: never download or install then
    this.ready = null;        // version waiting for the next start
    this.checking = false;
  }

  state() { try { return JSON.parse(fs.readFileSync(this.stateFile, 'utf8')); } catch (_) { return {}; } }
  saveState(st) { fs.mkdirSync(this.root, { recursive: true }); fs.writeFileSync(this.stateFile, JSON.stringify(st, null, 1)); }

  // The running version started fine: keep it.
  markHealthy() {
    const st = this.state();
    if (st.current === this.version && st.healthy !== this.version) { st.healthy = this.version; st.tries = 0; this.saveState(st); }
  }

  start() {
    setTimeout(() => this.check().catch(() => {}), 20000);
    setInterval(() => this.check().catch(() => {}), 6 * 3600 * 1000);
  }

  async check(manual) {
    if (this.checking) return { status: 'busy' };
    if (this.isBusy()) return { status: 'live' };
    this.checking = true;
    try {
      const res = await fetch(`${BASE}/latest.json?t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const m = await res.json();
      const have = this.ready || this.version;
      if (!m.version || !newer(m.version, have)) return { status: 'current', version: have };
      if ((this.state().bad || []).indexOf(m.version) >= 0) return { status: 'current', version: have };
      if (m.electron && String(m.electron) !== process.versions.electron.split('.')[0]) {
        this.log(`update ${m.version} needs a new full download (engine ${m.electron})`);
        return { status: 'needsDownload', version: m.version };
      }
      if (this.isBusy()) return { status: 'live' };
      const pkg = await fetch(`${BASE}/${encodeURIComponent(m.file)}?t=${Date.now()}`, { cache: 'no-store' });
      if (!pkg.ok) throw new Error(`HTTP ${pkg.status}`);
      const buf = Buffer.from(await pkg.arrayBuffer());
      const sum = crypto.createHash('sha256').update(buf).digest('hex');
      if (sum !== m.sha256) throw new Error('download damaged (checksum mismatch)');
      const data = JSON.parse(zlib.gunzipSync(buf).toString('utf8'));
      if (data.version !== m.version || !data.files || !data.files['main.js'] || !data.files['package.json']) throw new Error('package incomplete');
      if (this.isBusy()) return { status: 'live' };
      this.install(m.version, data.files);
      this.ready = m.version;
      this.log(`update ${m.version} downloaded; it starts next time the app opens`);
      this.emit('ready', { version: m.version, notes: m.notes || '' });
      return { status: 'ready', version: m.version };
    } catch (e) {
      this.log('update check: ' + e.message);
      return { status: 'error', error: e.message };
    } finally { this.checking = false; }
  }

  install(version, files) {
    fs.mkdirSync(this.root, { recursive: true });
    const tmp = path.join(this.root, version + '.part');
    const dest = path.join(this.root, version);
    fs.rmSync(tmp, { recursive: true, force: true });
    for (const [rel, b64] of Object.entries(files)) {
      const target = path.normalize(path.join(tmp, rel));
      if (!target.startsWith(tmp + path.sep) || path.isAbsolute(rel)) throw new Error('bad path in package: ' + rel);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, Buffer.from(b64, 'base64'));
    }
    fs.rmSync(dest, { recursive: true, force: true });
    fs.renameSync(tmp, dest);
    const st = this.state();
    st.previous = st.healthy && st.healthy === this.version ? this.version : (st.current || null);
    st.current = version; st.tries = 0;
    this.saveState(st);
    // Keep only the running version and the new one.
    for (const name of fs.readdirSync(this.root)) {
      if (name === 'state.json' || name === version || name === this.version) continue;
      fs.rmSync(path.join(this.root, name), { recursive: true, force: true });
    }
  }
}

module.exports = { Updater, newer };
