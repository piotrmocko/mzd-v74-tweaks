# Terminal

Opens an interactive root command-line terminal directly on the Mazda screen using a USB keyboard.

> **Warning**: The Terminal gives full (root) access to the car's computer. A wrong command can damage the system or leave the CMU unusable. Use it only if you know what you are doing, and only while parked.

## Requirements & controls

- Requires a **USB keyboard** connected to the Mazda USB hub.
- Leave the USB drive plugged in until you exit back to the installer.
- Press **HOME** on the multicontroller or type `exit` to return to the installer.
- Terminal itself installs and changes nothing on the USB drive or in the car's flash memory; temporary RAM state (`/tmp/root/weston.ini`) and the `usbhid` kernel module loaded by `/jci/scripts/run-terminal.sh` remain active until the CMU reboots.

## Settings

- **Font size**: `14 (stock)`, `16`, `18`, `20` (default).
- **Widescreen integration**: When the **Widescreen** tweak is installed, the default font size automatically changes to `18` and the Terminal surface is scaled (`1200,480` -> `800,480`) to fit widescreen displays. When Widescreen is not installed, surface scaling is skipped to keep the stock Terminal window size.

## Credits and license

- Author: `@ScorpAL` (based on `@shunceyb`)
- License: [CC BY-NC-SA 4.0](../../../LICENSE) (non-commercial use only).
