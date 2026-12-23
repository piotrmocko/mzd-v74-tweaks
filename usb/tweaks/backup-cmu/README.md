# Backup System

Creates and verifies backup archives (`jci.zip` and `etc.zip`) of the `/jci` and `/etc` system folders, plus copies of a few more single files, on your USB drive before you make any modifications.

## Features

- **Safe, read-only backup**: Leaves all car files unchanged and does not require a reboot.
- **Verified archive**: Automatically verifies the ZIP archive after creation.

## Requirements

- At least **170 MB** of free space on your USB drive.
- Allow **5 to 30 minutes** with vehicle power on (ACC) and the USB drive connected.
- Backs up `/jci`, `/etc`, `/usr/bin/autostart`, `/usr/bin/aap_service`, `/data/log/syslog-ng.conf`, and `/lib/modules/3.0.35/kernel/net/wireless/cfg80211.ko` only (not a full firmware image or personal-settings backup).

## Output & installer logs

- **Backup archive**: Saved on the USB drive under `exports/backup-cmu/` (completed folders end in `-complete`).
- **Installer logs**: Saved on the USB drive under `reports/backup-cmu/`.

## Credits and license

- Authors: `@piotrmocko`, `@softwarecrash`
- License: [CC BY-NC-SA 4.0](../../../LICENSE) (non-commercial use only).
