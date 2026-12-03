// Quick test: two people join a room and send each other play/pause, reactions and WebRTC signals.
// Set SERVER_URL to test another server (e.g. the Cloudflare Worker: SERVER_URL=ws://localhost:8788 npm test).
process.env.PORT = process.env.PORT || '8799';
const assert = require('assert');
const WebSocket = require('ws');
const server = process.env.SERVER_URL ? null : require('./server').server;

const URL = process.env.SERVER_URL || `ws://localhost:${process.env.PORT}`;
const HTTP = URL.replace(/^ws/, 'http');
const open = () => new Promise((res) => {
  const ws = new WebSocket(URL);
  ws.msgs = [];
  ws.on('message', (d) => ws.msgs.push(JSON.parse(d)));
  ws.on('open', () => res(ws));
});
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const last = (ws, type) => [...ws.msgs].reverse().find((m) => m.type === type);

(async () => {
  const a = await open();
  const b = await open();

  a.send(JSON.stringify({ type: 'ping', clientTs: Date.now() }));
  a.send(JSON.stringify({ type: 'join', room: 'abc123', name: 'Alex' }));
  await wait(100);
  assert.equal(last(a, 'joined').room, 'ABC123');
  assert.ok(last(a, 'pong').serverTs);
  assert.equal(last(a, 'room').host, true);

  b.send(JSON.stringify({ type: 'join', room: 'ABC123', name: 'Sam' }));
  await wait(100);
  assert.equal(last(a, 'peer-joined').name, 'Sam');
  assert.ok(last(a, 'state-request'), 'Alex should be asked for their state');
  assert.equal(last(b, 'room').host, false);
  assert.equal(last(b, 'room').members.length, 2);

  a.send(JSON.stringify({ type: 'state', paused: true, time: 754.2, reason: 'pause', sentTs: Date.now() }));
  await wait(100);
  const s = last(b, 'state');
  assert.deepEqual([s.paused, s.time, s.reason, s.from], [true, 754.2, 'pause', 'Alex']);
  assert.ok(!last(a, 'state'), 'the sender does not get its own echo');

  b.send(JSON.stringify({ type: 'reaction', emoji: '😂' }));
  await wait(100);
  assert.equal(last(a, 'reaction').emoji, '😂');

  // WebRTC signaling addressed to one person.
  const alexId = last(a, 'room').you;
  b.send(JSON.stringify({ type: 'signal', to: alexId, data: { description: { type: 'offer', sdp: 'x' } } }));
  await wait(100);
  assert.equal(last(a, 'signal').data.description.type, 'offer');
  assert.equal(last(a, 'signal').fromId, last(b, 'room').you);

  // Chat and countdown are relayed too.
  b.send(JSON.stringify({ type: 'chat', text: 'hola 👋' }));
  a.send(JSON.stringify({ type: 'countdown', at: Date.now() + 3000 }));
  await wait(100);
  assert.equal(last(a, 'chat').text, 'hola 👋');
  assert.equal(last(a, 'chat').from, 'Sam');
  assert.ok(last(b, 'countdown').at);

  // ICE servers endpoint for the video call.
  const ice = await (await fetch(HTTP + '/turn')).json();
  assert.ok(Array.isArray(ice.iceServers) && ice.iceServers.length > 0);

  // When the host leaves, Sam becomes host.
  a.close();
  await wait(150);
  assert.equal(last(b, 'peer-left').name, 'Alex');
  assert.equal(last(b, 'room').host, true);

  const bad = await open();
  bad.send(JSON.stringify({ type: 'join', room: '!!', name: 'X' }));
  await wait(100);
  assert.equal(last(bad, 'error').message, 'Invalid room code');

  b.close(); bad.close();
  console.log('✅ All server tests passed');
  if (server) server.close();
  process.exit(0);
})().catch((e) => { console.error('❌', e); process.exit(1); });
