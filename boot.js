'use strict';
// Starts Faith Mountain Live. Uses the newest downloaded update of the app's own code when
// there is one, otherwise the code that came inside the app. An update that fails to start
// twice in a row is set aside and the app goes back to the built-in code.
// Keep this file small and unchanged: it is the one part updates never replace.
const { app } = require('electron');
const fs = require('fs');
const path = require('path');

if (process.env.FM_USER_DATA) app.setPath('userData', process.env.FM_USER_DATA);
app.setName('Faith Mountain Live');

const builtIn = __dirname;
const builtInVersion = require('./package.json').version;
const newer = (a, b) => {
  const x = String(a).split('.').map(Number); const y = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
};

let dir = builtIn;
let note = '';
try {
  const root = path.join(app.getPath('userData'), 'updates');
  const stateFile = path.join(root, 'state.json');
  const st = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  const v = st.current;
  const d = v && path.join(root, v);
  if (v && newer(v, builtInVersion) && (st.bad || []).indexOf(v) < 0 && fs.existsSync(path.join(d, 'main.js'))) {
    if (st.healthy !== v) {
      st.tries = (st.tries || 0) + 1;
      if (st.tries > 2) {
        st.bad = (st.bad || []).concat(v);
        st.current = st.previous && st.bad.indexOf(st.previous) < 0 && fs.existsSync(path.join(root, st.previous, 'main.js')) ? st.previous : null;
        st.tries = 0;
        note = `update ${v} did not start; using the built-in version`;
      } else dir = d;
      fs.writeFileSync(stateFile, JSON.stringify(st, null, 1));
    } else dir = d;
  }
} catch (_) { /* no updates yet */ }

global.FM_BOOT = { dir, builtIn, builtInVersion, note };
try {
  require(path.join(dir, 'main.js'));
} catch (e) {
  if (dir === builtIn) throw e;
  // The update crashed while starting: set it aside and start again on the built-in code.
  try {
    const stateFile = path.join(app.getPath('userData'), 'updates', 'state.json');
    const st = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    st.bad = (st.bad || []).concat(st.current);
    // Go back to the last update that worked, if it is still there; otherwise the built-in code.
    const prev = st.previous;
    st.current = prev && st.bad.indexOf(prev) < 0 && fs.existsSync(path.join(path.dirname(stateFile), prev, 'main.js')) ? prev : null;
    st.tries = 0;
    st.lastError = String(e && e.stack || e).slice(0, 2000);
    fs.writeFileSync(stateFile, JSON.stringify(st, null, 1));
  } catch (_) {}
  app.relaunch();
  app.exit(0);
}
