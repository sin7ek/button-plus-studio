"""Button+ Studio integration."""
from pathlib import Path
import logging
import asyncio
import time
import aiohttp
from collections import deque
from types import SimpleNamespace
from .media import detect, wants_queue, signature, queue_details
from datetime import datetime, timezone

import voluptuous as vol
from homeassistant.components import mqtt, frontend, panel_custom, websocket_api as ws
from homeassistant.components.http import StaticPathConfig
from homeassistant.core import callback
from homeassistant.helpers.storage import Store
from homeassistant.helpers import device_registry as dr
from .discovery import discover_devices
from .device import config_url
from .model import device_id
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from .device import read_config, apply_layout
from homeassistant.helpers.event import async_track_state_change_event
from .const import DOMAIN, PANEL, VERSION
from .model import parse_event, validate_profile, matching_action, action_status, display_topic, display_payload, parse_display_state, led_topic, led_payload, led_messages, led_appearance, formatted_value, label_topic, resolve_action, repeat_allowed, REPEAT_ACTIONS, tracked_entities, label_payload

_LOGGER = logging.getLogger(__name__)

class Runtime:
    def __init__(self, hass):
        self.hass = hass
        self.store = Store(hass, 1, DOMAIN)
        self.profiles = {}
        self.known_addresses = {}
        self.events = deque(maxlen=150)
        self.unsub = []
        self.display_values = {}
        self.save_lock = asyncio.Lock()
        self.write_lock = asyncio.Lock()
        self.untrack = None
        self.last = {}
        self.led_lock = asyncio.Lock()
        self.generation = 0
        self.repeat_at = {}
        self.held = set()
        self.inflight = set()
        self.media_status = {}
        self.media_cache = {}
        self.media_tasks = {}

    async def start(self):
        saved = await self.store.async_load() or {}
        for identifier,address in saved.get("known_addresses", {}).items():
            try:
                device_id(identifier)
                config_url(address)
                self.known_addresses[identifier] = address
            except ValueError:
                continue
        for raw in saved.get("profiles", []):
            try:
                profile = validate_profile(raw)
                self.profiles[profile["device_id"]] = profile
            except (ValueError, TypeError, AttributeError):
                _LOGGER.warning("Skipping invalid Studio profile")
        self.unsub.append(await mqtt.async_subscribe(self.hass, "buttonplus/+/button/+/pushbutton", self.receive))
        self.unsub.append(await mqtt.async_subscribe(self.hass, "buttonplus/+/displayitem/+/value/state", self.receive_display))
        self.track()

    def discovered(self):
        observed = set(self.display_values) | {event["device"] for event in self.events} | set(self.profiles)
        registry = dr.async_get(self.hass)
        devices = [d for entry in self.hass.config_entries.async_entries("mqtt")
                   for d in dr.async_entries_for_config_entry(registry, entry.entry_id)]
        return discover_devices(observed, self.known_addresses, devices)

    async def remember(self, identifier, address):
        async with self.save_lock:
            if self.known_addresses.get(identifier) == address:
                return
            addresses = {**self.known_addresses, identifier:address}
            if len(addresses) > 64:
                addresses.pop(next(iter(addresses)))
            await self.store.async_save({"profiles":list(self.profiles.values()), "known_addresses":addresses})
            self.known_addresses = addresses

    @callback
    def receive(self, message):
        parsed = parse_event(message.topic, message.payload)
        if not parsed:
            return
        device, button, event = parsed
        profile = self.profiles.get(device)
        retained = getattr(message, "retain", False)
        record = {"time":datetime.now(timezone.utc).isoformat(timespec="milliseconds"), "device":device, "button":button, "event":event, "result":action_status(profile, button, event, retained)}
        self.events.appendleft(record)
        action = matching_action(profile, button, event)
        key = (device, button)
        if not retained and event in ("click", "release"):
            self.held.discard(key)
        if action and not retained:
            record["action"] = action["service"] + " → " + action["entity"]
            now = time.monotonic()
            entity = action["entity"]
            repeat = event in ("longpress","longrepeat")
            if repeat and not repeat_allowed(action,event,self.repeat_at.get(entity,-100),now,key in self.held):
                record["result"] = "Repeat limited"
                return
            if entity in self.inflight:
                record["result"] = "Previous action still running"
                return
            if repeat:
                self.held.add(key)
            if action["service"] in REPEAT_ACTIONS:
                self.repeat_at[entity] = now
            self.inflight.add(entity)
            self.hass.async_create_task(self.execute_serial(action, record))

    @callback
    def receive_display(self, message):
        parsed = parse_display_state(message.topic, message.payload)
        if not parsed:
            return
        device, item, value = parsed
        if device not in self.display_values and len(self.display_values) >= 32:
            self.display_values.pop(next(iter(self.display_values)))
        self.display_values.setdefault(device, {})[item] = value
        if len(self.display_values[device]) > 128:
            self.display_values[device].pop(next(iter(self.display_values[device])))

    async def execute_serial(self, action, record):
        try:
            await self.execute(action, record)
        finally:
            self.inflight.discard(action["entity"])

    async def execute(self, action, record=None):
        try:
            state = self.hass.states.get(action["entity"])
            if not state or state.state in ("unknown","unavailable"):
                raise ValueError("HA entity not available")
            domain, service, data = resolve_action(action, state)
            if not self.hass.services.has_service(domain, service):
                raise ValueError("HA service not available")
            await self.hass.services.async_call(domain, service, data, blocking=True)
        except Exception as err:
            _LOGGER.exception("Button+ Studio action failed")
            result = "Failed: " + type(err).__name__ + ": " + str(err)[:160]
            if record is not None:
                record["result"] = result
            return {"ok":False, "message":result}
        if record is not None:
            record["result"] = "HA service completed"
        return {"ok":True, "message":"HA service completed (physical state not verified)"}

    @callback
    def track(self):
        if self.untrack:
            self.untrack()
            self.untrack = None
        entities = {entity for p in self.profiles.values() if p["enabled"] for b in p["displays"] + p["leds"] + p["labels"] for entity in tracked_entities(b)}
        self.generation += 1
        self.clear_media()
        for profile in self.profiles.values():
            if profile["enabled"]:
                entities.update(self.media_entities(profile))
                self.update_media(profile)
        self.repeat_at.clear()
        self.held.clear()
        self.last.clear()
        if entities:
            self.untrack = async_track_state_change_event(self.hass, entities, self.changed)
            for entity in entities:
                self.publish(entity)

    @callback
    def changed(self, event):
        entity = event.data["entity_id"]
        for profile in self.profiles.values():
            if profile["enabled"] and entity in self.media_entities(profile):
                self.update_media(profile)
        self.publish(entity)

    def media_entities(self, profile):
        return {v for v in profile.get("media_detector", {}).values() if v}

    def clear_media(self):
        for _, task in self.media_tasks.values():
            task.cancel()
        self.media_tasks.clear()
        self.media_cache.clear()
        self.media_status.clear()

    def update_media(self, profile):
        if not self.media_entities(profile):
            return
        identifier = profile["device_id"]
        detector = profile["media_detector"]
        primary = self.hass.states.get(detector["primary"]) if detector["primary"] else None
        fallback = self.hass.states.get(detector["fallback"]) if detector["fallback"] else None
        key = signature(primary)
        cached = self.media_cache.get(identifier)
        queue = cached[1] if cached and cached[0] == key else None
        if not wants_queue(primary):
            self.media_cache.pop(identifier, None)
            task = self.media_tasks.pop(identifier, None)
            if task:
                task[1].cancel()
            queue = None
        elif self.hass.services.has_service("music_assistant", "get_queue"):
            pending = self.media_tasks.get(identifier)
            if pending and pending[0] != key:
                pending[1].cancel()
                self.media_tasks.pop(identifier, None)
                pending = None
            if not pending and (not cached or cached[0] != key or
                                (queue is None and time.monotonic() - cached[2] >= 10)):
                task = self.hass.async_create_task(self.query_media(identifier, detector["primary"], key, self.generation))
                self.media_tasks[identifier] = (key, task)
        self.media_status[identifier] = detect(primary, fallback, queue)

    async def query_media(self, identifier, entity, key, generation):
        task = asyncio.current_task()
        result = None
        try:
            await asyncio.sleep(0.25)
            response = await asyncio.wait_for(self.hass.services.async_call(
                "music_assistant", "get_queue", {"entity_id":entity},
                blocking=True, return_response=True), timeout=5)
            result = queue_details(response, entity, self.hass.states.get(entity))
        except asyncio.CancelledError:
            raise
        except Exception:
            # URLs in service responses may contain credentials; never log them.
            _LOGGER.debug("Music Assistant queue lookup unavailable; using state fallback")
        finally:
            if self.media_tasks.get(identifier, (None, None))[1] is task:
                self.media_tasks.pop(identifier, None)
        if generation != self.generation or signature(self.hass.states.get(entity)) != key:
            return
        profile = self.profiles.get(identifier)
        if not profile or not profile["enabled"] or not wants_queue(self.hass.states.get(entity)):
            return
        self.media_cache[identifier] = (key, result, time.monotonic())
        self.update_media(profile)
        self.publish(entity)

    def binding_state(self, profile, entity, attribute=""):
        state = self.hass.states.get(entity)
        if not attribute.startswith("studio_media_") or entity not in self.media_entities(profile):
            return state
        media = self.media_status.get(profile["device_id"], {})
        if not media:
            return state
        return SimpleNamespace(state="detected",
                               attributes={**(state.attributes if state else {}),
                                   "studio_media_provider":media["provider"] if media["route"] != "none" else "",
                                   "studio_media_quality":media["quality"],
                                   "studio_media_source":media["key"] if media["route"] != "none" else ""})

    @callback
    def publish(self, entity):
        for profile in self.profiles.values():
            if not profile["enabled"]:
                continue
            media_changed = entity in self.media_entities(profile)
            for binding in profile["displays"]:
                if binding["entity"] != entity and not (media_changed and binding.get("attribute","").startswith("studio_media_") and binding["entity"] in self.media_entities(profile)):
                    continue
                payload = formatted_value(self.binding_state(profile,binding["entity"],binding.get("attribute","")),binding)
                topic = display_topic(profile["device_id"], binding["id"])
                if self.last.get(topic) != payload:
                    self.last[topic] = payload
                    self.hass.async_create_task(mqtt.async_publish(self.hass, topic, payload, qos=0, retain=True))
            for binding in profile["labels"]:
                if binding["entity"] != entity and not (media_changed and binding.get("attribute","").startswith("studio_media_") and binding["entity"] in self.media_entities(profile)):
                    continue
                payload = label_payload(binding,self.binding_state(profile,binding["entity"],binding.get("attribute","")))
                topic = label_topic(profile["device_id"],binding)
                if self.last.get(topic) != payload:
                    self.last[topic] = payload
                    self.hass.async_create_task(mqtt.async_publish(self.hass,topic,payload,qos=0,retain=True))
            for binding in profile["leds"]:
                if entity not in tracked_entities(binding) and not (media_changed and binding.get("auto_source")):
                    continue
                topic = led_topic(profile["device_id"], binding["button"], binding["side"])
                color, brightness = led_appearance(binding,self.hass.states.get(binding["entity"]),self.hass.states.get)
                media = self.media_status.get(profile["device_id"], {})
                if binding.get("auto_source") and media.get("playing"):
                    color, brightness = media["color"], binding["brightness"]
                desired = (color, binding["transport"], brightness)
                if self.last.get(topic) != desired:
                    self.last[topic] = desired
                    self.hass.async_create_task(self.sync_led(profile["device_id"], binding, topic, desired, self.generation))

    async def sync_led(self, identifier, binding, key, desired, generation):
        async with self.led_lock:
            if generation != self.generation or self.last.get(key) != desired:
                return
            try:
                for topic, payload in led_messages(identifier, {**binding,"brightness":desired[2]}, desired[0]):
                    if generation != self.generation or self.last.get(key) != desired:
                        return
                    await mqtt.async_publish(self.hass, topic, payload, qos=0, retain=True)
            except Exception:
                if generation == self.generation and self.last.get(key) == desired:
                    self.last.pop(key, None)
                _LOGGER.exception("Button+ Studio LED publish failed")

    def stop(self):
        self.generation += 1
        self.clear_media()
        for unsub in self.unsub:
            unsub()
        self.unsub.clear()
        if self.untrack:
            self.untrack()

async def async_setup(hass, config):
    await hass.http.async_register_static_paths([StaticPathConfig("/button-plus-studio-assets", str(Path(__file__).parent / "www"), False)])
    ws.async_register_command(hass, test_action)
    ws.async_register_command(hass, test_led)
    ws.async_register_command(hass, get_state)
    ws.async_register_command(hass, save_profile)
    ws.async_register_command(hass, get_device_config)
    ws.async_register_command(hass, get_discovered)
    ws.async_register_command(hass, write_device_layout)
    return True

async def async_setup_entry(hass, entry):
    runtime = Runtime(hass)
    await runtime.start()
    hass.data[DOMAIN] = runtime
    await panel_custom.async_register_panel(hass, webcomponent_name="button-plus-studio", frontend_url_path=PANEL,
        module_url=f"/button-plus-studio-assets/studio.js?v={VERSION}", sidebar_title="Button+ Studio",
        sidebar_icon="mdi:gesture-tap-button", require_admin=True, config={})
    return True

async def async_unload_entry(hass, entry):
    runtime = hass.data.pop(DOMAIN)
    runtime.stop()
    frontend.async_remove_panel(hass, PANEL)
    return True

@ws.websocket_command({vol.Required("type"): DOMAIN + "/state"})
@ws.require_admin
@callback
def get_state(hass, connection, msg):
    runtime = hass.data.get(DOMAIN)
    if not runtime:
        connection.send_error(msg["id"], "not_loaded", "Integration is not loaded")
        return
    connection.send_result(msg["id"], {"profiles":list(runtime.profiles.values()), "events":list(runtime.events), "display_values":runtime.display_values, "media_status":runtime.media_status, "observed_ids":sorted(set(runtime.display_values)|{e["device"] for e in runtime.events}|set(runtime.profiles))})

@ws.websocket_command({vol.Required("type"): DOMAIN + "/save", vol.Required("profile"): dict})
@ws.require_admin
@ws.async_response
async def save_profile(hass, connection, msg):
    runtime = hass.data.get(DOMAIN)
    if not runtime:
        connection.send_error(msg["id"], "not_loaded", "Integration is not loaded")
        return
    try:
        profile = validate_profile(msg["profile"])
        async with runtime.save_lock:
            profiles = {**runtime.profiles, profile["device_id"]:profile}
            await runtime.store.async_save({"profiles":list(profiles.values()), "known_addresses":runtime.known_addresses})
            runtime.profiles = profiles
            runtime.track()
    except (ValueError, TypeError, AttributeError) as err:
        connection.send_error(msg["id"], "invalid_profile", str(err))
        return
    connection.send_result(msg["id"], profile)

@ws.websocket_command({vol.Required("type"): DOMAIN + "/read_config", vol.Required("address"): str})
@ws.require_admin
@ws.async_response
async def get_device_config(hass, connection, msg):
    """Fetch existing JSON over the HA LAN connection, never write."""
    if DOMAIN not in hass.data:
        connection.send_error(msg["id"], "not_loaded", "Integration is not loaded")
        return
    try:
        config = await read_config(async_get_clientsession(hass), msg["address"])
    except (aiohttp.ClientError, TimeoutError):
        connection.send_error(msg["id"], "device_unreachable", "Could not reach Button+ at this address")
        return
    except ValueError as err:
        connection.send_error(msg["id"], "invalid_config", str(err))
        return
    try:
        await hass.data[DOMAIN].remember(config["core"].get("deviceid") or config["info"].get("id"), msg["address"].strip())
    except Exception:
        _LOGGER.warning("Button+ Studio could not remember device address")
    connection.send_result(msg["id"], config)

@ws.websocket_command({vol.Required("type"): DOMAIN + "/write_layout",
                       vol.Required("address"): str, vol.Required("device_id"): str,
                       vol.Required("baseline"): dict, vol.Required("draft"): dict})
@ws.require_admin
@ws.async_response
async def write_device_layout(hass, connection, msg):
    runtime = hass.data.get(DOMAIN)
    if not runtime:
        connection.send_error(msg["id"], "not_loaded", "Integration is not loaded")
        return
    if runtime.write_lock.locked():
        connection.send_error(msg["id"], "busy", "Another layout write is running")
        return
    async with runtime.write_lock:
        try:
            result = await apply_layout(async_get_clientsession(hass), msg["address"],
                                        msg["device_id"], msg["baseline"], msg["draft"])
        except (aiohttp.ClientError, TimeoutError):
            connection.send_error(msg["id"], "device_unreachable", "Preflight could not read device; no write sent")
            return
        except ValueError as err:
            connection.send_error(msg["id"], "invalid_layout", str(err))
            return
    connection.send_result(msg["id"], result)

@ws.websocket_command({vol.Required("type"): DOMAIN + "/discover"})
@ws.require_admin
@callback
def get_discovered(hass, connection, msg):
    runtime = hass.data.get(DOMAIN)
    if not runtime:
        connection.send_error(msg["id"], "not_loaded", "Integration is not loaded")
        return
    connection.send_result(msg["id"], runtime.discovered())

@ws.websocket_command({vol.Required("type"): DOMAIN + "/test_action",
                       vol.Required("device_id"): str, vol.Required("binding"): dict})
@ws.require_admin
@ws.async_response
async def test_action(hass, connection, msg):
    runtime = hass.data.get(DOMAIN)
    if not runtime:
        connection.send_error(msg["id"], "not_loaded", "Integration is not loaded")
        return
    try:
        profile = validate_profile({"device_id":msg["device_id"], "bindings":[msg["binding"]]})
    except (ValueError, TypeError, AttributeError) as err:
        connection.send_error(msg["id"], "invalid_binding", str(err))
        return
    connection.send_result(msg["id"], await runtime.execute(profile["bindings"][0]))

@ws.websocket_command({vol.Required("type"): DOMAIN + "/test_led",
                       vol.Required("device_id"): str, vol.Required("button"): str,
                       vol.Required("side"): str, vol.Required("color"): str,
                       vol.Optional("transport", default="custom"): str,
                       vol.Optional("brightness", default=20): int})
@ws.require_admin
@ws.async_response
async def test_led(hass, connection, msg):
    if DOMAIN not in hass.data:
        connection.send_error(msg["id"], "not_loaded", "Integration is not loaded")
        return
    try:
        binding = validate_profile({"device_id":msg["device_id"], "leds":[{"button":msg["button"], "side":msg["side"], "entity":"light.test", "active":"on", "on":msg["color"], "off":"#000000", "transport":msg["transport"], "brightness":msg["brightness"]}]})["leds"][0]
        messages = led_messages(msg["device_id"], binding, binding["on"])
        async with hass.data[DOMAIN].led_lock:
            for topic, payload in messages:
                await mqtt.async_publish(hass, topic, payload, qos=0, retain=False)
    except Exception as err:
        connection.send_error(msg["id"], "led_test_failed", str(err)[:160])
        return
    connection.send_result(msg["id"], {"topic":messages[-1][0], "message":f"{len(messages)} MQTT messages published; physical LED response not verified"})
