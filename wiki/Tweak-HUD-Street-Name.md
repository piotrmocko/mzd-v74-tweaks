# 🛣️ HUD Hidden Street Name Menu

*Part of [All Tweaks](Tweaks) (Interface)* · Version **1.0.0** · Firmware **74.00.324 / 74.00.331 / 74.00.333**

Unlocks the hidden **Street Information** menu under **Settings > Active Driving Display > Display Information** on vehicles with a color windshield Head-Up Display (HUD), allowing you to choose **Always**, **At Maneuver**, or **Off**.

## ✨ Features

- **Unlocks native HUD menu**: Reveals the **Street Information** setting normally hidden in European and non-North-American firmware.
- **Keeps your language and region**: Only changes the HUD settings check; your CMU language and region stay untouched.

![Supported windshield HUD and unsupported combiner HUD](images/hud/WHUD-supported-CHUD-unsupported.jpg)

![Active Driving Display settings](images/hud/mzd-hud.jpg)

![Display Information settings](images/hud/mzd-hud-display-info.jpg)

![Street Information settings](images/hud/mzd-hud-street-info.jpg)

## ✅ Compatibility

- **Windshield Color HUD (`WHUD_color`)**: Supported.
- **Combiner flip-up HUD, no HUD, or unknown HUD**: Not supported (blocked automatically before installation).
- Street-name display also depends on your vehicle's navigation SD card or navigation tweak (such as [Android Auto Mod](Tweak-Android-Auto) or [CarPlay HUD Mod](Tweak-CarPlay-HUD)).

## 🔧 Issues

- **Street Information menu is greyed out**: Your HUD hardware does not support displaying road names.

## 💿 Installation and Removal

- **Install**: Select **HUD Hidden Street Name Menu** in the MZD Tweaks installer and choose **Install**. Restart the CMU when prompted, then open **Settings > Active Driving Display > Display Information > Street Information**.
- **Uninstall**: Select **Uninstall** in the installer and restart the CMU. Only this patch is reversed; unrelated changes to `vehsettingsApp.js` are preserved where possible.

## 📂 Files and Diagnostics

- **Patched file**: `/jci/gui/apps/vehsettings/js/vehsettingsApp.js`
- **Action reports**: Saved on the USB drive under `reports/hud-street-name/<action>-<timestamp>-<unique>/`.

## 🙏 Credits and License

- Author: [@piotrmocko](https://github.com/piotrmocko)
- License: CC BY-NC-SA 4.0 (non-commercial use only).
