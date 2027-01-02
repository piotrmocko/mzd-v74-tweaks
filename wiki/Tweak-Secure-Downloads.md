# 🔒 Secure Downloads (curl)

*Part of [All Tweaks](Tweaks) (System)* · Version **1.0.0** · Firmware **74.00.324 / 74.00.331 - 333**

Adds a `curl` that supports HTTPS, with current CA certificates, for other tweaks and your own scripts to use. It changes nothing on the screen, so you only need it if another tweak asks for it or you write scripts.

## ✨ Features

- **HTTPS downloads**: The factory `curl` has no SSL support.
- **Certificates are always checked**: The site's certificate must be trusted, match the site's name and be valid on today's date. The date comes from the car's own clock.
- **Separate from the system**: The factory `curl`, OpenSSL and certificates are not changed. No restart is needed.

## 💻 Usage

From [SSH](Tweak-SSH), the [Terminal](Tweak-Terminal) or a script for [Scripts Runner](Tweak-Scripts-Runner):

```sh
/tmp/mnt/data_persist/mzd-tweaks/curl-ssl/curl -q -fsSL -o /tmp/page.html https://example.org/
```

## 🔧 Troubleshooting

- **It cannot be installed next to tweaks with an in-car app or menu from MZD Tweaks 2.1.2 or older**: This applies to, for example, Android Auto Mod, DriveDash and the games. They could not be uninstalled while this tweak is installed. Uninstall them first, then install this tweak and install them again from a USB drive with version 2.2.0 or newer.
- **"The certificate validity starts in the future"**: The car's clock has no valid date, for example after the battery was disconnected. Adjusting the time in the Mazda **Settings** changes only hours and minutes, so turn on **GPS sync** there and try again once the car has a GPS signal. Do not use `-k`, which turns the check off.
- **"not correctly signed by the trusted CA"**: The site's CA is not in the installed list. Check whether a newer version of this tweak is available.

## 📂 Files and Diagnostics

- **Files**: `/tmp/mnt/data_persist/mzd-tweaks/curl-ssl/` (`curl` and `cacert.pem`)
- **Action reports**: Saved on the USB drive under `reports/curl-ssl/<action>-<timestamp>-<unique>/`.

## 🙏 Credits and License

- [curl](https://curl.se/) 8.24.0 (curl license), [Mbed TLS](https://github.com/Mbed-TLS/mbedtls) 4.1.2 (Apache-2.0) and the [Mozilla CA certificates](https://curl.se/docs/caextract.html) of 2026-12-03 (MPL-2.0).
- Sources, checksums and build steps: `usb/tweaks/curl-ssl/README.md`.
