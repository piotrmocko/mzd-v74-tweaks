# 📨 Screen Switching Fix

*Part of [All Tweaks](Tweaks) (System)* · Version **1.0.0** · Firmware **74.00.324**

Prevents rare stuck, late or outdated screens caused by screen messages that the stock interface loses.

> **Experimental:** tested with replayed messages, not yet in a car. The car logs checked so far do not show a lost message, so it may make no visible difference.

## ✨ Features

- **No lost screen messages**: The stock interface can hold back or drop messages about screen and app changes when they arrive in an unusual order. The screen may then stay on the previous app or change late. With this tweak each change is handled as soon as it arrives.
- **Fewer errors in the log**: Removes the repeated `this._isStack is not a function` error. That error alone does not mean that your car is affected.

## ✅ Compatibility

- Firmware **74.00.324** only, in all supported regions, with a stock `Websockets.js`.
- **74.00.331 and later do not need it**: Mazda changed this part of the interface there. The installer shows the tweak as unavailable.
- It does not fix a black, frozen or flickering aftermarket display. See [LVDS Handshake Fix](Tweak-LVDS-Handshake-Fix) for those.

## 💿 Installation and Removal

- **Install**: Select **Screen Switching Fix** on the **System** tab, choose **Install** and restart the CMU when prompted.
- **Uninstall**: Select **Uninstall** in the installer and restart the CMU.

## 📂 Files and Diagnostics

- **Patched file**: `/jci/gui/framework/js/Websockets.js`
- **Is my car affected?** Run [Log Collector](Tweak-Logs-Collector) after a screen got stuck and search the logs for `push message to waitMsgArray`. This line means that the stock interface held a message back.
- **Action reports**: Saved on the USB drive under `reports/screen-switching-fix/<action>-<timestamp>-<unique>/`.

## 🙏 Credits and License

- Author: [@piotrmocko](https://github.com/piotrmocko)
- License: CC BY-NC-SA 4.0 (non-commercial use only).
