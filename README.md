# Button+ Studio

Experimental configuration and runtime layer for Button+ wall panels in Home Assistant. Uses the existing MQTT integration; does not replace the manufacturer firmware. Version 0.6.0 is a development preview, not a production-ready HACS release.

## What is implemented

- Single config entry with multiple runtime device profiles.
- Admin-only sidebar panel.
- Import the manufacturer's JSON into browser memory, edit button labels/display fields/pages, export the draft.
- Visual layout preview with live existing MQTT display values, HA entity selectors, and discrete button action bindings.
- Local device import and original backup export; changed-section indicator and reset.
- Explicit Apply layout for changed buttons/displayitems, with preflight conflict detection and readback verification.
- Drag and horizontally resize display fields, duplicate/delete pages (layout only), and configure front/wall RGB feedback from an HA entity state.
- Search HA entities by friendly name, entity ID or current state, with service-domain filtering and a bounded results list.
- Add non-destructive Home, Energy, Audio and Climate page templates; choose from 15 lightweight SVG button icons.
- Passive device discovery from observed MQTT traffic, HA MQTT device registry and previously read local addresses.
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
5. Select a detected panel (if its local address is known), or enter the local panel IPv4 address, and click Read device, or import a Button+ JSON file. Download the original backup before editing. Make a separate draft, assign button and display bindings, and export the modified configuration. The editor manipulates an in-memory copy until you explicitly click Apply layout. JSON file imports remain export-only; read from the panel to establish a live baseline.
6. Review the JSON diff. Verify any credentials in the export are real and not placeholders from a shared/redacted copy. For a config loaded directly from the panel, click Apply layout, confirm, and wait for readback verification. Alternatively apply through the manufacturer's existing UI manually, after backing up. Never upload the demo fixture to a real panel.
7. Save runtime bindings while disabled. After checking configuration and ensuring previous automations won't duplicate actions, enable runtime and save again. Test one harmless light before connecting covers, heating, scripts, etc.

A profile can be reopened without importing JSON to disable runtime actions and inspect its stored bindings. Reimport the device JSON to edit layout again. Device configuration and runtime bindings are deliberately separate.

## Safety and current limitations

- Firmware 3.1.7 GET /config confirmed. Direct layout writes use POST /configsave, only changed buttons/displayitems or an explicitly edited global main color, with no POST retries, 24 KiB payload cap and readback verification. A single physical label change was verified by the initial tester. Other changes need testing. No firmware flashing or automatic upload.
- Version 0.1.0 was reported running in HA by the initial tester. A physical label change was confirmed in 0.3.0; 0.4.0 and 0.5.0 have not yet been validated on physical hardware or a real HA frontend. Python tests cover protocol/validation and mocked write transport; JS syntax is checked separately.
- Hardware preview assumes the initial main display + three BAR layout. Other layouts are not yet validated. Fonts use local Manrope/IBM Plex Mono if present, with system fallback; no external font request.
- Preview labels/positions are approximate; SVG icons are limited to simple built-in shapes; actual firmware rendering is unverified. Diagnostics/heap budgets are future work. Drag/resize is approximate and LED rules are not yet hardware-validated.
- Explicit events only. `shortpress` and `release` observed on firmware 3.1.7; other event names are candidates and must be confirmed. Avoid binding both click and shortpress to the same toggle. No arbitrary service payload or templating.
- MQTT QoS 0 as observed. The monitor polls HA every 2 seconds and logs a maximum of 150 button events. No state-event flood.
- Retained state values are published under Studio-owned topics and, for explicitly configured native RGB rules, standard LED command topics. They remain at the broker after disabling; no new publication happens while disabled. No retained button commands are executed.
- Configuration draft is not stored by the backend. The user's own browser handles local export and upload.
- This is a development preview; repository publication does not imply a stable or HACS-validated release.

## Development

```sh
python -m pip install 'aiohttp>=3.9,<4'
python -m unittest discover -s tests -v
node --check custom_components/button_plus_studio/www/studio.js
node tests/test_editor.cjs
python -m compileall -q custom_components
```

See [project status](PROJECT_STATUS.md) and [protocol notes](docs/PROTOCOL.md).

**Privacy:** Imported device JSON may contain broker credentials. It stays in the administrator browser's memory and is included in local exports; do not share these files. Runtime bindings alone are stored in HA.

### RGB status rules
Select a BAR button, choose front or wall LED, select an HA entity, enter its active state (e.g. on or playing) and choose active/other colors. Set LED rule adds a firmware MQTT subscription in the draft. Apply layout, then explicitly enable and Save runtime. The rule only publishes on entity changes; retained LED values can remain at the broker after disabling. Page duplication copies visual layout but no button commands or Studio bindings.

### Search and templates (0.5.0)

Search by friendly name, entity ID or live state. Pick a result (up to 40 are displayed; refine the search for more). The action picker only suggests entities in the selected service domain. Display and LED bindings can search all entities. Templates append a new page without actions or bindings; assign those explicitly, then apply the layout. If global display fields exist, move them to page 1 first to avoid overlaps. Icons may replace the main label on firmware. On V1 without PSRAM, start with a small number of pages and icons. Device discovery is passive: an MQTT device may have no known IP, in which case enter it manually. Studio never scans the network.

### 0.5.1 troubleshooting

Use Test action to invoke a selected allowed HA service once with confirmation, independently of the saved runtime. The MQTT monitor now shows whether a saved binding matched and whether its HA call completed. This is not confirmation of the physical light state. Use Test active color or Test other color after applying an LED rule to the panel; these send a single non-retained custom-topic message without enabling the runtime. Re-set existing LED rules and apply layout to replace the earlier boolean payload field with an empty string. Save the enabled runtime to resume state feedback. Physical response still requires validation.

### 0.6.0 native LED control and main text color

Firmware 3.x with default MQTT schema enabled uses native LED topics. Choose front or wall, two RGB colors and brightness (0–100; default 20). Test a color independently of runtime. Set LED rule and Save runtime with runtime enabled. On initial save/start and each changed color, Studio sends on, brightness and RGB in order; runtime messages are retained, test messages are not. Existing custom-topic LED bindings stay in legacy mode until Set LED rule is clicked again. If migrating removes an old Studio topic, Apply layout before saving runtime. Re-save runtime to reinitialize after a test or if the panel does not restore retained LED state after reboot. Avoid other automations writing the same LED topics. Wall LED native commands were physically confirmed manually on firmware 3.1.7; front LED and automated resync still need testing.

Main text / label color edits the firmware-wide core.color value. The preview approximates the label color. Apply layout requires an explicit confirmation, stale-color check, fresh device core copy and readback verification. All other core fields are preserved. No individual label color topic is assumed. The color write is not yet physically validated.
