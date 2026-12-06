# Backup JCI

Creates and verifies a full backup archive (`jci.zip`) of the `/jci` system folder on your USB drive before you make any modifications.

## Features

- **Safe, read-only backup**: Leaves all car files unchanged and does not require a reboot.
- **Verified archive**: Automatically verifies the ZIP archive after creation.

## Requirements

- At least **170 MB** of free space on your USB drive.
- Allow **20 to 30 minutes** with vehicle power on (ACC) and the USB drive connected.
- Backs up `/jci` system files only (not a full firmware image or personal-settings backup).

## Output & installer logs

- **Backup archive**: Saved on the USB drive under `exports/backup-jci/` (completed folders end in `-complete`).
- **Installer logs**: Saved on the USB drive under `reports/backup-jci/`.

## Credits and license

- Authors: `@piotrmocko`, `@softwarecrash`
- License: [CC BY-NC-SA 4.0](../../../LICENSE) (non-commercial use only).
