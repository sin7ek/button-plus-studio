# Button+ Studio — development handover

Version: 0.9.3 development preview. Repository: sin7ek/button-plus-studio.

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
5. Persist layout drafts safely without broker passwords; support arbitrary connector layouts. Passive discovery implemented in 0.5.0.
6. 0.4.0 adds pointer drag/resize, duplicate/remove pages, dynamic RGB front/wall binding and preview. Validate on real device. Next: entity attributes, memory indicators and diagnostics.
7. 0.5.0 adds searchable entity selectors for actions/displays/LEDs, layout-only page templates, built-in SVG icons, passive MQTT/registry discovery and editor cleanup. Validate in real HA and on V1.
8. Test restart/reconnect and several devices, V2 compatibility, localization (NL/EN), release packaging.

0.3.0 physical label write confirmed on V1 firmware 3.1.7. 0.4.0 and 0.5.0 not yet validated on hardware or real HA frontend.

Tester confirmed v0.5.0 event monitor on V1 firmware 3.1.7: click, release, shortpress and repeated longpress. Reported light action and RGB not working. 0.5.1 adds per-event result, direct confirmed HA service test and explicit RGB publish tests, and normalizes RGB topic payload field. Both physical routes remain unconfirmed.

Tester confirmed v0.5.1 physical shortpress action after enabling runtime; native wall LED worked manually with on/brightness/rgb commands. 0.6.0 implements native RGB rules including brightness per side, legacy migration and narrow global core.color editing. Front LED, automatic LED startup/reconnect behavior and color writes still require hardware verification.

Tester reported 0.6.0 works. 0.7.0 adds conditional front/wall appearance rules with presets and independent brightness, optional other entities, scalar attributes/percent formatting, dynamic labels and allowlisted icons, bounded volume/dim actions, repeat throttling, Learn mode, and resource counts/optional HA heap sensor. Actual front LED automatic behavior, dynamic topic rendering, HA service execution and memory sensor availability need hardware validation. Virtual pages and measured memory delta remain deferred.

0.8.0 adds live source/EQ selectors and optional restricted next/previous cycling, repeat/shuffle, explicit playback/power, grouped action names and configured-event overview. Tester confirmed WiiM native source Spotify and DLNA during Music Assistant playback; separate MA entity exposes app_id music_assistant and Music Assistant Queue. Provider-specific detection from library:// IDs remains unresolved. New actions are unit-tested, hardware testing pending.

0.9.0 adds configurable optional MA primary/native fallback entities, current queue provider detection using the HA service response, provider colors per LED, virtual source/quality fields, and live status. Tester supplied real service responses showing OpenSubsonic and Spotify instance IDs, including a different next-track provider. The detector uses current track only, strips provider instances and avoids storing URLs. Unit tests use synthetic examples. Physical validation, restart/reconnect and service timing tests in HA remain pending.

0.9.1 recovery hotfix: external manufacturer web UI save was reported to overwrite the configured layout. Cause not verified. Tester retained exported draft. Added explicit Restore draft against fresh device baseline, restoring buttons/displayitems only and retaining current core, brokers, sensors and HA runtime. Automatic history/combined-backup and navigation troubleshooting remain pending.

0.9.2 diagnostic hotfix: tester reports navigation works, but layout changes after restore/apply trigger a reboot and fail exact readback. Added bounded per-item difference report, successful-read count and HTTP status; extended post-write readback window, no write retry. Firmware cause and physical validation pending.

0.9.3 adds a packaged local version history, generated CHANGELOG.md and CI check for synchronized release notes. The CI release job attempts a versioned GitHub release after checks pass on main for HACS update notes; HACS visibility depends on successful workflow execution and metadata refresh. No firmware or runtime behavior changes.
