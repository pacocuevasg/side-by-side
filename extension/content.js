// Side by Side — runs inside the YouTube / Netflix / Prime Video tab.
// 1) Syncs play, pause and position.  2) Built-in video call (WebRTC).  3) Floating UI.
(() => {
  if (window.__sbsLoaded) return;
  window.__sbsLoaded = true;

  const HOST = location.hostname;
  const SITE = HOST.includes('netflix.com') ? 'netflix' : HOST.includes('youtube.com') ? 'youtube' : 'prime';
  const SEEK_TOLERANCE = 0.75;   // seconds, for explicit actions
  const DRIFT_TOLERANCE = 1.5;   // seconds, for the host's heartbeat
  const HEARTBEAT_MS = 4000;
  const EXPECT_MS = 2500;        // window to recognise events we caused ourselves

  let port = null;
  let video = null;
  let currentMediaId = null;
  let expected = null;           // { time, paused, until }: what we just applied because of a remote command
  let lastLocalAction = 0;
  let pendingRemote = null;
  let wasAd = false;
  let status = { connected: false, room: '', host: false, members: [], you: null };
  let reqCounter = 0;

  // =====================================================================
  //  Connection to the background worker
  // =====================================================================
  function connectPort() {
    try { port = chrome.runtime.connect({ name: 'sbs-content' }); } catch { return; }
    port.onMessage.addListener(onBackgroundMessage);
    port.onDisconnect.addListener(() => { port = null; setTimeout(connectPort, 1000); });
  }
  function post(msg) {
    if (!port) return;
    try { port.postMessage(msg); } catch { port = null; }
  }
  const inRoom = () => status.connected && !!status.room;
  const others = () => (status.members || []).filter((m) => m.id !== status.you);

  let helloSent = false;
  let autoRejoined = false;
  function onBackgroundMessage(msg) {
    switch (msg.type) {
      case 'status': {
        const wasIn = inRoom();
        status = msg.status;
        if (inRoom() && !wasIn && video) announceMedia();
        if (inRoom() && status.you && !helloSent) {
          helloSent = true; // tell peers this page is new (in case it reloaded mid-call)
          post({ type: 'signal', data: { kind: 'hello' } });
        }
        if (!inRoom()) helloSent = false;
        // If the camera was on before a reload or video change, turn it back on.
        if (inRoom() && !call.stream && !autoRejoined && sessionStorage.getItem('sbs-call') === '1') {
          autoRejoined = true;
          call.start();
        }
        call.syncMembers();
        ui.render();
        break;
      }
      case 'remote-state':
        msg.receivedAt = Date.now();
        applyRemote(msg);
        break;
      case 'state-request':
        if (video && !site.isAd()) sendState('sync');
        break;
      case 'toast':
        ui.toast(msg.text);
        break;
      case 'reaction':
        ui.reaction(msg.emoji, msg.from);
        break;
      case 'signal':
        call.onSignal(msg.fromId, msg.from, msg.data);
        break;
    }
  }

  // =====================================================================
  //  Per-site adapter
  // =====================================================================
  const site = {
    mediaId() {
      if (SITE === 'youtube') {
        const u = new URL(location.href);
        if (u.pathname === '/watch' && u.searchParams.get('v')) return 'yt:' + u.searchParams.get('v');
        const m = u.pathname.match(/^\/(?:shorts|live)\/([\w-]+)/);
        return m ? 'yt:' + m[1] : null;
      }
      if (SITE === 'netflix') {
        const m = location.pathname.match(/\/watch\/(\d+)/);
        return m ? 'nf:' + m[1] : null;
      }
      return null; // Prime: the URL doesn't reliably identify the episode, so don't compare
    },
    media() {
      const id = this.mediaId();
      let url = location.href, title = document.title;
      if (SITE === 'youtube' && id) {
        url = 'https://www.youtube.com/watch?v=' + id.slice(3);
        title = document.title.replace(/^\(\d+\)\s*/, '').replace(/\s*-\s*YouTube$/, '');
      } else if (SITE === 'netflix') {
        title = document.title.replace(/\s*-?\s*Netflix$/, '') || 'Netflix';
      }
      return { id, url, title, site: SITE };
    },
    findVideo() {
      if (SITE === 'youtube') {
        if (!this.mediaId()) return null; // the home page has hover previews that don't count
        return document.querySelector('#movie_player video.html5-main-video') || document.querySelector('#movie_player video');
      }
      const vids = [...document.querySelectorAll('video')].filter((v) => v.readyState > 0 || v.currentSrc);
      if (!vids.length) return null;
      return vids.sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0];
    },
    isAd() {
      if (SITE === 'youtube') return !!document.querySelector('#movie_player.ad-showing, #movie_player.ad-interrupting');
      return false;
    },
  };

  // =====================================================================
  //  Sync
  // =====================================================================
  function sameMedia(m) {
    const mine = site.mediaId();
    return !m || !m.id || !mine || m.id === mine;
  }

  function sendState(reason) {
    if (!video || !inRoom()) return;
    post({ type: 'state', paused: video.paused, time: video.currentTime, reason, media: site.media() });
  }

  function onLocalEvent(reason) {
    if (!inRoom() || site.isAd()) return;
    // Ignore only the events that match what we just applied (not the user's own actions).
    if (expected && Date.now() < expected.until) {
      if (reason === 'seek' && expected.time != null && Math.abs(video.currentTime - expected.time) < 0.75) return;
      if ((reason === 'play' || reason === 'pause') && video.paused === expected.paused) return;
    }
    lastLocalAction = Date.now();
    sendState(reason);
    ui.render();
  }

  const listeners = [
    ['play', () => onLocalEvent('play')],
    ['pause', () => onLocalEvent('pause')],
    ['seeked', () => onLocalEvent('seek')],
  ];

  // Tell the others what I'm watching and ask for their state so I can line up.
  function announceMedia() {
    if (!video) return;
    post({ type: 'state', paused: video.paused, time: video.currentTime, reason: 'media', media: site.media() });
    post({ type: 'state-request' });
  }

  function tick() {
    // Netflix, Prime and YouTube are single-page apps: the video element appears and changes on its own.
    const v = site.findVideo();
    const mediaId = site.mediaId();
    if (v !== video) {
      if (video) for (const [ev, fn] of listeners) video.removeEventListener(ev, fn);
      video = v;
      if (video) for (const [ev, fn] of listeners) video.addEventListener(ev, fn);
    }
    if (video && mediaId !== currentMediaId) {
      currentMediaId = mediaId;
      ui.hideMediaCard();
      if (inRoom()) announceMedia();
    }
    if (video && pendingRemote && !site.isAd()) {
      const p = pendingRemote; pendingRemote = null;
      applyRemote(p);
    }
    const ad = site.isAd();
    if (ad && !wasAd && inRoom()) ui.toast('Ad playing · you will be re-synced when it ends');
    if (!ad && wasAd && inRoom()) post({ type: 'state-request' });
    wasAd = ad;
    ui.render();
  }

  // ---- Player control ----
  function netflixCommand(action, time) {
    return new Promise((resolve) => {
      const reqId = ++reqCounter;
      const onMsg = (e) => {
        if (e.source !== window || !e.data || e.data.source !== 'sbs-main' || e.data.reqId !== reqId) return;
        window.removeEventListener('message', onMsg);
        resolve(e.data.ok);
      };
      window.addEventListener('message', onMsg);
      window.postMessage({ source: 'sbs-content', action, time, reqId }, '*');
      setTimeout(() => { window.removeEventListener('message', onMsg); resolve(false); }, 800);
    });
  }
  async function doSeek(t) {
    if (SITE === 'netflix') { await netflixCommand('seek', t); return; } // never touch currentTime on Netflix
    video.currentTime = t;
  }
  async function doPlay() {
    if (SITE === 'netflix' && (await netflixCommand('play'))) return;
    video.play().catch(() => ui.toast('Press play once here so the browser allows playback'));
  }
  async function doPause() {
    if (SITE === 'netflix' && (await netflixCommand('pause'))) return;
    video.pause();
  }

  async function applyRemote(s) {
    if (!sameMedia(s.media)) {
      if (s.reason !== 'heartbeat' && s.media?.url) ui.mediaCard(s.from, s.media);
      return;
    }
    if (s.reason === 'media') return; // only announces a video change; doesn't move the playhead
    if (!video || site.isAd()) { pendingRemote = s; return; }
    const isHeartbeat = s.reason === 'heartbeat';
    if (isHeartbeat && Date.now() - lastLocalAction < 2500) return;

    const elapsed = s.elapsed + (Date.now() - s.receivedAt);
    const target = s.paused ? s.time : s.time + elapsed / 1000;
    const diff = Math.abs(video.currentTime - target);

    const willSeek = diff > (isHeartbeat ? DRIFT_TOLERANCE : SEEK_TOLERANCE);
    expected = { time: willSeek ? target : null, paused: s.paused, until: Date.now() + EXPECT_MS };
    if (willSeek) await doSeek(target);
    if (s.paused && !video.paused) await doPause();
    else if (!s.paused && video.paused) await doPlay();
    expected.until = Date.now() + EXPECT_MS;

    const label = { play: 'pressed play', pause: 'paused', seek: `jumped to ${fmt(target)}`, sync: 'synced you up' }[s.reason];
    if (label && !isHeartbeat) ui.toast(`<b>${esc(s.from)}</b> ${label}`, true);
    ui.render();
  }

  setInterval(() => {
    if (status.host && video && !video.paused && inRoom() && !site.isAd()) {
      post({ type: 'state', paused: false, time: video.currentTime, reason: 'heartbeat', media: site.media() });
    }
  }, HEARTBEAT_MS);

  function fmt(t) {
    t = Math.max(0, Math.floor(t));
    const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
    return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0');
  }
  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  }

  // =====================================================================
  //  Video call (WebRTC, "perfect negotiation")
  // =====================================================================
  const ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];

  const call = {
    stream: null,
    micOn: true,
    camOn: true,
    peers: new Map(), // peerId -> { pc, polite, makingOffer, ignoreOffer }
    queue: Promise.resolve(),

    signal(to, data) { post({ type: 'signal', to, data }); },

    async start() {
      if (this.stream) return;
      try {
        this.stream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        });
      } catch (e) {
        ui.toast(e.name === 'NotAllowedError'
          ? 'Camera permission denied. Allow it from the lock icon in the address bar.'
          : 'Could not open the camera or microphone');
        return;
      }
      this.micOn = true; this.camOn = true;
      sessionStorage.setItem('sbs-call', '1');
      ui.setSelf(this.stream);
      for (const m of others()) this.ensure(m.id);
      for (const p of this.peers.values()) this.addTracks(p);
      this.broadcastMediaState();
      ui.render();
    },

    stop() {
      if (!this.stream) return;
      for (const p of this.peers.values()) {
        for (const sender of p.pc.getSenders()) if (sender.track) p.pc.removeTrack(sender);
      }
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
      sessionStorage.removeItem('sbs-call');
      ui.setSelf(null);
      ui.render();
    },

    toggleMic() {
      if (!this.stream) return;
      this.micOn = !this.micOn;
      this.stream.getAudioTracks().forEach((t) => (t.enabled = this.micOn));
      this.broadcastMediaState(); ui.render();
    },
    toggleCam() {
      if (!this.stream) return;
      this.camOn = !this.camOn;
      this.stream.getVideoTracks().forEach((t) => (t.enabled = this.camOn));
      this.broadcastMediaState(); ui.render();
    },
    broadcastMediaState() {
      this.signal(undefined, { kind: 'media-state', mic: this.micOn, cam: this.camOn });
    },

    addTracks(p) {
      if (!this.stream) return;
      const sent = new Set(p.pc.getSenders().map((s) => s.track));
      for (const t of this.stream.getTracks()) if (!sent.has(t)) p.pc.addTrack(t, this.stream);
    },

    ensure(id) {
      let p = this.peers.get(id);
      if (p) return p;
      const pc = new RTCPeerConnection({ iceServers: ICE });
      p = { pc, id, polite: Number(status.you) > Number(id), makingOffer: false, ignoreOffer: false };
      pc.onnegotiationneeded = async () => {
        try {
          p.makingOffer = true;
          await pc.setLocalDescription();
          this.signal(id, { description: pc.localDescription.toJSON() });
        } catch (e) { console.warn('[Side by Side] offer', e); }
        finally { p.makingOffer = false; }
      };
      pc.onicecandidate = (e) => { if (e.candidate) this.signal(id, { candidate: e.candidate.toJSON() }); };
      pc.ontrack = (e) => {
        const stream = e.streams[0] || new MediaStream([e.track]);
        ui.setRemote(id, stream);
      };
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed') pc.restartIce();
      };
      this.peers.set(id, p);
      this.addTracks(p);
      return p;
    },

    close(id) {
      const p = this.peers.get(id);
      if (p) { try { p.pc.close(); } catch {} this.peers.delete(id); }
      ui.removeRemote(id);
    },

    syncMembers() {
      const ids = new Set(others().map((m) => m.id));
      for (const id of [...this.peers.keys()]) if (!ids.has(id)) this.close(id);
      if (!inRoom()) { for (const id of [...this.peers.keys()]) this.close(id); return; }
      if (this.stream) for (const id of ids) this.ensure(id);
    },

    onSignal(fromId, fromName, data) {
      this.queue = this.queue.then(() => this.handle(fromId, fromName, data)).catch((e) => console.warn('[Side by Side] signal', e));
    },

    async handle(fromId, fromName, data) {
      if (!data) return;
      if (data.kind === 'hello') {
        // The other page reloaded: start fresh with it.
        this.close(fromId);
        if (this.stream) { this.ensure(fromId); this.broadcastMediaState(); }
        return;
      }
      if (data.kind === 'media-state') { ui.remoteMediaState(fromId, data); return; }
      const p = this.ensure(fromId);
      const pc = p.pc;
      if (data.description) {
        const d = data.description;
        const collision = d.type === 'offer' && (p.makingOffer || pc.signalingState !== 'stable');
        p.ignoreOffer = !p.polite && collision;
        if (p.ignoreOffer) return;
        await pc.setRemoteDescription(d);
        if (d.type === 'offer') {
          await pc.setLocalDescription();
          this.signal(fromId, { description: pc.localDescription.toJSON() });
        }
      } else if (data.candidate) {
        try { await pc.addIceCandidate(data.candidate); }
        catch (e) { if (!p.ignoreOffer) console.warn('[Side by Side] ICE', e); }
      }
    },
  };

  // =====================================================================
  //  Floating UI
  // =====================================================================
  const ui = (() => {
    const I = {
      cam: '<path d="m16 13 5.2 3.5a.5.5 0 0 0 .8-.4V7.9a.5.5 0 0 0-.8-.4L16 11"/><rect x="2" y="6" width="14" height="12" rx="2"/>',
      camOff: '<path d="M10.7 5H14a2 2 0 0 1 2 2v3.3l1 1L22 8v8"/><path d="M16 16a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h2"/><path d="m2 2 20 20"/>',
      mic: '<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><path d="M12 19v3"/>',
      micOff: '<path d="m2 2 20 20"/><path d="M18.9 13.2A7 7 0 0 0 19 12v-2"/><path d="M5 10v2a7 7 0 0 0 12 5"/><path d="M15 9.3V5a3 3 0 0 0-5.7-1.3"/><path d="M9 9v3a3 3 0 0 0 5.1 2.1"/><path d="M12 19v3"/>',
      smile: '<circle cx="12" cy="12" r="10"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><path d="M9 9h.01M15 9h.01"/>',
      hang: '<path d="M10.7 13.3a16 16 0 0 0 3.4 2.6l1.3-1.3a2 2 0 0 1 2.1-.4c.8.3 1.7.5 2.6.6a2 2 0 0 1 1.7 2v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3 19.5 19.5 0 0 1-6-6 19.8 19.8 0 0 1-3-8.7A2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.3 1.8.6 2.6a2 2 0 0 1-.4 2.1L8 9.7"/><path d="m22 2-20 20"/>',
      min: '<path d="m18 15-6-6-6 6"/>',
      play: '<path d="m6 3 14 9-14 9V3z"/>',
      pause: '<rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/>',
    };
    const svg = (name, size = 18) =>
      `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${I[name]}</svg>`;

    const LOGO = `<svg width="20" height="11" viewBox="136 322 752 380" aria-hidden="true">
      <rect x="136" y="322" width="392" height="380" rx="96" fill="#fff" fill-opacity=".5"/>
      <rect x="496" y="322" width="392" height="380" rx="96" fill="#fff"/>
      <path d="M440 420 Q440 384 471 402 L626 492 Q656 512 626 532 L471 622 Q440 640 440 604 Z" fill="#FF3D81"/></svg>`;
    const host = document.createElement('div');
    host.id = 'sbs-host';
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `
<style>
  :host { all: initial; }
  * { box-sizing: border-box; }
  .layer { position: fixed; inset: 0; pointer-events: none; z-index: 2147483647;
    font: 500 13px/1.35 -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, sans-serif; color: #fff;
    -webkit-font-smoothing: antialiased; }
  .glass { background: rgba(22, 18, 30, .72); backdrop-filter: blur(20px) saturate(170%); -webkit-backdrop-filter: blur(20px) saturate(170%);
    border: 1px solid rgba(255,255,255,.09); box-shadow: 0 10px 40px rgba(0,0,0,.45), inset 0 1px 0 rgba(255,255,255,.06); }

  /* ---------- Dock ---------- */
  .dock { position: absolute; top: var(--top, 16px); right: 16px; pointer-events: auto; display: flex; align-items: center; gap: 10px;
    padding: 6px 6px 6px 8px; border-radius: 999px; transition: opacity .25s, transform .25s; opacity: .92; }
  .dock:hover { opacity: 1; }
  .dock[hidden] { display: none; }
  .logo { width: 30px; height: 30px; border-radius: 50%; display: grid; place-items: center; flex: none; position: relative; cursor: pointer;
    background: linear-gradient(135deg, #ff8a4c, #ff3d81 55%, #7b5cff); font-weight: 800; font-size: 15px; letter-spacing: -.02em;
    box-shadow: 0 0 0 2px rgba(255,255,255,.08), 0 4px 14px rgba(255,61,129,.45); }
  .logo .live { position: absolute; right: -1px; bottom: -1px; width: 10px; height: 10px; border-radius: 50%; background: #ff5c5c; border: 2px solid #1a1522; }
  .logo .live.on { background: #3ddc84; }
  .info { display: flex; flex-direction: column; min-width: 0; }
  .info .t { font-weight: 700; font-size: 13px; white-space: nowrap; }
  .info .s { font-size: 11px; color: rgba(255,255,255,.6); white-space: nowrap; display: flex; align-items: center; gap: 4px; }
  .avatars { display: flex; }
  .av { width: 26px; height: 26px; border-radius: 50%; display: grid; place-items: center; font-size: 11px; font-weight: 700; color: #fff;
    border: 2px solid #1d1726; margin-left: -8px; }
  .av:first-child { margin-left: 0; }
  .sep { width: 1px; height: 22px; background: rgba(255,255,255,.12); }
  .btn { all: unset; width: 34px; height: 34px; border-radius: 50%; display: grid; place-items: center; cursor: pointer; color: #fff;
    background: rgba(255,255,255,.08); transition: background .15s, transform .1s; }
  .btn:hover { background: rgba(255,255,255,.16); }
  .btn:active { transform: scale(.92); }
  .btn.on { background: #fff; color: #17121f; }
  .btn.danger { background: #ff4d5e; }
  .btn.danger:hover { background: #ff6574; }
  .btn.off { background: rgba(255,77,94,.22); color: #ff8a95; }
  .btn[hidden] { display: none; }
  .collapsed .info, .collapsed .avatars, .collapsed .sep, .collapsed .btn { display: none; }
  .collapsed { padding: 4px; }

  .reacts { position: absolute; top: calc(100% + 8px); right: 0; display: flex; gap: 2px; padding: 6px; border-radius: 999px;
    transform-origin: top right; transition: transform .18s, opacity .18s; }
  .reacts.closed { transform: scale(.8); opacity: 0; pointer-events: none; }
  .reacts button { all: unset; cursor: pointer; font-size: 22px; width: 38px; height: 38px; display: grid; place-items: center; border-radius: 50%; transition: transform .12s, background .12s; }
  .reacts button:hover { transform: scale(1.25) translateY(-2px); background: rgba(255,255,255,.08); }

  /* ---------- Toasts ---------- */
  .toasts { position: absolute; top: calc(var(--top, 16px) + 58px); right: 16px; display: flex; flex-direction: column; align-items: flex-end; gap: 8px; }
  .toast { padding: 9px 14px; border-radius: 14px; max-width: 320px; animation: tin .28s cubic-bezier(.2,.9,.3,1.2); color: rgba(255,255,255,.88); }
  .toast b { color: #fff; }
  .toast.out { animation: tout .25s ease-in forwards; }
  @keyframes tin { from { opacity: 0; transform: translateY(-8px) scale(.96); } }
  @keyframes tout { to { opacity: 0; transform: translateX(16px); } }

  /* ---------- "is watching something else" card ---------- */
  .card { position: absolute; top: calc(var(--top, 16px) + 4px); left: 50%; transform: translateX(-50%); pointer-events: auto;
    display: flex; align-items: center; gap: 14px; padding: 12px 12px 12px 18px; border-radius: 18px; max-width: min(560px, 90vw);
    animation: tin .3s cubic-bezier(.2,.9,.3,1.2); }
  .card[hidden] { display: none; }
  .card .k { font-size: 11px; color: rgba(255,255,255,.6); text-transform: uppercase; letter-spacing: .06em; font-weight: 700; }
  .card .v { font-weight: 700; font-size: 14px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 340px; }
  .go { all: unset; cursor: pointer; padding: 10px 16px; border-radius: 12px; font-weight: 700; white-space: nowrap;
    background: linear-gradient(135deg, #ff8a4c, #ff3d81); box-shadow: 0 6px 18px rgba(255,61,129,.4); }
  .go:hover { filter: brightness(1.1); }
  .x { all: unset; cursor: pointer; color: rgba(255,255,255,.5); padding: 4px 6px; font-size: 18px; }

  /* ---------- Burbujas de video ---------- */
  .stage { position: absolute; right: 16px; bottom: 96px; display: flex; flex-direction: column; align-items: flex-end; gap: 10px; pointer-events: auto; touch-action: none; }
  .bubble { position: relative; width: 220px; aspect-ratio: 4 / 3; border-radius: 20px; overflow: hidden; background: #1a1522; cursor: grab;
    box-shadow: 0 12px 40px rgba(0,0,0,.55), 0 0 0 1.5px rgba(255,255,255,.12); animation: pop .35s cubic-bezier(.2,.9,.3,1.3); }
  .bubble.self { width: 140px; }
  .bubble video { width: 100%; height: 100%; object-fit: cover; display: block; background: #000; }
  .bubble.self video { transform: scaleX(-1); }
  .bubble .name { position: absolute; left: 8px; bottom: 8px; padding: 3px 8px; border-radius: 999px; font-size: 11px; font-weight: 700;
    background: rgba(0,0,0,.5); backdrop-filter: blur(8px); display: flex; align-items: center; gap: 4px; }
  .bubble .camoff { position: absolute; inset: 0; display: none; place-items: center; background: linear-gradient(160deg, #2a2135, #16121d); }
  .bubble.nocam .camoff { display: grid; }
  .bubble .camoff .av { width: 56px; height: 56px; font-size: 22px; margin: 0; border: 0; }
  .bubble .tap { position: absolute; inset: 0; display: none; place-items: center; background: rgba(0,0,0,.55); font-weight: 700; cursor: pointer; }
  .bubble.blocked .tap { display: grid; }
  .bubble.speaking { box-shadow: 0 12px 40px rgba(0,0,0,.55), 0 0 0 3px #3ddc84; }
  @keyframes pop { from { opacity: 0; transform: scale(.7); } }

  /* ---------- Reacciones ---------- */
  .burst { position: absolute; bottom: 120px; font-size: 48px; animation: fly 2.4s cubic-bezier(.2,.7,.4,1) forwards; text-align: center;
    filter: drop-shadow(0 4px 10px rgba(0,0,0,.4)); }
  .burst small { display: block; font: 700 11px/1 -apple-system, sans-serif; color: #fff; margin-top: 2px; text-shadow: 0 1px 4px #000; }
  @keyframes fly { 0% { opacity: 0; transform: translateY(0) scale(.4) rotate(-10deg); } 12% { opacity: 1; transform: translateY(-30px) scale(1.15) rotate(6deg); }
    100% { opacity: 0; transform: translateY(-300px) scale(1) rotate(-4deg); } }
</style>
<div class="layer">
  <div class="dock glass" hidden>
    <div class="logo" title="Side by Side — click to minimise">${LOGO}<span class="live"></span></div>
    <div class="info"><span class="t"></span><span class="s"></span></div>
    <div class="avatars"></div>
    <span class="sep"></span>
    <button class="btn" data-a="call" title="Turn on camera and mic">${svg('cam')}</button>
    <button class="btn" data-a="mic" title="Microphone" hidden>${svg('mic')}</button>
    <button class="btn" data-a="cam" title="Camera" hidden>${svg('cam')}</button>
    <button class="btn danger" data-a="hang" title="Turn off camera and mic" hidden>${svg('hang')}</button>
    <button class="btn" data-a="react" title="Reacciones">${svg('smile')}</button>
    <div class="reacts glass closed">
      ${['❤️', '😂', '😱', '😭', '🔥', '👏', '🍿'].map((e) => `<button data-e="${e}">${e}</button>`).join('')}
    </div>
  </div>
  <div class="toasts"></div>
  <div class="card glass" hidden>
    <div style="min-width:0"><div class="k"></div><div class="v"></div></div>
    <button class="go">Go to video</button><button class="x" title="Close">×</button>
  </div>
  <div class="stage"></div>
</div>`;

    const $ = (s) => root.querySelector(s);
    const layer = $('.layer'), dock = $('.dock'), toasts = $('.toasts'), card = $('.card'), stage = $('.stage'), reacts = $('.reacts');
    const btn = (a) => root.querySelector(`[data-a="${a}"]`);
    let collapsed = false;
    let cardUrl = null;
    const remotes = new Map(); // peerId -> { el, video, stream, meter }
    let selfEl = null;

    function color(name) {
      let h = 0;
      for (const c of String(name)) h = (h * 31 + c.charCodeAt(0)) % 360;
      return `linear-gradient(135deg, hsl(${h} 80% 60%), hsl(${(h + 40) % 360} 75% 48%))`;
    }
    const initials = (n) => String(n || '?').trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
    const nameOf = (id) => (status.members || []).find((m) => m.id === id)?.name || 'Guest';

    $('.logo').addEventListener('click', () => { collapsed = !collapsed; dock.classList.toggle('collapsed', collapsed); });
    btn('call').addEventListener('click', () => call.start());
    btn('hang').addEventListener('click', () => call.stop());
    btn('mic').addEventListener('click', () => call.toggleMic());
    btn('cam').addEventListener('click', () => call.toggleCam());
    btn('react').addEventListener('click', () => reacts.classList.toggle('closed'));
    reacts.querySelectorAll('button').forEach((b) =>
      b.addEventListener('click', () => {
        post({ type: 'reaction', emoji: b.dataset.e });
        reaction(b.dataset.e, 'You');
      })
    );
    $('.go').addEventListener('click', () => { if (cardUrl) location.href = cardUrl; });
    $('.x').addEventListener('click', hideMediaCard);

    // Drag the video bubbles around
    (() => {
      let drag = null;
      stage.addEventListener('pointerdown', (e) => {
        if (e.target.closest('.tap')) return;
        const r = stage.getBoundingClientRect();
        drag = { dx: e.clientX - r.right, dy: e.clientY - r.bottom };
        stage.setPointerCapture(e.pointerId);
        stage.style.cursor = 'grabbing';
      });
      stage.addEventListener('pointermove', (e) => {
        if (!drag) return;
        const right = Math.max(8, Math.min(innerWidth - 150, innerWidth - (e.clientX - drag.dx)));
        const bottom = Math.max(8, Math.min(innerHeight - 120, innerHeight - (e.clientY - drag.dy)));
        stage.style.right = right + 'px';
        stage.style.bottom = bottom + 'px';
      });
      stage.addEventListener('pointerup', () => { drag = null; stage.style.cursor = ''; });
    })();

    function mount() {
      // In fullscreen only the fullscreen element is visible, so move the UI inside it.
      const parent = document.fullscreenElement || document.body;
      if (parent && host.parentNode !== parent) {
        parent.appendChild(host);
        // Moving a <video> in the DOM pauses it: resume.
        root.querySelectorAll('.bubble video').forEach((v) => v.play().catch(() => {}));
      }
      const ytBar = SITE === 'youtube' && !document.fullscreenElement;
      layer.style.setProperty('--top', ytBar ? '68px' : '16px');
    }
    document.addEventListener('fullscreenchange', mount);
    setInterval(mount, 1500);

    function render() {
      mount();
      dock.hidden = !status.room;
      if (!status.room) return;
      $('.live').classList.toggle('on', status.connected);
      const n = others().length;
      $('.t').textContent = status.connected ? (n ? `Side by Side · ${status.room}` : `Room ${status.room}`) : 'Reconnecting…';
      const s = $('.s');
      if (!status.connected) s.textContent = 'offline';
      else if (!n) s.textContent = 'waiting for someone…';
      else if (!video) s.textContent = 'open a video';
      else if (site.isAd()) s.textContent = 'ad playing';
      else s.innerHTML = `${svg(video.paused ? 'pause' : 'play', 10)} in sync · ${fmt(video.currentTime)}`;

      const av = $('.avatars');
      const members = status.members || [];
      const key = members.map((m) => m.id + m.name).join('|');
      if (av.dataset.key !== key) {
        av.dataset.key = key;
        av.innerHTML = members.map((m) => `<div class="av" title="${esc(m.name)}${m.host ? ' · host' : ''}" style="background:${color(m.name)}">${esc(initials(m.name))}</div>`).join('');
      }

      const inCall = !!call.stream;
      btn('call').hidden = inCall;
      for (const a of ['mic', 'cam', 'hang']) btn(a).hidden = !inCall;
      btn('mic').innerHTML = svg(call.micOn ? 'mic' : 'micOff');
      btn('mic').classList.toggle('off', !call.micOn);
      btn('cam').innerHTML = svg(call.camOn ? 'cam' : 'camOff');
      btn('cam').classList.toggle('off', !call.camOn);
      if (selfEl) selfEl.classList.toggle('nocam', !call.camOn);
    }

    function toast(html, isHtml = false) {
      mount();
      const el = document.createElement('div');
      el.className = 'toast glass';
      if (isHtml) el.innerHTML = html; else el.textContent = html;
      toasts.appendChild(el);
      while (toasts.children.length > 3) toasts.firstChild.remove();
      setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 260); }, 3200);
    }

    function reaction(emoji, from) {
      mount();
      const el = document.createElement('div');
      el.className = 'burst';
      el.style.right = (stage.getBoundingClientRect().width ? innerWidth - stage.getBoundingClientRect().left + 24 : 60) + Math.random() * 120 + 'px';
      el.textContent = emoji;
      const s = document.createElement('small');
      s.textContent = from;
      el.appendChild(s);
      layer.appendChild(el);
      setTimeout(() => el.remove(), 2500);
      reacts.classList.add('closed');
    }

    function mediaCard(from, media) {
      cardUrl = media.url;
      $('.card .k').textContent = `${from} is watching`;
      $('.card .v').textContent = media.title || media.url;
      card.hidden = false;
    }
    function hideMediaCard() { card.hidden = true; cardUrl = null; }

    function makeBubble(name, isSelf) {
      const el = document.createElement('div');
      el.className = 'bubble' + (isSelf ? ' self' : '');
      el.innerHTML = `<video autoplay playsinline ${isSelf ? 'muted' : ''}></video>
        <div class="camoff"><div class="av" style="background:${color(name)}">${esc(initials(name))}</div></div>
        <div class="name"><span class="mi"></span>${esc(isSelf ? 'You' : name)}</div>
        <div class="tap">🔊 Click to hear</div>`;
      el.querySelector('.tap').addEventListener('click', () => {
        const v = el.querySelector('video');
        v.muted = false; v.play(); el.classList.remove('blocked');
      });
      return el;
    }

    function play(el, v) {
      v.play().catch(() => {
        // The browser blocked audio: play muted and ask for a click.
        v.muted = true; v.play().catch(() => {});
        if (!el.classList.contains('self')) el.classList.add('blocked');
      });
    }

    function setSelf(stream) {
      if (selfEl) { selfEl.remove(); selfEl = null; }
      if (!stream) return;
      selfEl = makeBubble('You', true);
      const v = selfEl.querySelector('video');
      v.srcObject = stream;
      stage.appendChild(selfEl);
      play(selfEl, v);
    }

    function setRemote(id, stream) {
      let r = remotes.get(id);
      if (!r) {
        const el = makeBubble(nameOf(id), false);
        stage.prepend(el);
        r = { el, video: el.querySelector('video') };
        remotes.set(id, r);
      }
      if (r.stream !== stream) {
        r.stream = stream;
        r.video.srcObject = stream;
        stream.addEventListener('removetrack', () => { if (!stream.getTracks().length) removeRemote(id); });
        speakingMeter(r, stream);
      }
      play(r.el, r.video);
    }

    function removeRemote(id) {
      const r = remotes.get(id);
      if (!r) return;
      r.stopMeter?.();
      r.el.remove();
      remotes.delete(id);
    }

    function remoteMediaState(id, { mic, cam }) {
      const r = remotes.get(id);
      if (!r) return;
      r.el.classList.toggle('nocam', cam === false);
      r.el.querySelector('.mi').innerHTML = mic === false ? svg('micOff', 11) : '';
    }

    // Green ring while the other person is talking.
    function speakingMeter(r, stream) {
      r.stopMeter?.();
      if (!stream.getAudioTracks().length) {
        stream.addEventListener('addtrack', () => speakingMeter(r, stream), { once: true });
        return;
      }
      try {
        const ctx = new AudioContext();
        const src = ctx.createMediaStreamSource(stream);
        const an = ctx.createAnalyser();
        an.fftSize = 512;
        src.connect(an);
        const buf = new Uint8Array(an.frequencyBinCount);
        const id = setInterval(() => {
          an.getByteFrequencyData(buf);
          const avg = buf.reduce((a, b) => a + b, 0) / buf.length;
          r.el.classList.toggle('speaking', avg > 18);
        }, 150);
        r.stopMeter = () => { clearInterval(id); ctx.close(); };
      } catch {}
    }

    return { render, toast, reaction, mediaCard, hideMediaCard, setSelf, setRemote, removeRemote, remoteMediaState };
  })();

  // Safari doesn't support "world": "MAIN" in the manifest: if the Netflix helper doesn't answer, inject it.
  if (SITE === 'netflix') {
    netflixCommand('noop').then((ok) => {
      if (ok !== false) return;
      const s = document.createElement('script');
      s.src = chrome.runtime.getURL('netflix-main.js');
      s.onload = () => s.remove();
      (document.head || document.documentElement).appendChild(s);
    });
  }

  connectPort();
  setInterval(tick, 1000);
  tick();
})();
