# DriveDash

Adds a configurable instrument display under **Applications > DriveDash** with multiple visual themes, automatic or manual language and unit choices, and no background recording. **DriveDash** is the modern, higher-performance native alternative to the legacy **Speedometer** app from **MZD-AIO**.

## Features

- **Modern replacement for MZD-AIO Speedometer**: Runs natively in the shared GUI runtime without CASDK, `websocketd`, background recording, or patching stock Mazda files, using demand-driven reads and cached instrument artwork for smooth performance.
- **Visual themes**: Choose from **OEM Style**, **Classic**, **Motorsport**, **Sakura**, **Midnight Rose**, or **Venom**.
- **Automatic or manual units and language**: Uses Mazda's language, speed, and temperature settings automatically, or lets you override them manually (41 languages supported).
- **Native integration**: No stock Mazda files are patched; DriveDash opens directly from **Applications**.

The dashboard's average consumption shows **this drive**, using the same counter as
the Mazda Fuel Economy Monitor. It stays unavailable until that counter has a
valid reading. GPS altitude requires a valid 3D fix; a 2D or dead-reckoned position
can still supply horizontal position and speed without altitude.

## In-car settings

Open **Applications > DriveDash** and tap the settings gear (or press the commander knob) to configure **Theme**, **Language**, and **Speed & Temperature units**. Preferences are saved to `/tmp/mnt/data_persist/mzd-tweaks/gui-data/drivedash/settings.conf` and preserved across updates.

## Installer logs

Installer logs and action reports are saved on the USB drive under `reports/drivedash/`.

## Credits and license

- Author: `@softwarecrash`
- License: [CC BY-NC-SA 4.0](../../../LICENSE) (non-commercial use only).
