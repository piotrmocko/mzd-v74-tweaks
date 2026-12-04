# CarPlay Wireless

CarPlay Wireless version **1.0.0** for Mazda CMU **74.00.324**.

Enables native Wireless Apple CarPlay on compatible Mazda **CMU150** head units that originally only supported wired CarPlay.

## Features

- **Native Wireless CarPlay**: Unlocks factory wireless CarPlay mode without external wireless dongles.
- **GPS & fault protection**: Tunes `sm_WCP.conf` and `/usr/bin/autostart` to avoid u-blox GPS conflicts and DTC fault `B119F`.

## Compatibility

Before installing, the installer checks your hardware GPIO pins (`DI_TP1056` and `DI_TP1029`):
- **Legacy CMU150 (GPIO 0/0)**: Compatible; installation proceeds.
- **Newer CMU with factory Wireless CarPlay (GPIO 1/x)**: Not needed; installation is blocked automatically.
- **Unknown / unreadable GPIO**: Blocked for safety.

## Issues

- **Temporarily disable wireless CarPlay**: Creating `/data_persist/wcp_force_off` acts as a kill-switch to keep wireless CarPlay disabled without uninstalling.

## Installation and removal

- **Install**: Select **CarPlay Wireless** in the MZD Tweaks installer and choose **Install**. Restart the CMU when prompted.
- **Uninstall**: Select **Uninstall** in the installer and restart the CMU to restore all original files from `.org` backups.

## Installed files and diagnostics

- **Modified files**: `/jci/scripts/get_board_type.sh`, `/jci/sm/sm_WCP.conf`, `/usr/bin/autostart`
- **Action reports**: Saved on the USB drive under `reports/carplay-wireless/<action>-<timestamp>-<unique>/`.

## Credits and license

- Upstream authors: [@Kenatia](https://github.com/Kenatia) ([Kenatia/mazda-cmu150-wcp-mod](https://github.com/Kenatia/mazda-cmu150-wcp-mod)), [@luxubuok](https://github.com/luxubuok) ([luxubuok/mazda-carplay-wireless-enable](https://github.com/luxubuok/mazda-carplay-wireless-enable)) ([Mazda3Revolution thread](https://www.mazda3revolution.com/threads/enable-wireless-carplay-on-vehicles-that-do-not-officially-support.260882/))
- Launcher integration: [@piotrmocko](https://github.com/piotrmocko)
- License: [CC BY-NC-SA 4.0](../../../LICENSE) (non-commercial use only).
