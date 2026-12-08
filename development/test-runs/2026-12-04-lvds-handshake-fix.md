# LVDS Handshake Fix validation

- Date: 2026-12-04 (updated 2026-12-08 for standalone `lvds-handshake-fix` `1.0.0`)
- Revision: the commit containing this record; branch merge-base with `development` is `dfd62c4` (historical 2026-12-04 vehicle runs were based on `5c7198f`)
- Tester: piotrmocko
- Type: isolated container checks + cross-compile check + historical physical CMU runs (prior builds)
- Firmware / region / hardware: 74.00.324 EU with aftermarket widescreen LVDS display
- Tweaks and actions: `lvds-handshake-fix` `1.0.0` (container checks); historical `lvds-boot-fix` (`install`, reboot verification, threshold/shutdown shim update) on physical CMU
- Preconditions (physical CMU): `/jci/lvds/lvds_service` restored to stock OEM (`1d3e74362d4a97814a9f0fb316ff583f`); `/jci/system/svcjciblmsystem.so` stock OEM (`99e69bc2ce43e73be2f6001d9eec6a83`); `/tmp/mnt/data_persist` (`/dev/mmcblk0p2`) mounted early in boot before `sm` starts `system_mazda_my14`.

## Isolated and container checks (current `lvds-handshake-fix` `1.0.0`)

| Check | Result |
| --- | --- |
| `build/build.sh` with pinned `m3-toolchain` | Built `lvds_handshake_fix.so` (`64a6b6f398eca415818117d8cb83a981`); existing shims unchanged (`fuel_ending_mmui.so` `a8d5cada8b3529bc033663d39738c93d`, `libpatch-svcjciblmsettings.so` `9c6fc159199ba70eede11378446e857d`) |
| `arm-cortexa9_neon-linux-gnueabi-readelf` ABI/symbol check | `NEEDED` only `libdl.so.2`, `libpthread.so.0`, `libc.so.6`; `GLIBC_2.4` max (`syslog@GLIBC_2.4`); exports `LVDS_NormalModeResp_enable`, `LVDS_ExtendModeResp_enable`, `LVDS_SleepModeResp_enable` |
| `tools/validate.py` (Ubuntu container) | Passed (`Validated 24 tweaks, dependency graph, syntax and runnable USB structure.`) |
| `shellcheck --severity=error --shell=sh` on `run.sh`, `reset.sh`, `tests/tweaks/lvds-handshake-fix/shim/run.sh`, `development/tools/diagnose-boot-hang.sh`, `development/tools/diagnose-shutdown.sh` (Ubuntu container) | Passed (0 errors) |
| `tests/contract/test_lvds_handshake_fix.py` (Ubuntu container & BusyBox 1.19.2 `workers` container) | Passed (`LVDS_HANDSHAKE_FIX_PASSED: 27 real package checks; ARM ELF header, distinct loaders, native-module refusal, broken states, reset hook, and saved uninstall.`) |
| `tests/contract/test_bundles.py` (Ubuntu container) | Passed (`COMPONENT_BUNDLES_PASSED: 32 controller/reset checks; distinct services, mixed commit/rollback, critical payload retention, custom payload upgrades, settings config, block/warning, saved uninstall and owned reset.`) |
| `tests/contract/test_packages.py` (Ubuntu container) | Passed (`ORIGINAL_CLEANUP_PASSED`; `PERSISTENT_PACKAGES_PASSED: 166 real adapter checks`) |
| `tests/contract/test_recovery.py` (Ubuntu container) | Passed (`TARGET_RECOVERY_PASSED: 74 adapter checks`) |
| `tests/installer/test-ui.cjs` (Ubuntu container) | Passed (`204` passed, `0` failed) |
| `tools/container/run-ci-steps.py` (Ubuntu container, offline steps) | Passed (`all workflow steps passed (1 skipped)` — network-only `tplink-rtl8811au-release` skipped) |
| Isolated BusyBox 1.19.2 smoke test of `diagnose-boot-hang.sh` & `diagnose-shutdown.sh` | Passed (`DIAG_COLLECTORS_BUSYBOX_PASSED`: non-OEM refusal, `--allow-non-oem`, hooked-backup refusal, `seq.txt` collision avoidance, `arm --now`/`status`/`clean`, `static.txt` shim checks) |

## Emulated / cross-compile checks

| Check | Result |
| --- | --- |
| `tests/tweaks/lvds-handshake-fix/shim/fixture.c` ARM cross-compile (`CLIENT`, `SERVICE`, `-rdynamic` launcher; `-Wall -Wextra`) | Compiled cleanly with 0 warnings |
| `tests/tweaks/lvds-handshake-fix/shim/run.sh` (`qemu-arm` stand-in harness) | **Not run**: `qemu-arm` (`qemu-user`) is not installed on the test host |

## Physical CMU runs (2026-12-04, historical prior builds)

> [!NOTE]
> The physical vehicle runs below were executed on 2026-12-04 using the prior `lvds-boot-fix` builds (`eef830976821c3a4cb7ceaf10c30225a` and `dcdb8e70699fe7a3b47e822e1463efe4`, which logged to `/tmp/lvds-boot-fix.log`). The current shipped `lvds-handshake-fix` `1.0.0` binary (`64a6b6f398eca415818117d8cb83a981`) preserves the same hook and threshold state machine while switching runtime observability from `/tmp/lvds-boot-fix.log` to `syslog()` (`LOG_INFO`/`LOG_WARNING`) in CMU running logs. Physical CMU verification of the renamed `1.0.0` package and `syslog` output is still pending.

| Step | Expected | Actual | Pass/fail |
| --- | --- | --- | --- |
| install + reboot (`eef830976821c3a4cb7ceaf10c30225a`) | `lvds_boot_fix.so` preloaded in `system_mazda_my14` via `sm.conf` / `sm_WCP.conf`; `/jci/system/svcjciblmsystem.so` untouched | `PID=274` mapped `/tmp/mnt/data_persist/mzd-tweaks/shims/lvds-boot-fix/lvds_boot_fix.so`; `svcjciblmsystem.so` stayed `99e69bc2ce43e73be2f6001d9eec6a83`; `NormalModeResp status 0 -> 1`, `GetCurrentSystemState` = `uint32 2` | Pass (prior build) |
| cold boot (`dcdb8e70699fe7a3b47e822e1463efe4`) | Pass 3 consecutive `status == 0` retries, then remap 4th to `1` | `/tmp/lvds-boot-fix.log`: `@14 NormalModeResp status 0 -> 1 (streak 4)` | Pass (prior build) |
| `ACC OFF` & standby (`dcdb8e70699fe7a3b47e822e1463efe4`) | Remap `ExtendModeResp` immediately (streak 1) and `SleepModeResp` on 3rd failure (streak 3); zero state-machine transition timeouts | `/tmp/lvds-boot-fix.log`: `@161 ExtendModeResp status 0 -> 1 (streak 1)`, `@171 ExtendModeResp status 0 -> 1 (streak 1)`, `@174 SleepModeResp status 0 -> 1 (streak 3)`; zero `Timeout for transition` lines; after `IG OFF`, the i-stop / fuel-consumption ending screen appeared briefly (<1 s, previously never shown), and when `ACC` had been ON without `IG`, the main screen shut off after 1–2 s (no outro animation visible in either case) | Pass (prior build) |
| `ACC ON` wakeup (`dcdb8e70699fe7a3b47e822e1463efe4`) | Allow 3 stock `NormalMode` retries (`0`), remap 4th (`1`), no 10 Hz retry spam | `@184` and `@191 NormalModeResp status 0 -> 1 (streak 4)`; `running_log` showed 3 `status: 0` pass-throughs (`00:03:11.195`, `.309`, `.434`) followed by `status: 1` (`Display normal confirmed!` at `.555`, 0.36 s total) | Pass (prior build) |
| install + `syslog` check + uninstall on physical CMU (`lvds-handshake-fix` `1.0.0`, `64a6b6f398eca415818117d8cb83a981`) | Deployed to `/tmp/mnt/data_persist/mzd-tweaks/shims/lvds-handshake-fix/lvds_handshake_fix.so`; `lvds-handshake-fix:` entries visible in `/var/log/running_log/`; uninstall restores `sm.conf` / `sm_WCP.conf` | Not yet run on physical CMU | Not run |

## Limits and unresolved observations

- An earlier prototype that binary-patched `/jci/lvds/lvds_service` on `/` had no effect on the vehicle because `lvds_service` is launched from the early-boot initramfs before `/` is mounted. Moving the fix into an `LD_PRELOAD` shim for `system_mazda_my14` resolved this without modifying `/jci/system/svcjciblmsystem.so` or `/jci/lvds/lvds_service`.
- Physical display shutdown behavior on the tested aftermarket screen: eliminating the 15 s `ExtendMode` hang allows the i-stop / fuel-consumption ending screen to become visible briefly (<1 s) after `IG OFF` (previously never displayed), whereas starting from `ACC ON` without `IG` blanks the main screen after 1–2 s; in both cases the aftermarket panel cuts power/backlight after ~1–2 s before the CMU's `PowerDownAnimation` outro can be seen.
- `tests/tweaks/lvds-handshake-fix/shim/run.sh` (`qemu-arm` execution) has not yet been run because `qemu-arm` was unavailable on the test host.
- Physical CMU install, `/var/log/running_log/` (`syslog`) verification, and `uninstall` + post-uninstall `status` should be exercised for `lvds-handshake-fix` `1.0.0` (`64a6b6f398eca415818117d8cb83a981`) on the vehicle.
