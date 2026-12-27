# ♻️ Restore System

*Part of [All Tweaks](Tweaks) (Tools)* · Version **2.0.2** · Firmware **74.00.324 / 74.00.331 - 333**

Removes MZD Tweaks and returns changed system files to stock. Before changing anything, it archives the current files, backups, removed folders and saved installations onto your USB drive.

## 🎚️ What to remove

| Choice | What it does | What stays |
| --- | --- | --- |
| **Apps and menus only** | Uninstalls every MZD Tweak that adds an in-car app or settings menu (games, DriveDash, Wallpaper Manager, MZD Tweaks, Android Auto Mod) with its saved uninstaller, then removes shared GUI support of an older version that no saved tweak uses any more. Use it when the installer asks you to uninstall all GUI tweaks before a newer version. | All other MZD Tweaks and all other mods. Saved app data and settings (high scores, wallpapers, DriveDash settings) stay for a reinstall; other app data is archived on your USB drive first. |
| **All MZD Tweaks** (default) | Resets every MZD Tweaks installation: restores the files it changed from their verified `.org` backups, removes its libraries and leftover MZD Tweaks folders. Works after a firmware reflash too. | Backups, files and folders of other mods. Stops with a message, changing nothing, if another mod also loads a library through `sm.conf`. |
| **Everything, including other mods** | Also restores backups of other installers and deletes the library folders of upstream mods (`oem-aa-mod`, `cp-hud-mod`, `fuel-ending`). Use it to remove an upstream OEM AA Mod or CarPlay HUD Mod that blocks the Android Auto or CarPlay HUD tweak. | Nothing that has a backup; files without a backup cannot be restored. |

### 💾 What survives Restore System + reinstall

- **Kept (`All MZD Tweaks` and `Everything`):** Mutable app data and user content stored under `/tmp/mnt/data_persist/mzd-tweaks/data/` and `/tmp/mnt/data_persist/mzd-tweaks/gui-data/` (**DriveDash** preferences, **Wallpaper Manager** gallery, **MZD Tweaks** in-car settings, **Minesweeper** / **Snake** / **Tetris** saved state), settings previously kept via **Uninstall (keep settings)** (`config-owners/`), and vehicle settings (radio presets, Bluetooth pairings, navigation favorites, firmware).
- **Reset (archived to USB under `reports/restore-system/` first):** Install-time tweak choices (`settings.conf`, such as SSH Wi-Fi-on-start, boot animation selection, or touch speed restriction) — choose them again when reinstalling; and **Android Auto Mod**'s `libpatch.conf` (which lives inside `shims/android-auto/`) if Android Auto Mod was still installed when Restore System ran. To keep `libpatch.conf` across a restore, uninstall Android Auto Mod with **Uninstall (keep settings)** first, or copy it back from the USB archive (`reports/restore-system/run-.../shims/`).
- **Apps and menus only (`gui`):** Runs each GUI tweak's saved uninstaller with **keep settings**, so the app data and settings a tweak declares (**DriveDash** preferences, **Wallpaper Manager** gallery, **MZD Tweaks** in-car settings, game saved state) stay for a reinstall. App data of a GUI service tweak that declares no settings is archived to `reports/restore-system/run-.../gui-data/<id>/` on the USB drive (free space checked, verified and flushed) before its uninstaller runs. Non-GUI tweaks and their settings are not touched.

## ✨ Features

- **Broad backup recovery with priority order**: Restores backups using `.org` > `.orig` > `.bak` > `.fuelend-orig` > `.bak_precphud` precedence when multiple backups exist for the same file:
  - `.org` and `.orig`: Scanned across internal mounts. Catalogued targets are verified against their OEM MD5 for the active firmware (`74.00.324`, `74.00.331`, `74.00.332`, or `74.00.333`); uncatalogued files are restored as saved with a warning.
  - `.bak`: Catalog-verified only, scoped to CarPlay Wireless upstream targets (`/jci/scripts/get_board_type.sh`, `/usr/bin/autostart`, `/jci/sm/sm.conf`, `/jci/sm/sm_WCP.conf`).
  - `.fuelend-orig`: Catalog-verified only, scoped to `/jci/gui/apps/ecoenergy/controls/FuelConsumption/js/FuelConsumptionCtrl.js`, `/jci/gui/apps/ecoenergy/js/ecoenergyApp.js`, `/jci/sm/sm.conf`, and `/jci/sm/sm_WCP.conf`.
  - `.bak_precphud`: Catalog-verified only (lowest priority), scoped to `/jci/sm/sm.conf`, `/jci/sm/sm_WCP.conf`, and `/etc/devmgr_config_master.xml`.
- **OEM fingerprint catalog**: Validates known stock files against registered tweak manifests, animation/camera tables, and the built-in per-firmware catalog (`74.00.324` / `74.00.331` / `74.00.332` / `74.00.333`, covering MZD-AIO, Opera, UI, `.so` libraries, and system targets, and every target of the bundled tweaks with a single OEM fingerprint, such as `sm.conf`, `stage_wifi.sh`, `start_normal_mode.sh` and `systemApp.js`). Backups are therefore verified even when Restore System is the only tweak on the USB drive. Regional files list one fingerprint per firmware and region, taken from the EU, NA, JP, and ADR `74.00.324` images/backups and ADR `74.00.331` / `74.00.332` / `74.00.333` baselines (`devmgr_config_master.xml`: EU/ADR, NA, and JP variants; `sm.conf`, `sm_WCP.conf`, AAP attributes, and BDS configuration also differ in JP); region-specific NNG files are excluded.
- **Shim cleanup**: Reads active `LD_PRELOAD` entries before restoring `sm.conf` / `sm_WCP.conf`, then deletes the verified, no longer referenced folder of each library with all its files.
- **Upstream folders after a reflash** (**Everything**): A reflashed `sm.conf` loads nothing, so `oem-aa-mod`, `cp-hud-mod` and `fuel-ending` in `/tmp/mnt/data_persist/` are found by name. Each is deleted only while `sm.conf` and `sm_WCP.conf` are stock and it holds a `libpatch-*.so` or `fuel_ending_mmui.so` library; links and other folders stay.
- **MZD Tweaks leftovers** (**All MZD Tweaks** and **Everything**): When no saved installation remains, orphaned payloads in `/tmp/mnt/data_persist/mzd-tweaks/`, old GUI runtime files in `/tmp/mnt/data/integration/`, the old SSH/Touch folder `/tmp/mnt/resources/mzd-tweaks/` and an MZD Tweaks Opera developer hook are removed while `sm.conf`, `sm_WCP.conf`, `stage_wifi.sh` and `start_normal_mode.sh` are stock. Your data (`data/`, `gui-data/` and retained settings) stays. When one of these files is not stock (for example changed by another mod, or a regional variant not yet in the catalog), the run restores what it can and then ends with **incomplete legacy cleanup** instead of success, naming the files; running it again does not help until those files are stock (the System check then says what to do).
- **Archives before restoring**: Saves current files, backups, and `LD_PRELOAD` shim directories to `reports/restore-system/` on your USB drive first. Each removed folder is read back from the USB, compared with the original entry by entry and flushed before the original is deleted; on any mismatch the original stays.
- **Can be resumed**: If **All MZD Tweaks** stops after the saved installations were removed (for example a power loss), it records the remaining backups and library folders in `/tmp/mnt/data_persist/mzd-tweaks/restore-pending.tsv`, so running it again finds and removes them. If that file cannot be saved, the run stops before it forgets anything. The file is deleted once everything in it is cleaned up. Anything that is still pending, for example a library folder that `sm.conf` still loads, stays in the file for the next run, and the result message says so.
- **Cleans up registered tweaks and backups**: Runs reset hooks for registered tweaks and removes internal backup files only after restoration, hook cleanup, and shim cleanup are verified.

## ✅ Compatibility

> [!WARNING]
> **All MZD Tweaks** and **Everything** restore whole files, so other changes to a restored file are reset as well; **Everything** also removes changes from other installers (such as MZD-AIO, CarPlay HUD/Wireless, Fuel shims, or standalone AA Mods). To remove only one specific tweak, use that tweak's **Uninstall** button instead. This is not a factory reset and does not erase personal settings or firmware.

- Unknown `.org` / `.orig` backups without a catalogued OEM fingerprint cannot be authenticated as factory originals; they are restored as saved and flagged with a warning in the report.

## 🚀 How to Run

- Select **Tools > Restore System**, choose **What to remove**, select **Run**, read the confirmation (it repeats your choice) and choose **Continue**. Restart the CMU when prompted.

![Restore System page with What to remove set to All MZD Tweaks](images/installer/restore-system-details.png)

![Restore System confirmation listing the scope choices](images/installer/restore-system-confirmation.png)

## 📂 Files and Diagnostics

- **Archived files, shims & reports**: Saved on the USB drive under `reports/restore-system/run-.../`.

## 🙏 Credits and License

- Authors: [@piotrmocko](https://github.com/piotrmocko) (original script), [@softwarecrash](https://github.com/softwarecrash) (launcher integration)
- License: CC BY-NC-SA 4.0 (non-commercial use only).
