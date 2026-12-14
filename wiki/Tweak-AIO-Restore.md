# 🧹 AIO Restore

*Part of [All Tweaks](Tweaks) (Tools)* · Version **1.0.0** · Firmware **74.00.324**

Runs **MZD-AIO Tweaks** ([Trevelopment/MZD-AIO](https://github.com/Trevelopment/MZD-AIO)) **Full System Restore** inside **MZD Tweaks** on firmware `74.00.324` to revert legacy AIO `.org` backups and remove leftover AIO apps, CASDK, `userjs` hooks, scripts, and binaries—without needing the legacy desktop app.

## ✨ Features

- **Restores legacy AIO `.org` backups**: Restores both inline `.org` backups and AIO's secondary `v70+` backup location (`/tmp/mnt/resources/dev/org_files/`), archiving copies onto your USB drive under `reports/aio-restore/` first.
- **Removes legacy AIO apps, scripts & CASDK**: Deletes `_speedometer`, `_videoplayer`, `_aiotweaks`, `_androidauto`, `_mzdmeter`, `addon-common`/`addon-player`/`addon-speedometer`, AIO `userjs` files, `/jci/scripts/` helpers, `/tmp/mnt/data_persist/dev/` binaries, `/tmp/mnt/resources/aio`, `input_filter` in `/jci/sm/sm.conf`, `*.aio` color markers, `_skin_jci_bluedemo.zip`, and CASDK (`/jci/casdk`, `/jci/gui/apps/custom`, `/tmp/mnt/data_persist/storage`).
- **Re-enables touchscreen speed restrictions**: Re-enables stock touchscreen lockout via `/jci/scripts/set_lvds_speed_restriction_config.sh` and `/jci/scripts/set_speed_restriction_config.sh`.
- **Restores stock `74.00.324` EU fallback CSS & PNGs**: Uses `assets/config_org/` fallback files sourced from stock **`74.00.324A` EU (`cmu150_EU`)** firmware (`common.css`, `background.png`, album art frame icons, the 29 MZD-AIO-modified reverse-camera `SafetyText_*.png` images, and 71 parking sensor PNGs) while preserving files that already match verified `74.00.324` OEM MD5s.
- **`74.00.324` safety guards**:
  - Skips `v70_integrity_check` so `v70.00.100` fallback files are never copied onto `74.00.324`.
  - Preserves stock `74.00.324` `/jci/scripts/stage_wifi.sh` by restoring `stage_wifi.sh.org` if present or stripping only known AIO entries.
  - Refuses to run while MZD Tweaks packages are installed—uninstall them or run [Restore Originals](Tweak-Restore-Originals) first.

## ⚙️ Settings

- **Delete AIO .org backups after restore** (`delete_backups`, default `Off`): When enabled, deletes restored `.org` backups from the CMU after archiving copies to the USB report.

## ✅ Compatibility

> [!NOTE]
> **Custom color themes & remaining `.org` files:** Upstream MZD-AIO does not store `color-schemes/Red/jci.zip` in its GitHub repository. To restore Red color scheme PNGs, extract `Red/jci/` to `user/aio-restore/color-schemes/Red/jci/` on your USB drive before running, or re-flash `74.00.324` afterwards. MZD-AIO's Full Restore script also leaves `sm.conf.org`, `opera.ini.org`, and `fps.js.org` untouched; run [Restore Originals](Tweak-Restore-Originals) (or re-flash `74.00.324`) afterwards if you want stock `74.00.324` system files verified.

## 🚀 How to Run

1. Uninstall any installed **MZD Tweaks** packages first if any are present.
2. Select **Tools > AIO Restore**, review the confirmation prompt, and choose **Run**.
3. Wait for completion, then restart the CMU when exiting the installer.

## 📂 Files and Diagnostics

- **Archived `.org` backups & reports**: Saved on the USB drive under `reports/aio-restore/run-.../`.

## 🙏 Credits and License

- Upstream restore script logic: [Trevelopment/MZD-AIO](https://github.com/Trevelopment/MZD-AIO) (`00___fullRestore.sh`, commit `409c724ed860497b2a34f9367cb4a019287846ea`)
- Bundled CSS & PNG fallback assets (`assets/config_org/`): Stock Mazda Connect firmware **`74.00.324A` EU (`cmu150_EU`)**
- MZD Installer integration & `74.00.324` safety guards: [@piotrmocko](https://github.com/piotrmocko)
- License: GPL-3.0.
