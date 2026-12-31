# ⏩ Skip Startup Disclaimer

*Part of [All Tweaks](Tweaks) (Interface)* · Version **1.0.1** · Firmware **74.00.324 / 74.00.331 - 333**

Confirms the safety disclaimer for you each time Mazda Connect starts, so you no longer have to press **Agree**. The startup animation is told to stop only after the next screen has opened.

| Stock startup disclaimer | With the tweak |
| --- | --- |
| ![Stock Mazda Connect startup disclaimer](images/remove-safety-warnings/mzd-disclaimer.jpg) | ![Mazda Connect without the startup disclaimer](images/remove-safety-warnings/safety-warnings-feature.jpg) |

To hide the warning on the reversing camera screen, use [Reverse Camera](Tweak-Reverse-Camera).

## ✅ Compatibility

- Firmware **74.00.324 / 74.00.331 - 333** with a stock `systemApp.js`, or one changed only by other MZD Tweaks.
- This tweak and [Reverse Camera](Tweak-Reverse-Camera) replace the older **Remove Safety Warnings** tweak. If that one is installed, it keeps working but gets no more updates; uninstall it before you install this tweak. It stays in the installer menu while it is installed.

## 💿 Installation and Removal

- **Install**: Select **Skip Startup Disclaimer** on the **Interface** tab, choose **Install** and restart the CMU when prompted.
- **Uninstall**: Select **Uninstall** in the installer and restart the CMU. Changes made to the same file by other tweaks are kept.

## 📂 Files and Diagnostics

- **Patched file**: `/jci/gui/apps/system/js/systemApp.js`
- **Action reports**: Saved on the USB drive under `reports/disclaimer/<action>-<timestamp>-<unique>/`.

## 🙏 Credits and License

- Authors: [@piotrmocko](https://github.com/piotrmocko), [@softwarecrash](https://github.com/softwarecrash); based on [MZD-AIO](https://github.com/Trevelopment/MZD-AIO)
- License: CC BY-NC-SA 4.0 (non-commercial use only).
