// Side by Side — runs inside the video tab (YouTube, Netflix, Prime Video, Disney+, Max, Apple TV+, Vimeo).
// 1) Syncs play, pause, position and speed.  2) Built-in video call (WebRTC).  3) Floating UI with chat.
(() => {
  if (window.__sbsLoaded) return;
  window.__sbsLoaded = true;

  const t = (key, ...subs) => chrome.i18n.getMessage(key, subs.map(String)) || key;
  const JOIN_PAGE = 'https://pacocuevasg.github.io/side-by-side/join.html';

  // ---------------------------------------------------------------------
  //  On the project website the script only acts as a bridge, so the
  //  join page can tell the extension which room to enter.
  // ---------------------------------------------------------------------
  if (location.hostname === 'pacocuevasg.github.io') {
    document.documentElement.dataset.sbsInstalled = chrome.runtime.getManifest().version;
    const hello = () => chrome.storage.local.get(['name', 'room']).then((s) =>
      window.postMessage({ source: 'sbs-ext', type: 'hello', name: s.name || '', room: s.room || '' }, location.origin));
    window.addEventListener('message', (e) => {
      if (e.source !== window || !e.data || e.data.source !== 'sbs-page') return;
      if (e.data.type === 'hello') hello();
      if (e.data.type === 'join' && /^[A-Z0-9]{4,12}$/i.test(e.data.room || '')) {
        const p = chrome.runtime.connect({ name: 'sbs-content' });
        p.postMessage({ type: 'join', room: String(e.data.room).toUpperCase(), name: String(e.data.name || '').slice(0, 30) });
        setTimeout(() => window.postMessage({ source: 'sbs-ext', type: 'joined', room: e.data.room }, location.origin), 300);
      }
    });
    hello();
    return;
  }

  const HOST = location.hostname;
  const SITE =
    HOST.includes('netflix.com') ? 'netflix' :
    HOST.includes('youtube.com') ? 'youtube' :
    HOST.includes('disneyplus.com') ? 'disney' :
    HOST.includes('max.com') ? 'max' :
    HOST.includes('tv.apple.com') ? 'appletv' :
    HOST.includes('vimeo.com') ? 'vimeo' : 'prime';
  const SITE_NAME = { netflix: 'Netflix', youtube: 'YouTube', disney: 'Disney+', max: 'Max', appletv: 'Apple TV+', vimeo: 'Vimeo', prime: 'Prime Video' }[SITE];
  const CAN_RATE = SITE !== 'netflix'; // Netflix errors out if the speed is changed from outside its player
  const SEEK_TOLERANCE = 0.75;   // seconds, for explicit actions
  const DRIFT_TOLERANCE = 1.5;   // seconds, for the host's heartbeat
  const HEARTBEAT_MS = 4000;
  const EXPECT_MS = 2500;        // window to recognise events we caused ourselves
  const WAIT_MS = 1200;          // buffering longer than this pauses everyone

  let port = null;
  let video = null;
  let currentMediaId = null;
  let expected = null;           // { time, paused, rate, until }: what we just applied because of a remote command
  let lastLocalAction = 0;
  let pendingRemote = null;
  let wasAd = false;
  let waitingMe = false;         // I'm buffering and asked the others to wait
  let waitTimer = null;
  let countdownUntil = 0;
  let status = { connected: false, room: '', host: false, members: [], you: null };
  let gotStatus = false;
  let reqCounter = 0;
  let ICE = [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }];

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
  const nameOf = (id) => (status.members || []).find((m) => m.id === id)?.name || t('guest');

  let helloSent = false;
  let autoRejoined = false;
  function onBackgroundMessage(msg) {
    switch (msg.type) {
      case 'status': {
        const wasIn = inRoom();
        status = msg.status;
        if (!gotStatus) { gotStatus = true; checkInviteHash(); }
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
      case 'ice':
        ICE = msg.iceServers;
        break;
      case 'remote-state':
        msg.receivedAt = Date.now();
        applyRemote(msg);
        break;
      case 'state-request':
        if (video && !site.isAd()) sendState('sync');
        break;
      case 'countdown':
        runCountdown(msg);
        break;
      case 'chat':
        ui.chatMessage(msg.from, msg.text, false);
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

  // A link like https://www.youtube.com/watch?v=…#sbs=ABC123 offers to join that room.
  function checkInviteHash() {
    const m = location.hash.match(/sbs=([A-Z0-9]{4,12})/i);
    if (!m) return;
    const code = m[1].toUpperCase();
    history.replaceState(null, '', location.href.replace(/#.*$/, ''));
    if (status.room === code) return;
    chrome.storage.local.get('name').then((s) => ui.joinCard(code, s.name || ''));
  }

  // =====================================================================
  //  Per-site adapter
  // =====================================================================
  // Some players (Apple TV+) keep the <video> inside shadow roots.
  function deepVideos(root, out = []) {
    out.push(...root.querySelectorAll('video'));
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    for (let n = walker.currentNode; n; n = walker.nextNode()) {
      if (n.shadowRoot && n.id !== 'sbs-host') deepVideos(n.shadowRoot, out);
    }
    return out;
  }
  const biggest = (vids) => {
    vids = vids.filter((v) => (v.readyState > 0 || v.currentSrc) && !v.closest?.('#sbs-host'));
    if (!vids.length) return null;
    return vids.sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0];
  };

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
      if (SITE === 'vimeo') {
        const m = location.pathname.match(/\/(?:video\/)?(\d{5,})/);
        return m ? 'vm:' + m[1] : null;
      }
      return null; // Other services: the URL doesn't reliably identify the episode, so don't compare
    },
    media() {
      const id = this.mediaId();
      let url = location.href.replace(/#.*$/, ''), title = document.title;
      if (SITE === 'youtube' && id) {
        url = 'https://www.youtube.com/watch?v=' + id.slice(3);
        title = document.title.replace(/^\(\d+\)\s*/, '').replace(/\s*-\s*YouTube$/, '');
      } else if (SITE === 'netflix') {
        title = document.title.replace(/\s*-?\s*Netflix$/, '') || 'Netflix';
      }
      return { id, url, title: title || SITE_NAME, site: SITE };
    },
    findVideo() {
      if (SITE === 'youtube') {
        if (!this.mediaId()) return null; // the home page has hover previews that don't count
        return document.querySelector('#movie_player video.html5-main-video') || document.querySelector('#movie_player video');
      }
      if (SITE === 'netflix' || SITE === 'prime') return biggest([...document.querySelectorAll('video')]);
      // Generic services: keep the video we have while it's alive, scanning everything is costly.
      if (video && video.isConnected && video.readyState > 0) return video;
      return biggest(deepVideos(document));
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

  function sendState(reason, extra = {}) {
    if (!video || !inRoom()) return;
    post({ type: 'state', paused: video.paused, time: video.currentTime, rate: video.playbackRate, reason, media: site.media(), ...extra });
  }

  function onLocalEvent(reason) {
    if (!inRoom() || site.isAd()) return;
    if (Date.now() < countdownUntil) return; // the countdown drives the player
    // Ignore only the events that match what we just applied (not the person's own actions).
    if (expected && Date.now() < expected.until) {
      if (reason === 'seek' && expected.time != null && Math.abs(video.currentTime - expected.time) < 0.75) return;
      if ((reason === 'play' || reason === 'pause') && video.paused === expected.paused) return;
      if (reason === 'rate' && expected.rate != null && Math.abs(video.playbackRate - expected.rate) < 0.01) return;
    }
    if (reason === 'rate' && !CAN_RATE) return;
    lastLocalAction = Date.now();
    sendState(reason);
    ui.render();
  }

  // Wait for everyone: if my video stalls for a while, the others pause until it loads.
  function onWaiting() {
    if (!inRoom() || site.isAd() || video.paused || waitingMe) return;
    clearTimeout(waitTimer);
    waitTimer = setTimeout(() => {
      if (!video || video.paused || video.readyState >= 3 || !inRoom()) return;
      waitingMe = true;
      sendState('wait', { paused: true });
    }, WAIT_MS);
  }
  function onPlaying() {
    clearTimeout(waitTimer);
    if (!waitingMe) return;
    waitingMe = false;
    lastLocalAction = Date.now();
    sendState('resume');
  }

  const listeners = [
    ['play', () => onLocalEvent('play')],
    ['pause', () => onLocalEvent('pause')],
    ['seeked', () => onLocalEvent('seek')],
    ['ratechange', () => onLocalEvent('rate')],
    ['waiting', onWaiting],
    ['playing', onPlaying],
  ];

  // Tell the others what I'm watching and ask for their state so I can line up.
  function announceMedia() {
    if (!video) return;
    sendState('media');
    post({ type: 'state-request' });
  }

  function tick() {
    // These services are single-page apps: the video element appears and changes on its own.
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
    if (ad && !wasAd && inRoom()) ui.toast(t('adPlaying'));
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
  async function doSeek(time) {
    if (SITE === 'netflix') { await netflixCommand('seek', time); return; } // never touch currentTime on Netflix
    video.currentTime = time;
  }
  async function doPlay() {
    if (SITE === 'netflix' && (await netflixCommand('play'))) return;
    video.play().catch(() => ui.toast(t('pressPlayOnce')));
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
    if (Date.now() < countdownUntil) return;
    const isHeartbeat = s.reason === 'heartbeat';
    if (isHeartbeat && Date.now() - lastLocalAction < 2500) return;
    if (isHeartbeat && waitingMe) return;

    const rate = CAN_RATE && s.rate > 0 ? s.rate : video.playbackRate;
    const elapsed = s.elapsed + (Date.now() - s.receivedAt);
    const target = s.paused ? s.time : s.time + (elapsed / 1000) * rate;
    const diff = Math.abs(video.currentTime - target);

    const willSeek = diff > (isHeartbeat ? DRIFT_TOLERANCE : SEEK_TOLERANCE);
    const willRate = CAN_RATE && Math.abs(video.playbackRate - rate) > 0.01;
    expected = { time: willSeek ? target : null, paused: s.paused, rate: willRate ? rate : null, until: Date.now() + EXPECT_MS };
    if (willRate) video.playbackRate = rate;
    if (willSeek) await doSeek(target);
    if (s.paused && !video.paused) await doPause();
    else if (!s.paused && video.paused) await doPlay();
    expected.until = Date.now() + EXPECT_MS;

    if (s.reason === 'wait') {
      ui.toast(t('waitingFor', `<b>${esc(s.from)}</b>`), true);
    } else if (!isHeartbeat) {
      const label = {
        play: t('actPlay'), pause: t('actPause'), seek: t('actSeek', fmt(target)),
        sync: t('actSync'), rate: t('actRate', +rate.toFixed(2)),
      }[s.reason];
      if (label) ui.toast(`<b>${esc(s.from)}</b> ${esc(label)}`, true);
    }
    ui.render();
  }

  // 3, 2, 1… everyone pauses at the same spot and starts at the same moment (server clock).
  async function runCountdown({ atLocal, time, from }) {
    if (!video) return;
    countdownUntil = atLocal + 600;
    expected = { time, paused: true, rate: null, until: atLocal + EXPECT_MS };
    if (!video.paused) await doPause();
    if (typeof time === 'number' && Math.abs(video.currentTime - time) > 0.3) await doSeek(time);
    if (from) ui.toast(t('countdownBy', `<b>${esc(from)}</b>`), true);
    ui.countdown(atLocal, async () => {
      expected = { time: null, paused: false, rate: null, until: Date.now() + EXPECT_MS };
      await doPlay();
      ui.render();
    });
  }

  setInterval(() => {
    if (status.host && video && !video.paused && !waitingMe && inRoom() && !site.isAd() && Date.now() > countdownUntil) {
      sendState('heartbeat');
    }
  }, HEARTBEAT_MS);

  function inviteLink() {
    const u = new URL(JOIN_PAGE);
    const params = new URLSearchParams({ r: status.room });
    if (video) params.set('v', site.media().url);
    u.hash = params.toString();
    return u.toString();
  }

  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch {}
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }

  function fmt(sec) {
    sec = Math.max(0, Math.floor(sec));
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0');
  }
  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  }

  // =====================================================================
  //  Video call (WebRTC, "perfect negotiation")
  // =====================================================================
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
        ui.toast(e.name === 'NotAllowedError' ? t('camDenied') : t('camError'));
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
      this.stream.getTracks().forEach((tr) => tr.stop());
      this.stream = null;
      sessionStorage.removeItem('sbs-call');
      ui.setSelf(null);
      ui.render();
    },

    toggleMic() {
      if (!this.stream) return;
      this.micOn = !this.micOn;
      this.stream.getAudioTracks().forEach((tr) => (tr.enabled = this.micOn));
      this.broadcastMediaState(); ui.render();
    },
    toggleCam() {
      if (!this.stream) return;
      this.camOn = !this.camOn;
      this.stream.getVideoTracks().forEach((tr) => (tr.enabled = this.camOn));
      this.broadcastMediaState(); ui.render();
    },
    broadcastMediaState() {
      this.signal(undefined, { kind: 'media-state', mic: this.micOn, cam: this.camOn });
    },

    addTracks(p) {
      if (!this.stream) return;
      const sent = new Set(p.pc.getSenders().map((s) => s.track));
      for (const tr of this.stream.getTracks()) if (!sent.has(tr)) p.pc.addTrack(tr, this.stream);
    },

    ensure(id) {
      let p = this.peers.get(id);
      if (p) return p;
      const pc = new RTCPeerConnection({ iceServers: ICE });
      p = { pc, id, polite: String(status.you) > String(id), makingOffer: false, ignoreOffer: false };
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
      chat: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/>',
      link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7.1-7.1l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7.1 7.1l1.7-1.7"/>',
      timer: '<path d="M10 2h4"/><path d="M12 14l3-3"/><circle cx="12" cy="14" r="8"/>',
      send: '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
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
  .dock { position: absolute; top: var(--top, 16px); right: 16px; pointer-events: auto; display: flex; align-items: center; gap: 8px;
    padding: 6px 6px 6px 8px; border-radius: 999px; transition: opacity .25s, transform .25s; opacity: .92; }
  .dock:hover { opacity: 1; }
  .dock[hidden] { display: none; }
  .logo { width: 30px; height: 30px; border-radius: 50%; display: grid; place-items: center; flex: none; position: relative; cursor: pointer;
    background: linear-gradient(135deg, #ff8a4c, #ff3d81 55%, #7b5cff); font-weight: 800; font-size: 15px; letter-spacing: -.02em;
    box-shadow: 0 0 0 2px rgba(255,255,255,.08), 0 4px 14px rgba(255,61,129,.45); }
  .logo .live { position: absolute; right: -1px; bottom: -1px; width: 10px; height: 10px; border-radius: 50%; background: #ff5c5c; border: 2px solid #1a1522; }
  .logo .live.on { background: #3ddc84; }
  .info { display: flex; flex-direction: column; min-width: 0; margin-right: 2px; }
  .info .t { font-weight: 700; font-size: 13px; white-space: nowrap; }
  .info .s { font-size: 11px; color: rgba(255,255,255,.6); white-space: nowrap; display: flex; align-items: center; gap: 4px; }
  .avatars { display: flex; }
  .av { width: 26px; height: 26px; border-radius: 50%; display: grid; place-items: center; font-size: 11px; font-weight: 700; color: #fff;
    border: 2px solid #1d1726; margin-left: -8px; }
  .av:first-child { margin-left: 0; }
  .sep { width: 1px; height: 22px; background: rgba(255,255,255,.12); }
  .btn { all: unset; position: relative; width: 34px; height: 34px; border-radius: 50%; display: grid; place-items: center; cursor: pointer; color: #fff;
    background: rgba(255,255,255,.08); transition: background .15s, transform .1s; }
  .btn:hover { background: rgba(255,255,255,.16); }
  .btn:active { transform: scale(.92); }
  .btn.on { background: #fff; color: #17121f; }
  .btn.danger { background: #ff4d5e; }
  .btn.danger:hover { background: #ff6574; }
  .btn.off { background: rgba(255,77,94,.22); color: #ff8a95; }
  .btn[hidden] { display: none; }
  .badge { position: absolute; top: -3px; right: -3px; min-width: 17px; height: 17px; padding: 0 4px; border-radius: 999px; background: #ff3d81;
    font-size: 10px; font-weight: 800; display: grid; place-items: center; border: 2px solid #1d1726; }
  .badge[hidden] { display: none; }
  .collapsed .info, .collapsed .avatars, .collapsed .sep, .collapsed .btn { display: none; }
  .collapsed { padding: 4px; }

  .pop { position: absolute; top: calc(100% + 8px); right: 0; transform-origin: top right; transition: transform .18s, opacity .18s; }
  .pop.closed { transform: scale(.85); opacity: 0; pointer-events: none; visibility: hidden; }
  .reacts { display: flex; gap: 2px; padding: 6px; border-radius: 999px; }
  .reacts button { all: unset; cursor: pointer; font-size: 22px; width: 38px; height: 38px; display: grid; place-items: center; border-radius: 50%; transition: transform .12s, background .12s; }
  .reacts button:hover { transform: scale(1.25) translateY(-2px); background: rgba(255,255,255,.08); }

  /* ---------- Chat ---------- */
  .chat { width: 300px; border-radius: 20px; display: flex; flex-direction: column; overflow: hidden; }
  .msgs { max-height: 300px; min-height: 90px; overflow-y: auto; padding: 12px 12px 4px; display: flex; flex-direction: column; gap: 6px; }
  .msgs .empty { margin: auto; color: rgba(255,255,255,.5); }
  .msg { max-width: 86%; padding: 7px 11px; border-radius: 15px; background: rgba(255,255,255,.1); align-self: flex-start; word-wrap: break-word; }
  .msg b { display: block; font-size: 10.5px; color: rgba(255,255,255,.6); margin-bottom: 1px; }
  .msg.me { align-self: flex-end; background: linear-gradient(135deg, #ff6a5c, #ff3d81); }
  .compose { display: flex; gap: 6px; padding: 8px; border-top: 1px solid rgba(255,255,255,.08); }
  .compose input { all: unset; flex: 1; padding: 8px 12px; border-radius: 999px; background: rgba(255,255,255,.1); font-size: 13px; color: #fff; }
  .compose input::placeholder { color: rgba(255,255,255,.45); }
  .compose .btn { width: 32px; height: 32px; background: #ff3d81; }

  /* ---------- Toasts ---------- */
  .toasts { position: absolute; top: calc(var(--top, 16px) + 58px); right: 16px; display: flex; flex-direction: column; align-items: flex-end; gap: 8px; }
  .toast { padding: 9px 14px; border-radius: 14px; max-width: 320px; animation: tin .28s cubic-bezier(.2,.9,.3,1.2); color: rgba(255,255,255,.88); word-wrap: break-word; }
  .toast b { color: #fff; }
  .toast.out { animation: tout .25s ease-in forwards; }
  @keyframes tin { from { opacity: 0; transform: translateY(-8px) scale(.96); } }
  @keyframes tout { to { opacity: 0; transform: translateX(16px); } }

  /* ---------- Cards (other video / join invite) ---------- */
  .card { position: absolute; top: calc(var(--top, 16px) + 4px); left: 50%; transform: translateX(-50%); pointer-events: auto;
    display: flex; align-items: center; gap: 14px; padding: 12px 12px 12px 18px; border-radius: 18px; max-width: min(560px, 90vw);
    animation: tin .3s cubic-bezier(.2,.9,.3,1.2); }
  .card[hidden] { display: none; }
  .card .k { font-size: 11px; color: rgba(255,255,255,.6); text-transform: uppercase; letter-spacing: .06em; font-weight: 700; }
  .card .v { font-weight: 700; font-size: 14px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 340px; }
  .card input { all: unset; width: 170px; padding: 9px 12px; border-radius: 12px; background: rgba(255,255,255,.1); color: #fff; font-size: 14px; }
  .go { all: unset; cursor: pointer; padding: 10px 16px; border-radius: 12px; font-weight: 700; white-space: nowrap;
    background: linear-gradient(135deg, #ff8a4c, #ff3d81); box-shadow: 0 6px 18px rgba(255,61,129,.4); }
  .go:hover { filter: brightness(1.1); }
  .x { all: unset; cursor: pointer; color: rgba(255,255,255,.5); padding: 4px 6px; font-size: 18px; }

  /* ---------- Countdown ---------- */
  .count { position: absolute; inset: 0; display: grid; place-items: center; pointer-events: none; }
  .count span { font: 800 160px/1 -apple-system, BlinkMacSystemFont, sans-serif; letter-spacing: -.04em;
    background: linear-gradient(135deg, #ffb36b, #ff3d81 55%, #9d7bff); -webkit-background-clip: text; background-clip: text; color: transparent;
    filter: drop-shadow(0 10px 40px rgba(0,0,0,.6)); animation: num 1s cubic-bezier(.2,.9,.3,1) forwards; }
  @keyframes num { 0% { opacity: 0; transform: scale(1.6); } 20% { opacity: 1; transform: scale(1); } 80% { opacity: 1; } 100% { opacity: 0; transform: scale(.8); } }

  /* ---------- Video bubbles ---------- */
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

  /* ---------- Reactions ---------- */
  .burst { position: absolute; bottom: 120px; font-size: 48px; animation: fly 2.4s cubic-bezier(.2,.7,.4,1) forwards; text-align: center;
    filter: drop-shadow(0 4px 10px rgba(0,0,0,.4)); }
  .burst small { display: block; font: 700 11px/1 -apple-system, sans-serif; color: #fff; margin-top: 2px; text-shadow: 0 1px 4px #000; }
  @keyframes fly { 0% { opacity: 0; transform: translateY(0) scale(.4) rotate(-10deg); } 12% { opacity: 1; transform: translateY(-30px) scale(1.15) rotate(6deg); }
    100% { opacity: 0; transform: translateY(-300px) scale(1) rotate(-4deg); } }
</style>
<div class="layer">
  <div class="dock glass" hidden>
    <div class="logo" title="${esc(t('tipMinimize'))}">${LOGO}<span class="live"></span></div>
    <div class="info"><span class="t"></span><span class="s"></span></div>
    <div class="avatars"></div>
    <span class="sep"></span>
    <button class="btn" data-a="call" title="${esc(t('tipCallOn'))}">${svg('cam')}</button>
    <button class="btn" data-a="mic" title="${esc(t('tipMic'))}" hidden>${svg('mic')}</button>
    <button class="btn" data-a="cam" title="${esc(t('tipCam'))}" hidden>${svg('cam')}</button>
    <button class="btn danger" data-a="hang" title="${esc(t('tipCallOff'))}" hidden>${svg('hang')}</button>
    <button class="btn" data-a="react" title="${esc(t('tipReact'))}">${svg('smile')}</button>
    <button class="btn" data-a="chat" title="${esc(t('tipChat'))}">${svg('chat')}<span class="badge" hidden></span></button>
    <button class="btn" data-a="count" title="${esc(t('tipCountdown'))}">${svg('timer')}</button>
    <button class="btn" data-a="invite" title="${esc(t('tipInvite'))}">${svg('link')}</button>
    <div class="pop reacts glass closed">
      ${['❤️', '😂', '😱', '😭', '🔥', '👏', '🍿'].map((e) => `<button data-e="${e}">${e}</button>`).join('')}
    </div>
    <div class="pop chat glass closed">
      <div class="msgs"><div class="empty">${esc(t('chatEmpty'))}</div></div>
      <form class="compose"><input maxlength="500" placeholder="${esc(t('chatPlaceholder'))}" autocomplete="off"><button class="btn" type="submit">${svg('send', 15)}</button></form>
    </div>
  </div>
  <div class="toasts"></div>
  <div class="card media glass" hidden>
    <div style="min-width:0"><div class="k"></div><div class="v"></div></div>
    <button class="go">${esc(t('goToVideo'))}</button><button class="x" title="${esc(t('close'))}">×</button>
  </div>
  <form class="card joincard glass" hidden>
    <div style="min-width:0"><div class="k">Side by Side</div><div class="v"></div></div>
    <input maxlength="30" placeholder="${esc(t('yourName'))}">
    <button class="go" type="submit">${esc(t('join'))}</button><button class="x" type="button" title="${esc(t('close'))}">×</button>
  </form>
  <div class="count"></div>
  <div class="stage"></div>
</div>`;

    const $ = (s) => root.querySelector(s);
    const layer = $('.layer'), dock = $('.dock'), toasts = $('.toasts'), stage = $('.stage');
    const mediaCardEl = $('.card.media'), joinCardEl = $('.joincard');
    const reacts = $('.reacts'), chat = $('.chat'), msgs = $('.msgs'), chatInput = $('.compose input'), badge = $('.badge');
    const btn = (a) => root.querySelector(`[data-a="${a}"]`);
    let collapsed = false;
    let cardUrl = null;
    let unread = 0;
    const remotes = new Map(); // peerId -> { el, video, stream, meter }
    let selfEl = null;

    function color(name) {
      let h = 0;
      for (const c of String(name)) h = (h * 31 + c.charCodeAt(0)) % 360;
      return `linear-gradient(135deg, hsl(${h} 80% 60%), hsl(${(h + 40) % 360} 75% 48%))`;
    }
    const initials = (n) => String(n || '?').trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();

    function openPop(el) {
      for (const p of [reacts, chat]) if (p !== el) p.classList.add('closed');
      el.classList.toggle('closed');
      if (el === chat && !chat.classList.contains('closed')) {
        unread = 0; badge.hidden = true;
        setTimeout(() => chatInput.focus(), 50);
        msgs.scrollTop = msgs.scrollHeight;
      }
    }

    $('.logo').addEventListener('click', () => { collapsed = !collapsed; dock.classList.toggle('collapsed', collapsed); });
    btn('call').addEventListener('click', () => call.start());
    btn('hang').addEventListener('click', () => call.stop());
    btn('mic').addEventListener('click', () => call.toggleMic());
    btn('cam').addEventListener('click', () => call.toggleCam());
    btn('react').addEventListener('click', () => openPop(reacts));
    btn('chat').addEventListener('click', () => openPop(chat));
    btn('count').addEventListener('click', () => {
      if (video && inRoom()) post({ type: 'countdown', delayMs: 3500, time: video.currentTime });
    });
    btn('invite').addEventListener('click', async () => {
      if (await copyText(inviteLink())) toast(t('inviteCopied'));
    });
    reacts.querySelectorAll('button').forEach((b) =>
      b.addEventListener('click', () => {
        post({ type: 'reaction', emoji: b.dataset.e });
        reaction(b.dataset.e, t('you'));
      })
    );
    $('.compose').addEventListener('submit', (e) => {
      e.preventDefault();
      const text = chatInput.value.trim();
      if (!text) return;
      post({ type: 'chat', text });
      chatMessage(t('you'), text, true);
      chatInput.value = '';
    });
    // Typing must not trigger the site's keyboard shortcuts (space = pause, f = fullscreen…).
    for (const input of [chatInput, $('.joincard input')]) {
      for (const ev of ['keydown', 'keyup', 'keypress']) {
        input.addEventListener(ev, (e) => {
          e.stopPropagation();
          if (ev === 'keydown' && e.key === 'Escape' && input === chatInput) chat.classList.add('closed');
        });
      }
    }
    // Some sites listen in the capture phase on window: catch those too.
    for (const ev of ['keydown', 'keyup', 'keypress']) {
      window.addEventListener(ev, (e) => {
        if (e.composedPath()[0]?.tagName === 'INPUT' && e.composedPath().includes(host)) e.stopImmediatePropagation();
      }, true);
    }
    $('.card.media .go').addEventListener('click', () => { if (cardUrl) location.href = cardUrl; });
    $('.card.media .x').addEventListener('click', hideMediaCard);
    joinCardEl.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = joinCardEl.querySelector('input').value.trim();
      if (!name) { joinCardEl.querySelector('input').focus(); return; }
      post({ type: 'join', room: joinCardEl.dataset.room, name });
      toast(t('joinedRoom', joinCardEl.dataset.room));
      joinCardEl.hidden = true;
    });
    joinCardEl.querySelector('.x').addEventListener('click', () => { joinCardEl.hidden = true; });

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
      $('.t').textContent = status.connected ? (n ? t('roomTitle', status.room) : t('roomAlone', status.room)) : t('reconnecting');
      const s = $('.s');
      if (!status.connected) s.textContent = t('offline');
      else if (!n) s.textContent = t('waitingShort');
      else if (!video) s.textContent = t('openVideo');
      else if (site.isAd()) s.textContent = t('adShort');
      else s.innerHTML = `${svg(video.paused ? 'pause' : 'play', 10)} ${esc(t('inSync', fmt(video.currentTime)))}`;

      const av = $('.avatars');
      const members = status.members || [];
      const key = members.map((m) => m.id + m.name).join('|');
      if (av.dataset.key !== key) {
        av.dataset.key = key;
        av.innerHTML = members.map((m) => `<div class="av" title="${esc(m.name)}${m.host ? ' · ' + esc(t('host')) : ''}" style="background:${color(m.name)}">${esc(initials(m.name))}</div>`).join('');
      }

      const inCall = !!call.stream;
      btn('call').hidden = inCall;
      for (const a of ['mic', 'cam', 'hang']) btn(a).hidden = !inCall;
      btn('mic').innerHTML = svg(call.micOn ? 'mic' : 'micOff');
      btn('mic').classList.toggle('off', !call.micOn);
      btn('cam').innerHTML = svg(call.camOn ? 'cam' : 'camOff');
      btn('cam').classList.toggle('off', !call.camOn);
      btn('count').hidden = !video;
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

    function chatMessage(from, text, mine) {
      msgs.querySelector('.empty')?.remove();
      const el = document.createElement('div');
      el.className = 'msg' + (mine ? ' me' : '');
      if (!mine) { const b = document.createElement('b'); b.textContent = from; el.appendChild(b); }
      el.appendChild(document.createTextNode(text));
      msgs.appendChild(el);
      while (msgs.children.length > 100) msgs.firstChild.remove();
      msgs.scrollTop = msgs.scrollHeight;
      if (!mine && chat.classList.contains('closed')) {
        unread++;
        badge.textContent = unread > 9 ? '9+' : unread;
        badge.hidden = false;
        toast(`<b>${esc(from)}</b> ${esc(text.length > 120 ? text.slice(0, 120) + '…' : text)}`, true);
      }
    }

    function countdown(atLocal, onGo) {
      mount();
      const box = $('.count');
      const show = (n) => { box.innerHTML = `<span>${n}</span>`; };
      const step = () => {
        const left = atLocal - Date.now();
        if (left <= 0) { box.innerHTML = ''; onGo(); return; }
        show(Math.ceil(left / 1000));
        setTimeout(step, Math.min(left, ((left - 1) % 1000) + 1));
      };
      step();
    }

    function mediaCard(from, media) {
      cardUrl = media.url;
      $('.card.media .k').textContent = t('isWatching', from);
      $('.card.media .v').textContent = media.title || media.url;
      mediaCardEl.hidden = false;
    }
    function hideMediaCard() { mediaCardEl.hidden = true; cardUrl = null; }

    function joinCard(code, name) {
      mount();
      joinCardEl.dataset.room = code;
      joinCardEl.querySelector('.v').textContent = t('joinPrompt', code);
      joinCardEl.querySelector('input').value = name;
      joinCardEl.hidden = false;
      if (!name) setTimeout(() => joinCardEl.querySelector('input').focus(), 50);
    }

    function makeBubble(name, isSelf) {
      const el = document.createElement('div');
      el.className = 'bubble' + (isSelf ? ' self' : '');
      el.innerHTML = `<video autoplay playsinline ${isSelf ? 'muted' : ''}></video>
        <div class="camoff"><div class="av" style="background:${color(name)}">${esc(initials(name))}</div></div>
        <div class="name"><span class="mi"></span>${esc(isSelf ? t('you') : name)}</div>
        <div class="tap">${esc(t('clickToHear'))}</div>`;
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
      selfEl = makeBubble(t('you'), true);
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

    return {
      render, toast, reaction, chatMessage, countdown, mediaCard, hideMediaCard, joinCard,
      setSelf, setRemote, removeRemote, remoteMediaState,
    };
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
