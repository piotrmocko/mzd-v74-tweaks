# CarPlay Display

Scales Apple CarPlay to match your car's physical screen size so maps, navigation, and icons are not stretched or squished.

## Features

- **Accurate aspect ratio**: Sets `widthPhysical` and `heightPhysical` in `/jci/carplay/carplay_config_create.xml` to match your display.
- **Factory & aftermarket presets**: Supports 7-inch, 8-inch, 10.25-inch, and 12.3-inch screens.

## Settings

Configured before installing or override via `user/carplay-display/settings.conf`:

| Option (`display_size`) | Display Type | Physical Size | Aspect Ratio |
| --- | --- | --- | --- |
| `154x85` | 7-inch (Factory default) | 154 mm x 85 mm | 16:9 |
| `177x100` | 8-inch (Factory display) | 177 mm x 100 mm | 16:9 |
| `244x92` | 10.25-inch (Aftermarket) | 244 mm x 92 mm | 8:3 |
| `297x113` | 12.3-inch (Aftermarket) | 297 mm x 113 mm | 8:3 |

## Installer logs

Installer logs and action reports are saved on the USB drive under `reports/carplay-display/`.

## Credits and license

- Author: `@piotrmocko`
- License: [CC BY-NC-SA 4.0](../../../LICENSE) (non-commercial use only).
