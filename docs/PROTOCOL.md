# Protocol notes

## Actual firmware 3.1.7 observations (user-supplied MQTT screenshots/config)

- Button: `buttonplus/<device>/button/<position>-<page>/pushbutton`
- Payload: `{"event_type":"shortpress"}` and `{"event_type":"release"}`.
- Display readback: `buttonplus/<device>/displayitem/<id>/value/state` (numeric text).
- JSON sections: info, core, buttons, displayitems, brokers, sensors.
- Device ID: core.deviceid; hardware layout: info.connectors; V1 psram false.
- Button topic eventtype 0 published on press in configuration examples.
- Display item topic eventtype 15 sets value from MQTT payload.
- Default local schema and HA discovery already enabled.

## Community examples (not hardware validated in Studio)
- Page setting: `buttonplus/<device>/page/set`, payload previous/next/number.
- A config item on page 0 is global; page 1+ is specific.
- Manufacturer notes memory and SVG constraints on V1.

References:
- https://gathering.tweakers.net/forum/list_messages/2201036/13
- https://ivo.schooneman.net/posts/2026/jun./18/button-het-perfecte-smarthome-dashboard/index.html
- https://button.plus/blog/119
- https://contributors.home-assistant.io/frontend/custom-ui/panel/

Studio uses explicit custom display subscriptions so it does not depend on inferred default-schema /set topics. The native firmware config upload endpoint has not been validated; no implementation assumes a path or method. No third-party source code copied.

## 0.2.0 read-only HTTP transport

Community evidence for the physical panel's GET /config endpoint:
https://gathering.tweakers.net/forum/list_messages/2201036/4 (2023-12-23).
HA reads that fixed endpoint only on explicit RFC1918 IPv4 addresses, port 80,
with redirects disabled, 8-second timeout and 512 KiB response limit.
The returned JSON is validated and passed only to an authenticated admin
browser. It is not persisted or logged. Firmware 3.1.7 endpoint compatibility
has not yet been confirmed against the real panel; JSON import remains available.

## 0.3.0 explicit layout writes

The initial tester confirmed successful GET /config on V1 firmware 3.1.7.
The current Homey project's `app.js` and `lib/HttpHelper.js` corroborate POST
`/configsave` with application/json and independent sections (firmware 2+ uses
buttons and displayitems). References:
- https://github.com/AdyRock/com.ady.button_plus/blob/master/app.js
- https://github.com/AdyRock/com.ady.button_plus/blob/master/lib/HttpHelper.js

Studio independently implements this protocol. On Apply layout, it re-reads
the device, checks identity, firmware 3.x, and the original editable sections
against the live device. It sends only changed button/displayitem sections,
never core, broker, Wi-Fi or sensor settings. A conservative 24 KiB payload
limit applies. A single POST is followed by bounded GET readback attempts;
a missing acknowledgement or timeout never triggers a repeated POST.
Exact verification may fail if firmware normalizes fields. In that case the
editor requires a new read rather than overwriting again. Inspect actual
configuration and the backup before further changes. No HA runtime actions
are automatically enabled or saved by Apply layout.

## 0.4.0 RGB indicators

Firmware event types 28 (front) and 29 (wall) accept RGB color payloads.
Studio creates explicit custom topics under buttonplus/studio/<device>/led/<button>/<side>.
The HA runtime sends #RRGGBB retained messages according to an entity's exact
active state, choosing the other color for all other and unavailable states.
The Homey project's app.js independently corroborates the event numbers.
No firmware LEDs are written until Apply layout; no state publications until
the corresponding enabled runtime profile is saved. Actual V1 LED rendering
has not yet been verified. See https://button.plus/support/docs/96.

## 0.5.0 passive discovery and icons

Observed MQTT IDs and HA MQTT device registry entries can suggest a panel. Only a previously successful read or a matching registry RFC1918 IPv4 configuration URL supplies an address. No network scan, automatic device read or write occurs. Templates only add draft layout and no actions. Lightweight SVG icons use the existing button svg field; actual V1 rendering and memory cost require hardware testing.

## 0.6.0 native LED and main color

V1 firmware 3.1.7 manual test confirmed wall LED: buttonplus/<device>/button/<button>/led/wall/{on,brightness,rgb}/set, with on, 100, #00FF00 respectively. Front uses the analogous documented community topic pattern; physical front test pending. See https://gathering.tweakers.net/forum/list_messages/2201036/15. Studio sends all three sequentially for each new desired value, retained for runtime and non-retained for test. Legacy custom subscriptions remain supported. Global main color is a 24-bit integer in core.color; on explicit color edits only, the server copies freshly read core, changes color and verifies exact readback. Other core changes cannot be submitted by the editor.

## 0.7.0 HA-hosted conditional feedback

Native LED messages are unchanged. Rule evaluation, alternate entity dependencies, presets and brightness selection happen in HA. Dynamic text/icon commands use buttonplus/<device>/button/<button>/{label,toplabel,svg}/set; community evidence for svg/set: https://www.ivoschooneman.nl/posts/2026/jun./18/button-het-perfecte-smarthome-dashboard/index.html . Only a small allowlist of generated SVGs can be sent by runtime. These topics and retained empty-icon behavior still require V1 validation. Native virtual pages are not implemented.

## Media detection (0.9.0)
HA-only, no new Button+ protocol: `music_assistant.get_queue` receives the primary entity ID with response requested, and Studio reads the active queue's current item only. It caches the reduced provider/quality result keyed by a hashed track signature and discards stale asynchronous responses on track/profile changes. State-based native fallback needs no service. LED output continues through the existing native or custom RGB path. Virtual text attributes use existing label/display paths. Neither full queue data nor media URLs are added to profile storage or websocket results.
