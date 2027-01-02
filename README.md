# MZD Tweaks — Personalize Your Drive

![MZD Tweaks — Personalize Your Drive](wiki/images/MZD-Tweaks-intro-social-gh.jpeg)

**Give your Mazda Connect Gen 1 screen a fresh, modern life — for free.**
**MZD Tweaks** is a free, plug-and-play USB installer that lets Mazda drivers customize colors and menus, unlock touchscreen while driving, bring Android Auto & Apple CarPlay turn-by-turn navigation to the Head-Up Display (HUD), view live DriveDash gauges, and much more — right from the car screen, with no laptop, coding, or command line needed.

> 🌐 **[Visit the Website & Interactive Feature Showcase](https://mzdtweaks.com/)** · 📖 **[Read the Full User Guide](https://mzdtweaks.com/wiki/Home/)** · 🧩 **[Browse All Tweaks](https://mzdtweaks.com/wiki/Tweaks/)** · 📚 **[GitHub Wiki](https://github.com/piotrmocko/mzd-v74-tweaks/wiki)** · 💬 **[Ask a Question in Discussions](https://github.com/piotrmocko/mzd-v74-tweaks/discussions)**

![MZD Tweaks UI Installer and In-Car Settings Showcase](wiki/images/installer/mzd-tweaks-showcase.png)

---

## ✅ Compatibility

Works on **all Mazda vehicles equipped with MZD Connect Generation 1** (the infotainment system with **circular icons and red glow**) running:
- **Firmware `74.00.324` / `74.00.324A`** — **`EU`**, **`NA`**, **`JP`**, and **`4A` / `ADR`**
- **Firmware `74.00.331` / `74.00.331A`** — **`4A` / `ADR`** (no need to downgrade)
- **Firmware `74.00.332` / `74.00.332A`** — **`4A` / `ADR`** (no need to downgrade)
- **Firmware `74.00.333` / `74.00.333A`** — **`4A` / `ADR`** (no need to downgrade)
- **`CH` region:** **Unsupported**.

> [!WARNING]
> **⚠️ Critical — Not Compatible with MZD-AIO (AIO Tweaks):** If MZD-AIO (AIO Tweaks) or legacy standalone tweaks were ever installed on your car, **do not** install MZD Tweaks on top of them. Run MZD-AIO's **Full Restore** script and re-flash stock `74.00.324` or `74.00.333` first. **[Learn how to safely remove MZD-AIO and check compatibility](https://github.com/piotrmocko/mzd-v74-tweaks/wiki/Compatibility-and-Firmware-Update#%EF%B8%8F-mzd-aio-aio-tweaks--other-tweak-projects-compatibility)**.

- **Model year is not what decides compatibility:** Transition years overlap across Mazda 2, 3, 6, CX-3, CX-5, CX-8, CX-9, and MX-5 — what matters is having an **MZD Connect Gen 1 unit** (not the newer **Mazda Connect Gen 2** widescreen UI or China-market `KD5J` / `GW3S` / `GW7D` units) and a supported **`74.00.324`**, **`74.00.331`**, **`74.00.332`**, or **`74.00.333`** build.
- **Older firmware:** Older `59.xx` / `70.xx` / earlier `74.00.xxx` builds (`74.00.200`, `74.00.230`, `74.00.310`, `74.00.311`) are **not** compatible and should be updated to **`74.00.324`** first.
- **Language support:** The project documentation and **MZD Tweaks USB Installer** are in **English only**. Supported in-car interface tweaks (such as **MZD Tweaks**, **DriveDash**, **Wallpaper Manager**, **Android Auto Settings**, and **Tetris**) follow your car's Mazda Connect language (41 languages).
- Not sure if your car is compatible or need regional details?
  **[Check Compatibility & How to Update Firmware](https://github.com/piotrmocko/mzd-v74-tweaks/wiki/Compatibility-and-Firmware-Update)**

---

## ✨ What You Can Customize

- **Interface & Look:** Change the red accent color to custom themes (Soul Red, Blue, Green, Purple, Orange, Pink, Gold, Cyan, Silver), change the status bar and main menu icon styles, switch to a flat dock home screen, replace the red-coins boot transition with a neutral fading Mazda logo that matches any theme, resize or reorder icons, add the date to the status bar, set custom wallpapers & slideshows, show numeric values on Fuel Consumption graphs, and fix widescreen stretching on 10.25"/12.3" displays.
- **Android Auto & Apple CarPlay:** Unlock touchscreen while driving, show turn-by-turn arrows, lanes, street names, and speed limits on the HUD, enable Wireless Android Auto or Wireless CarPlay (on compatible CMU150), and fix cut-off navigation voice prompts.
- **Driving Convenience & Fun:** Skip the startup disclaimer, hide the reversing-camera warning, make the parking sensor graphic semi-transparent, hide the camera buttons until you touch the screen, view **DriveDash** instrument gauges (a modern, higher-performance native alternative to MZD-AIO's legacy Speedometer app), choose what plays when the car starts (AUX, or a muted FM/AM radio), or play **Tetris**, **Snake**, **Minesweeper**, and **Solitaire** while parked.
- **Safe Backup, Recovery & Tools:** Create a full `/jci` and `/etc` backup on USB before making changes, restore stock files anytime, collect logs, or run custom `.sh` scripts from USB with **Scripts Runner**.

🧩 **[See all tweaks with screenshots on the Website](https://mzdtweaks.com/#tweaks)** · 📖 **[Wiki Tweak List](https://github.com/piotrmocko/mzd-v74-tweaks/wiki/Tweaks)**

---

## 🚀 How to Start Using It

1. **Download:** Open the **[Latest Release](https://github.com/piotrmocko/mzd-v74-tweaks/releases/latest)**, read the changelog and any upgrade notices, then expand **Assets** and download **`mzd-v74-tweaks-X.Y.Z.zip`** — **do not** download GitHub's *"Source code (zip)"*.
2. **Copy to USB:** Extract the files from `mzd-v74-tweaks-X.Y.Z.zip` directly onto the main (root) folder of a **FAT32** USB drive (up to 32 GB).
3. **Plug Into Your Car:** Park safely, put the car in **ACC** mode (Start button once without pressing brake/clutch), wait for Mazda Connect to finish loading until Main Menu icons (coins) are displayed and the rotary knob is working, then plug in the USB drive and tap **OK** when **MZD Tweaks** appears.
4. **Before Using It for the First Time:** Go to the **Tools** tab and run **Backup System** (takes 20–30 minutes) to save a verified copy of your car's `/jci` and `/etc` system files onto your USB drive. Then install the tweaks you want and **tap Exit or Restart in the installer before unplugging the USB drive** (unplugging it early stops the **Exit** button from working).

[![Download Latest Release](wiki/images/download-button.png)](https://github.com/piotrmocko/mzd-v74-tweaks/releases/latest)

🚀 **[Step-by-Step Getting Started Guide](https://github.com/piotrmocko/mzd-v74-tweaks/wiki/Getting-started)** · 💿 **[Using the Installer](https://github.com/piotrmocko/mzd-v74-tweaks/wiki/Using-the-installer)** · 💾 **[Backup and Restore](https://github.com/piotrmocko/mzd-v74-tweaks/wiki/Backup-and-restore)**

---

## 💬 Need Help or Found a Bug?

- **Questions, compatibility checks, USB help, or ideas?** Post in **[GitHub Discussions](https://github.com/piotrmocko/mzd-v74-tweaks/discussions)**.
- **Found a reproducible bug?** Open an **[Issue](https://github.com/piotrmocko/mzd-v74-tweaks/issues)** using our guided templates — they walk you through what to include so the tweak author can test and fix it.
- **Video guides & Mazda mods:** Check out **[Piotr Moćko - YouTube](https://www.youtube.com/@pmocko)** and the **[Mazda Mods & Guides](https://github.com/piotrmocko/mzd-v74-tweaks/wiki/Mazda-Mods-and-Guides)** wiki page.

📖 **[Issues vs. Discussions Guide](https://github.com/piotrmocko/mzd-v74-tweaks/wiki/Reporting-Issues-and-Discussions)**

---

## 👥 Contributors

### Core Contributors
- [@piotrmocko](https://github.com/piotrmocko)
- [@softwarecrash](https://github.com/softwarecrash)
- [@patrikguth](https://github.com/patrikguth)
- [@PingusPepan](https://github.com/PingusPepan)
- [@ScorpAL](https://github.com/ScorpAL)

### Upstream & Original Project Contributors
- [@VitaliyKurokhtin](https://github.com/VitaliyKurokhtin) — [OEM Android Auto Mods](https://github.com/VitaliyKurokhtin/oem-aa-mod)
- [@PingusPepan](https://github.com/PingusPepan) and [@patrikguth](https://github.com/patrikguth) — [OEM AA Wireless Mod](https://github.com/PingusPepan/oem-aa-mod)
- [@PingusPepan](https://github.com/PingusPepan) — [cmu150-rtl8811au](https://github.com/PingusPepan/cmu150-rtl8811au) (TP-Link Archer T2U Wi-Fi 5GHz RTL8811AU Driver)
- [@KidMixer](https://github.com/KidMixer) — [CarPlay HUD Mod](https://github.com/KidMixer/mazda-carplay-hud)
- [@Bijan-A](https://github.com/Bijan-A) — [OEM AA Mod Installer basis](https://github.com/Bijan-A/oem-aa-mod-installer)
- [@ScorpAL](https://github.com/ScorpAL) — [MZD UI Emulator](https://github.com/ScorpAL/mzd-emu)
- [@Kenatia](https://github.com/Kenatia) — [CarPlay Wireless](https://github.com/Kenatia/mazda-cmu150-wcp-mod)
- [@luxubuok](https://github.com/luxubuok) — [CarPlay Wireless Enable](https://github.com/luxubuok/mazda-carplay-wireless-enable)
- [Trevelopment/MZD-AIO](https://github.com/Trevelopment/MZD-AIO) — AIO Tweaks (MZD-AIO concepts and basis)

---

## 🧑‍💻 Developers & AI Agents

Want to build a new tweak, inspect the worker contract, or run containerized checks?
Start with **[CONTRIBUTING.md](CONTRIBUTING.md)**, **[development/README.md](development/README.md)**, and **[AGENTS.md](AGENTS.md)**.

---

## 📜 License & Disclaimer

- 📜 **100% Free — Strictly Non-Commercial Use Only:** Project-authored material is licensed under the **[Creative Commons Attribution-NonCommercial-ShareAlike 4.0 International License (CC BY-NC-SA 4.0)](LICENSE)**. You may use and share it freely, **but commercial use is strictly prohibited — including selling this software, bundling it with paid products, or offering a paid service to install MZD Tweaks for money** (unless explicitly permitted by the license).
- Third-party components (such as AGPL-3.0-or-later and MIT-licensed upstream mods) retain their own licenses and copyright notices.
- ⚠️ **Disclaimer:** Modifying your vehicle's infotainment system is done at your own risk. Always create a backup first and use the installer only while parked.
