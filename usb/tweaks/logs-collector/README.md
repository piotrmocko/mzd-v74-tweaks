# Log Collector

Copies the car's running logs to your USB drive for troubleshooting, or increases the log rotation size so more diagnostic history is kept.

## Features

- **Collect logs to USB**: Saves current running logs to `exports/logs-collector/` on your USB drive (completed folders end in `-complete`).
- **Tweak logs and system details**: Every log export also has a `tweak-logs/` folder with the log files that tweaks write on the CMU (**CarPlay HUD Mod**, **Wireless CarPlay**, **Android Auto Mod**, **Instrument Cluster and HUD Language**, **Fuel Consumption Ending Screen**, the TP-Link driver and the GUI service), and a `system.txt` with the firmware version, the board type, the HUD, the CMU language and the setting of **Instrument Cluster and HUD Language**. A tweak that is not installed or has not run has no log; `run.log` names the files that were not there.
- **Adjustable log rotation size**: Increases `/data/log/syslog-ng.conf` rotation size from stock **512 KB** to **1 MB** or **5 MB** (helpful when debugging Android Auto or CarPlay issues).

## Settings

Configured before selecting **Run**:

- **Stock 512 KB** (`512`): Factory default rotation size. When selected and already active, **Run** copies logs to USB.
- **Medium 1 MB** (`1024`) / **Enlarged 5 MB** (`5120`): Updates the rotation size and prompts to restart the CMU. Once active, running **Log Collector** again copies logs to USB.

> **Notes**: Run **Log Collector** before turning off the ignition so recent running logs are not lost, and review collected logs for personal details (such as Bluetooth device names, Wi-Fi info, or the street names in the HUD bridge logs) before sharing them.

## Export logs & backups

Each completed log export includes `run.log` (and any supplied `settings.conf`) inside its folder under `exports/logs-collector/` on your USB drive; no separate `reports/logs-collector/` directory is created. When changing the rotation size, `/data/log/syslog-ng.conf` is updated and backed up alongside it as `/data/log/syslog-ng.conf.org` (if it matched the stock OEM file).

## Credits and license

- Authors: `@piotrmocko`, `@softwarecrash`
- License: [CC BY-NC-SA 4.0](../../../LICENSE) (non-commercial use only).
