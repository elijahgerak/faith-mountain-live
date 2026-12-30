'use strict';
const fs = require('fs');
const path = require('path');

const DEFAULTS = {
  churchName: 'Faith Mountain Pentecostal Church',
  churchPlace: 'Lakeside, San Diego',
  descriptionTemplate:
    'Live from {church} in {place}.\n\n' +
    'Give online with Vanco: https://faithmtn.org\n' +
    'Website: https://faithmtn.org\n\n' +
    '{service} | {date}',
  descOverride: null,     // { day, text }: description changed for one day
  privacy: 'public',      // public | unlisted | private
  resolution: 1080,       // picture size asked from the camera: 1080, 1440 or 2160
  frameRate: 30,          // 30 or 60 (60 is too much for some capture cards on older Macs)
  lowerThirdSeconds: 10,
  pinSeconds: 0,          // 0 = until unpinned
  fadeSeconds: 1.5,
  syncOffsetMs: 0,
  channelMode: 'stereo',  // stereo | left | right
  latency: 'low',         // normal | low | ultraLow
  dvr: true,
  namesFix1: false,
  cameraId: '', cameraLabel: '',
  micId: '', micLabel: '',
  names: null,
  titleOverride: null,
  streamKey: '',
  yt: { clientId: '', clientSecret: '', tokens: null, channel: null, streamId: '', broadcast: null },
};

class Settings {
  constructor(dir) {
    this.file = path.join(dir, 'settings.json');
    this.data = JSON.parse(JSON.stringify(DEFAULTS));
    try {
      const loaded = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      Object.assign(this.data, loaded);
      this.data.yt = Object.assign({}, DEFAULTS.yt, loaded.yt || {});
    } catch (_) { /* first run */ }
    this._timer = null;
  }
  get(k) { return this.data[k]; }
  set(patch) { Object.assign(this.data, patch); this.save(); }
  setYt(patch) { this.data.yt = Object.assign({}, this.data.yt, patch); this.save(); }
  save() {
    clearTimeout(this._timer);
    this._timer = setTimeout(() => this.flush(), 200);
  }
  flush() {
    clearTimeout(this._timer);
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const tmp = this.file + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2));
      fs.renameSync(tmp, this.file);
    } catch (e) { console.error('settings save failed', e); }
  }
}

module.exports = { Settings, DEFAULTS };
