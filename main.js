'use strict';
const { app, BrowserWindow, ipcMain, session, protocol, net, shell, dialog, powerSaveBlocker, Menu, systemPreferences } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');
const { execFile } = require('child_process');
const { Settings } = require('./lib/settings');
const { Broadcaster } = require('./lib/output');
const { YouTube } = require('./lib/youtube');
const { Updater } = require('./lib/updater');
const APP_VERSION = require('./package.json').version;

const TEST = process.env.FM_TEST === '1';
const DEV = process.env.FM_DEV === '1' || TEST;
const APP_DIR = path.join(__dirname, 'app');

if (TEST) {
  app.commandLine.appendSwitch('use-fake-device-for-media-stream');
  app.commandLine.appendSwitch('use-fake-ui-for-media-stream');
}
// Keep the stream running smoothly even if the window is hidden or the Mac is idle.
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
if (process.env.FM_USER_DATA) app.setPath('userData', process.env.FM_USER_DATA);
app.setName('Faith Mountain Live');

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
]);

if (!app.requestSingleInstanceLock()) { app.quit(); }

let win = null;
let settings, broadcaster, yt;
let live = null; // { opts, since, watchUrl }
let updater = null;
let displayBlock = null;
let logStream = null;

function log(msg) {
  const line = `[${new Date().toISOString()}] ${msg}\n`;
  if (DEV) process.stdout.write(line);
  try {
    if (!logStream) {
      const dir = path.join(app.getPath('userData'), 'logs');
      fs.mkdirSync(dir, { recursive: true });
      const f = path.join(dir, 'app.log');
      try { if (fs.statSync(f).size > 5e6) fs.renameSync(f, f + '.old'); } catch (_) {}
      logStream = fs.createWriteStream(f, { flags: 'a' });
    }
    logStream.write(line);
  } catch (_) {}
}

function ffmpegPath() {
  if (process.env.FM_FFMPEG) return process.env.FM_FFMPEG;
  const name = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
  const candidates = [
    path.join(process.resourcesPath || '', 'bin', name),
    path.join(__dirname, 'bin', `${process.platform}-${process.arch}`, name),
  ];
  return candidates.find((p) => { try { return fs.statSync(p).isFile(); } catch (_) { return false; } }) || 'ffmpeg';
}

function send(ch, data) { if (win && !win.isDestroyed()) win.webContents.send(ch, data); }

function keyUrls(key) {
  key = String(key || '').trim();
  if (/^rtmps?:\/\//.test(key)) return [key];
  if (process.env.FM_RTMP_BASE) return [`${process.env.FM_RTMP_BASE}/${key}`];
  // Plain RTMP first: on the church iMac the encrypted RTMPS connection never answers.
  return [`rtmp://a.rtmp.youtube.com/live2/${key}`, `rtmps://a.rtmps.youtube.com/live2/${key}`];
}

function publicSettings() {
  const d = settings.data;
  const out = {};
  for (const k of Object.keys(d)) if (k !== 'yt' && k !== 'streamKey') out[k] = d[k];
  out.streamKeySet = !!d.streamKey;
  out.youtube = Object.assign(yt.status(), { clientIdSet: !!d.yt.clientId });
  out.platform = process.platform;
  out.version = APP_VERSION;
  out.updateReady = updater ? updater.ready : null;
  return out;
}

function createWindow() {
  win = new BrowserWindow({
    width: 1600, height: 960, minWidth: 1180, minHeight: 720,
    backgroundColor: '#121212', title: 'Faith Mountain Live', show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: false,
      backgroundThrottling: false,
    },
  });
  win.once('ready-to-show', () => { if (!TEST) win.maximize(); win.show(); });
  win.loadURL('app://local/index.html');
  win.webContents.setWindowOpenHandler(({ url }) => { openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('app://')) { e.preventDefault(); openExternal(url); } });
  win.webContents.on('render-process-gone', (_e, details) => {
    log('renderer gone: ' + JSON.stringify(details));
    setTimeout(() => { if (win && !win.isDestroyed()) win.reload(); }, 500);
  });
  win.on('close', (e) => {
    if (!live || app.isQuittingConfirmed) return;
    e.preventDefault();
    const choice = dialog.showMessageBoxSync(win, {
      type: 'warning', buttons: ['Keep Streaming', 'End Stream and Quit'], defaultId: 0, cancelId: 0,
      message: 'You are LIVE right now.', detail: 'Quitting will end the livestream for everyone watching.',
    });
    if (choice === 1) {
      app.isQuittingConfirmed = true;
      stopLive(true).finally(() => app.quit());
    }
  });
  win.on('closed', () => { win = null; });
}

function openExternal(url) {
  if (/^https?:\/\//.test(url)) shell.openExternal(url);
}

function buildMenu() {
  const isMac = process.platform === 'darwin';
  const template = [
    ...(isMac ? [{ label: 'Faith Mountain Live', submenu: [
      { role: 'about' }, { type: 'separator' }, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' },
      { type: 'separator' }, { role: 'quit' }] }] : []),
    { label: 'Edit', submenu: [{ role: 'undo' }, { role: 'redo' }, { type: 'separator' },
      { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] },
    { label: 'View', submenu: [{ role: 'togglefullscreen' },
      ...(DEV ? [{ role: 'reload' }, { role: 'toggleDevTools' }] : [])] },
    { label: 'Window', submenu: [{ role: 'minimize' }, { role: 'zoom' }] },
    { label: 'Help', submenu: [
      { label: 'Open Setup Guide', click: () => shell.openPath(path.join(__dirname, 'SETUP-GUIDE.html')) },
      { label: 'Show Log Files', click: () => shell.openPath(path.join(app.getPath('userData'), 'logs')) },
      ...(!DEV ? [{ label: 'Developer Tools', accelerator: 'Alt+CmdOrCtrl+Shift+I', click: () => win && win.webContents.openDevTools() }] : []),
    ] },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

async function startLive(o) {
  if (live) return { ok: true, already: true, watchUrl: live.watchUrl };
  const d = settings.data;
  let urls = null;
  let watchUrl = null;
  let warning = null;
  let chat = false;
  if (yt.isSignedIn()) {
    try {
      const prep = await yt.prepareLive({
        title: o.title, description: o.description, privacy: d.privacy,
        latency: d.latency === 'ultraLow' && o.height > 1080 ? 'low' : (d.latency || 'low'), dvr: d.dvr !== false,
        thumbnailPath: path.join(APP_DIR, 'assets', 'thumbnail.jpg'),
      });
      urls = process.env.FM_RTMP_BASE ? keyUrls(prep.urls[0].split('/').pop()) : prep.urls;
      watchUrl = prep.watchUrl;
      chat = !!prep.liveChatId;
    } catch (e) {
      log('prepareLive failed: ' + e.message);
      if (d.streamKey) {
        urls = keyUrls(d.streamKey);
        warning = `YouTube said: ${e.message} Streaming with the saved stream key instead (chat is off).`;
      } else {
        return { ok: false, error: e.message };
      }
    }
  } else if (d.streamKey) {
    urls = keyUrls(d.streamKey);
  } else {
    return { ok: false, error: 'NOT_CONFIGURED' };
  }
  live = { opts: o, since: Date.now(), watchUrl };
  log(`Go live ${o.width}x${o.height}@${o.fps} ${o.videoCodec} ${Math.round(o.videoBitrate / 1000)}kbps`);
  await broadcaster.start({ urls, width: o.width, height: o.height, fps: o.fps, videoCodec: o.videoCodec, videoBitrate: o.videoBitrate });
  if (displayBlock === null) displayBlock = powerSaveBlocker.start('prevent-display-sleep');
  return { ok: true, watchUrl, chat, warning, encoders: broadcaster.encoders };
}

// quick: when quitting. Otherwise YouTube gets a few seconds to take in the last
// (black) pictures before the broadcast is closed, so viewers see the whole fade.
async function stopLive(quick) {
  if (!live) return { ok: true };
  live = null;
  await broadcaster.stop();
  if (displayBlock !== null) { powerSaveBlocker.stop(displayBlock); displayBlock = null; }
  if (yt.isSignedIn()) {
    const end = () => yt.endBroadcast().catch((e) => log('end broadcast: ' + e.message));
    if (quick) await end(); else setTimeout(end, 5000);
  }
  log('Stream ended');
  return { ok: true };
}

function setupIpc() {
  ipcMain.handle('settings:get', () => publicSettings());
  ipcMain.handle('settings:set', (_e, patch) => {
    const allowed = ['churchName', 'churchPlace', 'descriptionTemplate', 'descOverride', 'privacy', 'resolution', 'frameRate',
      'lowerThirdSeconds', 'pinSeconds', 'fadeSeconds', 'syncOffsetMs', 'channelMode', 'latency', 'dvr',
      'cameraId', 'cameraLabel', 'micId', 'micLabel', 'names', 'namesFix1', 'titleOverride'];
    const clean = {};
    for (const k of allowed) if (patch && k in patch) clean[k] = patch[k];
    if (patch && typeof patch.streamKey === 'string') clean.streamKey = patch.streamKey.trim();
    settings.set(clean);
    if (patch && (typeof patch.clientId === 'string' || typeof patch.clientSecret === 'string')) {
      const yp = {};
      if (typeof patch.clientId === 'string') yp.clientId = patch.clientId.trim();
      if (typeof patch.clientSecret === 'string') yp.clientSecret = patch.clientSecret.trim();
      settings.setYt(yp);
    }
    return publicSettings();
  });

  ipcMain.handle('yt:signIn', async () => {
    try { const channel = await yt.signIn(); return { ok: true, channel }; }
    catch (e) { log('sign in: ' + e.message); return { ok: false, error: e.message }; }
  });
  ipcMain.handle('yt:cancelSignIn', () => { yt.cancelSignIn(); return true; });
  ipcMain.handle('yt:signOut', async () => { await yt.signOut(); return publicSettings(); });

  ipcMain.handle('live:start', (_e, o) => startLive(o));
  ipcMain.handle('live:stop', () => stopLive());
  ipcMain.handle('live:state', () => (live ? { live: true, opts: live.opts, since: live.since, watchUrl: live.watchUrl } : { live: false }));
  ipcMain.handle('live:keyframe', () => { broadcaster.requestKeyframe(); return true; });
  ipcMain.handle('live:reattach', () => { broadcaster.rebase(); return true; });
  ipcMain.handle('live:updateTitle', async (_e, o) => {
    if (live) { live.opts.title = o.title; live.opts.description = o.description; }
    try { await yt.updateTitle(o); return { ok: true }; } catch (e) { return { ok: false, error: e.message }; }
  });
  ipcMain.handle('live:setPrivacy', async (_e, privacy) => {
    try { return { ok: true, updated: await yt.setPrivacy(privacy) }; } catch (e) { log('privacy: ' + e.message); return { ok: false, error: e.message }; }
  });

  ipcMain.handle('chat:send', async (_e, text) => {
    try { await yt.sendChat(text); return { ok: true }; } catch (e) { return { ok: false, error: e.message }; }
  });
  ipcMain.handle('chat:delete', async (_e, id) => {
    try { await yt.deleteChat(id); return { ok: true }; } catch (e) { return { ok: false, error: e.message }; }
  });

  // Viewer pictures for the on-screen pinned comment (loaded here so the stream picture stays "clean").
  ipcMain.handle('img:dataUrl', async (_e, url) => {
    try {
      const u = new URL(url);
      if (u.protocol !== 'https:' || !/(ggpht\.com|googleusercontent\.com|ytimg\.com)$/.test(u.hostname)) return null;
      const r = await fetch(url);
      if (!r.ok) return null;
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length > 2e6) return null;
      return `data:${r.headers.get('content-type') || 'image/jpeg'};base64,${buf.toString('base64')}`;
    } catch (_) { return null; }
  });

  ipcMain.handle('open:external', (_e, url) => { openExternal(url); return true; });
  ipcMain.handle('open:guide', () => { shell.openPath(path.join(__dirname, 'SETUP-GUIDE.html')); return true; });
  ipcMain.handle('app:healthy', () => { updater.markHealthy(); return true; });
  ipcMain.handle('update:check', () => updater.check(true));
  ipcMain.handle('update:restart', () => {
    if (live) return { ok: false, error: 'End the stream first.' };
    app.relaunch(); app.exit(0); return { ok: true };
  });
  ipcMain.handle('open:logs', () => { shell.openPath(path.join(app.getPath('userData'), 'logs')); return true; });

  ipcMain.on('v', (_e, chunk) => broadcaster.pushVideo(chunk));
  ipcMain.on('a', (_e, chunk) => broadcaster.pushAudio(chunk));
  ipcMain.on('log', (_e, msg) => log('ui: ' + String(msg).slice(0, 2000)));
}

app.whenReady().then(async () => {
  settings = new Settings(app.getPath('userData'));
  const ff = ffmpegPath();
  if (process.platform === 'darwin') {
    // Downloaded apps get a "quarantine" flag; clear it on our streaming engine so macOS lets it run.
    execFile('/usr/bin/xattr', ['-d', 'com.apple.quarantine', ff], () => {});
  }
  try { fs.chmodSync(ff, 0o755); } catch (_) {}
  broadcaster = new Broadcaster(ff, log);
  yt = new YouTube(settings, log, (u) => shell.openExternal(u));
  log(`App start v${APP_VERSION} ${process.platform} ${process.arch} electron ${process.versions.electron} ffmpeg=${ff}`);
  broadcaster.probe().then((enc) => log('ffmpeg encoders ' + JSON.stringify(enc)));
  const boot = global.FM_BOOT;
  if (boot && boot.note) log(boot.note);
  if (boot && boot.dir !== boot.builtIn) log(`running update ${APP_VERSION} (built-in ${boot.builtInVersion})`);
  updater = new Updater({ userData: app.getPath('userData'), version: APP_VERSION, log, isBusy: () => !!live });
  updater.on('ready', (u) => { send('update-ready', u); send('settings', publicSettings()); });
  if (!TEST || process.env.FM_UPDATE_BASE) updater.start();

  broadcaster.on('status', (s) => {
    log('stream status ' + JSON.stringify(s));
    send('live-status', s);
    if (s.state === 'live' && yt.isSignedIn()) yt.ensureOnAir().catch((e) => log('ensureOnAir ' + e.message));
  });
  broadcaster.on('stats', (s) => send('live-stats', s));
  broadcaster.on('needKeyframe', () => send('need-keyframe', {}));
  yt.on('chat', (c) => send('chat', c));
  yt.on('chatStatus', (c) => send('chat-status', c));
  yt.on('deviceCode', (c) => send('yt-device-code', c));
  yt.on('browserSignIn', () => send('yt-browser-signin', {}));
  yt.on('status', () => send('settings', publicSettings()));

  protocol.handle('app', (req) => {
    const u = new URL(req.url);
    let p = decodeURIComponent(u.pathname);
    if (p === '/' || !p) p = '/index.html';
    const file = path.normalize(path.join(APP_DIR, p));
    if (!file.startsWith(APP_DIR)) return new Response('not found', { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });

  session.defaultSession.setPermissionRequestHandler((_wc, permission, cb) => {
    cb(['media', 'mediaKeySystem', 'clipboard-sanitized-write', 'fullscreen'].indexOf(permission) >= 0);
  });
  session.defaultSession.setPermissionCheckHandler((_wc, permission) => ['media', 'clipboard-sanitized-write'].indexOf(permission) >= 0);

  powerSaveBlocker.start('prevent-app-suspension');
  setupIpc();
  buildMenu();
  askMacMediaAccess().then(createWindow, createWindow);
});

// macOS 10.14 and newer ask once for camera and microphone (High Sierra doesn't ask).
async function askMacMediaAccess() {
  if (process.platform !== 'darwin' || !systemPreferences.askForMediaAccess) return;
  for (const t of ['camera', 'microphone']) {
    try { if (systemPreferences.getMediaAccessStatus(t) === 'not-determined') await systemPreferences.askForMediaAccess(t); } catch (_) {}
  }
}

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => { if (settings) settings.flush(); });
