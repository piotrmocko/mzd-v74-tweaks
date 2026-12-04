# MZD Tweaks

MZD Tweaks version **1.2.0** for Mazda CMU **74.00.324**.

Adds interface customization options directly inside **Applications > MZD Tweaks** on your car screen — including custom color themes, flat main menu layout, icon sizing and ordering, list behavior, status bar date, and notification controls. Changes apply immediately in memory without modifying stock system files.

## Features

- **Color theme**: Change the red accent color across menus, glows, sliders, buttons, and media controls (Stock Red, Cobalt Blue, Emerald Green, Amber Orange, Neon Violet, Hot Pink, Titanium Silver, Sunset Gold, Electric Cyan).
- **Main menu layout & icons**: Switch between the stock curved arc and a flat bottom dock, loop past the first/last icon, toggle icon glow, resize icons (Default, Small, Mini), and reorder the 5 main menu icons.
- **List menu**: Loop from bottom to top in lists, mute list scroll beeps, and shorten scroll delay for faster commander knob scrolling.
- **Status bar & notifications**: Show the date below a smaller clock (`Thu 3`, `Dec 3`, or `12/03`), and toggle street name, AA/CP connection, Bluetooth connection, and USB reconnect notifications.
- **Entertainment menu order**: Reorder audio sources in the factory Entertainment menu.
- **Fuel ending time**: Adjust the [Fuel Consumption Ending Screen](../fuel-consumption-ending/README.md) duration from 5 to 30 seconds (appears when v1.1.0+ of that tweak is installed).

![MZD Tweaks menu with Cobalt Blue theme](../../../wiki/images/mzd-tweaks/mzd-tweaks-theme-blue.png)

![Flat main menu layout with Neon Violet theme](../../../wiki/images/mzd-tweaks/mzd-home-flat-purple.png)

![Status bar date format options](../../../wiki/images/mzd-tweaks/mzd-tweaks-date-format.png)

## Settings

After installing and rebooting once, open **Applications > MZD Tweaks** on your Mazda screen. All changes take effect immediately and are saved automatically. There is no USB configuration file; all settings are managed in the car.

## Installation and removal

- **Install**: Select **MZD Tweaks** in the MZD Tweaks installer and choose **Install**. Restart the CMU once to load the shared GUI runtime.
- **Uninstall**: Select **Uninstall** in the installer. Choose whether to keep or remove your saved settings when prompted.

## Installed files and diagnostics

- **Saved settings**: `/tmp/mnt/data_persist/mzd-tweaks/data/mzd-tweaks/settings.js`
- **Action reports**: Saved on the USB drive under `reports/mzd-tweaks/<action>-<timestamp>-<unique>/`.

## Credits and license

- Authors: `@piotrmocko`, `@patrikguth`; based on MZD-AIO concepts; v74 GUI integration: `@softwarecrash`
- License: [CC BY-NC-SA 4.0](../../../LICENSE) (non-commercial use only).
