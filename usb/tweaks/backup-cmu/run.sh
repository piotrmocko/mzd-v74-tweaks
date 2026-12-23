#!/bin/sh
# Read-only system backup.
# No root remount, watchdog changes, dialogs or reboot.
set -u
SELF=$(readlink -f "$0") || exit 1
HERE=$(dirname "$SELF")
ROOT=$(CDPATH= cd "$HERE/../.." && pwd) || exit 1
. "$ROOT/lib/manifest.sh" || exit 1
mzd_manifest_load "$HERE/manifest.conf" || exit 1
EXPORT_SOURCES='/jci /etc'
EXPORT_FILES='/usr/bin/autostart /usr/bin/aap_service /data/log/syslog-ng.conf /lib/modules/3.0.35/kernel/net/wireless/cfg80211.ko'
EXPORT_TOOLS='zip unzip mktemp cmp'
EXPORT_OWN_FILES='jci.zip etc.zip'  # written by this export, not copied: gets the real date
EXPORT_MIN_KB=174080
mzd_export_run() {
    for source in $EXPORT_SOURCES; do
        name=${source##*/}; archive="$EXPORT_PARTIAL/$name.zip"
        mzd_export_progress 0 0 "Creating $name backup"
        (cd "${source%/*}/" && zip -q -r -y "$archive" "$name") >> "$EXPORT_PARTIAL/run.log" 2>&1 || {
            printf '%s archive creation failed. See the incomplete export run.log.\n' "$name" >&2; return 1;
        }
        mzd_export_progress 0 0 "Verifying $name backup"
        unzip -t "$archive" >> "$EXPORT_PARTIAL/run.log" 2>&1 || {
            printf '%s archive integrity check failed.\n' "$name" >&2; return 1;
        }
    done
    printf 'Extra files: %s\n' "$EXPORT_FILES" >> "$EXPORT_PARTIAL/run.log"
    for file in $EXPORT_FILES; do
        if [ ! -f "$file" ] || [ ! -r "$file" ]; then
            printf 'Skipped unavailable extra file: %s\n' "$file" >> "$EXPORT_PARTIAL/run.log"
            printf 'Skipped unavailable file: %s\n' "$file"
            continue
        fi
        target="$EXPORT_PARTIAL/${file#/}"
        mzd_export_progress 0 0 "Backing up ${file##*/}"
        mkdir -p "${target%/*}" && cp "$file" "$target" >> "$EXPORT_PARTIAL/run.log" 2>&1 || {
            printf '%s backup failed. See the incomplete export run.log.\n' "${file##*/}" >&2; return 1;
        }
        cmp -s "$file" "$target" >> "$EXPORT_PARTIAL/run.log" 2>&1 || {
            printf '%s backup verification failed.\n' "${file##*/}" >&2; return 1;
        }
    done
}
. "$ROOT/lib/export.sh" || exit 1
mzd_export_main "$@"
