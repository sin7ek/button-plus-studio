"""Small, credential-free media classification results. Runs entirely on HA."""
from hashlib import sha256
from urllib.parse import urlsplit

PROVIDERS = {
    "spotify": ("Spotify", "#1ED760"),
    "tidal": ("TIDAL", "#FFFFFF"),
    "apple_music": ("Apple Music", "#FA243C"),
    "qobuz": ("Qobuz", "#164CFF"),
    "plex": ("Plex", "#E5A00D"),
    "subsonic": ("Navidrome / Subsonic", "#46C3B1"),
    "deezer": ("Deezer", "#A238FF"),
    "youtube_music": ("YouTube Music", "#FF0000"),
    "amazon_music": ("Amazon Music", "#00A8E1"),
    "bandcamp": ("Bandcamp", "#629AA9"),
    "jellyfin": ("Jellyfin", "#AA5CC3"),
    "roon": ("Roon", "#9CA3AF"),
    "soundcloud": ("SoundCloud", "#FF5500"),
    "radio": ("Radio", "#F59E0B"),
    "music_assistant": ("Music Assistant", "#18BDF5"),
    "dlna": ("DLNA", "#60A5FA"),
    "airplay": ("AirPlay", "#E5E7EB"),
    "bluetooth": ("Bluetooth", "#0066FF"),
    "input": ("Local input", "#FFFFFF"),
    "unknown": ("Unknown source", "#808080"),
}
ALIASES = {"opensubsonic": "subsonic", "navidrome": "subsonic",
           "applemusic": "apple_music", "apple music": "apple_music",
           "music assistant queue": "music_assistant", "music assistant": "music_assistant",
           "ytmusic": "youtube_music", "youtube music": "youtube_music", "amazon music": "amazon_music",
           "tunein": "radio", "radio_browser": "radio", "radiobrowser": "radio"}
ACTIVE = {"playing", "paused", "buffering"}

def provider_key(value):
    key = str(value or "").lower().strip().split("--", 1)[0]
    key = ALIASES.get(key, key)
    return key if key in PROVIDERS and key != "unknown" else None

def uri_provider(value):
    if not isinstance(value, str):
        return None
    if value.startswith("library://radio/"):
        return "radio"
    key = provider_key(value.split(":", 1)[0])
    if key:
        return key
    try:
        url = urlsplit(value)
        host = (url.hostname or "").lower()
        path = url.path.lower()
    except ValueError:
        return None
    if "/library/parts/" in path or host == "plex.tv" or host.endswith(".plex.tv"):
        return "plex"
    for domain, key in (("soundcloud.cloud","soundcloud"),("soundcloud.com","soundcloud"),
                        ("spotify.com","spotify"),("tidal.com","tidal"),("qobuz.com","qobuz"),
                        ("music.apple.com","apple_music"),("applemusic.com","apple_music")):
        if host == domain or host.endswith("." + domain):
            return key
    if "icecast" in host or "icecast" in path or "shoutcast" in host:
        return "radio"
    if "/rest/stream" in path:
        return "subsonic"
    return None

def attrs(state):
    return state.attributes if state else {}

def playback(state):
    return state.state if state else "unavailable"

def state_provider(state):
    a = attrs(state)
    uri = uri_provider(a.get("media_content_id"))
    if uri:
        return uri
    for value in (a.get("app_id"), a.get("source")):
        key = provider_key(value)
        if key:
            return key
    if str(a.get("source","")).lower() in {"usb","line in","optical in","coaxial","tv","phono in","hdmi","hdmi arc"}:
        return "input"
    return "unknown"

def wants_queue(state):
    a = attrs(state)
    return playback(state) in ACTIVE and (a.get("app_id") == "music_assistant" or
        a.get("source") == "Music Assistant Queue" or str(a.get("media_content_id","")).startswith("library://"))

def signature(state):
    a = attrs(state)
    values = tuple(a.get(k) for k in ("media_content_id","media_title","media_artist","app_id","source","active_queue"))
    return sha256(repr(values).encode()).hexdigest()

def queue_details(response, entity, state):
    queue = response.get(entity) if isinstance(response, dict) else None
    if not isinstance(queue, dict) or queue.get("active") is not True:
        return None
    current = queue.get("current_item")
    if not isinstance(current, dict):
        return None
    item = current.get("media_item") or {}
    stream = current.get("stream_details") or {}
    if not isinstance(item, dict) or not isinstance(stream, dict):
        return None
    a = attrs(state)
    if a.get("active_queue") and queue.get("queue_id") and a["active_queue"] != queue["queue_id"]:
        return None
    expected = a.get("media_content_id")
    uri = item.get("uri")
    title = a.get("media_title")
    if expected and uri and expected != uri and (not title or title != item.get("name")):
        return None
    key = ("radio" if item.get("media_type") == "radio" else
           provider_key(stream.get("provider")) or uri_provider(uri) or "music_assistant")
    quality = []
    codec = stream.get("content_type")
    if isinstance(codec, str) and codec.lower() in {"flac","mp3","aac","wav","alac","ogg","opus","pcm","dsd","m4a"}:
        quality.append(codec.upper())
    rate = stream.get("sample_rate")
    if type(rate) is int and 8000 <= rate <= 1000000:
        quality.append(f"{rate/1000:g} kHz")
    depth = stream.get("bit_depth")
    if type(depth) is int and depth in (8,16,24,32):
        quality.append(f"{depth}-bit")
    return {"key":key, "quality":" / ".join(quality)}

def detect(primary, fallback, queue=None):
    p, f = playback(primary), playback(fallback)
    pk, fk = state_provider(primary), state_provider(fallback)
    # A native player may already have switched away while MA still reports its
    # last queue. Only prefer a conflicting explicit native source with evidence.
    direct_conflict = (f == "playing" and fk not in {"unknown","dlna","music_assistant"}
                       and attrs(primary).get("media_title") and attrs(fallback).get("media_title")
                       and attrs(primary)["media_title"] != attrs(fallback)["media_title"])
    use_fallback = (direct_conflict or p not in ACTIVE or (p != "playing" and f == "playing") or
                    (pk == "unknown" and f == "playing") or
                    (wants_queue(primary) and not queue and f == "playing" and fk not in {"unknown","dlna","music_assistant"}))
    if use_fallback and fallback is not None and f in ACTIVE:
        key, status, route, quality = fk, f, "fallback", ""
    elif p in ACTIVE:
        key, status, route, quality = pk, p, "primary", ""
        if wants_queue(primary) and queue:
            key, quality = queue["key"], queue["quality"]
            route = "ma_queue"
    else:
        key, status, route, quality = "unknown", f if fallback else p, "none", ""
    name, color = PROVIDERS[key]
    return {"key":key,"provider":name,"color":color,"quality":quality,"state":status,"route":route,
            "playing":status == "playing"}
