# 🛣️ CarPlay HUD Mod

*Part of [All Tweaks](Tweaks) (System)* · Version **1.0.2** (bundles upstream **2.0.0** with a roundabout fix for left-hand traffic) · Firmware **74.00.324 / 74.00.331 - 333**

Displays turn-by-turn navigation directions, maneuver arrows, and street names from Apple CarPlay (Apple Maps, Google Maps) on your Mazda Active Driving Display (HUD). *(Waze does not currently send turn-by-turn maneuver data over CarPlay; see Common Issues & Solutions below.)*

## ✨ Features

- **HUD navigation**: Forwards turn directions, distance countdowns, and road names from Apple CarPlay to the vehicle's HUD.
- **Wired & wireless support**: Works with both standard wired CarPlay and factory/tweaked wireless CarPlay (`sm.conf` and `sm_WCP.conf`).
- **Safe execution**: Configures `jciCARPLAY` with `reset_board="no"` to prevent reboot loops.

![Apple CarPlay Turn-by-Turn HUD Navigation](images/hud/carplay-feature-hud.jpg)

## ✅ Compatibility

- **Stock MZD Connect only (not Android head units):** Works only with **stock MZD Connect** (`jciCARPLAY`) running native wired or wireless Apple CarPlay (including aftermarket 10.25" / 12.3" replacement screens when viewing the stock MZD system over LVDS). It does **not** work with navigation apps or CarPlay emulators/apps running inside an aftermarket Android head unit's Android OS side.
- **Windshield Color HUD (`WHUD_color`)**: Fully supported (arrows, distances, and street names). If the CMU language is Hungarian (`Display Characters = 21`), preflight recommends installing [Instrument Cluster and HUD Language](Tweak-Cluster-Language) with English; this warning does not block CarPlay HUD Mod installation.
- **Combiner HUD (`CHUD_mono`, `CHUD_color`)**: Displays basic navigation info; street names are not supported on combiner displays.
- **Turn-by-turn navigation only (no map on HUD)**: Does **not** display a map on the HUD — it only displays turn-by-turn navigation in the exact same way as stock Mazda navigation. If your stock navigation does not display something on the HUD, this tweak will not display it either.
- **Vehicles without HUD (`none`) or unknown HUD**: Not supported (blocked automatically before installation).

## 🔧 Common Issues & Solutions

- **Disappearing or missing street names on HUD**:
  - Some CMU languages (such as Hungarian, where the car reports `Display Characters = 21`) lack full HUD street-line font support, so street names are not drawn even though CarPlay sends them — use [Instrument Cluster and HUD Language](Tweak-Cluster-Language) (for example, set to English UK) to fix HUD street names while keeping the CMU menus in your language.
  - On imported vehicles where the street-info setting is hidden in the HUD menu, install [HUD Hidden Street Name Menu](Tweak-HUD-Street-Name) (color windshield HUD).
- **Waze navigation may not appear on the HUD**:
  - The HUD module can only display guidance that a navigation app sends over CarPlay. In the logs reviewed for [Discussion #79](https://github.com/piotrmocko/mzd-v74-tweaks/discussions/79), Waze took over the CarPlay turn-by-turn session but sent no usable maneuver or guidance events, leaving the module with nothing to display. This is an app-side limitation, not a HUD setting.
  - Reports say Waze 5.29.x is beginning to send navigation instructions to CarPlay instrument clusters, but the discussion's test with Waze 5.29.5 still showed no navigation events. Availability may vary by rollout, iOS version, or region; Waze is therefore not listed as a supported app.
  - **Tip:** Close Waze in the background when navigating with Google Maps — leaving Waze open can cause the HUD to freeze on the last Google Maps maneuver after that route ends.
- **Intermittent (~0.5 s) Google Maps HUD dropouts with Navigation SD card / Traffic Sign Recognition (TSR)**:
  - With the factory Navigation SD card inserted, the stock navigation continues running in the background and sends its own empty HUD frame (no arrow) whenever the road name changes, briefly blanking the CarPlay arrow for about half a second until the module re-sends it. An upstream fix has been submitted in [KidMixer/mazda-carplay-hud#11](https://github.com/KidMixer/mazda-carplay-hud/pull/11).
  - **Note on Traffic Sign Recognition (TSR):** Removing the Navigation SD card (with the engine off) stops the background navigation frames, **but on equipped cars stock Traffic Sign Recognition / speed limit signs on the HUD also stop working while the Navigation SD card is removed** (because factory navigation is not running). Reinsert the SD card if you want to keep stock TSR/speed signs active.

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
- **Option C — [Restore System](Tweak-Restore-System):** Select **Tools > Restore System**, choose **Everything, including other mods** and run it. It restores `sm.conf`, `sm_WCP.conf` and `devmgr_config_master.xml` from their backups, deletes `/data_persist/cp-hud-mod` and archives everything to your USB drive first. It restores whole files, so other changes to them (including other MZD Tweaks) are reset too; reinstall the tweaks you want afterwards.
- **Fallback:** If no verified backup exists, re-flash stock firmware (**`74.00.324`** or **`74.00.333`**; see [Compatibility & Firmware Update](Compatibility-and-Firmware-Update)).

## 📂 Files and Diagnostics

- **Payload**: `/tmp/mnt/data_persist/mzd-tweaks/shims/carplay-hud/libpatch-blmjcicarplay.so`
- **Modified configs**: `/jci/sm/sm.conf`, `/jci/sm/sm_WCP.conf`, `/etc/devmgr_config_master.xml`
- **Bridge runtime log**: `/tmp/carplay_bridge.log` (written during active navigation)
- **Action reports**: Saved on the USB drive under `reports/carplay-hud/<action>-<timestamp>-<unique>/`.

## 🙏 Credits and License

- Upstream author: [@KidMixer](https://github.com/KidMixer) ([KidMixer/mazda-carplay-hud](https://github.com/KidMixer/mazda-carplay-hud/releases/tag/v2.0.0)) · [Turn by turn in HUD with Carplay | Mazda 3 Forum](https://www.mazda3revolution.com/threads/turn-by-turn-in-hud-with-carplay.258547/)
- Launcher integration: [@piotrmocko](https://github.com/piotrmocko)
- Upstream license: AGPL-3.0-or-later.
