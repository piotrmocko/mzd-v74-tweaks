# Widescreen

Compensates for horizontal stretching of the Mazda Connect interface on aftermarket **10.25-inch** and **12.3-inch** widescreen displays using a condensed font (*Tipperary ExtraCondensed*) and icon scaling.

## Features

- **Crisp, undistorted text**: Installs *Tipperary ExtraCondensed* fonts into `/jci/fonts/` and `/jci/fonts/CHN/` so text looks natural on wide screens.
- **Properly proportioned icons**: Applies horizontal scaling (`scaleX(0.67)` on main menu icons and `scaleX(0.63)` on bottom bar, status bar, and notification icons) via `/jci/gui/common/css/widescreen.css`.

## Preparing custom wallpapers for widescreen displays

Aftermarket 10.25-inch and 12.3-inch displays stretch Mazda Connect's `800 x 480` output horizontally. To keep custom wallpapers (for example with **Wallpaper Manager**) properly proportioned:
1. Create or crop your picture at **`1270 x 480`** pixels.
2. Resize it to **`800 x 480`** pixels (without preserving aspect ratio) and save as **`.png`** (max 1 MiB for Wallpaper Manager).

## Notes

- Designed for aftermarket **10.25-inch** and **12.3-inch** widescreen displays (not needed on factory 7-inch or 8-inch 16:9 screens).
- The **Vertical** main menu layout of MZD Tweaks needs Widescreen 1.2.0 or newer. Older versions move some of its icons out of place.
- For Android Auto or Apple CarPlay scaling on widescreen displays, also configure **Android Auto Mod** (`resolution_par`) or **CarPlay Display**.
- The widescreen-scaled startup and exit animations are in **Boot Animation**, collection **Widescreen displays**. Widescreen versions before 1.3.0 included them, so updating brings back the stock animations until you install that collection.
- An installed Boot Animation older than 1.2.0 blocks the installation. Update or uninstall it first.

## Installer logs

Installer logs and action reports are saved on the USB drive under `reports/widescreen/`.

## Credits and license

- Author: `@piotrmocko`
- License: [CC BY-NC-SA 4.0](../../../LICENSE) (non-commercial use only).
