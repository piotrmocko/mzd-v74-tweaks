# 💾 Backup JCI

*Part of [All Tweaks](Tweaks) (Tools)* · Version **1.0.0** · Firmware **74.00.324 / 74.00.333**

Creates and verifies a full backup archive (`jci.zip`) of the `/jci` system folder on your USB drive before you make any modifications.

## ✨ Features

- **Safe, read-only backup**: Leaves all car files unchanged and does not require a reboot.
- **Verified archive**: Automatically verifies the ZIP archive after creation.

## ✅ Compatibility

- Requires at least **170 MB** of free space on your USB drive.
- Allow **20 to 30 minutes** with vehicle power on (ACC) and the USB drive connected.
- Note: This backs up `/jci` system files; it is not a full firmware image or personal-settings backup.

## 🚀 How to Run

- Select **Tools > Backup JCI > Run** in the MZD Tweaks installer and wait until the completion message appears.

## 📂 Files and Diagnostics

- **Backup output**: Saved on the USB drive under `exports/backup-jci/` (completed folders end in `-complete`).
- **Action reports**: Saved on the USB drive under `reports/backup-jci/<action>-<timestamp>-<unique>/`.

## 🙏 Credits and License

- Authors: [@piotrmocko](https://github.com/piotrmocko) (original script), [@softwarecrash](https://github.com/softwarecrash) (launcher integration)
- License: CC BY-NC-SA 4.0 (non-commercial use only).
