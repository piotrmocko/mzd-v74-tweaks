# 💾 Backup System

*Part of [All Tweaks](Tweaks) (Tools)* · Version **1.1.0** · Firmware **any**

Creates and verifies backup archives of the `/jci` and `/etc` system folders (`jci.zip` and `etc.zip`), plus copies of a few more single files, on your USB drive before you make any modifications.

## ✨ Features

- **Safe, read-only backup**: Leaves all car files unchanged and does not require a reboot.
- **Verified archive**: Automatically verifies the ZIP archive after creation.

## ✅ Compatibility

- Requires at least **170 MB** of free space on your USB drive.
- Allow **5 to 30 minutes** with vehicle power on (ACC) and the USB drive connected.
- Note: This backs up `/jci`, `/etc`, and — when present on your firmware — `/usr/bin/autostart`, `/usr/bin/aap_service`, `/data/log/syslog-ng.conf`, and `/lib/modules/3.0.35/kernel/net/wireless/cfg80211.ko` (missing extra files are skipped and noted in `run.log`). It is not a full firmware image or personal-settings backup.

## 🚀 How to Run

- Select **Tools > Backup System > Run** in the MZD Tweaks installer and wait until the completion message appears.

## 📂 Files and Diagnostics

- **Backup output**: Saved on the USB drive under `exports/backup-cmu/` (completed folders end in `-complete`), with `jci.zip`, `etc.zip`, `usr/bin/autostart`, `usr/bin/aap_service`, `data/log/syslog-ng.conf`, and `lib/modules/3.0.35/kernel/net/wireless/cfg80211.ko` in each.
- **Action reports**: Saved on the USB drive under `reports/backup-cmu/<action>-<timestamp>-<unique>/`.

## 🙏 Credits and License

- Authors: [@piotrmocko](https://github.com/piotrmocko) (original script), [@softwarecrash](https://github.com/softwarecrash) (launcher integration)
- License: CC BY-NC-SA 4.0 (non-commercial use only).
