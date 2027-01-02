# Android Auto Mod

Unlocks touchscreen input while driving in Android Auto, forwards turn-by-turn navigation, lane guidance, street names, and Android Auto speed limits to the Active Driving Display (HUD), keeps factory SD-card speed limits as a fallback, enables Android Auto Wireless, and fixes clipped navigation voice prompts.

## Features

- **Touchscreen unlock**: Enables touch input while moving in Android Auto (also requires **Touchscreen While Driving** installed; can also be used on vehicles without a HUD).
- **HUD navigation**: Sends turn directions, distance countdowns, lane guidance, and street names from Google Maps, Waze, and Yanosik to the HUD (street names require a windshield color HUD).
- **Speed limit recognition**: Reads the speed limit sign from the Android Auto screen (Google Maps EU, Google Maps US - experimental, Waze EU) and displays it on the HUD in place of the OEM navigation SD-card speed limit — works both with a Navigation SD card (as fallback) and without one, and feeds the factory TSR camera/instrument cluster when TSR is enabled in the car.
- **Android Auto Wireless**: Supports built-in 2.4 GHz Wi-Fi (`wlan0`) or an external 5 GHz USB adapter (`wlan1` with **TP-Link Archer T2U Wi-Fi 5GHz RTL8811AU Driver**).
- **Media control & audio fixes**: Pauses/resumes music on mute, blocks unwanted auto-play, and keeps the ALSA audio channel ready so voice prompts are not clipped.
- **Display scaling**: Supports factory 7"/8" and aftermarket 10.25"/12.3" screens.

## Compatibility

- **Firmware & USB hub**: Requires **MZD Connect 1** on firmware **74.00.324** (`74.00.324A`), **74.00.331** (`74.00.331A`), **74.00.332** (`74.00.332A`) or **74.00.333** (`74.00.333A`). Both cars **with** wired OEM Android Auto (AA USB hub) and cars **without** OEM Android Auto (legacy non-AA USB hub) gain **Android Auto Wireless (AAW)** functionality. A legacy non-AA USB hub will not gain a wired **Android Auto (AA)** connection.
- **Stock MZD Connect only**: Works only with stock MZD Connect (including aftermarket screens viewing the stock MZD system over LVDS), not with navigation or Android Auto running on an aftermarket Android head unit's Android OS side.
- **Windshield Color HUD**: Fully supported (turn arrows, distances, lane guidance, street names, and SD speed limits). On some CMU languages, such as Hungarian, install **Instrument Cluster and HUD Language** with an English language for street names to appear.
- **Combiner HUD**: Supports turn arrows and distances; street names are not supported on combiner displays, and monochrome combiner HUDs do not support SD-card speed limits.
- **Turn-by-turn only (no map on HUD)**: Displays only turn-by-turn navigation in the same way as stock Mazda navigation, never a map. Anything stock navigation does not show on your HUD will not appear with this tweak either.
- **No HUD**: Can be used without a HUD — touchscreen, wireless, and audio fixes all work normally.
- **Standalone `oem-aa-mod` installed**: Installation is blocked while another Android Auto Mod shim is loaded; uninstall it with its original installer, or run **Tools > Restore System** with **Everything, including other mods** to remove it (this restores whole files, so other changes to them are reset too).

## Installer settings

Configured before installing (or via `user/android-auto/settings.conf`):

- **Resolution DPI** (`resolution_dpi`, `100`–`240`, default `141`): Controls UI density. Lower values (e.g. `122`) enable split-screen layout; higher values enlarge buttons. Use `153` on 10.25" screens with corrected PAR.
- **Pixel Aspect Ratio** (`resolution_par`): Prevents stretched graphics on wide screens — `10871` (7" factory), `10670` (8" factory, default), `15880` (10.25" aftermarket), `15770` (12.3" aftermarket).

## In-car settings (Applications > Android Auto Settings)

Changes are saved to `/tmp/mnt/data_persist/mzd-tweaks/shims/android-auto/libpatch.conf` and require a reboot (**Reboot to apply changes** at the top of the menu, or hold **NAV + MUTE**).

### Display
- **Resolution DPI**: Adjusts render density (`100`–`240`).
- **Touchscreen in Android Auto**: Enables touch input in Android Auto (requires **Touchscreen While Driving** for motion unlock).

### Wireless connection
- **Android Auto Wireless**: Enables wireless AA and opens adapter/channel options (defaults to built-in 2.4 GHz `wlan0` on channel `6`). The phone receives the Wi-Fi name (`aa_ssid`, default `MazdaAA`) and auto-generated password (`aa_psk`) over Bluetooth. When enabled with **Built-in 2.4 GHz (`wlan0`)**, conditional warning rows appear directly below this row if MZD Wi-Fi / CarPlay Wireless is not turned off or if more than one Bluetooth phone is paired. Selecting one opens the matching stock screen through MZD **Settings > Devices**: Network Management or Bluetooth. MZD blocks Network Management while driving, so that row then stops at **Devices**.
  - **Built-in 2.4 GHz (`wlan0`, channels 1–13, default `6`)**: Turn MZD Wi-Fi **and MZD built-in CarPlay Wireless (CPW)** off. If several paired phones are within range of the car, keep Bluetooth on in only one of them. MZD built-in CarPlay Wireless uses the same built-in `wlan0` Wi-Fi radio in Access Point mode, so both **Wi-Fi Connected Services** and **Apple CarPlay (CarPlay Wireless / CPW)** must be disabled in MZD **Settings > Devices > Network Management (Wi-Fi)** (or, when the CarPlay Wireless tweak is installed, CPW can be temporarily disabled via `/data_persist/wcp_force_off` and a reboot) for built-in 2.4 GHz AAW to work. To keep SSH access, reinstall the SSH tweak with MZD Wi-Fi turned off.
  - **External USB 5 GHz (`wlan1`, channels 36–48 / 149–165, default `36`)**: Requires **TP-Link Archer T2U Wi-Fi 5GHz RTL8811AU Driver** and a supported USB Wi-Fi network adapter (not an AAW dongle).
  - **Connecting / troubleshooting**: Pair all your phones with Mazda Bluetooth again: unpair them in MZD Bluetooth settings, remove Mazda from the Bluetooth devices of each phone, reboot MZD (**NAV + MUTE**) and pair them (reboot once more if AAW still does not connect). Several phones can stay paired, but keep Bluetooth turned on in **only one** of those within range of the car. Do not use built-in AAW together with an external AAW USB dongle or wireless aftermarket hub: either disable AAW in MZD when using a dongle/hub, or unplug the dongle / disable hub wireless when using MZD AAW (built-in or with a USB 5 GHz Wi-Fi adapter).
  - **CMU CPU stability**: On lower-powered CMU units **792 MHz** CPU, the AAW connection may drop out and be less stable. Dropouts can also occur on higher-powered 996 MHz CPU units, but less likely.
- **Enable AAW on non-AA USB hub**: Reports an AA-capable USB hub to the system so cars with a legacy non-AA USB hub can use Android Auto Wireless (wired AA still requires an AA USB hub; cars with an AA USB hub are unaffected). With a legacy non-AA USB hub, the CarPlay tile may show too and the USB diagnostics service may store a USB fault code.

### Navigation (HUD)
- **Show navigation on HUD**: Forwards turn arrows and distances to the HUD.
- **Show speed limit with Nav SD**: Routes HUD data via `svcnavi` so factory SD-card speed limits stay visible. Turn off (`vbs`) only if you have no Nav SD card and turns fail to appear.
- **Detailed HUD turns & lanes**: Uses Google Automotive Link (GAL) 1.6 for lane guidance and junction details. Turn off if you see spurious "Enable Android Auto" prompts or call freezes.
- **Show street name on HUD**: Forces upcoming street names on windshield color HUDs, even in regions like Europe where firmware hides them. Not supported on combiner or monochrome HUDs.
- **Show roundabout exit number**: Prepends the exit number before the street name (e.g. `(2) Main St`) for apps like Waze that omit exact exit angles.
- **Fix accented HUD letters**: Replaces accented characters (e.g. Eastern European/Vietnamese) with base letters so they do not render as blanks.
- **Show HUD turns within**: Hides HUD directions during long stretches until within `500`–`20000` m (`0` = Always).
- **Cluster compass always on**: Keeps the instrument cluster compass active at low speed and preserves direction when stopped (enabled by default).

### Speed Limit Recognition
- **Show speed limit from AA navigation** (`aa_speed_limit`, default `false`): Reads the posted speed limit sign from the Android Auto video overlay (`/dev/fb1`) using the low-priority `aa_splimit` reader (`SCHED_IDLE`, ≤1% CPU; exits immediately when disabled) and sends it in place of the OEM navigation speed limit. Requires a **color HUD** (windshield or combiner color HUD; unsupported on monochrome HUDs or cars without a HUD), **Show navigation on HUD** (`hud = true`), and Android Auto open on screen. Automatically scales to the configured DPI/PAR and supports both Android Auto `coolwalk` and the 2026 `cielo` redesign. Disabled automatically if no valid sign reader profiles exist in `speed_limit/`.
  - **Nav SD card & camera TSR priority**: Works **with or without** a Navigation SD card. With an SD card inserted, the AA speed limit is shown when visible and the OEM Nav SD limit acts as fallback when AA shows none. Without an SD card, AA still supplies speed limits and reports "navigation data available" + current country to the TSR camera. On cars equipped with factory Traffic Sign Recognition (TSR) enabled in the FSC camera/as-built, the camera converts these nav speed limits into TSR messages for both HUD and instrument cluster (IC), while **signs seen directly by the camera always take priority** (e.g., camera sees nothing + AA sees 50 → IC shows 50; camera sees 30 + AA sees 50 → IC shows 30). This mod does **not** activate TSR on cars that do not have it enabled in the camera/as-built.
  - **Units & country detection**: Speed units (`km/h` vs `mph`) follow the car's GPS position using `speed_limit/countries.bin` (falling back to the car's market setting before a GPS fix).
  - **Advisory notice**: Speed limits are read from the app screen and may be wrong or delayed (up to ~15 s on sign change, or up to 60 s if the reader stops); posted road signs always take precedence.
- **Sign reader profiles** (`aa_speed_limit_flavors`, default `Auto`): Configures which navigation app profiles under `speed_limit/` are tried first (ships with **Google Maps** EU and US (experimental) and **Waze** EU). In **Auto** mode (empty value), all installed profiles are tried by priority and the reader locks onto whichever app matches. Turn **Enable custom order** on and reorder with the commander knob to put your most frequently used navigation apps first (**Custom** mode).

### Audio
- **Pause media when muted** / **Force play on unmute**: Pauses playback on mute and resumes (or forces play) on unmute. Turn off if music stays paused or behaves unexpectedly after phone calls.
- **Prevent car media auto-play**: Stops Android Auto from auto-starting music on connect by car or on source switch.
- **Fix cut-off navigation voice**: Keeps the audio channel ready to prevent clipped voice prompts. Turn off if it causes call freezes or startup prompt issues.

> **Note on phone calls**: If calls drop back to Mazda's native UI or freeze AA, unpair your phone from Mazda's native Bluetooth menu (or disable Incoming Call Notifications in MZD Communication Settings) so calls route solely through Android Auto, or disable **Detailed HUD turns & lanes**.

### Bluetooth pairing
- **Allow unknown wireless adapters**: Lets unrecognized wireless AA dongles connect. Standalone Android boxes must use native AA protocol, not CarPlay emulation.
- **Show wireless adapter name**: Pops up the connected USB adapter's device name.
- **Forget Android Auto devices**: Clears all answers to MZD's "Enable Android Auto" pop-up, so it is shown again at the next USB connection of a phone or dongle. Needs no reboot. With **Detailed HUD turns & lanes** on, a forgotten dongle's pop-up can be covered before you can answer. Not tried in a car yet.

## User settings and configuration overrides

- `user/android-auto/settings.conf`: Overrides default `resolution_dpi` and `resolution_par`.
- `user/android-auto/libpatch.conf`: **Fully replaces** the bundled `libpatch.conf` (not merged; max 64 KB).

## Installer logs

Installer logs and action reports are saved on the USB drive under `reports/android-auto/`.

## Credits and license

- Authors: `@PingusPepan`, `@VitaliyKurokhtin`, `@patrikguth`, `@piotrmocko`, `@Bijan-A`
- License: AGPL-3.0-or-later (included as `LICENSE`).
