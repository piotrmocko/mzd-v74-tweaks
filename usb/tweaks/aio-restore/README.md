# AIO Restore

Runs **MZD-AIO Tweaks** (`Trevelopment/MZD-AIO`) **Full System Restore** inside **MZD Installer** on firmware `74.00.324` to revert legacy AIO `.org` backups and remove leftover AIO apps, CASDK, `userjs` hooks, scripts, and binaries.

## Features

- **Restores legacy AIO `.org` backups**: Checks both inline `FILE.org` paths and AIO's secondary `v70+` backup directory (`/tmp/mnt/resources/dev/org_files/`), archiving copies to `reports/aio-restore/run-.../org_files/` on USB first.
- **Removes legacy AIO apps, scripts, and CASDK**: Cleans up `_speedometer`, `_videoplayer`, `_aiotweaks`, `_androidauto`, `_mzdmeter`, `addon-common`/`addon-player`/`addon-speedometer`, AIO `userjs` files, `/jci/scripts/` helpers, `/tmp/mnt/data_persist/dev/` binaries, `/tmp/mnt/resources/aio`, `input_filter` in `/jci/sm/sm.conf`, `*.aio` color markers, `_skin_jci_bluedemo.zip`, and CASDK (`/jci/casdk`, `/jci/gui/apps/custom`, `/tmp/mnt/data_persist/storage`).
- **Re-enables touchscreen speed restrictions**: Runs `/jci/scripts/set_lvds_speed_restriction_config.sh enable` and `/jci/scripts/set_speed_restriction_config.sh enable`.
- **Restores stock `74.00.324` EU fallback CSS and PNGs**: Uses `assets/config_org/` fallback files sourced from stock **`74.00.324A` EU (`cmu150_EU`)** firmware (`common.css` when `keyframes slide` is present, `background.png`, album art frame icons, the 29 MZD-AIO-modified reverse-camera `SafetyText_*.png` images, and 71 parking sensor PNGs) while preserving files that already match verified `74.00.324` OEM MD5s.
- **`74.00.324` safety guards**:
  - Skips `v70_integrity_check` so `v70.00.100` fallback files are never copied onto `74.00.324`.
  - Preserves stock `74.00.324` `/jci/scripts/stage_wifi.sh` by restoring `stage_wifi.sh.org` if present or stripping only known AIO lines instead of blanking the file.
  - Refuses to run while any MZD Tweaks packages are installed in `/tmp/mnt/data_persist/mzd-tweaks/installed`.
  - Never calls `jci-dialog` or triggers an automatic `reboot`; mount points and watchdog state are cleanly restored via MZD Installer.

## Settings

- **Delete AIO .org backups after restore** (`delete_backups`, default `false`): When enabled, deletes restored `.org` backups from the CMU after archiving copies into the USB report.

## Optional Red Color Scheme

`Trevelopment/MZD-AIO` does not bundle `color-schemes/Red/jci.zip` in its GitHub repository. If you previously installed a custom AIO color theme and want AIO Restore to copy stock Red PNGs, place the extracted `jci/` folder at `user/aio-restore/color-schemes/Red/jci/` on your USB drive before running, or re-flash firmware `74.00.324` afterwards.

> **Note**: MZD-AIO's `00___fullRestore.sh` does not restore `sm.conf.org`, `opera.ini.org`, or `fps.js.org`. After running **AIO Restore**, you can run **Tools > Restore originals** (or re-flash `74.00.324`) to restore any remaining `.org` files and verify stock `74.00.324` state.

## Installer logs

Archived `.org` backups and action reports are saved on the USB drive under `reports/aio-restore/run-.../`.

## Credits and license

- Upstream restore script logic: [Trevelopment/MZD-AIO](https://github.com/Trevelopment/MZD-AIO) (`00___fullRestore.sh`, commit `409c724ed860497b2a34f9367cb4a019287846ea`)
- Bundled CSS & PNG fallback assets (`assets/config_org/`): Stock Mazda Connect firmware **`74.00.324A` EU (`cmu150_EU`)**
- MZD Installer integration and `74.00.324` safety adaptations: `@piotrmocko`
- License: [GPL-3.0](LICENSE).
