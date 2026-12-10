# ⛽ Fuel Consumption Ending Screen

*Part of [All Tweaks](Tweaks) (Interface)* · Version **1.1.0** · Firmware **74.00.324**

Shows the Fuel Consumption summary screen (with filled graphs) when you turn the ignition off, instead of the stock i-stop effectiveness screen, and keeps it visible for 7 seconds (or up to 30 seconds when paired with [MZD Tweaks](Tweak-MZD-Tweaks)).

## ✨ Features

- **Cars with i-stop**: Replaces the i-stop ending screen with the Fuel Consumption screen and populates its graphs.
- **Cars without i-stop**: Keeps the Fuel Consumption ending screen and extends its display time from 5 seconds to 7 seconds (or your chosen duration).
- **Configurable duration**: When [MZD Tweaks](Tweak-MZD-Tweaks) is also installed, you can adjust **Fuel ending time** from **5 to 30 seconds** in **Applications > MZD Tweaks**.
- **Trip summary**: When [Fuel Consumption Trip](Tweak-Fuel-Consumption-Trip) is also installed, the ending screen shows its layout with the fuel used, distance and average of the trip.

| Stock (i-stop car) | Tweak |
| --- | --- |
| ![Stock i-stop ending screen](images/fuel-consumption/fuel-ending-istop-stock.png) | ![Fuel Consumption ending screen](images/fuel-consumption/fuel-ending-bar-stock.png) |

## ✅ Compatibility

- Works on Mazda vehicles running firmware **74.00.324**, with or without i-stop.
- The ending screen must be enabled in the car's **Fuel Consumption** settings (just like the stock screen).
- Turning i-stop off with the dashboard button does not affect this tweak.

## 🔧 Issues

- **Installed via older `fuel-consumption.sh` script**: Uninstall the old Fuel ending screen and Fuel ending data tweaks first using the old package. Installation is blocked if another copy of the shim or an unknown change to `ecoenergyApp.js` is detected.

## 💿 Installation and Removal

- **Install**: Select **Fuel Consumption Ending Screen** in the MZD Tweaks installer and choose **Install**. Restart the CMU when prompted.
- **Uninstall**: Select **Uninstall** in the installer and restart the CMU. Unrelated changes to `ecoenergyApp.js` are preserved where possible. (Note: [Restore Originals](Tweak-Restore-Originals) resets all patches on affected files.)

## 📂 Files and Diagnostics

- **Patched file**: `/jci/gui/apps/ecoenergy/js/ecoenergyApp.js`
- **MMUI shim**: `/tmp/mnt/data_persist/mzd-tweaks/shims/fuel-consumption-ending/fuel_ending_mmui.so`
- **Action reports**: Saved on the USB drive under `reports/fuel-consumption-ending/<action>-<timestamp>-<unique>/`.

## 🙏 Credits and License

- Author: [@patrikguth](https://github.com/patrikguth)
- License: CC BY-NC-SA 4.0 (non-commercial use only).
