# 🛣️ CarPlay HUD Mod

*Part of [All Tweaks](Tweaks) (System)* · Version **1.0.0** (bundles upstream **2.0.0**) · Firmware **74.00.324**

Displays turn-by-turn navigation directions, maneuver arrows, and street names from Apple CarPlay (Apple Maps, Google Maps, Waze) on your Mazda Active Driving Display (HUD).

## ✨ Features

- **HUD navigation**: Forwards turn directions, distance countdowns, and road names from Apple CarPlay to the vehicle's HUD.
- **Wired & wireless support**: Works with both standard wired CarPlay and factory/tweaked wireless CarPlay (`sm.conf` and `sm_WCP.conf`).
- **Safe execution**: Configures `jciCARPLAY` with `reset_board="no"` to prevent reboot loops.

## ✅ Compatibility

- **Stock MZD Connect only (not Android head units):** Works only with **stock MZD Connect** (`jciCARPLAY`) running native wired or wireless Apple CarPlay (including aftermarket 10.25" / 12.3" replacement screens when viewing the stock MZD system over LVDS). It does **not** work with navigation apps or CarPlay emulators/apps running inside an aftermarket Android head unit's Android OS side.
- **Windshield Color HUD (`WHUD_color`)**: Fully supported (arrows, distances, and street names).
- **Combiner HUD (`CHUD_mono`, `CHUD_color`)**: Displays basic navigation info; street names are not supported on combiner displays.
- **Vehicles without HUD (`none`) or unknown HUD**: Not supported (blocked automatically before installation).

## 💿 Installation and Removal

- **Install**: Select **CarPlay HUD Mod** in the MZD Tweaks installer and choose **Install**. Restart the CMU when prompted.
- **Uninstall**: Select **Uninstall** in the installer and restart the CMU to restore original service and device manager configs.

### 🧹 Uninstalling a Previous Standalone `mazda-carplay-hud` Installation
If MZD Tweaks blocks installation because `libpatch-blmjcicarplay.so` is already referenced from an earlier standalone `KidMixer/mazda-carplay-hud` installation:

- **Option A — USB Stick (`tweaks.sh`):**
  1. Copy the original `mazda-carplay-hud` `install/` files (`tweaks.sh`, `dataRetrieval_config.txt`, `jci-autoupdate`, and your `cmu_dataretrieval.up`) onto the root of a **FAT32** USB drive.
  2. Put the car in **ACC** mode, wait for Mazda Connect to boot, and plug in the USB drive.
  3. When the on-screen dialog appears, select **Uninstall** and wait for the CMU to restore backups and reboot automatically.
- **Option B — SSH (`uninstall.sh`):**
  1. Connect to your CMU over SSH (`ssh jci@<car-ip>`).
  2. Copy or navigate to the original `mazda-carplay-hud` `install/` folder and run:
     ```sh
     sh uninstall.sh
     reboot
     ```
     This restores `/data_persist/sm.conf.bak_precphud`, `sm_WCP.conf.bak_precphud`, and `devmgr_config_master.xml.bak_precphud` and removes `/data_persist/cp-hud-mod`.
- **Fallback:** If you no longer have the original files or backups, re-flash firmware **`74.00.324`** (see [Compatibility & Firmware Update](Compatibility-and-Firmware-Update)).

## 📂 Files and Diagnostics

- **Payload**: `/tmp/mnt/data_persist/mzd-tweaks/shims/carplay-hud/libpatch-blmjcicarplay.so`
- **Modified configs**: `/jci/sm/sm.conf`, `/jci/sm/sm_WCP.conf`, `/etc/devmgr_config_master.xml`
- **Bridge runtime log**: `/tmp/carplay_bridge.log` (written during active navigation)
- **Action reports**: Saved on the USB drive under `reports/carplay-hud/<action>-<timestamp>-<unique>/`.

## 🙏 Credits and License

- Upstream author: [@KidMixer](https://github.com/KidMixer) ([KidMixer/mazda-carplay-hud](https://github.com/KidMixer/mazda-carplay-hud/releases/tag/v2.0.0)) · [Turn by turn in HUD with Carplay | Mazda 3 Forum](https://www.mazda3revolution.com/threads/turn-by-turn-in-hud-with-carplay.258547/)
- Launcher integration: [@piotrmocko](https://github.com/piotrmocko)
- Upstream license: AGPL-3.0-or-later.
