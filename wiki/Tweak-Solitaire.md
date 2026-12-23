# 🃏 Solitaire

*Part of [All Tweaks](Tweaks) (Traffic Jam)* · Version **1.0.0** · Firmware **74.00.324 / 74.00.331 / 74.00.333**

Adds Klondike Solitaire under **Applications > Traffic Jam > Solitaire**, playable with the Mazda commander knob while parked.

## ✨ Features

- **Klondike, draw one**: Unlimited passes through the stock. Once every tableau card is face up, the game finishes itself.
- **Commander controls**: Tilt to move the cursor, press to pick up a pile and press again on the destination to place it, rotate right to draw a card, rotate left to send the card under the cursor to its foundation, **Back** to pause.
- **No card counting**: The game moves as many cards of a column as fit the destination.
- **Best time saved**: Records are stored on the car's persistent storage (no USB required while playing).
- **Phone call safe**: Incoming calls pause the game and timer automatically.
- **Languages**: Supports **English (`en_US`)** and **German (`de_DE`)** (other CMU languages fall back to English).

## 📸 Screenshots

| Start Menu | Gameplay | Pause Menu |
| --- | --- | --- |
| ![Solitaire Start](images/games/solitaire-start.png) | ![Solitaire Gameplay](images/games/solitaire-gameplay.png) | ![Solitaire Pause](images/games/solitaire-pause.png) |

## 💿 Installation and Removal

- **Install**: Select **Solitaire** in the MZD Tweaks installer and choose **Install**. Restart the CMU when prompted, then open **Applications > Traffic Jam > Solitaire**.
- **Uninstall**: Select **Uninstall** in the installer and restart the CMU. Choose whether to keep or remove your saved records when prompted.

## 📂 Files and Diagnostics

- **Records**: `/tmp/mnt/data_persist/mzd-tweaks/gui-data/solitaire/record.conf`
- **Action reports**: Saved on the USB drive under `reports/solitaire/<action>-<timestamp>-<unique>/`.

## 🙏 Credits and License

- Author: [@JoelBrenstrum](https://github.com/JoelBrenstrum); shared Traffic Jam view: [@softwarecrash](https://github.com/softwarecrash)
- License: CC BY-NC-SA 4.0 (non-commercial use only).
