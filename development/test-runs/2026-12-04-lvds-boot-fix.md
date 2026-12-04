# LVDS Boot Hang Fix validation

- Date: 2026-12-04
- Revision: the commit containing this record; base `5c7198f`
- Tester: piotrmocko
- Type: isolated container tests + physical CMU
- Firmware / region / hardware: 74.00.324 EU with aftermarket widescreen LVDS display
- Tweaks and actions: `lvds-boot-fix` (`install`, reboot verification)
- Preconditions: `/jci/lvds/lvds_service` restored to stock OEM (`1d3e74362d4a97814a9f0fb316ff583f`); `/jci/system/svcjciblmsystem.so` stock OEM (`99e69bc2ce43e73be2f6001d9eec6a83`); `/tmp/mnt/data_persist` (`/dev/mmcblk0p2`) mounted early in boot before `sm` starts `system_mazda_my14`.

## Isolated and container checks

| Check | Result |
| --- | --- |
| `tools/validate.py` (manifests, dependencies, syntax, USB layout) | Passed (`23` tweaks validated) |
| `shellcheck --severity=error --shell=sh` on `run.sh`, `reset.sh`, `tests/tweaks/lvds-boot-fix/shim/run.sh` | Passed |
| `tests/contract/test_lvds_boot_fix.py` (Ubuntu & BusyBox 1.19.2 containers) | `LVDS_BOOT_FIX_PASSED: 12 real package checks` |
| `tests/contract/test_bundles.py` | `COMPONENT_BUNDLES_PASSED: 32 controller/reset checks` |
| `tests/contract/test_packages.py` | `ORIGINAL_CLEANUP_PASSED`; `PERSISTENT_PACKAGES_PASSED: 157 real adapter checks` |
| `tests/contract/test_recovery.py` | `TARGET_RECOVERY_PASSED: 74 adapter checks` |
| `tests/installer/test-ui.cjs` | `199` passed, `0` failed |
| `build/build.sh` with pinned `m3-toolchain` | Built `lvds_boot_fix.so` (`eef830976821c3a4cb7ceaf10c30225a`); existing shims unchanged |
| `arm-cortexa9_neon-linux-gnueabi-readelf` ABI/symbol check | `NEEDED` only `libdl.so.2`, `libpthread.so.0`, `libc.so.6`; `GLIBC_2.4` max; exports `LVDS_NormalModeResp_enable` |

## Physical CMU run

| Step | Expected | Actual | Pass/fail |
| --- | --- | --- | --- |
| install + reboot | `lvds_boot_fix.so` preloaded in `system_mazda_my14` via `sm.conf` / `sm_WCP.conf`; `/jci/system/svcjciblmsystem.so` untouched | `PID=274` mapped `/tmp/mnt/data_persist/mzd-tweaks/shims/lvds-boot-fix/lvds_boot_fix.so` (`eef830976821c3a4cb7ceaf10c30225a`); `svcjciblmsystem.so` stayed `99e69bc2ce43e73be2f6001d9eec6a83` | Pass |
| feature behavior (live boot failure) | `status == 0` remapped to `1` once; no 10 Hz `Display request for 0 failed` retry loop; system reaches `NORMAL` (`2`) | `/tmp/lvds-boot-fix.log` logged `@15 NormalModeResp status 0 -> 1`; `GetCurrentSystemState` returned `uint32 2`; `/var/log/running_log/log` showed zero retry/failure spam | Pass |
| uninstall on physical CMU | Remove shim and restore `sm.conf` / `sm_WCP.conf` | Not yet run on physical CMU (verified in container tests) | Not run |

## Limits and unresolved observations

- An earlier prototype that binary-patched `/jci/lvds/lvds_service` on `/` had no effect on the vehicle because `lvds_service` is launched from the early-boot initramfs before `/` is mounted. Moving the fix into an `LD_PRELOAD` shim for `system_mazda_my14` (`LVDS_NormalModeResp_enable`) resolved this without modifying `/jci/system/svcjciblmsystem.so` or `/jci/lvds/lvds_service`.
- `tests/tweaks/lvds-boot-fix/shim/run.sh` (`qemu-arm` stand-in harness) was not executed locally because `qemu-arm` was unavailable on the test host; it passed ShellCheck and the compiled `.so` passed `readelf` ABI checks and live vehicle verification.
- Vehicle `uninstall` and post-uninstall `status` should still be exercised on the physical CMU.
