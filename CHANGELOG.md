# Changelog

All notable changes to Button+ Studio.

## 0.9.3 — 2026-12-22

- Added version history to the Home Assistant sidebar panel, accessible from the version button.
- Added a repository changelog and automatic GitHub release notes for HACS updates after CI passes.

> Documentation and UI only. No runtime or firmware configuration changes.

## 0.9.2 — 2026-12-21

- Added layout write diagnostics with HTTP status, successful readback count, section counts and differences per item.
- Extended post-write readback waiting to allow the device to settle after reboot; no automatic POST retries.

> Readback mismatch remains a blocking error; the report omits MQTT payloads and broker credentials.

## 0.9.1 — 2026-12-21

- Added Restore draft using a newly read device baseline.
- Restore stages only buttons and display items, preserving current core, brokers, sensors and HA runtime.

## 0.9.0 — 2026-12-20

- Added optional Music Assistant primary player and native HA fallback player.
- Detect current queue stream provider and quality; automatically color front or wall LEDs.
- Added virtual provider, source and stream-quality attributes for display fields and dynamic labels.

> Music Assistant is optional. Native quality-sensor fallback and virtual pages are not yet implemented.

## 0.8.0

- Added grouped media actions, live source/EQ selectors and optional restricted cycling.
- Added repeat/shuffle, explicit playback and power actions, and configured-event overview.

## 0.7.0

- Added conditional LED colors and independent brightness, dynamic labels/icons and scalar attribute formatting.
- Added bounded volume and dim actions, repeat throttling, Learn mode and resource counts with optional HA heap sensor.

## 0.6.0

- Added native RGB and brightness commands per LED side, legacy binding migration and explicit global text-color editing.

## 0.5.1

- Added per-event runtime results, direct HA action testing and explicit LED publish testing.

## 0.5.0

- Added searchable entity pickers, page templates, built-in SVG icons, passive device discovery and editor cleanup.

## 0.4.0

- Added drag/resize, page duplication and deletion, RGB state rules and preview.

## 0.3.0

- Added explicit partial layout writes with stale-config preflight, protected sections and readback verification.

## 0.2.0

- Added local device reads, saved runtime profiles and live display feedback.

## 0.1.0

- Initial development preview with the HA sidebar editor, JSON import/export and MQTT-based runtime.
