---
name: troubleshooting-guide
description: Diagnose and resolve common MZD Tweaks issues for end users. Use when users report installation problems, tweaks not working, system check messages, exit button failures, screen going dark, SSH connectivity issues, or any other symptom. Always gather details first and search GitHub Issues, Pull Requests (open and closed), Discussions, and Releases before recommending escalation. All paths are relative to the repository root.
---

# MZD Tweaks Troubleshooting Guide

Use this structured workflow to diagnose and resolve common MZD Tweaks issues. Always gather details and search existing GitHub threads before recommending escalation.

## Step 1: Collect Details First

1. **Firmware version & region** — Settings > System > About > Version Information (e.g., `74.00.324A EU N`, `74.00.331A 4A N`, `74.00.332A 4A N`, `74.00.333A 4A N`)
2. **MZD Tweaks version** — Installer footer or `usb/VERSION`
3. **Exact symptom & error text** — What happens, when, and any messages/colors shown
4. **Recent changes** — Fresh install, update from an older version (e.g., 2.0.0), firmware reflash, or prior MZD-AIO / standalone tweaks
5. **USB drive details** — Capacity (≤32 GB recommended), FAT32 format, brand/model

## Step 2: Search GitHub History for Existing Answers

Before answering or telling the user to open a new thread, search **both open and closed** GitHub records for matching symptoms, tweak IDs, firmware versions, or error text:

- **Issues (open & closed):** `https://github.com/piotrmocko/mzd-v74-tweaks/issues?q=<keywords>`
- **Pull Requests (open & closed):** `https://github.com/piotrmocko/mzd-v74-tweaks/pulls?q=<keywords>`
- **Discussions:** `https://github.com/piotrmocko/mzd-v74-tweaks/discussions?discussions_q=<keywords>`
- **Releases / release notes:** `https://github.com/piotrmocko/mzd-v74-tweaks/releases`

Note whether a matching fix is already in the latest release, only in a PR/`development`, or still open with a workaround.

## Step 3: Common Issues & Solutions

For full screenshots and user-facing explanations, always link [wiki/Troubleshooting.md](../../../wiki/Troubleshooting.md).

### Issue 1: Installer Does Not Open
1. **Verify compatibility:** Must be Gen 1 (circular icons, red glow) on `74.00.324`/`324A` (`EU`, `NA`, `JP`, `4A`/`ADR`), `74.00.331`/`331A` (`4A`/`ADR`), `74.00.332`/`332A` (`4A`/`ADR`), or `74.00.333`/`333A` (`4A`/`ADR`). Not compatible with Gen 2, `CH` region, China-market `KD5J`/`GW3S`/`GW7D`, or older `59.xx`/`70.xx`/`74.00.200`–`311` builds ([wiki/Compatibility-and-Firmware-Update.md](../../../wiki/Compatibility-and-Firmware-Update.md)).
2. **Check downloaded archive:** Download `mzd-v74-tweaks-X.Y.Z.zip` from **Assets** on [Releases](https://github.com/piotrmocko/mzd-v74-tweaks/releases/latest) — **not** GitHub's *Source code (zip)*.
3. **Verify USB format & root layout:** FAT32 (≤32 GB recommended). Contents must sit at the **root** of the USB drive (not inside a subfolder), including `jci-autoupdate`, the long `.up` file, `autorun.sh`, `installer.sh`, `tweaks/`, `lib/`, and `ui/`.
4. **Try another USB port** and unplug other USB drives or phones first.

### Issue 2: Exit Button Stops Working After Unplugging USB
- **Symptom:** `Exit failed; retry Exit`.
- **Cause:** Closing triggers `installer.sh` on the USB stick.
- **Fix:** Plug the same USB drive back in, wait a few seconds, and tap **Exit** or **Restart**. If no operation is running, hold **NAV + MUTE** for ~10 seconds to reboot.
- **Prevention:** Wait for Mazda Connect to return after tapping **Exit**/**Restart** before unplugging.

### Issue 3: "System check" Message After Welcome Screen

| Cause shown | Solution |
| --- | --- |
| Older MZD Tweaks files (`legacy_mzd`) or firmware flashed over installed tweaks (`post_reflash`) | Run **Restore System > All MZD Tweaks**, restart CMU, then reinstall. If the message says another mod changed startup files, use **Everything, including other mods** instead. |
| **Restore System cannot remove them** (no matching backup for modified `sm.conf`, `sm_WCP.conf`, `stage_wifi.sh`, or `start_normal_mode.sh`) | Uninstall the other mod with its own installer or flash stock firmware, then run **Restore System > All MZD Tweaks**. |
| **Updates available** (`tweak_updates`) or Update All was interrupted (`reinstall_unfinished`) | Run **Tools > Update All Tweaks**. Settings are kept. For in-car apps/menus it skips, use the next row. |
| Older in-car apps/menus without an update on the USB drive (`gui_update`) | Run **Restore System > Apps and menus only**, then reinstall. Saved app data and settings are kept. |
| **MZD-AIO was found** (`aio_installed`) | Run MZD-AIO's **Full Restore** first, then run **Restore System > Everything, including other mods** (or re-flash stock firmware). |
| **Other mods changed system files** / differs from catalogued stock | Uninstall the foreign mod with its own installer or run **Restore System > Everything, including other mods**. On an unmodified uncatalogued regional variant without a foreign `LD_PRELOAD` library, installs are not blocked except for tweaks targeting the differing file. |

### Issue 4: Tweak Says "Not installed" but Installation Is Refused
- An older test package or legacy tweak modified the same file without a saved record.
- Read the exact reason, uninstall the older tweak with its original package first, or review [wiki/Backup-and-restore.md](../../../wiki/Backup-and-restore.md).

### Issue 5: "Unavailable" (Amber) or "Broken" (Red)
- Open the tweak to read the exact reason.
- **Unavailable:** Usually an unmet hardware/firmware requirement (e.g., no color windshield HUD, already has factory wireless CarPlay).
- **Broken:** A file was changed or damaged outside the installer. If **Restore backup** is shown, it lists the file and every affected tweak (restoring removes their changes, and the tweak needs an Install afterwards).

### Issue 6: Screen Goes Dark (Backlight Off)
- Only affects older launchers up to Release 1.0.1 / MP3-based scripts via Diagnostic Test Screen > **DISPLAY TOGGLE**. Current releases no longer expose that menu.
- Shine a flashlight at an angle across the screen to see the unlit image, tap **DISPLAY TOGGLE** again, or as a last resort navigate to **Settings > System > Restore Factory Settings**.

### Issue 7: SSH Installed but Cannot Connect
- **Installed** only confirms SSH is installed, not that Wi-Fi is connected.
- Connect the car to a saved Wi-Fi network with auto-connect in **Settings > Devices > Wi-Fi**, or reinstall **SSH Access** with **Turn Wi-Fi on unit start** set to **On**.

### Issue 8: Slow Performance or Laggy Mazda Connect
- If you already use Android Auto or CarPlay instead of built-in maps, try turning the car **OFF** and removing the stock **Mazda Navigation SD card** (the NNG navigation engine uses significant RAM/CPU).
- **Trade-offs:** No stock Mazda Navigation and no Traffic Sign Recognition (TSR) / speed limits on HUD or cluster.
- *Android Auto Mod note:* If HUD turn arrows stop appearing with the Nav SD removed, open **Applications > Android Auto Settings > Navigation** and turn **Show speed limit with Nav SD** off (`vbs` transport).

### Issue 9: Android Auto Common Fixes

| Symptom | Fix |
| --- | --- |
| Touchscreen only works when parked | Install **Touchscreen While Driving** as well |
| Calls kick back to Mazda UI or freeze AA | In **Applications > Android Auto Settings**, turn off **Pause media when muted**, **Force play on unmute**, and **Prevent car media auto-play** |
| Cut-off voice prompts | Enable **Fix cut-off navigation voice** in **Applications > Android Auto Settings** |
| Wireless adapter call routing issues | Unpair phone from Mazda's native Bluetooth menu so calls route through Android Auto |

### Issue 10: Operation Fails or Says "Do NOT Reboot"
- Keep the USB drive plugged in until the message appears.
- If it says **Do NOT reboot**, do **not** restart the car yet.
- Save `reports/<tweak-id>/` and `installer-logs/` from the USB drive and ask for help in [Discussions](https://github.com/piotrmocko/mzd-v74-tweaks/discussions) or open an [Issue](https://github.com/piotrmocko/mzd-v74-tweaks/issues).

### FAQ: Can MZD Tweaks Disable the 4°C / 39°F Beep?
- **No.** That chime comes from the instrument cluster / BCM, not the Mazda Connect CMU.

## Diagnostic Commands (Advanced Users with Terminal & USB Keyboard)

```sh
# Check firmware version
grep -E '^JCI_SW_(VER|VER_PATCH|FLAVOR)=' /jci/version.ini

# List installed tweak records
ls /tmp/mnt/data_persist/mzd-tweaks/installed/

# View recent installer logs (replace <usb> with your USB mount, e.g. /tmp/mnt/sda1;
# each installer start has its own folder)
cat <usb>/installer-logs/*/launcher.log | tail -n 50

# Run read-only system check (takes no arguments)
sh <usb>/installer.sh system-check
```

## Quick Decision Tree

```text
Installer won't open?
├── No welcome notice → Check Gen 1/firmware, FAT32 root layout (incl. .up file), Assets ZIP
└── Welcome opens, system check blocks → Follow System check table above

Tweak won't install?
├── "Not installed" but refused → Uninstall conflicting legacy tweak first
└── "Unavailable" → Open tweak to read hardware/firmware requirement

Tweak not working after install?
├── Check status color (green = installed, amber/red = read exact reason)
├── Search GitHub Issues, PRs (open & closed), Discussions, and Releases
├── Try Restore backup if offered
└── Collect reports/<tweak-id>/ and installer-logs/

Screen frozen?
└── Hold NAV + MUTE ~10 seconds (wait 30–90 seconds for reboot)
```

## When to Escalate

Only after searching GitHub Issues, PRs (open & closed), Discussions, and Releases:
1. A critical message says **Do NOT reboot** (save logs first).
2. System check cannot resolve via Restore System.
3. A tweak fails repeatedly on supported firmware after following these steps.
4. Unusual CMU behavior not covered in [wiki/Troubleshooting.md](../../../wiki/Troubleshooting.md).

Remind users to follow [wiki/Reporting-Issues-and-Discussions.md](../../../wiki/Reporting-Issues-and-Discussions.md) and **redact personal info** (never share full vehicle/firmware dumps, private SSH keys, Bluetooth names, or Wi-Fi passwords).
