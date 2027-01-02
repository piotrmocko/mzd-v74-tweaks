# MZD Tweaks

Adds interface customization options directly inside **Applications > MZD Tweaks** on your car screen. All changes apply immediately in memory without modifying stock system files and are saved automatically to `/tmp/mnt/data_persist/mzd-tweaks/data/mzd-tweaks/settings.js`.

## Features

### Theme
- **Theme**: Changes the red accent color across menus, glows, sliders, buttons, and media controls (**Stock Red**, **Soul Red**, **Cobalt Blue**, **Emerald Green**, **Amber Orange**, **Amethyst Purple**, **Hot Pink**, **Titanium Silver**, **Sunset Gold**, **Electric Cyan**). Covers ~95% of the UI (excludes the tabs and sliders of the backup camera/360° settings, FM frequency dial, and intro animation). Custom themes do not change the stock navigation app, which is standalone software. **Soul Red** is a CSS red like the other colors that keeps the factory back button and scrollbar; **Stock Red** leaves the factory graphics untouched.
- **Icons package**: **Original** (default) keeps the factory icons. **Modern solid** (filled icons) and **Modern light** (outline icons) replace the status bar icons: the Home button, the section icon shown next to the screen title, and the battery, phone signal and Bluetooth indicators. Battery, phone signal and Bluetooth look the same in both.

### Main menu
- **Main menu layout**: Sets how the 5 main menu icons are placed: **Curve (default)** is the stock curved arc, **Flat** is a flat bottom dock, and **Vertical** is a list on the left with the name beside each icon and the selected row enlarged, similar to Mazda Connect Gen 2. **Vertical** has one icon size of its own. There, tilting the knob up or down moves through the list, and tilting it left or right moves to the Android Auto / Apple CarPlay button in the status bar and back while a phone is connected; turning the knob works the same in every layout.
- **Main menu icons glow**: Toggles the colored glow highlight behind the 5 main menu icons.
- **Main menu icons style**: Sets the look of the 5 main menu icons (**Original**, **Line**, **Solid**, **Tile**, or **Minimal**). The **Icons package** decides which symbols the styles show: filled, outlined or, with the original package, the factory section icons of the status bar. The factory has no gauge symbol, so the one for **Settings opens** is drawn to match them. The modern styles follow the selected color theme, layout, size, and order. The shapes and the glyphs are images on the factory icon elements; only the underline of **Minimal** is drawn with CSS.
- **Main menu icons size**: Resizes the 5 main menu icons between **Default** (100%), **Small** (80%), and **Mini** (60%). Not available in the **Vertical** layout, which keeps the chosen size for the other layouts.
- **Main menu icons order**: Lets you reorder the 5 main menu icons (**Applications**, **Entertainment**, **Communication**, **Navigation**, **Settings**) by pressing and rotating the commander knob.
- **Main menu loop**: Wraps selection from the last main menu icon back to the first (and vice versa) when rotating the commander knob.
- **Communication opens AA/CP phone**: Opens the Android Auto or Apple CarPlay phone/contacts screen instead of the factory Communication menu when AA/CP is connected (same as the steering wheel pick-up switch).
- **Navigation opens AA/CP maps**: Opens Android Auto navigation or Apple CarPlay Maps instead of the factory Navigation screen when AA/CP is connected.
- **Entertainment opens first source**: Opens and starts playing the first available source in the Entertainment list (respecting custom order) when AA/CP is playing or no audio source is active; opens the currently playing source when another source is active.
- **Settings opens**: Sets what the Settings icon of the main menu opens: **Settings (default)**, **Vehicle Monitor (Fuel Economy)** or **DriveDash**. With one of the last two, the icon becomes a gauge named **Vehicle** or **DriveDash**, Settings moves to the end of **Applications**, and BACK from the opened screen returns to **Applications**. The gauge follows the color theme, icons package, icon style, layout, size, and order. The icon stays the factory Settings icon until the car reports that Fuel Economy Monitor is available, and always in cars that do not have it; the setting then says **Not available, opens Settings**. **DriveDash** requires [DriveDash](../drivedash/README.md); if you uninstall it later, the choice is kept and the icon opens Settings again.

### List menu
- **List menu loop**: Wraps selection from the bottom of a list back to the top (and vice versa) when scrolling.
- **List menu beep**: Disables the beep sound when holding a tilted commander knob while scrolling through lists.
- **List menu shorter delay**: Reduces the input delay for faster commander knob scrolling through long lists.

### Status bar
- **Date in status bar**: Shows the date below a smaller clock in the status bar (**Off**, weekday + day like `Thu 3`, month + day like `Dec 3`, or numeric `12/03`).
- **Current street notification**: Toggles the status bar notification showing the current street name.
- **AA/CP connection notification**: Toggles the status bar notification when Android Auto or Apple CarPlay connects.
- **Bluetooth connection notification**: Toggles the status bar notification when a Bluetooth device connects or imports contacts.
- **USB reconnect notification**: When on (default), keeps the factory "Reconnecting USB device to resume" message at startup, and the USB screen opens once the device connects. When off, skips this message and its failure message for USB audio and Android Auto and shows the main menu instead; playback still resumes in the background.
- **SD card notification**: Toggles the status bar notification when the navigation SD card is inserted.

### Others
- **Entertainment menu order**: Lets you reorder audio sources in the factory Entertainment menu.
- **Sharper text**: Adds a thin dark shadow under all text and brightens the grey second lines and details in lists (#c8c8c8 to #e8e8ee), so text stands out from the background. Focused, pressed and disabled rows keep their colors.
- **Fuel ending time (s)**: Adjusts the **Fuel Consumption Ending Screen** display duration from **5 to 30 seconds** (visible when Fuel Consumption Ending Screen is installed).

### Always active (no setting)
- **Sharper main menu icons**: Shows the factory icons that are not selected in a sharpened version, in every color theme. The modern icon styles have their own images.
- **Hide empty album art frame**: Hides the empty 146×146 px border square on Now Playing screens when no artwork is available (for example EU/analog FM Radio, AM Radio, or tracks without cover art). Real album art keeps its factory border.

## Installer logs

Installer logs and action reports are saved on the USB drive under `reports/mzd-tweaks/`.

## Credits and license

- Authors: `@piotrmocko`, `@patrikguth`, `@softwarecrash` (based on MZD-AIO concepts)
- License: [CC BY-NC-SA 4.0](../../../LICENSE) (non-commercial use only).
