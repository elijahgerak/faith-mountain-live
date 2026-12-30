#!/usr/bin/env node
'use strict';
// Packs the app's own code into updates/app-<version>.json.gz and writes updates/latest.json.
// Run from the repository root after raising "version" in package.json:
//   node tools/make-update.js "What changed, in one line"
// Then commit and push: every installed copy picks it up within a few hours (or at its next start).
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const INCLUDE = ['main.js', 'preload.js', 'package.json', 'SETUP-GUIDE.html', 'lib', 'app'];
const ELECTRON_MAJOR = '26'; // the engine inside the installed app; a change here needs a full download

const files = {};
function add(rel) {
  const abs = path.join(ROOT, rel);
  const st = fs.statSync(abs);
  if (st.isDirectory()) { for (const n of fs.readdirSync(abs).sort()) if (!n.startsWith('.')) add(path.join(rel, n)); return; }
  files[rel.split(path.sep).join('/')] = fs.readFileSync(abs).toString('base64');
}
INCLUDE.forEach(add);

const out = path.join(ROOT, 'updates');
fs.mkdirSync(out, { recursive: true });
const name = `app-${pkg.version}.json.gz`;
const gz = zlib.gzipSync(Buffer.from(JSON.stringify({ version: pkg.version, files })), { level: 9 });
for (const old of fs.readdirSync(out)) if (/^app-.*\.json\.gz$/.test(old) && old !== name) fs.unlinkSync(path.join(out, old));
fs.writeFileSync(path.join(out, name), gz);
const latest = {
  version: pkg.version, file: name, sha256: crypto.createHash('sha256').update(gz).digest('hex'),
  size: gz.length, electron: ELECTRON_MAJOR, date: new Date().toISOString(), notes: process.argv[2] || '',
};
fs.writeFileSync(path.join(out, 'latest.json'), JSON.stringify(latest, null, 2) + '\n');
console.log(`updates/${name}: ${Object.keys(files).length} files, ${(gz.length / 1024 / 1024).toFixed(2)} MB`);
