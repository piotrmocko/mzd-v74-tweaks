# Remove Safety Warnings

Automatically dismisses the startup safety disclaimer and hides the reversing-camera warning banner using transparent images, without touching native binaries or camera guidelines.

## Features

- **Skip startup disclaimer**: Automatically acknowledges the MZD Connect startup warning screen.
- **Clean reversing camera**: Replaces the 46 reversing-camera warning overlay images with transparent PNGs of the exact same dimensions while keeping camera guidelines intact.

## Installation blockers

- Requires stock `systemApp.js` and stock reversing-camera warning images.
- If you previously installed an older `no-more-disclaimer` test package, uninstall it with its saved uninstaller first.

## Installer logs

Installer logs and action reports are saved on the USB drive under `reports/remove-safety-warnings/`.

## Credits and license

- Authors: `@piotrmocko` (v74 disclaimer), `@softwarecrash` (camera images and installer integration); based on MZD-AIO
- License: [CC BY-NC-SA 4.0](../../../LICENSE) (non-commercial use only).
