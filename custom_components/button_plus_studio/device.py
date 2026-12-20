"""Read-only local Button+ firmware configuration transport."""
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
