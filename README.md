# Button+ Studio

Experimental configuration and runtime layer for Button+ wall panels in Home Assistant. Uses the existing MQTT integration; does not replace the manufacturer firmware. Version 0.1.0 is a development preview, not a production-ready HACS release.

## What is implemented

- Single config entry with multiple runtime device profiles.
- Admin-only sidebar panel.
- Import the manufacturer's JSON into browser memory, edit button labels/display fields/pages, export the draft.
- Visual layout preview, HA entity selectors, and discrete button action bindings.
- Explicit navigation configuration for the two display buttons.
- Runtime bindings stored through HA Storage (no firmware broker credentials).
- HA state publication to Studio-owned MQTT topics, only when a profile is enabled.
- Filterable, pausable button event monitor with bounded event history.
- Python protocol/validation tests.

## Quick start (manual development installation)

1. Back up HA and export the complete current JSON directly from the Button+ web UI. Keep it private.
2. Copy the entire `custom_components/button_plus_studio` directory to HA's `/config/custom_components/`.
3. Restart HA. Ensure MQTT is already connected.
4. Settings → Devices & services → Add integration → Button+ Studio. Open the new sidebar panel as administrator.
5. Import a Button+ JSON file. Make a separate draft, assign button and display bindings, and export the modified configuration. The editor only manipulates an in-memory copy; it does not persist or upload the firmware configuration.
6. Review the JSON diff. Verify any credentials in the export are real and not placeholders from a shared/redacted copy. Apply through the manufacturer's existing UI manually, after backing up. Never upload the demo fixture to a real panel.
7. Save runtime bindings while disabled. After checking configuration and ensuring previous automations won't duplicate actions, enable runtime and save again. Test one harmless light before connecting covers, heating, scripts, etc.

A profile can be reopened without importing JSON to disable runtime actions and inspect its stored bindings. Reimport the device JSON to edit layout again. Device configuration and runtime bindings are deliberately separate.

## Safety and current limitations

- No automatic device upload, firmware flashing, or direct HTTP access; configuration API is not yet verified.
- No live HA or physical Button+ integration test has been performed. Python tests cover pure protocol/validation only, JS syntax is checked separately.
- Hardware preview assumes the initial main display + three BAR layout. Other layouts are not yet validated. Fonts use local Manrope/IBM Plex Mono if present, with system fallback; no external font request.
- Preview labels/positions are approximate; SVG icons, LED binding, drag-and-drop, live display rendering, diagnostics/heap budgets and discovery are future work.
- Explicit events only. `shortpress` and `release` observed on firmware 3.1.7; other event names are candidates and must be confirmed. Avoid binding both click and shortpress to the same toggle. No arbitrary service payload or templating.
- MQTT QoS 0 as observed. The monitor polls HA every 2 seconds and logs a maximum of 150 button events. No state-event flood.
- Retained state values are published only under Studio-owned topics. They remain at the broker after disabling; no new publication happens while disabled. No retained button commands are executed.
- Configuration draft is not stored by the backend. The user's own browser handles local export and upload.
- This is a development preview; repository publication does not imply a stable or HACS-validated release.

## Development

```sh
python -m unittest discover -s tests -v
node --check custom_components/button_plus_studio/www/studio.js
python -m compileall -q custom_components
```

See [project status](PROJECT_STATUS.md) and [protocol notes](docs/PROTOCOL.md).
