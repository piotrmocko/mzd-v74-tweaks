# MZD Tweaks

Adds interface customization options directly inside **Applications > MZD Tweaks** on your car screen. All changes apply immediately in memory without modifying stock system files and are saved automatically to `/tmp/mnt/data_persist/mzd-tweaks/data/mzd-tweaks/settings.js`.

## Features

### Theme
- **Theme**: Changes the red accent color across menus, glows, sliders, buttons, and media controls (**Stock Red**, **Soul Red**, **Cobalt Blue**, **Emerald Green**, **Amber Orange**, **Amethyst Purple**, **Hot Pink**, **Titanium Silver**, **Sunset Gold**, **Electric Cyan**). Covers ~95% of the UI (excludes backup camera/360° settings, FM frequency dial, and intro animation). Custom themes do not change the stock navigation app, which is standalone software. **Soul Red** is a CSS red like the other colors that keeps the factory back button and scrollbar; **Stock Red** leaves the factory graphics untouched.
- **Icons package**: **Original** keeps the factory icons. **Modern** replaces the 5 main menu icons and the status bar icons: the Home button, the section icon shown next to the screen title, and the battery, phone signal and Bluetooth indicators.

### Main menu
- **Main menu flat layout**: Switches the 5 main menu icons between the stock curved ellipse arc and a flat bottom dock.
- **Main menu loop**: Wraps selection from the last main menu icon back to the first (and vice versa) when rotating the commander knob.
- **Main menu icons glow**: Toggles the colored glow highlight behind the 5 main menu icons.
- **Main menu icons size**: Resizes the 5 main menu icons between **Default** (100%), **Small** (80%), and **Mini** (60%).
- **Main menu icons style**: Sets the look of the 5 main menu icons (**Line**, **Solid**, **Tile**, or **Minimal**) while **Icons package** is **Modern**; it follows the selected color theme, layout, size, and order. The shapes are drawn with CSS on the factory icon elements and only the glyphs are images.
- **Main menu icons order**: Lets you reorder the 5 main menu icons (**Applications**, **Entertainment**, **Communication**, **Navigation**, **Settings**) by pressing and rotating the commander knob.
- **Communication opens AA/CP phone**: Opens the Android Auto or Apple CarPlay phone/contacts screen instead of the factory Communication menu when AA/CP is connected (same as the steering wheel pick-up switch).
- **Navigation opens AA/CP maps**: Opens Android Auto navigation or Apple CarPlay Maps instead of the factory Navigation screen when AA/CP is connected.
- **Entertainment opens first source**: Opens and starts playing the first available source in the Entertainment list (respecting custom order) when AA/CP is playing or no audio source is active; opens the currently playing source when another source is active.

### List menu
- **List menu loop**: Wraps selection from the bottom of a list back to the top (and vice versa) when scrolling.
- **List menu beep**: Disables the beep sound when holding a tilted commander knob while scrolling through lists.
- **List menu shorter delay**: Reduces the input delay for faster commander knob scrolling through long lists.

### Status bar
- **Date in status bar**: Shows the date below a smaller clock in the status bar (**Off**, weekday + day like `Thu 3`, month + day like `Dec 3`, or numeric `12/03`).
- **Current street notification**: Toggles the status bar notification showing the current street name.
- **AA/CP connection notification**: Toggles the status bar notification when Android Auto or Apple CarPlay connects.
- **Bluetooth connection notification**: Toggles the status bar notification when a Bluetooth device connects or imports contacts.
- **USB reconnect notification**: Toggles the status bar notification when a USB device reconnects.

### Others
- **Entertainment menu order**: Lets you reorder audio sources in the factory Entertainment menu.
- **Sharper text**: Adds a thin dark shadow under all text and brightens the grey second lines and details in lists (#c8c8c8 to #e8e8ee), so text stands out from the background. Focused, pressed and disabled rows keep their colors.
- **Fuel ending time (s)**: Adjusts the **Fuel Consumption Ending Screen** display duration from **5 to 30 seconds** (visible when Fuel Consumption Ending Screen is installed).

## Installer logs

Installer logs and action reports are saved on the USB drive under `reports/mzd-tweaks/`.

## Credits and license

- Authors: `@piotrmocko`, `@patrikguth`, `@softwarecrash` (based on MZD-AIO concepts)
- License: [CC BY-NC-SA 4.0](../../../LICENSE) (non-commercial use only).
