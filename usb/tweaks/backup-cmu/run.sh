#!/bin/sh
# Read-only system backup: /jci and /etc. No root remount, watchdog changes, dialogs or reboot.
set -u
SELF=$(readlink -f "$0") || exit 1
HERE=$(dirname "$SELF")
ROOT=$(CDPATH= cd "$HERE/../.." && pwd) || exit 1
. "$ROOT/lib/manifest.sh" || exit 1
mzd_manifest_load "$HERE/manifest.conf" || exit 1
EXPORT_SOURCES='/jci /etc'
EXPORT_TOOLS='zip unzip mktemp'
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
}
. "$ROOT/lib/export.sh" || exit 1
mzd_export_main "$@"
