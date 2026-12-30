# 📷 Reverse Camera

*Part of [All Tweaks](Tweaks) (Interface)* · Version **1.1.0** · Firmware **74.00.324 / 74.00.331 - 333**

Cleans up the reversing camera screen. It replaces stock images and, for one option, patches the camera page: camera guidelines, sensor detection and warning sounds stay as they are.

![Reversing camera screen](images/remove-safety-warnings/safety-warnings-camera.jpg)

## ⚙️ Options

Turn on at least one option before you choose **Install**:

| Option | Default | What it does |
| --- | --- | --- |
| **Hide warning text** | On | Removes the safety warning shown over the camera picture, in every language. |
| **Semi-transparent parking sensors** | Off | Shows the small car graphic at 40% and the colored distance bars at 70% opacity, so you can see the camera picture behind them. |
| **Hide buttons until touched** | Off | Hides the Settings button and the button that opens or closes the small sensor view. Touch the screen or use the commander knob to show them. |

To change the options later, uninstall the tweak and install it again.

The second option changes only the small sensor view next to the camera picture, not the full-screen sensor view.

With **Hide buttons until touched**, the first touch, press, turn or tilt only shows the buttons. The next one works as usual. The buttons fade out again after 5 seconds without input. The video settings screen does not change.

> [!IMPORTANT]
> **360 view cameras are not supported.** On those cars the camera module draws the black bar and the safety warning into the video itself. Mazda Connect only displays that video, so no tweak on the CMU can remove them. The installer blocks **Install** when the car reports a 360 view camera.

## ✅ Compatibility

- Firmware **74.00.324 / 74.00.331 - 333**.
- A reversing camera. The installer blocks **Install** when it finds no camera. The CMU tests the camera once after each start, so if your car has one, restart the CMU and check again. If the installer cannot detect the camera, it shows a warning and you can still install. **Uninstall** is never blocked by this check.
- The installer relies on what the car reports, so it may not recognize an aftermarket 360 camera module.
- The files of each option you turn on must be stock. If another mod replaced them, for example the MZD-AIO transparent parking sensors, undo that mod first.
- This tweak and [Skip Startup Disclaimer](Tweak-Disclaimer) replace the older **Remove Safety Warnings** tweak. If that one is installed, it keeps working but gets no more updates; uninstall it before you install this tweak. The installer blocks **Install** until then. The old tweak stays in the installer menu while it is installed.

## 💿 Installation and Removal

- **Install**: Select **Reverse Camera** on the **Interface** tab, set the options, choose **Install** and restart the CMU when prompted.
- **Uninstall**: Select **Uninstall** in the installer and restart the CMU. The stock files are restored from verified backups.

## 📂 Files and Diagnostics

- **Hide warning text**: 46 `SafetyText_*.png` images in `/jci/nativegui/images/`
- **Semi-transparent parking sensors**: 24 images in `/jci/nativegui/images/MiniView/`
- **Hide buttons until touched**: `/jci/gui/apps/backupparking/js/backupparkingApp.js`, and `AdjustBtn_Ds.png`, `PSMOpen_Ds.png` and `PSMClose_Ds.png` in `/jci/nativegui/images/`
- **Action reports**: Saved on the USB drive under `reports/reverse-camera/<action>-<timestamp>-<unique>/`.

## 🙏 Credits and License

- Authors: [@piotrmocko](https://github.com/piotrmocko), [@softwarecrash](https://github.com/softwarecrash); based on [MZD-AIO](https://github.com/Trevelopment/MZD-AIO)
- License: CC BY-NC-SA 4.0 (non-commercial use only).
