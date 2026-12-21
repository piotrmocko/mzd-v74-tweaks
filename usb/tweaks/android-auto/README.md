# Android Auto Mod

Unlocks touchscreen input while driving in Android Auto, forwards turn-by-turn navigation, lane guidance, and street names to the Active Driving Display (HUD), keeps factory SD-card speed limits visible, enables Android Auto Wireless, and fixes clipped navigation voice prompts.

## Features

- **Touchscreen unlock**: Enables touch input while moving in Android Auto (also requires **Touchscreen While Driving** installed; can also be used on vehicles without a HUD).
- **HUD navigation**: Sends turn directions, distance countdowns, lane guidance, and street names from Google Maps, Waze, and Yanosik to the HUD (street names require a windshield color HUD).
- **Speed limit detection**: Keeps speed limits from the factory navigation SD card visible on the HUD during Android Auto navigation.
- **Android Auto Wireless**: Supports built-in 2.4 GHz Wi-Fi (`wlan0`) or an external 5 GHz USB adapter (`wlan1` with **TP-Link Archer T2U Wi-Fi 5GHz RTL8811AU Driver**).
- **Media control & audio fixes**: Pauses/resumes music on mute, blocks unwanted auto-play, and keeps the ALSA audio channel ready so voice prompts are not clipped.
- **Display scaling**: Supports factory 7"/8" and aftermarket 10.25"/12.3" screens.

## Compatibility

- **Region**: Not supported on **JP** region firmware (`aap_system_attributes.xml`, `aap_system_attributes_UCP.xml`, and `BdsConfiguration.xml` differ on JP).
- **Firmware & USB hub**: Requires **MZD Connect 1** on firmware **74.00.324** (`74.00.324A`), **74.00.331** (`74.00.331A`) or **74.00.333** (`74.00.333A`). Both cars **with** wired OEM Android Auto (AA USB hub) and cars **without** OEM Android Auto (legacy non-AA USB hub) gain **Android Auto Wireless (AAW)** functionality. A legacy non-AA USB hub will not gain a wired **Android Auto (AA)** connection.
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
- **Android Auto Wireless**: Enables wireless AA and opens adapter/channel options (defaults to built-in 2.4 GHz `wlan0` on channel `6`). The phone receives the Wi-Fi name (`aa_ssid`, default `MazdaAA`) and auto-generated password (`aa_psk`) over Bluetooth. When enabled with **Built-in 2.4 GHz (`wlan0`)**, conditional hint rows appear directly below this row if MZD Wi-Fi / CarPlay Wireless is not turned off (*Turn off MZD Wi-Fi and CPW*) or if more than one Bluetooth phone is paired (*Pair only one phone with MZD Bluetooth*).
  - **Built-in 2.4 GHz (`wlan0`, channels 1–13, default `6`)**: Turn MZD Wi-Fi **and MZD built-in CarPlay Wireless (CPW)** off, and pair only one phone. MZD built-in CarPlay Wireless uses the same built-in `wlan0` Wi-Fi radio in Access Point mode, so both **Wi-Fi Connected Services** and **Apple CarPlay (CarPlay Wireless / CPW)** must be disabled in MZD **Settings > Devices > Network Management (Wi-Fi)** (or, when the CarPlay Wireless tweak is installed, CPW can be temporarily disabled via `/data_persist/wcp_force_off` and a reboot) for built-in 2.4 GHz AAW to work. To keep SSH access, reinstall the SSH tweak with MZD Wi-Fi turned off.
  - **External USB 5 GHz (`wlan1`, channels 36–48 / 149–165, default `36`)**: Requires **TP-Link Archer T2U Wi-Fi 5GHz RTL8811AU Driver** and a supported USB Wi-Fi network adapter (not an AAW dongle).
  - **Connecting / troubleshooting**: Unpair in MZD Bluetooth settings all phones, in all those phones unpair Mazda Bluetooth device, recommended MZD reboot (**NAV + MUTE**), then **pair again but ONLY ONE phone to Mazda** (reboot once more if AAW still does not connect). Do not use built-in AAW together with an external AAW USB dongle or wireless aftermarket hub: either disable AAW in MZD when using a dongle/hub, or unplug the dongle / disable hub wireless when using MZD AAW (built-in or with a USB 5 GHz Wi-Fi adapter).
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

### Traffic Sign Recognition *Coming soon*
- **Show speed limit from AA navigation**: Placeholder option (currently disabled) for displaying speed limits from Android Auto navigation.

### Bluetooth pairing
- **Allow unknown wireless adapters**: Lets unrecognized wireless AA dongles connect. Standalone Android boxes must use native AA protocol, not CarPlay emulation.
- **Show wireless adapter name**: Pops up the connected USB adapter's device name.

### Audio
- **Pause media when muted** / **Force play on unmute**: Pauses playback on mute and resumes (or forces play) on unmute. Turn off if music stays paused or behaves unexpectedly after phone calls.
- **Prevent car media auto-play**: Stops Android Auto from auto-starting music on connect by car or on source switch.
- **Fix cut-off navigation voice**: Keeps the audio channel ready to prevent clipped voice prompts. Turn off if it causes call freezes or startup prompt issues.

> **Note on phone calls**: If calls drop back to Mazda's native UI or freeze AA, unpair your phone from Mazda's native Bluetooth menu (or disable Incoming Call Notifications in MZD Communication Settings) so calls route solely through Android Auto, or disable **Detailed HUD turns & lanes**.

## User settings and configuration overrides

- `user/android-auto/settings.conf`: Overrides default `resolution_dpi` and `resolution_par`.
- `user/android-auto/libpatch.conf`: **Fully replaces** the bundled `libpatch.conf` (not merged; max 64 KB).

## Installer logs

Installer logs and action reports are saved on the USB drive under `reports/android-auto/`.

## Credits and license

- Authors: `@PingusPepan`, `@VitaliyKurokhtin`, `@patrikguth`, `@piotrmocko`, `@Bijan-A`
- License: AGPL-3.0-or-later (included as `LICENSE`).
