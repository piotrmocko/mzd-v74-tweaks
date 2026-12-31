# 💬 Reporting Issues & Using Discussions

Choosing the right place to post helps you get answers faster and helps maintainers fix real bugs efficiently.

## 🤔 Discussions vs. Issues — Where Should I Post?

### 💬 Use [GitHub Discussions](https://github.com/piotrmocko/mzd-v74-tweaks/discussions) for:
- ❓ **Q&A** (`q-a`): Questions, checking model/HUD/firmware compatibility, USB setup or firmware update help, and troubleshooting before confirming a bug
- 💭 **General** (`general`): Open-ended community discussions that do not fit a specific Q&A question
- 💡 **Ideas** (`ideas`): Brainstorming new tweaks, UI improvements, or workflow ideas
- 🎨 **Show and tell** (`show-and-tell`): Sharing your installed tweaks, custom wallpapers, DriveDash layouts, and screen photos

When posting in **Q&A** or **General**, the discussion form will ask for your CMU firmware version, vehicle/HUD details, and links to the Wiki or documentation pages you read first.

### 🐛 Use [GitHub Issues](https://github.com/piotrmocko/mzd-v74-tweaks/issues) for:
- 🐞 **Reproducible bugs** in a specific tweak or in the MZD Tweaks USB installer
- ❌ **Installation/uninstallation errors** (with logs/reports from your USB drive)
- ⚠️ **Incorrect behavior** on supported firmware (`74.00.324` / `74.00.331` / `74.00.332` / `74.00.333`) after following the tweak's guide

---

## 📋 What to Include in a Bug Report (So We Can Reproduce & Fix It)

When you open an issue, GitHub will load a form asking for the details below. Providing them up front saves back-and-forth and lets the tweak's author test and find the root cause:

### 1. ✅ Required for Every Issue
- **CMU firmware version** (e.g., `74.00.324 EU`, `74.00.324 NA`, `74.00.331 4A`, `74.00.332 4A`, or `74.00.333 4A`)
- **Vehicle model, year, and HUD type** (Windshield HUD, Combiner flip-up HUD, or No HUD)
- **Which tweak** is affected (or **MZD Tweaks USB Installer**) and its version
- **What happened vs. what you expected** + **step-by-step instructions** to reproduce it
- **USB diagnostic files** (if the installer ran):
  - `reports/<tweak-id>/<action>-.../` folder from your USB drive
  - `installer-logs/` folder from your USB drive
  - Any custom `user/<tweak-id>/` config file you added

### 2. 🧩 Extra Details by Tweak Category
- **Android Auto Mod / CarPlay HUD / CarPlay Wireless / CarPlay Display:**
  - Phone model & OS version (Android / iOS version)
  - Connection type: **Wired USB** or **Wireless** (include adapter/dongle brand & model, e.g., AAWireless, Carlinkit)
  - Navigation app used (Google Maps, Waze, Apple Maps, Yanosik, etc.)
  - Screen size (7", 8", 10.25", 12.3")
  - For **Android Auto Mod**: current settings in `libpatch.conf` (or photo of **Applications > Android Auto Settings**) and **Log Collector** output if reproducible
  - For **CarPlay HUD Mod**: **Log Collector** output (its `tweak-logs/` folder has `/tmp/carplay_bridge.log`)
- **Interface Tweaks (Boot Animation, MZD Tweaks, DriveDash, Wallpaper Manager, Fuel Consumption, HUD Street Name, Widescreen, Reverse Camera, Skip Startup Disclaimer, Touchscreen While Driving):**
  - Selected **CMU language** and units (km/h vs mph, L/100km vs mpg)
  - A **photo or screenshot** of the car screen showing the problem (see 📸 [Taking Screenshots](Taking-Screenshots))
  - Whether other tweaks (or legacy MZD-AIO tweaks) are also installed
- **Traffic Jam Games (Minesweeper, Snake, Solitaire, Tetris):**
  - Which game, what input triggered it (tilt/rotate/press/Back), and whether a phone call or navigation prompt interrupted it
- **Tools (Backup System, Log Collector, Restore System, SSH Access):**
  - USB drive size and format (FAT32), free space, and the exact folder under `exports/` or `reports/`

> [!CAUTION]
> **Privacy:** Before uploading logs or backups, remove any personal details (such as Bluetooth phone names, Wi-Fi passwords, or personal files). Never upload full vehicle dumps or private SSH keys.
