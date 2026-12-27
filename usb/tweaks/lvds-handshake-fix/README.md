# LVDS Handshake Fix

Prevents 2-minute boot animation freezes (`TranLogoEnd` stuck on screen), 15-second `ACC OFF` Delay/Ending Screen delays, 10.5-second Delay to Standby timeouts, background UART retry/log spam, and post-360-camera picture flicker/jitter on aftermarket LVDS displays whose MCU intermittently returns invalid UART responses to `NormalMode`, `ExtendMode`, or `SleepMode` commands.

## Features

- **Unblocks `NormalMode` boot and wakeup freezes**: Passes the first 3 consecutive `status == 0` events through untouched, then remaps `0 -> 1` on the 4th failure (~0.4 s) to confirm an aftermarket display instead of retrying at ~10 Hz until the ~120 s failsafe. Subsequent `NormalMode` failures on the same boot remap on the 1st failure (~0.1 s), resetting back to 4 if a real `status != 0` succeeds or the callback is re-registered.
- **Fixes post-360-camera picture flicker**: On every boot, the CMU enables `lvds_hdcp_mode`, which causes `lvds_service` to activate HDCP when an aftermarket 360 camera module clears an LVDS line fault and then hard-reset the LVDS serializer (GPIO 148) every 11 HDCP failures (~0.45–1.25 s). Once an aftermarket display is detected via a remapped `NormalModeResp`, the shim disables `lvds_hdcp_mode` in RAM (without committing to NVRAM flash), requests `LVDS_SetHdcpMode(0)`, and clears GPIO 130 (`LVDS Line Diagnostics`) if `lvds_service` left it stuck high after a >=5 s `No INT` outage. Factory displays that succeed with `status == 1` are never touched.
- **Unblocks `ExtendMode` on `ACC OFF`**: Remaps `0 -> 1` on the 1st failure (after `lvds_service`'s own 3 UART attempts) so the Ending Screen and `PowerDownAnimation` start without a ~15 s delay.
- **Unblocks `SleepMode` before Standby**: Passes the first 2 consecutive `status == 0` events through untouched, then remaps `0 -> 1` on the 3rd failure (~2.2 s) instead of hanging during Delay to Standby.
- **Preserves factory displays & transient glitches**: Successful handshakes (`status == 1`), gaps longer than 10 s between consecutive failures, backwards clock jumps, and callback re-registrations reset the per-mode counters automatically.

## Diagnostics & installer logs

- **CMU running logs**: Hook registration and remaps are logged to `/var/log/running_log/` via `syslog` with the `lvds-handshake-fix:` prefix.
- **Installer logs**: Saved on the USB drive under `reports/lvds-handshake-fix/`.

## Credits and license

- Author: `@piotrmocko`
- License: [CC BY-NC-SA 4.0](../../../LICENSE) (non-commercial use only).
