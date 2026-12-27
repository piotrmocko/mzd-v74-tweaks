# TP-Link Archer T2U Wi-Fi 5GHz RTL8811AU Driver

Loads a supported **TP-Link Archer T2U** USB Wi-Fi adapter at every startup as a second, **5 GHz** radio (`wlan1`), while the built-in radio stays `wlan0` so the CMU's own Wi-Fi features and SSH keep working.

To use `wlan1` for 5 GHz Wireless Android Auto, install **Android Auto Mod**, enable **Android Auto Wireless**, and select **External USB 5 GHz**. This tweak then starts Android Auto Mod's access point on `wlan1` at every startup.

## Features

- **Dedicated 5 GHz radio (`wlan1`)**: Brings up the USB adapter as `wlan1` after `start_wifi` and `stage_usb` so built-in `wlan0` stays intact.
- **Wireless Android Auto on `wlan1`**: Starts Android Auto Mod's `start-aa-ap.sh` at boot only when **Android Auto Wireless** is enabled with **External USB 5 GHz** (`aa_iface = wlan1`).
- **Silent-radio recovery**: Installs `reset-aa-dongle.sh` so `aaw_listend` can re-probe the adapter and restart the access point if the phone reports the Wi-Fi network as unavailable.
- **Persistent installation**: Stores the module and loader under `/data_persist/mzd-tweaks/wl/`, surviving firmware updates and factory resets.
- **Fixed regulatory domain**: Uses **2.4 GHz channels 1–13** and **5 GHz channels 36–48**; ensure these channels are permitted in your region.

## Supported adapters & installation blockers

- **Supported adapters**: **TP-Link Archer T2U v3** (`2357:011f`), **T2U Nano** (`2357:011e`), and **T2U Plus** (`2357:0120`). **T2U v1 uses a MediaTek chip and does not work.**
- **Adapter power**: Plug into the stock Mazda USB hub (powered only with ACC/ignition on). Installing with the adapter unplugged is fine.
- **Installation refused if**:
  - `cfg80211.ko` does not match stock `74.00.324` / `74.00.331` / `74.00.332` / `74.00.333`.
  - A manual `cmu150-rtl8811au` installation is present (the install guide's `/data_persist/wl` exists or `load_wlan1` is in `/jci/sm/sm.conf` or `sm_WCP.conf`) — remove the manual installation first.
  - A manual `start_aa_ap` entry is present in `sm.conf` / `sm_WCP.conf` — remove it first.

## Verifying startup & installer logs

- **Boot log (SSH)**: `cat /data_persist/log/mzd-tplink-rtl8811au-boot.log` (`result=ok` and `wlan1` in `wlans=` confirms the adapter was found with ACC/ignition on). Failure details are saved to `mzd-tplink-rtl8811au-dmesg.log` (logs are capped at 16 KiB total).
- **Installer logs**: Saved on the USB drive under `reports/tplink-rtl8811au/`.

## Credits and license

- Author: `@PingusPepan` ([cmu150-rtl8811au](https://github.com/PingusPepan/cmu150-rtl8811au) v1.0.0; `wlan1` AA scripts from [oem-aa-mod](https://github.com/PingusPepan/oem-aa-mod) 2.0.0)
- License: GPL-2.0-only (`LICENSE`) for the driver/loader; AGPL-3.0-or-later for `reset-aa-dongle.sh`.
