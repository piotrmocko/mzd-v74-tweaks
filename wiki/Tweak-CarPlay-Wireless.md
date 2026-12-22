# 📶 CarPlay Wireless

*Part of [All Tweaks](Tweaks) (System)* · Version **1.0.0** · Firmware **74.00.324 / 74.00.331 / 74.00.333**

Enables native Wireless Apple CarPlay on compatible Mazda **CMU150** head units that originally only supported wired CarPlay.

## ✨ Features

- **Native Wireless CarPlay**: Unlocks factory wireless CarPlay mode without external wireless dongles.
- **GPS & fault protection**: Tunes `sm_WCP.conf` and `/usr/bin/autostart` to avoid u-blox GPS conflicts and DTC fault `B119F`.

![Native Wireless Apple CarPlay](images/hud/carplay-feature-wireless.jpg)

## ✅ Compatibility

- **Region**: Not supported on **JP** region firmware (`sm_WCP.conf` differs on JP and does not round-trip byte-for-byte with the `GPS=UBLOX` attribute removal).

Before installing, the installer checks your hardware GPIO pins (`DI_TP1056` and `DI_TP1029`):
- **Legacy CMU150 (GPIO 0/0)**: Compatible; installation proceeds.
- **Newer CMU with factory Wireless CarPlay (GPIO 1/x)**: Not needed; installation is blocked automatically.
- **Unknown / unreadable GPIO**: Blocked for safety.

## 🔧 Issues

- **AIO Tweaks removes CarPlay Wireless:** If you previously installed **MZD-AIO (AIO Tweaks)** (such as *No More Disclaimer* or *Order of Audio Sources List*), it removes CarPlay Wireless entirely from the CMU. Stock firmware (**`74.00.324`** or **`74.00.333`**) **must be re-flashed** to restore it before this tweak can work. See [MZD-AIO tweak on FW 74+ | Page 16 | Mazda 3 Forum](https://www.mazda3revolution.com/threads/mzd-aio-tweak-on-fw-74.252435/page-16?post_id=2607828#post-2607828).
- **Temporarily disable wireless CarPlay**: Creating `/data_persist/wcp_force_off` and rebooting acts as a kill-switch to keep wireless CarPlay disabled without uninstalling (applies only when this tweak is installed).
- **Built-in 2.4 GHz Android Auto Wireless (`wlan0`) conflict**: MZD built-in CarPlay Wireless (CPW) uses the CMU's built-in `wlan0` Wi-Fi radio. To use [Android Auto Mod](Tweak-Android-Auto)'s built-in 2.4 GHz Android Auto Wireless (`wlan0`), turn off both MZD Wi-Fi and built-in CarPlay Wireless in MZD **Settings > Devices > Network Management (Wi-Fi)** (or, when this tweak is installed, disable CPW with `/data_persist/wcp_force_off` and reboot). External USB 5 GHz AAW (`wlan1`) does not share `wlan0`.

## 💿 Installation and Removal

- **Install**: Select **CarPlay Wireless** in the MZD Tweaks installer and choose **Install**. Restart the CMU when prompted.
- **Uninstall**: Select **Uninstall** in the installer and restart the CMU to restore all original files from `.org` backups.

## 📂 Files and Diagnostics

- **Modified files**: `/jci/scripts/get_board_type.sh`, `/jci/sm/sm_WCP.conf`, `/usr/bin/autostart`
- **Action reports**: Saved on the USB drive under `reports/carplay-wireless/<action>-<timestamp>-<unique>/`.

## 🙏 Credits and License

- Upstream authors: [@Kenatia](https://github.com/Kenatia) ([Kenatia/mazda-cmu150-wcp-mod](https://github.com/Kenatia/mazda-cmu150-wcp-mod)), [@luxubuok](https://github.com/luxubuok) ([luxubuok/mazda-carplay-wireless-enable](https://github.com/luxubuok/mazda-carplay-wireless-enable)) · [Enable wireless CarPlay on vehicles that do not officially support. | Mazda 3 Forum](https://www.mazda3revolution.com/threads/enable-wireless-carplay-on-vehicles-that-do-not-officially-support.260882/)
- Launcher integration: [@piotrmocko](https://github.com/piotrmocko)
- License: CC BY-NC-SA 4.0 (non-commercial use only).
