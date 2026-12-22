# 🏎️ DriveDash

*Part of [All Tweaks](Tweaks) (Interface)* · Version **1.1.1** · Firmware **74.00.324 / 74.00.331 / 74.00.333**

Adds a configurable instrument display under **Applications > DriveDash** with multiple visual themes, automatic or manual language and unit choices, and no background recording. **DriveDash** is the modern, higher-performance native alternative to the legacy **Speedometer** app from **MZD-AIO**.

## ✨ Features

- **Modern, performant replacement for MZD-AIO Speedometer**: Runs natively through MZD Tweaks' shared GUI runtime under **Applications** without installing CASDK, `websocketd`, background recording loops, or patching stock Mazda files. Uses demand-driven SMDB/LDS reads (only while open; pauses during phone calls, settings, and exit) and pre-rendered/cached instrument layers for smooth 30 fps needle animation.
- **Visual themes**: Choose from **OEM Style**, **Classic** (inspired by the classic Speedometer layout), **Motorsport**, **Sakura**, **Midnight Rose**, **Venom**, **Original Analog**, **Original Digital**, or **Original Bar**.
- **Automatic or manual units and language**: Uses Mazda's language, speed, and temperature settings automatically, or lets you override them manually. Supports all 41 Mazda Connect languages.
- **Native integration**: No stock Mazda files are patched; DriveDash opens directly from the **Applications** menu.

The dashboard average consumption shows **this drive**, matching the Mazda Fuel Economy Monitor. It stays `--` until that counter has a valid reading. The stored average remains available as a separate field in configurable Original designs.

GPS altitude requires a **3D fix**. A 2D or dead-reckoned position can still supply horizontal position and speed without altitude. An unavailable heading or speed does not discard other valid GPS readings.

### 🎨 Visual Themes

| OEM Style | Classic | Motorsport |
| --- | --- | --- |
| ![OEM Style](images/drivedash/skin-oem-style.png) | ![Classic](images/drivedash/skin-classic.png) | ![Motorsport](images/drivedash/skin-motorsport.png) |

| Sakura | Midnight Rose | Venom |
| --- | --- | --- |
| ![Sakura](images/drivedash/skin-sakura.png) | ![Midnight Rose](images/drivedash/skin-midnight-rose.png) | ![Venom](images/drivedash/skin-venom.png) |

| Original Analog | Original Digital | Original Bar |
| --- | --- | --- |
| ![Original Analog](images/drivedash/skin-original-analog.png) | ![Original Digital](images/drivedash/skin-original-digital.png) | ![Original Bar](images/drivedash/skin-original-bar.png) |

## ⚙️ Settings

Once installed, open **Applications > DriveDash** and tap the settings gear (or press the commander knob) to configure:

- **Theme**: OEM Style, Classic, Motorsport, Sakura, Midnight Rose, Venom, Original Analog, Original Digital, or Original Bar.
- **Original designs**: Eight analog/digital colors, six bar themes, table text size/order, main and secondary fields, one to five bottom rows, and per-design reset. Choices are saved independently for each original design. Rotate the commander to scroll the table or change the bottom row. Digital values use bitmap glyphs and require no webfont or Opera changes.
- **Language**: Automatic (follows CMU) or manual selection.
- **Speed & Temperature units**: Automatic (follows CMU) or manual selection.

Settings are saved to `/tmp/mnt/data_persist/mzd-tweaks/gui-data/drivedash/settings.conf`.

| DriveDash Settings | Theme Selection |
| --- | --- |
| ![DriveDash Settings](images/drivedash/settings.png) | ![DriveDash Theme Selection](images/drivedash/settings-design.png) |

## 💿 Installation and Removal

- **Install**: Select **DriveDash** in the MZD Tweaks installer and choose **Install**. Restart the CMU when prompted, then open **Applications > DriveDash**.
- **Uninstall**: Select **Uninstall** in the installer. Choose whether to keep or remove your saved settings when prompted. Updates preserve your settings automatically.

## 📂 Files and Diagnostics

- **Action reports**: Saved on the USB drive under `reports/drivedash/<action>-<timestamp>-<unique>/`.

## 🙏 Credits and License

- Author: [@softwarecrash](https://github.com/softwarecrash)
- License: CC BY-NC-SA 4.0 (non-commercial use only).
