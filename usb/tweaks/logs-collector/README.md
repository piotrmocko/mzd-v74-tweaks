# Log Collector

Copies the car's running logs to your USB drive for troubleshooting, or increases the log rotation size so more diagnostic history is kept.

## Features

- **Collect logs to USB**: Saves current running logs to `exports/logs-collector/` on your USB drive (completed folders end in `-complete`).
- **Adjustable log rotation size**: Increases `/data/log/syslog-ng.conf` rotation size from stock **512 KB** to **1 MB** or **5 MB** (helpful when debugging Android Auto or CarPlay issues).

## Settings

Configured before selecting **Run**:

- **Stock 512 KB** (`512`): Factory default rotation size. When selected and already active, **Run** copies logs to USB.
- **Medium 1 MB** (`1024`) / **Enlarged 5 MB** (`5120`): Updates the rotation size and prompts to restart the CMU. Once active, running **Log Collector** again copies logs to USB.

> **Notes**: Run **Log Collector** before turning off the ignition so recent running logs are not lost, and review collected logs for personal details (such as Bluetooth device names or Wi-Fi info) before sharing them.

## Installer logs

Installer logs and action reports are saved on the USB drive under `reports/logs-collector/`.

## Credits and license

- Authors: `@piotrmocko`, `@softwarecrash`
- License: [CC BY-NC-SA 4.0](../../../LICENSE) (non-commercial use only).
