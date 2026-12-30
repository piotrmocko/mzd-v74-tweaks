# 📋 Log Collector

*Part of [All Tweaks](Tweaks) (Tools)* · Version **1.0.0** · Firmware **74.00.324 / 74.00.331 - 333**

Copies the car's running logs to your USB drive for troubleshooting, or increases the log rotation size so more diagnostic history is kept.

## ✨ Features

- **Collect logs to USB**: Saves current running logs to `exports/logs-collector/` on your USB drive.
- **Tweak logs and system details**: Each export also has a `tweak-logs/` folder with the log files that tweaks write on the CMU (CarPlay HUD Mod, Wireless CarPlay, Android Auto Mod, Instrument Cluster and HUD Language, Fuel Consumption Ending Screen, the TP-Link driver and the GUI service), and a `system.txt` with the firmware version, the board type, the HUD, the CMU language and the setting of **Instrument Cluster and HUD Language**.
- **Adjustable log rotation size**: Increase `/data/log/syslog-ng.conf` rotation size from stock **512 KB** to **1 MB** or **5 MB** (helpful when debugging Android Auto or CarPlay issues).

## ⚙️ Settings

Configurable in the MZD Tweaks installer before selecting **Run**:

- **Stock 512 KB** (`512`): Factory default rotation size. When selected and already active, **Run** copies logs to USB.
- **Medium 1 MB** (`1024`) / **Enlarged 5 MB** (`5120`): Updates the rotation size and prompts to restart the CMU. Once active, running **Log Collector** again copies logs to USB.

## 🔧 Issues

- **Run before turning off the ignition**: Powering off the car first can cause recent running logs to be lost.
- **Privacy**: Review collected logs for personal details (such as Bluetooth device names, Wi-Fi info, or the street names in the HUD bridge logs) before sharing them publicly.

## 🚀 How to Run

- Select **Tools > Log Collector > Run** in the MZD Tweaks installer and keep the USB drive connected until completion.

![Log Collector screen with the Logs rotation size setting](images/troubleshooting/logs-collector.png)

## 📂 Files and Diagnostics

- **Exported logs**: Saved on the USB drive under `exports/logs-collector/` (completed folders end in `-complete`).
- **Action reports**: Saved on the USB drive under `reports/logs-collector/<action>-<timestamp>-<unique>/`.

## 🙏 Credits and License

- Authors: [@piotrmocko](https://github.com/piotrmocko), [@softwarecrash](https://github.com/softwarecrash)
- License: CC BY-NC-SA 4.0 (non-commercial use only).
