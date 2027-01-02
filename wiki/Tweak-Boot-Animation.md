# 🎬 Boot Animation

*Part of [All Tweaks](Tweaks) (Interface)* · Version **1.2.0** · Firmware **74.00.324 / 74.00.331 - 333**

Replaces stock Mazda Connect boot animations with the collection you select before installing. The default collection, **Fading Mazda logo**, replaces the boot transition — from the Mazda logo into the red-coins ellipse main menu — with a continued, neutral Mazda logo animation that fades out smoothly into the main screen.

## ✨ Features

- **Neutral fading Mazda logo transition**: Instead of animating into the factory red-colored icons arranged on an ellipse arc, the intro Mazda logo continues cleanly and fades out smoothly into your MZD Connect main screen.
- **Minimal system footprint**: Replaces only the files of the selected collection — no CSS, font, or `index.html` changes.

## 📚 Collections

A collection replaces some or all of the startup and exit animations and the Mazda logo image (`Mazda.png`). Files that it does not contain stay stock.

| Collection | Replaced files in `/jci/resources/` |
| --- | --- |
| **Fading Mazda logo** | `TranLogo.ivf`, `TranLogoEnd.ivf` |
| **Widescreen displays** | `newLoopLogo.ivf`, `LoopLogo.ivf`, `ExitLogo.ivf`, `TranLogo.ivf`, `TranLogoEnd.ivf`, `Mazda.png` |

**Widescreen displays** scales the animations and the logo for aftermarket 10.25-inch and 12.3-inch displays, so they are not stretched. Use it together with [Widescreen](Tweak-Widescreen).

Only the selected collection is copied to the car. To change it, uninstall the tweak and install it again with another collection.

## 🎞️ Before & After Comparison

| Stock (Red Coins Ellipse) | Boot Animation Tweak (Neutral Fading Logo) |
| --- | --- |
| ![Stock Mazda Connect boot animation with red coins](images/boot-animations/TranLogo-stock.gif) | ![Boot Animation tweak with neutral fading Mazda logo](images/boot-animations/TranLogo-logo-fade-out.gif) |

## 🎨 Why It Pairs Best with MZD Tweaks

If you customize your infotainment screen with [MZD Tweaks](Tweak-MZD-Tweaks) — for example, changing the accent color to **Cobalt Blue** (or any other theme) to match your car, switching to the **flat dock** main menu layout, or resizing/reordering icons — the stock boot transition still shows the **red coins** in the **factory ellipse layout**, creating a jarring mismatch right before your custom home screen appears.

With **Boot Animation**, the neutral fading Mazda logo blends cleanly with **every color theme and main menu layout**.

## ✅ Compatibility

- **Fading Mazda logo** is designed for factory **7-inch** and **8-inch** displays, **Widescreen displays** for aftermarket **10.25-inch** and **12.3-inch** displays.
- Works with [Widescreen](Tweak-Widescreen) **1.3.0** or newer. An older installed Widescreen has its own animations and blocks the installation. Update or uninstall it first.

## 💿 Installation and Removal

- **Install**: Select **Boot Animation** in the MZD Tweaks installer, select the **Animation collection** and choose **Install**. Restart the CMU to apply.
- **Uninstall**: Select **Uninstall** in the installer and restart the CMU to restore the original animations.

## 📂 Files and Diagnostics

- **Replaced files**: the files of the selected collection in `/jci/resources/` (verified `.org` backups are created automatically and cleaned up on uninstall).
- **Action reports**: Saved on the USB drive under `reports/boot-animation/<action>-<timestamp>-<unique>/`.

## 🙏 Credits and License

- Author: [@piotrmocko](https://github.com/piotrmocko)
- License: CC BY-NC-SA 4.0 (non-commercial use only).
