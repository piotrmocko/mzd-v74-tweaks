# 🎵 Audio source at startup

*Part of [All Tweaks](Tweaks) (Interface)* · Version **1.0.0** · Firmware **74.00.324 / 74.00.331 - 333**

Chooses what plays after the car starts, so that the radio does not come on by itself. The setting is in the car's own **Settings > Sound** tab, at the end of the list. No stock Mazda file is changed.

![Audio source at startup in Settings > Sound](images/audio-source/sound-tab.png)

## ⚙️ Choices

- **Default**: The factory behaviour. The last source continues, and the radio plays when that source does not come back.
- **AUX**: Selects the AUX input once after each start, when it is available within half a minute and no other source was selected in the Entertainment menu. This is for example for an aftermarket unit that sends its audio through AUX.
- **Mute FM/AM radio**: Keeps the radio silent, also when the system starts it because your phone did not reconnect. FM and AM can still be selected, but stay silent until you make another choice. Other sources, calls and spoken directions play as usual.

*AUX* applies from the next start, *Mute FM/AM radio* at once. After a cold start the choices are grey for up to a minute, until the tweak's service runs. The setting follows the car's Mazda Connect language (41 languages).

## ⚠️ Known limits

- After a call, a message read out by CarPlay or a failed reconnect, the radio can be heard for a moment.
- If the Sound tab of your firmware is not the expected one, the setting is under **Applications > Audio source at startup** instead.

## 💿 Installation and Removal

- **Install**: Select **Audio source at startup** in the MZD Tweaks installer and choose **Install**. Restart the CMU when prompted, then open **Settings > Sound**.
- **Uninstall**: Select **Uninstall** in the installer. Choose whether to keep or remove your choice when prompted.

## 📂 Files and Diagnostics

- **Setting**: `/tmp/mnt/data_persist/mzd-tweaks/data/audio-source/settings.js`
- **Action reports**: Saved on the USB drive under `reports/audio-source/<action>-<timestamp>-<unique>/`.

## 🙏 Credits and License

- Author: [@MarkGreene](https://github.com/MarkGreene)
- License: CC BY-NC-SA 4.0 (non-commercial use only).
