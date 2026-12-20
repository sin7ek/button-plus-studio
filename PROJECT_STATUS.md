# Button+ Studio — development handover

Version: 0.1.0 development preview. Repository: sin7ek/button-plus-studio.

## Design decisions
Keep original firmware and HA MQTT discovery. Studio is a configuration/editor/runtime layer, not a separate broker. Native page navigation; HA performs explicit entity actions. Preserve existing config through import/export. Default runtime disabled. No automatic changes upon install/import.

## Validated information
Initial test hardware: V1, ESP32-S3 without PSRAM, firmware 3.1.7, one display module with two buttons plus three two-button BAR modules. Existing HA MQTT feedback works. Device ID and private network details need not appear in public source; use generic fixtures.
Observed topics:
- buttonplus/<device>/button/3-1/pushbutton, JSON event_type shortpress/release
- buttonplus/<device>/displayitem/2/value/state, numeric payload and duplicate sensor messages

## Next milestones (in order)
1. Publish baseline with MIT license and basic CI; add HACS validation after hardware smoke test.
2. Install on actual HA and verify panel registration, config flow, storage, MQTT subscription/unload. Fix HA-specific incompatibilities.
3. Validate exported configuration on V1 with one display item, one light action and two navigation buttons. Benchmark RAM before/after. Validate long press/click event order and avoid double execution.
4. Investigate firmware configuration read/write endpoints and request semantics from primary documentation and local network capture. Implement read-only first; for upload add backup, diff, credential-preserving merge, explicit confirmation and recovery.
5. Persist layout drafts safely without broker passwords; add device discovery via HA MQTT discovery/device registry and support arbitrary connector layouts.
6. Add robust drag/resize editor, theme/LED/conditional templates, live preview, entity attributes, reusable layouts, memory indicators and diagnostics.
7. Test restart/reconnect and several devices, V2 compatibility, localization (NL/EN), release packaging.

No deployment, real firmware upload or HA hardware integration test is claimed.
