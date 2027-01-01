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

## Follow-up physical CMU runs (2026-12-09 to 2026-12-24)

### 2026-12-09 — `lvds-handshake-fix` `1.0.0` `syslog` and power-cycle verification

- Source: Log Collector export `20261209-145920-RjpeL3-complete` (11 running-log files)
- Observed `lvds-handshake-fix:` entries via `syslog`:
  - `1x ExtendModeResp status 0 -> 1 (streak 1)`
  - `1x SleepModeResp status 0 -> 1 (streak 3)`
  - `1x NormalModeResp status 0 -> 1 (streak 4)`
- Result: **Pass** — confirmed renamed `1.0.0` shim writes to `/var/log/running_log/` with the `lvds-handshake-fix:` prefix and remaps `ExtendModeResp`, `SleepModeResp`, and `NormalModeResp` on the vehicle.

### 2026-12-18 — `lvds-handshake-fix` `1.0.0` 360 camera outage & brightness observations

- Source: Log Collector export `20261218-122728-1t1CHa-complete` (11 running-log files)
- Observed behavior:
  - `lvds-handshake-fix:` events: `4x NormalModeResp status 0 -> 1 (streak 4)`, `1x ExtendModeResp status 0 -> 1 (streak 1)`.
  - `8x` `Pulling Diag pin high` (GPIO 130 `LVDS Line Diagnostics`) during >=5 s `No INT` outages when the aftermarket 360 camera module took over the LVDS link.
  - `LVDS_SendBrightness` returned valid echo ACK (`9800 -> 9800`, `Brightness Level Resp = 9800`) on a Day transition. On a Night transition (`Brightness Request Level = 150`) during an active `InitDisp_Id` retry loop, `ChangeBrightness_Id` was starved until the next Day update overwrote `g_brightness_value`.
  - No `LVDS line fault cleared.` or `Restart Serializer` lines occurred in this capture window.

### 2026-12-22 — interim `lvds-handshake-fix` `1.1.0` (`f0dd4aba`, tuning + streak 15)

- Source: Log Collector export `20261222-200748-sUvd7r-complete` (11 running-log files)
- Result: **Fail (flickering not solved; root cause identified)**
- Findings:
  - **Brightness adjustment works**: `29x` `Brightness Level Resp = ...` across Day/Night levels; manual Day/Night tuning applied cleanly to Auto mode.
  - **GPIO 130 clear works**: `1x` `Pulling Diag pin high` followed by `1x` `lvds-handshake-fix: cleared LVDS Line Diagnostics pin (1 -> 0)`.
  - **`LVDS_SetVideoTuning` ineffective on aftermarket display**: `27/27` calls failed (`81x` `LVDS_SetDeserEqualizer Failed.`, `Video Tuning Resp = 0`), confirming the aftermarket screen has no OEM Maxim deserializer to tune.
  - **`streak 15` runtime settle window unnecessary**: `26x` `NormalModeResp status 0 -> 1 (streak 15)` vs `1x` `(streak 4)` slowed recovery after brightness-triggered bursts without preventing flicker.
  - **Root cause of post-360-camera flicker proven**:
    1. Every boot, `/jci/scripts/start_normal_mode.sh` runs `/jci/scripts/set_hdcp_config.sh enable`, setting `/sys/class/nvram/nv-config/keys/lvds_hdcp_mode = enable` (`HDCP Configuration 1`).
    2. When the aftermarket 360 camera module took over the LVDS cable (`00:07:32`), `lvds_service` logged `LINE FAULT (0x24)` and turned HDCP off (`Hdcp mode Status = 0`).
    3. When the 360 view exited (`00:08:03.450`), `LVDS_Send_FaultStatus()` logged `LVDS line fault cleared.` and unconditionally called `LVDS_SetHdcpMode(LVDS_getHDCPModeNVRAM())`, turning HDCP ON (`1`).
    4. `LVDS_HdcpStateMachine()` then failed against the non-HDCP aftermarket display (`126x` `LVDS Reset HDCP:-> FAILED !!`) and called `lvds_RestartSerializer()` (toggling GPIO 148) every 11 failures (`28x` `Restart Serializer : err count = 11`, every ~0.45–1.25 s), causing periodic sync loss and picture flicker/tearing.
- Note: Log Collector export `20261222-193417-DQbXkG-complete` (11 files) contained no `LVDS` / `lvds-handshake-fix` activity.

### 2026-12-24 — Live SSH A/B test (`set_hdcp_config.sh disable` vs `enable`)

- Tester: piotrmocko (over `ssh cmu`, while entering and exiting the 360 camera view repeatedly)
- Test steps:
  1. Disabled HDCP in NVRAM with `/jci/scripts/set_hdcp_config.sh disable`.
  2. Monitored `/var/log/running_log/log` while triggering and exiting the 360 camera view multiple times.
  3. Re-enabled HDCP with `/jci/scripts/set_hdcp_config.sh enable` and repeated.
- Actual:
  - With `lvds_hdcp_mode = disable`: `LVDS line fault cleared.` kept `Hdcp mode Status = 0` and `Set Normal Mode Request. HDCP Configuration 0`; zero `Restart Serializer` / `LVDS Reset HDCP` lines; `lvds-handshake-fix:` remapped `NormalModeResp` cleanly. **Flickering disappeared completely.**
  - With `lvds_hdcp_mode = enable`: **Flickering returned.**
- Result: **Pass** (confirms HDCP enable after `LVDS line fault cleared.` is the sole cause of the post-360-camera flicker).

## Updated `lvds-handshake-fix` `1.1.0` (HDCP-disable fix)

- Shim rebuilt via `sh build/build.sh`: `usb/tweaks/lvds-handshake-fix/assets/lvds_handshake_fix.so` MD5 `a5ba5714fe96501d599347a39408c3e9`.
- Changes vs `f0dd4aba`:
  - Removed `LVDS_SetVideoTuning` calls and the 15-retry runtime settle window (`NormalModeResp` remaps on the 4th consecutive `status == 0` again).
  - Added RAM-only `lvds_hdcp_mode` -> `disable\n` write (no NVRAM flash commit) + `LVDS_SetHdcpMode(conn, 0, NULL, NULL)` on remapped `NormalModeResp` (aftermarket displays only; healthy displays returning `status == 1` are untouched).
  - Retained hardened GPIO 130 (`LVDS Line Diagnostics`) clear (`1 -> 0`), restricted to remapped `NormalModeResp` (aftermarket displays only).

### Isolated / container checks (targeted)

| Check | Result |
| --- | --- |
| `sh build/build.sh` | Built `lvds_handshake_fix.so` (`a5ba5714fe96501d599347a39408c3e9`); `fuel_ending_mmui.so` and `libpatch-svcjciblmsettings.so` unchanged |
| `readelf` ABI/symbol check | `NEEDED` strictly `libdl.so.2`, `libpthread.so.0`, `libc.so.6`; `GLIBC_2.4` max; exports strictly `LVDS_NormalModeResp_enable`, `LVDS_ExtendModeResp_enable`, `LVDS_SleepModeResp_enable` |
| `CMU_TEST_ONLY=lvds-handshake-fix sh tools/test-in-container.sh workers` | Passed (`LVDS_HANDSHAKE_FIX_PASSED: 31 real package checks; ARM ELF header, distinct loaders, native-module refusal, broken states, reset hook, and saved uninstall.`) |
| `shellcheck tests/tweaks/lvds-handshake-fix/shim/run.sh` + ARM cross-compile of all 4 `fixture.c` targets (`-Wall -Wextra -Werror`) in container | Passed (`FIXTURE_AND_SHELLCHECK_OK`) |
| `tests/tweaks/lvds-handshake-fix/shim/run.sh` (`qemu-arm` execution) | **Not run**: `qemu-arm` is not installed in the container (runs in `.github/workflows/build-shims.yml`) |
| Physical CMU install & drive check of `a5ba5714fe96501d599347a39408c3e9` | **Passed** — see 2026-12-25 vehicle verification below |

### 2026-12-25 — `lvds-handshake-fix` `1.1.0` (`a5ba5714fe96501d599347a39408c3e9`) vehicle verification

- Tester: piotrmocko
- Sources:
  - Log Collector export `20261225-144347-CrAyaS-complete` (Installer `2.1.0`, `log_rotation_size=512`, captured `293 s` after power-on; `log` + `log_0000.tar.gz`–`log_0005.tar.gz`, `00:00:07.874` → `00:04:53.809`)
  - Log Collector export `20261225-144914-wfn76j-complete` (Installer `2.1.0`, `log_rotation_size=512`, captured `226 s` after power-on; `log` + `log_0000.tar.gz`–`log_0005.tar.gz`, `00:00:07.988` → `00:03:46.309`)
- Export `20261225-144347-CrAyaS-complete` (boot + 5× 360-camera takeover/exit cycles + `ACC OFF` transitions):
  - **Hook registration**: `hooked NormalModeResp` (`00:00:10.874`), `hooked SleepModeResp` (`00:00:10.878`), `hooked ExtendModeResp` (`00:00:10.887`).
  - **Boot handshake & automatic HDCP disable**: First 4 `Set Normal Mode Request. HDCP Configuration 1` (`00:00:14.053`–`00:00:14.344`) returned `Normal Mode Resp = 0`. On the 4th (`00:00:14.439`, `0.386 s` total):
    - `lvds-handshake-fix: NormalModeResp status 0 -> 1 (streak 4)` → `Display normal confirmed!`
    - `lvds-handshake-fix: disabled LVDS HDCP (lvds_hdcp_mode -> disable)`
    - `lvds-handshake-fix: requested LVDS_SetHdcpMode(0)` → `Hdcp mode Status = 0`, `Set HDCP Mode Request: Mode = 0, return status 0x0`
  - **HDCP stayed disabled**: All `59x` subsequent `Set Normal Mode Request` lines used `HDCP Configuration 0` (`0x` `HDCP Configuration 1` after boot; `0x` `Hdcp mode Status = 1`).
  - **5× 360-camera LVDS fault/clear cycles** (`00:02:56`–`00:03:34`, `LINE FAULT(S) were detected (0x24)` → `LVDS line fault cleared.`):
    - Every clear kept `Hdcp mode Status = 0` and recovered via `NormalModeResp status 0 -> 1 (streak 4)` in `0.382–0.405 s` (`00:03:03.337`, `00:03:10.254`, `00:03:19.511`, `00:03:26.490`, `00:03:34.885`).
    - **`0x` `LVDS Reset HDCP`** and **`0x` `Restart Serializer`** (compared to `126x` and `28x` on `f0dd4aba` on 2026-12-22).
  - **Other counts**: `16x` `NormalModeResp status 0 -> 1 (streak 4)`, `2x` `ExtendModeResp status 0 -> 1 (streak 1)` (`00:03:48.088`, `00:04:00.502`), `11x` `Hdcp mode Status = 0`, `1x` `No INT for last 5 sec.` (`00:03:01.663`), `6x` `Pulling Diag pin low`, `0x` `Pulling Diag pin high`, `0x` `LVDS_SetDeserEqualizer` / `Video Tuning`, `0x` `Timeout for transition`, `0x` `lvds-handshake-fix:` warnings/errors.
  - **Brightness**: `38x` `Brightness Level Resp` across 10 levels (`10`–`9800`); `5x` `Send Brightness failed` during the active fault window (e.g. `00:03:01.687`).
- Export `20261225-144914-wfn76j-complete` (boot + repeated `ACC OFF` / wake-up cycles):
  - **Hook registration**: `hooked NormalModeResp` (`00:00:10.864`), `hooked SleepModeResp` (`00:00:10.868`), `hooked ExtendModeResp` (`00:00:10.873`).
  - **Boot handshake & automatic HDCP disable**: First 4 `Set Normal Mode Request. HDCP Configuration 1` (`00:00:14.073`–`00:00:14.439`) failed; on the 4th (`00:00:14.558`, `0.485 s` total) `NormalModeResp status 0 -> 1 (streak 4)`, followed at `00:00:14.568` by `disabled LVDS HDCP (lvds_hdcp_mode -> disable)`, `requested LVDS_SetHdcpMode(0)`, `Hdcp mode Status = 0`, and `Set HDCP Mode Request: Mode = 0, return status 0x0`.
  - **Other counts**: `24x` subsequent `Set Normal Mode Request. HDCP Configuration 0` (`0x` `HDCP Configuration 1` after boot), `0x` `Hdcp mode Status = 1`, `0x` `LVDS Reset HDCP`, `0x` `Restart Serializer`, `0x` `LVDS line fault`, `0x` `Timeout for transition`, `0x` `lvds-handshake-fix:` warnings/errors; `7x` `NormalModeResp status 0 -> 1 (streak 4)`, `4x` `ExtendModeResp status 0 -> 1 (streak 1)` (`00:00:58.902`, `00:01:41.839`, `00:01:51.861`, `00:02:54.652`), `2x` `Sleep Mode Resp = 0` (`00:01:01.966`, `00:01:03.276` — interrupted by wake-up to `NormalMode` at `00:01:05.173` before streak 3), `7x` `Brightness Level Resp` (`10`, `9800`).
- Result: **Pass** — automatic RAM `lvds_hdcp_mode -> disable` and `LVDS_SetHdcpMode(0)` worked cleanly on both boots without manual `set_hdcp_config.sh`, eliminated HDCP reset / serializer restart loops across all 5 fault-clear cycles, kept `NormalModeResp` recovery at ~0.4–0.5 s, and logged zero shim warnings.
- Limits: `Pulling Diag pin high` did not occur in these captures (so `cleared LVDS Line Diagnostics pin (1 -> 0)` was not exercised here; previously seen on 2026-12-22), and `SleepModeResp` did not reach streak 3 before wake-up (previously seen on 2026-12-09). `qemu-arm` shim execution runs in CI (`.github/workflows/build-shims.yml`).

### 2026-12-27 — `lvds-handshake-fix` `1.1.0` (`0d7cb604b5c3a0948297140791b1e8e0`, post-boot `4U → 1U` `NormalModeResp`)

- Changes vs `a5ba5714fe96501d599347a39408c3e9`:
  - After the first `NormalModeResp` remap (`streak 4`, ~0.4 s) confirms an aftermarket display on boot, subsequent `NormalModeResp(0)` failures on the same boot remap on the 1st failure (`streak 1`, ~0.1 s); resets back to `4U` if a real `status != 0` arrives or the callback is re-registered.
  - Rebuilt via `sh build/build.sh` in Docker: `usb/tweaks/lvds-handshake-fix/assets/lvds_handshake_fix.so` MD5 `0d7cb604b5c3a0948297140791b1e8e0` (`fuel_ending_mmui.so` and `libpatch-svcjciblmsettings.so` unchanged).
- Isolated / container checks (targeted):
  - `CMU_TEST_ONLY=lvds-handshake-fix sh tools/test-in-container.sh workers`: Passed (`LVDS_HANDSHAKE_FIX_PASSED: 31 real package checks; ARM ELF header, distinct loaders, native-module refusal, broken states, reset hook, and saved uninstall.`).
  - `shellcheck tests/tweaks/lvds-handshake-fix/shim/run.sh` + 4-target `fixture.c` ARM cross-compile (`-Wall -Wextra -Werror`) + `readelf` check: Passed (`NEEDED: libc.so.6 libdl.so.2 libpthread.so.0 `, `MAX_GLIBC: 2.4`, `FIXTURE_AND_SHELLCHECK_OK`).
  - `tests/tweaks/lvds-handshake-fix/shim/run.sh` (`qemu-arm` execution): **Not run locally** (`qemu-arm` not installed in container; runs in `.github/workflows/build-shims.yml`).
- Vehicle verification:
  - Tester: piotrmocko
  - Source: Log Collector export `20261227-200731-0hCUpQ-complete` (Installer `2.1.1`, `log_rotation_size=512`, captured `292 s` after power-on; `log` + `log_0000.tar.gz`–`log_0005.tar.gz`, `00:00:08.766` → `00:04:52.528`).
  - **Hook registration**: `hooked NormalModeResp` (`00:00:11.853`), `hooked SleepModeResp` (`00:00:11.857`), `hooked ExtendModeResp` (`00:00:11.859`).
  - **Initial boot confirmation (`4U`) & automatic HDCP disable**: First 4 `Set Normal Mode Request. HDCP Configuration 1` (`00:00:15.014`–`00:00:15.337`) returned `Normal Mode Resp = 0`. On the 4th (`00:00:15.437`, `0.423 s` total):
    - `lvds-handshake-fix: NormalModeResp status 0 -> 1 (streak 4)` → `Display normal confirmed!`
    - `lvds-handshake-fix: disabled LVDS HDCP (lvds_hdcp_mode -> disable)`
    - `lvds-handshake-fix: requested LVDS_SetHdcpMode(0)` → `Hdcp mode Status = 0`, `Set HDCP Mode Request: Mode = 0, return status 0x0`
  - **9× 360-camera LVDS fault/clear cycles (`1U` fast recovery)** (`00:02:28`–`00:04:02`, `LINE FAULT(S) were detected (0x24)` → `LVDS line fault cleared.`):
    - Every clear kept `Hdcp mode Status = 0` and recovered on the 1st failure via `NormalModeResp status 0 -> 1 (streak 1)` in **`0.077–0.110 s`** (`00:02:46.465`, `00:02:52.606`, `00:02:58.816`, `00:03:05.974`, `00:03:15.474`, `00:03:25.225`, `00:03:50.421`, `00:03:57.234`, `00:04:02.492`), down from `0.382–0.405 s` with `4U`.
    - **`0x` `LVDS Reset HDCP`**, **`0x` `Restart Serializer`**, **`0x` `HDCP Configuration 1` after boot**, **`0x` `Hdcp mode Status = 1`**, and **`0x` `lvds-handshake-fix:` warnings/errors**.
  - **`ExtendModeResp` → wake-up persistence**: `ExtendModeResp status 0 -> 1 (streak 1)` at `00:03:30.541`, followed by wake-up `NormalModeResp status 0 -> 1 (streak 1)` at `00:03:34.320` (`HDCP Configuration 0`), confirming `1U` persisted across `ExtendModeResp`.
  - **Other counts**: `1x` `NormalModeResp (streak 4)`, `10x` `NormalModeResp (streak 1)`, `1x` `ExtendModeResp (streak 1)`, `19x` `Hdcp mode Status = 0`, `2x` `No INT for last 5 sec.` (`00:02:33.906`, `00:03:14.913`), `9x` `Pulling Diag pin low`, `0x` `Pulling Diag pin high`, `0x` `Timeout for transition`.
  - Result: **Pass** — initial `4U` boot confirmation + automatic HDCP disable worked cleanly, and all 10 post-boot `NormalModeResp` recoveries (9× 360-camera exits + 1× wake-up) completed in `~0.08–0.11 s` with zero HDCP/serializer loops and zero shim warnings.
  - Limits: `Pulling Diag pin high` and `SleepModeResp` did not occur in this capture (previously verified on 2026-12-22 and 2026-12-09 respectively).

### 2027-01-01 — `1.1.0` vehicle run: two flickers after the first 360 camera exit

- Tester: piotrmocko
- Firmware: 74.00.324A EU, aftermarket widescreen display, aftermarket 360 camera
- Source: Log Collector export `20270101-104856-OTNCqJ-complete` (Installer `2.2.0`, 8 rotated files plus the active log)
- Observed by the driver: two flickers after leaving the 360 camera, then the normal main menu.

| Log time | Event |
| --- | --- |
| `00:00:34.770` | `No INT for last 500 msec.` after an ACC on → off → on change. The display stops answering |
| `00:00:41.310` | Reverse engaged |
| `00:00:44.710` | `LVDS line fault occurred.` (the camera module takes the line) |
| `00:00:55.451` | Reverse released |
| `00:01:12.967` | `LVDS line fault cleared.` with `lvds_hdcp_mode` still `enable` |
| `00:01:13.446`, `00:01:13.894` | `Restart Serializer : err count = 11` (two restarts, matching the two flickers) |
| `00:01:14.290` | First `Normal Mode Resp = 0` |
| `00:01:14.979` | `NormalModeResp status 0 -> 1 (streak 4)`, HDCP disabled. No restart after this |
| `00:04:33.823` | Second camera exit: no serializer restart, `NormalModeResp` remapped on the first failure |

- Cause: from `00:00:34.770` to `00:01:14.2` the system service sent 20 `Set Normal Mode Request` and `lvds_service` emitted no `NormalModeResp`. `1.1.0` disabled HDCP only after four failed responses, so HDCP was still enabled at the camera exit. A lower threshold alone would not have helped: the first response came after both restarts.
- Result: **Fail** for a camera exit before the first response; **Pass** for the later exit.

## `1.2.0` — Aftermarket Screen Flicker Fix (formerly LVDS Handshake Fix)

- Every `NormalModeResp`, `ExtendModeResp` and `SleepModeResp` with status `0` is remapped from the first one.
- `lvds_hdcp_mode` is set to `disable` (RAM only) when `NormalModeResp` is registered and checked again before every `LVDS_SetNormalMode()` request and after every remapped `NormalModeResp`. `LVDS_SetHdcpMode(0)` is sent once, and again if HDCP was re-enabled. No response from the display is needed.
- The tweak is for aftermarket displays only: HDCP is now disabled without checking which display is fitted.

| Check | Result |
| --- | --- |
| `build/build.sh` | `lvds_handshake_fix.so` `23fddbe52b5f9695e920c325c0789b83`; the other shims are unchanged |
| `tests/tweaks/lvds-handshake-fix/shim/run.sh` under `qemu-arm` in a container | 120 checks, 0 failed. Against the `1.1.0` binary the same tests fail, including the case with no response from the display |
| `svcjciblmsystem.so` and `libjcilvds_client.so` in the ADR 74.00.324A, 331A, 332A and 333A stock files | Byte-identical to 74.00.324A EU, where the `LVDS_SetNormalMode()` signature was read |
| `lvds_service` in ADR 331A, 332A and 333A (`bf233ca0ea50f00aef6d730a2277cd67`) against 324A (`1d3e74362d4a97814a9f0fb316ff583f`) | Different file, identical on all three. Static comparison of 333A with 324A: the HDCP state machine, line fault handler, retry code and mode request handlers have the same instructions. `LVDS_getHDCPModeNVRAM()` reads the same path and values and returns the same results. `LVDS_SetCurrentMode()` adds contrast setup after a successful NormalMode; its failure path still ends in `NormalModeResp(0)` |
| Vehicle test of `1.2.0` | **Not run**. To do: engage reverse right after starting, leave the 360 camera, and check for zero `Restart Serializer` lines; also ACC OFF and standby |
