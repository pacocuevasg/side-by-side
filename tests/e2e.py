"""
End-to-end test: two Chromium browsers with the extension loaded, syncing a YouTube-style player and
starting a video call.

    cd server && npm start                     # in another terminal (or: cd server-cloudflare && npm run dev)
    FAKE=1 python3 tests/e2e.py                # SERVER=ws://localhost:8788 to test the Cloudflare Worker

Real YouTube does not play video in headless Chromium, so FAKE=1 serves a page that mimics YouTube's
player markup (at the real youtube.com URL, so the extension runs on it) with a local test clip.
Generate the clip once with:

    ffmpeg -f lavfi -i "testsrc2=size=320x180:rate=10:duration=600" -c:v libvpx -b:v 80k tests/test.webm
"""
import os, sys, time, tempfile
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EXT = ROOT + "/extension"
OUT = ROOT + "/tests/shots"
os.makedirs(OUT, exist_ok=True)
VID1 = "https://www.youtube.com/watch?v=eRsGyueVLvQ"   # Sintel (Blender Foundation)
VID2 = "https://www.youtube.com/watch?v=R6MlUcmOul8"   # Tears of Steel (Blender Foundation)
HOST = "#sbs-host"
SERVER = os.environ.get("SERVER", "ws://localhost:8787")

ARGS = [f"--disable-extensions-except={EXT}", f"--load-extension={EXT}",
        "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream",
        "--autoplay-policy=no-user-gesture-required", "--mute-audio"]

results = []
def check(name, cond, extra=""):
    results.append(bool(cond))
    print(("✅" if cond else "❌"), name, extra, flush=True)

def vstate(page):
    return page.evaluate("""() => { const v = document.querySelector('#movie_player video');
        return v ? { t: v.currentTime, p: v.paused, ad: !!document.querySelector('#movie_player.ad-showing') } : null }""")

def wait_until(fn, timeout=12):
    end = time.time() + timeout
    while time.time() < end:
        try:
            r = fn()
            if r: return r
        except Exception: pass
        time.sleep(0.3)
    return None

def skip_ads(page):
    for _ in range(90):
        s = vstate(page)
        if s and not s["ad"]: return
        try: page.locator(".ytp-skip-ad-button, .ytp-ad-skip-button-modern").first.click(timeout=500)
        except Exception: pass
        time.sleep(1)

def shadow(page, js):
    return page.evaluate(f"() => {{ const r = document.querySelector('{HOST}')?.shadowRoot; return {js} }}")

with sync_playwright() as p:
    def browser(name):
        c = p.chromium.launch_persistent_context(tempfile.mkdtemp(prefix=name), channel="chromium", headless=True,
                                                 args=ARGS, viewport={"width": 1280, "height": 760})
        sw = c.service_workers[0] if c.service_workers else c.wait_for_event("serviceworker")
        if os.environ.get("FAKE"):
            webm = open(ROOT + "/tests/test.webm", "rb").read()
            def page_route(route):
                vid = route.request.url.split("v=")[-1]
                route.fulfill(content_type="text/html", body=f"""<!doctype html><title>Video {vid} - YouTube</title>
                <body style="background:#0f0f0f;margin:0"><div style="height:56px;background:#212121"></div>
                <div id="movie_player" style="margin:12px"><video class="html5-main-video" muted playsinline style="width:860px;height:484px;background:#000"></video></div>
                <script>fetch('/__test.webm').then(r => r.blob()).then(b => {{ document.querySelector('video').src = URL.createObjectURL(b) }})</script>""")
            c.route("https://www.youtube.com/watch*", page_route)
            c.route("https://www.youtube.com/__test.webm", lambda r: r.fulfill(body=webm, content_type="video/webm"))
        # The project website, served from docs/ (so the join page can be tested before it's published).
        def docs_route(route):
            path = route.request.url.split("/side-by-side/")[-1].split("#")[0].split("?")[0] or "index.html"
            f = os.path.join(ROOT, "docs", path)
            if not os.path.isfile(f): return route.fulfill(status=404, body="")
            ct = {"html": "text/html", "css": "text/css", "js": "text/javascript", "svg": "image/svg+xml", "png": "image/png"}[path.rsplit(".", 1)[-1]]
            route.fulfill(body=open(f, "rb").read(), content_type=ct)
        c.route("https://pacocuevasg.github.io/side-by-side/**", docs_route)
        return c, sw.url.split("/")[2]

    A, ida = browser("A")
    B, idb = browser("B")

    # --- Popup: create and join a room ---
    pa = A.new_page(); pa.set_viewport_size({"width": 340, "height": 560}); pa.goto(f"chrome-extension://{ida}/popup.html")
    pa.fill("#name", "Alex"); pa.click("summary"); pa.fill("#server", SERVER); pa.click("#create")
    code = wait_until(lambda: pa.get_attribute("#code", "data-code"))
    check("A creates a room", code, code)

    pb = B.new_page(); pb.set_viewport_size({"width": 340, "height": 560}); pb.goto(f"chrome-extension://{idb}/popup.html")
    pb.fill("#name", "Sam"); pb.click("summary"); pb.fill("#server", SERVER); pb.fill("#room", code); pb.click("#join")
    check("B joins", wait_until(lambda: "2 connected" in pa.inner_text("#statusText")))

    # --- Same video on both ---
    ya = A.new_page(); yb = B.new_page()
    for pg, label in ((ya, "A"), (yb, "B")):
        pg.on("console", lambda m, l=label: print(f"   [{l} console] {m.text}") if "Side by Side" in m.text else None)
    ya.goto(VID1); yb.goto(VID1)
    for pg in (ya, yb):
        wait_until(lambda: vstate(pg), 25); skip_ads(pg)
    check("floating bar shows on A", wait_until(lambda: ya.locator(f"{HOST} .dock").is_visible(), 10))

    ya.evaluate("() => { const v = document.querySelector('#movie_player video'); v.currentTime = 60; v.play().catch(() => {}); }")
    ok = wait_until(lambda: (lambda s: s and not s["p"] and abs(s["t"] - vstate(ya)["t"]) < 1.2)(vstate(yb)), 12)
    check("B follows A's jump + play", ok, str((vstate(ya), vstate(yb))))

    time.sleep(2)
    ya.evaluate("() => document.querySelector('#movie_player video').pause()")
    ok = wait_until(lambda: vstate(yb)["p"], 8)
    sa, sb = vstate(ya), vstate(yb)
    check("B pauses when A pauses", ok and abs(sa["t"] - sb["t"]) < 1.0, f"A={sa['t']:.2f} B={sb['t']:.2f}")

    yb.evaluate("() => { document.querySelector('#movie_player video').currentTime = 300; }")
    check("A follows when B skips to 5:00", wait_until(lambda: abs(vstate(ya)["t"] - 300) < 1, 8), str(vstate(ya)))

    yb.evaluate("() => document.querySelector('#movie_player video').play().catch(() => {})")
    check("A plays when B presses play", wait_until(lambda: not vstate(ya)["p"], 8))
    time.sleep(3)
    sa, sb = vstate(ya), vstate(yb)
    check("drift after 3 s of playback < 0.5 s", abs(sa["t"] - sb["t"]) < 0.5, f"A={sa['t']:.2f} B={sb['t']:.2f}")

    # --- Speed sync ---
    ya.evaluate("() => { document.querySelector('#movie_player video').playbackRate = 1.5 }")
    rate = lambda pg: pg.evaluate("() => document.querySelector('#movie_player video').playbackRate")
    check("B follows A's speed (1.5×)", wait_until(lambda: rate(yb) == 1.5, 8), str(rate(yb)))
    yb.evaluate("() => { document.querySelector('#movie_player video').playbackRate = 1 }")
    check("A follows B back to 1×", wait_until(lambda: rate(ya) == 1, 8), str(rate(ya)))

    # --- Chat ---
    ya.locator(f"{HOST} [data-a=chat]").click()
    ya.locator(f"{HOST} .compose input").fill("hola 👋 ready?")
    ya.locator(f"{HOST} .compose input").press("Enter")
    check("B gets the chat message with an unread badge",
          wait_until(lambda: shadow(yb, "r.querySelector('.badge').textContent === '1' && r.querySelector('.msgs').textContent.includes('hola 👋 ready?')"), 8))
    check("typing in the chat doesn't control the video", not vstate(ya)["p"])
    ya.locator(f"{HOST} [data-a=chat]").click()

    # --- 3, 2, 1 countdown ---
    ya.locator(f"{HOST} [data-a=count]").click()
    check("countdown pauses everyone", wait_until(lambda: vstate(ya)["p"] and vstate(yb)["p"], 3))
    check("countdown shows numbers on B", wait_until(lambda: shadow(yb, "!!r.querySelector('.count span')"), 3))
    ok = wait_until(lambda: not vstate(ya)["p"] and not vstate(yb)["p"], 8)
    time.sleep(1)
    sa, sb = vstate(ya), vstate(yb)
    check("both start together after the countdown", ok and abs(sa["t"] - sb["t"]) < 0.4, f"A={sa['t']:.2f} B={sb['t']:.2f}")

    # --- Invite link ---
    A.grant_permissions(["clipboard-read", "clipboard-write"], origin="https://www.youtube.com")
    ya.locator(f"{HOST} [data-a=invite]").click()
    link = wait_until(lambda: ya.evaluate("() => navigator.clipboard.readText()"), 5) or ""
    check("invite button copies a join link", link.startswith("https://pacocuevasg.github.io/side-by-side/join.html#r=" + code), link)

    # --- Wait for everyone: a third member reports buffering ---
    bot = A.new_page(); bot.goto(SERVER.replace("ws", "http") + "/")
    bot.evaluate("""([url, room]) => new Promise((ok) => {
        window.ws = new WebSocket(url + '/?room=' + room);
        ws.onopen = () => { ws.send(JSON.stringify({ type: 'join', room, name: 'Bot' })); setTimeout(ok, 500); };
    })""", [SERVER, code])
    t0 = vstate(ya)["t"]
    bot.evaluate("""(t) => ws.send(JSON.stringify({ type: 'state', paused: true, time: t, reason: 'wait', sentTs: Date.now() }))""", t0)
    check("everyone pauses while someone is buffering", wait_until(lambda: vstate(ya)["p"] and vstate(yb)["p"], 5))
    check("A sees who they're waiting for", wait_until(lambda: shadow(ya, "r.querySelector('.toasts').textContent.includes('Waiting for Bot')"), 3))
    bot.evaluate("""(t) => ws.send(JSON.stringify({ type: 'state', paused: false, time: t, rate: 1, reason: 'resume', sentTs: Date.now() }))""", t0)
    check("everyone resumes when it has loaded", wait_until(lambda: not vstate(ya)["p"] and not vstate(yb)["p"], 5))
    bot.close()

    # --- Join page: a third person opens the invite link ---
    C, idc = browser("C")
    pc = C.new_page()
    if SERVER != "ws://localhost:8787":  # a real user gets the default server; the test points Kai at the same one
        pc.goto(f"chrome-extension://{idc}/popup.html"); pc.click("summary"); pc.fill("#server", SERVER); pc.press("#server", "Tab")
        time.sleep(0.3)
    pc.goto(link)
    pc.wait_for_selector("#joinForm:not([hidden])", timeout=8000)
    pc.fill("#name", "Kai"); pc.click("#joinBtn")
    check("join page sends Kai to the same video", wait_until(lambda: pc.wait_for_url("https://www.youtube.com/watch?v=eRsGyueVLvQ", timeout=1000) or True, 10), pc.url)
    check("Kai shows up in the room", wait_until(lambda: shadow(ya, "r.querySelectorAll('.avatars .av').length === 3"), 10))
    check("Kai lines up with the room", wait_until(lambda: (lambda s: s and abs(s["t"] - vstate(ya)["t"]) < 1.5)(vstate(pc)), 25),
          str((vstate(pc), vstate(ya))))
    C.close()

    # --- Video call ---
    ya.locator(f"{HOST} [data-a=call]").click()
    yb.locator(f"{HOST} [data-a=call]").click()
    sees = lambda pg: shadow(pg, "(() => { const v = r.querySelector('.bubble:not(.self) video'); return v && v.videoWidth > 0 && v.srcObject.getAudioTracks().length > 0 })()")
    check("B sees and hears A", wait_until(lambda: sees(yb), 20))
    check("A sees and hears B", wait_until(lambda: sees(ya), 20))
    ya.locator(f"{HOST} [data-a=react]").click(); ya.locator(f"{HOST} .reacts button").first.click()
    time.sleep(0.5)
    yb.screenshot(path=OUT + "/call-B.png")
    ya.locator(f"{HOST} [data-a=mic]").click()
    check("B sees A's mic is muted", wait_until(lambda: shadow(yb, "!!r.querySelector('.bubble:not(.self) .mi svg')"), 6))

    # --- A switches video -> B gets the card and follows ---
    ya.goto(VID2); wait_until(lambda: vstate(ya), 25); skip_ads(ya)
    card = wait_until(lambda: yb.locator(f"{HOST} .card.media").is_visible(), 15)
    check("B sees the 'is watching' card", card)
    if card:
        yb.locator(f"{HOST} .card.media .go").click()
        wait_until(lambda: "R6MlUcmOul8" in yb.url and vstate(yb), 25); skip_ads(yb)
        ya.evaluate("() => { const v = document.querySelector('#movie_player video'); v.currentTime = 120; v.play().catch(() => {}); }")
        ok = wait_until(lambda: abs(vstate(yb)["t"] - vstate(ya)["t"]) < 1.2 and not vstate(yb)["p"], 15)
        check("B syncs on the new video", ok, str((vstate(ya), vstate(yb))))
        check("the call resumes after the page reload", wait_until(lambda: sees(yb), 20))

    A.close(); B.close()

print(f"\n{sum(results)}/{len(results)} checks passed")
sys.exit(0 if all(results) else 1)
