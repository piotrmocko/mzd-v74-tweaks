# LVDS Handshake Fix

Fixes 2-minute boot animation freezes (`TranLogoEnd` stuck on screen), 15-second `ACC OFF` Delay/Ending Screen delays, 10.5-second Delay → Standby timeouts, and background UART retry/log spam on Mazda firmware **74.00.324** when paired with aftermarket LVDS displays whose MCU intermittently returns invalid UART responses to `NormalMode`, `ExtendMode`, or `SleepMode` commands.

## Root Cause

During startup/wakeup, `ACC OFF` entry to Delay (Ending Screen), and Standby entry, `/jci/lvds/lvds_service` (spawned from early-boot initramfs before `/` is mounted) sends the UART `NormalMode`, `ExtendMode`, or `SleepMode` command up to 3 times. When an aftermarket display returns an invalid/corrupted reply, `lvds_service` emits `LVDS_Signal_NormalModeResp(0)`, `LVDS_Signal_ExtendModeResp(0)`, or `LVDS_Signal_SleepModeResp(0)`.

In `/jci/system/svcjciblmsystem.so` (the `system_mazda_my14` service), `VideoProxy::init()` registers `display_normal_confirmed_cb`, `display_extended_confirmed_cb`, and `display_sleep_confirmed_cb` via PLT calls to `/jci/lib/libjcilvds_client.so`. When `status == 0` reaches `DisplayStateManager::onDisplayEvent()`, it retries repeatedly:

- `NormalMode` (boot / ACC-ON wakeup): retries at ~10 Hz until the ~120 s state-machine failsafe trips, while continuing to spam logs in the background.
- `ExtendMode` (ACC OFF): retries at ~1 Hz for ~15 s until `SYSTEM_NormalState -> SYSTEM_DelayState` times out, delaying the Ending Screen and `PowerDownAnimation`.
- `SleepMode` (Delay → Standby): retries at ~1 Hz for ~10.5 s until `SYSTEM_DelayState -> SYSTEM_StandbyState` times out and keeps retrying during standby.

## What It Changes

Leaves `/jci/system/svcjciblmsystem.so` and `/jci/lvds/lvds_service` completely untouched on disk. Installs an `LD_PRELOAD` shim built from `src/mazda/patches/lvds_handshake_fix/lvds_handshake_fix.c` into `/tmp/mnt/data_persist/mzd-tweaks/shims/lvds-handshake-fix/lvds_handshake_fix.so` and adds it to `system_mazda_my14` in `/jci/sm/sm.conf` and `/jci/sm/sm_WCP.conf`:

- Interposes `LVDS_NormalModeResp_enable()`, `LVDS_ExtendModeResp_enable()`, and `LVDS_SleepModeResp_enable()` when running inside `/jci/system/svcjciblmsystem.so`.
- Uses per-mode consecutive-failure thresholds when consecutive failures occur within 10 s of each other so transient UART glitches on factory displays continue using the stock retry path, while sustained failures are unblocked:
  - `NormalModeResp`: passes the first 3 consecutive `status == 0` events through untouched, then logs and remaps `0 → 1` on the 4th (~0.4 s at 10 Hz).
  - `ExtendModeResp`: logs and remaps `0 → 1` on the 1st failure (after `lvds_service`'s own 3 UART attempts) so the Ending Screen starts immediately on `ACC OFF`.
  - `SleepModeResp`: passes the first 2 consecutive `status == 0` events through untouched, then logs and remaps `0 → 1` on the 3rd (~2.2 s at 1 Hz).
- Any `status != 0` event, a gap longer than 10 s between consecutive failures, a backwards clock jump, or callback re-registration resets that mode's counter.
- Logs hook registration and remaps to the CMU running logs (`/var/log/running_log/`, via `syslog` with the `lvds-handshake-fix:` prefix at `Info`/`Warn` levels); successful handshakes (`status == 1`) and other processes pass through untouched.

## Installation & Removal

Supported firmware: **74.00.324**.

- **Install**: Select **System → LVDS Handshake Fix** in the USB installer and choose **Install**. Restart the CMU to apply.
- **Uninstall**: Select **Uninstall** in the installer and restart to remove the shim from `/tmp/mnt/data_persist/mzd-tweaks/shims/lvds-handshake-fix/` and restore `/jci/sm/sm.conf` and `/jci/sm/sm_WCP.conf`.
