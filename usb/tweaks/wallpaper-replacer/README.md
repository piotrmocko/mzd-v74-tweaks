# Wallpaper Replacer

Replaces the stock Mazda Connect background image with your own picture.

## How to use

1. Save your picture as **PNG**, exactly **800 x 480** pixels, at most **1 MiB**.
2. Copy it to the USB drive as `wallpapers/wallpaper.png`.
3. Open **Wallpaper Replacer** in the installer, select **Install** and restart.

Without a suitable picture, **Install** stays disabled and the details say why.

To change the picture, select **Uninstall**, replace the file and install again. To get the stock background back,
select **Uninstall** and restart. Uninstall does not need the picture on the USB drive.

## What it changes

- Replaces `/jci/gui/common/images/background.png`. Screens that use another image do not change.
- The stock image must match its known MD5 (`e834943dc65dd691ed4f24d70df53bc9`). Otherwise nothing is changed.
- Before the replacement, the stock image is copied to `background.png.org` in the same folder and checked again.
  Uninstall restores it and removes the copy.

## Installer logs

Installer logs and action reports are saved on the USB drive under `reports/wallpaper-replacer/`.

## Credits and license

- Author: `@piotrmocko`
- License: [CC BY-NC-SA 4.0](../../../LICENSE) (non-commercial use only).
