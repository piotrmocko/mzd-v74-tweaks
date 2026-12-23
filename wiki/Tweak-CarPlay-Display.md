# 🖥️ CarPlay Display

*Part of [All Tweaks](Tweaks) (System)* · Version **1.0.0** · Firmware **74.00.324 / 74.00.331 / 74.00.333**

Scales Apple CarPlay to match your car's physical screen size so maps, navigation, and icons are not stretched or squished.

## ✨ Features

- **Accurate aspect ratio**: Sets `widthPhysical` and `heightPhysical` in `/jci/carplay/carplay_config_create.xml` to match your display.
- **Supports factory and aftermarket screens**: Presets for 7-inch, 8-inch, 10.25-inch, and 12.3-inch displays.

## ⚙️ Settings

Configurable in the MZD Tweaks installer or via `user/carplay-display/settings.conf`:

| Option (`display_size`) | Display Type | Physical Size | Aspect Ratio |
| --- | --- | --- | --- |
| `154x85` | 7-inch (Factory default) | 154 mm x 85 mm | 16:9 |
| `177x100` | 8-inch (Factory display) | 177 mm x 100 mm | 16:9 |
| `244x92` | 10.25-inch (Aftermarket) | 244 mm x 92 mm | 8:3 |
| `297x113` | 12.3-inch (Aftermarket) | 297 mm x 113 mm | 8:3 |

## 💿 Installation and Removal

- **Install**: Select **CarPlay Display** in the MZD Tweaks installer, choose your `display_size`, and select **Install**. Restart the CMU when prompted.
- **Uninstall**: Select **Uninstall** in the installer to restore the original `carplay_config_create.xml` from backup.

## 📂 Files and Diagnostics

- **Modified file**: `/jci/carplay/carplay_config_create.xml`
- **Action reports**: Saved on the USB drive under `reports/carplay-display/<action>-<timestamp>-<unique>/`.

## 🙏 Credits and License

- Author: [@piotrmocko](https://github.com/piotrmocko)
- License: CC BY-NC-SA 4.0 (non-commercial use only).
