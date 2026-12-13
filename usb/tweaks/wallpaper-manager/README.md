# Wallpaper Manager

Manage custom backgrounds and automatic slideshows directly from **Applications > Wallpaper Manager** on your Mazda screen. Import your own PNG images from a USB drive — no images are bundled.

## Features

- **Gallery & live preview**: Browse imported wallpapers and preview them behind the menu.
- **Slideshow**: Automatically rotate selected wallpapers every **5, 10, 30, 60, 120, or 300 seconds** (or turn **Off** to keep one static background).
- **Import from USB**: Import `.png` images (`800 x 480`, up to 50 images / 50 MiB total, max. 1 MiB each) from `wallpapers/` on your USB drive so they work without the USB plugged in. For aftermarket 10.25"/12.3" widescreen displays, create your picture at **`1270 x 480`** and resize it to **`800 x 480`** without keeping aspect ratio (see **Widescreen** README).
- **Display Off background**: Optionally show your active wallpaper when the Mazda screen is turned off.
- **Restore original**: Switch back to Mazda's stock background anytime with **Use original background**.
- **Multi-language**: Supports all 41 Mazda Connect languages.

## In-car settings

All options are configured in **Applications > Wallpaper Manager** and saved to `/tmp/mnt/data_persist/mzd-tweaks/gui-data/wallpaper-manager`:

- **Gallery**: Select an image to **Use as background**, **Include in slideshow**, or **Delete image**.
- **Slideshow**: **Off**, `5`, `10`, `30`, `60`, `120`, or `300` seconds.
- **Import from USB**: Place `.png` files in `wallpapers/` on your USB drive, plug it in, and select **Import from USB**.
- **Use original background** / **Apply background when screen is off**: Quick toggles in the main menu.

## Installer logs

Installer logs and action reports are saved on the USB drive under `reports/wallpaper-manager/`.

## Credits and license

- Authors: `@softwarecrash`, `@piotrmocko`
- License: [CC BY-NC-SA 4.0](../../../LICENSE) (non-commercial use only).
