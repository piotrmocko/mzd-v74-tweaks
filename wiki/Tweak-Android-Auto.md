# 🤖 Android Auto Mod

*Part of [All Tweaks](Tweaks) (System)* · Version **2.1.0** (bundles OEM AA Wireless Mod **2.1.0**) · Firmware **74.00.324 / 74.00.333**

Unlocks touchscreen input while driving in Android Auto, forwards turn-by-turn navigation, lane guidance, and street names to the Active Driving Display (HUD), keeps factory SD-card speed limits visible, enables Android Auto Wireless, and fixes cut-off navigation voice prompts.

## ✨ Features

- **Touchscreen unlock**: Enables touch input while parked and moving in Android Auto (when paired with [Touchscreen While Driving](Tweak-Touchscreen-While-Driving)).
- **HUD navigation**: Displays turn directions, lane recommendations, and street names from Google Maps, Waze, and Yanosik on the Active Driving Display (Windshield and Combiner HUD).
- **Speed limit detection**: Keeps speed limits from the factory navigation SD card visible on the HUD while Android Auto navigation is active.
- **Android Auto Wireless**: Supports built-in 2.4 GHz or external USB 5 GHz Wi-Fi adapters (pair with [TP-Link Archer T2U Wi-Fi 5GHz RTL8811AU Driver](Tweak-TP-Link-RTL8811AU) for 5 GHz).
- **Media control & audio fixes**: Pauses music when muted and resumes on unmute, prevents unwanted auto-play, and uses a low-latency ALSA audio pipeline with amp mix hold to prevent clipped navigation voice prompts.
- **Display scaling**: Supports factory 7-inch and 8-inch screens as well as aftermarket 10.25-inch and 12.3-inch displays.
- **Google Automotive Link (GAL) v1.6 support**: Protocol negotiation for modern Android Auto capabilities.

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

| Navigation | Bluetooth Pairing | Audio |
| --- | --- | --- |
| ![Navigation](images/android-auto/aa-settings-navigation.png) | ![Bluetooth Pairing](images/android-auto/aa-settings-bluetooth-pairing.png) | ![Audio](images/android-auto/aa-settings-audio.png) |

- **Reboot to apply changes** (first row): Enabled only after a setting is changed in this list and while no save is in progress (reverting a setting back to its previous value disables it again). Changes made outside the list (over SSH or by reinstalling) need their own reboot. Selecting it asks for confirmation (**No** preselected; **Yes** reboots MZD via the local GUI service). If the reboot request fails, a notification asks you to hold **NAV + MUTE** manually.

#### 🖥️ Display
- **Resolution DPI** (`resolution_dpi`: `100`–`240`, step `1`, default `141`): Controls Android Auto render density using a native stepper (`styleStep`). Lower values (e.g. `122`) enable split-screen view; higher values enlarge UI elements. Safely disabled and ignores input if the saved package or configuration cannot be read/validated; shows a spinner while saving; requires a CMU reboot.
- **Touchscreen in Android Auto** (`touch`): Enables touchscreen in the Android Auto interface, with a secondary hint line (*Requires Touchscreen While Driving tweak installation*).

#### 📶 Wireless Connection
- **Android Auto Wireless** (`wireless`: default `false`, `aa_iface`: `wlan0` / `wlan1` default `wlan0`, `aa_channel`: `1`–`13` grouped with hints for `wlan0` default `6`, or `36`–`48` / `149`–`165` grouped with hints for `wlan1` default `36`): Opens a subpage to configure **Android Auto Wireless**, **Wi-Fi adapter** (**MZD built-in 2.4 GHz** with hint *Turn off MZD Wi-Fi and CPW, pair only one phone*, or **External USB 5 GHz** with hint *TP-Link Archer T2U requires RTL8811AU driver*, which requires [TP-Link Archer T2U Wi-Fi 5GHz RTL8811AU Driver](Tweak-TP-Link-RTL8811AU)), **Wi-Fi channel**, and **Read more about AA Wireless** (a modal summarizing Bluetooth re-pairing, MZD Wi-Fi/CPW and wireless dongle requirements, and external USB Wi-Fi adapter requirements). Adapter and channel rows are disabled while Wireless AA is off, only channels valid for the selected adapter are shown, and switching adapters automatically resets an out-of-range channel to that adapter's default. Changes commit when leaving the subpage (with a spinner) and require a CMU reboot. When Wireless AA is enabled on **MZD built-in 2.4 GHz (`wlan0`)**, up to two conditional hint rows appear directly under **Android Auto Wireless** on the main settings page: *Turn off MZD Wi-Fi and CPW* (when MZD Wi-Fi or CarPlay Wireless is not off) and *Pair only one phone with MZD Bluetooth* (when more than one Bluetooth phone is paired).
  - **Credentials & setup**: The phone receives the Wi-Fi name (`aa_ssid`, default `MazdaAA`) and password (`aa_psk`) over Bluetooth, so nobody types them. The installer replaces the template password with a random one when it creates `libpatch.conf`; an existing password is kept.
  - **Built-in 2.4 GHz (`wlan0`) requirements**: You must turn off **both MZD Wi-Fi and MZD built-in CarPlay Wireless (CPW)**. Built-in CarPlay Wireless runs an OEM Wi-Fi access point on the same `wlan0` radio, so leaving either **Apple CarPlay (CarPlay Wireless / CPW)** or **Wi-Fi Connected Services** enabled in MZD **Settings > Devices > Network Management (Wi-Fi)** prevents Android Auto Wireless with the built-in 2.4 GHz adapter from working (if the [CarPlay Wireless](Tweak-CarPlay-Wireless) tweak is installed, you can also disable CPW without uninstalling by creating `/data_persist/wcp_force_off` and rebooting). To keep SSH access, reinstall the SSH tweak with MZD Wi-Fi turned off.
  - **External USB 5 GHz (`wlan1`) vs. AAW dongles**: With `wlan1`, the TP-Link driver tweak loads the adapter driver and starts `start-aa-ap.sh` on `wlan1` at boot. You cannot use MZD's built-in AAW at the same time as an external AAW dongle connected to USB. Choose one setup:
    1. Use an external AAW dongle or aftermarket wireless hub and keep **Android Auto Wireless** disabled in MZD, **or**
    2. Use MZD built-in 2.4 GHz AAW and unplug any USB AAW dongle (and disable wireless AAW in any aftermarket USB hub), **or**
    3. Use MZD AAW with an external USB 5 GHz Wi-Fi network adapter (not an AAW dongle—only a Wi-Fi network card/adapter such as TP-Link Archer T2U with the RTL8811AU driver).
  - **Connecting / troubleshooting**: Unpair **all phones** in MZD's vehicle Bluetooth settings, and unpair the Mazda Bluetooth device on **all those phones**. Restart MZD (hold **NAV + MUTE**), then **pair again, but ONLY ONE phone to Mazda** (reboot once more if AAW still does not connect). Do not use built-in AAW together with an external AAW USB dongle or wireless aftermarket hub: either disable **Android Auto Wireless** in MZD when using a dongle/hub, or unplug the dongle / disable hub wireless when using MZD AAW (built-in 2.4 GHz or with an external USB 5 GHz Wi-Fi adapter), and make sure MZD Wi-Fi is disabled when using built-in 2.4 GHz.
  - **CMU CPU stability**: On lower-powered CMU units **792 MHz** CPU, the AAW connection may drop out and be less stable. Dropouts can also occur on higher-powered 996 MHz CPU units, but less likely.
- **Enable AAW on non-AA USB hub** (`aa_hub_override`, default `true`): Reports an AA-capable USB hub to the system so cars with a legacy non-AA USB hub can use **Android Auto Wireless (AAW)**. Wired Android Auto still requires an AA USB hub; cars that already have an AA USB hub are unaffected. With a legacy non-AA USB hub, the CarPlay tile may show too and the USB diagnostics service may store a USB fault code.

#### 🧭 Navigation
- **Show navigation on HUD** (`hud`): Forwards turn-by-turn arrows and distance to the HUD. When off, navigation stays on the center display only.
- **Show speed limit with Nav SD** (`hud_transport`: `svcnavi` = ON, `vbs` = OFF): Routes HUD data through `svcnavi` so Mazda SD-card speed limits stay visible alongside AA directions. Turn off (`vbs`) only if your car has no factory navigation SD card and turns fail to display.
- **Show street name on HUD** (`force_street_name`, default `true`): Forces upcoming street names onto the HUD even in regions (such as Europe) where factory firmware hides them; maneuver arrows and countdowns work regardless. Compatible with **windshield color HUD only**.
- **Fix accented HUD letters** (`hud_fold_latin`, default `true`): Replaces accented letters (such as Vietnamese or Eastern European diacritics) with base letters so they do not appear as blank spaces due to limited HUD font support.
- **Detailed HUD turns & lanes** (`use_protocol_v1_6`): Enables Google Automotive Link (GAL) 1.6 for lane recommendations, detailed junction maneuvers, and distance countdowns.
- **Show roundabout exit number** (`roundabout_prepend_exit_number`, default `true`): Prepends the exit number before the street name (e.g. `"(2) Main St"`) when exit angles are not provided by the navigation app (Waze). Compatible with **windshield color HUD only**.
- **Show HUD turns within** (`hud_maneuver_max_distance_m`: `500`, `1000`, `1500`, `2000`, `3000`, `5000`, `7500`, `10000`, `20000`, `0` = **Always** [default]): Hides arrows, distance, and street name on long highway stretches until within the selected distance. Opens a dedicated single-choice submenu with checkmarks where selecting saves and returns.
- **Cluster compass always on** (`compass_always_on`, default `true`): Keeps the instrument cluster digital compass active at low speed and preserves direction when stopped.

#### 🚦 Traffic Sign Recognition
- **Show speed limit from AA navigation** (`aa_speed_limit`, default `true`, hint: *Coming soon*): Currently disabled; reserved for showing speed limits from Android Auto navigation.

#### 📡 Bluetooth Pairing
- **Allow unknown wireless adapters** (`bt_pairing_bypass_all_devices`): Allows aftermarket wireless AA dongles not in the recognized devices list to connect. Enable if a wireless adapter gets stuck connecting.
- **Show wireless adapter name** (`bt_pairing_show_device_notification`): Displays a temporary pop-up notification with the USB device name reported by the connected adapter.

#### 🔊 Audio
- **Pause media when muted** (`mute_pauses_phone`): Pauses music, podcasts, or audiobooks on mute and resumes on unmute.
- **Force play on unmute** (`unmute_starts_playback`): Sends a play command on every unmute even if playback was not paused by mute.
- **Prevent car media auto-play** (`block_headunit_media_play`): Stops Android Auto from auto-starting music on connect by car or on audio source switches.
- **Fix cut-off navigation voice** (`aa_audio_low_latency`): Keeps the car audio channel ready so Google Maps/Waze voice prompts are not clipped at the start or end.

#### 💾 Settings Persistence & Overrides
Settings are read each time the list opens (nothing is read at MZD boot) and atomically written to `/tmp/mnt/data_persist/mzd-tweaks/shims/android-auto/libpatch.conf` via the secure local GUI service (changes apply after a reboot). Each change shows **Saving settings...** then **Settings saved** (or reloads saved values on error); leaving with pending changes shows **Reboot to apply changes** (an in-progress save finishes in the background).

You can also place a replacement `user/android-auto/libpatch.conf` on your USB drive (see [User Settings](User-settings)):
- **Full replacement**: Replaces `assets/libpatch.conf` entirely (it is **not merged**; omitted options will not be present).
- **Validation & size limit**: Must not exceed **64 KB (65,536 bytes)**, is copied into the persistent snapshot, compared byte-for-byte (`cmp -s`), and counted toward persistent storage free-space checks.

## ✅ Compatibility

- Requires **MZD Connect 1** on firmware **74.00.324** (`74.00.324A`) or **74.00.333** (`74.00.333A`) (see [Compatibility & Firmware Update](Compatibility-and-Firmware-Update) for supported models).
- **Will my car gain Android Auto (AA) or Android Auto Wireless (AAW)?**
  - **Both cars with wired OEM Android Auto (AA USB hub) and cars without OEM Android Auto (legacy non-AA USB hub) gain Android Auto Wireless (AAW) functionality. A legacy non-AA USB hub will not gain a wired Android Auto (AA) connection:**
    - **If your car does NOT have OEM Android Auto** (legacy non-AA USB hub): firmware `74.00.324` / `74.00.333` already includes Mazda's native Android Auto stack, so installing **Android Auto Mod** (with **Enable AAW on non-AA USB hub** enabled by default) gives you **Android Auto Wireless (AAW)** (via the CMU's built-in 2.4 GHz Wi-Fi or an external 5 GHz USB Wi-Fi adapter), alongside touchscreen while driving, HUD navigation, and audio/media fixes — without requiring an upgraded CarPlay/AA USB hub. Wired **Android Auto (AA)** over USB is **not** supported on a non-AA hub.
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
- **UI elements too small or crowded in divided screen mode**: Very low DPI values (such as `103`) can hide turn details or shrink touch targets. Use `122` for split screen (or adjust in the AAWireless companion app), and `153` on 10.25-inch displays with corrected PAR.
- **Wireless AA adapters, dongles & AI boxes (Carlinkit, P3.2, AAWireless)**:
  - Do not run MZD's built-in AAW at the same time as an external AAW USB dongle or aftermarket wireless hub: disable **Android Auto Wireless** in MZD when using a dongle/hub, or unplug the dongle / disable hub wireless when using MZD AAW (built-in 2.4 GHz or an external USB 5 GHz Wi-Fi network adapter like TP-Link Archer T2U).
  - For unrecognized wireless AA dongles, enable **Allow unknown wireless adapters** (`bt_pairing_bypass_all_devices = true`) if pairing stalls or wireless HUD fails.
  - Standalone Android boxes (P3.2, Carlinkit TBox) must connect using native Android Auto protocol (AA icon top-left on the Mazda home screen); CarPlay emulation is not affected by this tweak.
- **Built-in 2.4 GHz AAW fails to connect or drops**:
  - Turn off MZD Wi-Fi **and MZD built-in CarPlay Wireless (CPW)** — make sure both **Apple CarPlay (CarPlay Wireless / CPW)** and **Wi-Fi Connected Services** are disabled in MZD **Settings > Devices > Network Management (Wi-Fi)** (built-in CarPlay Wireless uses the same `wlan0` radio and blocks built-in 2.4 GHz AAW).
  - Unpair **all phones** in MZD's vehicle Bluetooth settings and unpair the Mazda Bluetooth device on **all those phones**, reboot MZD (**NAV + MUTE**), then **pair again ONLY ONE phone to Mazda** (reboot once more if AAW still does not connect).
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
  - `aaw_listend`, `aaw_handler` (wireless Android Auto Bluetooth handshake)
  - `start-aa-ap.sh` (starts the wireless access point; with `aa_iface = wlan0`, `libpatch-aap_service.so` runs it at boot; with `wlan1`, the TP-Link driver tweak's `start_aa_ap` boot service runs it)
- **Service configurations**: `/jci/sm/sm.conf` and `/jci/sm/sm_WCP.conf`
- **System attributes**: `/etc/aap_system_attributes.xml` and `/etc/aap_system_attributes_UCP.xml`
- **Bluetooth configuration**: `/jci/bds/BdsConfiguration.xml` (adds the Android Auto Wireless RFCOMM record so the phone offers wireless Android Auto, only while `wireless = true`; with wireless off only a comment is added, so an external wireless dongle is not outraced by the CMU Bluetooth. Turning wireless on or off in the car writes `libpatch.conf` and this record together through `apply-settings.sh`.)
- **Action reports**: Saved on the USB drive under `reports/android-auto/<action>-<timestamp>-<unique>/`.

## 🙏 Credits and License

- Authors: [@PingusPepan](https://github.com/PingusPepan) ([OEM AA Wireless Mod](https://github.com/PingusPepan/oem-aa-mod), release [2.1.0](https://github.com/PingusPepan/oem-aa-mod/releases/tag/2.1.0)), [@VitaliyKurokhtin](https://github.com/VitaliyKurokhtin) ([OEM Android Auto Mods](https://github.com/VitaliyKurokhtin/oem-aa-mod)), [@patrikguth](https://github.com/patrikguth), [@piotrmocko](https://github.com/piotrmocko), and [@Bijan-A](https://github.com/Bijan-A) ([Bijan-A/oem-aa-mod-installer](https://github.com/Bijan-A/oem-aa-mod-installer))
- Discussion & issues: [v74 OEM Android Auto mod (multi-touch, HUD, SD card speed limit) | Mazda 3 Forum](https://www.mazda3revolution.com/threads/v74-oem-android-auto-mod-multi-touch-hud-sd-card-speed-limit.257358/) · [VitaliyKurokhtin/oem-aa-mod/issues](https://github.com/VitaliyKurokhtin/oem-aa-mod/issues) · [PingusPepan/oem-aa-mod/issues](https://github.com/PingusPepan/oem-aa-mod/issues)
- Upstream source & license: AGPL-3.0-or-later (the complete source is the upstream [`2.1.0` tag](https://github.com/PingusPepan/oem-aa-mod/tree/2.1.0), commit `eea61619`, built with `make -C mazda release tools` using the upstream CMU `m3-toolchain`; the source archive does not contain Git submodules, so the toolchain must be obtained separately. The libraries are unchanged; launcher integration, Applications menu settings view, and separate generated configuration are new).
  - Release ZIP SHA256 (`oem-aa-mod-2.1.0.zip`): `48ee6c9c4e0eeb7f5c06d3623468e96133644b1f8a51501a24036de1b82cb1c8`
  - `libpatch-aap_service.so`: `3cfc37face1c35289bd91fbe2ad039f288abb1a7538eee6de5cf4787e630e541`
  - `libpatch-blmjciaapa.so`: `eab4fc5b5470b4898f2e17e1a5075f8905a6f849b8feeea9842d7eea24de07b7`
  - `libpatch-svcjcinavi.so`: `8d836ebdffd95fb9ff21cfe9af6d8e06c0cb3aa53a4c5818bce17c0fd23acb00`
  - `aaw_listend`: `15eef1c1a578f6b5e0d895c39fe3eddb6f2e87efd9f5327bf2230ccabdb609de`
  - `aaw_handler`: `d87343b735c377a0ef727dd6cc13d16f7f66a71dc47cc7bb7219ed403dc881fc`
  - `start-aa-ap.sh` and the `BdsConfiguration.xml` record are upstream's `resources/wl/start-aa-ap.sh` and `resources/BdsConfiguration.xml.patch` at the same commit.
