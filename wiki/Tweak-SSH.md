# 🔐 SSH Access

*Part of [All Tweaks](Tweaks) (Tools)* · Version **0.8.12** · Firmware **74.00.324**

Enables SSH access to the CMU on port **22** (default login: `cmu` / `jci`) and automatically turns Wi-Fi on at every startup.

> [!WARNING]
> SSH gives full (root) access to the car's computer. A wrong command can damage the system or leave the CMU unusable. Use it only if you know what you are doing.

## ✨ Features

- **SSH on port 22**: Allows remote shell access over Wi-Fi for advanced troubleshooting and development.
- **Automatic Wi-Fi**: Turns Wi-Fi on at every startup, even if it was switched off previously.
- **Optional public-key login**: Supports SSH key authentication and optionally disabling password login.

## ⚙️ Settings

Configurable in the MZD Tweaks installer before installing:

- **SSH public key**: `Ignore` (default) or `Install` (reads one OpenSSH public key from `user/ssh/public.key` on the USB drive).
- **Password login**: `Enabled` (default) or `Disabled`.

## ✅ Compatibility

- Connect your CMU to a saved Wi-Fi network with automatic connection enabled in the Mazda **Settings > Devices > Wi-Fi** menu first.
- Note: The "Installed" status in the installer only means SSH is installed, not that Wi-Fi is currently connected.

## 💿 Installation and Removal

- **Install**: Select **Tools > SSH Access** in the MZD Tweaks installer and choose **Install**.
- **Uninstall**: Select **Uninstall** in the installer to remove the SSH service and automatic Wi-Fi startup hook.

## 📂 Files and Diagnostics

- **Runtime files**: `/tmp/mzd-ssh/` (firewall chain: `MZD_SSH`)
- **Action reports**: Saved on the USB drive under `reports/ssh/<action>-<timestamp>-<unique>/`.
- **Optional runtime logs**: Saved to `reports/ssh/runtime-<timestamp>-<unique>/run.log` if an attached USB contains `mzd-ssh-log-marker.txt` (`MZD-SSH-v1`).

## 🙏 Credits and License

- Author: [@softwarecrash](https://github.com/softwarecrash)
- License: CC BY-NC-SA 4.0 (non-commercial use only).
