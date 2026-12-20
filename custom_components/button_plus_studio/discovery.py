"""Passive Button+ discovery from HA MQTT device metadata and observations."""
from urllib.parse import urlsplit
from .device import config_url
from .model import device_id

def address_from_url(url):
    try:
        parts = urlsplit(url or "")
        if parts.scheme not in ("http", "https") or parts.username or parts.password:
            return None
        address = parts.hostname
        config_url(address)
        return address
    except (ValueError, AttributeError):
        return None

def discover_devices(observed, known, registry_devices):
    """No connection attempts, scans, or hostname resolution."""
    devices = {}
    for identifier in set(observed) | set(known):
        try:
            device_id(identifier)
        except ValueError:
            continue
        devices[identifier] = {"id":identifier, "name":identifier, "address":known.get(identifier), "source":"Seen on MQTT" if identifier in observed else "Previously read"}
    for dev in registry_devices:
        for domain, identifier in getattr(dev, "identifiers", ()):
            if domain != "mqtt" or not isinstance(identifier,str):
                continue
            if identifier not in devices and not identifier.startswith("btn_"):
                continue
            try:
                device_id(identifier)
            except ValueError:
                continue
            row = devices.setdefault(identifier, {"id":identifier,"name":identifier,"address":None})
            row["name"] = getattr(dev,"name_by_user",None) or getattr(dev,"name",None) or identifier
            row["address"] = address_from_url(getattr(dev,"configuration_url",None)) or row["address"]
            row["source"] = "HA MQTT registry"
    return sorted(devices.values(), key=lambda d: (not bool(d["address"]),d["name"].casefold(),d["id"]))[:64]
