# LVDS Boot Hang Fix

Fixes 1–2 minute boot animation freezes (`TranLogoEnd` stuck on screen) and background 10 Hz retry/log spam on Mazda firmware **74.00.324** when paired with aftermarket LVDS displays whose MCU intermittently returns invalid UART responses to `NormalMode` commands.

## Root Cause

During startup (and display wakeups), `/jci/lvds/lvds_service` sends the UART `NormalMode` command (`LVDS_SendNormalMode`) up to 3 times. When an aftermarket display returns an invalid/corrupted reply within ~60–140 ms, `lvds_service` emits `LVDS_Signal_NormalModeResp(0)`.

In `svcjciblmsystem.so`, `DisplayStateManager::onDisplayEvent()` handles status `0` by immediately re-queuing `Normal` AND cancelling the `--lvds_timeout=1000` safety timer (`stopWaitingDisplayNormal()`). Because the UART failure returns in ~90 ms (faster than the 1000 ms timeout), the timeout never fires, `system_mazda_my14` spins at ~10 Hz until the ~120 s state-machine failsafe trips, and the 10 Hz retry loop continues spamming logs in the background.

## What It Changes

Applies a 2-instruction binary patch to `/jci/lvds/lvds_service` (OEM MD5 `1d3e74362d4a97814a9f0fb316ff583f`), leaving all 3 real UART attempts and `Error: Send NormalMode Failed` logging intact while reporting `NormalModeResp(1)` if all 3 attempts fail:

- **Offset `0x0cfb8` (`53176`, VMA `0x14fb8`)**: cold boot `LVDS_SetCurrentMode` failure (`mov r0, #0` → `mov r0, #1`)
- **Offset `0x0d8b4` (`55476`, VMA `0x158b4`)**: sleep wakeup `LVDS_SetCurrentMode` failure (`mov r0, #0` → `mov r0, #1`)

Successful handshakes are completely unaffected. Uninstalling restores the exact OEM instructions (and `.org` backup when unedited).

## Installation & Removal

Supported firmware: **74.00.324**.

- **Install**: Select **System → LVDS Boot Hang Fix** in the USB installer and choose **Install**. Restart the CMU to apply.
- **Uninstall**: Select **Uninstall** in the installer and restart to restore the stock behavior in `/jci/lvds/lvds_service`.
