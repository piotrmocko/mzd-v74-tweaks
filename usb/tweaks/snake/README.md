# Snake

Snake version **0.1.3** for Mazda CMU **74.00.324**.

Adds classic Snake under **Applications > Traffic Jam > Snake**, playable with the Mazda commander knob while parked.

## Features

- **Wrap-around edges**: Crossing any screen edge wraps to the opposite side; self-collisions end the game.
- **Commander controls**: Tilt up/down/left/right to steer; press or **Back** to pause.
- **High scores saved**: Records are stored on the car's persistent storage (no USB required while playing).
- **Phone call safe**: Incoming calls pause the game and timer automatically.

## Installation and removal

- **Install**: Select **Snake** in the MZD Tweaks installer and choose **Install**. Restart the CMU when prompted, then open **Applications > Traffic Jam > Snake**.
- **Uninstall**: Select **Uninstall** in the installer and restart the CMU. Choose whether to keep or remove your saved records when prompted.

## Installed files and diagnostics

- **Records**: `/tmp/mnt/data_persist/mzd-tweaks/gui-data/snake/record.conf`
- **Action reports**: Saved on the USB drive under `reports/snake/<action>-<timestamp>-<unique>/`.

## Credits and license

- Author: `@softwarecrash`
- License: [CC BY-NC-SA 4.0](../../../LICENSE) (non-commercial use only).
