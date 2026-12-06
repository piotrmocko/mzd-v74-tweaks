# 🎨 MZD Tweaks

*Part of [All Tweaks](Tweaks) (Interface)* · Version **1.2.0** · Firmware **74.00.324**

Adds interface customization options directly inside **Applications > MZD Tweaks** on your car screen — including custom color themes, flat main menu layout, icon sizing and ordering, list behavior, status bar date, and notification controls. Changes apply immediately in memory without modifying stock system files.

## ✨ Features

- **Color theme**: Change the red accent color across menus, glows, sliders, buttons, and media controls (**Stock Red**, **Cobalt Blue**, **Emerald Green**, **Amber Orange**, **Neon Violet**, **Hot Pink**, **Titanium Silver**, **Sunset Gold**, **Electric Cyan**). Custom themes cover about **95% of UI elements**, leaving out the **backup camera and 360° view settings**, the **FM radio frequency dial**, and the **intro animation**.
- **Main menu layout & icons**: Switch between the stock curved arc and a flat bottom dock, loop past the first/last icon, toggle icon glow, resize icons (**Default**, **Small**, **Mini**), and reorder the 5 main menu icons.
- **List menu**: Loop from bottom to top in lists, mute list scroll beeps, and shorten scroll delay for faster commander knob scrolling.
- **Status bar & notifications**: Show the date below a smaller clock (`Thu 3`, `Dec 3`, or `12/03`), and toggle street name, AA/CP connection, Bluetooth connection, and USB reconnect notifications.
- **Entertainment menu order**: Reorder audio sources in the factory Entertainment menu.
- **Fuel ending time**: Adjust the [Fuel Consumption Ending Screen](Tweak-Fuel-Consumption-Ending) duration from 5 to 30 seconds (appears when v1.1.0+ of that tweak is installed).

## 📸 Screenshots

| MZD Tweaks Menu (Cobalt Blue) | Flat Main Menu (Neon Violet) |
| --- | --- |
| ![MZD Tweaks Cobalt Blue](images/mzd-tweaks/mzd-tweaks-theme-blue.png) | ![Flat Main Menu Neon Violet](images/mzd-tweaks/mzd-home-flat-purple.png) |

| Ellipse Glow (Emerald Green) | Flat No Glow (Amber Orange) |
| --- | --- |
| ![Ellipse Emerald Green](images/mzd-tweaks/mzd-home-ellipse-green.png) | ![Flat Amber Orange](images/mzd-tweaks/mzd-home-flat-orange-no-glow.png) |

| Settings (Amber Orange) | Media Player (Hot Pink) |
| --- | --- |
| ![Settings Amber Orange](images/mzd-tweaks/mzd-settings-theme-orange.png) | ![Media Hot Pink](images/mzd-tweaks/mzd-media-theme-pink.png) |

| Status Bar Date Options | Entertainment Menu Order |
| --- | --- |
| ![Status Bar Date Format](images/mzd-tweaks/mzd-tweaks-date-format.png) | ![Entertainment Menu Order](images/mzd-tweaks/mzd-tweaks-entertainment-order.png) |

| Custom Icon Order & Red Glow | Main Menu Settings |
| --- | --- |
| ![Custom Main Menu Order and Red Glow](images/mzd-tweaks/mzd-home-custom-order-red-glow.png) | ![Main Menu Settings](images/mzd-tweaks/mzd-tweaks-main-menu.png) |

| Icon Size Options | Icon Order Options |
| --- | --- |
| ![Main Menu Icon Sizes](images/mzd-tweaks/mzd-tweaks-icons-size.png) | ![Main Menu Icon Order](images/mzd-tweaks/mzd-tweaks-icons-order.png) |

| List Menu Options | Status Bar & Notifications |
| --- | --- |
| ![List Menu Options](images/mzd-tweaks/mzd-tweaks-list-menu.png) | ![Status Bar and Notification Options](images/mzd-tweaks/mzd-tweaks-status-bar.png) |

| Other Settings | |
| --- | --- |
| ![Other Settings](images/mzd-tweaks/mzd-tweaks-others.png) | |

## ⚙️ Settings

After installing and rebooting once, open **Applications > MZD Tweaks** on your Mazda screen. All changes take effect immediately and are saved automatically. There is no USB configuration file; all settings are managed in the car.

## 💿 Installation and Removal

- **Install**: Select **MZD Tweaks** in the MZD Tweaks installer and choose **Install**. Restart the CMU once to load the shared GUI runtime.
- **Uninstall**: Select **Uninstall** in the installer. Choose whether to keep or remove your saved settings when prompted.

## 📂 Files and Diagnostics

- **Saved settings**: `/tmp/mnt/data_persist/mzd-tweaks/data/mzd-tweaks/settings.js`
- **Action reports**: Saved on the USB drive under `reports/mzd-tweaks/<action>-<timestamp>-<unique>/`.

## 🙏 Credits and license

- Authors: [@piotrmocko](https://github.com/piotrmocko), [@patrikguth](https://github.com/patrikguth); based on [MZD-AIO](https://github.com/Trevelopment/MZD-AIO) concepts; v74 GUI integration: [@softwarecrash](https://github.com/softwarecrash)
- License: CC BY-NC-SA 4.0 (non-commercial use only).
