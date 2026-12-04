# Restore originals

Restore originals version **0.8.3** for Mazda CMU **74.00.324**.

Restores internal `.org` file backups and resets registered tweaks back to stock. Before restoring, it archives the current files and backups onto your USB drive.

## Features

- **Archives before restoring**: Saves current files and `.org` backups to `reports/restore-originals/` on your USB drive first.
- **Cleans up registered tweaks**: Removes `.org` backups only after restoration and cleanup are verified.

## Compatibility

> [!WARNING]
> **All patches on affected files are removed**, including changes from other installers. To remove only one specific tweak, use that tweak's **Uninstall** button instead. This is not a factory reset and does not erase personal settings or firmware.

## How to run

- Select **Tools > Restore originals**, read the confirmation carefully, and choose **Run** only if you want to reset modified files back to stock. Restart the CMU when prompted.

## Installed files and diagnostics

- **Archived files & reports**: Saved on the USB drive under `reports/restore-originals/run-.../`.

## Credits and license

- Authors: `@piotrmocko` (original script), `@softwarecrash` (launcher integration)
- License: [CC BY-NC-SA 4.0](../../../LICENSE) (non-commercial use only).
