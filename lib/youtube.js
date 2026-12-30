'use strict';
// YouTube connection: sign-in (OAuth), creating the broadcast with the automatic title,
// and the live chat (read, reply, remove).

const EventEmitter = require('events');
const http = require('http');
const crypto = require('crypto');
const fs = require('fs');

const API = process.env.FM_YT_API || 'https://www.googleapis.com/youtube/v3';
const UPLOAD = process.env.FM_YT_UPLOAD || 'https://www.googleapis.com/upload/youtube/v3';
const AUTH_URL = process.env.FM_OAUTH_AUTH || 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = process.env.FM_OAUTH_TOKEN || 'https://oauth2.googleapis.com/token';
const DEVICE_URL = process.env.FM_OAUTH_DEVICE || 'https://oauth2.googleapis.com/device/code';
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
const SCOPE = 'https://www.googleapis.com/auth/youtube';

const ACTIVE_STATES = ['created', 'ready', 'testStarting', 'testing', 'liveStarting', 'live'];

function b64url(buf) { return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
function clean(s, max) { return String(s || '').replace(/[<>]/g, '').slice(0, max); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// YouTube gives each project 10,000 "units" a day (resets at midnight Pacific).
// Reading chat costs 5, other reads 1, and every write 50. We keep a running estimate
// so chat polling slows down before it could block the next service's broadcast.
const DAILY_UNITS = 10000;
function ptDay() { try { return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' }); } catch (_) { return new Date().toISOString().slice(0, 10); } }
function unitCost(method, path) {
  if (method === 'GET') return path === '/liveChat/messages' ? 5 : 1;
  return 50;
}

class YouTube extends EventEmitter {
  constructor(settings, log, openExternal) {
    super();
    this.settings = settings;
    this.log = log || (() => {});
    this.openExternal = openExternal;
    this.chatActive = false;
  }

  get cfg() { return this.settings.get('yt'); }
  isConfigured() { return !!(this.cfg.clientId && this.cfg.clientSecret); }
  // Connected only with a real channel: a sign-in that found no channel can't stream.
  isSignedIn() { return !!(this.cfg.tokens && this.cfg.tokens.refresh_token && this.cfg.channel); }
  status() {
    return { configured: this.isConfigured(), signedIn: this.isSignedIn(), channel: this.cfg.channel || null };
  }

  // ---------- sign in ----------

  async signIn() {
    if (!this.isConfigured()) throw new Error('Add the YouTube Client ID and Client Secret first.');
    this.signInCancelled = false;
    let tokens;
    const dev = await this._deviceStart().catch((e) => { this.log('device flow not available: ' + e.message); return null; });
    if (dev) tokens = await this._devicePoll(dev);
    else tokens = await this._loopbackFlow();
    this._saveTokens(tokens);
    const channel = await this.fetchChannel();
    if (!channel) {
      // Signed in to a Google account that has no YouTube channel (often the account
      // itself instead of the church's brand channel). Don't pretend it's connected.
      this.settings.setYt({ tokens: null, channel: null });
      this.emit('status', this.status());
      throw new Error('That Google account has no YouTube channel. Try again, and on Google\'s page pick the church channel, not the personal account.');
    }
    this.emit('status', this.status());
    return channel;
  }

  cancelSignIn() {
    this.signInCancelled = true;
    if (this._loopbackServer) { try { this._loopbackServer.close(); } catch (_) {} }
    if (this._loopbackReject) this._loopbackReject(new Error('cancelled'));
  }

  async _deviceStart() {
    const res = await fetch(DEVICE_URL, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: this.cfg.clientId, scope: SCOPE }),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || !j.device_code) throw new Error(j.error_description || j.error || `HTTP ${res.status}`);
    this.emit('deviceCode', { code: j.user_code, url: j.verification_url || j.verification_uri, expiresIn: j.expires_in });
    return j;
  }

  async _devicePoll(dev) {
    const until = Date.now() + (dev.expires_in || 1800) * 1000;
    let interval = (dev.interval || 5) * 1000;
    while (Date.now() < until) {
      await sleep(interval);
      if (this.signInCancelled) throw new Error('cancelled');
      const res = await fetch(TOKEN_URL, {
        method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: this.cfg.clientId, client_secret: this.cfg.clientSecret,
          device_code: dev.device_code, grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
        }),
      });
      const j = await res.json().catch(() => ({}));
      if (res.ok && j.access_token) return j;
      if (j.error === 'authorization_pending') continue;
      if (j.error === 'slow_down') { interval += 2000; continue; }
      if (j.error === 'access_denied') throw new Error('Sign-in was cancelled on the phone.');
      throw new Error(j.error_description || j.error || 'Sign-in failed.');
    }
    throw new Error('The sign-in code expired. Please try again.');
  }

  _loopbackFlow() {
    return new Promise((resolve, reject) => {
      const verifier = b64url(crypto.randomBytes(32));
      const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
      const state = b64url(crypto.randomBytes(12));
      let redirect;
      const server = http.createServer(async (req, res) => {
        const u = new URL(req.url, 'http://127.0.0.1');
        if (!u.searchParams.get('code') && !u.searchParams.get('error')) { res.writeHead(404); res.end(); return; }
        const page = (msg) => `<html><body style="font-family:-apple-system,Helvetica,Arial;background:#151515;color:#eee;text-align:center;padding:80px"><h1 style="color:#c9a961">${msg}</h1><p>You can close this window and go back to Faith Mountain Live.</p></body></html>`;
        if (u.searchParams.get('state') !== state || u.searchParams.get('error')) {
          res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(page('Sign-in was not completed'));
          server.close(); reject(new Error('Sign-in was not completed.')); return;
        }
        try {
          const r = await fetch(TOKEN_URL, {
            method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({
              code: u.searchParams.get('code'), client_id: this.cfg.clientId, client_secret: this.cfg.clientSecret,
              redirect_uri: redirect, grant_type: 'authorization_code', code_verifier: verifier,
            }),
          });
          const j = await r.json();
          if (!r.ok || !j.access_token) throw new Error(j.error_description || j.error || 'Token exchange failed');
          res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(page('Signed in to YouTube ✓'));
          server.close(); resolve(j);
        } catch (e) {
          res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(page('Sign-in failed'));
          server.close(); reject(e);
        }
      });
      this._loopbackServer = server;
      this._loopbackReject = reject;
      server.listen(0, '127.0.0.1', () => {
        redirect = `http://127.0.0.1:${server.address().port}`;
        const url = `${AUTH_URL}?` + new URLSearchParams({
          client_id: this.cfg.clientId, redirect_uri: redirect, response_type: 'code', scope: SCOPE,
          code_challenge: challenge, code_challenge_method: 'S256', access_type: 'offline', prompt: 'select_account consent', state,
        });
        this.emit('browserSignIn', {});
        this.openExternal(url);
      });
      setTimeout(() => { try { server.close(); } catch (_) {} reject(new Error('Sign-in timed out.')); }, 10 * 60 * 1000);
    });
  }

  _saveTokens(j) {
    const prev = this.cfg.tokens || {};
    this.settings.setYt({
      tokens: {
        access_token: j.access_token,
        refresh_token: j.refresh_token || prev.refresh_token,
        expires_at: Date.now() + (j.expires_in || 3600) * 1000,
      },
    });
  }

  async signOut() {
    const t = this.cfg.tokens;
    this.stopChat();
    this.settings.setYt({ tokens: null, channel: null, streamId: '', broadcast: null });
    if (t && t.refresh_token) {
      fetch(REVOKE_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ token: t.refresh_token }) }).catch(() => {});
    }
    this.emit('status', this.status());
  }

  async token() {
    const t = this.cfg.tokens;
    if (!t || !t.refresh_token) throw Object.assign(new Error('Not signed in to YouTube.'), { reason: 'signedOut' });
    if (t.access_token && t.expires_at - 60000 > Date.now()) return t.access_token;
    const res = await fetch(TOKEN_URL, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: this.cfg.clientId, client_secret: this.cfg.clientSecret,
        refresh_token: t.refresh_token, grant_type: 'refresh_token' }),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || !j.access_token) {
      if (j.error === 'invalid_grant') {
        this.settings.setYt({ tokens: null });
        this.emit('status', this.status());
        throw Object.assign(new Error('The YouTube sign-in expired. Sign in again in Settings.'), { reason: 'signedOut' });
      }
      throw new Error('Could not reach YouTube to sign in (' + (j.error || res.status) + ').');
    }
    this._saveTokens(j);
    return j.access_token;
  }

  quotaUsed() {
    const q = this.cfg.quota;
    return q && q.day === ptDay() ? q.units : 0;
  }

  _spend(units) {
    this.settings.setYt({ quota: { day: ptDay(), units: this.quotaUsed() + units } });
  }

  async api(method, path, { query, body, base, rawBody, contentType } = {}) {
    const tok = await this.token();
    this._spend(unitCost(method, path));
    const url = new URL((base || API) + path);
    for (const [k, v] of Object.entries(query || {})) if (v !== undefined && v !== null) url.searchParams.set(k, v);
    const headers = { Authorization: `Bearer ${tok}` };
    if (body) headers['Content-Type'] = 'application/json';
    if (rawBody) headers['Content-Type'] = contentType;
    const res = await fetch(url, { method, headers, body: rawBody || (body ? JSON.stringify(body) : undefined) });
    if (res.status === 204) return {};
    const text = await res.text();
    let j = {};
    try { j = text ? JSON.parse(text) : {}; } catch (_) {}
    if (!res.ok) {
      const reason = j.error && j.error.errors && j.error.errors[0] && j.error.errors[0].reason;
      const err = new Error(friendly(reason, j.error && j.error.message, res.status));
      err.reason = reason; err.status = res.status;
      throw err;
    }
    return j;
  }

  async fetchChannel() {
    const r = await this.api('GET', '/channels', { query: { part: 'snippet', mine: 'true' } });
    const c = r.items && r.items[0];
    const channel = c ? { id: c.id, title: c.snippet.title, thumb: (c.snippet.thumbnails && c.snippet.thumbnails.default && c.snippet.thumbnails.default.url) || '' } : null;
    this.settings.setYt({ channel });
    return channel;
  }

  // ---------- broadcast ----------

  async ensureStream() {
    const id = this.cfg.streamId;
    if (id) {
      const r = await this.api('GET', '/liveStreams', { query: { part: 'id,cdn,status', id } });
      if (r.items && r.items.length) return ingest(r.items[0]);
    }
    const r = await this.api('POST', '/liveStreams', {
      query: { part: 'snippet,cdn,contentDetails,status' },
      body: {
        snippet: { title: 'Faith Mountain Live (volunteer app)' },
        cdn: { frameRate: 'variable', ingestionType: 'rtmp', resolution: 'variable' },
        contentDetails: { isReusable: true },
      },
    });
    this.settings.setYt({ streamId: r.id });
    return ingest(r);
  }

  async getBroadcast(id) {
    const r = await this.api('GET', '/liveBroadcasts', { query: { part: 'id,snippet,status,contentDetails', id } });
    return r.items && r.items[0];
  }

  async createBroadcast({ title, description, privacy, latency, dvr }) {
    const base = {
      snippet: { title: clean(title, 100), description: clean(description, 4900), scheduledStartTime: new Date().toISOString() },
      status: { privacyStatus: privacy || 'public', selfDeclaredMadeForKids: false },
    };
    const full = Object.assign({}, base, { contentDetails: {
      enableAutoStart: true, enableAutoStop: false, enableDvr: dvr !== false && latency !== 'ultraLow', recordFromStart: true, enableEmbed: true,
      latencyPreference: latency || 'low', monitorStream: { enableMonitorStream: false },
    } });
    const q = { query: { part: 'snippet,status,contentDetails' } };
    try {
      return await this.api('POST', '/liveBroadcasts', Object.assign({ body: full }, q));
    } catch (e) {
      if (e.status !== 400 && e.status !== 403) throw e;
      if (e.reason === 'liveStreamingNotEnabled' || e.reason === 'insufficientPermissions') throw e;
      this.log('broadcast insert retry with basic settings: ' + e.message);
      const basic = Object.assign({}, base, { contentDetails: { enableAutoStart: true, enableAutoStop: false, monitorStream: { enableMonitorStream: false } } });
      return await this.api('POST', '/liveBroadcasts', Object.assign({ body: basic }, q));
    }
  }

  // Everything needed before the first frame goes out. Returns where to send the stream.
  async prepareLive({ title, description, privacy, latency, dvr, thumbnailPath }) {
    const stream = await this.ensureStream();
    let b = null;
    const saved = this.cfg.broadcast;
    if (saved && Date.now() - saved.createdAt < 8 * 3600 * 1000) {
      // The app was restarted mid-service: keep using the same YouTube broadcast.
      b = await this.getBroadcast(saved.id).catch(() => null);
      if (!b || ACTIVE_STATES.indexOf(b.status.lifeCycleStatus) < 0) b = null;
      else {
        this.log('reusing broadcast ' + b.id);
        if (privacy && b.status.privacyStatus !== privacy) await this._setPrivacy(b.id, privacy).catch((e) => this.log('privacy: ' + e.message));
      }
    }
    if (!b) {
      b = await this.createBroadcast({ title, description, privacy, latency, dvr });
      this.settings.setYt({ broadcast: { id: b.id, createdAt: Date.now(), liveChatId: b.snippet.liveChatId || '' } });
      if (thumbnailPath) this.setThumbnail(b.id, thumbnailPath).catch((e) => this.log('thumbnail: ' + e.message));
    }
    if (!b.contentDetails || b.contentDetails.boundStreamId !== stream.id) {
      await this.api('POST', '/liveBroadcasts/bind', { query: { id: b.id, streamId: stream.id, part: 'id,contentDetails' } });
    }
    const liveChatId = b.snippet.liveChatId || '';
    this.broadcastId = b.id;
    if (liveChatId) this.startChat(liveChatId);
    const urls = [];
    if (stream.rtmp) urls.push(`${stream.rtmp}/${stream.key}`);
    if (stream.rtmps) urls.push(`${stream.rtmps}/${stream.key}`);
    return { urls, broadcastId: b.id, watchUrl: `https://youtu.be/${b.id}`, liveChatId, title: b.snippet.title };
  }

  async setThumbnail(videoId, file) {
    const data = fs.readFileSync(file);
    await this.api('POST', '/thumbnails/set', { base: UPLOAD, query: { videoId }, rawBody: data, contentType: 'image/jpeg' });
  }

  // Safety net: if YouTube didn't start the broadcast automatically, start it.
  async ensureOnAir() {
    if (!this.broadcastId || this._onAirCheck) return;
    this._onAirCheck = true;
    try {
      await sleep(Number(process.env.FM_ONAIR_DELAY_MS || 20000)); // give YouTube's auto-start a chance first
      await this._ensureOnAir();
    } finally { this._onAirCheck = false; }
  }

  async _ensureOnAir() {
    for (let i = 0; i < 6 && this.broadcastId; i++) {
      const b = await this.getBroadcast(this.broadcastId).catch(() => null);
      if (!b) return;
      const s = b.status.lifeCycleStatus;
      if (s === 'live' || s === 'liveStarting' || s === 'complete') return;
      if (s === 'ready') {
        try { await this.api('POST', '/liveBroadcasts/transition', { query: { broadcastStatus: 'live', id: this.broadcastId, part: 'status' } }); return; }
        catch (e) { this.log('transition live: ' + e.message); }
      }
      await sleep(15000);
    }
  }

  async updateTitle({ title, description }) {
    if (!this.broadcastId) return;
    const b = await this.getBroadcast(this.broadcastId);
    if (!b) return;
    await this.api('PUT', '/liveBroadcasts', { query: { part: 'snippet' }, body: {
      id: b.id, snippet: { title: clean(title, 100), description: clean(description || b.snippet.description, 4900), scheduledStartTime: b.snippet.scheduledStartTime },
    } });
  }

  // Who can watch, changed at any time (also while live).
  async setPrivacy(privacy) {
    if (['public', 'unlisted', 'private'].indexOf(privacy) < 0) throw new Error('Unknown privacy setting.');
    // The app's own broadcast, or else whatever is live on the channel right now
    // (for example a stream started with the stream key or from YouTube Studio).
    let ids = [];
    const own = this.broadcastId || (this.cfg.broadcast && this.cfg.broadcast.id);
    if (own) {
      const r = await this.api('GET', '/liveBroadcasts', { query: { part: 'id,status', id: own } }).catch(() => null);
      const b = r && r.items && r.items[0];
      if (b && ACTIVE_STATES.indexOf(b.status.lifeCycleStatus) >= 0) ids.push(b.id);
    }
    if (!ids.length) {
      const r = await this.api('GET', '/liveBroadcasts', { query: { part: 'id,status', broadcastStatus: 'active', maxResults: 5 } });
      ids = (r.items || []).map((b) => b.id);
    }
    for (const id of ids) await this._setPrivacy(id, privacy);
    this.log(`privacy ${privacy} on ${ids.length} broadcast(s)`);
    return ids.length;
  }

  async _setPrivacy(id, privacy) {
    const q = { query: { part: 'status' } };
    try {
      await this.api('PUT', '/liveBroadcasts', Object.assign({ body: { id, status: { privacyStatus: privacy, selfDeclaredMadeForKids: false } } }, q));
    } catch (e) {
      if (e.status !== 400) throw e;
      await this.api('PUT', '/liveBroadcasts', Object.assign({ body: { id, status: { privacyStatus: privacy } } }, q));
    }
  }

  async endBroadcast() {
    const id = this.broadcastId || (this.cfg.broadcast && this.cfg.broadcast.id);
    this.broadcastId = null;
    this.settings.setYt({ broadcast: null });
    setTimeout(() => this.stopChat(), 4000);
    if (!id) return;
    const b = await this.getBroadcast(id).catch(() => null);
    if (b && ['live', 'testing', 'liveStarting'].indexOf(b.status.lifeCycleStatus) >= 0) {
      await this.api('POST', '/liveBroadcasts/transition', { query: { broadcastStatus: 'complete', id, part: 'status' } });
    }
  }

  // ---------- chat ----------

  startChat(liveChatId) {
    if (this.chatActive && this.chatId === liveChatId) return;
    this.stopChat();
    this.chatId = liveChatId;
    this.chatActive = true;
    this.pageToken = null;
    this.lastChatActivity = Date.now();
    this.emit('chatStatus', { on: true });
    this._poll();
  }

  stopChat() {
    this.chatActive = false;
    clearTimeout(this.chatTimer);
    this.emit('chatStatus', { on: false });
  }

  async _poll() {
    if (!this.chatActive) return;
    const chatId = this.chatId;
    let delay = 10000;
    try {
      const r = await this.api('GET', '/liveChat/messages', { query: {
        liveChatId: chatId, part: 'id,snippet,authorDetails', maxResults: 200, profileImageSize: 88,
        pageToken: this.pageToken || undefined,
      } });
      if (!this.chatActive || chatId !== this.chatId) return;
      this.pageToken = r.nextPageToken || this.pageToken;
      const items = r.items || [];
      const messages = [];
      const deleted = [];
      for (const it of items) {
        const t = it.snippet.type;
        if (t === 'messageDeletedEvent') { deleted.push(it.snippet.messageDeletedDetails && it.snippet.messageDeletedDetails.deletedMessageId); continue; }
        if (t === 'chatEndedEvent' || t === 'tombstone' || t === 'userBannedEvent' || t === 'sponsorOnlyModeStartedEvent' || t === 'sponsorOnlyModeEndedEvent') continue;
        messages.push(mapMessage(it));
      }
      if (messages.length || deleted.length) { this.lastChatActivity = Date.now(); this.emit('chat', { messages, deleted }); }
      if (r.offlineAt) { this.stopChat(); return; }
      // Stay well inside YouTube's daily limit: quicker when people are chatting, slower when quiet,
      // and slower still as the day's allowance gets used (keeps room to start the next service).
      const busy = Date.now() - this.lastChatActivity < 120000;
      const used = this.quotaUsed() / DAILY_UNITS;
      const pace = used < 0.5 ? [5000, 10000] : used < 0.75 ? [8000, 15000] : used < 0.85 ? [20000, 30000] : [120000, 120000];
      delay = Math.max(r.pollingIntervalMillis || 0, busy ? pace[0] : pace[1]);
      this.emit('chatStatus', { on: true, ok: true });
    } catch (e) {
      this.log('chat poll: ' + e.message);
      if (e.reason === 'liveChatEnded' || e.reason === 'liveChatNotFound' || e.reason === 'liveChatDisabled') { this.stopChat(); return; }
      if (e.reason === 'quotaExceeded' || e.reason === 'rateLimitExceeded') {
        delay = 10 * 60 * 1000;
        this.emit('chatStatus', { on: true, ok: false, error: 'YouTube\'s daily chat limit was reached. Chat will refresh slowly. The stream is not affected.' });
      } else {
        delay = 15000;
        this.emit('chatStatus', { on: true, ok: false, error: e.message });
      }
    }
    clearTimeout(this.chatTimer);
    this.chatTimer = setTimeout(() => this._poll(), delay);
  }

  async sendChat(text) {
    if (!this.chatId) throw new Error('Chat is not available right now.');
    const r = await this.api('POST', '/liveChat/messages', { query: { part: 'snippet' }, body: {
      snippet: { liveChatId: this.chatId, type: 'textMessageEvent', textMessageDetails: { messageText: String(text).slice(0, 200) } },
    } });
    this.lastChatActivity = Date.now();
    const ch = this.cfg.channel || {};
    const m = {
      id: r.id, type: 'textMessageEvent', text: (r.snippet && r.snippet.displayMessage) || String(text),
      author: ch.title || 'You', avatar: ch.thumb || '', isOwner: true, isMod: false, mine: true,
      time: (r.snippet && r.snippet.publishedAt) || new Date().toISOString(),
    };
    this.emit('chat', { messages: [m], deleted: [] });
    return m;
  }

  async deleteChat(id) {
    await this.api('DELETE', '/liveChat/messages', { query: { id } });
    this.emit('chat', { messages: [], deleted: [id] });
  }
}

function ingest(item) {
  const i = (item.cdn && item.cdn.ingestionInfo) || {};
  return { id: item.id, key: i.streamName, rtmp: i.ingestionAddress, rtmps: i.rtmpsIngestionAddress };
}

function mapMessage(it) {
  const s = it.snippet || {};
  const a = it.authorDetails || {};
  return {
    id: it.id, type: s.type,
    text: s.displayMessage || (s.textMessageDetails && s.textMessageDetails.messageText) || '',
    author: a.displayName || 'Viewer', avatar: a.profileImageUrl || '',
    isOwner: !!a.isChatOwner, isMod: !!a.isChatModerator, isMember: !!a.isChatSponsor,
    amount: (s.superChatDetails && s.superChatDetails.amountDisplayString) || (s.superStickerDetails && s.superStickerDetails.amountDisplayString) || '',
    time: s.publishedAt || new Date().toISOString(),
  };
}

function friendly(reason, message, status) {
  switch (reason) {
    case 'liveStreamingNotEnabled':
      return 'Live streaming is not turned on for this YouTube channel yet. Open studio.youtube.com, click "Create → Go live" once to turn it on (the first time can take up to 24 hours).';
    case 'quotaExceeded': case 'rateLimitExceeded': case 'dailyLimitExceeded':
      return 'YouTube\'s daily limit for this app was reached.';
    case 'insufficientPermissions': case 'forbidden':
      return 'This Google account is not allowed to run live streams on this channel.';
    case 'liveChatDisabled': return 'Chat is turned off for this stream.';
    case 'liveChatEnded': return 'The chat has ended.';
    case 'authError': case 'invalidCredentials': return 'The YouTube sign-in expired. Sign in again in Settings.';
    default: return (message || `YouTube error (${status})`).replace(/<[^>]+>/g, '');
  }
}

module.exports = { YouTube };
