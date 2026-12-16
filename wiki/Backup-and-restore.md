# 💾 Backup and Restore

Before modifying your Mazda Connect system, we strongly recommend creating a backup so you always have a clean copy of your car's files.

## 1. 💾 Create a Full `/jci` Backup (Recommended First Step)

1. Plug in your **MZD Tweaks** USB drive and tap **OK**.
2. Go to the **Tools** tab and select **Backup JCI** -> **Run**.
3. Keep vehicle power on (ACC) and leave the USB drive connected for **20 to 30 minutes** until the completion message appears.
4. Your verified backup is saved on the USB drive under `exports/backup-jci/` (completed folders end in `-complete`).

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
> - Not sure whether to use **Restore System**, an **upstream uninstaller**, or **re-flash `74.00.324` / `74.00.333`**? See [Compatibility & Firmware Update](Compatibility-and-Firmware-Update).

## 4. 🔄 Mazda Factory Reset

Mazda's **Settings → System → Factory Reset** only clears user data; it does not remove installed tweaks. MZD Tweaks keeps its saved installations and tweak files in `/tmp/mnt/data_persist/mzd-tweaks/`, which a Factory Reset does not erase. Tweaks with an **Applications** menu entry (games, DriveDash, Wallpaper Manager, MZD Tweaks and Android Auto settings) come back by themselves on the first start after a Factory Reset; no reinstall is needed. To remove tweaks, use their **Uninstall** buttons or **Restore System** as described above.
