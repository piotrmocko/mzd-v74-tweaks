# 🔌 Aftermarket Screen Flicker Fix

*Part of [All Tweaks](Tweaks) (System)* · Version **1.2.0** · Firmware **74.00.324 / 74.00.331 - 333**

Stops picture flicker after the 360 camera view, long startup freezes and slow shutdown on cars with an **aftermarket (non-Mazda) screen**.

> ⚠️ **For aftermarket screens only.** Do not install this tweak if your car has the original Mazda screen.

Before version 1.2.0 this tweak was called **LVDS Handshake Fix**. Its id is still `lvds-handshake-fix`, which you will see in logs and folder names.

## ✨ What It Fixes

The Mazda system expects the screen to answer when it is switched on or off. Many aftermarket screens answer wrongly or not at all, and the system keeps retrying.

| Problem | With the tweak |
| --- | --- |
| The picture flickers after you leave an aftermarket 360 camera view | The system no longer restarts the video link, which caused the flicker |
| The startup animation stays for about 2 minutes | Startup continues after the first failed answer |
| Switching off takes about 15 seconds longer and the Ending Screen is missing | The Ending Screen can start right away |
| Going to standby takes about 10 seconds longer | Standby continues after the first failed answer |

A short blank picture at the moment the 360 camera module switches the screen back can remain. The camera module does that, not the Mazda system.

## ✅ Compatibility

- Made for aftermarket screens, such as 10.25-inch and 12.3-inch widescreen units.
- To fix stretched menus on these screens, see [Widescreen](Tweak-Widescreen). To show the Fuel Consumption Ending Screen when you switch off the ignition, see [Fuel Consumption Ending Screen](Tweak-Fuel-Consumption-Ending).

## 💿 Installation and Removal

- **Install**: Select **System → Aftermarket Screen Flicker Fix** in the MZD Tweaks installer and choose **Install**. Restart the CMU to apply.
- **Uninstall**: Select **Uninstall** in the installer and restart the CMU. This restores `/jci/sm/sm.conf` and `/jci/sm/sm_WCP.conf`.

## ⚙️ How It Works

This section and the next one are for troubleshooting. You do not need them to use the tweak.

- A small library (`LD_PRELOAD` shim) is loaded into the system service. `/jci/system/svcjciblmsystem.so` and `/jci/lvds/lvds_service` are not changed.
- Failed answers (`NormalModeResp`, `ExtendModeResp` and `SleepModeResp` with status `0`) are passed on as `1` from the first one. `lvds_service` has already tried 3 times by then.
- HDCP (copy protection) on the screen link is turned off when the service starts and checked before every request to switch the screen on and after every failed answer. Aftermarket screens do not support it. The stock software turns it on when the 360 camera gives the screen back and then restarts the video link again and again. The setting is changed in RAM only.
- The line diagnostics pin (GPIO 130) is set back to `0` if the system left it high after an interruption of 5 seconds or more.

## 🔍 Validating with Logs

### Which logs to check

- **Use [Log Collector](Tweak-Logs-Collector)** (select **Tools → Log Collector → Run** *before* turning off the ignition). It saves the CMU running logs to your USB drive under:
  - `exports/logs-collector/<timestamp>-complete/logs/log` (active log)
  - `exports/logs-collector/<timestamp>-complete/logs/log_000*.tar.gz` (rotated compressed logs; unpack each archive to inspect its `log` file alongside the active one)
- On the CMU itself, these correspond to `/var/log/running_log/log` and `/var/log/running_log/log_000*.tar.gz`.
- Installer action reports (`reports/lvds-handshake-fix/<action>-<timestamp>-<unique>/run.log`) only record install/uninstall results and do **not** contain runtime LVDS handshake or flicker events.
- To check the flicker, open and leave the 360 camera view a few times, once right after starting the car, then run **Log Collector** before you switch off the ignition. If your unit has a long boot hang, collect logs right after the boot animation clears (or once the CMU recovers).

### Before installing: check if the tweak can help

Search all collected `log` files (including extracted `log_000*.tar.gz` files) for the symptoms below:

| Symptom | Log entries to look for |
| --- | --- |
| 2-minute boot or wake-up hang (`TranLogoEnd` stuck) | `Send NormalMode Failed`, `Normal Mode Resp = 0`, `Display normal confirmed with status: 0`, `Waiting for display status request timeouted!` |
| ~15 s `ACC OFF` delay or missing Ending Screen | `Send ExtendMode Failed`, `Extended Mode Resp = 0` |
| ~10.5 s Delay → Standby timeout | `Send SleepMode Failed`, `Sleep Mode Resp = 0` |
| Post-360-camera picture flicker / jitter | `LVDS line fault cleared.` followed by `Hdcp mode Status = 1`, `LVDS Reset HDCP:-> FAILED !!`, and `Restart Serializer : err count = 11` (with `Set Normal Mode Request. HDCP Configuration 1` at boot) |
| Stuck line-diagnostics pin after ≥5 s outage | `No INT for last 5 sec.` and `Pulling Diag pin high` |

If your logs show normal handshakes (`status: 1`) and none of the lines above, the screen does not need this tweak.

### After installing: confirm it is active and resolved the issue

Filter the extracted running logs for `lvds-handshake-fix:` and related LVDS events (for example, on Linux/macOS):

```sh
grep -E "lvds-handshake-fix:|HDCP Configuration|Hdcp mode Status|Set HDCP Mode Request|LVDS Reset HDCP|Restart Serializer|LVDS line fault|Pulling Diag pin|Timeout for transition" log
```

1. **Loaded and hooked on every boot** (must appear once per boot):
   - `lvds-handshake-fix: hooked NormalModeResp`
   - `lvds-handshake-fix: hooked SleepModeResp`
   - `lvds-handshake-fix: hooked ExtendModeResp`
2. **HDCP is off from startup**:
   - `lvds-handshake-fix: disabled LVDS HDCP (lvds_hdcp_mode -> disable)` and `lvds-handshake-fix: requested LVDS_SetHdcpMode(0)`, both before or together with the first `Set Normal Mode Request.`
3. **Failed answers are handled**:
   - `lvds-handshake-fix: NormalModeResp status 0 -> 1` (startup, wake-up and after the 360 camera), followed by `Display normal confirmed!`
   - `lvds-handshake-fix: ExtendModeResp status 0 -> 1` (ignition off)
   - `lvds-handshake-fix: SleepModeResp status 0 -> 1` (only if the unit goes to standby)
   - `lvds-handshake-fix: cleared LVDS Line Diagnostics pin (1 -> 0)` (only after `Pulling Diag pin high`)
4. **The faults are gone**:
   - Every `Set Normal Mode Request.` shows **`HDCP Configuration 0`**.
   - After `LVDS line fault cleared.` there are **no** `LVDS Reset HDCP:-> FAILED !!` and **no** `Restart Serializer : err count = 11` lines.
   - There are **no** `lvds-handshake-fix:` warnings (`failed to ...`, `... not found`).

## 📂 Files and Diagnostics

- **Payload**: `/tmp/mnt/data_persist/mzd-tweaks/shims/lvds-handshake-fix/lvds_handshake_fix.so` (do not edit manually)
- **Modified configs**: `/jci/sm/sm.conf`, `/jci/sm/sm_WCP.conf`
- **Runtime logs**: Written via `syslog` to the CMU running logs (`/var/log/running_log/`, filter `lvds-handshake-fix:`, also exported by [Log Collector](Tweak-Logs-Collector)).
- **Action reports**: Saved on the USB drive under `reports/lvds-handshake-fix/<action>-<timestamp>-<unique>/`.

## 🙏 Credits and License

- Author: [@piotrmocko](https://github.com/piotrmocko)
- Source: `src/mazda/patches/lvds_handshake_fix/`
- License: CC BY-NC-SA 4.0 (non-commercial use only).
