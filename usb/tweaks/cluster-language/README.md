# Instrument Cluster and HUD Language

Changes the language sent to the instrument cluster and Head-Up Display (HUD) while keeping your main Mazda Connect screen language unchanged. Useful when your CMU language (for example Hungarian) hides street names on the HUD.

## Features

- **Independent cluster & HUD language**: Set the cluster/HUD to English (`en-uk`, `en-us`, `en-au`) or 20+ other languages without changing the main infotainment screen.
- **Unlocks HUD street names**: Choosing an English variant can restore missing HUD street names on languages that suppress them.

## Settings

Configured before installing (or via `user/cluster-language/settings.conf`). To change the language later, uninstall and reinstall with the new choice:

- **Cluster / HUD language**: Choose **Off** (use normal CMU language) or select a language (`en-uk`, `en-us`, `en-au`, `de`, `fr`, `es`, `it`, `pl`, `cs`, `sk`, `hu`, `nl`, `pt`, `ru`, `sv`, `da`, `fi`, `tr`, `uk`, `ja`, `ar`, `zh-cn`, `zh-tw`, etc.).
- **Custom language code** (`hud_display_code`): `0` uses the selected language above; `1`–`255` sends a custom numeric code.

> **Note**: On vehicles without a HUD (or with a combiner HUD), this setting still affects instrument cluster warning texts.

> **Blocked by another shim**: If an older AA Mod or standalone tool already loads `libpatch-svcjciblmsettings.so`, uninstall it with its original installer, or run **Tools > Restore System** with **Everything, including other mods** to remove it (this restores whole files, so other changes to them are reset too).

## Installer logs

Installer logs and action reports are saved on the USB drive under `reports/cluster-language/`.

## Credits and license

- Author: `@patrikguth`; launcher integration: `@softwarecrash`
- License: AGPL-3.0-or-later.
