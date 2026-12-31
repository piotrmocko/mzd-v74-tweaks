# 🎛️ User Settings

Some tweaks let you pre-configure options on your USB drive before plugging it into the car, or manage settings directly in the car's **Applications** menu after installation.

## 📱 In-Car Settings (Recommended)

Once installed, these tweaks add their own settings menu under **Applications** on your Mazda screen:
- 🤖 **Android Auto Settings**: Display DPI, wireless AA, HUD navigation options, Bluetooth pairing bypass, and audio fixes.
- 🎨 **MZD Tweaks**: Color themes, main menu layout/icons, list behavior, status bar date, notifications, entertainment order, and fuel ending time.
- 🖼️ **Wallpaper Manager**: Gallery, slideshow timer, USB import, and Display Off wallpaper.
- 🏎️ **DriveDash**: Visual theme, language, and speed/temperature units.

## 💾 USB Pre-Configuration (`user/<tweak-id>/`)

You can also place default settings on your USB drive under `user/<tweak-id>/`:

- **`user/<tweak-id>/settings.conf`**: Plain `key=value` options for installer settings (for example, `user/carplay-display/settings.conf` with `display_size=177x100`, or `user/android-auto/settings.conf` with `resolution_dpi` and `resolution_par`).
- **`user/ssh/settings.conf`**: Pre-configure defaults for 🔐 [SSH Access](Tweak-SSH) (for example, `wifi_on_start=true` to turn MZD Wi-Fi on at unit start instead of the default `false`, `ssh_key=ignore|install`, and `ssh_password=enabled|disabled`).
- **`user/android-auto/libpatch.conf`**: Full replacement runtime configuration for Android Auto Mod (max 64 KB). Note that this replaces the bundled `libpatch.conf` completely rather than merging.
- **`user/ssh/public.key`**: Your OpenSSH public key if you enable public-key login in **SSH Access**.
- **`user/update-installer/sources/`**: Extra GitHub repositories for 🔄 [Update MZD Installer](Tweak-Update-MZD-Installer), each as `<name>.conf` with its public key `<name>.pem`.

During **Uninstall**, tweaks with saved user data ask whether to **Keep** or **Remove** your configuration. Updates preserve your settings automatically.
