# 💣 Minesweeper

*Part of [All Tweaks](Tweaks) (Traffic Jam)* · Version **1.1.0** · Firmware **74.00.324 / 74.00.331 / 74.00.333**

Adds classic Minesweeper under **Applications > Traffic Jam > Minesweeper**, playable with the Mazda commander knob while parked.

## ✨ Features

- **16x12 board with 30 mines**: First opened tile and its neighbors are always safe.
- **Commander controls**: Tilt to move cursor, press to open a field, rotate right to flag, rotate left to unflag, **Back** to pause.
- **High scores saved**: Records are stored on the car's persistent storage (no USB required while playing).
- **Phone call safe**: Incoming calls pause the game and timer automatically.
- **Languages**: Supports **English (`en_US`)** and **German (`de_DE`)** (other CMU languages fall back to English).

## 📸 Screenshots

| Start Menu | Gameplay | Pause Menu |
| --- | --- | --- |
| ![Minesweeper Start](images/games/minesweeper-start.png) | ![Minesweeper Gameplay](images/games/minesweeper-gameplay.png) | ![Minesweeper Pause](images/games/minesweeper-pause.png) |

| Game Over (Board) | Game Over (Menu) | |
| --- | --- | --- |
| ![Minesweeper Game Over Board](images/games/minesweeper-game-over-gameplayfeld.png) | ![Minesweeper Game Over Menu](images/games/minesweeper-game-over-menu.png) | |

## 💿 Installation and Removal

- **Install**: Select **Minesweeper** in the MZD Tweaks installer and choose **Install**. Restart the CMU when prompted, then open **Applications > Traffic Jam > Minesweeper**.
- **Uninstall**: Select **Uninstall** in the installer and restart the CMU. Choose whether to keep or remove your saved records when prompted.

## 📂 Files and Diagnostics

- **Records**: `/tmp/mnt/data_persist/mzd-tweaks/gui-data/minesweeper/record.conf`
- **Action reports**: Saved on the USB drive under `reports/minesweeper/<action>-<timestamp>-<unique>/`.

## 🙏 Credits and License

- Author: [@softwarecrash](https://github.com/softwarecrash)
- License: CC BY-NC-SA 4.0 (non-commercial use only).
