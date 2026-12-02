# LVDS Boot Hang Fix

Fixes 1–2 minute boot animation freezes (`TranLogoEnd` stuck on screen) and background 10 Hz retry/log spam on Mazda firmware **74.00.324** when paired with aftermarket LVDS displays whose MCU intermittently returns invalid UART responses to `NormalMode` commands.

## Root Cause

During startup (and display wakeups), `/jci/lvds/lvds_service` (spawned from early-boot initramfs before `/` is mounted) sends the UART `NormalMode` command (`LVDS_SendNormalMode`) up to 3 times. When an aftermarket display returns an invalid/corrupted reply within ~60–140 ms, `lvds_service` emits `LVDS_Signal_NormalModeResp(0)`.

In `/jci/system/svcjciblmsystem.so` (loaded from `/` by `system_mazda_my14` via `sm_svclauncher`), `DisplayStateManager::onDisplayEvent()` handles status `0` by immediately re-queuing `Normal` AND cancelling the `--lvds_timeout=1000` safety timer (`stopWaitingDisplayNormal()`). Because the UART failure returns in ~90 ms (faster than the 1000 ms timeout), the timeout never fires, `system_mazda_my14` spins at ~10 Hz until the ~120 s state-machine failsafe trips, and the 10 Hz retry loop continues spamming logs in the background.

Because `/jci/lvds/lvds_service` runs from the early-boot initramfs rather than `/`, patching `/jci/system/svcjciblmsystem.so` is required so the runtime process picks up the fix on boot.

## What It Changes

Applies a 1-byte binary patch to `/jci/system/svcjciblmsystem.so` (OEM MD5 `99e69bc2ce43e73be2f6001d9eec6a83`), leaving all 3 real UART attempts in `lvds_service` and failure logging in both `lvds_service` and `svcjciblmsystem.so` intact while treating `NormalModeResp` status `0` as confirmed (`true`) in `VideoProxy::display_normal_confirmed_cb`:

- **Offset `0xc1d88` (`793992`, 16-byte window at `0xc1d80` / `793984`)**: `movne r3, #0` → `movne r3, #1` (`00` → `01`), covering both cold boot and standby/sleep wakeup handshakes.

Successful handshakes (`status == 1`) are completely unaffected. Uninstalling restores the exact OEM byte (and `.org` backup cleanup when unedited).

## Installation & Removal

Supported firmware: **74.00.324**.

- **Install**: Select **System → LVDS Boot Hang Fix** in the USB installer and choose **Install**. Restart the CMU to apply.
- **Uninstall**: Select **Uninstall** in the installer and restart to restore the stock behavior in `/jci/system/svcjciblmsystem.so`.
