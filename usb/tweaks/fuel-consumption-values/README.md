# Fuel Consumption Values

Fuel Consumption Values version **1.1.0** for Mazda CMU **74.00.324**.

Displays the numeric fuel consumption value above or inside every bar of both Fuel Consumption graphs (stock firmware only shows the value for "Current"), and merges the 1-minute bars into readable 2-minute pairs.

## Features

- **Values on every bar**: Shows the average fuel consumption (in your car's selected unit, such as L/100km or mpg) on every non-empty bar.
- **2-minute bar pairs**: Combines the last 10 one-minute bars into five 2-minute bars (`1+2`, `3+4`, `5+6`, `7+8`, `9+10`) so the numbers fit cleanly without overlapping.

| Stock | Tweak |
| --- | --- |
| ![Stock fuel bar graph](../../../wiki/images/fuel-consumption/fuel-bar-values-stock.png) | ![Tweak fuel bar graph](../../../wiki/images/fuel-consumption/fuel-bar-values-tweak.png) |

## Installation and removal

- **Install**: Select **Fuel Consumption Values** in the MZD Tweaks installer and choose **Install**. Restart the CMU when prompted.
- **Uninstall**: Select **Uninstall** in the installer and restart the CMU. Unrelated changes are preserved where possible. (Note: **Restore originals** resets all patches on affected files.)

## Installed files and diagnostics

- **Action reports**: Saved on the USB drive under `reports/fuel-consumption-values/<action>-<timestamp>-<unique>/`.

## Credits and license

- Author: `@patrikguth`
- License: [CC BY-NC-SA 4.0](../../../LICENSE) (non-commercial use only).
