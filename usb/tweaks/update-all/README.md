# Update All Tweaks

Updates every installed tweak that has a newer version on this USB drive, one after the other, and keeps its settings.

## Usage

1. Park the car, keep the ignition on and stay in the installer until the run finishes.
2. Open **Tools -> Update All Tweaks**. Choose **Mode: List only** first to see what would be updated; it changes nothing.
3. Choose **Mode: Update** and select **Run**.
4. When it reports `All done`, exit the installer and restart.

## How it works

- It only calls the normal `installer.sh action <id> update|uninstall|install` commands. It never edits head unit files itself.
- Tweaks with a menu or app go first, then the rest. A plain Update is used where the installer accepts it.
- Tweaks that cannot be updated in place (for example after a GUI API change) are uninstalled and installed again as one group. Before anything is removed, it checks that every member of the group is on this USB, supports the firmware and has no conflict.
- The group and its settings are saved in `exports/update-all/pending` first. If the run is interrupted, do not restart; select **Run** again and it continues.
- Tweaks that are not on this USB, or are not older than the USB version, stay as they are.

The output of every step is written to `exports/update-all/last-run.log` on the USB drive.

If it reports `STOPPED ... Do NOT restart`, keep the ignition on and check that log before doing anything else.
