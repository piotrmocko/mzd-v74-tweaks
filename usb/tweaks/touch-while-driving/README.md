# Touchscreen While Driving

Unlocks touchscreen input and Mazda menus while the vehicle is moving, while keeping GPS, compass, and navigation working normally.

## Features

- **Touchscreen at any speed**: Disables the LVDS touchscreen speed lock so you can tap the screen while driving (also required for touchscreen in Android Auto).
- **Menus stay unlocked**: Removes the `Global.AtSpeed` restriction in Mazda menus.
- **GPS & compass preserved**: Keeps the vehicle's general speed restriction enabled by default so navigation, GPS, and the instrument cluster compass keep working.

## Settings

Configured before installing:

- **GPS & General Speed Restriction** (default `enabled`): Keeps the vehicle's general speed signal intact for GPS and compass. Only set to `disabled` if you specifically want to disable the general bus speed restriction — disabling this blocks MZD navigation, Android Auto, CarPlay, and navigation apps from receiving GPS/GNSS signals from the car.

## Installer logs

Installer logs and action reports are saved on the USB drive under `reports/touch-while-driving/`.

## Credits and license

- Author: `@softwarecrash`
- License: [CC BY-NC-SA 4.0](../../../LICENSE) (non-commercial use only).
