# 🔐 SSH Access

*Part of [All Tweaks](Tweaks) (Tools)* · Version **1.0.0** · Firmware **74.00.324 / 74.00.333**

Enables SSH access to the CMU on port **22** (default login: `cmu` / `jci`) with optional automatic Wi-Fi activation at unit start.

> [!WARNING]
> SSH gives full (root) access to the car's computer. A wrong command can damage the system or leave the CMU unusable. Use it only if you know what you are doing.

## ✨ Features

- **SSH on port 22**: Allows remote shell access over Wi-Fi for advanced troubleshooting and development.
- **Optional Wi-Fi on unit start**: Optionally enables MZD Wi-Fi client mode once at startup (off by default to keep built-in 2.4 GHz Wireless Android Auto working).
- **Optional public-key login**: Supports SSH key authentication and optionally disabling password login.

## ⚙️ Settings

Configurable in the MZD Tweaks installer before installing (to change settings later, uninstall and reinstall the tweak):

- **SSH public key** (`ssh_key`): `Ignore` (default) or `Install` (reads one OpenSSH public key from `user/ssh/public.key` on the USB drive).
- **Password login** (`ssh_password`): `Enabled` (default) or `Disabled`.
- **Turn Wi-Fi on unit start** (`wifi_on_start`): `Off` (`false`, default) or `On` (`true`).
  - **`Off` (default)**: Leaves MZD Wi-Fi in whatever state you set in Mazda settings. Use this when using built-in 2.4 GHz Wireless Android Auto (`wlan0`) or when you only turn Wi-Fi on manually.
  - **`On`**: Automatically enables MZD Wi-Fi client mode once at every unit start, even if it was previously switched off or cleared after a direct reboot.

### 💾 USB Pre-Configuration

You can pre-set installer defaults on your USB drive in `user/ssh/settings.conf` (see [User Settings](User-settings)):

```ini
ssh_key=install
ssh_password=disabled
wifi_on_start=true
```

## ✅ Compatibility

- Connect your CMU to a saved Wi-Fi network with automatic connection enabled in the Mazda **Settings > Devices > Wi-Fi** menu, and ensure Wi-Fi is turned on (either manually or by setting **Turn Wi-Fi on unit start** to **On**).
- If you use **Android Auto Wireless** with the **MZD built-in 2.4 GHz (`wlan0`)** adapter, leave **Turn Wi-Fi on unit start** set to **Off** so MZD Wi-Fi stays off.
- Note: The "Installed" status in the installer only means SSH is installed, not that Wi-Fi is currently connected.

## 💿 Installation and Removal

- **Install**: Select **Tools > SSH Access** in the MZD Tweaks installer, adjust settings if desired, and choose **Install**.
- **Uninstall**: Select **Uninstall** in the installer to remove the SSH service and startup hook.

## 📂 Files and Diagnostics

- **Runtime files**: `/tmp/mzd-ssh/` (firewall chain: `MZD_SSH`)
- **Action reports**: Saved on the USB drive under `reports/ssh/<action>-<timestamp>-<unique>/`.
- **Optional runtime logs**: Saved to `reports/ssh/runtime-<timestamp>-<unique>/run.log` if an attached USB contains `mzd-ssh-log-marker.txt` (`MZD-SSH-v1`).

## 🙏 Credits and License

- Author: [@softwarecrash](https://github.com/softwarecrash)
- License: CC BY-NC-SA 4.0 (non-commercial use only).
