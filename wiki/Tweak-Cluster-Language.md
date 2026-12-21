# 🌐 Instrument Cluster and HUD Language

*Part of [All Tweaks](Tweaks) (System)* · Version **1.0.0** · Firmware **74.00.324 / 74.00.331 / 74.00.333**

Changes the language sent to the instrument cluster and Head-Up Display (HUD) while keeping your main Mazda Connect screen language unchanged. Useful when your CMU language (for example Hungarian) hides street names on the HUD.

## ✨ Features

- **Independent cluster & HUD language**: Set the cluster/HUD to English (UK, US, AU) or 20+ other languages without changing the main infotainment screen.
- **Unlocks HUD street names**: Choosing an English variant can restore missing HUD street names on languages that suppress them.

![Hungarian MZD Connect with forced English cluster to display street names on HUD](images/hud/cluster-language-en-cmu-hungarian.jpg)

*Example: Hungarian MZD Connect infotainment screen with forced English instrument cluster & HUD language so the Active Driving Display (HUD) can show street names.*

## ⚙️ Settings

Configurable in the MZD Tweaks installer or via `user/cluster-language/settings.conf`:

- **Cluster / HUD language**: Choose **Off** (use normal CMU language) or select a language (`en-uk`, `en-us`, `en-au`, `de`, `fr`, `es`, `it`, `pl`, `cs`, `sk`, `hu`, `nl`, `pt`, `ru`, `sv`, `da`, `fi`, `tr`, `uk`, `ja`, `ar`, `zh-cn`, `zh-tw`, etc.).
- **Custom language code** (`hud_display_code`): `0` uses the selected language above; `1`–`255` sends a custom numeric code.

To change the language later, uninstall and install again with the new choice.

## ✅ Compatibility

- Works on Mazda vehicles running firmware **74.00.324 / 74.00.331 / 74.00.333**.
- Vehicles without a HUD (or with a combiner HUD) show a warning, as the setting also affects instrument cluster warning texts.

## 💿 Installation and Removal

- **Install**: Select **Instrument Cluster and HUD Language** in the MZD Tweaks installer, choose your language, and select **Install**. Restart the CMU when prompted.
- **Uninstall**: Select **Uninstall** in the installer and restart the CMU.

## 📂 Files and Diagnostics

- **Payload**: `/tmp/mnt/data_persist/mzd-tweaks/shims/cluster-language/libpatch-svcjciblmsettings.so` and `libpatch.conf` (do not edit manually)
- **Modified configs**: `/jci/sm/sm.conf`, `/jci/sm/sm_WCP.conf`
- **Action reports**: Saved on the USB drive under `reports/cluster-language/<action>-<timestamp>-<unique>/`.

## 🙏 Credits and License

- Author: [@patrikguth](https://github.com/patrikguth); launcher integration: [@softwarecrash](https://github.com/softwarecrash)
- Source: `src/mazda/patches/libpatch-svcjciblmsettings/`
- License: AGPL-3.0-or-later.
