// Runs in Netflix's own page context ("main world").
// Netflix breaks (error M7375) if you set video.currentTime directly,
// so seeking goes through Netflix's internal player API instead.
(() => {
  if (window.__sbsMain) return; // loaded by the manifest (Chrome) or injected (Safari)
  window.__sbsMain = true;

  function getPlayer() {
    try {
      const vp = window.netflix.appContext.state.playerApp.getAPI().videoPlayer;
      const ids = vp.getAllPlayerSessionIds();
      if (!ids || !ids.length) return null;
      return vp.getVideoPlayerBySessionId(ids[ids.length - 1]);
    } catch {
      return null;
    }
  }

  window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data || e.data.source !== 'sbs-content') return;
    const { action, time, reqId } = e.data;
    if (action === 'noop') return window.postMessage({ source: 'sbs-main', reqId, ok: true }, '*');
    const player = getPlayer();
    let ok = false;
    if (player) {
      try {
        if (action === 'seek') player.seek(Math.round(time * 1000));
        else if (action === 'play') player.play();
        else if (action === 'pause') player.pause();
        ok = true;
      } catch {
        ok = false;
      }
    }
    window.postMessage({ source: 'sbs-main', reqId, ok }, '*');
  });
})();
