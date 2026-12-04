# Touchscreen While Driving

Touchscreen While Driving version **0.1.3** for Mazda CMU **74.00.324**.

Unlocks touchscreen input and Mazda menus while the vehicle is moving, while keeping GPS, compass, and navigation working normally.

## Features

- **Touchscreen at any speed**: Disables the LVDS touchscreen speed lock so you can tap the screen while driving (also required for touchscreen in Android Auto).
- **Menus stay unlocked**: Removes the `Global.AtSpeed` restriction in Mazda menus.
- **GPS & compass preserved**: Keeps the vehicle's general speed restriction enabled by default so navigation, GPS, and the instrument cluster compass keep working.

## Settings

Configurable in the MZD Tweaks installer before installing:

| Setting | Default | Description |
| --- | --- | --- |
| **GPS & General Speed Restriction** | `enabled` | Keeps the vehicle's general speed signal intact for GPS and compass. Only set to `disabled` if you specifically want to disable the general bus speed restriction (this can interrupt GPS/compass signals). |

## Installation and removal

- **Install**: Select **Touchscreen While Driving** in the MZD Tweaks installer and choose **Install**. Restart the CMU when prompted.
- **Uninstall**: Select **Uninstall** in the installer and restart the CMU. Original settings and `Common.js` are restored cleanly.

## Installed files and diagnostics

- **Backup**: `/tmp/mnt/resources/mzd-tweaks/touch-while-driving/original.txt`
- **Patched file**: `/jci/gui/common/js/Common.js`
- **Action reports**: Saved on the USB drive under `reports/touch-while-driving/<action>-<timestamp>-<unique>/`.

## Credits and license

- Author: `@softwarecrash`
- License: [CC BY-NC-SA 4.0](../../../LICENSE) (non-commercial use only).
