# Tetris

Tetris version **0.5.2** for Mazda CMU **74.00.324**.

Adds classic Tetris under **Applications > Traffic Jam > Tetris**, playable with the Mazda commander knob while parked.

## Features

- **Classic gameplay**: Next-piece preview, landing-position guide, scoring, and levels.
- **Commander controls**: Tilt left/right to move, rotate commander to rotate piece, tilt down for soft drop, press for hard drop, **Back** to pause.
- **Multi-language**: Follows Mazda Connect's language automatically.
- **Phone call safe**: Incoming calls pause the game automatically.

## Installation and removal

- **Install**: Select **Tetris** in the MZD Tweaks installer and choose **Install**. Restart the CMU when prompted, then open **Applications > Traffic Jam > Tetris**.
- **Uninstall**: Select **Uninstall** in the installer and restart the CMU. Choose whether to keep or remove your saved data when prompted.

## Installed files and diagnostics

- **Action reports**: Saved on the USB drive under `reports/tetris/<action>-<timestamp>-<unique>/`.

## Credits and license

- Upstream: Adapted from [Jake Gordon's javascript-tetris](https://github.com/jakesgordon/javascript-tetris) (MIT license in `assets/LICENSE.upstream`)
- CMU integration: `@softwarecrash`
