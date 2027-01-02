# 🖥️ Widescreen

*Part of [All Tweaks](Tweaks) (Interface)* · Version **1.3.0** · Firmware **74.00.324 / 74.00.331 - 333**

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

![Widescreen Tweak Real In-Car Photo — Home Screen](images/widescreen/widescreen-real-picture.jpg)

| Fuel Economy Monitor (i-ELOOP) | Android Auto Split-Screen |
| --- | --- |
| ![Widescreen Tweak Real In-Car Photo — Fuel Economy Monitor](images/widescreen/widescreen-fuel-economy-real-picture.jpg) | ![Widescreen Tweak Real In-Car Photo — Android Auto](images/widescreen/widescreen-android-auto-real-picture.jpg) |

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

- Designed for aftermarket **10.25-inch** and **12.3-inch** widescreen displays (not needed on factory 7-inch or 8-inch 16:9 screens).
- Also applies to **dual-system Android head units** that display MZD Connect inside Android on a split screen (MZD Connect on the left and a Mazda logo or static image on the right).
- For startup and exit animations that are not stretched, also install [Boot Animation](Tweak-Boot-Animation) with the **Widescreen displays** collection. Both tweaks can be installed in any order.
- **Updating from a version before 1.3.0**: those versions included the widescreen animations. The update brings back the stock animations until you install **Boot Animation** with the **Widescreen displays** collection.
- An installed **Boot Animation** older than **1.2.0** blocks the installation of Widescreen. Update or uninstall it first.
- The **Vertical** main menu layout of [MZD Tweaks](Tweak-MZD-Tweaks) needs Widescreen **1.2.0** or newer. Older versions move some of its icons out of place.
- For Android Auto or Apple CarPlay scaling on widescreen displays, also configure [Android Auto Mod](Tweak-Android-Auto) (`resolution_par`) or [CarPlay Display](Tweak-CarPlay-Display).
- If your aftermarket screen flickers after the 360 camera view, freezes on the startup animation for about 2 minutes, or is slow to switch off, also install [Aftermarket Screen Flicker Fix](Tweak-LVDS-Handshake-Fix).

## 🔄 Replacing the Stock Display with a Bigger Screen

You can replace the factory **7-inch** or **8-inch** display with an aftermarket **10.25-inch** or **12.3-inch** dual-system Android head unit and use it simply as a larger, higher-resolution screen for stock MZD Connect — keeping the original CMU, controls, and HUD integration.

How to set it up:
1. **Choose a unit**: Pick an aftermarket **10.25-inch** or **12.3-inch** **2K** (`1920 × 720` class) Android head unit with a **UIS7xxx** CPU and at least **4 GB RAM + 64 GB storage**.
2. **Autostart MZD Connect**: In Android settings, set the **Car UI** app as an autostart app so the MZD Connect interface launches automatically on boot.
3. **Switch to full-screen MZD UI**: Open the **Car Settings** app in Android and enable the option to display the MZD Connect UI in full screen without the Mazda logo/static image on the side.
4. **Optional backup camera**: If your car does not have a factory backup camera (or lacks dynamic steering lines), you can install an **AHD 1080p** camera connected to the unit.
5. **Fix Android Auto aspect ratio**: Install [Android Auto Mod](Tweak-Android-Auto) and adjust the Pixel Aspect Ratio (`resolution_par = 15880`). Android Auto from MZD will display at the proper aspect ratio and keep turn-by-turn navigation on the HUD.
6. **Fix Apple CarPlay aspect ratio**: Use [CarPlay Display](Tweak-CarPlay-Display) to adjust `/jci/carplay/carplay_config_create.xml` (e.g. `heightPhysical="88" widthPhysical="240"`).
7. **Keep using MZD Bluetooth**: Do **not** pair your phone to the Android unit's Bluetooth. Continue using stock MZD Connect and ignore the Android OS side.

Reference: [Replacing the 7" and 8" factory display with 10.25" high-resolution 1920x720 aftermarket display | Mazda 6 Forums (post #5141063)](https://www.mazda6club.com/threads/replacing-the-7-and-8-factory-display-with-10-25-high-resolution-1920x720-aftermarket-display.453289/?post_id=5141063&nested_view=1#post-5141063).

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
