# 🔌 LVDS Handshake Fix

*Part of [All Tweaks](Tweaks) (System)* · Version **1.1.0** · Firmware **74.00.324 / 74.00.331 / 74.00.333**

Prevents 2-minute boot animation hangs (`TranLogoEnd` stuck on screen), 15-second `ACC OFF` Delay/Ending Screen delays, ~10.5-second Delay → Standby timeouts, background UART retry/log spam, and post-360-camera picture flicker/jitter on aftermarket LVDS displays whose MCU intermittently returns invalid UART responses to `NormalMode`, `ExtendMode`, or `SleepMode` commands.

## ✨ Features

- **Non-invasive `LD_PRELOAD` shim**: Leaves `/jci/system/svcjciblmsystem.so` and `/jci/lvds/lvds_service` completely untouched on disk.
- **Per-mode failure thresholds**: Lets transient UART glitches on factory displays use the stock retry path while unblocking sustained aftermarket display handshake failures:
  - `NormalModeResp`: passes the first 3 consecutive `status == 0` events untouched, then remaps `0 → 1` on the 4th (~0.4 s at ~10 Hz) to confirm an aftermarket display. Subsequent `NormalModeResp` failures on the same boot remap on the 1st `0` (~0.1 s), resetting back to 4 if a real `status != 0` arrives or the callback is re-registered.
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

## 🔍 Validating with Logs

### Which logs to check

- **Use [Log Collector](Tweak-Logs-Collector)** (select **Tools → Log Collector → Run** *before* turning off the ignition). It saves the CMU running logs to your USB drive under:
  - `exports/logs-collector/<timestamp>-complete/logs/log` (active log)
  - `exports/logs-collector/<timestamp>-complete/logs/log_000*.tar.gz` (rotated compressed logs; unpack each archive to inspect its `log` file alongside the active one)
- On the CMU itself, these correspond to `/var/log/running_log/log` and `/var/log/running_log/log_000*.tar.gz`.
- Installer action reports (`reports/lvds-handshake-fix/<action>-<timestamp>-<unique>/run.log`) only record install/uninstall results and do **not** contain runtime LVDS handshake or flicker events.
- To reproduce post-360-camera flicker, trigger and exit the 360 camera view a few times during the same ignition cycle, then run **Log Collector**. If your unit has a long boot hang, collect logs right after the boot animation clears (or once the CMU recovers).

### Before installing: check if the tweak can help

Search all collected `log` files (including extracted `log_000*.tar.gz` files) for the symptoms below:

| Symptom | Log entries to look for |
| --- | --- |
| 2-minute boot or wake-up hang (`TranLogoEnd` stuck) | `Send NormalMode Failed`, `Normal Mode Resp = 0`, `Display normal confirmed with status: 0`, `Waiting for display status request timeouted!` |
| ~15 s `ACC OFF` delay or missing Ending Screen | `Send ExtendMode Failed`, `Extended Mode Resp = 0` |
| ~10.5 s Delay → Standby timeout | `Send SleepMode Failed`, `Sleep Mode Resp = 0` |
| Post-360-camera picture flicker / jitter | `LVDS line fault cleared.` followed by `Hdcp mode Status = 1`, `LVDS Reset HDCP:-> FAILED !!`, and `Restart Serializer : err count = 11` (with `Set Normal Mode Request. HDCP Configuration 1` at boot) |
| Stuck line-diagnostics pin after ≥5 s outage | `No INT for last 5 sec.` and `Pulling Diag pin high` |

If your logs show normal handshakes (`status: 1`) and none of the lines above, the display does not need this tweak (if installed anyway, it stays passive).

### After installing: confirm it is active and resolved the issue

Filter the extracted running logs for `lvds-handshake-fix:` and related LVDS events (for example, on Linux/macOS):

```sh
grep -E "lvds-handshake-fix:|HDCP Configuration|Hdcp mode Status|Set HDCP Mode Request|LVDS Reset HDCP|Restart Serializer|LVDS line fault|Pulling Diag pin|Timeout for transition" log
```

1. **Loaded and hooked on every boot** (must appear once per boot):
   - `lvds-handshake-fix: hooked NormalModeResp`
   - `lvds-handshake-fix: hooked SleepModeResp`
   - `lvds-handshake-fix: hooked ExtendModeResp`
2. **Active recovery on aftermarket displays**:
   - `lvds-handshake-fix: NormalModeResp status 0 -> 1 (streak 4)` on initial boot confirmation (~0.4 s, followed by `Display normal confirmed!`), and `lvds-handshake-fix: NormalModeResp status 0 -> 1 (streak 1)` on subsequent recoveries on the same boot (~0.1 s after `LVDS line fault cleared.` or wake-up, instead of a prolonged retry loop)
   - `lvds-handshake-fix: ExtendModeResp status 0 -> 1 (streak 1)` (unblocks `ACC OFF` → Delay / Ending Screen)
   - `lvds-handshake-fix: SleepModeResp status 0 -> 1 (streak 3)` (only appears if the unit stays in Delay → Standby long enough for 3 retries)
   - `lvds-handshake-fix: disabled LVDS HDCP (lvds_hdcp_mode -> disable)` and `lvds-handshake-fix: requested LVDS_SetHdcpMode(0)` once at boot, followed by `Hdcp mode Status = 0` and `Set HDCP Mode Request: Mode = 0, return status 0x0`
   - `lvds-handshake-fix: cleared LVDS Line Diagnostics pin (1 -> 0)` (only appears when `Pulling Diag pin high` occurred during an outage)
3. **Proof that the faults are gone**:
   - Every `Set Normal Mode Request.` after the initial boot remap shows **`HDCP Configuration 0`** (no `HDCP Configuration 1`).
   - After `LVDS line fault cleared.`, **`Hdcp mode Status = 0`** remains `0`, with **zero** `LVDS Reset HDCP:-> FAILED !!` and **zero** `Restart Serializer : err count = 11` lines.
   - **Zero** `lvds-handshake-fix:` warnings (such as `failed to read lvds_hdcp_mode`, `failed to disable lvds_hdcp_mode`, `LVDS_SetHdcpMode not found`, `LVDS_SetHdcpMode(0) failed`, or `failed to clear LVDS Line Diagnostics pin`).

On a healthy/factory display, seeing only the three `hooked` lines and no remaps or HDCP messages confirms the shim is loaded and safely passing traffic through untouched.

## 📂 Files and Diagnostics

- **Payload**: `/tmp/mnt/data_persist/mzd-tweaks/shims/lvds-handshake-fix/lvds_handshake_fix.so` (do not edit manually)
- **Modified configs**: `/jci/sm/sm.conf`, `/jci/sm/sm_WCP.conf`
- **Runtime logs**: Written via `syslog` to the CMU running logs (`/var/log/running_log/`, filter `lvds-handshake-fix:`, also exported by [Log Collector](Tweak-Logs-Collector)).
- **Action reports**: Saved on the USB drive under `reports/lvds-handshake-fix/<action>-<timestamp>-<unique>/`.

## 🙏 Credits and License

- Author: [@piotrmocko](https://github.com/piotrmocko)
- Source: `src/mazda/patches/lvds_handshake_fix/`
- License: CC BY-NC-SA 4.0 (non-commercial use only).
