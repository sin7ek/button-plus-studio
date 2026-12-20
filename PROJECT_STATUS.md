# Button+ Studio — development handover

Version: 0.2.0 development preview. Repository: sin7ek/button-plus-studio.

## Design decisions
Keep original firmware and HA MQTT discovery. Studio is a configuration/editor/runtime layer, not a separate broker. Native page navigation; HA performs explicit entity actions. Preserve existing config through import/export. Default runtime disabled. No automatic changes upon install/import.

## Validated information
Initial test hardware: V1, ESP32-S3 without PSRAM, firmware 3.1.7, one display module with two buttons plus three two-button BAR modules. Existing HA MQTT feedback works. Device ID and private network details need not appear in public source; use generic fixtures.
Observed topics:
- buttonplus/<device>/button/3-1/pushbutton, JSON event_type shortpress/release
- buttonplus/<device>/displayitem/2/value/state, numeric payload and duplicate sensor messages

## Next milestones (in order)
1. Done: baseline with MIT and CI published. 0.1.0 reported running in HA.
2. Validate 0.2.0 read-only GET /config, original backup, live display feedback, and bindings on actual HA. Verify unload/reload.
3. Validate exported configuration on V1 with one display item, one light action and two navigation buttons. Benchmark RAM before/after. Validate long press/click event order and avoid double execution.
4. Read-only import implemented using community GET /config reference; verify on device before investigating write endpoint. For upload add diff, credential-preserving merge, explicit confirmation and recovery.
5. Persist layout drafts safely without broker passwords; add device discovery via HA MQTT discovery/device registry and support arbitrary connector layouts.
6. Add robust drag/resize editor, theme/LED/conditional templates, live preview, entity attributes, reusable layouts, memory indicators and diagnostics.
7. Test restart/reconnect and several devices, V2 compatibility, localization (NL/EN), release packaging.

No real firmware upload or 0.2.0 hardware test is claimed. 0.1.0 was reported running.
