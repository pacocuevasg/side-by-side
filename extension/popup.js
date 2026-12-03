const $ = (id) => document.getElementById(id);

function randomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O or 1/I, so it's easy to read out loud
  let s = '';
  for (const n of crypto.getRandomValues(new Uint32Array(6))) s += chars[n % chars.length];
  return s;
}

function color(name) {
  let h = 0;
  for (const c of String(name)) h = (h * 31 + c.charCodeAt(0)) % 360;
  return `linear-gradient(135deg, hsl(${h} 80% 60%), hsl(${(h + 40) % 360} 75% 48%))`;
}
const initials = (n) => String(n || '?').trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();

function render({ status, settings }) {
  if (settings) {
    if (!$('name').value) $('name').value = settings.name || '';
    if (!$('server').value) $('server').value = settings.serverUrl || '';
  }
  const room = status.room || settings?.room || '';
  $('setup').hidden = !!room;
  $('inroom').hidden = !room;
  $('err').textContent = status.error || '';
  if (!room) return;

  const code = $('code');
  if (code.dataset.code !== room) {
    code.dataset.code = room;
    code.innerHTML = '';
    for (const ch of room) {
      const s = document.createElement('span');
      s.textContent = ch;
      code.appendChild(s);
    }
  }

  $('dot').classList.toggle('on', status.connected);
  const n = status.members.length;
  $('statusText').textContent = !status.connected ? 'Connecting…' : n > 1 ? `${n} connected` : 'Waiting for someone';

  const ul = $('members');
  ul.innerHTML = '';
  for (const m of status.members) {
    const li = document.createElement('li');
    const av = document.createElement('div');
    av.className = 'av';
    av.style.background = color(m.name);
    av.textContent = initials(m.name);
    const nm = document.createElement('span');
    nm.className = 'n';
    nm.textContent = m.name + (m.id === status.you ? ' (you)' : '');
    li.append(av, nm);
    if (m.host) {
      const t = document.createElement('span');
      t.className = 'tag';
      t.textContent = 'host';
      li.append(t);
    }
    ul.appendChild(li);
  }
  if (n < 2) {
    const li = document.createElement('li');
    li.className = 'waiting';
    li.textContent = 'The other person will show up here';
    ul.appendChild(li);
  }
}

async function refresh() {
  const res = await chrome.runtime.sendMessage({ cmd: 'status' });
  if (res) render(res);
}

function join(room) {
  const name = $('name').value.trim();
  if (!name) { $('err').textContent = 'Type your name first'; $('name').focus(); return; }
  if (!/^[A-Z0-9]{4,12}$/.test(room)) { $('err').textContent = "That code doesn't look right"; $('room').focus(); return; }
  $('err').textContent = '';
  chrome.runtime.sendMessage({ cmd: 'join', room, name, serverUrl: $('server').value.trim() || undefined })
    .then(() => setTimeout(refresh, 300));
}

$('create').onclick = () => join(randomCode());
$('join').onclick = () => join($('room').value.trim().toUpperCase());
$('room').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('join').click(); });
$('leave').onclick = () => chrome.runtime.sendMessage({ cmd: 'leave' }).then(refresh);
$('copy').onclick = async () => {
  const code = $('code').dataset.code;
  await navigator.clipboard.writeText(`Let's watch something together 🍿 Open Side by Side and join with code ${code}`);
  const label = $('copy').querySelector('span');
  label.textContent = 'Copied!';
  setTimeout(() => (label.textContent = 'Copy invite'), 1400);
};
$('server').onchange = () => chrome.runtime.sendMessage({ cmd: 'saveSettings', serverUrl: $('server').value.trim() });
$('name').onchange = () => chrome.runtime.sendMessage({ cmd: 'saveSettings', name: $('name').value.trim() });

chrome.runtime.onMessage.addListener((msg) => { if (msg.evt === 'status') refresh(); });
refresh();
