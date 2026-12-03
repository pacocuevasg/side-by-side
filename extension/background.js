// Keeps the connection to the sync server and routes messages
// between the popup and the YouTube / Netflix / Prime Video tab.

const DEFAULT_SERVER = 'ws://localhost:8787';

let ws = null;
let settings = { serverUrl: DEFAULT_SERVER, room: '', name: '' };
let status = { connected: false, room: '', host: false, members: [], error: '' };
let clockOffset = 0; // serverTime - localTime (ms)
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

function connect() {
  clearTimeout(reconnectTimer);
  if (!settings.room) return;
  if (ws) { ws.onclose = null; try { ws.close(); } catch {} }

  try {
    ws = new WebSocket(settings.serverUrl);
  } catch (e) {
    status = { ...status, connected: false, error: 'Invalid server URL' };
    pushStatus();
    return;
  }

  ws.onopen = () => {
    status = { ...status, connected: true, error: '' };
    wsSend({ type: 'ping', clientTs: Date.now() });
    wsSend({ type: 'join', room: settings.room, name: settings.name || 'Guest' });
    clearInterval(keepAliveTimer);
    // A message every 20 s keeps the service worker alive and re-measures the clock offset.
    keepAliveTimer = setInterval(() => wsSend({ type: 'ping', clientTs: Date.now() }), 20000);
    pushStatus();
  };

  ws.onmessage = (ev) => {
    let msg;
    try { msg = JSON.parse(ev.data); } catch { return; }
    switch (msg.type) {
      case 'pong': {
        const now = Date.now();
        const rtt = now - msg.clientTs;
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
        toContent({ type: 'toast', text: `${msg.name} joined the room` });
        break;
      case 'peer-left':
        toContent({ type: 'toast', text: `${msg.name} left the room` });
        break;
      case 'state-request':
        toContent({ type: 'state-request' });
        break;
      case 'state': {
        const elapsed = Math.max(0, serverNow() - (msg.sentTs || msg.relayTs));
        toContent({
          type: 'remote-state', paused: msg.paused, time: msg.time, elapsed, from: msg.from, fromId: msg.fromId,
          reason: msg.reason, media: msg.media,
        });
        break;
      }
      case 'signal':
        toContent({ type: 'signal', fromId: msg.fromId, from: msg.from, data: msg.data });
        break;
      case 'reaction':
        toContent({ type: 'reaction', emoji: msg.emoji, from: msg.from });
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
    status = { ...status, error: 'No se pudo conectar al servidor' };
    pushStatus();
  };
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
    sendResponse({ status, settings });
  } else if (msg.cmd === 'join') {
    settings = {
      serverUrl: (msg.serverUrl || DEFAULT_SERVER).trim(),
      room: String(msg.room || '').trim().toUpperCase(),
      name: String(msg.name || '').trim(),
    };
    chrome.storage.local.set(settings);
    status = { connected: false, room: '', host: false, members: [], error: '' };
    connect();
    sendResponse({ ok: true });
  } else if (msg.cmd === 'leave') {
    leaveRoom();
    sendResponse({ ok: true });
  } else if (msg.cmd === 'saveSettings') {
    settings = { ...settings, serverUrl: msg.serverUrl ?? settings.serverUrl, name: msg.name ?? settings.name };
    chrome.storage.local.set({ serverUrl: settings.serverUrl, name: settings.name });
    sendResponse({ ok: true });
  }
  return true;
});

// Video tab ↔ background
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'sbs-content') return;
  contentPorts.add(port);
  safePost(port, { type: 'status', status });
  port.onDisconnect.addListener(() => contentPorts.delete(port));
  port.onMessage.addListener((msg) => {
    if (msg.type === 'state') {
      wsSend({ type: 'state', paused: msg.paused, time: msg.time, reason: msg.reason, media: msg.media, sentTs: serverNow() });
    } else if (msg.type === 'state-request') {
      wsSend({ type: 'state-request' });
    } else if (msg.type === 'reaction') {
      wsSend({ type: 'reaction', emoji: msg.emoji });
    } else if (msg.type === 'signal') {
      wsSend({ type: 'signal', to: msg.to, data: msg.data });
    }
  });
});

// If the browser restarts the service worker, rejoin the saved room.
chrome.storage.local.get(['serverUrl', 'room', 'name']).then((s) => {
  settings = { serverUrl: s.serverUrl || DEFAULT_SERVER, room: s.room || '', name: s.name || '' };
  if (settings.room) connect();
});
