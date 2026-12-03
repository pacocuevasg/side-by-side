// Side by Side — sync server for Cloudflare Workers (free plan friendly).
// Same protocol as ../server (Node). Each room lives in its own Durable Object, and the WebSocket
// Hibernation API lets it sleep between messages, so an idle room costs nothing.
import { DurableObject } from 'cloudflare:workers';

const MAX_ROOM_SIZE = 8;
const RELAYED = new Set(['state', 'state-request', 'reaction', 'chat', 'countdown', 'signal']);
const STUN = [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }];
const CORS = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' };

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.headers.get('Upgrade') === 'websocket') {
      // The extension connects with ?room=CODE so every room gets its own Durable Object.
      const room = (url.searchParams.get('room') || 'lobby').toUpperCase().slice(0, 12);
      const stub = env.ROOMS.get(env.ROOMS.idFromName(room));
      return stub.fetch(request);
    }

    if (url.pathname === '/turn') {
      return Response.json({ iceServers: await iceServers(env) }, { headers: CORS });
    }

    return new Response('Side by Side sync server is running\n', { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  },
};

// Short-lived Cloudflare TURN credentials when the TURN secrets are configured, plain STUN otherwise.
async function iceServers(env) {
  if (!env.CF_TURN_KEY_ID || !env.CF_TURN_API_TOKEN) return STUN;
  try {
    const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${env.CF_TURN_KEY_ID}/credentials/generate-ice-servers`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.CF_TURN_API_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ttl: 6 * 3600 }),
    });
    const j = await r.json();
    return j.iceServers ? [].concat(j.iceServers) : STUN;
  } catch {
    return STUN;
  }
}

export class Rooms extends DurableObject {
  async fetch() {
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ id: crypto.randomUUID().slice(0, 8), name: 'Guest', room: null, joinedAt: 0 });
    return new Response(null, { status: 101, webSocket: client });
  }

  info(ws) { return ws.deserializeAttachment() || {}; }
  setInfo(ws, patch) { ws.serializeAttachment({ ...this.info(ws), ...patch }); }

  send(ws, msg) {
    try { ws.send(JSON.stringify(msg)); } catch {}
  }

  members(room, except) {
    return this.ctx.getWebSockets()
      .filter((ws) => ws !== except && this.info(ws).room === room)
      .sort((a, b) => this.info(a).joinedAt - this.info(b).joinedAt);
  }

  announce(room, except) {
    const sockets = this.members(room, except);
    const list = sockets.map((ws, i) => ({ id: this.info(ws).id, name: this.info(ws).name, host: i === 0 }));
    for (const ws of sockets) this.send(ws, { type: 'room', members: list, you: this.info(ws).id, host: list[0]?.id === this.info(ws).id });
  }

  leave(ws) {
    const { room, name } = this.info(ws);
    if (!room) return;
    this.setInfo(ws, { room: null });
    for (const peer of this.members(room, ws)) this.send(peer, { type: 'peer-left', name });
    this.announce(room, ws);
  }

  async webSocketMessage(ws, raw) {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    if (!msg || typeof msg.type !== 'string') return;
    const me = this.info(ws);

    if (msg.type === 'ping') return this.send(ws, { type: 'pong', clientTs: msg.clientTs, serverTs: Date.now() });

    if (msg.type === 'join') {
      const code = String(msg.room || '').trim().toUpperCase().slice(0, 12);
      if (!/^[A-Z0-9]{4,12}$/.test(code)) return this.send(ws, { type: 'error', message: 'Invalid room code' });
      this.leave(ws);
      if (this.members(code).length >= MAX_ROOM_SIZE) return this.send(ws, { type: 'error', message: 'This room is full' });
      this.setInfo(ws, { room: code, name: String(msg.name || 'Guest').slice(0, 30), joinedAt: Date.now() });
      this.send(ws, { type: 'joined', room: code });
      for (const peer of this.members(code, ws)) {
        this.send(peer, { type: 'peer-joined', name: this.info(ws).name });
        this.send(peer, { type: 'state-request' });
      }
      return this.announce(code);
    }

    if (msg.type === 'leave') {
      this.leave(ws);
      return this.send(ws, { type: 'left' });
    }

    if (RELAYED.has(msg.type) && me.room) {
      if (msg.type === 'chat') msg.text = String(msg.text || '').slice(0, 500);
      const out = { ...msg, from: me.name, fromId: me.id, relayTs: Date.now() };
      for (const peer of this.members(me.room, ws)) {
        if (!msg.to || this.info(peer).id === String(msg.to)) this.send(peer, out);
      }
    }
  }

  async webSocketClose(ws, code) {
    this.leave(ws);
    try { ws.close(code === 1005 ? 1000 : code, 'bye'); } catch {}
  }

  async webSocketError(ws) {
    this.leave(ws);
  }
}
