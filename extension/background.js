// Keeps the connection to the sync server and routes messages
// between the popup and the video tab(s).

// Public server everyone uses unless they set their own in "Server settings".
const DEFAULT_SERVER = 'wss://side-by-side.side-by-side-cloudflare.workers.dev';

const t = (key, ...subs) => chrome.i18n.getMessage(key, subs.map(String)) || key;

let ws = null;
// customServer is only set when the person types their own server in the popup.
let settings = { customServer: '', room: '', name: '' };
const serverUrl = () => settings.customServer || DEFAULT_SERVER;
let status = { connected: false, room: '', host: false, members: [], error: '' };
let clockOffset = 0; // serverTime - localTime (ms)
let iceServers = null;
let reconnectTimer = null;
let keepAliveTimer = null;
const contentPorts = new Set();

const serverNow = () => Date.now() + clockOffset;

function pushStatus() {
  chrome.runtime.sendMessage({ evt: 'status', status }).catch(() => {});
  for (const p of contentPorts) safePost(p, { type: 'status', status });
}

function safePost(port, msg) {
  try { port.postMessage(msg); } catch { contentPorts.delete(port); }
}

function toContent(msg) {
  for (const p of contentPorts) safePost(p, msg);
}

function wsSend(msg) {
  if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
}

// ICE (STUN/TURN) servers for the video call come from the sync server's /turn endpoint.
async function fetchIce() {
  try {
    const url = new URL(serverUrl());
    url.protocol = url.protocol === 'wss:' ? 'https:' : 'http:';
    url.pathname = '/turn';
    url.search = '';
    const r = await fetch(url);
    const j = await r.json();
    if (Array.isArray(j.iceServers) && j.iceServers.length) {
      iceServers = j.iceServers;
      toContent({ type: 'ice', iceServers });
    }
  } catch {}
}

function connect() {
  clearTimeout(reconnectTimer);
  if (!settings.room) return;
  if (ws) { ws.onclose = null; try { ws.close(); } catch {} }

  let url;
  try {
    url = new URL(serverUrl());
    url.searchParams.set('room', settings.room); // lets the Cloudflare server route each room separately
    ws = new WebSocket(url.toString());
  } catch {
    status = { ...status, connected: false, error: t('invalidServer') };
    pushStatus();
    return;
  }

  ws.onopen = () => {
    status = { ...status, connected: true, error: '' };
    wsSend({ type: 'ping', clientTs: Date.now() });
    wsSend({ type: 'join', room: settings.room, name: settings.name || t('guest') });
    clearInterval(keepAliveTimer);
    // A message every 20 s keeps the service worker alive and re-measures the clock offset.
    keepAliveTimer = setInterval(() => wsSend({ type: 'ping', clientTs: Date.now() }), 20000);
    fetchIce();
    pushStatus();
  };

  ws.onmessage = (ev) => {
    let msg;
    try { msg = JSON.parse(ev.data); } catch { return; }
    switch (msg.type) {
      case 'pong': {
        const rtt = Date.now() - msg.clientTs;
        clockOffset = msg.serverTs - (msg.clientTs + rtt / 2);
        break;
      }
      case 'joined':
        status = { ...status, room: msg.room };
        pushStatus();
        break;
      case 'room':
        status = { ...status, members: msg.members, host: msg.host, you: msg.you };
        pushStatus();
        break;
      case 'peer-joined':
        toContent({ type: 'toast', text: t('peerJoined', msg.name) });
        break;
      case 'peer-left':
        toContent({ type: 'toast', text: t('peerLeft', msg.name) });
        break;
      case 'state-request':
        toContent({ type: 'state-request' });
        break;
      case 'state': {
        const elapsed = Math.max(0, serverNow() - (msg.sentTs || msg.relayTs));
        toContent({
          type: 'remote-state', paused: msg.paused, time: msg.time, rate: msg.rate, elapsed,
          from: msg.from, fromId: msg.fromId, reason: msg.reason, media: msg.media,
        });
        break;
      }
      case 'countdown':
        // Convert the shared server time into this computer's clock.
        toContent({ type: 'countdown', atLocal: msg.at - clockOffset, time: msg.time, from: msg.from });
        break;
      case 'chat':
        toContent({ type: 'chat', text: msg.text, from: msg.from, fromId: msg.fromId });
        break;
      case 'reaction':
        toContent({ type: 'reaction', emoji: msg.emoji, from: msg.from });
        break;
      case 'signal':
        toContent({ type: 'signal', fromId: msg.fromId, from: msg.from, data: msg.data });
        break;
      case 'error':
        status = { ...status, error: msg.message };
        pushStatus();
        break;
    }
  };

  ws.onclose = () => {
    status = { ...status, connected: false };
    clearInterval(keepAliveTimer);
    pushStatus();
    if (settings.room) reconnectTimer = setTimeout(connect, 3000);
  };

  ws.onerror = () => {
    status = { ...status, error: t('cantConnect') };
    pushStatus();
  };
}

function joinRoom({ room, name }) {
  settings = {
    ...settings,
    room: String(room || '').trim().toUpperCase(),
    name: String(name || settings.name || '').trim(),
  };
  chrome.storage.local.set({ room: settings.room, name: settings.name });
  iceServers = null;
  status = { connected: false, room: '', host: false, members: [], error: '' };
  connect();
}

function leaveRoom() {
  wsSend({ type: 'leave' });
  settings.room = '';
  chrome.storage.local.set({ room: '' });
  clearTimeout(reconnectTimer);
  clearInterval(keepAliveTimer);
  if (ws) { ws.onclose = null; try { ws.close(); } catch {} ws = null; }
  status = { connected: false, room: '', host: false, members: [], error: '' };
  pushStatus();
}

// Popup → background
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.cmd === 'status') {
    sendResponse({ status, settings, defaultServer: DEFAULT_SERVER });
  } else if (msg.cmd === 'join') {
    joinRoom(msg);
    sendResponse({ ok: true });
  } else if (msg.cmd === 'leave') {
    leaveRoom();
    sendResponse({ ok: true });
  } else if (msg.cmd === 'saveSettings') {
    if (msg.customServer !== undefined) settings.customServer = String(msg.customServer).trim();
    if (msg.name !== undefined) settings.name = String(msg.name).trim();
    chrome.storage.local.set({ customServer: settings.customServer, name: settings.name });
    sendResponse({ ok: true });
  }
  return true;
});

// Video tab ↔ background
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'sbs-content') return;
  contentPorts.add(port);
  safePost(port, { type: 'status', status });
  if (iceServers) safePost(port, { type: 'ice', iceServers });
  port.onDisconnect.addListener(() => contentPorts.delete(port));
  port.onMessage.addListener((msg) => {
    switch (msg.type) {
      case 'state':
        wsSend({ type: 'state', paused: msg.paused, time: msg.time, rate: msg.rate, reason: msg.reason, media: msg.media, sentTs: serverNow() });
        break;
      case 'state-request':
        wsSend({ type: 'state-request' });
        break;
      case 'countdown': {
        // Everyone starts at the same server time, a few seconds from now.
        const at = serverNow() + (msg.delayMs || 3500);
        wsSend({ type: 'countdown', at, time: msg.time });
        safePost(port, { type: 'countdown', atLocal: at - clockOffset, time: msg.time, from: null });
        break;
      }
      case 'chat':
        wsSend({ type: 'chat', text: msg.text });
        break;
      case 'reaction':
        wsSend({ type: 'reaction', emoji: msg.emoji });
        break;
      case 'signal':
        wsSend({ type: 'signal', to: msg.to, data: msg.data });
        break;
      case 'join': // from an invite link
        joinRoom({ room: msg.room, name: msg.name });
        break;
    }
  });
});

// If the browser restarts the service worker, rejoin the saved room.
chrome.storage.local.get(['customServer', 'room', 'name']).then((s) => {
  settings = { customServer: s.customServer || '', room: s.room || '', name: s.name || '' };
  if (settings.room) connect();
});
