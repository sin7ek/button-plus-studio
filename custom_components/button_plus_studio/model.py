"""Pure data validation and firmware 3.x MQTT protocol helpers."""
import re
import json

_DEVICE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
_BUTTON = re.compile(r"^([1-9][0-9]?)-([0-9]{1,2})$")
_ENTITY = re.compile(r"^[a-z0-9_]+\.[a-z0-9_]+$")
_EVENTS = {"click", "release", "shortpress", "longpress", "longrepeat", "doubleclick", "tripleclick"}
_ACTIONS = {"light.toggle", "switch.toggle", "cover.open_cover", "cover.close_cover", "cover.stop_cover",
            "media_player.media_play_pause", "media_player.volume_up", "media_player.volume_down",
            "media_player.media_next_track", "media_player.media_previous_track",
            "script.turn_on", "scene.turn_on", "automation.trigger", "fan.toggle"}

def device_id(value):
    if not isinstance(value, str) or not _DEVICE.fullmatch(value):
        raise ValueError("Invalid Button+ device ID")
    return value

def parse_event(topic, payload):
    parts = topic.split("/")
    if len(parts) != 5 or parts[0] != "buttonplus" or parts[2] != "button" or parts[4] != "pushbutton":
        return None
    if not _DEVICE.fullmatch(parts[1]) or not _BUTTON.fullmatch(parts[3]):
        return None
    try:
        event = json.loads(payload)
    except (ValueError, TypeError):
        return None
    if not isinstance(event, dict) or not isinstance(event.get("event_type"), str) or event["event_type"] not in _EVENTS:
        return None
    return parts[1], parts[3], event["event_type"]

def validate_profile(raw):
    """Allow only explicitly supported fields; never persist broker secrets."""
    d = device_id(raw.get("device_id"))
    bindings = []
    seen = set()
    for b in raw.get("bindings", []):
        key = (b.get("button"), b.get("event"))
        entity = b.get("entity")
        service = b.get("service")
        if (not isinstance(key[0], str) or not _BUTTON.fullmatch(key[0])
            or key[1] not in _EVENTS or service not in _ACTIONS
            or not isinstance(entity, str) or not _ENTITY.fullmatch(entity)
            or entity.split(".")[0] != service.split(".")[0] or key in seen):
            raise ValueError("Invalid or duplicate button binding")
        seen.add(key)
        bindings.append(dict(button=key[0], event=key[1], entity=entity, service=service))
    displays = []
    seen = set()
    for item in raw.get("displays", []):
        i = str(item.get("id", ""))
        entity = item.get("entity")
        if not i.isdigit() or len(i) > 4 or i in seen or not isinstance(entity, str) or not _ENTITY.fullmatch(entity):
            raise ValueError("Invalid or duplicate display binding")
        seen.add(i)
        displays.append({"id":i, "entity":entity})
    leds = []
    seen = set()
    for item in raw.get("leds", []):
        button, side, entity = item.get("button"), item.get("side"), item.get("entity")
        active, on, off = item.get("active"), item.get("on"), item.get("off")
        transport = item.get("transport", "custom")
        brightness = item.get("brightness", 20)
        if (not isinstance(button, str) or not _BUTTON.fullmatch(button)
            or side not in ("front", "wall") or not isinstance(entity, str)
            or not _ENTITY.fullmatch(entity) or not isinstance(active, str)
            or not 1 <= len(active) <= 120 or (button, side) in seen
            or transport not in ("native", "custom") or type(brightness) is not int or not 0 <= brightness <= 100
            or not all(isinstance(c, str) and re.fullmatch(r"#[0-9a-fA-F]{6}", c) for c in (on, off))):
            raise ValueError("Invalid or duplicate LED binding")
        seen.add((button, side))
        leds.append(dict(button=button, side=side, entity=entity, active=active, on=on.upper(), off=off.upper(), transport=transport, brightness=brightness))
    if len(bindings) > 128 or len(displays) > 64 or len(leds) > 128:
        raise ValueError("Profile exceeds Studio limits")
    return {"device_id":d, "enabled":raw.get("enabled") is True, "bindings":bindings, "displays":displays, "leds":leds}

def display_topic(device, item):
    # Explicit custom topic added by the generated firmware configuration.
    return f"buttonplus/studio/{device_id(device)}/display/{int(item)}"

def action_status(profile, button, event, retained=False):
    if retained:
        return "Retained event ignored"
    if not profile:
        return "No saved profile"
    if not profile["enabled"]:
        return "Runtime disabled"
    if not matching_action(profile, button, event):
        return "No matching binding"
    return "Queued"

def matching_action(profile, button, event):
    if profile and profile["enabled"]:
        return next((b for b in profile["bindings"] if b["button"] == button and b["event"] == event), None)
    return None

def display_payload(state):
    return "—" if state is None or state in ("unknown", "unavailable") else str(state)[:120]

def parse_display_state(topic, payload):
    """Read only display-value feedback; never treat it as an action."""
    parts = topic.split("/")
    if (len(parts) != 6 or parts[0] != "buttonplus" or parts[2] != "displayitem"
        or parts[4:] != ["value", "state"] or not _DEVICE.fullmatch(parts[1])
        or not parts[3].isascii() or not parts[3].isdigit() or len(parts[3]) > 4):
        return None
    if not isinstance(payload, str):
        return None
    return parts[1], parts[3], payload[:120]

def led_topic(device, button, side):
    if not _BUTTON.fullmatch(button) or side not in ("front", "wall"):
        raise ValueError("Invalid LED address")
    return f"buttonplus/studio/{device_id(device)}/led/{button}/{side}"

def led_payload(binding, state):
    return binding["on"] if state == binding["active"] and state not in ("unknown", "unavailable") else binding["off"]

def led_messages(device, binding, color):
    """Native 3.x LED initialization in the order confirmed on V1.

    Older profiles keep their explicitly configured custom topic until migrated.
    """
    button, side = binding["button"], binding["side"]
    custom = led_topic(device, button, side)
    if binding.get("transport", "custom") == "custom":
        return [(custom, color)]
    base = f"buttonplus/{device_id(device)}/button/{button}/led/{side}"
    return [(base + "/on/set", "on"),
            (base + "/brightness/set", str(binding["brightness"])),
            (base + "/rgb/set", color)]
