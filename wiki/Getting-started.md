# 🚀 Getting Started

Follow these simple steps to prepare your USB drive and open **MZD Tweaks** in your car.

## Step 1: ✅ Check Your System
Make sure your Mazda has **MZD Connect 1** and firmware **`74.00.324`** (`74.00.324A`), **`74.00.331`** (`74.00.331A`), **`74.00.332`** (`74.00.332A`), or **`74.00.333`** (`74.00.333A`). **MZD Tweaks is not compatible with MZD-AIO (AIO Tweaks)** — if you previously installed AIO or other tweaks, uninstall them first (using AIO's Full Restore script before flashing stock `74.00.324` or `74.00.333` if needed). See ✅ [Compatibility & Firmware Update](Compatibility-and-Firmware-Update).

> [!NOTE]
> **English-only installer:** The **MZD Tweaks USB Installer** and documentation are in **English only**. Supported in-car interface tweaks (such as **MZD Tweaks**, **DriveDash**, **Wallpaper Manager**, **Android Auto Settings**, and **Tetris**) automatically follow your car's Mazda Connect language (41 languages).

## Step 2: 💾 Prepare a USB Drive
- Use a standard USB flash drive (**32 GB or smaller** works best).
- Format it as **FAT32** (on Windows: right-click the USB drive -> *Format...* -> File system: *FAT32*; on macOS: *Disk Utility* -> *Erase* -> *MS-DOS (FAT)*).

## Step 3: ⬇️ Download and Copy the Files

[![Download MZD Tweaks](images/download-button.png)](https://github.com/piotrmocko/mzd-v74-tweaks/releases/latest)

- **Recommended:** On the [Releases page](https://github.com/piotrmocko/mzd-v74-tweaks/releases), open **Assets** and download **`mzd-v74-tweaks-X.Y.Z.zip`** (for example, `mzd-v74-tweaks-2.0.0.zip`), then extract its contents **directly onto the USB drive**.
  - **Do not** download GitHub's *"Source code (zip)"* — that archive contains the developer repository rather than the ready-to-run USB root layout.
- **Alternative (from the repository `usb/` folder):** Download the repository and copy everything **inside** the `usb/` folder directly onto the USB drive.

> [!IMPORTANT]
> **Copy the contents, not the enclosing folder!**
> When you open your USB drive on your computer, you should immediately see `jci-autoupdate`, the long `.up` filename, `autorun.sh`, `installer.sh`, `tweaks/`, `lib/`, and `ui/` — **not** a single `usb` or `mzd-v74-tweaks` folder.

## Step 4: 🚗 Plug In & Back Up First
1. Park safely and put the car in **ACC mode** (press the Start button once without pressing the brake or clutch pedal). Wait for Mazda Connect to finish loading, until Main Menu icons (coins) are displayed and rotary knob is working.
2. Unplug other USB drives, then plug in your **MZD Tweaks** USB drive.
3. Wait a few seconds for the **MZD Tweaks** welcome notice to appear, then select **OK**.
4. When you are done installing tweaks, **always tap Exit (or Restart) in the installer before unplugging the USB drive** — unplugging the USB drive while the installer is still open stops the **Exit** button from working.

> [!IMPORTANT]
> **Before using it for the first time:**
> Recommended first step: Before installing any tweaks, go to the **Tools** tab and run **Backup System** (takes 20–30 minutes). This saves a verified copy of your car's `/jci` and `/etc` system files onto your USB drive. See 💾 [Backup and Restore](Backup-and-restore).

Next: 💿 [Using the Installer](Using-the-installer).
