MZD TWEAKS - USB INSTALLER GUIDE
==================================

Project: MZD Tweaks - personalize your drive.
Target firmware: MZD Connect 1, version 74.00.324 / 74.00.324A, 74.00.331 / 74.00.331A, 74.00.332 / 74.00.332A, or 74.00.333 / 74.00.333A.
Installer language: English only (in-car interface tweaks support up to 41 MZD languages).

1. PREPARE YOUR USB DRIVE
-------------------------
- Use a FAT32-formatted USB drive (up to 32 GB recommended).
- Download mzd-v74-tweaks-X.Y.Z.zip from Releases (NOT GitHub's "Source code (zip)")
  and extract its contents directly onto the main (root) folder of the USB drive
  (or copy the contents of the usb/ folder).
- Do NOT put the files inside another subfolder.
- Make sure these files are at the root of the USB drive:
  * jci-autoupdate
  * the long filename ending in .up
  * autorun.sh, installer.sh, installer.conf, tweaks/, lib/, ui/

2. START THE INSTALLER IN YOUR CAR
----------------------------------
- Park safely. Keep the car in ACC power mode (press Start once without
  pressing the brake or clutch pedal) and wait for the Mazda screen to finish
  loading.
- Remove other USB drives if possible, then plug in this USB drive.
- After a few seconds, the MZD Tweaks welcome notice will appear.
- Select OK to open the installer menu, or Exit to return to Mazda Connect
  without changing anything.
- To leave the USB drive plugged in without the installer opening every time,
  install MZD Tweaks and set auto_start=off in installer.conf on the USB drive.
  The installer then opens when you select this USB drive in Entertainment.
- Keep the USB drive plugged in and vehicle power on until any action finishes.
- IMPORTANT: Always select Exit (or Restart) in the installer BEFORE unplugging
  the USB drive. If you unplug the USB drive while the installer is still open,
  the Exit button stops working (plug the USB drive back in and tap Exit, or
  hold NAV + MUTE for ~10 seconds to reboot if nothing is running).

3. USING THE MENU
-----------------
- Tweaks are organized into four tabs: Interface, System, Tools, Traffic Jam.
- Status colors:
  * Green  = Installed
  * Grey   = Not installed (or Ready for tools)
  * Amber  = Unavailable (a requirement is not met; open to read why)
  * Red    = Broken installation or Error (open to read details)
- Controls:
  * Touchscreen: tap any tab, tweak, or button.
  * Commander knob: rotate or tilt to move, press to select. Inside a tweak's
    details screen, tilt up/down to scroll the description and rotate to move
    between buttons. Press Back to return to the list or Exit.
- Select a tweak to read its description before choosing Install, Uninstall, or
  Run. Always tap OK on the result message before continuing.
- If a tweak requires a restart, choose Restart when exiting the installer
  (or hold NAV + MUTE for a few seconds to reboot manually).
- Tweaks with saved settings will ask whether to keep or remove your settings
  when you uninstall them. Updates keep your settings automatically.

4. WHERE BACKUPS AND LOGS ARE SAVED ON THIS USB
-----------------------------------------------
- System backups (from Backup System): exports/backup-cmu/
- Running logs (from Log Collector): exports/logs-collector/
- Custom scripts (for Scripts Runner): scripts/*.sh
- Action reports (for troubleshooting): reports/<tweak-id>/
- Installer logs: installer-logs/

5. NEED HELP?
-------------
- Full guides, screenshots, and tweak details are in the project Wiki:
  https://github.com/piotrmocko/mzd-v74-tweaks/wiki
- Questions & community help:
  https://github.com/piotrmocko/mzd-v74-tweaks/discussions
- Report a bug:
  https://github.com/piotrmocko/mzd-v74-tweaks/issues
