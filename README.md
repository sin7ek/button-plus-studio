# Button+ Studio

Experimental configuration and runtime layer for Button+ wall panels in Home Assistant. Uses the existing MQTT integration; does not replace the manufacturer firmware. Version 0.9.3 is a development preview, not a production-ready HACS release.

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


### 0.7.0 conditional feedback and bounded actions

- A front or wall LED can use independent active/other colors and brightness. Add up to 24 priority conditions per side. First match wins; case-insensitive equals/contains, state or scalar HA attribute, optional different entity ID. Built-in audio color presets fill the color field; they are illustrative, not official brand assets. Choose e.g. WiiM entity, attribute source, contains Spotify and green, then Set LED rule and Save runtime. For Music Assistant use another explicit entity if the WiiM does not expose a distinguishing source.
- Display bindings can use entity attributes, with raw or percent format (0–1 to 0–100). Native dynamic label/toplabel bindings use the same format. Optionally select SVG for one of six tiny generic icons, matched to a state or attribute; use sparingly on V1. Blank icon clears it. Dynamic label/icon MQTT topics are community-confirmed but not yet validated on the test hardware; retained values can persist when runtime is disabled or bindings are removed. Restore or override them before removing a binding if needed.
- Select Studio actions media_player.volume_step_up/down or light.dim_up/down for explicit step, ceiling and minimum repeat interval. Defaults are 2%, 60%, 300 ms. Existing HA volume_up/down are still supported (HA default step, no Studio ceiling). volume_set targets an explicit percent with ceiling; volume_mute toggles the reported mute state. Repeated longpress/longrepeat events are throttled, non-repeat actions fire at most once until release/next click and concurrent actions on the same entity are skipped. No independent timer continues after release. Test at low volume before activating.
- Learn button selects the next observed physical press in the editor; the preview highlights the recent button. It does not create bindings. MQTT events remain bounded.
- Device resource monitor shows physical layout counts and SVG source size, not actual heap allocation. It displays matching HA memory sensors or an explicitly selected sensor if available. V1 firmware diagnostics without a corresponding HA sensor remain unavailable; no memory figure is fabricated. Virtual pages are deferred pending native navigation/display protocol validation.
- Layout and stored runtime remain separate. Existing profiles migrate with default fields and retain prior custom/native LED transport. Only native labels/icons require default schema. No automatic firmware changes are performed.

### 0.8.0 media control and live choices

- Actions are grouped by lighting, media playback, volume, source/EQ, covers and other; saved service identifiers remain unchanged. The inspector lists all configured events for the selected button. Click one to edit it.
- Select input source or sound mode / EQ uses the actual target entity's source_list or sound_mode_list. Specific choices are checked against the live list again at runtime. Next/previous cycles wrap around; an optional multi-select restricts the cycle to a subset, with missing entries skipped. If no valid choices remain, the event monitor displays the failure without sending an unsupported service call.
- Shuffle can be toggled or set explicitly; repeat can be cycled (off → all → one → off) or set explicitly. Play, pause, stop, media-player power and explicit light/switch on/off are also available. Actual service support depends on the selected HA integration.
- Music Assistant can be identified using a separate MA media_player's app_id (music_assistant) or source (Music Assistant Queue). A WiiM may instead report DLNA; that indicates the transport, not the underlying provider. An LED condition can use the separate entity as its optional other entity ID. Set paused/off fallback conditions first as appropriate, and check the actual player state; do not assume Library track IDs identify providers.
- Native source/EQ choices and transport are managed in HA, not stored as custom firmware topics. No extra physical page is required. Test new actions once before enabling a runtime binding. Virtual pages are still pending protocol validation.

### 0.9.0 media source detection (optional)

In **Media source detection**, choose the Music Assistant player as primary (if installed) and the native HA player as fallback, then click **Set media detection**, enable runtime and **Save runtime**. The two entities are configurable per panel; no MA dependency, extra credentials or separate MA API connection is required. With only a native player, use either selector.

- While the primary player reports an MA queue, Studio calls `music_assistant.get_queue` on startup/track changes and uses **current_item.stream_details.provider**, not the next item or the library URI. Provider instance suffixes are discarded. OpenSubsonic is shown as Navidrome / Subsonic (the protocol alone does not identify a particular server). The current stream's codec, sample rate and bit depth are shown when supplied.
- If the primary is inactive/unavailable, or reports an unidentified source while the native player is playing, use the native player. Direct Spotify, SoundCloud, Plex, radio and other identifiable sources are recognized from attributes. A generic DLNA transport is not evidence of an actual provider. Unknown or missing MA queue details have a state-based fallback; unavailable queue queries are retried on subsequent state updates, at most once per 10 seconds for the same track.
- In an individual front/wall LED rule, select an HA entity for its normal state rule and enable **Automatic media source color while playing**. The detected provider color takes precedence during playback at the active brightness; regular state/priority rules take over when not playing. Each side is independent. Native rules require no new firmware MQTT topics.
- For a display field or dynamic label, select either detector player, choose raw format and enter `studio_media_provider`, `studio_media_source` (short stable ID), or `studio_media_quality`. These are Studio-only attributes, not actual HA state attributes. Dynamic icons may also match the provider ID. Display fields still require the regular Apply layout step if a new custom topic is added.
- Queue details are reduced to bounded provider/quality information in RAM. Full media URLs, queue responses and provider instance IDs are not logged or persisted by this detector. The detector does not change action bindings, volume target, or firmware.
- Color presets match the existing Studio palette. Unknown sources use grey; the exact origin of MA library tracks is unavailable without current stream details. Physical tests of the new detection path are pending.

### 0.9.1 restore an exported draft
After an external configuration change or accidental overwrite, preserve the exported draft file. In Studio, Read device to establish a fresh baseline, download Original backup, then select Restore draft and choose the saved JSON. Only buttons and displayitems from the draft are staged for review. The draft must belong to the same device and use existing brokers. Current core, brokers, sensors and HA runtime profile are preserved. Apply layout uses the normal stale-config check and readback verification. Restore draft never sends a write itself. Do not use ordinary Import JSON for this recovery path; it is export-only.

### 0.9.2 write diagnostics
When Apply layout cannot verify the result, Studio shows a copyable Layout write diagnostics report with HTTP status, successful GET count, section lengths, whether sections remain unchanged, and differing fields by item ID. Numbers for layout geometry are included; topic contents and credentials are omitted. Readback waits longer after reboot; the POST is never retried automatically. Retain the draft and share the report rather than repeatedly writing.

## Release notes

The version button in the Studio header opens the packaged local version history. See [CHANGELOG.md](CHANGELOG.md) for all releases. The panel displays installed-version notes without external requests. GitHub CI publishes versioned releases with the latest notes after tests pass on main, for HACS update notifications. This remains a development preview. When publishing a new version, update manifest.json, const.py, studio.js and append a new top entry in www/changelog.json, then run `python scripts/changelog.py`. CI checks the version and generated Markdown; already published release tags are not rewritten.
