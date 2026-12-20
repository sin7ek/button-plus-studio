"""Button+ Studio integration."""
from pathlib import Path
import logging
from collections import deque
from datetime import datetime, timezone

import voluptuous as vol
from homeassistant.components import mqtt, frontend, panel_custom, websocket_api as ws
from homeassistant.components.http import StaticPathConfig
from homeassistant.core import callback
from homeassistant.helpers.storage import Store
from homeassistant.helpers.event import async_track_state_change_event
from .const import DOMAIN, PANEL, VERSION
from .model import parse_event, validate_profile, matching_action, display_topic, display_payload

_LOGGER = logging.getLogger(__name__)

class Runtime:
    def __init__(self, hass):
        self.hass = hass
        self.store = Store(hass, 1, DOMAIN)
        self.profiles = {}
        self.events = deque(maxlen=150)
        self.unsub = None
        self.untrack = None
        self.last = {}

    async def start(self):
        saved = await self.store.async_load() or {}
        for raw in saved.get("profiles", []):
            try:
                profile = validate_profile(raw)
                self.profiles[profile["device_id"]] = profile
            except (ValueError, TypeError, AttributeError):
                _LOGGER.warning("Skipping invalid Studio profile")
        self.unsub = await mqtt.async_subscribe(self.hass, "buttonplus/+/button/+/pushbutton", self.receive)
        self.track()

    @callback
    def receive(self, message):
        parsed = parse_event(message.topic, message.payload)
        if not parsed:
            return
        device, button, event = parsed
        self.events.appendleft({"time":datetime.now(timezone.utc).isoformat(), "device":device, "button":button, "event":event})
        action = matching_action(self.profiles.get(device), button, event)
        if action and not getattr(message, "retain", False):
            self.hass.async_create_task(self.execute(action))

    async def execute(self, action):
        domain, service = action["service"].split(".")
        try:
            await self.hass.services.async_call(domain, service, {"entity_id":action["entity"]}, blocking=True)
        except Exception:
            _LOGGER.exception("Button+ Studio action failed")

    @callback
    def track(self):
        if self.untrack:
            self.untrack()
            self.untrack = None
        entities = {b["entity"] for p in self.profiles.values() if p["enabled"] for b in p["displays"]}
        self.last.clear()
        if entities:
            self.untrack = async_track_state_change_event(self.hass, entities, self.changed)
            for entity in entities:
                self.publish(entity)

    @callback
    def changed(self, event):
        self.publish(event.data["entity_id"])

    @callback
    def publish(self, entity):
        state = self.hass.states.get(entity)
        payload = display_payload(state.state if state else None)
        for profile in self.profiles.values():
            if not profile["enabled"]:
                continue
            for binding in profile["displays"]:
                if binding["entity"] != entity:
                    continue
                topic = display_topic(profile["device_id"], binding["id"])
                if self.last.get(topic) != payload:
                    self.last[topic] = payload
                    self.hass.async_create_task(mqtt.async_publish(self.hass, topic, payload, qos=0, retain=True))

    def stop(self):
        if self.unsub:
            self.unsub()
        if self.untrack:
            self.untrack()

async def async_setup(hass, config):
    await hass.http.async_register_static_paths([StaticPathConfig("/button-plus-studio-assets", str(Path(__file__).parent / "www"), False)])
    ws.async_register_command(hass, get_state)
    ws.async_register_command(hass, save_profile)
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
    connection.send_result(msg["id"], {"profiles":list(runtime.profiles.values()), "events":list(runtime.events)})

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
        profiles = {**runtime.profiles, profile["device_id"]:profile}
        await runtime.store.async_save({"profiles":list(profiles.values())})
        runtime.profiles = profiles
        runtime.track()
    except (ValueError, TypeError, AttributeError) as err:
        connection.send_error(msg["id"], "invalid_profile", str(err))
        return
    connection.send_result(msg["id"], profile)
