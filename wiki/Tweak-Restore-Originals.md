# ♻️ Restore Originals

*Part of [All Tweaks](Tweaks) (Tools)* · Version **1.1.0** · Firmware **74.00.324 / 74.00.333**

Restores internal file backups (`.org`, `.orig`, and scoped `.bak`, `.fuelend-orig`, and `.bak_precphud` files), removes `LD_PRELOAD` shim directories referenced by restored `sm.conf` / `sm_WCP.conf` files, and resets registered tweaks back to stock. Before restoring, it archives the current files, backups, and shim directories onto your USB drive.

## ✨ Features

- **Broad backup recovery with priority order**: Restores backups using `.org` > `.orig` > `.bak` > `.fuelend-orig` > `.bak_precphud` precedence when multiple backups exist for the same file:
  - `.org` and `.orig`: Scanned across internal mounts. Catalogued targets are verified against their OEM MD5 for the active firmware (`74.00.324` or `74.00.333`); uncatalogued files are restored as saved with a warning.
  - `.bak`: Catalog-verified only, scoped to CarPlay Wireless upstream targets (`/jci/scripts/get_board_type.sh`, `/usr/bin/autostart`, `/jci/sm/sm.conf`, `/jci/sm/sm_WCP.conf`).
  - `.fuelend-orig`: Catalog-verified only, scoped to `/jci/gui/apps/ecoenergy/controls/FuelConsumption/js/FuelConsumptionCtrl.js`, `/jci/gui/apps/ecoenergy/js/ecoenergyApp.js`, `/jci/sm/sm.conf`, and `/jci/sm/sm_WCP.conf`.
  - `.bak_precphud`: Catalog-verified only (lowest priority), scoped to `/jci/sm/sm.conf`, `/jci/sm/sm_WCP.conf`, and `/etc/devmgr_config_master.xml`.
- **OEM fingerprint catalog**: Validates known stock files against registered tweak manifests, animation/camera tables, and the built-in 54-file per-firmware catalog (`74.00.324` / `74.00.333`, covering MZD-AIO, Opera, UI and system targets, and every target of the bundled tweaks with a single OEM fingerprint, such as `sm.conf`, `stage_wifi.sh`, `start_normal_mode.sh` and `systemApp.js`). Backups are therefore verified even when Restore originals is the only tweak on the USB drive. Regional files list one fingerprint per firmware and region, taken from the EU and NA `74.00.324` and ADR `74.00.333` images (`devmgr_config_master.xml`: EU/ADR and NA variants; `vehsettingsApp.js`: one per firmware); region-specific NNG files are excluded.
- **Shim cleanup**: Reads active `LD_PRELOAD` entries before restoring `sm.conf` / `sm_WCP.conf`, then deletes verified unreferenced shim directories after restoration.
- **Archives before restoring**: Saves current files, backups, and `LD_PRELOAD` shim directories to `reports/restore-originals/` on your USB drive first.
- **Cleans up registered tweaks and backups**: Runs reset hooks for registered tweaks and removes internal backup files only after restoration, hook cleanup, and shim cleanup are verified.

## ✅ Compatibility

> [!WARNING]
> **All patches on affected files are removed**, including changes from other installers (such as MZD-AIO, CarPlay HUD/Wireless, Fuel shims, or standalone AA Mods). To remove only one specific tweak, use that tweak's **Uninstall** button instead. This is not a factory reset and does not erase personal settings or firmware.

- Unknown `.org` / `.orig` backups without a catalogued OEM fingerprint cannot be authenticated as factory originals; they are restored as saved and flagged with a warning in the report.

## 🚀 How to Run

- Select **Tools > Restore originals**, read the confirmation carefully, and choose **Run** only if you want to reset modified files, shims, and registered tweaks back to stock. Restart the CMU when prompted.

## 📂 Files and Diagnostics

- **Archived files, shims & reports**: Saved on the USB drive under `reports/restore-originals/run-.../`.

## 🙏 Credits and License

- Authors: [@piotrmocko](https://github.com/piotrmocko) (original script), [@softwarecrash](https://github.com/softwarecrash) (launcher integration)
- License: CC BY-NC-SA 4.0 (non-commercial use only).
