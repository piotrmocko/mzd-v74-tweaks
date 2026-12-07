# SSH Access

Enables SSH access to the CMU on port **22** (default login: `cmu` / `jci`) with optional automatic Wi-Fi activation at unit start.

> **Warning**: SSH gives full (root) access to the car's computer. A wrong command can damage the system or leave the CMU unusable. Use it only if you know what you are doing.

## Features

- **SSH on port 22**: Allows remote shell access over Wi-Fi for advanced troubleshooting and development (firewall chain: `MZD_SSH`).
- **Optional Wi-Fi on unit start**: Can turn Wi-Fi on at every startup when enabled (off by default to remain compatible with built-in 2.4 GHz Wireless Android Auto).
- **Optional public-key login**: Supports SSH key authentication and optionally disabling password login.

## Settings

Configured before installing (or pre-configured on USB in `user/ssh/settings.conf`, for example `wifi_on_start=true`):

- **SSH public key**: `Ignore` (default) or `Install` (reads one OpenSSH public key from `user/ssh/public.key` on the USB drive).
- **Password login**: `Enabled` (default) or `Disabled`.
- **Turn Wi-Fi on unit start** (`wifi_on_start`): `Off` (default) or `On`. Leave `Off` for manual Wi-Fi control or built-in 2.4 GHz Wireless Android Auto; set `On` to automatically enable MZD Wi-Fi at every startup even if it was switched off previously.

## Requirements

- Connect your CMU to a saved Wi-Fi network with automatic connection enabled in Mazda **Settings > Devices > Wi-Fi**, and make sure Wi-Fi is turned on (either manually or via **Turn Wi-Fi on unit start**: `On`).
- The "Installed" status in the installer only means SSH is installed, not that Wi-Fi is currently connected.

## Installer & runtime logs

- **Installer logs**: Saved on the USB drive under `reports/ssh/`.
- **Optional runtime logs**: Saved to `reports/ssh/runtime-.../run.log` if an attached USB contains `mzd-ssh-log-marker.txt` (`MZD-SSH-v1`).

## Credits and license

- Author: `@softwarecrash`
- License: [CC BY-NC-SA 4.0](../../../LICENSE) (non-commercial use only).
