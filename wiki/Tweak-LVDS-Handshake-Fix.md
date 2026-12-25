# 🔌 LVDS Handshake Fix

*Part of [All Tweaks](Tweaks) (System)* · Version **1.1.0** · Firmware **74.00.324 / 74.00.331 / 74.00.333**

Prevents 2-minute boot animation hangs (`TranLogoEnd` stuck on screen), 15-second `ACC OFF` Delay/Ending Screen delays, ~10.5-second Delay → Standby timeouts, background UART retry/log spam, and post-360-camera picture flicker/jitter on aftermarket LVDS displays whose MCU intermittently returns invalid UART responses to `NormalMode`, `ExtendMode`, or `SleepMode` commands.

## ✨ Features

- **Non-invasive `LD_PRELOAD` shim**: Leaves `/jci/system/svcjciblmsystem.so` and `/jci/lvds/lvds_service` completely untouched on disk.
- **Per-mode failure thresholds**: Lets transient UART glitches on factory displays use the stock retry path while unblocking sustained aftermarket display handshake failures:
  - `NormalModeResp`: passes the first 3 consecutive `status == 0` events untouched, then remaps `0 → 1` on the 4th (~0.4 s at ~10 Hz).
  - Post-360-camera flicker prevention: after a remapped `NormalModeResp` (aftermarket display only — factory displays that succeed with `status == 1` are untouched), disables `lvds_hdcp_mode` in RAM (without NVRAM flash commit) and invokes `LVDS_SetHdcpMode(0)` so `lvds_service` does not start an HDCP reset / serializer restart loop (GPIO 148) when a 360 camera module clears an LVDS line fault, and clears GPIO 130 (`LVDS Line Diagnostics`) back to `0` if left stuck high after a >=5 s `No INT` outage.
  - `ExtendModeResp` (`ACC OFF` → Delay / Ending Screen): remaps `0 → 1` on the 1st failure (after `lvds_service`'s own 3 UART attempts) so the Ending Screen starts immediately.
  - `SleepModeResp` (Delay → Standby): passes the first 2 consecutive `status == 0` events untouched, then remaps `0 → 1` on the 3rd (~2.2 s at 1 Hz).
- **Safe passthrough**: Any `status != 0` event, a gap longer than 10 s between consecutive failures, a backwards clock jump, or callback re-registration resets that mode's counter. Healthy/factory displays and all other processes pass through untouched.

## ✅ Compatibility

- Intended for aftermarket LVDS displays (such as 10.25-inch and 12.3-inch widescreen units) experiencing boot animation freezes or `ACC OFF` transition timeouts.
- For UI/font scaling on 10.25-inch and 12.3-inch screens, see [Widescreen](Tweak-Widescreen). For showing the Fuel Consumption Ending Screen on `IG OFF`, see [Fuel Consumption Ending Screen](Tweak-Fuel-Consumption-Ending).

## 💿 Installation and Removal

- **Install**: Select **System → LVDS Handshake Fix** in the MZD Tweaks installer and choose **Install**. Restart the CMU to apply.
- **Uninstall**: Select **Uninstall** in the installer and restart the CMU to remove the shim and restore `/jci/sm/sm.conf` and `/jci/sm/sm_WCP.conf`.

## 📂 Files and Diagnostics

- **Payload**: `/tmp/mnt/data_persist/mzd-tweaks/shims/lvds-handshake-fix/lvds_handshake_fix.so` (do not edit manually)
- **Modified configs**: `/jci/sm/sm.conf`, `/jci/sm/sm_WCP.conf`
- **Runtime logs**: Written via `syslog` to the CMU running logs (`/var/log/running_log/`, filter `lvds-handshake-fix:`, also exported by [Log Collector](Tweak-Logs-Collector)).
- **Action reports**: Saved on the USB drive under `reports/lvds-handshake-fix/<action>-<timestamp>-<unique>/`.

## 🙏 Credits and License

- Author: [@piotrmocko](https://github.com/piotrmocko)
- Source: `src/mazda/patches/lvds_handshake_fix/`
- License: CC BY-NC-SA 4.0 (non-commercial use only).
