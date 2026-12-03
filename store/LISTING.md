# Store listings

Copy-paste text for the free extension stores. Build the packages first with `python3 scripts/build.py`.

| Store | Package | Cost | Where |
|---|---|---|---|
| Microsoft Edge Add-ons | `dist/side-by-side-chrome.zip` | Free | https://partner.microsoft.com/dashboard/microsoftedge |
| Firefox Add-ons (AMO) | `dist/side-by-side-firefox.zip` | Free | https://addons.mozilla.org/developers/addon/submit/ |
| Chrome Web Store | `dist/side-by-side-chrome.zip` | US$5 once | https://chrome.google.com/webstore/devconsole |

Screenshots: `docs/screenshots/*.png` and `docs/hero.png` (1280×800 works for every store).
Icon: `extension/icons/icon128.png`. Website: https://pacocuevasg.github.io/side-by-side/
Source code (AMO asks for it): https://github.com/pacocuevasg/side-by-side (no build step, the zip is the source).

---

## English

**Name:** Side by Side — Watch Together

**Summary (≤132 chars):**
Watch YouTube, Netflix, Prime Video and more in sync with someone far away, with a built-in video call and chat.

**Description:**

Movie night, side by side — even when you're miles apart.

Side by Side keeps your video in sync with friends, family or your partner, and puts a small video call right on top of the movie so you can see each other laugh, cry and scream at the same scene.

★ Perfect sync: play, pause, skip and speed changes happen for everyone at the same moment
★ Built-in video call: see and hear each other in bubbles you can drag anywhere
★ Waits for everyone: if someone's video stops to load, everybody pauses until it's ready
★ Chat and flying emoji reactions, even in fullscreen
★ 3-2-1 countdown to start together
★ One-click invite links you can send on WhatsApp, iMessage or anywhere
★ Up to 8 people per room
★ English and Spanish

Works with YouTube, Netflix, Prime Video and Vimeo; Disney+, Max and Apple TV+ in beta.

No piracy: each person watches on their own account. Side by Side only sends tiny control messages ("play", "pause", "jump to 12:34"). It doesn't download, record or rebroadcast anything.

Private: no sign-up, no ads, no tracking. The video call goes directly between browsers (WebRTC, encrypted). Free and open source (MIT).

Side by Side is an independent project and is not affiliated with YouTube, Netflix, Amazon, Disney, Warner Bros. Discovery, Vimeo or Apple.

**Category:** Entertainment (Edge: "Entertainment"; Firefox: "Social & Communication" + "Photos, Music & Videos")

**Permission justifications:**
- `storage`: remembers your name and the room you're in.
- `activeTab`: reads the current video's address when you copy an invite link from the popup.
- Host access to the video sites: shows the Side by Side controls on the video page and syncs the player.
- Camera / microphone: requested only when you press the camera button, for the video call.

**Privacy policy (short):** Side by Side collects no personal data. Your display name and the room code are sent to the sync server only to show them to the other people in your room, and are not stored. Video and audio go directly between participants' browsers.

---

## Español

**Nombre:** Side by Side — Vean juntos

**Resumen (≤132 caracteres):**
Ve YouTube, Netflix, Prime Video y más sincronizado con alguien a distancia, con videollamada y chat integrados.

**Descripción:**

Noche de peli, lado a lado, aunque estén a kilómetros.

Side by Side mantiene tu video sincronizado con amigos, familia o tu pareja, y pone una pequeña videollamada encima de la película para que se vean reír, llorar y gritar en la misma escena.

★ Sincronía perfecta: play, pausa, adelantar y velocidad pasan para todos al mismo tiempo
★ Videollamada integrada: véanse y escúchense en burbujas que puedes mover
★ Espera a todos: si a alguien se le traba el video, todos pausan hasta que le cargue
★ Chat y reacciones con emojis, incluso en pantalla completa
★ Cuenta regresiva 3-2-1 para arrancar juntos
★ Enlaces de invitación para mandar por WhatsApp, iMessage o donde quieras
★ Hasta 8 personas por sala
★ En español e inglés

Funciona con YouTube, Netflix, Prime Video y Vimeo; Disney+, Max y Apple TV+ en beta.

Nada de piratería: cada quien ve en su propia cuenta. Side by Side solo manda mensajes de control ("play", "pausa", "salta a 12:34"). No descarga, graba ni retransmite nada.

Privado: sin registro, sin anuncios, sin rastreo. La videollamada va directo entre navegadores (WebRTC, cifrada). Gratis y de código abierto (MIT).

Side by Side es un proyecto independiente, sin relación con YouTube, Netflix, Amazon, Disney, Warner Bros. Discovery, Vimeo ni Apple.
