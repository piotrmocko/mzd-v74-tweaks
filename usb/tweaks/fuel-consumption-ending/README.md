# Fuel Consumption Ending Screen

Shows the Fuel Consumption summary screen (with filled graphs) when you turn the ignition off, instead of the stock i-stop effectiveness screen, and keeps it visible for 7 seconds (or up to 30 seconds when paired with **MZD Tweaks**).

## Features

- **Cars with i-stop**: Replaces the i-stop ending screen with the Fuel Consumption screen and populates its graphs.
- **Cars without i-stop**: Keeps the Fuel Consumption ending screen and extends its display time from 5 seconds to 7 seconds (or your chosen duration).
- **Configurable duration**: When **MZD Tweaks** is also installed, you can adjust **Fuel ending time** from **5 to 30 seconds** in **Applications > MZD Tweaks**.

## Requirements & installation blockers

- The ending screen must be enabled in the car's **Fuel Consumption** settings (just like the stock screen). Turning i-stop off with the dashboard button does not affect this tweak.
- **Installed via older `fuel-consumption.sh` script**: Uninstall the old Fuel ending screen and Fuel ending data tweaks first using the old package, or run **Tools > Restore System** with **Everything, including other mods** (this restores whole files, so other changes to them are reset too). Installation is blocked if another copy of the shim or an unknown change to `ecoenergyApp.js` is detected.

## Installer logs

Installer logs and action reports are saved on the USB drive under `reports/fuel-consumption-ending/`.

## Credits and license

- Author: `@patrikguth`
- License: [CC BY-NC-SA 4.0](../../../LICENSE) (non-commercial use only).
