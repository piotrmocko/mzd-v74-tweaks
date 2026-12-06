# SSH Access

Enables SSH access to the CMU on port **22** (default login: `cmu` / `jci`) and automatically turns Wi-Fi on at every startup.

> **Warning**: SSH gives full (root) access to the car's computer. A wrong command can damage the system or leave the CMU unusable. Use it only if you know what you are doing.

## Features

- **SSH on port 22**: Allows remote shell access over Wi-Fi for advanced troubleshooting and development (firewall chain: `MZD_SSH`).
- **Automatic Wi-Fi**: Turns Wi-Fi on at every startup, even if it was switched off previously.
- **Optional public-key login**: Supports SSH key authentication and optionally disabling password login.

## Settings

Configured before installing:

- **SSH public key**: `Ignore` (default) or `Install` (reads one OpenSSH public key from `user/ssh/public.key` on the USB drive).
- **Password login**: `Enabled` (default) or `Disabled`.

## Requirements

- Connect your CMU to a saved Wi-Fi network with automatic connection enabled in Mazda **Settings > Devices > Wi-Fi** first.
- The "Installed" status in the installer only means SSH is installed, not that Wi-Fi is currently connected.

## Installer & runtime logs

- **Installer logs**: Saved on the USB drive under `reports/ssh/`.
- **Optional runtime logs**: Saved to `reports/ssh/runtime-.../run.log` if an attached USB contains `mzd-ssh-log-marker.txt` (`MZD-SSH-v1`).

## Credits and license

- Author: `@softwarecrash`
- License: [CC BY-NC-SA 4.0](../../../LICENSE) (non-commercial use only).
