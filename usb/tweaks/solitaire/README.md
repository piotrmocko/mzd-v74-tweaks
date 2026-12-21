# Solitaire

Adds Klondike Solitaire under **Applications > Traffic Jam > Solitaire**, playable with the Mazda commander knob while parked.

## Features

- **Klondike, draw one**: Unlimited passes through the stock. Once every tableau card is face up, the game finishes itself.
- **Commander controls**: Tilt to move the cursor, press to pick up a pile and press again on the destination to place it, rotate right to draw a card, rotate left to send the card under the cursor to its foundation, **Back** to pause.
- **No card counting**: The game moves as many cards of a column as fit the destination.
- **Best time saved**: Records are stored in `/tmp/mnt/data_persist/mzd-tweaks/gui-data/solitaire/record.conf` (no USB required while playing).
- **Phone call safe**: Incoming calls pause the game and timer automatically.

## Installer logs

Installer logs and action reports are saved on the USB drive under `reports/solitaire/`.

## Credits and license

- Author: `@JoelBrenstrum`; shared Traffic Jam view: `@softwarecrash`
- License: [CC BY-NC-SA 4.0](../../../LICENSE) (non-commercial use only).
