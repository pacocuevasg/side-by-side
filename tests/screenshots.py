"""
Takes the screenshots used in the README (docs/screenshots/*.png).
Needs the sync server running on localhost:8787:  cd server && npm start
"""
import os, time, tempfile
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EXT = ROOT + "/extension"
OUT = ROOT + "/docs/screenshots"
os.makedirs(OUT, exist_ok=True)
VIDEO = "https://www.youtube.com/watch?v=WhWc3b3KhnY"     # Spring, Blender Studio (CC BY)
OTHER = "https://www.youtube.com/watch?v=R6MlUcmOul8"     # Tears of Steel, Blender Foundation (CC BY)
HOST = "#sbs-host"
ARGS = [f"--disable-extensions-except={EXT}", f"--load-extension={EXT}", "--use-fake-device-for-media-stream",
        "--use-fake-ui-for-media-stream", "--autoplay-policy=no-user-gesture-required", "--mute-audio", "--lang=en-US"]

def wait(fn, t=20):
    end = time.time() + t
    while time.time() < end:
        try:
            r = fn()
            if r: return r
        except Exception: pass
        time.sleep(0.3)

def ad_free(page):
    for _ in range(60):
        if not page.evaluate("() => !!document.querySelector('#movie_player.ad-showing')"): return
        try: page.locator(".ytp-skip-ad-button, .ytp-ad-skip-button-modern").first.click(timeout=500)
        except Exception: pass
        time.sleep(1)

def tidy(page):
    # Hide YouTube's sign-in nags so the shots are clean.
    page.add_style_tag(content="tp-yt-paper-dialog, ytd-consent-bump-v2-lightbox, #masthead #end, ytd-popup-container, .ytp-spinner, .ytp-chrome-bottom, .ytp-gradient-bottom, .ytp-autonav-endscreen, .html5-endscreen, .ytp-ce-element, .ytp-pause-overlay, .ytp-chrome-top, .ytp-gradient-top { display: none !important; }")
    # Headless Chromium can't decode YouTube's video, so for the README image we show the video's own
    # thumbnail over the (black) player. The sync itself is covered by tests/e2e.py.
    page.evaluate("""() => { const id = new URL(location.href).searchParams.get('v');
        const img = document.createElement('img'); img.onerror = () => { img.onerror = null; img.src = `https://i.ytimg.com/vi/${id}/hqdefault.jpg`; }; img.src = `https://i.ytimg.com/vi/${id}/maxresdefault.jpg`;
        img.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:1000;pointer-events:none';
        document.querySelector('#movie_player').appendChild(img); }""")
    time.sleep(1.5)

with sync_playwright() as p:
    def browser(name):
        c = p.chromium.launch_persistent_context(tempfile.mkdtemp(prefix=name), channel="chromium", headless=True, args=ARGS,
                                                 viewport={"width": 1440, "height": 860}, device_scale_factor=2, locale="en-US")
        sw = c.service_workers[0] if c.service_workers else c.wait_for_event("serviceworker")
        return c, sw.url.split("/")[2]
    A, ida = browser("A"); B, idb = browser("B")

    pa = A.new_page(); pa.set_viewport_size({"width": 340, "height": 470}); pa.goto(f"chrome-extension://{ida}/popup.html")
    time.sleep(0.5); pa.screenshot(path=OUT + "/popup-start.png")
    pa.fill("#name", "Alex"); pa.click("#create")
    code = wait(lambda: pa.get_attribute("#code", "data-code"))
    pb = B.new_page(); pb.goto(f"chrome-extension://{idb}/popup.html")
    pb.fill("#name", "Sam"); pb.fill("#room", code); pb.click("#join")
    wait(lambda: "2 connected" in pa.inner_text("#statusText"))
    pa.set_viewport_size({"width": 340, "height": 650}); time.sleep(0.6)
    pa.screenshot(path=OUT + "/popup-room.png")

    ya = A.new_page(); yb = B.new_page()
    ya.goto(VIDEO); yb.goto(VIDEO)
    for pg in (ya, yb):
        wait(lambda: pg.evaluate("() => !!document.querySelector('#movie_player video')"), 30); ad_free(pg); tidy(pg)
    ya.evaluate("() => { const v = document.querySelector('#movie_player video'); v.currentTime = 600; v.play().catch(() => {}); }")
    time.sleep(2)

    # Call with cameras off, so the bubbles show the avatars instead of the fake test camera.
    for pg in (ya, yb): pg.locator(f"{HOST} [data-a=call]").click()
    wait(lambda: ya.evaluate(f"() => !!document.querySelector('{HOST}').shadowRoot.querySelector('.bubble:not(.self) video')"))
    time.sleep(1)
    for pg in (ya, yb): pg.locator(f"{HOST} [data-a=cam]").click()
    time.sleep(1.5)
    yb.evaluate("() => document.querySelector('#movie_player video').pause()")
    time.sleep(1.5)
    ya.mouse.move(700, 1200)  # keep YouTube's hover controls out of the shot
    yb.locator(f"{HOST} [data-a=react]").click(); yb.locator(f"{HOST} .reacts button").first.click()
    time.sleep(0.45)
    ya.screenshot(path=OUT + "/watching.png")

    yb.goto(OTHER); wait(lambda: yb.evaluate("() => !!document.querySelector('#movie_player video')"), 30); ad_free(yb)
    wait(lambda: ya.locator(f"{HOST} .card").is_visible(), 15); time.sleep(0.5)
    ya.screenshot(path=OUT + "/follow.png", clip={"x": 0, "y": 0, "width": 1440, "height": 300})
    A.close(); B.close()
print("saved to", OUT)
