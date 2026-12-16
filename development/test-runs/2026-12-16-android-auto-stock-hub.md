# Test run

- Date: 2026-12-16
- Commit: based on `development` (`379687dcf1304e79365cceb80450d43789351bf7`)
- Tester: @marcocarbonara04
- Type: isolated + CMU BusyBox 1.19.2 container emulation + physical CMU
- Firmware / region / hardware: 74.00.324A EU N / 2017 Mazda CX-3 / CMU150 / stock Desay MY15 USB hub (non-retrofit, `USBHubScheme = 2`) / Combiner Color HUD (`CHUD_color`) / built-in `wlan0` (channel 6)
- Tweaks and actions: `android-auto` (`update`, `install`, `uninstall`, `status`); stock-hub `start-aa-ap.sh` `USBHubScheme = 4` keeper
- Preconditions: Factory MZD Wi-Fi OFF; single phone paired via Bluetooth; CarPlay mods and RTL8811AU driver not installed.

## Container verification (isolated + BusyBox 1.19.2)

- `sh tools/test-in-container.sh run bash -e -c 'python tools/validate.py && shellcheck --severity=error --shell=sh usb/tweaks/android-auto/assets/start-aa-ap.sh && CMU_TEST_BUSYBOX=1 python tests/contract/test_android_auto.py && python tests/contract/test_android_auto.py'`
- Result: `Validated 26 tweaks`, `ShellCheck` passed, `ANDROID_AUTO_PASSED: 125 real package checks` (both GNU and CMU-like BusyBox 1.19.2), including 6 end-to-end keeper tests (`Available=0` door-wake, `Available=1` stock Desay boot, `Available=2`/`3` genuine retrofit zero-emission, `aa_hub_spoof = false`, `boot-timeout`, and sub-polling `devnum` brownout + downstream USB stick ignore).

## Physical CMU verification

| Step | Expected | Actual | Pass/fail |
| --- | --- | --- | --- |
| status before installation | `installed` (2.0.0) | `installed` (2.0.0) | pass |
| manual `dbus-send ... USBHubScheme int32:4` baseline | `Android Auto` appears in Applications and Wireless AA projects | Confirmed on 2017 CX-3 (`74.00.324A EU N`) with stock hub | pass |
| update (`2.0.0 -> 2.0.1` / `2.0.2`) | Clean saved uninstall + install preserving `libpatch.conf` (`exit_code=0`) | Update completed with `exit_code=0`; `libpatch.conf` preserved | pass |
| feature behavior: cold boot (after reboot) | `Android Auto` appears without manual `dbus-send` and Wireless AA projects | `Android Auto` appears automatically in Applications and Wireless AA projects cleanly with no manual script | pass |
| feature behavior: door-open early boot (>30 s before ignition) | Keeper catches hub power-up (`Available=1`) and re-announces `4` | Wireless AA remains available and connects automatically after ignition | pass |
| feature behavior: standby wake (short stop) | Keeper catches hub re-enumeration and keeps AA available | Wireless AA returns and connects automatically after standby wake | pass |
| status after installation | `installed` | `installed` | pass |
| uninstall / `aa_hub_spoof = false` | Clean removal or opt-out disables keeper | Saved uninstall verified during managed update (`exit_code=0`); `aa_hub_spoof = false` opt-out verified in container | pass (partial vehicle / container) |

## Limits and unresolved observations

- Reboot persistence depends on `start-aa-ap.sh` being spawned by `libpatch-aap_service.so` (`wlan0`) or `sm.conf` (`wlan1`) when `wireless = true`.
- Broadcasting `com.jci.usbmgr.USBHubScheme int32:4` on `/tmp/dbus_service_socket` also notifies `jciusbdtc` (`svcjciusbdtc.so`), which starts `FlexHMon` and may record a passive internal CMU diagnostic code (Fault ID `14`, no dashboard warning light or functional impact).
- Wired Android Auto and Apple CarPlay still require the physical retrofit USB hub.
