# 🐍 Snake

*Part of [All Tweaks](Tweaks) (Traffic Jam)* · Version **1.1.0** · Firmware **74.00.324 / 74.00.331 / 74.00.333**

Adds classic Snake under **Applications > Traffic Jam > Snake**, playable with the Mazda commander knob while parked.

## ✨ Features

- **Wrap-around edges**: Crossing any screen edge wraps to the opposite side; self-collisions end the game.
- **Commander controls**: Tilt up/down/left/right to steer; press or **Back** to pause.
- **High scores saved**: Records are stored on the car's persistent storage (no USB required while playing).
- **Phone call safe**: Incoming calls pause the game and timer automatically.
- **Languages**: Supports **English (`en_US`)** and **German (`de_DE`)** (other CMU languages fall back to English).

## 📸 Screenshots

| Start Menu | Gameplay | Pause Menu |
| --- | --- | --- |
| ![Snake Start](images/games/snake-start.png) | ![Snake Gameplay](images/games/snake-gameplay.png) | ![Snake Pause](images/games/snake-pause.png) |

| Game Over (Board) | Game Over (Menu) | |
| --- | --- | --- |
| ![Snake Game Over Board](images/games/snake-game-over-gameplayfeld.png) | ![Snake Game Over Menu](images/games/snake-game-over-menu.png) | |

## 💿 Installation and Removal

- **Install**: Select **Snake** in the MZD Tweaks installer and choose **Install**. Restart the CMU when prompted, then open **Applications > Traffic Jam > Snake**.
- **Uninstall**: Select **Uninstall** in the installer and restart the CMU. Choose whether to keep or remove your saved records when prompted.

## 📂 Files and Diagnostics

- **Records**: `/tmp/mnt/data_persist/mzd-tweaks/gui-data/snake/record.conf`
- **Action reports**: Saved on the USB drive under `reports/snake/<action>-<timestamp>-<unique>/`.

## 🙏 Credits and License

- Author: [@softwarecrash](https://github.com/softwarecrash)
- License: CC BY-NC-SA 4.0 (non-commercial use only).
