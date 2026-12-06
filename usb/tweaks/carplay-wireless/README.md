# CarPlay Wireless

Enables native Wireless Apple CarPlay on compatible Mazda **CMU150** head units that originally only supported wired CarPlay.

## Features

- **Native Wireless CarPlay**: Unlocks factory wireless CarPlay mode without external wireless dongles.
- **GPS & fault protection**: Tunes `sm_WCP.conf` and `/usr/bin/autostart` to avoid u-blox GPS conflicts and DTC fault `B119F`.
- **Temporary kill-switch**: Creating `/data_persist/wcp_force_off` temporarily disables wireless CarPlay without uninstalling.

## Hardware check

Before installing, the installer checks your hardware GPIO pins (`DI_TP1056` and `DI_TP1029`):
- **Legacy CMU150 (GPIO 0/0)**: Compatible; installation proceeds.
- **Newer CMU with factory Wireless CarPlay (GPIO 1/x)**: Not needed; installation is blocked automatically.
- **Unknown / unreadable GPIO**: Blocked for safety.

## Installer logs

Installer logs and action reports are saved on the USB drive under `reports/carplay-wireless/`.

## Credits and license

- Upstream authors: `@Kenatia`, `@luxubuok`
- Launcher integration: `@piotrmocko`
- License: [CC BY-NC-SA 4.0](../../../LICENSE) (non-commercial use only).
