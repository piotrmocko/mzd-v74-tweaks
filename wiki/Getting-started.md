# 🚀 Getting Started

Follow these simple steps to prepare your USB drive and open **MZD Tweaks** in your car.

## Step 1: ✅ Check Your System
Make sure your Mazda has **MZD Connect 1** and firmware **`74.00.324`**. If you are not sure or need to update, see ✅ [Compatibility & Firmware Update](Compatibility-and-Firmware-Update).

## Step 2: 💾 Prepare a USB Drive
- Use a standard USB flash drive (**32 GB or smaller** works best).
- Format it as **FAT32** (on Windows: right-click the USB drive -> *Format...* -> File system: *FAT32*; on macOS: *Disk Utility* -> *Erase* -> *MS-DOS (FAT)*).

## Step 3: ⬇️ Download and Copy the Files

[![Download MZD Tweaks](images/download-button.png)](https://github.com/piotrmocko/mzd-v74-tweaks/releases/latest)

- **Recommended:** Download the latest `.zip` file from the [Releases page](https://github.com/piotrmocko/mzd-v74-tweaks/releases) and extract its contents **directly onto the USB drive**.
- **Alternative (from the repository `usb/` folder):** Download the repository and copy everything **inside** the `usb/` folder directly onto the USB drive.

> [!IMPORTANT]
> **Copy the contents, not the enclosing folder!**
> When you open your USB drive on your computer, you should immediately see `jci-autoupdate`, the long `.up` filename, `autorun.sh`, `installer.sh`, `tweaks/`, `lib/`, and `ui/` — **not** a single `usb` or `mzd-v74-tweaks` folder.

## Step 4: 🚗 Plug In & Back Up First
1. Park safely and put the car in **ACC mode** (press the Start button once without pressing the brake or clutch pedal). Wait for Mazda Connect to finish loading, until Main Menu icons (coins) are displayed and rotary knob is working.
2. Unplug other USB drives, then plug in your **MZD Tweaks** USB drive.
3. Wait a few seconds for the **MZD Tweaks** welcome notice to appear, then select **OK**.

> [!IMPORTANT]
> **Before using it for the first time:**
> Recommended first step: Before installing any tweaks, go to the **Tools** tab and run **Backup JCI** (takes 20–30 minutes). This saves a verified copy of your car's `/jci` system files onto your USB drive. See 💾 [Backup and Restore](Backup-and-restore).

Next: 💿 [Using the Installer](Using-the-installer).
