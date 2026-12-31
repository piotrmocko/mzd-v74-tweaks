# 📶 TP-Link Archer T2U Wi-Fi 5GHz RTL8811AU Driver

*Part of [All Tweaks](Tweaks) (System)* · Version **1.2.0** (bundles `cmu150-rtl8811au` **1.0.0**) · Firmware **74.00.324 / 74.00.331 - 333**

Loads a supported **TP-Link Archer T2U** USB Wi-Fi adapter at every startup as a second, **5 GHz** radio (`wlan1`), while the built-in radio stays `wlan0` so the CMU's own Wi-Fi features and SSH keep working.

To use `wlan1` for 5 GHz Wireless Android Auto, install [Android Auto Mod](Tweak-Android-Auto), enable **Android Auto Wireless** and select **External USB 5 GHz**. This tweak then starts Android Auto Mod's access point on `wlan1` at every startup. Without Android Auto Mod, or with the built-in radio selected, it only loads the driver.

## ✨ Features

- **Dedicated 5 GHz radio (`wlan1`)**: Brings up the USB adapter as `wlan1` after `start_wifi` and `stage_usb` so built-in `wlan0` stays intact.
- **Wireless Android Auto on `wlan1`**: A `start_aa_ap` boot service runs after the driver and `aap_service` and starts Android Auto Mod's access point only when **Android Auto Wireless** is on with **External USB 5 GHz** selected.
- **Silent-radio recovery**: When the phone reports the Wi-Fi network as unavailable, the adapter is re-probed (like a replug) and the access point restarted.
- **Persistent installation**: Stores the kernel module and loader under `/data_persist/mzd-tweaks/wl/`, surviving firmware updates and factory resets.
- **Safety preflight checks**: Refuses to install if manual `cmu150-rtl8811au` files are already present or if `cfg80211.ko` does not match stock `74.00.324` / `74.00.331` / `74.00.332` / `74.00.333`.
- **Bounded boot diagnostics**: Records startup status and failure `dmesg` extracts in `/data_persist/log/` (capped at 16 KiB total).

## ✅ Hardware and Compatibility

### 🔌 Supported Adapters

- **TP-Link Archer T2U v3** (USB ID `2357:011f`). Check `Ver:` on the box or label: **v1 uses a MediaTek chip and does not work.**
- **TP-Link Archer T2U Nano** (USB ID `2357:011e`) — same chip, included in the driver's ID table.
- **TP-Link Archer T2U Plus** (USB ID `2357:0120`) — same chip, included in the driver's ID table.

### 📋 Connection and Firmware Requirements

- Plug the adapter into the stock Mazda USB hub. The hub only has power with ACC/ignition on, so the adapter shows up only then.
- The installer preflight details report whether a supported adapter is connected. This is informational only: installing with the adapter unplugged or ACC/ignition off is fine.
- Requires **MZD Connect 1** on firmware **74.00.324 / 74.00.331 - 333** with stock `cfg80211.ko`. The driver must match that exact module; on any other build it can load and hang the CMU.
- Installing is refused, without changing anything, when a `load_wlan1` boot entry is already in `/jci/sm/sm.conf` or `/jci/sm/sm_WCP.conf`, or the install guide's `/data_persist/wl` folder already exists (left behind by a manual `cmu150-rtl8811au` installation). Remove that manual installation using the upstream guide's Uninstall section first.
- Installing or updating from 1.0.x is also refused when a `start_aa_ap` boot entry is already there (added by hand from oem-aa-mod's `sm.conf.snippet`), because this tweak adds its own. Remove that entry first.

## 💿 Installation and Removal

- **Install**: Select **System > TP-Link Archer T2U Wi-Fi 5GHz RTL8811AU Driver** in the MZD Tweaks installer and choose **Install**. Exit the installer and restart the CMU.
- **Uninstall**: Select **Uninstall** in the installer and restart the CMU to remove the boot entry, `/data_persist/mzd-tweaks/wl/`, and diagnostic log files.

### 🔐 Verifying Startup over SSH

With ACC/ignition on and the adapter plugged in, the driver writes its latest startup result to `/data_persist/log/mzd-tplink-rtl8811au-boot.log` (at most 4 KiB):

```sh
cat /data_persist/log/mzd-tplink-rtl8811au-boot.log
```

- `result=ok` means the driver loaded. `wlan1` in `wlans=` means the adapter was found (a line without `wlan1` is normal if the CMU started with ACC/ignition off).
- On any other result, the reason is in that line and a `dmesg` extract is saved as `/data_persist/log/mzd-tplink-rtl8811au-dmesg.log` (at most 40 lines / 8 KiB).
- Logs survive reboot; the kernel boot ID correlates them with Wireless Android Auto logs even when the clock starts at 1970. On a new boot the previous breadcrumb moves to `mzd-tplink-rtl8811au-boot.log.1` (at most 4 KiB), while retries in the same boot replace only the current breadcrumb. The latest failure dump remains after a successful boot (total diagnostic content is bounded to 16 KiB). Uninstall and Restore System remove all owned diagnostic log files (including `/data_persist/log/aaw-dongle-reset.log` if `reset-aa-dongle.sh` ran).

## 📜 Regulatory

The driver uses a fixed regulatory domain regardless of country: **2.4 GHz channels 1–13** and **5 GHz channels 36–48**. Make sure these channels are permitted where you use it.

## 📂 Files and Diagnostics

- **Payload directory** (`/data_persist/mzd-tweaks/wl/`, persistent storage):
  - `rtl8812au.ko`: the driver kernel module
  - `load-wlan1.sh`: loads the module at startup (executable)
  - `dongle.conf`: the driver's channel plan
  - `start-aa-wlan1.sh`: starts wireless Android Auto on `wlan1` at startup (executable)
  - `reset-aa-dongle.sh`: re-probes a silent adapter for wireless Android Auto (executable, from oem-aa-mod 2.0.0)
- **Service configurations**: `/jci/sm/sm.conf` and `/jci/sm/sm_WCP.conf` (`load_wlan1` boot service after `start_wifi` and `stage_usb`, and `start_aa_ap` after `load_wlan1` and `aap_service`, both `reset_board="no"`)
- **Boot diagnostics**: `/data_persist/log/mzd-tplink-rtl8811au-boot.log`, `/data_persist/log/mzd-tplink-rtl8811au-boot.log.1`, and `/data_persist/log/mzd-tplink-rtl8811au-dmesg.log`
- **Dongle reset diagnostics**: `/data_persist/log/aaw-dongle-reset.log` (appended when `reset-aa-dongle.sh` runs)
- **Action reports**: Saved on the USB drive under `reports/tplink-rtl8811au/<action>-<timestamp>-<unique>/`.

## 🙏 Credits and License

- Author: [@PingusPepan](https://github.com/PingusPepan) ([cmu150-rtl8811au](https://github.com/PingusPepan/cmu150-rtl8811au), release [v1.0.0](https://github.com/PingusPepan/cmu150-rtl8811au/releases/tag/v1.0.0), commit `f38166f5757aa88f2e4a15c60579caa0f77739ad`, archive `cmu150-rtl8811au-1.0.0.tar.gz` SHA256 `862112dcada1582716927fdf0d18c11b9f37f155e13cadd1f238fadfc9d8cf66`)
- Wireless Android Auto on `wlan1`: `reset-aa-dongle.sh` and the `start_aa_ap` boot entry are adapted from [PingusPepan/oem-aa-mod](https://github.com/PingusPepan/oem-aa-mod) release [2.0.0](https://github.com/PingusPepan/oem-aa-mod/releases/tag/2.0.0) (AGPL-3.0-or-later); `start-aa-wlan1.sh` and `load-wlan1.sh` adaptations are GPL-2.0-only.
- License: GPL-2.0-only (upstream driver and loader source).
