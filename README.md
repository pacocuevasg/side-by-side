<p align="center">
  <img src="docs/hero.png" alt="Side by Side — watch YouTube, Netflix and Prime Video in sync and see each other while you watch" width="100%">
</p>

<p align="center">
  <a href="https://github.com/pacocuevasg/side-by-side/releases/latest/download/side-by-side-chrome.zip"><img src="https://img.shields.io/badge/Download-Chrome%20%2F%20Edge%20%2F%20Brave-FF3D81?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Download for Chrome"></a>
  <a href="https://github.com/pacocuevasg/side-by-side/releases/latest/download/side-by-side-safari-macos.zip"><img src="https://img.shields.io/badge/Download-Safari%20(macOS)-7B5CFF?style=for-the-badge&logo=safari&logoColor=white" alt="Download for Safari"></a>
</p>

<p align="center">
  <a href="https://github.com/pacocuevasg/side-by-side/releases/latest"><img src="https://img.shields.io/github/v/release/pacocuevasg/side-by-side?color=FF8A4C&label=latest" alt="Latest release"></a>
  <img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license">
  <img src="https://img.shields.io/badge/works%20with-YouTube%20·%20Netflix%20·%20Prime%20Video-222" alt="Works with YouTube, Netflix, Prime Video">
</p>

**Side by Side** is a browser extension for watching a movie or a video *together* when you're far apart.
Each person plays it on their own screen and **their own account**. When one of you presses play, pauses or skips, it happens for both.
And you can turn on your cameras to see each other in little bubbles floating over the movie.

No piracy, no screen sharing: only tiny messages like *"pause at 12:34"* travel between you.

---

## ✨ Features

- **🎬 Play, pause and skip in sync** on YouTube, Netflix and Prime Video. It compensates for network delay and quietly corrects drift every few seconds.
- **📹 Built-in video call.** Floating camera bubbles over the movie, even in fullscreen. You can drag them around, and a green ring shows who's talking. Mic and camera toggles included.
- **❤️ Reactions.** Send 😂 😱 🔥 that float up on the other person's screen.
- **🔗 Follow along.** If someone switches videos, you get a *"Sam is watching…" → Go to video* card.
- **🧠 Ad-aware (YouTube).** Sync pauses during ads and re-aligns you when the ad ends.
- **🔒 Private by design.** Video and audio go straight between your computers (WebRTC). The small sync server never sees them.

<p align="center">
  <img src="docs/screenshots/follow.png" alt="Follow card: Sam is watching another video" width="100%">
</p>

## 🚀 Quick start

### 1. Get a sync server (once)

Both people need to connect to the same small server. Pick one option:

| Option | How |
|---|---|
| **One click, free** | [![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/pacocuevasg/side-by-side) → you get a URL like `https://side-by-side-sync.onrender.com`. In the extension use **`wss://side-by-side-sync.onrender.com`** |
| **On your own computer** | `cd server && npm install && npm start`, then share it with `npx cloudflared tunnel --url http://localhost:8787` and use the printed URL with `wss://` |
| **Same Wi-Fi** | Run the server as above and use `ws://<your-computer-ip>:8787` |

> Render's free plan sleeps after 15 minutes of inactivity, so the first connection can take about 30 seconds.

### 2. Install the extension (both people)

<details open>
<summary><b>Chrome, Edge, Brave or Arc</b></summary>

1. [Download `side-by-side-chrome.zip`](https://github.com/pacocuevasg/side-by-side/releases/latest/download/side-by-side-chrome.zip) and unzip it.
2. Open `chrome://extensions` (or `edge://extensions`) and turn on **Developer mode** (top right).
3. Click **Load unpacked** and choose the `side-by-side-chrome` folder. You can also drag the folder onto the page.
4. Pin the extension from the 🧩 menu.
</details>

<details>
<summary><b>Safari (macOS)</b></summary>

1. [Download `side-by-side-safari-macos.zip`](https://github.com/pacocuevasg/side-by-side/releases/latest/download/side-by-side-safari-macos.zip) and unzip it.
2. In Safari: **Settings → Advanced →** turn on *Show features for web developers*.
3. **Settings → Developer →** turn on *Allow unsigned extensions*. Safari turns this off every time it quits.
4. Open **Side by Side.app** once. If macOS complains, right-click it → **Open**.
5. **Settings → Extensions →** enable **Side by Side** and allow it on youtube.com, netflix.com and primevideo.com.

The app isn't signed with a paid Apple Developer account yet, which is why step 3 is needed.
</details>

### 3. Watch together

1. Click the extension → type your name → **Create a room**. Read the 6-letter code to the other person (or tap *Copy invite*).
2. They click the extension → type the code → **Join**.
3. Open the same video. Play, pause or skip from the normal player, and it happens for both of you.
4. Tap the **camera button** in the floating bar to see each other.

<p align="center">
  <img src="docs/screenshots/popup-start.png" alt="Create or join a room" width="300">
  &nbsp;&nbsp;
  <img src="docs/screenshots/popup-room.png" alt="In a room" width="300">
</p>

**Tip:** wear headphones. Otherwise your mic picks up the movie and the other person hears it twice.
Prefer FaceTime or WhatsApp? That works too. Keep the call on your phone or in a small window, and let Side by Side do the syncing.

**Trying it alone?** Open a normal window and an incognito window (allow the extension in incognito from its *Details* page). That gives you two "people" on one computer.

## ❓ FAQ

<details>
<summary><b>Do both people need Netflix / Prime?</b></summary>
Yes. Everyone plays from their own account. Side by Side only syncs the controls; it never streams or shares the video. YouTube needs no account at all.
</details>

<details>
<summary><b>Can I just share my screen instead?</b></summary>
Netflix and Prime Video show a black screen when you share them (DRM), which is exactly why this exists.
</details>

<details>
<summary><b>Does it work on the TV app or on my phone?</b></summary>
No. It works in a desktop browser only. The Netflix and Prime apps on TVs and phones can't be controlled by other apps.
</details>

<details>
<summary><b>The video call doesn't connect.</b></summary>
The call connects your computers directly using Google's public STUN servers, which works on most home networks. Some very strict networks (offices, some mobile carriers) need a TURN relay server. Add one to <code>ICE</code> in <code>extension/content.js</code>, for example from Cloudflare Calls, Twilio, Metered or your own <code>coturn</code>.
</details>

<details>
<summary><b>What about ads?</b></summary>
On YouTube, sync pauses while an ad is playing and lines you up again when it ends. On Prime Video with ads, one person may get an ad the other doesn't. A quick pause and play re-aligns you.
</details>

## 🛠 How it works

```
 Alex's browser                       Sync server                       Sam's browser
 ▶️ ⏸️ ⏩  ── "paused at 12:34" ──►   relays tiny messages   ──►   does the same
 📹 ◄─────────────── camera & mic, peer-to-peer (WebRTC) ───────────────► 📹
```

| Part | What it does |
|---|---|
| `extension/content.js` | Finds the player on each site, listens to play / pause / seek and applies the other person's actions without echo loops. Also compensates for latency, runs the host's drift-correcting heartbeat, handles the WebRTC call (*perfect negotiation*) and draws the floating UI. |
| `extension/netflix-main.js` | Netflix breaks (error M7375) if `currentTime` is set directly, so seeking goes through Netflix's internal player API. |
| `extension/background.js` | Keeps the WebSocket to the server open, measures clock offset and reconnects on its own. |
| `server/` | A ~150-line Node.js WebSocket relay with rooms. It sees room codes, names and control messages. Never video. |
| `safari/` | Xcode project generated from the same extension with `safari-web-extension-converter`. |

## 🧪 Development

```bash
cd server && npm install && npm test
```

The end-to-end test opens two Chromium browsers with the extension. It checks jump, pause, play, drift, a two-way video call, mic mute, following a video change, and that the call resumes after a reload:

```bash
pip install playwright && playwright install chromium
ffmpeg -f lavfi -i "testsrc2=size=320x180:rate=10:duration=600" -c:v libvpx -b:v 80k tests/test.webm
cd server && npm start &
FAKE=1 python3 tests/e2e.py
```

Rebuild the Safari app after changing `extension/`:

```bash
xcrun safari-web-extension-converter extension --project-location safari --app-name "Side by Side" \
  --bundle-identifier io.github.pacocuevasg.sidebyside --macos-only --swift --copy-resources --force
```

The converter sometimes sets the app's bundle ID to `io.github.pacocuevasg.Side-by-Side`. Change it back to `io.github.pacocuevasg.sidebyside` in `project.pbxproj` so it matches the extension.

## 🔐 Privacy

- No accounts, no analytics, no tracking.
- The sync server only relays room codes, display names, playback positions, reactions and WebRTC connection info. It stores nothing.
- Camera and microphone only turn on when you tap the camera button, and they go directly to the other person.

## ⚖️ Disclaimer

Side by Side is an independent open-source project. It is not affiliated with, endorsed by or sponsored by YouTube, Google, Netflix, Amazon or Apple. It does not download, record, rebroadcast or bypass DRM on any content: everyone watches on their own account.

Screenshots show *Spring* and *Tears of Steel* by the Blender Foundation (CC BY).

## 📄 License

[MIT](LICENSE)
