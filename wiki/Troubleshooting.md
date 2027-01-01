# 🔧 Troubleshooting

## ❌ The Installer Does Not Open
- Check that your firmware version is **`74.00.324`** / **`74.00.324A`**, **`74.00.331`** / **`74.00.331A`**, **`74.00.332`** / **`74.00.332A`**, or **`74.00.333`** / **`74.00.333A`** (✅ [Compatibility & Firmware Update](Compatibility-and-Firmware-Update)).
- Make sure you downloaded **`mzd-v74-tweaks-X.Y.Z.zip`** from **Assets** on Releases — **not** GitHub's *"Source code (zip)"*.
- Make sure your USB drive is formatted as **FAT32** (32 GB or smaller recommended).
- Make sure you copied the **contents** of `mzd-v74-tweaks-X.Y.Z.zip` (or `usb/` folder) directly to the **root** of the USB drive — not inside another subfolder. Both `jci-autoupdate` and the long `.up` file must be in the root folder.
- Try the other USB port in your car, and unplug any other USB drives or phones first.

## 🔌 Exit Button Stops Working After Unplugging USB
If you unplug the USB drive while the **MZD Tweaks** installer is still open, tapping **Exit** fails (`Exit failed; retry Exit`) because the installer triggers its close event via `installer.sh` on the USB stick.
- **How to recover:** Plug the same USB drive back into the car, wait a few seconds for it to reconnect, and tap **Exit** (or **Restart**). Alternatively, if no installation or backup is running, hold **NAV + MUTE** for ~10 seconds to reboot Mazda Connect manually.
- **Prevention:** Always tap **Exit** or **Restart** and wait until Mazda Connect returns before unplugging the USB drive.

## 🌑 Screen Goes Dark (Backlight Turned Off)
If the Mazda Connect screen suddenly goes completely black during setup or while using the Diagnostic **Test Screen** (even though the system is still running):
- **Why this happens:** On the Diagnostic **Test Screen** script menu (*"Choose a script you would like to run."*), tapping **DISPLAY TOGGLE** turns off the display backlight. Normal brightness controls in Mazda **Settings** cannot turn it back on. *(Current **MZD Tweaks** releases no longer have access to the MZD built-in scripts menu — this only affected the older launcher up to [Release 1.0.1](https://github.com/piotrmocko/mzd-v74-tweaks/releases/tag/1.0.1) and other MP3-based tweak installers.)*
- **How to check:** Shine a bright flashlight across the screen at an angle — if the backlight is off, you will faintly see the unlit image underneath:

![Shining a flashlight on the dark Mazda Connect screen reveals the unlit display](images/troubleshooting/screen-dark-flashlight.jpg)

- **How to fix:**
  1. Keep shining a flashlight at the screen so you can see the UI.
  2. On the **Test Screen** script menu, tap **DISPLAY TOGGLE** again to turn the backlight back on:

![Test Screen script menu highlighting DISPLAY TOGGLE](images/troubleshooting/test-screen-display-toggle.png)

  3. **Last resort:** If you are no longer on the script menu and cannot return to it, use the flashlight to navigate to Mazda **Settings > System > Restore Factory Settings** to reset the unit to factory defaults.

## 🩺 A "System check" Message Appears After the Welcome Screen
The installer checks the CMU before you install anything:
- **Updates available**: your USB drive has newer versions of installed tweaks. Select **Go to Update All**, then **Run**. It updates them one after the other and keeps their settings. Select **Continue** to skip it; the message comes back the next time you open the installer.
  - If **Update All Tweaks** skips tweaks with an in-car app or menu, run **Restore System** with **Apps and menus only**, then install them again.
- **Update All Tweaks was interrupted**: some tweaks may not be installed at the moment. Use the same USB drive, select **Go to Update All**, then **Run** to finish.
- **Files of an older MZD Tweaks version** or **The Mazda firmware was flashed over installed MZD Tweaks**: installing stays blocked. Select **Go to Restore**, run it with **All MZD Tweaks**, restart the CMU, then install your tweaks again. Intact **SSH Access** and **Touchscreen While Driving** installations from MZD Tweaks 2.0.0 do not cause this message: update them like any other tweak.
  - If the message says **another mod changed system files that could still start them**, run **Restore System** with **Everything, including other mods** instead.
  - If the message says **Restore System cannot remove them**, a system file that could still start the old files (`sm.conf`, `sm_WCP.conf`, `stage_wifi.sh` or `start_normal_mode.sh`) differs from stock and has no matching backup. Uninstall the mod that changed it with its own installer, or flash the stock firmware, then run **Restore System** with **All MZD Tweaks**. Running Restore System before that ends with **incomplete legacy cleanup**.
- **Tweaks with an in-car app or menu are from an older version** (and none of your tweaks has an update on the USB drive): select **Go to Restore** and run it with **Apps and menus only**, then install them again. Their saved app data and settings are kept. Other tweaks can still be installed.
- **MZD-AIO was found**: remove it with the **Full Restore** of the MZD-AIO desktop app, then run **Restore System** with **Everything, including other mods**.
- **Other mods changed system files / System files differ from catalogued stock**: if another mod changed them, uninstall it with its own installer or run **Restore System** with **Everything, including other mods** (without a backup, flash the stock firmware instead). On an otherwise unmodified CMU from an uncatalogued regional firmware variant, a hash mismatch without a foreign `LD_PRELOAD` library does not mean your unit is modified — installs are not blocked, though tweaks targeting a differing file will refuse until that region's OEM hash is added.

Examples of the message:

![System check: MZD-AIO was found on this CMU](images/installer/system-check-aio.png)

![System check: another mod loads a library through sm.conf](images/installer/system-check-other-mods-installed.png)

Select **Continue** to close the message. Select **Refresh** after fixing the cause to check again.

## 🚫 A Tweak Says "Not installed" but Installation Is Refused
The overview checks saved installation records. If an older test package or legacy MZD-AIO tweak modified the same file without a record, the installer blocks overwriting it for safety.
- Read the exact reason shown in the installer.
- Uninstall the older tweak using its original package first, or review 💾 [Backup and Restore](Backup-and-restore) if you want to use **Restore System**.

## 🟡 "Unavailable" or 🔴 "Broken installation"
Open the tweak in the installer to read the exact reason:
- 🟡 **Unavailable** usually means a hardware requirement is not met (for example, your car does not have a color windshield HUD, or already has factory wireless CarPlay).
- 🔴 **Broken installation** means a file was changed or damaged outside the installer. Check the message and consider 💾 [Backup and Restore](Backup-and-restore) (**Restore System**) if needed.

If a tweak offers **Restore backup**, the confirmation lists the file and every tweak that changes it. Restoring removes all of their changes, and the tweak still needs an Install afterwards:

![Broken installation details with the Restore backup button](images/installer/broken-installation-restore-backup-details.png)

![Restore backup file confirmation listing the affected tweaks](images/installer/broken-installation-restore-backup-confirmation.png)

## ⚠️ An Operation Fails or Says "Do NOT reboot"
- Keep the USB drive plugged in until the message appears.
- If a critical message says **Do NOT reboot**, do **not** restart the car yet — save the USB folder `reports/<tweak-id>/` and `installer-logs/`, and ask for help in 💬 [Discussions](https://github.com/piotrmocko/mzd-v74-tweaks/discussions) or open an 🐛 [Issue](https://github.com/piotrmocko/mzd-v74-tweaks/issues) with those files.

## 🔄 How to Restart Mazda Connect Manually
If the screen freezes or you need to reboot after changing settings:
- Press and hold **NAV + MUTE** together for about 10 seconds until the screen goes black, then wait 30–90 seconds for it to restart.

## 🤖 Android Auto Common Fixes
- **Touchscreen works only when parked:** Install **Touchscreen While Driving** as well — Android Auto touch uses Mazda's system-wide speed lock.
- **Calls kick back to Mazda UI or freeze AA:** In **Applications > Android Auto Settings**, turn off **Pause media when muted**, **Force play on unmute**, and **Prevent car media auto-play**. If using a wireless adapter, unpair your phone from Mazda's native Bluetooth menu so calls route cleanly through Android Auto.
- **Cut-off voice prompts:** Enable **Fix cut-off navigation voice** in **Applications > Android Auto Settings**.

## 🔐 SSH Is Installed but Cannot Connect
The **Installed** status only confirms SSH is installed, not that Wi-Fi is connected. Connect your car to a saved Wi-Fi network with auto-connect enabled in Mazda **Settings > Devices > Wi-Fi**, and make sure Wi-Fi is turned on — by default Wi-Fi is **not** forced on at startup unless you enable it manually in Mazda settings or reinstall 🔐 [SSH Access](Tweak-SSH) with **Turn Wi-Fi on unit start** set to **On**.

## 🐢 Slow Performance or Laggy Mazda Connect
If your infotainment screen feels sluggish or slow to respond (especially if you already use Android Auto or Apple CarPlay for navigation instead of Mazda's built-in maps):
- **Try unplugging your stock Mazda Navigation SD card** (turn the car **OFF** before removing the SD card from the slot). The built-in NNG navigation engine uses significant background RAM and CPU on the CMU, so removing it can noticeably improve responsiveness.
- **Consequences of removing the Navigation SD card:**
  - **No stock Mazda Navigation** (built-in maps and routing are unavailable).
  - **No speed limits from Mazda's navigation data** on the Head-Up Display (HUD) and instrument cluster, because that data comes from the factory Navigation SD card.
  - *Android Auto Mod, speed limit signs:* They can still be shown without the SD card. Turn on **Show speed limit from AA navigation** (off by default) to read them from the Android Auto screen. It needs a color HUD, **Show navigation on HUD**, and Android Auto open on screen; cars with factory TSR also get them on the instrument cluster. See [Android Auto Mod](Tweak-Android-Auto) for supported navigation apps and limits.
  - *Android Auto Mod, turn arrows:* If HUD turn arrows fail to appear with the Navigation SD card removed, open **Applications > Android Auto Settings > Navigation** and turn **Show speed limit with Nav SD** off (`vbs` transport).

## ❄️ FAQ: Can MZD Tweaks Disable the 4°C / 39°F Low-Temperature Beep?
**No.** The chime/beep when outside temperature drops to 4°C (39°F) or lower is generated directly by the vehicle's **instrument cluster / body control module (IC/BCM)**, not by the MZD Connect infotainment head unit. MZD Tweaks cannot disable or mute it.

## 📸 Taking Screenshots for Support
If you need to share what appears on your Mazda Connect screen when asking for help or reporting a bug, see 📸 [Taking Screenshots](Taking-Screenshots).
