# Fuel Consumption Ending Screen

Fuel Consumption Ending Screen version **1.1.0** for Mazda CMU **74.00.324**.

Shows the Fuel Consumption summary screen (with filled graphs) when you turn the ignition off, instead of the stock i-stop effectiveness screen, and keeps it visible for 7 seconds (or up to 30 seconds when paired with **MZD Tweaks**).

## Features

- **Cars with i-stop**: Replaces the i-stop ending screen with the Fuel Consumption screen and populates its graphs.
- **Cars without i-stop**: Keeps the Fuel Consumption ending screen and extends its display time from 5 seconds to 7 seconds (or your chosen duration).
- **Configurable duration**: When [MZD Tweaks](../mzd-tweaks/README.md) is also installed, you can adjust **Fuel ending time** from **5 to 30 seconds** in **Applications > MZD Tweaks**.

| Stock (i-stop car) | Tweak |
| --- | --- |
| ![Stock i-stop ending screen](../../../wiki/images/fuel-consumption/fuel-ending-istop-stock.png) | ![Fuel Consumption ending screen](../../../wiki/images/fuel-consumption/fuel-ending-bar-stock.png) |

## Compatibility

- Works on Mazda vehicles running firmware **74.00.324**, with or without i-stop.
- The ending screen must be enabled in the car's **Fuel Consumption** settings (just like the stock screen).
- Turning i-stop off with the dashboard button does not affect this tweak.

## Issues

- **Installed via older `fuel-consumption.sh` script**: Uninstall the old Fuel ending screen and Fuel ending data tweaks first using the old package. Installation is blocked if another copy of the shim or an unknown change to `ecoenergyApp.js` is detected.

## Installation and removal

- **Install**: Select **Fuel Consumption Ending Screen** in the MZD Tweaks installer and choose **Install**. Restart the CMU when prompted.
- **Uninstall**: Select **Uninstall** in the installer and restart the CMU. Unrelated changes to `ecoenergyApp.js` are preserved where possible. (Note: **Restore originals** resets all patches on affected files.)

## Installed files and diagnostics

- **Patched file**: `/jci/gui/apps/ecoenergy/js/ecoenergyApp.js`
- **MMUI shim**: `/tmp/mnt/data_persist/mzd-tweaks/shims/fuel-consumption-ending/fuel_ending_mmui.so`
- **Action reports**: Saved on the USB drive under `reports/fuel-consumption-ending/<action>-<timestamp>-<unique>/`.

## Credits and license

- Author: `@patrikguth`
- License: [CC BY-NC-SA 4.0](../../../LICENSE) (non-commercial use only).
