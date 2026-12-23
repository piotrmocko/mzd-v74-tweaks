# 🚫 Disable Services

*Part of [All Tweaks](Tweaks) (System)* · Version **1.0.0** · Firmware **74.00.324 / 74.00.331 / 74.00.333**

Stops the services you select from starting. Further services will be added in future versions of this tweak.

## ✨ Settings

| Setting | Default | What it does |
| --- | --- | --- |
| **Disable Aha** | Off | Stops the Aha service and hides Aha Radio. The Wi-Fi, voice and vehicle-data start steps that waited for Aha now wait for the internet radio stage instead. |
| **Disable Pandora** | Off | Stops the Pandora services and hides Pandora. |
| **Disable Stitcher** | On | Stops the Stitcher services and hides Stitcher. |

Choose at least one service to disable; otherwise installation is refused with a message and nothing is written.

When both Aha and Stitcher are disabled, their shared offboard service is stopped too.

The choice is fixed after installation. To change it, uninstall and install again, then restart the CMU.

## ✅ Compatibility

- Firmware **74.00.324** (EU and NA), **74.00.331** (ADR) and **74.00.333** (ADR) with stock `sm.conf`, `sm_WCP.conf` and `systemApp.js`.
- **Region**: Not supported on **JP** region firmware: its service lists differ (no Pandora services; a different `stage_vr` line). More research is required; contributions are welcome.
- If another tool changed one of these files without the installer's own backup, uninstall that tool with its original installer, or run **Restore System** with **Everything, including other mods** first.
- The install is refused if the chosen edit would leave a service waiting for one that does not start (for example when another tool already stopped `stage_ir`).
- Other tweaks that edit the service start lists can be installed before or after this one.

## 💿 Installation and Removal

- **Install**: Select **Disable Services** in the MZD Tweaks installer, choose the services and select **Install**. Restart the CMU when prompted.
- **Uninstall**: Select **Uninstall** in the installer and restart the CMU. The files are restored exactly as they were before this tweak; edits of other tweaks are kept.
- **Restore System** with **All MZD Tweaks** or **Everything, including other mods** restores the files from the verified backups.
- If functions are missing after a restart (for example no Wi-Fi or voice control) but the screen and USB work, uninstall the tweak or run **Restore System**.

## 📂 Files and Diagnostics

- **Patched files**: `/jci/sm/sm.conf`, `/jci/sm/sm_WCP.conf` and `/jci/gui/apps/system/js/systemApp.js`
- **Action reports**: Saved on the USB drive under `reports/disable-services/<action>-<timestamp>-<unique>/`.

## 🙏 Credits and License

- Author: [@ScorpAL](https://github.com/ScorpAL)
- License: CC BY-NC-SA 4.0 (non-commercial use only).
