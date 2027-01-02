# 🤖 Android Auto Mod

*Part of [All Tweaks](Tweaks) (System)* · Version **2.2.0** (bundles OEM AA Wireless Mod **2.2.0**) · Firmware **74.00.324 / 74.00.331 - 333**

Unlocks touchscreen input while driving in Android Auto, forwards turn-by-turn navigation, lane guidance, street names, and Android Auto speed limits to the Active Driving Display (HUD), keeps factory SD-card speed limits as a fallback, enables Android Auto Wireless, and fixes cut-off navigation voice prompts.

## ✨ Features

- **Touchscreen unlock**: Enables touch input while parked and moving in Android Auto (when paired with [Touchscreen While Driving](Tweak-Touchscreen-While-Driving)).
- **HUD navigation**: Displays turn directions, lane recommendations, and street names from Google Maps, Waze, and Yanosik on the Active Driving Display (Windshield and Combiner HUD).
- **Speed limit recognition**: Reads posted speed limits off the Android Auto screen (Google Maps EU, Google Maps US - experimental, Waze EU) and displays them on the HUD — working both **with a Navigation SD card** (using OEM nav as a fallback) and **without a Navigation SD card** — and feeds cars with factory camera TSR so speed limits also flow to the instrument cluster.
- **Android Auto Wireless**: Supports built-in 2.4 GHz or external USB 5 GHz Wi-Fi adapters (pair with [TP-Link Archer T2U Wi-Fi 5GHz RTL8811AU Driver](Tweak-TP-Link-RTL8811AU) for 5 GHz).
- **Media control & audio fixes**: Pauses music when muted and resumes on unmute, prevents unwanted auto-play, and uses a low-latency ALSA audio pipeline with amp mix hold to prevent clipped navigation voice prompts.
- **Display scaling**: Supports factory 7-inch and 8-inch screens as well as aftermarket 10.25-inch and 12.3-inch displays.
- **Google Automotive Link (GAL) v1.6 support**: Protocol negotiation for modern Android Auto capabilities.

| HUD Navigation & Touchscreen | Android Auto Wireless |
| --- | --- |
| ![Android Auto HUD Navigation and Touchscreen](images/android-auto/aa-feature-hud-touch.jpg) | ![Wireless Android Auto](images/android-auto/aa-feature-wireless.jpg) |

## ⚙️ Settings

### 💿 Installer Settings
Configurable in the MZD Tweaks installer or via `user/android-auto/settings.conf` (validated against the manifest schema's numerical bounds and choice options):

| Setting | Type | Default | Description |
| --- | --- | --- | --- |
| `resolution_dpi` | Number (`100`–`240`) | `141` | Display DPI. Common values impacting layout: `103`, `113`, `122`, `141`, `153`, `160`, `171`. Lower values (e.g. `122`) enable split-screen layout; higher values enlarge UI elements. |
| `resolution_par` | Choice | `10670` | Pixel aspect ratio: factory 7-inch (`10871`), factory 8-inch (`10670`), aftermarket 10.25-inch (`15880`), aftermarket 12.3-inch (`15770`). |

### 📱 Applications Menu GUI (`libpatch.conf`)
Once installed, open **Applications > Android Auto Settings** directly on your Mazda screen to manage runtime library settings without plugging in a USB drive:

| Display & Wireless | Wireless Options | Wi-Fi Adapter |
| --- | --- | --- |
| ![Display and Wireless](images/android-auto/aa-settings-display-wireless.png) | ![Wireless Options](images/android-auto/aa-settings-wireless-options.png) | ![Wi-Fi Adapter](images/android-auto/aa-settings-wifi-adapter.png) |

| Wi-Fi Channels | AA Wireless Info |
| --- | --- |
| ![Wi-Fi Channels](images/android-auto/aa-settings-wifi-channels.png) | ![AA Wireless Info](images/android-auto/aa-settings-wireless-more.png) |

| Navigation | Audio | Bluetooth Pairing |
| --- | --- | --- |
| ![Navigation](images/android-auto/aa-settings-navigation.png) | ![Audio](images/android-auto/aa-settings-audio.png) | ![Bluetooth Pairing](images/android-auto/aa-settings-bluetooth-pairing.png) |

- **Reboot to apply changes** (first row): Enabled only after a setting is changed in this list and while no save is in progress (reverting a setting back to its previous value disables it again). Changes made outside the list (over SSH or by reinstalling) need their own reboot. Selecting it asks for confirmation (**No** preselected; **Yes** reboots MZD via the local GUI service). If the reboot request fails, a notification asks you to hold **NAV + MUTE** manually.

#### 🖥️ Display
- **Resolution DPI** (`resolution_dpi`: `100`–`240`, step `1`, default `141`): Controls Android Auto render density using a native stepper (`styleStep`). Lower values (e.g. `122`) enable split-screen view; higher values enlarge UI elements. Safely disabled and ignores input if the saved package or configuration cannot be read/validated; shows a spinner while saving; requires a CMU reboot.
- **Touchscreen in Android Auto** (`touch`): Enables touchscreen in the Android Auto interface. Requires the Touchscreen While Driving tweak.

#### 📶 Wireless Connection
- **Android Auto Wireless** (`wireless`): Turns wireless Android Auto on or off and opens a subpage with the **Wi-Fi adapter** (`aa_iface`), **Wi-Fi channel** (`aa_channel`), and **Read more about AA Wireless** options (defaults to **MZD built-in 2.4 GHz** on channel `6`). The adapter and channel options are only available when wireless Android Auto is turned on, and switching adapters automatically resets an incompatible channel to that adapter's default. Changes are saved when leaving the subpage and take effect after a CMU reboot. The phone receives the Wi-Fi name (`aa_ssid`, default `MazdaAA`) and auto-generated password (`aa_psk`) automatically over Bluetooth, so you do not need to enter them.
  - **MZD built-in 2.4 GHz** (`wlan0`): Uses the car's built-in Wi-Fi radio. Both **Wi-Fi Connected Services** and **Apple CarPlay (CarPlay Wireless / CPW)** must be turned off in **Settings > Devices > Network Management (Wi-Fi)** because CarPlay Wireless shares the same radio (if the [CarPlay Wireless](Tweak-CarPlay-Wireless) tweak is installed, you can also disable it without uninstalling by creating `/data_persist/wcp_force_off` and rebooting). Several phones can stay paired with Mazda Bluetooth, but only one of them should have Bluetooth turned on while they are within range of the car. The main settings page shows a warning if MZD Wi-Fi or CPW is not turned off, and another if more than one phone is paired. Select a warning to open the MZD Network Management or Bluetooth settings (MZD blocks Network Management while driving, so you then stay on the **Devices** tab). To keep SSH access, reinstall the SSH tweak with MZD Wi-Fi turned off.
    - **Channels** (`aa_channel`): `1`–`11` (standard, works everywhere; **`1`, `6`, `11`** are the best choices, default `6`) and `12`–`13` (EU/Japan only; not allowed in the US).
  - **External USB 5 GHz** (`wlan1`): Uses a supported external USB Wi-Fi network adapter (such as a TP-Link Archer T2U — not an Android Auto Wireless dongle) and requires the [TP-Link Archer T2U Wi-Fi 5GHz RTL8811AU Driver](Tweak-TP-Link-RTL8811AU) tweak to be installed.
    - **Channels** (`aa_channel`): `36`, `40`, `44`, `48` (**best compatibility**, works everywhere; default `36`) and `149`, `153`, `157`, `161`, `165` (no radar check; not legal everywhere).
  - **Connecting / troubleshooting**: Pair all your phones with Mazda Bluetooth again: unpair them in MZD Bluetooth settings, remove Mazda from the Bluetooth devices of each phone, reboot MZD (hold **NAV + MUTE**) and pair them (reboot once more if it still does not connect). Several phones can stay paired, but keep Bluetooth turned on in **only one** of those within range of the car. Do not use MZD's built-in wireless Android Auto at the same time as an external AAW USB dongle or aftermarket wireless hub: either keep **Android Auto Wireless** turned off in MZD when using a dongle/hub, or unplug the dongle / disable hub wireless when using MZD's wireless Android Auto (built-in 2.4 GHz or an external USB 5 GHz Wi-Fi adapter).
  - **CMU CPU stability**: On lower-powered **792 MHz** CMU units, the wireless connection may drop out and be less stable. Dropouts can also happen on **996 MHz** units, though less often.
- **Enable AAW on non-AA USB hub** (`aa_hub_override`): Reports an AA-capable USB hub to the system so cars with a legacy non-AA USB hub can use **Android Auto Wireless (AAW)**. Wired Android Auto still requires an AA USB hub; cars that already have an AA USB hub are unaffected. With a legacy non-AA USB hub, the CarPlay tile may show too and the USB diagnostics service may store a USB fault code.

#### 🧭 Navigation
- **Show navigation on HUD** (`hud`): Forwards turn-by-turn arrows and distance to the HUD. When off, navigation stays on the center display only.
- **Show speed limit with Nav SD** (`hud_transport`: `svcnavi` = ON, `vbs` = OFF): Routes HUD data through `svcnavi` so Mazda SD-card speed limits stay visible alongside AA directions. Turn off (`vbs`) only if your car has no factory navigation SD card and turns fail to display.
- **Show street name on HUD** (`force_street_name`): Forces upcoming street names onto the HUD even in regions (such as Europe) where factory firmware hides them; maneuver arrows and countdowns work regardless. Compatible with **windshield color HUD only**.
- **Fix accented HUD letters** (`hud_fold_latin`): Replaces accented letters (such as Vietnamese or Eastern European diacritics) with base letters so they do not appear as blank spaces due to limited HUD font support.
- **Detailed HUD turns & lanes** (`use_protocol_v1_6`): Enables Google Automotive Link (GAL) 1.6 for lane recommendations, detailed junction maneuvers, and distance countdowns.
- **Show roundabout exit number** (`roundabout_prepend_exit_number`): Prepends the exit number before the street name (e.g. `"(2) Main St"`) when exit angles are not provided by the navigation app (Waze). Compatible with **windshield color HUD only**.
- **Show HUD turns within** (`hud_maneuver_max_distance_m`: `500`, `1000`, `1500`, `2000`, `3000`, `5000`, `7500`, `10000`, `20000`, `0` = **Always**): Hides arrows, distance, and street name on long highway stretches until within the selected distance. Opens a dedicated single-choice submenu with checkmarks where selecting saves and returns.
- **Cluster compass always on** (`compass_always_on`): Keeps the instrument cluster digital compass active at low speed and preserves direction when stopped.

#### 🚦 Speed Limit Recognition
- **Show speed limit from AA navigation** (`aa_speed_limit`, default `false`): Because Android Auto's protocol does not send posted speed limits, a separate low-priority reader (`aa_splimit`, `SCHED_IDLE`, ≤1% CPU cap) reads the speed-limit sign directly off the Android Auto video overlay (`/dev/fb1`) while AA is open on screen and feeds it to `libpatch-blmjciaapa.so`. When turned off, `aa_splimit` exits immediately at boot and uses zero resources. Requires a **color HUD** (windshield or combiner color HUD; unsupported on monochrome HUDs or vehicles without a HUD) and **Show navigation on HUD** (`hud = true`), and merges with OEM navigation when **Show speed limit with Nav SD** (`hud_transport = svcnavi`) is on. Automatically scales sign geometry to your configured DPI and PAR (including widescreen aftermarket displays) and supports both Android Auto `coolwalk` and the 2026 `cielo` redesign. If no valid sign reader profile folders exist under `speed_limit/`, the option is disabled automatically on install and in the UI.
  - **How HUD, Instrument Cluster (IC), Nav SD card, and TSR camera work together**:
    - **Replaces OEM nav speed limits (does not enable TSR on its own)**: Data flows through the exact same path as factory Mazda navigation speed limits. The HUD can display both base OEM nav speed limits and camera TSR signs (with camera signs taking precedence), while the **Instrument Cluster (IC)** displays only TSR messages produced by the Forward Sensing Camera (FSC). If your car already has factory TSR active in the camera/as-built, AA speed limits automatically flow to **both the HUD and the IC**; if your car does not have TSR activated, this mod does not enable IC TSR on its own.
    - **Camera signs always take priority**: If the camera sees nothing and AA shows `50 km/h`, the HUD/IC displays `50 km/h`. If the camera sees a `30 km/h` road sign while AA shows `50 km/h`, the camera's `30 km/h` wins.
    - **With vs. without a Navigation SD card**: With a Nav SD card inserted, AA speed limits take precedence while visible and the OEM Nav SD limit acts as a fallback whenever AA shows none (or goes stale after 60 s). Without a Nav SD card (unplugged), AA still provides speed limits and tells the TSR camera that navigation data is available along with the current country, so camera-based TSR can continue working seamlessly.
  - **Units (`km/h` / `mph`) and country detection**: Units are not read from the sign text; instead, `libpatch-blmjciaapa.so` looks up the car's GPS position in `speed_limit/countries.bin` (switching automatically at borders, e.g., `mph` in GB/US and `km/h` elsewhere, falling back to the car's market setting before the first GPS fix).
  - **Advisory only**: Values are read from the navigation app's screen (multiples of 5 from `5` to `180`, committed after two equal reads). They can be wrong (misread or outdated map data) or delayed (up to ~15 s while a changed sign is unreadable, or up to 60 s if the reader stops), and units can briefly lag near borders. Posted road signs always take precedence.
- **Sign reader profiles** (`aa_speed_limit_flavors`, default `Auto`): Only enabled while **Show speed limit from AA navigation** is on. Lists every valid sign reader profile folder (containing `flavor.conf`) inside `speed_limit/` — bundled with **Google Maps** (EU red ring, and the US black-framed rectangle, which is experimental and not yet tested while driving) and **Waze** (EU orange-red ring; no US or `cielo` anchors yet).
  - **Auto** (empty value): Tries all installed profiles in priority order and locks onto whichever app reads the sign so switching apps costs only one changeover.
  - **Custom**: Open **Sign reader profiles**, enable **Enable custom order**, press the commander knob on a profile, and rotate to put your most frequently used navigation apps first. Leaving the subpage with **Enable custom order** on saves the profile list in that order (e.g., `waze,google_maps`), and any profiles added later automatically follow after your list.

#### 🔊 Audio
- **Pause media when muted** (`mute_pauses_phone`): Pauses music, podcasts, or audiobooks on mute and resumes on unmute.
- **Force play on unmute** (`unmute_starts_playback`): Sends a play command on every unmute even if playback was not paused by mute.
- **Prevent car media auto-play** (`block_headunit_media_play`): Stops Android Auto from auto-starting music on connect by car or on audio source switches.
- **Fix cut-off navigation voice** (`aa_audio_low_latency`): Keeps the car audio channel ready so Google Maps/Waze voice prompts are not clipped at the start or end.

#### 📡 Bluetooth Pairing
- **Allow unknown wireless adapters** (`bt_pairing_bypass_all_devices`): Allows aftermarket wireless AA dongles not in the recognized devices list to connect. Enable if a wireless adapter gets stuck connecting.
- **Show wireless adapter name** (`bt_pairing_show_device_notification`): Displays a temporary pop-up notification with the USB device name reported by the connected adapter.
- **Forget Android Auto devices**: After a confirmation, clears every answer given in MZD's **"Enable Android Auto"** pop-up (**Agree** and **Disagree**). All devices are forgotten at once. At the next USB connection of a phone or wireless dongle the pop-up is shown again. Use it when Android Auto was refused or unchecked in **Settings > Devices** and cannot be turned back on.
  - Phones connected through built-in Android Auto Wireless do not get the pop-up: they are stored as allowed again when they next connect.
  - Bluetooth pairings, CarPlay devices and the settings in this list are not changed, and no reboot is needed. If MZD asks you to turn the ignition off to save, do so normally; a forced reboot can bring the devices back.
  - While **Detailed HUD turns & lanes** is on, the pop-up of a forgotten dongle can be covered before you can answer. See the steps in Troubleshooting. This option has not been tried in a car yet.

#### 💾 Settings Persistence & Overrides
Settings are read each time the list opens (nothing is read at MZD boot) and atomically written to `/tmp/mnt/data_persist/mzd-tweaks/shims/android-auto/libpatch.conf` via the secure local GUI service (changes apply after a reboot). Each change shows **Saving settings...** then **Settings saved** (or reloads saved values on error); leaving with pending changes shows **Reboot to apply changes** (an in-progress save finishes in the background).

You can also place a replacement **`libpatch.conf`** on your USB drive at `user/android-auto/libpatch.conf` (see [User Settings](User-settings)). It replaces `assets/libpatch.conf` entirely (it is **not merged**; omitted options will not be present; max **64 KB / 65,536 bytes**), is validated, copied into the persistent package snapshot, verified byte-for-byte, and counted toward persistent storage free-space checks.

## ✅ Compatibility

- Requires **MZD Connect 1** on firmware **74.00.324** (`74.00.324A`), **74.00.331** (`74.00.331A`), **74.00.332** (`74.00.332A`), or **74.00.333** (`74.00.333A`) (see [Compatibility & Firmware Update](Compatibility-and-Firmware-Update) for supported models).
- **Will my car gain Android Auto (AA) or Android Auto Wireless (AAW)?**
  - **Both cars with wired OEM Android Auto (AA USB hub) and cars without OEM Android Auto (legacy non-AA USB hub) gain Android Auto Wireless (AAW) functionality. A legacy non-AA USB hub will not gain a wired Android Auto (AA) connection:**
    - **If your car does NOT have OEM Android Auto** (legacy non-AA USB hub): firmware `74.00.324` / `74.00.331` / `74.00.332` / `74.00.333` already includes Mazda's native Android Auto stack, so installing **Android Auto Mod** (with **Enable AAW on non-AA USB hub** enabled by default) gives you **Android Auto Wireless (AAW)** (via the CMU's built-in 2.4 GHz Wi-Fi or an external 5 GHz USB Wi-Fi adapter), alongside touchscreen while driving, HUD navigation, and audio/media fixes — without requiring an upgraded CarPlay/AA USB hub. Wired **Android Auto (AA)** over USB is **not** supported on a non-AA hub.
    - **If your car already has wired OEM Android Auto** (AA USB hub installed): installing **Android Auto Mod** keeps wired AA and **adds native Android Auto Wireless (AAW)**, touchscreen while driving, HUD navigation, and audio/media fixes.
- **Stock MZD Connect only (not Android head units):** Works only with **stock MZD Connect** (including aftermarket 10.25" / 12.3" replacement screens when viewing the stock MZD system over LVDS). It does **not** work with navigation apps or Android Auto running natively inside an aftermarket Android head unit's Android OS side.
- **Windshield Color HUD (`WHUD_color`)**: Fully supported (turn arrows, distances, lane guidance, street names, and SD speed limits). If the CMU language is Hungarian (`Display Characters = 21`), preflight recommends installing [Instrument Cluster and HUD Language](Tweak-Cluster-Language) with English; this warning does not block Android Auto Mod installation.
- **Combiner HUD (`CHUD_color` / `CHUD_mono`)**: Supports turn arrows and distances; street names are not supported on combiner hardware. In addition, the early monochrome/blue combiner HUD (`CHUD_mono`) does not support displaying SD-card speed limits alongside AA navigation.
- **Turn-by-turn navigation only (no map on HUD)**: Does **not** display a map on the HUD — it only displays turn-by-turn navigation in the exact same way as stock Mazda navigation. If your stock navigation does not display something on the HUD, this tweak will not display it either.
- **No HUD**: Touchscreen, wireless, and audio fixes all work normally.

## 🔧 Common Issues & Solutions

- **Touchscreen works only when parked**: Install [Touchscreen While Driving](Tweak-Touchscreen-While-Driving) as well — AA touch uses Mazda's system-wide speed lock.
- **Disappearing or missing street names on HUD**:
  - Turn on **Show street name on HUD** (`force_street_name = true`) in **Android Auto Settings**.
  - Cars imported from North America into Europe with changed language may have street info disabled in hidden menus — install [HUD Hidden Street Name Menu](Tweak-HUD-Street-Name) (color windshield HUD).
  - Some CMU languages (such as Hungarian, `Display Characters = 21`) lack full HUD street-line font support — set the cluster/HUD to English with [Instrument Cluster and HUD Language](Tweak-Cluster-Language), while keeping the CMU interface in its original language.
  - Turn on **Fix accented HUD letters** (`hud_fold_latin = true`) if diacritics appear as blank spaces.
- **Wrong roundabout exit arrow in Waze**: Waze omits exact exit angles over the AA protocol, so the HUD shows a best-guess arrow. Turn on **Show roundabout exit number** (`roundabout_prepend_exit_number = true`) to prepend the exit number before the street name (e.g. `"(2) Main St"`).
- **Stretched image on aftermarket 10.25-inch displays**: Because 1920×720 screens stretch the stock 800×480 CMU output at the default `10670` PAR, set `resolution_par` to `15880` and `resolution_dpi` to `153`.

  ![Android Auto on a 10.25-inch widescreen display with corrected aspect ratio](images/widescreen/widescreen-android-auto-real-picture.jpg)
- **UI elements too small or crowded in divided screen mode**: Very low DPI values (such as `103`) can hide turn details or shrink touch targets. Use `122` for split screen (or adjust in the AAWireless companion app), and `153` on 10.25-inch displays with corrected PAR.
- **Wireless AA adapters, dongles & AI boxes (Carlinkit, P3.2, AAWireless)**:
  - Do not run MZD's built-in AAW at the same time as an external AAW USB dongle or aftermarket wireless hub: disable **Android Auto Wireless** in MZD when using a dongle/hub, or unplug the dongle / disable hub wireless when using MZD AAW (built-in 2.4 GHz or an external USB 5 GHz Wi-Fi network adapter like TP-Link Archer T2U).
  - For unrecognized wireless AA dongles, enable **Allow unknown wireless adapters** (`bt_pairing_bypass_all_devices = true`) if pairing stalls or wireless HUD fails.
  - Standalone Android boxes (P3.2, Carlinkit TBox) must connect using native Android Auto protocol (AA icon top-left on the Mazda home screen); CarPlay emulation is not affected by this tweak.
- **Built-in 2.4 GHz AAW fails to connect or drops**:
  - Turn off MZD Wi-Fi **and MZD built-in CarPlay Wireless (CPW)** — make sure both **Apple CarPlay (CarPlay Wireless / CPW)** and **Wi-Fi Connected Services** are disabled in MZD **Settings > Devices > Network Management (Wi-Fi)** (built-in CarPlay Wireless uses the same `wlan0` radio and blocks built-in 2.4 GHz AAW).
  - If several paired phones are within Bluetooth range of the car, turn Bluetooth **off on all but one** of them. They can stay paired.
  - If it still does not connect, unpair all phones in MZD's Bluetooth settings and remove Mazda from the Bluetooth devices of each phone, reboot MZD (**NAV + MUTE**), then pair them again (reboot once more if AAW still does not connect).
  - Lower-powered **792 MHz** CMU units are more prone to AAW dropouts/instability than **996 MHz** units.
- **Coexistence with legacy AIO Tweaks**: If touchscreen while driving was already unlocked via AIO, do not reapply speed restriction toggles. Never run legacy AIO scripts on v74, and remove *No More Disclaimer* / *Order of Audio Sources* if previously installed.
- **Spurious "Enable Android Auto" prompt upon startup**: Often a GAL 1.6 race condition (e.g. Google Pixel or wireless dongles) or legacy AIO conflict. Turn off **Detailed HUD turns & lanes** (`use_protocol_v1_6 = false`), try turning off **Fix cut-off navigation voice** (`aa_audio_low_latency = false`), unpair your phone from Mazda's native Bluetooth menu, and enable **Auto Video Focus** in AAWireless Advanced Settings.
- **"Enable Android Auto" pop-up flashes or keeps reappearing (greyed-out Android Auto in Settings → Devices)**: On a new phone or wireless dongle (or after a factory reset or unchecking Android Auto), it can launch Android Auto so fast that it covers the **"Enable Android Auto"** pop-up before you can tap **Agree**, leaving the device unregistered.
  1. In **Applications > Android Auto Settings**, turn off **Detailed HUD turns & lanes** (`use_protocol_v1_6`) and select **Reboot to apply changes** (or turn the ignition off for 3 minutes).
  2. Connect **only** the affected phone or dongle. The pop-up will now stay on screen — tap **Agree** and let Android Auto open.
  3. Turn the ignition **off** and wait **3 minutes** so the car saves your choice (do **not** force a reboot right after tapping **Agree**).
  4. Turn the ignition back on, re-enable **Detailed HUD turns & lanes** (`use_protocol_v1_6`) in **Applications > Android Auto Settings**, and select **Reboot to apply changes** (or cycle the ignition). Future connections will open automatically without the pop-up.
- **Calls kick back to Mazda UI or freeze AA**: Unpair your phone from Mazda's native Bluetooth menu or turn off **Incoming Call Notifications** in **MZD Communication Settings**. You can also try switching between 2.4 GHz and 5 GHz Wi-Fi, plugging in with a direct USB cable, or using Android Auto Wireless with Mazda's built-in 2.4 GHz Wi-Fi adapter. If the issue persists, try turning off **Detailed HUD turns & lanes** (`use_protocol_v1_6 = false`), **Fix cut-off navigation voice** (`aa_audio_low_latency = false`), **Pause media when muted** (`mute_pauses_phone`), **Force play on unmute** (`unmute_starts_playback`), and **Prevent car media auto-play** (`block_headunit_media_play`).
- **Music stays paused after phone calls**: Turn off **Pause media when muted** (`mute_pauses_phone = false`) in **Android Auto Settings**.
- **Need to restart**: Hold down **NAV + MUTE** for a few seconds to reboot the CMU, then wait 30–120 seconds for the system to restart.

## 💿 Installation and Removal

- **Install**: Select **System > Android Auto Mod** in the MZD Tweaks installer and choose **Install**. Restart the CMU when prompted.
- **Uninstall**: Select **Uninstall** in the installer and restart the CMU.

### 🧹 Uninstalling a Previous Standalone `oem-aa-mod` Installation
If MZD Tweaks blocks installation because another Android Auto Mod shim (`libpatch-blmjciaapa.so`, `libpatch-svcjcinavi.so`, or `libpatch-aap_service.so`) is already loaded from an older standalone installer:

- **Option A — If installed via MZD Tweaks v1.0.x (`android-auto.sh`) or Bijan-A's USB installer:**
  1. Download the v1.0.1 USB package directly: [`mzd-v74-tweaks-1.0.1.zip`](https://github.com/piotrmocko/mzd-v74-tweaks/releases/download/1.0.1/mzd-v74-tweaks-1.0.1.zip) (or use the original `Bijan-A/oem-aa-mod-installer` package you originally used).
  2. Extract its contents directly to the root of a **FAT32** USB drive.
  3. Put the car in **ACC** mode, wait for Mazda Connect to finish booting, and plug in the USB drive.
  4. In the v1.0.x launcher, choose **Next** until **`android-auto.sh`** appears and tap **Open** (or wait for the `oem-aa-mod` dialog if using Bijan-A's installer).
  5. Select **Uninstall**, wait for confirmation, and choose **Reboot now** (or hold **NAV + MUTE** for ~10 seconds).
- **Option B — If installed via upstream `oem-aa-mod` over SSH (`install.sh`):**
  1. Connect to your CMU over SSH (`ssh jci@192.168.53.1` or your car's Wi-Fi IP).
  2. Run `sh uninstall.sh` from your original `oem-aa-mod` package folder (which removes the `sm.conf` / `sm_WCP.conf` shim lines, restores `/etc/aap_system_attributes*.xml.orig`, and deletes `/data_persist/oem-aa-mod/`), then run `reboot`.
- **Option C — [Restore System](Tweak-Restore-System):** Select **Tools > Restore System**, choose **Everything, including other mods** and run it. It restores `sm.conf`, `sm_WCP.conf` and `/etc/aap_system_attributes*.xml` from their backups, deletes `/data_persist/oem-aa-mod/` and archives everything to your USB drive first. It restores whole files, so other changes to them (including other MZD Tweaks) are reset too; reinstall the tweaks you want afterwards.
- **Fallback:** If no verified backup exists, re-flash stock firmware (**`74.00.324`** or **`74.00.333`**; see [Compatibility & Firmware Update](Compatibility-and-Firmware-Update)).

## 📂 Files and Diagnostics

- **Payload directory**: `/tmp/mnt/data_persist/mzd-tweaks/shims/android-auto/`
  - `libpatch-blmjciaapa.so` (preloaded into `jciAAPA`)
  - `libpatch-svcjcinavi.so` (preloaded into `jcinavi`)
  - `libpatch-aap_service.so` (preloaded into `aap_service`)
  - `libpatch.conf` (runtime configuration)
  - `aa_splimit` (low-priority speed-limit sign reader started from `sm.conf` / `sm_WCP.conf`; resolves `libpatch.conf` and `speed_limit/` next to the binary)
  - `speed_limit/` (`countries.bin`, `google_maps/`, `waze/` sign reader profiles and digit templates)
  - `aaw_listend`, `aaw_handler` (wireless Android Auto Bluetooth handshake)
  - `start-aa-ap.sh` (starts the wireless access point; with `aa_iface = wlan0`, `libpatch-aap_service.so` runs it at boot; with `wlan1`, the TP-Link driver tweak's `start_aa_ap` boot service runs it)
- **Service configurations**: `/jci/sm/sm.conf` and `/jci/sm/sm_WCP.conf` (preloads the three shims and registers the `aa_splimit` process service depending on `jciAAPA`)
- **System attributes**: `/etc/aap_system_attributes.xml` and `/etc/aap_system_attributes_UCP.xml`
- **Bluetooth configuration**: `/jci/bds/BdsConfiguration.xml` (adds the Android Auto Wireless RFCOMM record so the phone offers wireless Android Auto, only while `wireless = true`; with wireless off only a comment is added, so an external wireless dongle is not outraced by the CMU Bluetooth. Turning wireless on or off in the car writes `libpatch.conf` and this record together through `apply-settings.sh`.)
- **Action reports**: Saved on the USB drive under `reports/android-auto/<action>-<timestamp>-<unique>/`.

## 🙏 Credits and License

- Authors: [@PingusPepan](https://github.com/PingusPepan) ([OEM AA Wireless Mod](https://github.com/PingusPepan/oem-aa-mod), version **2.2.0**), [@VitaliyKurokhtin](https://github.com/VitaliyKurokhtin) ([OEM Android Auto Mods](https://github.com/VitaliyKurokhtin/oem-aa-mod)), [@patrikguth](https://github.com/patrikguth), [@piotrmocko](https://github.com/piotrmocko), and [@Bijan-A](https://github.com/Bijan-A) ([Bijan-A/oem-aa-mod-installer](https://github.com/Bijan-A/oem-aa-mod-installer))
- Discussion & issues: [v74 OEM Android Auto mod (multi-touch, HUD, SD card speed limit) | Mazda 3 Forum](https://www.mazda3revolution.com/threads/v74-oem-android-auto-mod-multi-touch-hud-sd-card-speed-limit.257358/) · [VitaliyKurokhtin/oem-aa-mod/issues](https://github.com/VitaliyKurokhtin/oem-aa-mod/issues) · [PingusPepan/oem-aa-mod/issues](https://github.com/PingusPepan/oem-aa-mod/issues)
- Upstream source & license: AGPL-3.0-or-later (built from [PingusPepan/oem-aa-mod PR #12](https://github.com/PingusPepan/oem-aa-mod/pull/12), commit `f8e8279`, with `make -C mazda release tools` using the upstream CMU `m3-toolchain`; the source archive does not contain Git submodules, so the toolchain must be obtained separately. The libraries and tools are unchanged; launcher integration, Applications menu settings view, and separate generated configuration are new).
  - `libpatch-aap_service.so`: `d321c7ce49a84fa5c52be3f19f1907507846ef666603faf442ae3e7ed9b99571`
  - `libpatch-blmjciaapa.so`: `29fab10741f5bae0d03bb3f896c0659168e36f80e07616f4408321d329336024`
  - `libpatch-svcjcinavi.so`: `286596628d0d934f7d27e4d96809cbaac43f562040662d4ce0a867855e165870`
  - `aa_splimit`: `4e994f52a892192239c5f13d0d6809f21f63199905bf7efabcfaa8963519c877`
  - `aaw_listend`: `15eef1c1a578f6b5e0d895c39fe3eddb6f2e87efd9f5327bf2230ccabdb609de`
  - `aaw_handler`: `d87343b735c377a0ef727dd6cc13d16f7f66a71dc47cc7bb7219ed403dc881fc`
  - `start-aa-ap.sh`, `BdsConfiguration.xml` record, and `speed_limit/` resources are upstream's `resources/wl/start-aa-ap.sh`, `resources/BdsConfiguration.xml.patch`, and `resources/speed_limit/` at the same commit; `start-aa-ap.sh` additionally keeps `/data_persist/log/aaw-boot.log` bounded (over 64 KB, only the last 32 KB are kept).
