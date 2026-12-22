# CarPlay Wireless

Enables native Wireless Apple CarPlay on compatible Mazda **CMU150** head units that originally only supported wired CarPlay.

## Features

- **Native Wireless CarPlay**: Unlocks factory wireless CarPlay mode without external wireless dongles.
- **GPS & fault protection**: Tunes `sm_WCP.conf` and `/usr/bin/autostart` to avoid u-blox GPS conflicts and DTC fault `B119F`.
- **Temporary kill-switch**: Creating `/data_persist/wcp_force_off` and rebooting temporarily disables wireless CarPlay without uninstalling (applies only when this tweak is installed).
- **Built-in 2.4 GHz Android Auto Wireless (`wlan0`)**: MZD built-in CarPlay Wireless (CPW) uses the built-in `wlan0` Wi-Fi radio, so it must be disabled in MZD **Settings > Devices > Network Management (Wi-Fi)** (along with MZD Wi-Fi, or—when this tweak is installed—via `/data_persist/wcp_force_off` and a reboot) in order to use Android Auto Wireless on MZD built-in 2.4 GHz (`wlan0`).

## Compatibility

Supports EU/NA and JP region firmware 74.00.324. The JP `sm_WCP.conf` fingerprint is accepted, and uninstall restores `GPS=UBLOX` at its original argument position.

Downgrade note: installs made by this release record an indexed removal marker (`removed_args=UBLOX:<index>`). Older releases do not understand that marker, so uninstall with this or a newer release before downgrading.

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
