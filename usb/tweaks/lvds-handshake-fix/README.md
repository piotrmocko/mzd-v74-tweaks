# LVDS Handshake Fix

Prevents 2-minute boot animation freezes (`TranLogoEnd` stuck on screen), 15-second `ACC OFF` Delay/Ending Screen delays, 10.5-second Delay to Standby timeouts, and background UART retry/log spam on aftermarket LVDS displays whose MCU intermittently returns invalid UART responses to `NormalMode`, `ExtendMode`, or `SleepMode` commands.

## Features

- **Unblocks `NormalMode` boot freezes**: Passes the first 3 consecutive `status == 0` events through untouched, then remaps `0 -> 1` on the 4th failure (~0.4 s) instead of retrying at ~10 Hz until the ~120 s failsafe.
- **Unblocks `ExtendMode` on `ACC OFF`**: Remaps `0 -> 1` on the 1st failure (after `lvds_service`'s own 3 UART attempts) so the Ending Screen and `PowerDownAnimation` start without a ~15 s delay.
- **Unblocks `SleepMode` before Standby**: Passes the first 2 consecutive `status == 0` events through untouched, then remaps `0 -> 1` on the 3rd failure (~2.2 s) instead of hanging during Delay to Standby.
- **Preserves factory displays & transient glitches**: Successful handshakes (`status == 1`), gaps longer than 10 s between consecutive failures, backwards clock jumps, and callback re-registrations reset the per-mode counters automatically.

## Diagnostics & installer logs

- **CMU running logs**: Hook registration and remaps are logged to `/var/log/running_log/` via `syslog` with the `lvds-handshake-fix:` prefix.
- **Installer logs**: Saved on the USB drive under `reports/lvds-handshake-fix/`.

## Credits and license

- Author: `@piotrmocko`
- License: [CC BY-NC-SA 4.0](../../../LICENSE) (non-commercial use only).
