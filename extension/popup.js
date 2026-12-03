const $ = (id) => document.getElementById(id);
const t = (key, ...subs) => chrome.i18n.getMessage(key, subs.map(String)) || key;
const JOIN_PAGE = 'https://pacocuevasg.github.io/side-by-side/join.html';
const VIDEO_SITES = /(youtube\.com\/(watch|shorts|live)|netflix\.com\/watch|primevideo\.com|amazon\.[a-z.]+\/.*(gp\/video|dp\/)|disneyplus\.com|max\.com|tv\.apple\.com|vimeo\.com\/)/;

// Translate the static text.
document.documentElement.lang = chrome.i18n.getUILanguage().split('-')[0];
for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
for (const el of document.querySelectorAll('[data-i18n-ph]')) el.placeholder = t(el.dataset.i18nPh);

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

let filled = false;
function render({ status, settings, defaultServer }) {
  if (settings && !filled) {
    filled = true;
    $('name').value = settings.name || '';
    $('server').value = settings.customServer || '';
    $('server').placeholder = defaultServer || '';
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
  $('statusText').textContent = !status.connected ? t('connecting') : n > 1 ? t('nConnected', n) : t('waitingForSomeone');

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
    nm.textContent = m.name + (m.id === status.you ? t('youSuffix') : '');
    li.append(av, nm);
    if (m.host) {
      const tag = document.createElement('span');
      tag.className = 'tag';
      tag.textContent = t('host');
      li.append(tag);
    }
    ul.appendChild(li);
  }
  if (n < 2) {
    const li = document.createElement('li');
    li.className = 'waiting';
    li.textContent = t('otherWillShow');
    ul.appendChild(li);
  }
}

async function refresh() {
  const res = await chrome.runtime.sendMessage({ cmd: 'status' });
  if (res) render(res);
}

function join(room) {
  const name = $('name').value.trim();
  if (!name) { $('err').textContent = t('typeNameFirst'); $('name').focus(); return; }
  if (!/^[A-Z0-9]{4,12}$/.test(room)) { $('err').textContent = t('badCode'); $('room').focus(); return; }
  $('err').textContent = '';
  chrome.runtime.sendMessage({ cmd: 'saveSettings', customServer: $('server').value.trim() })
    .then(() => chrome.runtime.sendMessage({ cmd: 'join', room, name }))
    .then(() => setTimeout(refresh, 300));
}

// The invite link opens the project's join page, which puts the other person in the
// room and sends them to the same video (when the current tab is a video page).
async function inviteLink(code) {
  const params = new URLSearchParams({ r: code });
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const url = tab?.url?.replace(/#.*$/, '');
    if (url && VIDEO_SITES.test(url)) params.set('v', url);
  } catch {}
  return `${JOIN_PAGE}#${params}`;
}

$('create').onclick = () => join(randomCode());
$('join').onclick = () => join($('room').value.trim().toUpperCase());
$('room').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('join').click(); });
$('leave').onclick = () => chrome.runtime.sendMessage({ cmd: 'leave' }).then(refresh);
$('copy').onclick = async () => {
  const link = await inviteLink($('code').dataset.code);
  await navigator.clipboard.writeText(t('inviteText', link));
  const label = $('copy').querySelector('span');
  label.textContent = t('copied');
  setTimeout(() => (label.textContent = t('copyInvite')), 1800);
};
$('server').onchange = () => chrome.runtime.sendMessage({ cmd: 'saveSettings', customServer: $('server').value.trim() });
$('name').onchange = () => chrome.runtime.sendMessage({ cmd: 'saveSettings', name: $('name').value.trim() });

chrome.runtime.onMessage.addListener((msg) => { if (msg.evt === 'status') refresh(); });
refresh();
