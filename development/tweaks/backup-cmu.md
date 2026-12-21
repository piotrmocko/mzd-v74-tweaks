# Backup System

System command for any firmware (`firmware=any` in the manifest). Select **Run** in the launcher, or invoke `sh run.sh run`. `status` is read-only and returns `uninstalled` when ready (displayed as Ready), or `unavailable` with a reason on stderr.

Creates `jci.zip` from `/jci` and `etc.zip` from `/etc` (`EXPORT_SOURCES`), preserving symbolic links; links in `/etc` that point into `/data`, `/config-mfg` or `/tmp` are stored as links, not followed. Also copies and verifies `/usr/bin/autostart`, `/usr/bin/aap_service`, `/data/log/syslog-ng.conf` and `/lib/modules/3.0.35/kernel/net/wireless/cfg80211.ko` (`EXPORT_FILES`) into `usr/bin/autostart`, `usr/bin/aap_service`, `data/log/syslog-ng.conf` and `lib/modules/3.0.35/kernel/net/wireless/cfg80211.ko` using `cmp -s`; any extra file absent on the current firmware is skipped and logged in `run.log` so partial backups still complete. `/usr` is not otherwise included: it holds stock OEM binaries that no tweak changes. Verifies each archive with `unzip -t` before publishing the completed folder. Progress shows preparation, archive creation and verification, plus elapsed time; it is not a byte percentage. Allow 20–30 minutes and keep vehicle power on.

Output is saved on the USB containing this worker, under `exports/backup-cmu/<timestamp>-<unique>-complete/`. Each run creates a separate folder with `run.log`. Failed runs retain a folder with `.incomplete`; they are never labelled complete. The final dialog displays the output path or failure details.

The worker resolves its own location and checks the actual USB mount and available space. It may temporarily remount that USB writable and restores its original mount mode afterwards. It does not remount internal storage, stop the watchdog, install anything or reboot. Keep the USB connected until the result appears. Source data stays unchanged.

Uses shared `lib/export.sh`. `progress=true` enables RAM-based background-job polling through the existing bridge. No Python or Node.js is needed on the vehicle.
