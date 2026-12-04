# Minesweeper

Minesweeper version **0.1.3** for Mazda CMU **74.00.324**.

Adds classic Minesweeper under **Applications > Traffic Jam > Minesweeper**, playable with the Mazda commander knob while parked.

## Features

- **16x12 board with 30 mines**: First opened tile and its neighbors are always safe.
- **Commander controls**: Tilt to move cursor, press to open a field, rotate right to flag, rotate left to unflag, **Back** to pause.
- **High scores saved**: Records are stored on the car's persistent storage (no USB required while playing).
- **Phone call safe**: Incoming calls pause the game and timer automatically.

## Installation and removal

- **Install**: Select **Minesweeper** in the MZD Tweaks installer and choose **Install**. Restart the CMU when prompted, then open **Applications > Traffic Jam > Minesweeper**.
- **Uninstall**: Select **Uninstall** in the installer and restart the CMU. Choose whether to keep or remove your saved records when prompted.

## Installed files and diagnostics

- **Records**: `/tmp/mnt/data_persist/mzd-tweaks/gui-data/minesweeper/record.conf`
- **Action reports**: Saved on the USB drive under `reports/minesweeper/<action>-<timestamp>-<unique>/`.

## Credits and license

- Author: `@softwarecrash`
- License: [CC BY-NC-SA 4.0](../../../LICENSE) (non-commercial use only).
