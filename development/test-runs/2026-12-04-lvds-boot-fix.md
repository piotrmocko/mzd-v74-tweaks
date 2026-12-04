# LVDS Boot Hang Fix validation

- Date: 2026-12-04
- Revision: the commit containing this record; base `5c7198f`
- Tester: piotrmocko
- Type: isolated container tests + physical CMU
- Firmware / region / hardware: 74.00.324 EU with aftermarket widescreen LVDS display
- Tweaks and actions: `lvds-boot-fix` (`install`, reboot verification, threshold/shutdown shim update)
- Preconditions: `/jci/lvds/lvds_service` restored to stock OEM (`1d3e74362d4a97814a9f0fb316ff583f`); `/jci/system/svcjciblmsystem.so` stock OEM (`99e69bc2ce43e73be2f6001d9eec6a83`); `/tmp/mnt/data_persist` (`/dev/mmcblk0p2`) mounted early in boot before `sm` starts `system_mazda_my14`.

## Isolated and container checks

| Check | Result |
| --- | --- |
| `build/build.sh` with pinned `m3-toolchain` | Built `lvds_boot_fix.so` (`dcdb8e70699fe7a3b47e822e1463efe4`; prior single-hook build `eef830976821c3a4cb7ceaf10c30225a`); existing shims unchanged (`a8d5cada8b3529bc033663d39738c93d`, `9c6fc159199ba70eede11378446e857d`) |
| `arm-cortexa9_neon-linux-gnueabi-readelf` ABI/symbol check | `NEEDED` only `libdl.so.2`, `libpthread.so.0`, `libc.so.6`; `GLIBC_2.4` max; exports `LVDS_NormalModeResp_enable`, `LVDS_ExtendModeResp_enable`, `LVDS_SleepModeResp_enable` |
| `tests/tweaks/lvds-boot-fix/shim/fixture.c` ARM cross-compile (`CLIENT`, `SERVICE`, launcher; `-Wall -Wextra`) | Compiled cleanly with 0 warnings |
| `tools/validate.py` (manifests, dependencies, syntax, USB layout) | Passed on prior build `eef830976821c3a4cb7ceaf10c30225a` (`23` tweaks validated); pending re-run on `dcdb8e70699fe7a3b47e822e1463efe4` |
| `shellcheck --severity=error --shell=sh` on `run.sh`, `reset.sh`, `tests/tweaks/lvds-boot-fix/shim/run.sh`, `development/tools/diagnose-boot-hang.sh` | Passed on `eef830976821c3a4cb7ceaf10c30225a`; pending re-run after PR-review updates |
| `tests/contract/test_lvds_boot_fix.py` (Ubuntu & BusyBox 1.19.2 containers) | Passed on `eef830976821c3a4cb7ceaf10c30225a` (`LVDS_BOOT_FIX_PASSED: 12 real package checks`); pending re-run |
| `tests/contract/test_bundles.py` | Passed on `eef830976821c3a4cb7ceaf10c30225a` (`COMPONENT_BUNDLES_PASSED: 32 controller/reset checks`); pending re-run |
| `tests/contract/test_packages.py` | Passed on `eef830976821c3a4cb7ceaf10c30225a` (`ORIGINAL_CLEANUP_PASSED`; `PERSISTENT_PACKAGES_PASSED: 157 real adapter checks`); pending re-run |
| `tests/contract/test_recovery.py` | Passed on `eef830976821c3a4cb7ceaf10c30225a` (`TARGET_RECOVERY_PASSED: 74 adapter checks`); pending re-run |
| `tests/installer/test-ui.cjs` | Passed on `eef830976821c3a4cb7ceaf10c30225a` (`199` passed, `0` failed); pending re-run |

## Physical CMU run

| Step | Expected | Actual | Pass/fail |
| --- | --- | --- | --- |
| install + reboot (`eef830976821c3a4cb7ceaf10c30225a`) | `lvds_boot_fix.so` preloaded in `system_mazda_my14` via `sm.conf` / `sm_WCP.conf`; `/jci/system/svcjciblmsystem.so` untouched | `PID=274` mapped `/tmp/mnt/data_persist/mzd-tweaks/shims/lvds-boot-fix/lvds_boot_fix.so`; `svcjciblmsystem.so` stayed `99e69bc2ce43e73be2f6001d9eec6a83`; `NormalModeResp status 0 -> 1`, `GetCurrentSystemState` = `uint32 2` | Pass |
| cold boot (`dcdb8e70699fe7a3b47e822e1463efe4`) | Pass 3 consecutive `status == 0` retries, then remap 4th to `1` | `/tmp/lvds-boot-fix.log`: `@14 NormalModeResp status 0 -> 1 (streak 4)` | Pass |
| `ACC OFF` & standby (`dcdb8e70699fe7a3b47e822e1463efe4`) | Remap `ExtendModeResp` immediately (streak 1) and `SleepModeResp` on 3rd failure (streak 3); zero state-machine transition timeouts | `/tmp/lvds-boot-fix.log`: `@161 ExtendModeResp status 0 -> 1 (streak 1)`, `@171 ExtendModeResp status 0 -> 1 (streak 1)`, `@174 SleepModeResp status 0 -> 1 (streak 3)`; zero `Timeout for transition` lines; after `IG OFF`, the i-stop / fuel-consumption ending screen appeared briefly (<1 s, previously never shown), and when `ACC` had been ON without `IG`, the main screen shut off after 1–2 s (no outro animation visible in either case) | Pass |
| `ACC ON` wakeup (`dcdb8e70699fe7a3b47e822e1463efe4`) | Allow 3 stock `NormalMode` retries (`0`), remap 4th (`1`), no 10 Hz retry spam | `@184` and `@191 NormalModeResp status 0 -> 1 (streak 4)`; `running_log` showed 3 `status: 0` pass-throughs (`00:03:11.195`, `.309`, `.434`) followed by `status: 1` (`Display normal confirmed!` at `.555`, 0.36 s total) | Pass |
| uninstall on physical CMU | Remove shim and restore `sm.conf` / `sm_WCP.conf` | Not yet run on physical CMU (verified in container tests on `eef830976821c3a4cb7ceaf10c30225a`) | Not run |

## Limits and unresolved observations

- An earlier prototype that binary-patched `/jci/lvds/lvds_service` on `/` had no effect on the vehicle because `lvds_service` is launched from the early-boot initramfs before `/` is mounted. Moving the fix into an `LD_PRELOAD` shim for `system_mazda_my14` resolved this without modifying `/jci/system/svcjciblmsystem.so` or `/jci/lvds/lvds_service`.
- Physical display shutdown behavior on the tested aftermarket screen: eliminating the 15 s `ExtendMode` hang allows the i-stop / fuel-consumption ending screen to become visible briefly (<1 s) after `IG OFF` (previously never displayed), whereas starting from `ACC ON` without `IG` blanks the main screen after 1–2 s; in both cases the aftermarket panel cuts power/backlight after ~1–2 s before the CMU's `PowerDownAnimation` outro can be seen.
- Container checks (`tools/validate.py`, `shellcheck`, `tests/contract/*`, `tests/installer/test-ui.cjs`) and the isolated BusyBox check for `development/tools/diagnose-boot-hang.sh` need a re-run after the PR-review edits (`dcdb8e70699fe7a3b47e822e1463efe4`) once the Docker daemon is running.
- `tests/tweaks/lvds-boot-fix/shim/run.sh` (`qemu-arm` stand-in harness) was not executed locally because `qemu-arm` was unavailable on the test host; `fixture.c` compiled cleanly, `lvds_boot_fix.so` passed `readelf` ABI checks, and the threshold behavior was verified on the physical CMU.
- Vehicle `uninstall` and post-uninstall `status` should still be exercised on the physical CMU.
