"""Pure data validation and firmware 3.x MQTT protocol helpers."""
import re
import json
import math

_DEVICE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
_BUTTON = re.compile(r"^([1-9][0-9]?)-([0-9]{1,2})$")
_ENTITY = re.compile(r"^[a-z0-9_]+\.[a-z0-9_]+$")
_EVENTS = {"click", "release", "shortpress", "longpress", "longrepeat", "doubleclick", "tripleclick"}
_ACTIONS = {"light.toggle", "switch.toggle", "cover.open_cover", "cover.close_cover", "cover.stop_cover",
            "media_player.media_play_pause", "media_player.volume_up", "media_player.volume_down",
            "media_player.media_next_track", "media_player.media_previous_track",
            "media_player.volume_step_up", "media_player.volume_step_down", "media_player.volume_set", "media_player.volume_mute",
            "light.dim_up", "light.dim_down",
            "media_player.select_source", "media_player.source_next", "media_player.source_previous",
            "media_player.select_sound_mode", "media_player.sound_mode_next", "media_player.sound_mode_previous",
            "media_player.shuffle_toggle", "media_player.shuffle_set", "media_player.repeat_cycle", "media_player.repeat_set",
            "media_player.media_play", "media_player.media_pause", "media_player.media_stop",
            "media_player.turn_on", "media_player.turn_off", "light.turn_on", "light.turn_off",
            "switch.turn_on", "switch.turn_off",
            "script.turn_on", "scene.turn_on", "automation.trigger", "fan.toggle"}

DYNAMIC_ICONS = {
    "music": '<path d="M9 5v13a3 3 0 1 1-2-3V7l13-3v11a3 3 0 1 1-2-3V2z"/>',
    "play": '<path d="M6 3l15 9-15 9z"/>',
    "pause": '<rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/>',
    "power": '<path d="M12 2v10M6 5a8 8 0 1 0 12 0" fill="none" stroke="#fff" stroke-width="2.5"/>',
    "light": '<circle cx="12" cy="9" r="5"/><path d="M9 15h6v3H9zM10 21h4" fill="none" stroke="#fff" stroke-width="2"/>',
    "house": '<path d="M2 11l10-9 10 9h-3v10h-5v-6h-4v6H5V11z"/>',
}
def dynamic_svg(key):
    return '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="#ffffff">'+DYNAMIC_ICONS[key]+'</svg>' if key in DYNAMIC_ICONS else ""

RELATIVE_ACTIONS = {"media_player.volume_step_up", "media_player.volume_step_down", "light.dim_up", "light.dim_down"}
REPEAT_ACTIONS = RELATIVE_ACTIONS | {"media_player.volume_up", "media_player.volume_down"}

def bounded_int(value, low, high, name):
    if type(value) is not int or not low <= value <= high:
        raise ValueError(f"Invalid {name}: expected {low}–{high}")
    return value

def attribute_name(value):
    if not isinstance(value, str) or len(value) > 80 or (value and not re.fullmatch(r"[a-zA-Z0-9_]+", value)):
        raise ValueError("Invalid attribute name")
    return value

def scalar_value(state, attribute=""):
    if state is None or state.state in ("unknown", "unavailable"):
        return None
    value = state.attributes.get(attribute) if attribute else state.state
    if isinstance(value, (str, int, float, bool)):
        return value
    return None

def formatted_value(state, binding):
    value = scalar_value(state, binding.get("attribute", ""))
    if binding.get("format") == "percent" and value is not None:
        try:
            number = float(value)
            if not math.isfinite(number):
                return "—"
            return str(round(number * 100))
        except (ValueError, TypeError):
            return "—"
    return display_payload(value)

def match_value(actual, expected, operator):
    if actual is None:
        return False
    actual, expected = str(actual).casefold(), expected.casefold()
    return expected in actual if operator == "contains" else actual == expected

CHOICE_ACTIONS = {"media_player.select_source": "source_list", "media_player.select_sound_mode": "sound_mode_list"}
CYCLE_ACTIONS = {"media_player.source_next":"source_list","media_player.source_previous":"source_list",
                 "media_player.sound_mode_next":"sound_mode_list","media_player.sound_mode_previous":"sound_mode_list"}

def available_choices(attrs, key):
    values = attrs.get(key)
    if not isinstance(values, (list, tuple)):
        return []
    return list(dict.fromkeys(v for v in values if isinstance(v,str) and 1 <= len(v) <= 120 and v.strip()))[:256]

def cycle_choice(choices, current, previous=False):
    if not choices:
        raise ValueError("No current choices exposed by player")
    if current not in choices:
        return choices[-1] if previous else choices[0]
    return choices[(choices.index(current) + (-1 if previous else 1)) % len(choices)]

def resolve_action(action, state):
    """Translate Studio-only actions to bounded HA service calls."""
    domain, service = action["service"].split(".")
    data = {"entity_id": action["entity"]}
    attrs = state.attributes
    if service in ("select_source", "source_next", "source_previous", "select_sound_mode", "sound_mode_next", "sound_mode_previous"):
        field = "source" if service in ("select_source","source_next","source_previous") else "sound_mode"
        options = available_choices(attrs, field+"_list")
        if service.startswith("select_"):
            choice = action["choice"]
            if choice not in options:
                raise ValueError(f"{field} choice unavailable in current player list: {choice}")
        else:
            allowed = action.get("choices", [])
            if allowed:
                options = [choice for choice in allowed if choice in options]
            choice = cycle_choice(options, attrs.get(field), service.endswith("_previous"))
        service = "select_"+field
        data[field] = choice
    elif service in ("shuffle_toggle","shuffle_set"):
        if service == "shuffle_toggle":
            if type(attrs.get("shuffle")) is not bool:
                raise ValueError("Player shuffle state unavailable")
            data["shuffle"] = not attrs["shuffle"]
        else:
            data["shuffle"] = action["choice"] == "on"
        service = "shuffle_set"
    elif service in ("repeat_cycle","repeat_set"):
        modes = ["off","all","one"]
        if service == "repeat_cycle":
            if attrs.get("repeat") not in modes:
                raise ValueError("Player repeat state unavailable")
            data["repeat"] = cycle_choice(modes,attrs["repeat"])
        else:
            data["repeat"] = action["choice"]
        service = "repeat_set"
    elif service in ("volume_step_up", "volume_step_down"):
        current = attrs.get("volume_level")
        if not isinstance(current, (int,float)) or not math.isfinite(current) or not 0 <= current <= 1:
            raise ValueError("Player volume_level unavailable")
        delta = action["step"] / 100 * (1 if service.endswith("_up") else -1)
        limit = action["maximum"] / 100
        # Raising a volume above the configured limit must never occur.
        target = min(current, max(0, current + delta)) if delta < 0 else max(current, min(limit, current + delta))
        data["volume_level"] = round(target, 4)
        service = "volume_set"
    elif service == "volume_set":
        data["volume_level"] = min(action["value"], action["maximum"]) / 100
    elif service == "volume_mute":
        if type(attrs.get("is_volume_muted")) is not bool:
            raise ValueError("Player mute state unavailable")
        data["is_volume_muted"] = not attrs["is_volume_muted"]
    elif service in ("dim_up", "dim_down"):
        current = attrs.get("brightness", 0) if state.state == "on" else 0
        if not isinstance(current, (int,float)) or not math.isfinite(current):
            raise ValueError("Light brightness unavailable")
        delta = action["step"] * 2.55 * (1 if service.endswith("_up") else -1)
        limit = action["maximum"] * 2.55
        target = min(current, max(0, current+delta)) if delta < 0 else max(current, min(limit, current+delta))
        if round(target) <= 0:
            service = "turn_off"
        else:
            service = "turn_on"
            data["brightness"] = max(1, min(255, round(target)))
    return domain, service, data

def repeat_allowed(action, event, last, now, pressed):
    if event not in ("longpress", "longrepeat"):
        return True
    if action["service"] not in REPEAT_ACTIONS:
        return not pressed
    return now - last >= action.get("interval", 300) / 1000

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
        binding = dict(button=key[0], event=key[1], entity=entity, service=service)
        if service in RELATIVE_ACTIONS or service == "media_player.volume_set":
            binding["step"] = bounded_int(b.get("step", 2), 1, 25, "step")
            binding["maximum"] = bounded_int(b.get("maximum", 60), 1, 100, "maximum")
            binding["value"] = bounded_int(b.get("value", 20), 0, 100, "value")
        if service in CHOICE_ACTIONS or service in ("media_player.shuffle_set", "media_player.repeat_set"):
            choice = b.get("choice")
            if not isinstance(choice,str) or not 1 <= len(choice) <= 120 or not choice.strip():
                raise ValueError("Select an action choice")
            if service == "media_player.shuffle_set" and choice not in ("on","off"):
                raise ValueError("Invalid shuffle mode")
            if service == "media_player.repeat_set" and choice not in ("off","all","one"):
                raise ValueError("Invalid repeat mode")
            binding["choice"] = choice
        if service in CYCLE_ACTIONS:
            choices = b.get("choices", [])
            if not isinstance(choices,list) or len(choices)>256 or any(not isinstance(v,str) or not 1<=len(v)<=120 or not v.strip() for v in choices):
                raise ValueError("Invalid source or sound-mode cycle choices")
            binding["choices"] = list(dict.fromkeys(choices))
        if service in REPEAT_ACTIONS:
            binding["interval"] = bounded_int(b.get("interval", 300), 200, 2000, "repeat interval")
        bindings.append(binding)
    displays = []
    seen = set()
    for item in raw.get("displays", []):
        i = str(item.get("id", ""))
        entity = item.get("entity")
        if not i.isdigit() or len(i) > 4 or i in seen or not isinstance(entity, str) or not _ENTITY.fullmatch(entity):
            raise ValueError("Invalid or duplicate display binding")
        seen.add(i)
        fmt = item.get("format", "raw")
        if fmt not in ("raw", "percent"):
            raise ValueError("Invalid display format")
        displays.append({"id":i, "entity":entity, "attribute":attribute_name(item.get("attribute","")), "format":fmt})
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
        conditions = item.get("conditions", [])
        if not isinstance(conditions, list) or len(conditions) > 24:
            raise ValueError("Maximum 24 LED conditions per side")
        checked = []
        for rule in conditions:
            attr = attribute_name(rule.get("attribute", ""))
            value = rule.get("value")
            operator = rule.get("operator", "equals")
            color = rule.get("color")
            if not isinstance(value, str) or not 1 <= len(value) <= 120 or operator not in ("equals","contains") or not isinstance(color,str) or not re.fullmatch(r"#[0-9a-fA-F]{6}",color):
                raise ValueError("Invalid LED condition")
            rule_entity=rule.get("entity","")
            if not isinstance(rule_entity,str) or rule_entity and not _ENTITY.fullmatch(rule_entity):
                raise ValueError("Invalid condition entity")
            checked.append(dict(entity=rule_entity,attribute=attr,value=value,operator=operator,color=color.upper(),brightness=bounded_int(rule.get("brightness",brightness),0,100,"brightness")))
        leds.append(dict(button=button, side=side, entity=entity, active=active, on=on.upper(), off=off.upper(), transport=transport, brightness=brightness, other_brightness=bounded_int(item.get("other_brightness",brightness),0,100,"other brightness"), attribute=attribute_name(item.get("attribute","")), conditions=checked, auto_source=item.get("auto_source") is True))
    labels = []
    seen = set()
    for item in raw.get("labels", []):
        button, field, entity = item.get("button"), item.get("field"), item.get("entity")
        fmt = item.get("format","raw")
        if not isinstance(button,str) or not _BUTTON.fullmatch(button) or field not in ("label","toplabel","svg") or (button,field) in seen or not isinstance(entity,str) or not _ENTITY.fullmatch(entity) or fmt not in ("raw","percent"):
            raise ValueError("Invalid or duplicate dynamic label")
        seen.add((button,field))
        label = dict(button=button,field=field,entity=entity,attribute=attribute_name(item.get("attribute","")),format=fmt)
        if field == "svg":
            expected, operator = item.get("value"), item.get("operator","equals")
            active, other = item.get("active_icon",""), item.get("other_icon","")
            if not isinstance(expected,str) or not 1<=len(expected)<=120 or operator not in ("equals","contains") or active not in (*DYNAMIC_ICONS,"") or other not in (*DYNAMIC_ICONS,""):
                raise ValueError("Invalid dynamic icon mapping")
            label.update(value=expected,operator=operator,active_icon=active,other_icon=other)
        labels.append(label)
    if len(labels)>128:
        raise ValueError("Too many dynamic labels")
    if len(bindings) > 128 or len(displays) > 64 or len(leds) > 128:
        raise ValueError("Profile exceeds Studio limits")
    memory = raw.get("memory_entity","")
    if not isinstance(memory,str) or memory and (not _ENTITY.fullmatch(memory) or not memory.startswith("sensor.")):
        raise ValueError("Invalid memory sensor entity")
    detector = raw.get("media_detector", {})
    if not isinstance(detector, dict):
        raise ValueError("Invalid media detector")
    detector = {k: detector.get(k, "") for k in ("primary", "fallback")}
    if any(not isinstance(v,str) or v and (not _ENTITY.fullmatch(v) or not v.startswith("media_player.")) for v in detector.values()):
        raise ValueError("Media detector requires media player entities")
    if detector["primary"] and detector["primary"] == detector["fallback"]:
        raise ValueError("Choose different primary and fallback players")
    return {"media_detector":detector, "device_id":d, "enabled":raw.get("enabled") is True, "bindings":bindings, "displays":displays, "leds":leds, "labels":labels, "memory_entity":memory}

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

def led_appearance(binding, state, lookup=None):
    for rule in binding.get("conditions", []):
        source = lookup(rule["entity"]) if rule.get("entity") and lookup else state
        if match_value(scalar_value(source, rule["attribute"]), rule["value"], rule["operator"]):
            return rule["color"], rule["brightness"]
    active = match_value(scalar_value(state,binding.get("attribute","")),binding["active"],"equals")
    return (binding["on"],binding["brightness"]) if active else (binding["off"],binding.get("other_brightness",binding["brightness"]))

def label_topic(device, binding):
    if not _BUTTON.fullmatch(binding["button"]) or binding["field"] not in ("label","toplabel","svg"):
        raise ValueError("Invalid label address")
    return f"buttonplus/{device_id(device)}/button/{binding['button']}/{binding['field']}/set"

def tracked_entities(binding):
    return {binding["entity"]} | {r["entity"] for r in binding.get("conditions",[]) if r.get("entity")}

def label_payload(binding,state):
    if binding["field"]=="svg":
        key = binding["active_icon"] if match_value(scalar_value(state,binding["attribute"]),binding["value"],binding["operator"]) else binding["other_icon"]
        return dynamic_svg(key)
    return formatted_value(state,binding)
