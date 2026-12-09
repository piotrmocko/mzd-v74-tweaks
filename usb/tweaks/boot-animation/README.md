# Boot Animation

Replaces the stock Mazda Connect startup transition (`TranLogo.ivf` and `TranLogoEnd.ivf`) with a continued, neutral Mazda logo animation that fades out smoothly into the main menu.

## Features

- **Neutral fading logo transition**: Replaces the factory transition from the Mazda logo into the red-coins ellipse main menu with a clean, continued Mazda logo that fades out smoothly.
- **Minimal system footprint**: Only replaces `/jci/resources/TranLogo.ivf` and `/jci/resources/TranLogoEnd.ivf` — no stylesheet, font, or other boot/exit animation changes.
- **Best match for MZD Tweaks custom themes**: When you change the interface theme or layout with **MZD Tweaks** (for example, to a Blue theme or the flat dock layout), the stock transition only matches the default red theme and ellipse icon layout, whereas this neutral Mazda logo blends naturally with any color theme and layout.

## Notes

- Designed for factory **7-inch** and **8-inch** displays on firmware `74.00.324`.
- Conflicts with **Widescreen** (which already installs its own widescreen-scaled boot and transition animations for aftermarket 10.25-inch and 12.3-inch displays). Uninstall one before installing the other.

## Installer logs

Installer logs and action reports are saved on the USB drive under `reports/boot-animation/`.

## Credits and license

- Author: `@piotrmocko`
- License: [CC BY-NC-SA 4.0](../../../LICENSE) (non-commercial use only).
