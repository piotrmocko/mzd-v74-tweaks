# CarPlay HUD Mod

Displays turn-by-turn navigation directions, maneuver arrows, and street names from Apple CarPlay (Apple Maps and Google Maps) on your Mazda Active Driving Display (HUD).

## Features

- **HUD navigation**: Forwards turn directions, distance countdowns, and road names from Apple CarPlay to the vehicle's HUD.
- **Wired & wireless support**: Works with both standard wired CarPlay and factory/tweaked wireless CarPlay (`sm.conf` and `sm_WCP.conf`).
- **Safe execution**: Configures `jciCARPLAY` with `reset_board="no"` to prevent reboot loops.

## HUD requirements

- **Windshield Color HUD**: Fully supported (arrows, distances, and street names). On some CMU languages, such as Hungarian, install **Instrument Cluster and HUD Language** with an English language for street names to appear.
- **Combiner HUD**: Displays basic navigation info; street names are not supported on combiner displays.
- **Turn-by-turn only (no map on HUD)**: Displays only turn-by-turn navigation in the same way as stock Mazda navigation, never a map. Anything stock navigation does not show on your HUD will not appear with this tweak either.
- **No HUD or unknown HUD**: Not supported (installation is blocked automatically).
- **Standalone `mazda-carplay-hud` installed**: Installation is blocked while another CarPlay HUD shim is loaded; uninstall it with its original installer, or run **Tools > Restore System** with **Everything, including other mods** to remove it (this restores whole files, so other changes to them are reset too).

## Diagnostics & installer logs

- **Bridge runtime log**: `/tmp/carplay_bridge.log` (written during active navigation).
- **Installer logs**: Saved on the USB drive under `reports/carplay-hud/`.

## Change from upstream 2.0.0

In countries that drive on the left, roundabout exits were drawn mirrored: a left exit pointed right.
`source/left-hand-roundabout.patch` corrects this; right-hand traffic is unchanged. The shipped library is
`source/mazda-carplay-hud-source.zip` plus that patch, built with the upstream Makefile and m3-toolchain `61ec0343`.
The Makefile links objects in `find` order, which changes the output bytes; the shipped order is `main`, `nav`, `oem/*`,
`hud/hud_send`, `devmgr_shim`.

## Credits and license

- Upstream author: `@KidMixer` ([KidMixer/mazda-carplay-hud](https://github.com/KidMixer/mazda-carplay-hud/releases/tag/v2.0.0))
- Launcher integration: `@piotrmocko`
- License: AGPL-3.0-or-later.
