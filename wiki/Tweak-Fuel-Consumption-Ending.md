# ⛽ Fuel Consumption Ending Screen

*Part of [All Tweaks](Tweaks) (Interface)* · Version **1.2.0** · Firmware **74.00.324 / 74.00.331 / 74.00.333**

Shows the Fuel Consumption summary screen (with filled graphs) when you turn the ignition off, instead of the stock i-stop effectiveness screen, and keeps it visible for 7 seconds (or the time set in the Fuel Consumption settings or in [MZD Tweaks](Tweak-MZD-Tweaks)).

## ✨ Features

- **Cars with i-stop**: Replaces the i-stop ending screen with the Fuel Consumption screen and populates its graphs.
- **Cars without i-stop**: Keeps the Fuel Consumption ending screen and extends its display time from 5 seconds to 7 seconds (or your chosen duration).
- **Configurable duration**: With [Fuel Consumption Values](Tweak-Fuel-Consumption-Values) 2.0 the time (3 to 15 seconds) is set in the stock Fuel Economy settings (**Ending screen duration**). When [MZD Tweaks](Tweak-MZD-Tweaks) is also installed, its **Fuel ending time** (5 to 30 seconds) wins whenever it is not the default 7 seconds.
- **Trip summary**: When [Fuel Consumption Values](Tweak-Fuel-Consumption-Values) 2.0 is also installed, the ending screen shows its layout with the fuel used, distance and average of the trip.

| Stock (i-stop car) | Tweak |
| --- | --- |
| ![Stock i-stop ending screen](images/fuel-consumption/fuel-ending-istop-stock.png) | ![Fuel Consumption ending screen](images/fuel-consumption/fuel-ending-bar-stock.png) |

## ✅ Compatibility

- Works on Mazda vehicles running firmware **74.00.324 / 74.00.331 / 74.00.333**, with or without i-stop.
- The ending screen must be enabled in the car's **Fuel Consumption** settings (just like the stock screen).
- Turning i-stop off with the dashboard button does not affect this tweak.

## 🔧 Issues

- **Installed via older `fuel-consumption.sh` script**: Uninstall the old Fuel ending screen and Fuel ending data tweaks first using the old package. Installation is blocked if another copy of the shim or an unknown change to `ecoenergyApp.js` is detected.

## 💿 Installation and Removal

- **Install**: Select **Fuel Consumption Ending Screen** in the MZD Tweaks installer and choose **Install**. Restart the CMU when prompted.
- **Uninstall**: Select **Uninstall** in the installer and restart the CMU. Unrelated changes to `ecoenergyApp.js` are preserved where possible. (Note: [Restore System](Tweak-Restore-System) resets all patches on affected files.)

### 🧹 Uninstalling the Older `fuel-consumption.sh` Package (v1.0.x)
If MZD Tweaks blocks installation because `fuel_ending_mmui.so` or `fogyend_mmui.so` is already installed from the older standalone `fuel-consumption.sh` script:

1. Download the v1.0.1 release ZIP directly: [`mzd-v74-tweaks-1.0.1.zip`](https://github.com/piotrmocko/mzd-v74-tweaks/releases/download/1.0.1/mzd-v74-tweaks-1.0.1.zip).
2. Extract its contents directly onto the root of a **FAT32** USB drive.
3. Put the car in **ACC** mode, wait for Mazda Connect to boot, and plug in the USB drive.
4. In the v1.0.1 launcher, choose **Next** until **`fuel-consumption.sh`** is shown, then tap **Open**.
5. When prompted for each tweak in `fuel-consumption.sh`:
   - Choose **Uninstall** for **Fuel ending screen**.
   - Choose **Uninstall** for **Fuel ending data**.
   - Choose **Skip** (or **Uninstall**) for **Bar values**.
6. Wait for the completion message, choose **Reboot now** (or hold **NAV + MUTE** for ~10 seconds), and then install **Fuel Consumption Ending Screen** from **MZD Tweaks v2.0.0+**.
- **Alternative — [Restore System](Tweak-Restore-System):** Select **Tools > Restore System**, choose **Everything, including other mods** and run it. It restores the `.fuelend-orig` backups, deletes `/data_persist/fuel-ending` and archives everything to your USB drive first. It restores whole files, so other changes to them are reset too.
- **Fallback:** If the old backups are missing or damaged, re-flash stock firmware (**`74.00.324`** or **`74.00.333`**; see [Compatibility & Firmware Update](Compatibility-and-Firmware-Update)).

## 📂 Files and Diagnostics

- **Patched file**: `/jci/gui/apps/ecoenergy/js/ecoenergyApp.js`
- **MMUI shim**: `/tmp/mnt/data_persist/mzd-tweaks/shims/fuel-consumption-ending/fuel_ending_mmui.so`
- **Action reports**: Saved on the USB drive under `reports/fuel-consumption-ending/<action>-<timestamp>-<unique>/`.

## 🙏 Credits and License

- Author: [@patrikguth](https://github.com/patrikguth)
- License: CC BY-NC-SA 4.0 (non-commercial use only).
