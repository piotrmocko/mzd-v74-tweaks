# Restore System

Removes MZD Tweaks and returns changed system files to stock. Choose **What to remove** before you run it:

| Choice | What it does | What stays |
| --- | --- | --- |
| **Apps and menus only** | Uninstalls every MZD Tweak that adds an in-car app or settings menu (games, DriveDash, Wallpaper Manager, MZD Tweaks, Android Auto Mod) with its saved uninstaller, then removes shared GUI support of an older version that no saved tweak uses any more. | All other MZD Tweaks and all other mods. Saved app data and settings (high scores, wallpapers, DriveDash settings) stay for a reinstall; other app data is archived on your USB drive first. |
| **All MZD Tweaks** (default) | Resets every MZD Tweaks installation: restores the files it changed from their verified `.org` backups, removes its libraries and leftover MZD Tweaks folders. | Backups, files and folders of other mods. Stops with a message if another mod also loads a library through `sm.conf`. |
| **Everything, including other mods** | Also restores backups of other installers (`.orig`, scoped `.bak`, `.fuelend-orig`, `.bak_precphud` and uncatalogued `.org`/`.orig`) and deletes the library folders of upstream mods such as `oem-aa-mod`, `cp-hud-mod` and `fuel-ending`. | Nothing that has a backup; files without a backup cannot be restored. |

Before changing anything, Restore System archives the current files, backups, removed folders and saved installations onto your USB drive.

## Features

- **Archives before restoring**: Saves current files, backups, saved packages, `LD_PRELOAD` library folders and removed leftovers to `reports/restore-system/` on your USB drive first. Each removed folder is read back from the USB and compared with the original before the original is deleted.
- **Removes upstream mods**: With **Everything**, the folder of every library that `sm.conf` / `sm_WCP.conf` loaded is deleted with all its files. After a firmware reflash `sm.conf` is stock and loads nothing, so the known upstream folders `oem-aa-mod`, `cp-hud-mod` and `fuel-ending` in `/tmp/mnt/data_persist/` are deleted by name, but only while both SM configs are stock and the folder holds a `libpatch-*.so` or `fuel_ending_mmui.so` library.
- **Removes MZD Tweaks leftovers**: When no saved installation remains, orphaned payloads in `/tmp/mnt/data_persist/mzd-tweaks/`, the old GUI runtime files in `/tmp/mnt/data/integration/`, the old SSH/Touch folder `/tmp/mnt/resources/mzd-tweaks/` and an MZD Tweaks Opera developer hook are removed, but only while `sm.conf`, `sm_WCP.conf`, `stage_wifi.sh` and `start_normal_mode.sh` are stock, so nothing can still load or start them. When one of these files is not stock (for example changed by another mod, or a regional variant not yet in the catalog), the run restores what it can and then ends with **incomplete legacy cleanup** instead of success, naming the files; running it again does not help until those files are stock.
- **Verifies OEM backups on its own**: A built-in catalog of OEM checksums for `74.00.324`, `74.00.331`, `74.00.332`, and `74.00.333` covers the files other tweaks change (for example `sm.conf`, `stage_wifi.sh`, `start_normal_mode.sh`, `systemApp.js`), so backups are verified even when Restore System is the only tweak on the USB drive. A backup that does not match is not restored.
- **Recovers after a firmware reflash**: When `/jci` is already back to stock OEM (with no `.org` backups left), **Restore System** still resets intact saved packages in any state (`installed`, `failed`, `installing`, `uninstalling`, `restoring`, `prepared`) and cleans up verified shared GUI runtime/provider state (`/tmp/mnt/data_persist/mzd-tweaks/gui/`, the Opera hook in `/tmp/mnt/data/integration/` and the Factory Reset recovery line in `start_normal_mode.sh`) even if `/tmp/mnt/data/integration/` was wiped or partially removed.
- **Can be resumed**: If **All MZD Tweaks** stops after the saved installations were removed (for example a power loss), it records the remaining backups in `/tmp/mnt/data_persist/mzd-tweaks/restore-pending.tsv`, so running it again finds and removes them.
- **Keeps your data**: Mutable user data (`data/`, `gui-data/`, `config-owners/` and the settings they record) is retained, and corrupt/unverifiable package records remain protected for manual inspection.

> **Warning**: **All MZD Tweaks** and **Everything** restore whole files, so other changes to a restored file are reset as well. To remove only one specific tweak, use that tweak's **Uninstall** button instead. This is not a factory reset and does not erase personal settings or firmware.

## Installer logs

Archived files and action reports are saved on the USB drive under `reports/restore-system/run-.../`.

## Credits and license

- Authors: `@piotrmocko`, `@softwarecrash`
- License: [CC BY-NC-SA 4.0](../../../LICENSE) (non-commercial use only).
