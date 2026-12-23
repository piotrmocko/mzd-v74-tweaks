# 🖼️ Wallpaper Manager

*Part of [All Tweaks](Tweaks) (Interface)* · Version **1.1.0** · Firmware **74.00.324 / 74.00.331 / 74.00.333**

Manage custom backgrounds and automatic slideshows directly from **Applications > Wallpaper Manager** on your Mazda screen. Import your own PNG images from a USB drive — no images are bundled.

## ✨ Features

- **Gallery & live preview**: Browse imported wallpapers and preview them behind the menu.
- **Slideshow**: Automatically rotate selected wallpapers every **5, 10, 30, 60, 120, or 300 seconds** (or turn **Off** to keep one static background).
- **Import from USB**: Import PNG images (`800 x 480`, up to 50 images / 50 MiB total, max. 1 MiB each) from the `wallpapers/` folder on your USB drive so they work without the USB plugged in. On aftermarket 10.25"/12.3" widescreen displays, create your artwork at **`1270 x 480`** and resize it to **`800 x 480`** (see [Preparing Custom Wallpapers for Widescreen Displays](Tweak-Widescreen)).
- **Display Off background**: Optionally show your active wallpaper when the Mazda screen is turned off.
- **Restore original**: Switch back to Mazda's stock background anytime with **Use original background**.
- **Multi-language**: Supports all 41 Mazda Connect languages.

![Wallpaper Manager menu in Applications](images/wallpaper-manager/wallpaper-manager-menu.png)

## ⚙️ Settings

All options are configured directly in **Applications > Wallpaper Manager** on the CMU:

- **Gallery**: Select an image to **Use as background**, **Include in slideshow**, or **Delete image**.
- **Slideshow**: **Off**, `5`, `10`, `30`, `60`, `120`, or `300` seconds.
- **Import from USB**: Place `.png` files in `wallpapers/` on your USB drive, plug it in, and select **Import from USB**.
- **Use original background** / **Apply background when screen is off**: Quick toggles in the main menu.

## 💿 Installation and Removal

- **Install**: Select **Wallpaper Manager** in the MZD Tweaks installer and choose **Install**. Restart the CMU when prompted, then open **Applications > Wallpaper Manager**.
- **Uninstall**: Select **Uninstall** in the installer. Choose whether to keep or remove your imported wallpapers and settings when prompted.

## 📂 Files and Diagnostics

- **User wallpapers & settings**: `/tmp/mnt/data_persist/mzd-tweaks/gui-data/wallpaper-manager`
- **Original background**: `/jci/gui/common/images/background.png`
- **Action reports**: Saved on the USB drive under `reports/wallpaper-manager/<action>-<timestamp>-<unique>/`.

## 🙏 Credits and License

- Authors: [@softwarecrash](https://github.com/softwarecrash), [@piotrmocko](https://github.com/piotrmocko)
- License: CC BY-NC-SA 4.0 (non-commercial use only).
