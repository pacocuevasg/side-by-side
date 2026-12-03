"""Single source of truth for UI strings. Run `python3 scripts/strings.py` to regenerate extension/_locales."""
import json, os

S = {
    # name / store
    "appName": ("Side by Side", "Side by Side"),
    "appDesc": ("Watch YouTube, Netflix, Prime Video and more in sync with someone far away — and see each other while you watch.",
                "Ve YouTube, Netflix, Prime Video y más sincronizado con alguien a distancia, y véanse mientras ven."),
    # popup
    "tagline": ("Watch together, from anywhere.", "Vean juntos, desde donde sea."),
    "yourName": ("Your name", "Tu nombre"),
    "namePlaceholder": ("What should others see?", "¿Cómo te ven los demás?"),
    "createRoom": ("Create a room", "Crear sala nueva"),
    "orJoin": ("or join with a code", "o únete con un código"),
    "join": ("Join", "Unirme"),
    "serverSettings": ("Server settings", "Ajustes del servidor"),
    "serverUrl": ("Server URL", "URL del servidor"),
    "connecting": ("Connecting…", "Conectando…"),
    "nConnected": ("$1 connected", "$1 conectados"),
    "waitingForSomeone": ("Waiting for someone", "Esperando a alguien"),
    "shareCode": ("Share the link or this code with the other person", "Pásale el enlace o este código a la otra persona"),
    "copyInvite": ("Copy invite link", "Copiar enlace de invitación"),
    "copied": ("Copied! Paste it in WhatsApp, iMessage…", "¡Copiado! Pégalo en WhatsApp, iMessage…"),
    "inThisRoom": ("In this room", "En la sala"),
    "otherWillShow": ("The other person will show up here", "Aquí aparecerá la otra persona"),
    "step1": ("Open the same video on YouTube, Netflix, Prime Video…", "Abran el mismo video en YouTube, Netflix, Prime Video…"),
    "step2": ("Play, pause or skip — it happens for both of you.", "Pausa, play o adelanta: al otro le pasa igual."),
    "step3": ("Tap the camera button on the video to see each other.", "Toca el botón de cámara en el video para verse."),
    "leaveRoom": ("Leave room", "Salir de la sala"),
    "typeNameFirst": ("Type your name first", "Escribe tu nombre primero"),
    "badCode": ("That code doesn't look right", "Ese código no se ve bien"),
    "youSuffix": (" (you)", " (tú)"),
    "inviteText": ("Let's watch something together 🍿 $1", "Veamos algo juntos 🍿 $1"),
    # background
    "peerJoined": ("$1 joined the room", "$1 entró a la sala"),
    "peerLeft": ("$1 left the room", "$1 salió de la sala"),
    "invalidServer": ("Invalid server URL", "URL del servidor inválida"),
    "cantConnect": ("Could not connect to the server", "No se pudo conectar al servidor"),
    # in-page UI
    "adPlaying": ("Ad playing · you'll be re-synced when it ends", "Anuncio en curso · te sincronizo al terminar"),
    "pressPlayOnce": ("Press play once here so the browser allows playback", "Dale play una vez aquí para que el navegador permita reproducir"),
    "actPlay": ("pressed play", "le dio play"),
    "actPause": ("paused", "pausó"),
    "actSeek": ("jumped to $1", "saltó a $1"),
    "actSync": ("synced you up", "te sincronizó"),
    "actRate": ("set the speed to $1×", "puso la velocidad en $1×"),
    "waitingFor": ("Waiting for $1 to load…", "Esperando a que a $1 le cargue…"),
    "camDenied": ("Camera permission denied. Allow it from the lock icon in the address bar.",
                  "Permiso de cámara denegado. Actívalo en el candado de la barra de direcciones."),
    "camError": ("Could not open the camera or microphone", "No pude abrir la cámara o el micrófono"),
    "roomTitle": ("Side by Side · $1", "Side by Side · $1"),
    "roomAlone": ("Room $1", "Sala $1"),
    "reconnecting": ("Reconnecting…", "Reconectando…"),
    "offline": ("offline", "sin conexión"),
    "waitingShort": ("waiting for someone…", "esperando a alguien…"),
    "openVideo": ("open a video", "abre un video"),
    "adShort": ("ad playing", "anuncio en curso"),
    "inSync": ("in sync · $1", "sincronizado · $1"),
    "host": ("host", "anfitrión"),
    "you": ("You", "Tú"),
    "guest": ("Guest", "Invitado"),
    "isWatching": ("$1 is watching", "$1 está viendo"),
    "goToVideo": ("Go to video", "Ir al video"),
    "close": ("Close", "Cerrar"),
    "clickToHear": ("🔊 Click to hear", "🔊 Toca para escuchar"),
    "tipMinimize": ("Side by Side — click to minimise", "Side by Side — clic para minimizar"),
    "tipCallOn": ("Turn on camera and mic", "Encender cámara y micrófono"),
    "tipCallOff": ("Turn off camera and mic", "Apagar cámara y micrófono"),
    "tipMic": ("Microphone", "Micrófono"),
    "tipCam": ("Camera", "Cámara"),
    "tipReact": ("Reactions", "Reacciones"),
    "tipChat": ("Chat", "Chat"),
    "tipInvite": ("Copy invite link", "Copiar enlace de invitación"),
    "tipCountdown": ("Start together: 3, 2, 1…", "Arrancar juntos: 3, 2, 1…"),
    "inviteCopied": ("Invite link copied — send it to anyone", "Enlace copiado — mándalo por WhatsApp o donde quieras"),
    "chatPlaceholder": ("Message…", "Escribe un mensaje…"),
    "chatEmpty": ("Say hi 👋", "Saluda 👋"),
    "countdownBy": ("$1 started a countdown", "$1 inició la cuenta regresiva"),
    "joinPrompt": ("Join room $1", "Unirte a la sala $1"),
    "joinedRoom": ("You're in room $1", "Ya estás en la sala $1"),
}

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
for i, lang in enumerate(["en", "es"]):
    out = {k: {"message": v[i]} for k, v in S.items()}
    d = os.path.join(ROOT, "extension", "_locales", lang)
    os.makedirs(d, exist_ok=True)
    with open(os.path.join(d, "messages.json"), "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=2)
        f.write("\n")
print(f"wrote {len(S)} strings × 2 languages")
