# 🖥️ Widescreen

*Part of [All Tweaks](Tweaks) (Interface)* · Version **1.1.0** · Firmware **74.00.324 / 74.00.331 / 74.00.333**

Compensates for horizontal stretching of the Mazda Connect interface on aftermarket **10.25-inch** and **12.3-inch** widescreen displays using a condensed font (*Tipperary ExtraCondensed*) and icon scaling.

## ✨ Features

- **Crisp, undistorted text**: Installs *Tipperary ExtraCondensed* fonts into `/jci/fonts/` and `/jci/fonts/CHN/` so text looks natural on wide screens.
- **Properly proportioned icons**: Applies horizontal scaling (`scaleX(0.67)` on main menu icons and `scaleX(0.63)` on bottom bar, status bar, and notification icons) via `/jci/gui/common/css/widescreen.css`.
- **UI coverage**: Scales about **95% of all UI elements** on Mazda Connect.

## 📸 Screenshots

| Before (Stretched on 10.25"/12.3") | After (Home Screen) |
| --- | --- |
| ![Stretched UI on widescreen display](images/widescreen/widescreen-stretched.png) | ![Widescreen Home Screen](images/widescreen/widescreen-home.png) |

| Before (i-ELOOP Stretched) | After (i-ELOOP Screen) |
| --- | --- |
| ![Stretched i-ELOOP Screen](images/widescreen/widescreen-ieloop-stretched.png) | ![Widescreen i-ELOOP Screen](images/widescreen/widescreen-ieloop.png) |

### 🚗 Real 10.25-inch Widescreen Display with Installed Tweak

![Widescreen Tweak Real In-Car Photo](images/widescreen/widescreen-real-picture.jpg)

## 🖼️ Preparing Custom Wallpapers for Widescreen Displays

Because Mazda Connect outputs an **`800 x 480`** image that aftermarket **10.25-inch** and **12.3-inch** widescreen displays (`1920 x 720`, ~8:3 aspect ratio) stretch horizontally across the wider panel, a normal `800 x 480` wallpaper will look noticeably stretched.

To create a properly proportioned wallpaper (for example to import with [Wallpaper Manager](Tweak-Wallpaper-Manager)):
1. **Create or crop** your picture at **`1270 x 480`** pixels (matching the stretched widescreen aspect ratio).
2. **Resize (compress horizontally without keeping aspect ratio)** the `1270 x 480` image down to **`800 x 480`** pixels and save it as a **`.png`** file (under **1 MiB** for Wallpaper Manager).
3. When displayed on the widescreen unit, the display stretches `800 x 480` back out to full width so cars, logos, and circles look natural and unstretched.

### Example Pre-Scaled Widescreen Wallpapers (`800 x 480` PNG, prepared from `1270 x 480`)

| Racing Wallpaper 1 | Racing Wallpaper 2 |
| --- | --- |
| ![Mazda 6 widescreen wallpaper example 1](images/wallpapers/Mazda6-racing-widescreen-1.png) | ![Mazda 6 widescreen wallpaper example 2](images/wallpapers/Mazda6-racing-widescreen-2.png) |

## ✅ Compatibility

- Designed for aftermarket **10.25-inch** and **12.3-inch** widescreen displays (not needed on factory 7-inch or 8-inch 16:9 screens). See [Replacing the 7" and 8" factory display with 10.25" high-resolution 1920x720 aftermarket display | Mazda 6 Forums](https://www.mazda6club.com/threads/replacing-the-7-and-8-factory-display-with-10-25-high-resolution-1920x720-aftermarket-display.453289/).
- Widescreen already installs its own widescreen-scaled boot and transition animations and conflicts with [Boot Animation](Tweak-Boot-Animation) (which is intended for factory 7-inch and 8-inch screens). The installer blocks installing one while the other is installed; uninstall one before installing the other.
- For Android Auto or Apple CarPlay scaling on widescreen displays, also configure [Android Auto Mod](Tweak-Android-Auto) (`resolution_par`) or [CarPlay Display](Tweak-CarPlay-Display).
- If your aftermarket display experiences 2-minute boot animation hangs (`TranLogoEnd` stuck on screen) or 15-second `ACC OFF` delays, also install [LVDS Handshake Fix](Tweak-LVDS-Handshake-Fix).

## 💿 Installation and Removal

- **Install**: Select **Widescreen** in the MZD Tweaks installer and choose **Install**. Restart the CMU to apply.
- **Uninstall**: Select **Uninstall** in the installer and restart the CMU to restore stock `/jci/gui/index.html` and remove the added CSS and font files.

## 📂 Files and Diagnostics

- **Fonts**: `/jci/fonts/` and `/jci/fonts/CHN/` (`Tipperary_ExtraCondensed(-Bold|-BoldItalic|-Italic).ttf`)
- **Stylesheet**: `/jci/gui/common/css/widescreen.css`
- **Patched file**: `/jci/gui/index.html`
- **Action reports**: Saved on the USB drive under `reports/widescreen/<action>-<timestamp>-<unique>/`.

## 🙏 Credits and License

- Author: [@piotrmocko](https://github.com/piotrmocko)
- License: CC BY-NC-SA 4.0 (non-commercial use only).
