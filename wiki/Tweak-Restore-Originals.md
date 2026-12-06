# ♻️ Restore Originals

*Part of [All Tweaks](Tweaks) (Tools)* · Version **0.8.3** · Firmware **74.00.324**

Restores internal `.org` file backups and resets registered tweaks back to stock. Before restoring, it archives the current files and backups onto your USB drive.

## ✨ Features

- **Archives before restoring**: Saves current files and `.org` backups to `reports/restore-originals/` on your USB drive first.
- **Cleans up registered tweaks**: Removes `.org` backups only after restoration and cleanup are verified.

## ✅ Compatibility

> [!WARNING]
> **All patches on affected files are removed**, including changes from other installers. To remove only one specific tweak, use that tweak's **Uninstall** button instead. This is not a factory reset and does not erase personal settings or firmware.

## 🚀 How to Run

- Select **Tools > Restore originals**, read the confirmation carefully, and choose **Run** only if you want to reset modified files back to stock. Restart the CMU when prompted.

## 📂 Files and Diagnostics

- **Archived files & reports**: Saved on the USB drive under `reports/restore-originals/run-.../`.

## 🙏 Credits and License

- Authors: [@piotrmocko](https://github.com/piotrmocko) (original script), [@softwarecrash](https://github.com/softwarecrash) (launcher integration)
- License: CC BY-NC-SA 4.0 (non-commercial use only).
