# 🛡️ Remove Safety Warnings

*Part of [All Tweaks](Tweaks) (Interface)* · Version **1.0.1** · Firmware **74.00.324 / 74.00.331 / 74.00.333**

Automatically dismisses the startup safety disclaimer and hides the reversing-camera warning banner using transparent images, without touching native binaries or camera guidelines.

## ✨ Features

- **Skip startup disclaimer**: Automatically acknowledges the MZD Connect startup warning screen.
- **Clean reversing camera**: Replaces the 46 reversing-camera warning overlay images with transparent PNGs of the exact same dimensions while keeping camera guidelines intact.

| Startup Disclaimer Removed | Clean Reversing Camera |
| --- | --- |
| ![Safety Warnings Removed](images/remove-safety-warnings/safety-warnings-feature.jpg) | ![Clean Reversing Camera](images/remove-safety-warnings/safety-warnings-camera.jpg) |

![MZD Connect startup disclaimer](images/remove-safety-warnings/mzd-disclaimer.jpg)

## ✅ Compatibility

- Requires stock `systemApp.js` and stock reversing-camera warning images on firmware **74.00.324 / 74.00.331 / 74.00.333**.
- If you previously installed an older `no-more-disclaimer` test package, uninstall it with its saved uninstaller first.

## 💿 Installation and Removal

- **Install**: Select **Remove Safety Warnings** in the MZD Tweaks installer and choose **Install**. Restart the CMU when prompted.
- **Uninstall**: Select **Uninstall** in the installer and restart the CMU. All 47 modified targets are restored from verified backups.

## 📂 Files and Diagnostics

- **Patched files**: `/jci/gui/apps/system/js/systemApp.js` and 46 warning PNGs
- **Action reports**: Saved on the USB drive under `reports/remove-safety-warnings/<action>-<timestamp>-<unique>/`.

## 🙏 Credits and License

- Authors: [@piotrmocko](https://github.com/piotrmocko) (v74 disclaimer), [@softwarecrash](https://github.com/softwarecrash) (camera images and installer integration); based on [MZD-AIO](https://github.com/Trevelopment/MZD-AIO)
- License: CC BY-NC-SA 4.0 (non-commercial use only).
