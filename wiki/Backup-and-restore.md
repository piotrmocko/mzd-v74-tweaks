# 💾 Backup and Restore

Before modifying your Mazda Connect system, we strongly recommend creating a backup so you always have a clean copy of your car's files.

## 1. 💾 Create a `/jci` and `/etc` Backup (Recommended First Step)

1. Plug in your **MZD Tweaks** USB drive and tap **OK**.
2. Go to the **Tools** tab and select **Backup System** -> **Run**.
3. Keep vehicle power on (ACC) and leave the USB drive connected for **20 to 30 minutes** until the completion message appears.
4. Your verified backup is saved on the USB drive under `exports/backup-cmu/` (completed folders end in `-complete`) as `jci.zip` and `etc.zip`.

> [!NOTE]
> Make sure your USB drive has at least **170 MB** of free space.

## 2. 🗑️ Uninstalling a Single Tweak

To remove just one tweak without affecting others:
1. Plug in your **MZD Tweaks** USB drive.
2. Open the tweak you want to remove and select **Uninstall**.
3. Restart the CMU when prompted.

## 3. ♻️ Restoring All Modified Files to Stock

If you want to remove **all** registered tweaks and restore internal `.org` backups across affected files:
1. Go to the **Tools** tab and select **Restore System**.
2. Choose **What to remove** (**All MZD Tweaks** is the default), read the warning carefully, then select **Run**.
3. Current files and backups are archived onto your USB drive under `reports/restore-system/` before the stock files are restored.
4. Restart the CMU when prompted.

> [!WARNING]
> **Restore System** asks **What to remove**: **Apps and menus only**, **All MZD Tweaks** (default; other mods stay) or **Everything, including other mods** (also changes from other installers that created a backup, and upstream folders such as `oem-aa-mod`). The last two restore whole files. It is not a factory reset and does not erase your personal radio presets, Bluetooth pairings, or firmware version.
> - **Tweak settings & data:** App data in `/tmp/mnt/data_persist/mzd-tweaks/data/` and `gui-data/` (such as Wallpaper Manager gallery, DriveDash preferences, MZD Tweaks settings, and game state) survives **All MZD Tweaks** / **Everything** + reinstall, while install-time options and an installed Android Auto Mod's `libpatch.conf` are archived to USB and reset. See [Restore System — What survives Restore System + reinstall](Tweak-Restore-System#-what-survives-restore-system--reinstall) for details.
> - Not sure whether to use **Restore System**, an **upstream uninstaller**, or **re-flash `74.00.324` / `74.00.333`**? See [Compatibility & Firmware Update](Compatibility-and-Firmware-Update).

## 4. 🔄 Mazda Factory Reset

Mazda's **Settings → System → Factory Reset** only clears user data (`/data`). It does not remove installed tweaks, and it does not reset their configuration, as long as the tweaks were installed with this MZD Tweaks version.

- **Tweaks keep working.** Patches in `/jci` are not touched by a Factory Reset.
- **Settings are kept.** Each tweak's saved settings and the MZD Tweaks GUI data are stored in `/tmp/mnt/data_persist/mzd-tweaks/`, which a Factory Reset does not erase.
- **The developer hook is recreated.** The Opera developer hook lives in `/data`, which a Factory Reset wipes. MZD Tweaks restores it on the first start after the reset. Tweaks with an **Applications** menu entry (games, DriveDash, Wallpaper Manager, MZD Tweaks and Android Auto settings) come back by themselves; no reinstall is needed.

To remove tweaks, use their **Uninstall** buttons or **Tools > Restore System** as described above. A Factory Reset is not a way to remove them.
