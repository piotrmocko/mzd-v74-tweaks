# ✅ Compatibility & Firmware Update

Before installing any tweaks, check two things: **which Mazda Connect unit** your car has, and **which firmware version** is installed.

> [!NOTE]
> **Language support:** The MZD Tweaks project documentation and **USB Installer UI** are in **English only**. Once installed, supported in-car interface tweaks (such as **MZD Tweaks**, **DriveDash**, **Wallpaper Manager**, **Android Auto Settings**, and **Tetris**) follow your car's Mazda Connect language across all 41 supported languages (see [Supported Languages](Tweaks)).

## 1. 🚗 Does My Mazda Have MZD Connect 1?

**Model year, trim, or model badge alone does not determine compatibility.** Transition years overlap across models and regions (for example, 2019+ Mazda 3 BP switched to Gen 2, while 2019–2023+ Mazda 6, Mazda 2, CX-3, and MX-5 in many markets continued shipping with MZD Connect 1). What matters is having the **MZD Connect Generation 1 (CMU150) head unit** and **firmware `74.00.324` / `74.00.324A`, `74.00.331` / `74.00.331A`, `74.00.332` / `74.00.332A`, or `74.00.333` / `74.00.333A`**.

**MZD Tweaks** works on **all Mazda vehicles equipped with MZD Connect Generation 1** — the infotainment system whose home screen has **circular icons on a curved arc with a red glow**:

![MZD Connect 1 Home Screen with circles and red glow](images/mzd-tweaks/mzd-home-stock-red-glow.png)

### ✅ Compatible Vehicles (when equipped with MZD Connect 1)
- **Mazda 2 / Demio** (DJ / DL)
- **Mazda 3 / Axela** (BM / BN)
- **Mazda 6 / Atenza** (GJ / GL)
- **Mazda CX-3** (DK)
- **Mazda CX-5** (KE facelift, KF)
- **Mazda CX-8** (KG)
- **Mazda CX-9** (TC)
- **Mazda MX-5 / Miata** (ND)

### ❌ Mazda Connect Gen 2 (7th-Gen Infotainment) — Not Compatible

Unlike Gen 1 MZD Connect—which uses a horizontal row of five colorful icons across the bottom/center—**Mazda Connect Gen 2** (introduced on the 2019+ Mazda3, CX-30, and later CX-5/CX-60 models) features a dark, minimalist UI. On the home screen, you will see a vertical curved/wheel menu on the left (*Information, Entertainment, Communication, Navigation, Settings*) and an analog clock on the right on a wider widescreen display:

![Mazda Connect Gen 2 home screen (not compatible)](images/mzd-connect/mazda-connect-gen-2.jpg)

Mazda Connect Gen 2 uses completely different hardware and software and is **not** compatible with MZD Tweaks.

### ❌ China-Market Infotainment Head Units (Not Compatible)

China-market Mazda vehicles (often branded *悦联系统* / Mazda Connect locally) can ship with region-specific head units and firmware branches—including **Desay SV** (*德赛西威*) hardware—that do **not** use the global MZD Connect Gen 1 (CMU150) `74.00.xxx` firmware branch. MZD Tweaks does **not** support these units, and you must **not** attempt to cross-flash global `74.00.324` / `74.00.333` firmware onto them.

| Firmware / Unit Identifier | Supplier / Platform Context | Typical China-Market Models | Status |
| --- | --- | --- | --- |
| **`KD5J-31-042.1`** *(also seen as `KD5J-31-042` / `KD5J-31-042-M`)* | China-market Mazda Connect branch (`KD5J` prefix, typically non-Bose / non-navigation configurations) | **Mazda CX-5** (2nd gen), retrofitted **Mazda 3 Axela** units | **Unsupported** |
| **`GW3S-41-020.1-M`** | China-market Mazda Connect branch (`GW3S` prefix; `.1-M` China-market revision/suffix pattern) | **Mazda CX-4** (China-market crossover SUV) | **Unsupported** |
| **`GW7D-32-040-M`** *(and related `GW7D-32-039-M`)* | **Desay SV** head unit (`GW7D` prefix; includes China T-BOX / connected-services integration updates) | **Mazda 6 / Atenza** (China-market 2020–2021 era, commonly Bose-equipped) | **Unsupported** |

> [!WARNING]
> Only global MZD Connect Gen 1 (CMU150) units reporting **`74.00.324` / `74.00.324A`**, **`74.00.331` / `74.00.331A`**, **`74.00.332` / `74.00.332A`**, or **`74.00.333` / `74.00.333A`** under **Settings > System > About > Version Information** are supported. China-market `KD5J-*`, `GW3S-*`, and `GW7D-*` firmware strings are **not** equivalent to `74.00.xxx`.

### 🛣️ Head-Up Display (Active Driving Display) & Aftermarket Android Screens
If you plan to use HUD navigation tweaks (**Android Auto Mod**, **CarPlay HUD Mod**, or **HUD Hidden Street Name Menu**):
- 🚘 **Windshield Color HUD (projects onto windshield):** Fully supported (arrows, distances, lane guidance, street names, and speed limits).
- 🪟 **Flip-up Combiner HUD (clear plastic screen above gauges):** Supports turn arrows and distances; street names are not supported by the combiner hardware.
- ➖ **No HUD:** All other tweaks (themes, touchscreen while driving, Android Auto wireless/audio fixes, Fuel Consumption, games) still work normally.
- **Stock MZD Connect only (not Android head units):** **Android Auto Mod** and **CarPlay HUD Mod** work **only with the stock Mazda MZD Connect CMU** (including aftermarket 10.25" / 12.3" replacement screens when viewing the stock MZD system over LVDS). They do **not** work with navigation apps or Android Auto / CarPlay running on an aftermarket Android head unit's Android OS side.

---

## 2. 📌 Supported Firmware Versions: `74.00.324` / `74.00.324A`, `74.00.331` / `74.00.331A`, `74.00.332` / `74.00.332A`, and `74.00.333` / `74.00.333A`

Supported firmware versions and their verification basis:
- **Firmware `74.00.324` / `74.00.324A`**: **`EU` (`EU N`)**, **`NA` (`NA N`)**, **`JP` (`JP M`)**, and **`4A` / `ADR` (`4A N`)** — verified on a vehicle and/or on a firmware update file or a CMU system backup.
- **Firmware `74.00.331` / `74.00.331A`**: **`4A` / `ADR` (`4A N`)** — verified against a CMU system backup
- **Firmware `74.00.332` / `74.00.332A`**: **`4A` / `ADR` (`4A N`)** — verified against a CMU system backup
- **Firmware `74.00.333` / `74.00.333A`**: **`4A` / `ADR` (`4A N`)** — verified on a vehicle and/or on a firmware update file


> [!NOTE]
> Region **`CH`** is **unsupported** (China-market head units using `KD5J-*`, `GW3S-*`, or `GW7D-*` firmware branches—including Desay SV units—are **unsupported**; see *China-Market Infotainment Head Units* in Section 1). Regions **`EU`**, **`NA`**, **`JP`**, and **`4A` / `ADR`** are covered by the verified OEM fingerprint catalog (`74.00.324` EU/NA/JP/4A/ADR and `74.00.331` / `74.00.332` / `74.00.333` 4A/ADR). If your unit still has a regional variant whose stock file differs from the catalog, you can submit its checksums as described under *Contributing regional checksums* below.

### 🔍 How to Check Your Current Firmware Version
1. On your Mazda screen, open **Settings**.
2. Go to the **System** tab on the far right.
3. Select **About** > **Version Information**.
4. Look at **OS Version**:

![Checking OS Version in Mazda Connect Version Information](images/mzd-connect/mzd-version.png)

If it shows **`74.00.324 ...`**, **`74.00.324A ...`**, **`74.00.331 ...`**, **`74.00.331A ...`**, **`74.00.332 ...`**, **`74.00.332A ...`**, **`74.00.333 ...`**, or **`74.00.333A ...`**, you are ready to go!

> [!NOTE]
> **What does the MZD Tweaks installer check automatically?**
> Firmware-specific tweaks in the **MZD Tweaks** installer automatically read `/jci/version.ini` on your car and check for a supported version (`74.00.324`, `74.00.331`, `74.00.332` or `74.00.333`, which also match the `A` revision suffix builds under the hood). If your firmware does not match, those tweaks are marked **Unavailable** (`Requires firmware 74.00.324, 74.00.331, 74.00.332, 74.00.333.`) and refuse to modify any files, while firmware-independent tools (**Backup System** and **Scripts Runner**) remain available on any firmware. Checking **About > Version Information** on the car screen beforehand is still important so you know your exact region code (`EU N`, `NA N`, `4A N`, or `JP M`) and whether your region-specific target files are covered.

![Installer on unsupported firmware 74.00.300A EU N with every tweak Unavailable](images/installer/installer-unsupported-firmware.png)

### 📜 Other Firmware Versions

If your car is on any firmware other than `74.00.324` / `74.00.324A`, `74.00.331` / `74.00.331A`, `74.00.332` / `74.00.332A`, or `74.00.333` / `74.00.333A`, update to **`74.00.324`** (or stock **`74.00.333`** on `4A` / `ADR` units where provided) first:

#### Older than v74
- **v31 / v33 / v51 era** (`31.00.100`, `33.00.500`, `51.00.351`): Early 2014–2015 factory builds. Units this old cannot jump straight to v70/v74 and require an intermediate update (typically to v55/v59 or `70.00.100`) first.
- **v55 / v56 era** (`55.00.650`, `55.00.753`, `56.00.511`, `56.00.513`): Very common on 2015–2016 vehicles. Popular in the modding community because USB-based tweaks (like MZD-AIO) could be installed directly without serial access.
- **v59 era** (`59.00.443`, `59.00.449`, `59.00.502`, `59.00.504`, `59.00.545`): The final pre-CarPlay/Android Auto branch.
  - `59.00.502` is the well-known cutoff where Mazda patched easy USB root access.
  - `59.00.504` is very commonly seen as the **Fail-Safe** recovery partition version even on cars updated to v70 or v74.
- **v70 era** (`70.00.021`, `70.00.100`, `70.00.335`, `70.00.352B`, `70.00.367`): Introduced Apple CarPlay and Android Auto support (when paired with the upgraded USB hub).
  - `70.00.100` is the widely used stepping-stone version (the last v70 build using the older two-file failsafe + reinstall format).
  - `70.00.335` introduced the single-file `.up` update format and further locked down system access.
  - `70.00.367` was the final major v70 release before v74.
- **Earlier v74 builds prior to `.324`** (`74.00.200`, `74.00.230`, `74.00.310`, `74.00.311`): **Not** compatible with MZD Tweaks — update to `74.00.324` first.

#### Newer than `74.00.324`
- **`74.00.324` / `74.00.324A`** is the **final official standalone update** Mazda released for Gen 1 MZD Connect, with regional update images for `EU`, `NA`, `4A`, and `JP`.
- **`74.00.331` / `74.00.331A`** and **`74.00.332` / `74.00.332A`** (most often reported as `74.00.331 4A N` / `74.00.332 4A N`) are **also supported** by MZD Tweaks. They were never released as standalone `.up` update packages and appear pre-installed on late-production or replacement CMUs in `4A` markets (often tied to factory wireless CarPlay hardware). Cars already running `74.00.331` / `74.00.331A` or `74.00.332` / `74.00.332A` do **not** need to downgrade to `74.00.324`.
- **`74.00.333` / `74.00.333A`** (`4A` / `ADR` (`4A N`) market export mass update) is **also supported** by MZD Tweaks. Cars already running `74.00.333` / `74.00.333A` do **not** need to downgrade to `74.00.324`.

### 🏷️ Naming Convention Explained (`74.00.324A` vs `74.00.324` vs `EU` vs `N`)

A full Mazda Connect firmware identifier follows the pattern:

**`[Major].[Minor].[Build][Revision]` `[Region]` `[Nav Suffix]`** (for example, `74.00.324A EU N`, `74.00.331A 4A N`, `74.00.332A 4A N`, or `74.00.333A 4A N`).

- **`A` vs no letter (The Revision Letter)**
  - The trailing letter (`A`, `B`, etc.) indicates a minor **build revision/iteration** of the package.
  - For `.324`, `.331`, `.332`, and `.333`, **`74.00.324` / `74.00.324A`, `74.00.331` / `74.00.331A`, `74.00.332` / `74.00.332A`, and `74.00.333` / `74.00.333A` match the same underlying version check** (`74.00.324`, `74.00.331`, `74.00.332`, or `74.00.333`) and **work with MZD Tweaks**. The difference you see is mostly a regional display quirk on the car's *About → Version Information* screen: North American (`NA N`) units usually display the letter (`74.00.324A`), while European (`EU N`) and `4A N` units typically omit the patch letter on screen (`74.00.324`, `74.00.331`, `74.00.332`, or `74.00.333`), even when flashed from a `.324A` or `.333A` update file, or factory-installed as `.331A`.
- **Region Codes (`EU`, `NA`, `4A`, `JP`, `CH`)**
  - **`EU`**: Europe and the UK (includes European language packs and DAB/DAB+ digital radio support).
  - **`NA`**: North America — US, Canada, Mexico, Puerto Rico (includes SiriusXM satellite radio and North American FM tuning steps).
  - **`4A`** *(often labeled **`ADR`** in filenames/guides)*: Rest of World / Export — Australia, New Zealand, Middle East, South America, South Africa, and Asia excluding Japan/China.
  - **`JP`**: Japan domestic market (supports Japan's 76–95 MHz FM band).
  - **`CH` / `HK`**: China / Hong Kong.
  - *Note:* Always install firmware matching your vehicle's region — flashing a different region's firmware can disable region-specific features like DAB or SiriusXM and misconfigure FM radio bands.
  - *Contributing regional checksums:* If your unit has a regional stock file variant that is not yet in the catalog, you can help add it **without sharing firmware archives** by running **Tools > Backup System** on an unmodified stock CMU (or running `md5sum` on the paths listed in `usb/tweaks/restore-system/assets/oem-catalog.tsv`) and sharing only the resulting MD5 checksum list together with your exact **Version Information** string in an issue or discussion. Do not upload full firmware dumps, private keys, or personal logs.
- **The Trailing Letter (`N` vs `M`)**
  - Denotes the **navigation (SatNav) software vendor** built into the firmware:
  - **`N`**: **NNG** (the iGO navigation platform used globally across `EU N`, `NA N`, and `4A N`).
  - **`M`**: **Micware** (the navigation system used exclusively in Japan on `JP M` units).

### ⚠️ MZD-AIO (AIO Tweaks) & Other Tweak Projects Compatibility

**MZD Tweaks** is **not** compatible with **MZD-AIO (AIO Tweaks)** or standalone legacy tweak installers.
- > [!CAUTION]
  > **DO NOT INSTALL AIO Tweaks "No More Disclaimer" and "Order of Audio Sources List" mods on `74.00.324` firmware or newer** if you don't want to lose **CarPlay WiFi** and additional improvements to CarPlay and Android Auto. See [MZD-AIO tweak on FW 74+ | Page 16 | Mazda 3 Forum](https://www.mazda3revolution.com/threads/mzd-aio-tweak-on-fw-74.252435/page-16?post_id=2607828#post-2607828).

### 🧭 Restore Procedure (Step by Step)

Follow the steps in order. Skip any step that does not apply to your CMU.

1. **MZD-AIO Full Restore, only if MZD-AIO was ever installed on this CMU.** Run the Full Restore from the MZD-AIO desktop app as described in *How to Run MZD-AIO (AIO Tweaks) Full Restore* below. Skip this step if you never used AIO Tweaks.
2. **Tools > Restore System, for `74.00.324`, `74.00.331`, `74.00.332`, and `74.00.333` alike.** Choose **All MZD Tweaks** (default). Choose **Everything, including other mods** only when the System check or a blocked tweak names another mod, such as an upstream OEM AA Mod or CarPlay HUD Mod. Restart the CMU when prompted. See [Restore System](Tweak-Restore-System).
3. **Re-flash `74.00.324` or `74.00.333`, only if the CMU is not already on stock firmware.** If the CMU already runs the stock firmware for your region, and the System check after step 2 is clean, skip the re-flash. Otherwise re-flash the firmware that matches your region and version, as described in *How to Update Your CMU to `74.00.324`* (Section 3).
4. **Install your MZD Tweaks again** from the USB drive, after the restart.

> [!NOTE]
> A re-flash rewrites all of `/jci`, so use it only when the restore cannot fix the CMU: the System check still reports a problem, or the restore stops with a message.

### 🔀 When to Uninstall with the Upstream Installer vs. When to Re-flash `74.00.324`

| Situation | Recommended Action | Why |
| --- | --- | --- |
| You installed a **standalone tweak** (`oem-aa-mod`, `mazda-carplay-hud`, `fuel-consumption.sh` from v1.0.x) and still have its original installer | **Uninstall using the original upstream installer** | Removes that specific mod cleanly and quickly without a ~40-minute firmware flash. Step-by-step guides are on [Android Auto Mod](Tweak-Android-Auto), [CarPlay HUD Mod](Tweak-CarPlay-HUD), and [Fuel Consumption Ending Screen](Tweak-Fuel-Consumption-Ending). |
| You installed **MZD-AIO (AIO Tweaks)** in the past (especially *No More Disclaimer* or *Order of Audio Sources List*), or no longer know which legacy tweaks were applied | **First run MZD-AIO's Full Restore script, then re-flash stock firmware (`74.00.324` or `74.00.333`)** | Firmware flashing alone does not always wipe every extra file AIO leaves behind (such as apps or custom files outside what the update overwrites). Running AIO's **Full Restore** first removes those leftover files, and re-flashing stock firmware restores a guaranteed stock `/jci` partition (including files needed for **CarPlay Wireless**). |
| A tweak reports **Broken installation** or missing/mismatched OEM backups and **Restore System** cannot restore it | **Re-flash stock firmware (`74.00.324` or `74.00.333`)** | Rebuilds stock `/jci` system files cleanly so MZD Tweaks' checksum checks pass. |
| You are running firmware older than `74.00.324` (`59.xx`, `70.xx`, `74.00.200`–`.311`) | **Uninstall existing tweaks first, then update to `74.00.324`** | Required before any MZD Tweaks worker can run, and prevents leftover modifications from carrying over after the firmware update. |

#### 🧹 How to Run MZD-AIO (AIO Tweaks) Full Restore

1. **Open the MZD-AIO desktop app** on your computer.
2. **Select Full Restore:** Open the **Full Restore** (Full Restore System) option from the left-side menu or the dropdown menu next to **Start Compilation**.
   - *Note:* Do **not** rely on Mazda's built-in **Settings → System → Factory Reset** — that only clears user data (Bluetooth pairings, presets, favorites) and does not remove AIO tweaks or files.
   - *Custom colors note:* MZD-AIO's Full Restore does **not** restore custom infotainment color themes automatically. If you changed the accent color with AIO, also compile and run the **Custom Infotainment Colors** tweak set back to **Red (Default)**.
   - *Alternative inside the car:* If the AIO Tweaks app is still installed on the CMU, it also has a **Restore System** option inside the app, though the USB **Full Restore** script from the desktop app is preferred for removing leftover tweaks and apps cleanly.
3. **Compile to a clean FAT32 USB drive:** Format a USB flash drive as **FAT32** and let MZD-AIO compile the Full Restore files directly to the **root** of the USB drive (not inside an enclosing folder).
4. **Run the restore in your car:**
   - Put the car in **ACC mode** (or start the engine so power stays on), wait for Mazda Connect to finish booting, and plug the USB drive into the primary USB port.
   - Follow the on-screen prompts to run the restore script and wait until it finishes.
5. **Remove the USB and reboot the CMU:** Unplug the USB drive and hold **Nav + Mute + Back** for about 10 seconds to hard-reboot Mazda Connect.
6. **Then restore and flash, only if needed:** Run **Tools > Restore System** as described in *Restore Procedure* above, then re-flash `74.00.324` or `74.00.333` only if the CMU is not already on stock firmware. See Section 3 below.

---

## 3. 🔄 How to Update Your CMU to `74.00.324`

> [!IMPORTANT]
> **Uninstall existing tweaks and modifications first!** Before flashing a new firmware version, uninstall any previously installed tweaks using their original installer (including MZD-AIO's **Full Restore** script if you ever used AIO Tweaks). Some modifications and extra files are **not** fully wiped by firmware flashing and can carry over or cause conflicts on `74.00.324`.

### ⬇️ Where to Get the Firmware Files
Download the official `74.00.324` update package matching your region (EU, NA, 4A, or JP where available) from the Mazda3Revolution community thread:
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
   - **If your current version is `70.00.100` or older:** Install the **Fail-Safe Package** first, wait for **Install Successful** -> **OK**, press and release the brake/clutch pedal once to reset the 25-minute timer, then repeat step 7 and select **Reinstallation Package** -> **Install**. (Very old `v31` / `v33` / `v51` builds must update to an intermediate version such as `v55`/`v59` or `70.00.100` first before jumping to `74.00.324`.)
9. **Wait ~40 minutes (set a 25-minute timer!):**
   - The screen will show *"Preparing to update"*, then a black/white screen, then a progress bar from `0%` to `100%`.
   - **At ~25 minutes, press and release the brake pedal (automatic) or clutch pedal (manual)** so ACC power does not turn off automatically!
10. **Finish & sleep:**
    - When you see *"software Install was successful. Please turn ACC off..."* (or *"Please restart"*), **do NOT start the engine** — just press the Start button to turn **OFF** without touching the pedals.
    - Unplug the USB stick, close all doors, lock the car, and keep keys 5+ meters away for **3 minutes**.
11. **Verify:** Unlock, enter **ACC mode**, wait 1 minute without touching anything, then check **Settings > System > About > Version Information** to confirm `74.00.324`. Turn the car **OFF** and reinsert your Navigation SD card.

Once your CMU shows **`74.00.324`** (or **`74.00.331`** / **`74.00.332`** / **`74.00.333`** on `4A` / `ADR` units), head to 🚀 [Getting Started](Getting-started)!
