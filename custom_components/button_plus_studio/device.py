"""Local Button+ firmware configuration transport."""
import ipaddress
import json

from .model import device_id

MAX_CONFIG_BYTES = 512 * 1024
_LOCAL_NETWORKS = tuple(ipaddress.ip_network(n) for n in ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16"))

def config_url(address: str) -> str:
    """Only allow explicit RFC1918 IPv4 addresses, port 80, fixed path."""
    try:
        ip = ipaddress.IPv4Address(address.strip())
    except (ValueError, AttributeError):
        raise ValueError("Enter a local IPv4 address, not a URL or hostname") from None
    if not any(ip in network for network in _LOCAL_NETWORKS):
        raise ValueError("Only RFC1918 local IPv4 addresses are supported")
    return f"http://{ip}/config"

def decode_config(body: bytes) -> dict:
    if len(body) > MAX_CONFIG_BYTES:
        raise ValueError("Device configuration exceeds size limit")
    try:
        data = json.loads(body)
    except (ValueError, UnicodeError):
        raise ValueError("The device did not return valid JSON") from None
    if not isinstance(data, dict) or not isinstance(data.get("core"), dict):
        raise ValueError("Not a Button+ configuration")
    info = data.get("info")
    if not isinstance(info, dict):
        raise ValueError("Missing Button+ device information")
    device_id(data["core"].get("deviceid") or info.get("id"))
    for name in ("buttons", "displayitems", "brokers"):
        if not isinstance(data.get(name), list) or not all(isinstance(x, dict) for x in data[name]):
            raise ValueError(f"Unsupported Button+ configuration: {name}")
    return data

async def read_config(session, address):
    """GET only: no redirects, no mutations, no logging of credentials."""
    import aiohttp
    async with session.get(config_url(address), timeout=aiohttp.ClientTimeout(total=8),
                           allow_redirects=False, headers={"Accept":"application/json"}) as response:
        if response.status != 200:
            raise ValueError(f"Button+ returned HTTP {response.status}")
        body = bytearray()
        async for chunk in response.content.iter_chunked(16384):
            body.extend(chunk)
            if len(body) > MAX_CONFIG_BYTES:
                raise ValueError("Device configuration exceeds size limit")
        return decode_config(bytes(body))

LAYOUT_SECTIONS = ("buttons", "displayitems")
MAX_WRITE_BYTES = 24 * 1024  # conservative initial V1 per-request budget

def layout_sections(config):
    return {key: config[key] for key in LAYOUT_SECTIONS}

def prepare_layout_write(current, expected_id, baseline, draft):
    """Produce only changed layout sections after checking for stale edits."""
    actual_id = current["core"].get("deviceid") or current["info"].get("id")
    if device_id(expected_id) != actual_id:
        raise ValueError("Device ID changed; read the correct panel again")
    firmware = str(current["info"].get("firmware", ""))
    if not firmware.startswith("3."):
        raise ValueError("Direct writes are currently limited to firmware 3.x")
    if not isinstance(baseline, dict) or not isinstance(draft, dict):
        raise ValueError("Missing layout baseline or draft")
    color_edit = "core_color" in baseline or "core_color" in draft
    keys = set(LAYOUT_SECTIONS) | ({"core_color"} if color_edit else set())
    for value in (baseline, draft):
        if set(value) != keys:
            raise ValueError("Only buttons, displayitems and explicit main color may be edited")
        if color_edit and (type(value["core_color"]) is not int or not 0 <= value["core_color"] <= 0xFFFFFF):
            raise ValueError("Invalid main color")
        if any(not isinstance(value[k], list) or not all(isinstance(x, dict) for x in value[k]) for k in LAYOUT_SECTIONS):
            raise ValueError("Invalid layout section")
    if {k: baseline[k] for k in LAYOUT_SECTIONS} != layout_sections(current):
        raise ValueError("Layout changed on device since last read; reload before writing")
    if color_edit and baseline["core_color"] != current["core"].get("color"):
        raise ValueError("Main color changed on device since last read; reload before writing")
    for section, key, limit in (("buttons","buttonid",128),("displayitems","displayitemid",64)):
        items = draft[section]
        ids = [str(x.get(key, "")) for x in items]
        if len(items) > limit or any(not item for item in ids) or len(set(ids)) != len(ids):
            raise ValueError(f"Invalid or duplicate IDs in {section}")
    changed = {key: draft[key] for key in LAYOUT_SECTIONS if draft[key] != current[key]}
    if color_edit and draft["core_color"] != baseline["core_color"]:
        # Never accept a client-supplied core object. Preserve every freshly read field.
        changed["core"] = {**current["core"], "color": draft["core_color"]}
    if len(json.dumps(changed, ensure_ascii=False, separators=(",",":")).encode()) > MAX_WRITE_BYTES:
        raise ValueError("Layout change exceeds conservative 24 KiB write limit")
    return changed

async def apply_layout(session, address, expected_id, baseline, draft):
    """Single POST of changed sections; always check result using GET.

    Never send broker, Wi-Fi or sensor configuration. Core is sent only for an
    explicit main-color edit with all other core fields preserved. Never automatically
    retry the POST, even if its response is lost.
    """
    import asyncio
    import aiohttp

    current = await read_config(session, address)
    changed = prepare_layout_write(current, expected_id, baseline, draft)
    if not changed:
        return {"verified": True, "config": current, "changed": []}
    url = config_url(address).removesuffix("/config") + "/configsave"
    post_problem = None
    try:
        async with session.post(url, data=json.dumps(changed, ensure_ascii=False, separators=(",",":")).encode(),
                                headers={"Content-Type":"application/json"}, timeout=aiohttp.ClientTimeout(total=15),
                                allow_redirects=False) as response:
            if response.status != 200:
                post_problem = f"HTTP {response.status}"
    except (aiohttp.ClientError, TimeoutError):
        post_problem = "POST response unavailable"
    # The panel may reinitialize; only retry the safe read operation.
    latest = None
    for attempt in range(5):
        await asyncio.sleep(1 if attempt == 0 else 2)
        try:
            latest = await read_config(session, address)
        except (aiohttp.ClientError, TimeoutError, ValueError):
            continue
        actual_id = latest["core"].get("deviceid") or latest["info"].get("id")
        if actual_id != expected_id:
            break
        if all(latest[k] == changed[k] for k in changed):
            protected_changed = any(latest.get(k) != current.get(k) for k in ("core","brokers","sensors","buttons","displayitems") if k not in changed)
            if not protected_changed:
                return {"verified": True, "config": latest, "changed": list(changed)}
            return {"verified": False, "reason": "Unexpected change in protected settings; inspect panel manually"}
    return {"verified": False, "reason": (post_problem + "; " if post_problem else "") +
            "Readback did not confirm exact layout. Do not retry until you read the device again."}
