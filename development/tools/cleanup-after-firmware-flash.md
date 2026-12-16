# `cleanup-after-firmware-flash.sh` — Remove stale tweak data after a reflash

After a firmware reflash, `/tmp/mnt/data_persist` can still hold saved state from earlier tweak
installs (for example `broken` packages). This script backs those directories up to the USB drive
and then deletes them from the CMU.

## Directories handled

- `/tmp/mnt/data_persist/mzd-tweaks/` (all tweak payloads, including the shared GUI runtime `gui/`, SSH `ssh/` and the TP-Link driver `wl/`; stops the shared GUI and SSH services first when present)
- `/tmp/mnt/data_persist/oem-aa-mod/`
- `/tmp/mnt/data_persist/cp-hud-mod`
- `/tmp/mnt/data_persist/fuel-ending`
- `/tmp/mnt/resources/mzd-tweaks/` (legacy SSH and Touch payloads of older versions; backed up to `<timestamp>/resources/mzd-tweaks/`; stops the SSH service first when `ssh/service.sh` is present, and remounts `/tmp/mnt/resources` read-write only if needed)

The GUI extension files in `/tmp/mnt/data/integration/` are cleaned too. Only these items are
handled (backed up to `<name>/integration/`): the Opera boot hook `developer_mode_GuiConfig.js` and
the legacy `mzd-gui-modules/`, `mzd-gui-runtime/`, `mzd-gui-registry.js` and `mzd-gui-services.tsv`
of older GUI runtimes. The boot hook is removed only when it is identical to the GUI runtime's
`boot.js`. The Factory Reset recovery line in `/jci/scripts/start_normal_mode.sh` is left as it is:
a firmware reflash restores that file, and the line does nothing once `gui/runtime/recover.sh` is gone. Other files in `integration/` are
never touched. The shared GUI services (including the Android Auto settings service) are stopped
first when their supervisor is present, Android Auto wireless processes (`aaw_listend`,
`aaw_handler`, and AA-only `hostapd`/`udhcpd` matched by `/tmp/aa-hostapd-wlan1.conf` and
`/tmp/aa-udhcpd.conf` in `/proc/<pid>/cmdline`) are stopped when cleaning `mzd-tweaks` or
`oem-aa-mod`, and `/tmp/mnt/data` is remounted read-write only if needed and restored afterwards.

Missing directories are reported and skipped. Symbolic links and plain files are never touched.

## Safety

- **Stock boot/service config validation.** Before selecting or deleting anything (including in
  `--dry-run`), the script verifies that `/jci/scripts/stage_wifi.sh`, `/jci/sm/sm.conf`, and
  `/jci/sm/sm_WCP.conf` are readable regular files matching their stock `74.00.324` OEM MD5 hashes.
  If any of them is modified, missing, or a symlink, it refuses and exits `1` so deleting referenced
  shims or services cannot cause a CMU boot/crash loop.
- **Destructive on the CMU, after a verified backup.** Each directory is copied to
  `<usb>/cleaned-up-data/<YYYYMMDD-HHMMSS>/<name>/`, compared (file list and `cksum`), and only then
  deleted. If verification fails, that original is kept and the exit status is `1`.
- **USB required.** Without a mounted USB drive the script refuses and deletes nothing. The USB
  drive, `data_persist`, `data`, and `resources` are remounted read-write only if they are
  read-only, and restored afterwards.
- Needs root. The paths are fixed; nothing is taken from arguments.
- The backup can contain device or personal data. Do not publish it.

## Usage

```sh
sh /tmp/mnt/sda1/scripts/cleanup-after-firmware-flash.sh --dry-run   # show the plan only
sh /tmp/mnt/sda1/scripts/cleanup-after-firmware-flash.sh
```

Set `USB_MOUNT=/tmp/mnt/sdb1` to choose the drive explicitly. The result is logged in
`<usb>/cleaned-up-data/<timestamp>/cleanup.log`. Exit status `0` means every present directory was
backed up and deleted.
