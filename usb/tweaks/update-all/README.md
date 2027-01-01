# Update All Tweaks

Updates every installed tweak that has a newer version on this USB drive, one after the other, and keeps its settings.

## Usage

The installer offers this tool when it opens and finds updates, or an unfinished run.

1. Park the car, keep the ignition on and stay in the installer until the run finishes.
2. Open **Tools -> Update All Tweaks**. Choose **Mode: List only** first to see what would be updated; it changes nothing.
3. Choose **Mode: Update** and select **Run**.
4. When it reports `All done`, exit the installer and restart.

## How it works

- It only calls the normal `installer.sh action <id> update|uninstall|install` commands. It never edits tweak or system files itself. Each tweak checks the firmware on its own.
- Installed tweaks are checked first. If a saved installation is incomplete, the installer refuses every update, so the run stops without changing anything and names it. A tweak whose files on the head unit are damaged is skipped; while a menu tweak is damaged, all menu tweaks are skipped, because they share files.
- A plain Update is used wherever possible. If the installer refuses it (conflict, missing requirement, firmware, failed preflight), nothing changes on that tweak: it is skipped and the rest is updated.
- Some updates can never be done in place: a newer GUI API, a changed tweak type, or a tweak that others depend on. These are uninstalled and installed again as one group. Requirements, conflicts, file ownership, settings, compatibility checks and free space are checked for the whole group before anything is removed. If one member cannot come back, the group is left as it is.
- The group and its settings are saved in `exports/update-all/pending/<mark>` first. If the run is interrupted, do not restart; select **Run** again and it finishes the removal and the installation.
- The mark is a random value, also kept in `/tmp/mnt/data_persist/mzd-tweaks/update-all.id` on the head unit until the group is complete. A list without a matching mark (another car, or this one after Restore System) is named and ignored, but stays on the USB for the car it belongs to.
- A tweak of an unfinished group that you uninstall yourself stays uninstalled, and so does a removed one that requires it.
- SSH Access and Touchscreen While Driving from MZD Tweaks 2.0.0 are updated in place, although their files are in an old folder. If that folder holds anything that no intact installation owns, System check still blocks and nothing is changed.
- Tweaks that are not on this USB, or are not older than the USB version, stay as they are.

The result lists every skipped tweak with the reason. The output of every step is written to `exports/update-all/last-run.log` on the USB drive.

## Exit codes

| Code | Meaning |
| --- | --- |
| 0 | Finished. Skipped tweaks, if any, are listed. |
| 1 | Stopped. No tweak is half changed; the message says what to do. |
| 2 | A tweak was left half changed. Do NOT restart; keep the ignition on and check the log first. Select **Run** again: it names the tweak to uninstall. Keep its configuration when asked, or its settings are lost. |
