# ⛽ Fuel Consumption Values

*Part of [All Tweaks](Tweaks) (Interface)* · Version **1.1.0** · Firmware **74.00.324**

Displays the numeric fuel consumption value above or inside every bar of both Fuel Consumption graphs (stock firmware only shows the value for "Current"), and merges the 1-minute bars into readable 2-minute pairs.

## ✨ Features

- **Values on every bar**: Shows the average fuel consumption (in your car's selected unit, such as L/100km or mpg) on every non-empty bar.
- **2-minute bar pairs**: Combines the last 10 one-minute bars into five 2-minute bars so the numbers fit cleanly without overlapping.

| Stock | Tweak |
| --- | --- |
| ![Stock fuel bar graph](images/fuel-consumption/fuel-bar-values-stock.png) | ![Tweak fuel bar graph](images/fuel-consumption/fuel-bar-values-tweak.png) |

## 🔗 Related tweak

[Fuel Consumption Trip](Tweak-Fuel-Consumption-Trip) draws its own redesigned screen over this one. Keep only this tweak if you prefer the stock layout with numbers.

## 💿 Installation and Removal

- **Install**: Select **Fuel Consumption Values** in the MZD Tweaks installer and choose **Install**. Restart the CMU when prompted.
- **Uninstall**: Select **Uninstall** in the installer and restart the CMU. Unrelated changes are preserved where possible. (Note: [Restore Originals](Tweak-Restore-Originals) resets all patches on affected files.)

## 📂 Files and Diagnostics

- **Action reports**: Saved on the USB drive under `reports/fuel-consumption-values/<action>-<timestamp>-<unique>/`.

## 🙏 Credits and License

- Author: [@patrikguth](https://github.com/patrikguth)
- License: CC BY-NC-SA 4.0 (non-commercial use only).
