# Boot Animation

Replaces stock Mazda Connect startup animations with the collection you select before installing. The default collection, **Fading Mazda logo**, replaces the transition into the main menu with a continued, neutral Mazda logo that fades out smoothly.

## Collections

A collection replaces some or all of the startup and exit animations and the Mazda logo image (`Mazda.png`). Files that it does not contain stay stock.

| Collection | Replaced files in `/jci/resources/` |
| --- | --- |
| Fading Mazda logo | `TranLogo.ivf`, `TranLogoEnd.ivf` |
| Widescreen displays | `newLoopLogo.ivf`, `LoopLogo.ivf`, `ExitLogo.ivf`, `TranLogo.ivf`, `TranLogoEnd.ivf`, `Mazda.png` |

**Widescreen displays** scales the animations and the logo for aftermarket 10.25-inch and 12.3-inch displays, so they are not stretched. Use it together with the **Widescreen** tweak.

Only the selected collection is copied to the car. To change it, uninstall the tweak and install it again with another collection.

## Features

- **Neutral fading logo transition**: Replaces the factory transition from the Mazda logo into the red-coins ellipse main menu with a clean, continued Mazda logo that fades out smoothly.
- **Minimal system footprint**: Only replaces the files of the selected collection — no stylesheet or font changes.
- **Best match for MZD Tweaks custom themes**: When you change the interface theme or layout with **MZD Tweaks** (for example, to a Blue theme or the flat dock layout), the stock transition only matches the default red theme and ellipse icon layout, whereas this neutral Mazda logo blends naturally with any color theme and layout.

## Notes

- Designed for factory **7-inch** and **8-inch** displays.
- Conflicts with **Widescreen** (which already installs its own widescreen-scaled boot and transition animations for aftermarket 10.25-inch and 12.3-inch displays). Uninstall one before installing the other.

## Installer logs

Installer logs and action reports are saved on the USB drive under `reports/boot-animation/`.

## Credits and license

- Author: `@piotrmocko`
- License: [CC BY-NC-SA 4.0](../../../LICENSE) (non-commercial use only).
