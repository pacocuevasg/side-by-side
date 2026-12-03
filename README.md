<p align="center">
  <img src="docs/hero.png" alt="Side by Side — watch YouTube, Netflix and Prime Video in sync and see each other while you watch" width="100%">
</p>

<p align="center">
  <a href="https://github.com/pacocuevasg/side-by-side/releases/latest/download/side-by-side-chrome.zip"><img src="https://img.shields.io/badge/Download-Chrome%20%2F%20Edge%20%2F%20Brave-FF3D81?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Download for Chrome"></a>
  <a href="https://github.com/pacocuevasg/side-by-side/releases/latest/download/side-by-side-safari-macos.zip"><img src="https://img.shields.io/badge/Download-Safari%20(macOS)-7B5CFF?style=for-the-badge&logo=safari&logoColor=white" alt="Download for Safari"></a>
  <a href="https://github.com/pacocuevasg/side-by-side/releases/latest/download/side-by-side-firefox.zip"><img src="https://img.shields.io/badge/Download-Firefox-FF8A4C?style=for-the-badge&logo=firefoxbrowser&logoColor=white" alt="Download for Firefox"></a>
</p>

<p align="center"><b><a href="https://pacocuevasg.github.io/side-by-side/">pacocuevasg.github.io/side-by-side</a></b></p>

<p align="center">
  <a href="https://github.com/pacocuevasg/side-by-side/releases/latest"><img src="https://img.shields.io/github/v/release/pacocuevasg/side-by-side?color=FF8A4C&label=latest" alt="Latest release"></a>
  <img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license">
  <img src="https://img.shields.io/badge/works%20with-YouTube%20·%20Netflix%20·%20Prime%20Video%20·%20Disney%2B%20·%20Max%20·%20Apple%20TV%2B%20·%20Vimeo-222" alt="Works with YouTube, Netflix, Prime Video, Disney+, Max, Apple TV+ and Vimeo">
</p>

**Side by Side** is a browser extension for watching a movie or a video *together* when you're far apart.
Each person plays it on their own screen and **their own account**. When one of you presses play, pauses or skips, it happens for both.
And you can turn on your cameras to see each other in little bubbles floating over the movie.

No piracy, no screen sharing: only tiny messages like *"pause at 12:34"* travel between you.

---

## ✨ Features

- **🎬 Play, pause, skip and speed in sync** on YouTube, Netflix, Prime Video and Vimeo, plus Disney+, Max and Apple TV+ in beta. It compensates for network delay and quietly corrects drift every few seconds.
- **⏳ Waits for everyone.** If someone's video stalls to load, everyone pauses until it's ready, then you all carry on together.
- **🎬 3, 2, 1… go.** Start with a countdown so everybody presses play at exactly the same moment.
- **💬 Chat** that works in fullscreen, with an unread badge.
- **🔗 One-click invites.** Send a link: it installs-or-joins, puts the other person in your room and opens the same video.
- **🌍 English and Spanish**, following your browser language.
- **📹 Built-in video call.** Floating camera bubbles over the movie, even in fullscreen. You can drag them around, and a green ring shows who's talking. Mic and camera toggles included.
- **❤️ Reactions.** Send 😂 😱 🔥 that float up on the other person's screen.
- **👀 Follow along.** If someone switches videos, you get a *"Sam is watching…" → Go to video* card.
- **🧠 Ad-aware (YouTube).** Sync pauses during ads and re-aligns you when the ad ends.
- **🔒 Private by design.** Video and audio go straight between your computers (WebRTC). The small sync server never sees them.

<p align="center">
  <img src="docs/screenshots/follow.png" alt="Follow card: Sam is watching another video" width="100%">
</p>

## 🚀 Quick start

### 1. Install the extension (both people)

<details open>
<summary><b>Chrome, Edge, Brave or Arc</b></summary>

1. [Download `side-by-side-chrome.zip`](https://github.com/pacocuevasg/side-by-side/releases/latest/download/side-by-side-chrome.zip) and unzip it.
2. Open `chrome://extensions` (or `edge://extensions`) and turn on **Developer mode** (top right).
3. Click **Load unpacked** and choose the `side-by-side-chrome` folder. You can also drag the folder onto the page.
4. Pin the extension from the 🧩 menu.

Coming soon to the Microsoft Edge Add-ons store.
</details>

<details>
<summary><b>Firefox</b></summary>

Coming soon to Firefox Add-ons. Until then:

1. [Download `side-by-side-firefox.zip`](https://github.com/pacocuevasg/side-by-side/releases/latest/download/side-by-side-firefox.zip).
2. Open `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on…** → pick the zip. (Temporary add-ons are removed when Firefox restarts.)
</details>

<details>
<summary><b>Safari (macOS)</b></summary>

1. [Download `side-by-side-safari-macos.zip`](https://github.com/pacocuevasg/side-by-side/releases/latest/download/side-by-side-safari-macos.zip) and unzip it.
2. In Safari: **Settings → Advanced →** turn on *Show features for web developers*.
3. **Settings → Developer →** turn on *Allow unsigned extensions*. Safari turns this off every time it quits.
4. Open **Side by Side.app** once. If macOS complains, right-click it → **Open**.
5. **Settings → Extensions →** enable **Side by Side** and allow it on the video sites you use (and on pacocuevasg.github.io for invite links).

The app isn't signed with a paid Apple Developer account yet, which is why step 3 is needed.
</details>

### 2. Watch together

1. Open a video, click the extension → type your name → **Create a room** → **Copy invite link**, and send it on WhatsApp, iMessage…
2. The other person opens the link: it puts them in the room and on the same video. (Or they click the extension, type the 6-letter code and **Join**.)
3. Play, pause, skip or change speed from the normal player, and it happens for both of you.
4. In the floating bar: 📹 camera, 😊 reactions, 💬 chat, ⏱ 3-2-1 countdown, 🔗 invite link.

There's nothing to set up: everyone connects to the free public server. Want your own? See [Run your own server](#-run-your-own-server).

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
The call connects your computers directly (STUN), which works on most home networks. Very strict networks (offices, some mobile carriers) need a TURN relay. The Cloudflare server hands out free Cloudflare TURN credentials when it's configured with a TURN key; see <a href="#-run-your-own-server">Run your own server</a>.
</details>

<details>
<summary><b>What about ads?</b></summary>
On YouTube, sync pauses while an ad is playing and lines you up again when it ends. On Prime Video with ads, one person may get an ad the other doesn't. A quick pause and play re-aligns you.
</details>

## 🖥 Run your own server

The extension uses a free public server by default. To run your own, pick one and paste its address in the popup under **Server settings**:

| Option | How |
|---|---|
| **Cloudflare Workers (free, recommended)** | `cd server-cloudflare && npm install && npx wrangler login && npm run deploy` → use `wss://side-by-side.<your-subdomain>.workers.dev`. It never sleeps, and each room runs in its own Durable Object. |
| **Render (free)** | [![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/pacocuevasg/side-by-side) → use `wss://<your-app>.onrender.com`. The free plan sleeps after 15 minutes, so the first connection can take ~30 s. |
| **Your own computer** | `cd server && npm install && npm start`, then `npx cloudflared tunnel --url http://localhost:8787` and use the printed URL with `wss://`. On the same Wi-Fi, `ws://<your-ip>:8787` works too. |

**Reliable video calls on strict networks (optional, free up to 1,000 GB/month):** in the Cloudflare dashboard go to *Realtime → TURN Server*, create a key, then:

```bash
cd server-cloudflare
npx wrangler secret put CF_TURN_KEY_ID
npx wrangler secret put CF_TURN_API_TOKEN
```

## 🛠 How it works

```
 Alex's browser                       Sync server                       Sam's browser
 ▶️ ⏸️ ⏩  ── "paused at 12:34" ──►   relays tiny messages   ──►   does the same
 📹 ◄─────────────── camera & mic, peer-to-peer (WebRTC) ───────────────► 📹
```

| Part | What it does |
|---|---|
| `extension/content.js` | Finds the player on each site (including inside shadow DOM), listens to play / pause / seek / speed / buffering and applies the other person's actions without echo loops. Also compensates for latency, runs the host's drift-correcting heartbeat and the countdown, handles the WebRTC call (*perfect negotiation*) and draws the floating UI and chat. |
| `extension/netflix-main.js` | Netflix breaks (error M7375) if `currentTime` is set directly, so seeking goes through Netflix's internal player API. |
| `extension/background.js` | Keeps the WebSocket to the server open, measures clock offset, fetches TURN credentials and reconnects on its own. |
| `extension/_locales/` | English and Spanish UI text, generated from `scripts/strings.py`. |
| `server-cloudflare/` | The public server: a Cloudflare Worker with one Durable Object per room (WebSocket Hibernation, so idle rooms cost nothing). |
| `server/` | The same protocol as a ~170-line Node.js relay, for running it anywhere. Both only see room codes, names and control messages. Never video. |
| `docs/` | The website and the invite-link join page (GitHub Pages). |
| `safari/` | Xcode project generated from the same extension with `safari-web-extension-converter`. |

## 🧪 Development

```bash
cd server && npm install && npm test                      # Node server
cd server-cloudflare && npm install && npm run dev        # Worker on :8788, then in another terminal:
cd server-cloudflare && npm test                          # same test suite against the Worker
```

The end-to-end test opens Chromium browsers with the extension. It checks jump, pause, play, drift, speed, chat, the countdown, wait-for-everyone, invite links and the join page, a two-way video call, mic mute, following a video change, and that the call resumes after a reload:

```bash
pip install playwright && playwright install chromium
ffmpeg -f lavfi -i "testsrc2=size=320x180:rate=10:duration=600" -c:v libvpx -b:v 80k tests/test.webm
cd server && npm start &
FAKE=1 python3 tests/e2e.py              # or SERVER=ws://localhost:8788 for the Worker
```

Build the downloads (Chrome/Edge zip, Firefox zip and, on a Mac with Xcode, the Safari app):

```bash
python3 scripts/build.py --safari
```

Store listing text for Edge and Firefox is in [`store/LISTING.md`](store/LISTING.md).

Rebuild the Safari app after changing `extension/`:

```bash
xcrun safari-web-extension-converter extension --project-location safari --app-name "Side by Side" \
  --bundle-identifier io.github.pacocuevasg.sidebyside --macos-only --swift --copy-resources --force
```

The converter sometimes sets the app's bundle ID to `io.github.pacocuevasg.Side-by-Side`. Change it back to `io.github.pacocuevasg.sidebyside` in `project.pbxproj` so it matches the extension.

## 🔐 Privacy

- No accounts, no analytics, no tracking.
- The sync server only relays room codes, display names, playback positions, chat messages, reactions and WebRTC connection info. It stores nothing.
- Camera and microphone only turn on when you tap the camera button, and they go directly to the other person.

## ⚖️ Disclaimer

Side by Side is an independent open-source project. It is not affiliated with, endorsed by or sponsored by YouTube, Google, Netflix, Amazon, Disney, Warner Bros. Discovery, Vimeo or Apple. It does not download, record, rebroadcast or bypass DRM on any content: everyone watches on their own account.

Screenshots show *Spring* and *Tears of Steel* by the Blender Foundation (CC BY).

## 📄 License

[MIT](LICENSE)
