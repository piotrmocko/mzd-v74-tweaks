# CarPlay HUD Mod

CarPlay HUD Mod version **0.9.0** (bundles upstream **2.0.0**) for Mazda CMU **74.00.324**.

Displays turn-by-turn navigation directions, maneuver arrows, and street names from Apple CarPlay (Apple Maps, Google Maps, Waze) on your Mazda Active Driving Display (HUD).

## Features

- **HUD navigation**: Forwards turn directions, distance countdowns, and road names from Apple CarPlay to the vehicle's HUD.
- **Wired & wireless support**: Works with both standard wired CarPlay and factory/tweaked wireless CarPlay (`sm.conf` and `sm_WCP.conf`).
- **Safe execution**: Configures `jciCARPLAY` with `reset_board="no"` to prevent reboot loops.

## Compatibility

- **Windshield Color HUD (`WHUD_color`)**: Fully supported (arrows, distances, and street names).
- **Combiner HUD (`CHUD_mono`, `CHUD_color`)**: Displays basic navigation info; street names are not supported on combiner displays.
- **Vehicles without HUD (`none`) or unknown HUD**: Not supported (blocked automatically before installation).

## Installation and removal

- **Install**: Select **CarPlay HUD Mod** in the MZD Tweaks installer and choose **Install**. Restart the CMU when prompted.
- **Uninstall**: Select **Uninstall** in the installer and restart the CMU to restore original service and device manager configs.

## Installed files and diagnostics

- **Payload**: `/tmp/mnt/data_persist/mzd-tweaks/shims/carplay-hud/libpatch-blmjcicarplay.so`
- **Modified configs**: `/jci/sm/sm.conf`, `/jci/sm/sm_WCP.conf`, `/etc/devmgr_config_master.xml`
- **Bridge runtime log**: `/tmp/carplay_bridge.log` (written during active navigation)
- **Action reports**: Saved on the USB drive under `reports/carplay-hud/<action>-<timestamp>-<unique>/`.

## Credits and license

- Upstream author: `@KidMixer` ([KidMixer/mazda-carplay-hud](https://github.com/KidMixer/mazda-carplay-hud/releases/tag/v2.0.0))
- Launcher integration: `@piotrmocko`
- Upstream license: AGPL-3.0-or-later (source snapshot in `source/mazda-carplay-hud-source.zip`).
