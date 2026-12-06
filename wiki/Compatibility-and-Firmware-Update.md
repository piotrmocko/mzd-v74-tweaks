# ✅ Compatibility & Firmware Update

Before installing any tweaks, check two things: **which Mazda Connect system** your car has, and **which firmware version** is installed.

## 1. 🚗 Does My Mazda Have MZD Connect 1?

**MZD Tweaks** works on **all Mazda vehicles equipped with MZD Connect Generation 1** — the infotainment system whose home screen has **circular icons on a curved arc with a red glow**:

![MZD Connect 1 Home Screen with circles and red glow](images/mzd-tweaks/mzd-home-stock-red-glow.png)

### ✅ Compatible Vehicles (with MZD Connect 1)
- **Mazda 2 / Demio** (DJ / DL, 2014+)
- **Mazda 3 / Axela** (BM / BN, 2013–2018)
- **Mazda 6 / Atenza** (GJ / GL, 2015+ facelift)
- **Mazda CX-3** (DK, 2015+)
- **Mazda CX-5** (KE facelift 2015+, KF 2017+)
- **Mazda CX-8** (KG)
- **Mazda CX-9** (TC, 2016+)
- **Mazda MX-5 / Miata** (ND, 2015+)

> [!NOTE]
> **Not supported:** Newer **Mazda Connect 2** systems (widescreen display with a vertical/card-style menu, found on 2019+ Mazda 3 BP, CX-30, CX-50, CX-60, CX-90, etc.) use completely different hardware and are **not** compatible.

### 🛣️ Head-Up Display (Active Driving Display) Types
If you plan to use HUD navigation tweaks (**Android Auto Mod**, **CarPlay HUD Mod**, or **HUD Hidden Street Name Menu**):
- 🚘 **Windshield Color HUD (projects onto windshield):** Fully supported (arrows, distances, lane guidance, street names, and speed limits).
- 🪟 **Flip-up Combiner HUD (clear plastic screen above gauges):** Supports turn arrows and distances; street names are not supported by the combiner hardware.
- ➖ **No HUD:** All other tweaks (themes, touchscreen while driving, Android Auto wireless/audio fixes, Fuel Consumption, games) still work normally.

---

## 2. 📌 Required Firmware Version: `74.00.324`

All tweaks in this project require **firmware version `74.00.324`** (any region: EU, NA, 4A, etc.).

### 🔍 How to Check Your Current Firmware Version
1. On your Mazda screen, open **Settings**.
2. Go to the **System** tab on the far right.
3. Select **About** > **Version Information**.
4. Look at **OS Version**. If it says `74.00.324 ...`, you are ready to go!

> [!WARNING]
> **Not compatible with older `74.00.xxx` releases:**
> **MZD Tweaks** is built specifically for **`74.00.324`** and is **not** compatible with older v74 releases on the market (such as `74.00.200`, `74.00.230`, `74.00.310`, or `74.00.311`), nor with older `59.xx.xxx` or `70.00.xxx` versions. You must update to **`74.00.324`** first.

### ⚠️ MZD-AIO (AIO Tweaks) & Other Tweak Projects Compatibility

**MZD Tweaks** is **not** compatible with **MZD-AIO (AIO Tweaks)** or other legacy tweak installers.
- If you previously installed tweaks using **MZD-AIO** or another project, they **must be reverted first** before using **MZD Tweaks** — **best done by re-flashing firmware `74.00.324`** so your `/jci` system files are completely clean and stock.
- > [!CAUTION]
  > **DO NOT INSTALL AIO Tweaks "No More Disclaimer" and "Order of Audio Sources List" mods on `74.00.324` firmware or newer** if you don't want to lose **CarPlay WiFi** and additional improvements to CarPlay and Android Auto. See [MZD-AIO tweak on FW 74+ | Page 16 | Mazda 3 Forum](https://www.mazda3revolution.com/threads/mzd-aio-tweak-on-fw-74.252435/page-16?post_id=2607828#post-2607828).

---

## 3. 🔄 How to Update Your CMU to `74.00.324`

### ⬇️ Where to Get the Firmware Files
Download the official `74.00.324` update package matching your region (EU, NA, or 4A) from the Mazda3Revolution community thread:
- 🔗 [Mazda3Revolution — Firmware Links Here (Read This)](https://www.mazda3revolution.com/threads/firmware-links-here-read-this.256204/?post_id=2592063#post-2592063)

### 📋 Step-by-Step Update Summary (Based on Mazda's Official Procedure)

> [!WARNING]
> **Read carefully before starting:** Do **not** turn off the ignition or start the engine while the update bar is moving. Updating takes about **40 minutes** and requires pressing the brake or clutch pedal once at ~25 minutes so the car's battery-saver timer does not shut off power mid-update.

1. **Prepare a clean USB stick:** Format a USB drive (up to 32 GB) as **FAT32** and copy the `.up` firmware update file(s) for your region to the root of the USB drive.
2. **Unplug everything:** With the car **OFF**, remove your **Navigation SD card** (if you have one) and unplug all USB sticks, phones, and AUX cables.
3. **Enter ACC mode & select Radio:** Press the Start button **once** without pressing the brake or clutch pedal. Wait for MZD to boot, then select **AM, FM, or DAB radio**.
4. **Clear old diagnostic codes (recommended by Mazda):**
   - Hold **Music + Favorites + Volume Mute** together for 2–5 seconds until the **Diagnostic Test Screen** appears.
   - Enter **`3`**, tap **ENTER**, then **CLEAR**.
   - Enter **`2`**, tap **ENTER**, then **CLEAR**, then **EXIT**.
5. **Let the CMU sleep (3 minutes):** Turn the car **OFF**, close all doors, lock the car with the key fob, and walk at least 5 meters away with all keys for **3 minutes**.
6. **Plug in the firmware USB:** Unlock the car, enter **ACC mode** (Start button once, no pedals), and plug the prepared USB stick into one of the USB ports (leave the other USB port and SD slot empty). Wait for the *"USB1: Flash DISK Connected"* message.
7. **Open the Update menu:** Hold **Music + Favorites + Volume Mute** for 2–5 seconds, enter **`99`**, tap **ENTER**, and tap **Search**.
8. **Install the update:**
   - **If your current version is `70.00.335` or newer:** Select **Update Package** -> **Update**. (The Fail-Safe package is no longer needed on 70.00.335+.)
   - **If your current version is `70.00.110` or older:** Install the **Fail-Safe Package** first, wait for **Install Successful** -> **OK**, press and release the brake/clutch pedal once to reset the 25-minute timer, then repeat step 7 and select **Reinstallation Package** -> **Install**.
9. **Wait ~40 minutes (set a 25-minute timer!):**
   - The screen will show *"Preparing to update"*, then a black/white screen, then a progress bar from `0%` to `100%`.
   - **At ~25 minutes, press and release the brake pedal (automatic) or clutch pedal (manual)** so ACC power does not turn off automatically!
10. **Finish & sleep:**
    - When you see *"software Install was successful. Please turn ACC off..."* (or *"Please restart"*), **do NOT start the engine** — just press the Start button to turn **OFF** without touching the pedals.
    - Unplug the USB stick, close all doors, lock the car, and keep keys 5+ meters away for **3 minutes**.
11. **Verify:** Unlock, enter **ACC mode**, wait 1 minute without touching anything, then check **Settings > System > About > Version Information** to confirm `74.00.324`. Turn the car **OFF** and reinsert your Navigation SD card.

Once your CMU shows **`74.00.324`**, head to 🚀 [Getting Started](Getting-started)!
