# ⏫ Update All Tweaks

*Part of [All Tweaks](Tweaks) (Tools)* · Version **0.2.0** · Firmware **any**

Updates every installed tweak that has a newer version on your USB drive in one run and keeps your settings.

> [!NOTE]
> Experimental: this version has been tested only in a simulated environment, not in a car yet. An earlier version updated six tweaks in a Mazda 6 (2019) on firmware 74.00.324.

## ⚙️ Settings

- **Mode**: **Update** (default) updates the tweaks. **List only** shows what has a newer version and changes nothing.

## 🚀 How to Run

1. Copy the new version of MZD Installer to your USB drive, or download it in the car with [Update MZD Installer](Tweak-Update-MZD-Installer).
2. Park the car and keep the ignition on until the run finishes.
3. Select **Tools > Update All Tweaks**, choose the **Mode** and select **Run**.
4. Read the result. It lists every skipped tweak with the reason.
5. If something was updated, select **Exit**, then **Restart**.

## 📂 Notes

- Each tweak checks the firmware and its own requirements. A tweak that cannot be updated stays as it is, and the others are updated.
- Some tweaks cannot be updated in place, for example apps and menus that need newer shared menu files. They are uninstalled and installed again together, with their settings. This starts only if all of them pass the checks first.
- While one app or menu tweak is damaged, all app and menu tweaks are skipped, because they share files. Repair or uninstall that one first.
- Tweaks that are not on the USB drive stay installed. New tweaks are not installed.
- **If a run is interrupted**, do not restart the car. Open the installer again with the **same USB drive** and run Update All again: it installs the missing tweaks and restores their settings. Another USB drive does not have that list.
- **If the result says not to restart**, a tweak was left half changed. Keep the ignition on, run Update All again and follow its message. Keep the configuration when you are asked, or its settings are lost.
- The log of the last run is `exports/update-all/last-run.log` on the USB drive.

## 🙏 Credits and License

- Author: [@patrikguth](https://github.com/patrikguth)
- License: CC BY-NC-SA 4.0 (non-commercial use only).
