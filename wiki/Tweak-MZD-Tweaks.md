# 🎨 MZD Tweaks

*Part of [All Tweaks](Tweaks) (Interface)* · Version **1.4.0** · Firmware **74.00.324 / 74.00.331 - 333**

Adds interface customization options directly inside **Applications > MZD Tweaks** on your car screen — including custom color themes, flat and vertical main menu layouts, icon sizing and ordering, list behavior, status bar date, and notification controls. Changes apply immediately in memory without modifying stock system files.

## ✨ Features

### 🎨 Theme
- **Theme**: Change the red accent color across menus, glows, sliders, buttons, and media controls (**Stock Red (default)**, **Soul Red**, **Cobalt Blue**, **Emerald Green**, **Amber Orange**, **Amethyst Purple**, **Hot Pink**, **Titanium Silver**, **Sunset Gold**, **Electric Cyan**). Custom themes cover about **95% of UI elements**, leaving out the **tabs and sliders of the backup camera and 360° view settings**, the **FM radio frequency dial**, and the **intro animation** (on factory 7-inch and 8-inch screens, pair with [Boot Animation](Tweak-Boot-Animation) to replace the stock red-coins transition with a neutral fading Mazda logo). Custom themes do not change the stock navigation app, which is standalone software.
- **Icons package**: **Original** (default) keeps the factory icons. **Modern solid** (filled icons) and **Modern light** (outline icons) replace the status bar icons: the Home button, the section icon shown next to the screen title, and the battery, phone signal and Bluetooth indicators. Battery, phone signal and Bluetooth look the same in both.

### 🏠 Main Menu
- **Main menu layout**: Choose how the 5 main menu icons are placed: **Curve (default)** is the stock curved arc, **Flat** is a flat bottom dock, and **Vertical** is a list on the left with the name beside each icon and the selected row enlarged, similar to Mazda Connect Gen 2. **Vertical** has one icon size of its own. There, tilting the knob up or down moves through the list, and tilting it left or right moves to the Android Auto / Apple CarPlay button in the status bar and back while a phone is connected; turning the knob works the same in every layout.
- **Main menu icons glow**: Toggle the colored glow highlight behind the 5 main menu icons.
- **Main menu icons style**: Set the look of the 5 main menu icons (**Original**, **Line**, **Solid**, **Tile**, or **Minimal**). The **Icons package** decides which symbols the styles show: filled, outlined or, with the original package, the factory section icons of the status bar. The factory has no gauge symbol, so the one for **Settings opens** is drawn to match them. The modern styles follow the selected color theme, layout, size, and order.
- **Main menu icons size**: Resize the 5 main menu icons between **Default** (100%), **Small** (80%), and **Mini** (60%). Not available in the **Vertical** layout, which keeps the chosen size for the other layouts.
- **Main menu icons order**: Reorder the 5 main menu icons (**Applications**, **Entertainment**, **Communication**, **Navigation**, **Settings**) by pressing and rotating the commander knob.
- **Main menu loop**: Wrap around from the last main menu icon back to the first (and vice versa) when rotating the commander knob.
- **Communication opens AA/CP phone**: Open the Android Auto or Apple CarPlay phone/contacts screen instead of the factory Communication menu when AA/CP is connected (same as the steering wheel pick-up switch).
- **Navigation opens AA/CP maps**: Open Android Auto navigation or Apple CarPlay Maps instead of the factory Navigation screen when AA/CP is connected.
- **Entertainment opens first source**: Open and start playing the first available source in the Entertainment list (respecting custom order) when AA/CP is playing or no audio source is active; open the currently playing source when another source is active.
- **Settings opens**: Choose what the Settings icon of the main menu opens: **Settings (default)**, **Vehicle Monitor (Fuel Economy)** or **DriveDash**. With one of the last two, the icon becomes a gauge named **Vehicle** or **DriveDash**, Settings moves to the end of **Applications**, and BACK from the opened screen returns to **Applications**. The gauge follows the color theme, icons package, icon style, layout, size, and order. The icon stays the factory Settings icon until the car reports that Fuel Economy Monitor is available, and always in cars that do not have it; the setting then says **Not available, opens Settings**. **DriveDash** requires [DriveDash](Tweak-DriveDash); if you uninstall it later, the choice is kept and the icon opens Settings again.

### 📋 List Menu
- **List menu loop**: Wrap around from the bottom of a list to the top (and vice versa) when scrolling.
- **List menu beep**: Disables the beep sound when holding a tilted commander knob while scrolling through lists.
- **List menu shorter delay**: Reduce the input delay for faster commander knob scrolling through long lists.

### 🕒 Status Bar
- **Date in status bar**: Display the date below a smaller clock in the status bar (**Off**, weekday + day such as `Thu 3`, month + day such as `Dec 3`, or numeric `12/03`).
- **Current street notification**: Toggle the status bar banner showing the current street name.
- **AA/CP connection notification**: Toggle the status bar notification when Android Auto or Apple CarPlay connects.
- **Bluetooth connection notification**: Toggle the status bar notification when a Bluetooth device connects or imports contacts.
- **USB reconnect notification**: When on (default), keeps the factory "Reconnecting USB device to resume" message at startup, and the USB screen opens once the device connects. When off, skips this message and its failure message for USB audio and Android Auto and shows the main menu instead; playback still resumes in the background.
- **SD card notification**: Toggle the status bar notification when the navigation SD card is inserted.

### 🔧 Others
- **Entertainment menu order**: Reorder audio sources in the factory Entertainment menu.
- **Sharper text**: Add a thin dark shadow under all text and brighten the grey second lines and details in lists, so text stands out from the background.
- **Fuel ending time (s)**: Adjust the [Fuel Consumption Ending Screen](Tweak-Fuel-Consumption-Ending) duration from **5 to 30 seconds** (appears when that tweak is installed).

### Always active (no setting)
- **Sharper main menu icons**: Shows the factory icons that are not selected in a sharpened version, in every color theme. The modern icon styles have their own images.
- **Hide empty album art frame**: Automatically hides the empty 146×146 px border square on Now Playing screens when no artwork is available (for example EU/analog FM Radio, AM Radio, or tracks without cover art). Real album art keeps its factory border.

## 📸 Screenshots

| MZD Tweaks Menu (Cobalt Blue) | Flat Main Menu (Neon Violet) |
| --- | --- |
| ![MZD Tweaks Cobalt Blue](images/mzd-tweaks/mzd-tweaks-theme-blue.png) | ![Flat Main Menu Neon Violet](images/mzd-tweaks/mzd-home-flat-purple.png) |

| Curve Glow (Emerald Green) | Flat No Glow (Amber Orange) |
| --- | --- |
| ![Curve Emerald Green](images/mzd-tweaks/mzd-home-ellipse-green.png) | ![Flat Amber Orange](images/mzd-tweaks/mzd-home-flat-orange-no-glow.png) |

| Vertical Main Menu (Soul Red) | |
| --- | --- |
| ![Vertical Main Menu Soul Red](images/mzd-tweaks/mzd-home-vertical-soul-red.png) | |

| Settings (Amber Orange) | Media Player (Hot Pink) |
| --- | --- |
| ![Settings Amber Orange](images/mzd-tweaks/mzd-settings-theme-orange.png) | ![Media Hot Pink](images/mzd-tweaks/mzd-media-theme-pink.png) |

| Line Icons (Stock Red) | Solid Icons, Flat (Emerald Green) |
| --- | --- |
| ![Line icon set](images/mzd-tweaks/mzd-home-icons-line-red.png) | ![Solid icon set](images/mzd-tweaks/mzd-home-icons-solid-green-flat.png) |

| Tile Icons (Amber Orange) | Minimal Icons, Flat No Glow (Sunset Gold) |
| --- | --- |
| ![Tile icon set](images/mzd-tweaks/mzd-home-icons-tile-orange.png) | ![Minimal icon set](images/mzd-tweaks/mzd-home-icons-minimal-gold-flat.png) |

| Icons Package: Original | Icons Package: Modern Solid | Icons Package: Modern Light |
| --- | --- | --- |
| ![Factory status bar icons](images/mzd-tweaks/mzd-icons-package-default.png) | ![Modern solid status bar icons](images/mzd-tweaks/mzd-icons-package-solid.png) | ![Modern light status bar icons](images/mzd-tweaks/mzd-icons-package-light.png) |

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

## ✅ Languages

**Multi-language:** Automatically follows your car's Mazda Connect language across all **41 supported languages** (see [Supported Languages](Tweaks)).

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
