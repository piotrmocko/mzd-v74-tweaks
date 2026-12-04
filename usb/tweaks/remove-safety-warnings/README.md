# Remove Safety Warnings

Remove Safety Warnings version **0.1.0** for Mazda CMU **74.00.324**.

Automatically dismisses the startup safety disclaimer and hides the reversing-camera warning banner using transparent images, without touching native binaries or camera guidelines.

## Features

- **Skip startup disclaimer**: Automatically acknowledges the MZD Connect startup warning screen.
- **Clean reversing camera**: Replaces the 46 reversing-camera warning overlay images with transparent PNGs of the exact same dimensions while keeping camera guidelines intact.

![MZD Connect startup disclaimer](../../../wiki/images/remove-safety-warnings/mzd-disclaimer.jpg)

## Compatibility

- Requires stock `systemApp.js` and stock reversing-camera warning images on firmware **74.00.324**.
- If you previously installed an older `no-more-disclaimer` test package, uninstall it with its saved uninstaller first.

## Installation and removal

- **Install**: Select **Remove Safety Warnings** in the MZD Tweaks installer and choose **Install**. Restart the CMU when prompted.
- **Uninstall**: Select **Uninstall** in the installer and restart the CMU. All 47 modified targets are restored from verified backups.

## Installed files and diagnostics

- **Patched files**: `/jci/gui/apps/system/js/systemApp.js` and 46 warning PNGs
- **Action reports**: Saved on the USB drive under `reports/remove-safety-warnings/<action>-<timestamp>-<unique>/`.

## Credits and license

- Authors: `@piotrmocko` (v74 disclaimer), `@softwarecrash` (camera images and installer integration); based on MZD-AIO
- License: [CC BY-NC-SA 4.0](../../../LICENSE) (non-commercial use only).
