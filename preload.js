'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const INVOKE = ['settings:get', 'settings:set', 'yt:signIn', 'yt:cancelSignIn', 'yt:signOut',
  'live:start', 'live:stop', 'live:state', 'live:keyframe', 'live:reattach', 'live:updateTitle', 'live:setPrivacy',
  'chat:send', 'chat:delete', 'img:dataUrl', 'open:external', 'open:guide', 'open:logs',
  'app:healthy', 'update:check', 'update:restart'];
const EVENTS = ['live-status', 'live-stats', 'need-keyframe', 'chat', 'chat-status',
  'yt-device-code', 'yt-browser-signin', 'settings', 'update-ready'];

contextBridge.exposeInMainWorld('fm', {
  invoke: (ch, ...args) => {
    if (INVOKE.indexOf(ch) < 0) throw new Error('blocked channel ' + ch);
    return ipcRenderer.invoke(ch, ...args);
  },
  on: (ch, cb) => {
    if (EVENTS.indexOf(ch) < 0) throw new Error('blocked event ' + ch);
    ipcRenderer.on(ch, (_e, data) => cb(data));
  },
  video: (chunk) => ipcRenderer.send('v', chunk),
  audio: (chunk) => ipcRenderer.send('a', chunk),
  log: (msg) => ipcRenderer.send('log', msg),
});
