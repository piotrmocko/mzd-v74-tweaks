# Restore originals

Restores internal file backups (`.org`, `.orig`, and scoped `.bak`, `.fuelend-orig`, and `.bak_precphud` files), removes `LD_PRELOAD` shim directories referenced by restored `sm.conf` / `sm_WCP.conf` files, and resets registered tweaks back to stock. Before restoring, it archives the current files, backups, and shim directories onto your USB drive.

## Features

- **Archives before restoring**: Saves current files, backups, saved packages and `LD_PRELOAD` shim directories to `reports/restore-originals/` on your USB drive first.
- **Cleans up shims and registered tweaks**: Reads `LD_PRELOAD` entries before restoring `sm.conf` / `sm_WCP.conf`, deletes verified shim directories after restoration, and removes backup files only after restoration and cleanup are verified.
- **Verifies OEM backups on its own**: A built-in catalog of OEM checksums for `74.00.324` and `74.00.333` covers the files other tweaks change (for example `sm.conf`, `stage_wifi.sh`, `start_normal_mode.sh`, `systemApp.js`), so backups are verified even when Restore originals is the only tweak on the USB drive. A backup that does not match is not restored.
- **Recovers after a firmware reflash**: When `/jci` is already back to stock OEM (with no `.org` backups left), **Restore originals** still resets intact saved packages in any state (`installed`, `failed`, `installing`, `uninstalling`, `restoring`, `prepared`) and cleans up verified shared GUI runtime/provider state (`/tmp/mnt/data_persist/mzd-tweaks/gui/`, the Opera hook in `/tmp/mnt/data/integration/` and the Factory Reset recovery line in `start_normal_mode.sh`) even if `/tmp/mnt/data/integration/` was wiped or partially removed. Mutable user data (`data/`, `gui-data/`, `config-owners/`, and declared configs) is retained, and corrupt/unverifiable package records remain protected for manual inspection.

> **Warning**: **All patches on affected files are removed**, including changes from other installers. To remove only one specific tweak, use that tweak's **Uninstall** button instead. This is not a factory reset and does not erase personal settings or firmware.

## Installer logs

Archived files and action reports are saved on the USB drive under `reports/restore-originals/run-.../`.

## Credits and license

- Authors: `@piotrmocko`, `@softwarecrash`
- License: [CC BY-NC-SA 4.0](../../../LICENSE) (non-commercial use only).
