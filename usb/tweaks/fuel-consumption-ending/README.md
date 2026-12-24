# Fuel Consumption Ending Screen

Shows the Fuel Consumption summary screen (with filled graphs) when you turn the ignition off, instead of the stock i-stop effectiveness screen, and keeps it visible for 7 seconds (or the time set in the Fuel Consumption settings or in **MZD Tweaks**).

## Features

- **Cars with i-stop**: Replaces the i-stop ending screen with the Fuel Consumption screen and populates its graphs.
- **Cars without i-stop**: Keeps the Fuel Consumption ending screen and extends its display time from 5 seconds to 7 seconds (or your chosen duration).
- **Configurable duration**: With **Fuel Consumption Values** 2.0 the time (3 to 15 seconds) is set in the stock Fuel Economy settings (**Ending screen duration**). When **MZD Tweaks** is also installed, its **Fuel ending time** (5 to 30 seconds) wins whenever it is not the default 7 seconds.
- **Trip summary**: When **Fuel Consumption Values** 2.0 is also installed, the ending screen shows its layout with the fuel used, distance and average of the trip.

## Requirements & installation blockers

- The ending screen must be enabled in the car's **Fuel Consumption** settings (just like the stock screen). Turning i-stop off with the dashboard button does not affect this tweak.
- **Installed via older `fuel-consumption.sh` script**: Uninstall the old Fuel ending screen and Fuel ending data tweaks first using the old package, or run **Tools > Restore System** with **Everything, including other mods** (this restores whole files, so other changes to them are reset too). Installation is blocked if another copy of the shim or an unknown change to `ecoenergyApp.js` is detected.

## Installer logs

Installer logs and action reports are saved on the USB drive under `reports/fuel-consumption-ending/`.

## Credits and license

- Author: `@patrikguth`
- License: [CC BY-NC-SA 4.0](../../../LICENSE) (non-commercial use only).
