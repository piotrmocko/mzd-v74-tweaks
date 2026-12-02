# LVDS Boot Hang Fix

Fixes 1–2 minute boot animation freezes (`TranLogoEnd` stuck on screen) and background 10 Hz retry/log spam on Mazda firmware **74.00.324** when paired with aftermarket LVDS displays whose MCU intermittently returns invalid UART responses to `NormalMode` commands.

## Root Cause

During startup (and display wakeups), `/jci/lvds/lvds_service` (spawned from early-boot initramfs before `/` is mounted) sends the UART `NormalMode` command (`LVDS_SendNormalMode`) up to 3 times. When an aftermarket display returns an invalid/corrupted reply within ~60–140 ms, `lvds_service` emits `LVDS_Signal_NormalModeResp(0)`.

In `/jci/system/svcjciblmsystem.so` (the `system_mazda_my14` service), `VideoProxy::init()` registers `display_normal_confirmed_cb` via a PLT call to `LVDS_NormalModeResp_enable()` in `/jci/lib/libjcilvds_client.so`. When `status == 0` reaches `DisplayStateManager::onDisplayEvent()`, it cancels the `--lvds_timeout=1000` safety timer (`stopWaitingDisplayNormal()`) and immediately re-queues `Normal` at ~10 Hz until the ~120 s state-machine failsafe trips, while continuing to spam logs in the background.

## What It Changes

Leaves `/jci/system/svcjciblmsystem.so` and `/jci/lvds/lvds_service` completely untouched on disk. Installs an `LD_PRELOAD` shim built from `src/mazda/patches/lvds_boot_fix/lvds_boot_fix.c` into `/tmp/mnt/data_persist/mzd-tweaks/shims/lvds-boot-fix/lvds_boot_fix.so` and adds it to `system_mazda_my14` in `/jci/sm/sm.conf` and `/jci/sm/sm_WCP.conf`:

- Interposes `LVDS_NormalModeResp_enable()` when running inside `/jci/system/svcjciblmsystem.so`.
- Wraps the registered callback so `status == 0` is logged once per occurrence to `/tmp/lvds-boot-fix.log` (32 KB cap) and remapped to `status == 1` before calling `display_normal_confirmed_cb`, covering both cold boot and standby/sleep wakeup handshakes.
- Keeps all 3 real UART attempts in `lvds_service` and failure logging intact; successful handshakes (`status == 1`) and other processes pass through untouched.

## Installation & Removal

Supported firmware: **74.00.324**.

- **Install**: Select **System → LVDS Boot Hang Fix** in the USB installer and choose **Install**. Restart the CMU to apply.
- **Uninstall**: Select **Uninstall** in the installer and restart to remove the shim from `/tmp/mnt/data_persist/mzd-tweaks/shims/lvds-boot-fix/` and restore `/jci/sm/sm.conf` and `/jci/sm/sm_WCP.conf`.
