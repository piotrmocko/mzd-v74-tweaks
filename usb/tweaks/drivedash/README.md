# DriveDash

DriveDash version **0.1.10** for Mazda CMU **74.00.324**.

Adds a configurable instrument display under **Applications > DriveDash** with multiple visual themes, automatic or manual language and unit choices, and no background recording.

## Features

- **Visual themes**: Choose from **OEM Style**, **Classic**, **Motorsport**, **Sakura**, **Midnight Rose**, or **Venom**.
- **Automatic or manual units and language**: Uses Mazda's language, speed, and temperature settings automatically, or lets you override them manually. Supports all 41 Mazda Connect languages.
- **Native integration**: No stock Mazda files are patched; DriveDash opens directly from the **Applications** menu.

## Settings

Once installed, open **Applications > DriveDash** and tap the settings gear (or press the commander knob) to configure:

- **Theme**: OEM Style, Classic, Motorsport, Sakura, Midnight Rose, or Venom.
- **Language**: Automatic (follows CMU) or manual selection.
- **Speed & Temperature units**: Automatic (follows CMU) or manual selection.

Settings are saved to `/tmp/mnt/data_persist/mzd-tweaks/gui-data/drivedash/settings.conf`.

## Installation and removal

- **Install**: Select **DriveDash** in the MZD Tweaks installer and choose **Install**. Restart the CMU when prompted, then open **Applications > DriveDash**.
- **Uninstall**: Select **Uninstall** in the installer. Choose whether to keep or remove your saved settings when prompted. Updates preserve your settings automatically.

## Installed files and diagnostics

- **Preferences**: `/tmp/mnt/data_persist/mzd-tweaks/gui-data/drivedash/settings.conf`
- **Action reports**: Saved on the USB drive under `reports/drivedash/<action>-<timestamp>-<unique>/`.

## Credits and license

- Author: `@softwarecrash`
- License: [CC BY-NC-SA 4.0](../../../LICENSE) (non-commercial use only).
