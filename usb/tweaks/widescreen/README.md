# Widescreen

Compensates for horizontal stretching of the Mazda Connect interface on aftermarket **10.25-inch** and **12.3-inch** widescreen displays using a condensed font (*Tipperary ExtraCondensed*) and icon scaling.

## Features

- **Crisp, undistorted text**: Installs *Tipperary ExtraCondensed* fonts into `/jci/fonts/` and `/jci/fonts/CHN/` so text looks natural on wide screens.
- **Properly proportioned icons**: Applies horizontal scaling (`scaleX(0.67)` on main menu icons and `scaleX(0.63)` on bottom bar, status bar, and notification icons) via `/jci/gui/common/css/widescreen.css`.
- **Scaled boot and transition animations**: Replaces stock startup, loop, transition, and exit animations and the Mazda logo in `/jci/resources/` with widescreen-scaled versions.

## Notes

- Designed for aftermarket **10.25-inch** and **12.3-inch** widescreen displays (not needed on factory 7-inch or 8-inch 16:9 screens).
- For Android Auto or Apple CarPlay scaling on widescreen displays, also configure **Android Auto Mod** (`resolution_par`) or **CarPlay Display**.
- Conflicts with **Boot Animation**, which replaces the same transition animations for factory screens. Uninstall one before installing the other.

## Installer logs

Installer logs and action reports are saved on the USB drive under `reports/widescreen/`.

## Credits and license

- Author: `@piotrmocko`
- License: [CC BY-NC-SA 4.0](../../../LICENSE) (non-commercial use only).
