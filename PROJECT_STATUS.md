# Button+ Studio — development handover

Version: 0.4.0 development preview. Repository: sin7ek/button-plus-studio.

## Design decisions
Keep original firmware and HA MQTT discovery. Studio is a configuration/editor/runtime layer, not a separate broker. Native page navigation; HA performs explicit entity actions. Preserve existing config through import/export. Default runtime disabled. No automatic changes upon install/import.

## Validated information
Initial test hardware: V1, ESP32-S3 without PSRAM, firmware 3.1.7, one display module with two buttons plus three two-button BAR modules. Existing HA MQTT feedback works. Device ID and private network details need not appear in public source; use generic fixtures.
Observed topics:
- buttonplus/<device>/button/3-1/pushbutton, JSON event_type shortpress/release
- buttonplus/<device>/displayitem/2/value/state, numeric payload and duplicate sensor messages

## Next milestones (in order)
1. Done: baseline with MIT and CI published. 0.1.0 reported running in HA.
2. Done: 0.2.0 device GET /config and live display feedback confirmed on V1 firmware 3.1.7. Verify unload/reload and bindings.
3. Validate exported configuration on V1 with one display item, one light action and two navigation buttons. Benchmark RAM before/after. Validate long press/click event order and avoid double execution.
4. 0.3.0 implements explicit partial layout POST /configsave, preflight stale-layout and identity checks, protected-section exclusion, readback and no automatic write retries. Physical V1 label change confirmed by tester; backend readback status not independently observed. Test multiple sections and restart behavior.
5. Persist layout drafts safely without broker passwords; add device discovery via HA MQTT discovery/device registry and support arbitrary connector layouts.
6. 0.4.0 adds pointer drag/resize, duplicate/remove pages, dynamic RGB front/wall binding and preview. Validate on real device. Next: template library, icons, entity attributes, memory indicators, diagnostics and automatic discovery.
7. Test restart/reconnect and several devices, V2 compatibility, localization (NL/EN), release packaging.

0.3.0 physical label write confirmed on V1 firmware 3.1.7. 0.4.0 not yet validated on hardware or real HA frontend.
