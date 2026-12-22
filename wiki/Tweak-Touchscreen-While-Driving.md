# 👆 Touchscreen While Driving

*Part of [All Tweaks](Tweaks) (Interface)* · Version **1.1.0** · Firmware **74.00.324 / 74.00.331 / 74.00.333**

Unlocks touchscreen input and Mazda menus while the vehicle is moving, while keeping GPS, compass, and navigation working normally.

## ✨ Features

- **Touchscreen at any speed**: Disables the LVDS touchscreen speed lock so you can tap the screen while driving (also required for touchscreen in [Android Auto Mod](Tweak-Android-Auto)).
- **Menus stay unlocked**: Removes the `Global.AtSpeed` restriction in Mazda menus.
- **GPS & compass preserved**: Keeps the vehicle's general speed restriction enabled by default so navigation, GPS, and the instrument cluster compass keep working.

![Touchscreen Unlocked While Driving](images/mzd-tweaks/touchscreen-feature-driving.jpg)

## ⚙️ Settings

Configurable in the MZD Tweaks installer before installing:

| Setting | Default | Description |
| --- | --- | --- |
| **GPS & General Speed Restriction** | `enabled` | Keeps the vehicle's general speed signal intact for GPS and compass. Only set to `disabled` if you specifically want to disable the general bus speed restriction — disabling this blocks MZD navigation, Android Auto, CarPlay, and navigation apps from receiving GPS/GNSS signals from the car. |

## 💿 Installation and Removal

- **Install**: Select **Touchscreen While Driving** in the MZD Tweaks installer and choose **Install**. Restart the CMU when prompted.
- **Uninstall**: Select **Uninstall** in the installer and restart the CMU. Original settings and `Common.js` are restored cleanly.

## 📂 Files and Diagnostics

- **Backup**: `/tmp/mnt/data_persist/mzd-tweaks/touch-while-driving/original.txt`
- **Patched file**: `/jci/gui/common/js/Common.js`
- **Action reports**: Saved on the USB drive under `reports/touch-while-driving/<action>-<timestamp>-<unique>/`.

## 🙏 Credits and License

- Author: [@softwarecrash](https://github.com/softwarecrash)
- License: CC BY-NC-SA 4.0 (non-commercial use only).
