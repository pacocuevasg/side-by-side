// Side by Side — sync server.
// It only relays small control messages (play / pause / position, reactions, WebRTC signaling)
// between the people in a room. It never sees or streams any video: everyone plays from their own account.

const http = require('http');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 8787;
const MAX_ROOM_SIZE = 8;

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Side by Side sync server is running\n');
});

const wss = new WebSocketServer({ server, maxPayload: 64 * 1024 }); // SDP offers are a few KB

/** rooms: Map<code, Set<ws>> — the first socket in the Set is the host */
const rooms = new Map();

function send(ws, msg) {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
}

function broadcast(room, msg, except) {
  for (const peer of room) if (peer !== except) send(peer, msg);
}

function members(room) {
  return [...room].map((p, i) => ({ id: p.id, name: p.name, host: i === 0 }));
}

function announce(room) {
  const list = members(room);
  for (const peer of room) {
    send(peer, { type: 'room', members: list, you: peer.id, host: list[0]?.id === peer.id });
  }
}

function leave(ws) {
  const code = ws.room;
  if (!code) return;
  const room = rooms.get(code);
  ws.room = null;
  if (!room) return;
  room.delete(ws);
  if (room.size === 0) {
    rooms.delete(code);
  } else {
    broadcast(room, { type: 'peer-left', name: ws.name });
    announce(room); // if the host left, the next person becomes host
  }
}

let nextId = 1;

wss.on('connection', (ws) => {
  ws.id = String(nextId++);
  ws.name = 'Guest';
  ws.room = null;
  ws.isAlive = true;
  ws.on('pong', () => (ws.isAlive = true));

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    if (!msg || typeof msg.type !== 'string') return;

    switch (msg.type) {
      case 'ping':
        // Lets the client estimate its clock offset from the server.
        send(ws, { type: 'pong', clientTs: msg.clientTs, serverTs: Date.now() });
        break;

      case 'join': {
        const code = String(msg.room || '').trim().toUpperCase().slice(0, 12);
        if (!/^[A-Z0-9]{4,12}$/.test(code)) return send(ws, { type: 'error', message: 'Invalid room code' });
        leave(ws);
        ws.name = String(msg.name || 'Guest').slice(0, 30);
        let room = rooms.get(code);
        if (!room) rooms.set(code, (room = new Set()));
        if (room.size >= MAX_ROOM_SIZE) return send(ws, { type: 'error', message: 'This room is full' });
        room.add(ws);
        ws.room = code;
        send(ws, { type: 'joined', room: code });
        broadcast(room, { type: 'peer-joined', name: ws.name }, ws);
        announce(room);
        // Ask everyone else for their current state so the newcomer can line up.
        broadcast(room, { type: 'state-request' }, ws);
        break;
      }

      case 'leave':
        leave(ws);
        send(ws, { type: 'left' });
        break;

      case 'state':
      case 'state-request':
      case 'reaction':
      case 'signal': {
        // 'signal' = WebRTC negotiation for the video call (offer, answer, ICE candidates).
        const room = ws.room && rooms.get(ws.room);
        if (!room) return;
        const out = { ...msg, from: ws.name, fromId: ws.id, relayTs: Date.now() };
        if (msg.to) {
          const target = [...room].find((p) => p.id === String(msg.to));
          if (target) send(target, out);
        } else {
          broadcast(room, out, ws);
        }
        break;
      }
    }
  });

  ws.on('close', () => leave(ws));
  ws.on('error', () => leave(ws));
});

// Drop dead connections.
const interval = setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) { ws.terminate(); continue; }
    ws.isAlive = false;
    ws.ping();
  }
}, 30000);
wss.on('close', () => clearInterval(interval));

server.listen(PORT, () => {
  console.log(`Side by Side sync server listening on port ${PORT}`);
});

module.exports = { server, wss };
