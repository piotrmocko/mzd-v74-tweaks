#!/bin/sh
# Reverse Camera for Mazda firmware 74.00.324, 331, 332 and 333.
# Launcher worker; shared runtime helpers are in ../../lib/.
# Replaces the stock images and patches the camera page of the selected options in one transaction.
set -u

# Help and invalid actions return before reports, mounts or system changes.
mzd_worker_usage() {
    echo 'Usage: sh run.sh <install|uninstall|status|preflight>'
    echo 'No arguments or --help: show usage without changing anything.'
}

if [ "$#" -gt 1 ]
then
    echo 'Expected exactly one action, or no arguments for usage.' >&2
    mzd_worker_usage >&2
    exit 1
fi
ACTION=${1:-}
case "$ACTION" in
    ''|--help|-h)
        mzd_worker_usage
        exit 0
        ;;
    install|uninstall|status|preflight)
        ;;
    *)
        echo 'Unknown action. Use install, uninstall, status or preflight.' >&2
        exit 1
        ;;
esac

SELF=$(readlink -f "$0") || exit 1
HERE=$(dirname "$SELF")
ROOT=$(CDPATH= cd "$HERE/../.." && pwd) || exit 1
# Public actions go through persistent package management. The controller
# sets MZD_WORKER_DIRECT only for its saved worker and deep inspection calls.
if [ "${MZD_WORKER_DIRECT:-}" != 1 ] && [ "$ACTION" != preflight ]; then
    exec sh "$ROOT/installer.sh" action "$(basename "$HERE")" "$ACTION"
fi
for library in manifest report system patch status settings restore shim vehicle packages; do
    file="$ROOT/lib/$library.sh"
    [ -f "$file" ] && [ ! -L "$file" ] && [ -r "$file" ] || {
        printf 'ERROR: Missing or unreadable library: %s\n' "$library" >&2
        exit 1
    }
    . "$file" || exit 1
done

mzd_manifest_load "$HERE/manifest.conf" || exit 1
. "$HERE/camera.sh" || exit 1

# Prints one preflight record. Only a detected unsupported car blocks; an unknown camera is a warning.
camera_check() {
    case "$(mzd_vehicle_camera)" in
        rear) printf 'info\tDetected a supported reversing camera.\n' ;;
        360)
            printf 'block\tDetected a 360 view camera. Its camera module draws the warning into the video, so this tweak cannot change it.\n'
            return 1 ;;
        none)
            printf 'block\tNo reversing camera detected. If the car has one, restart the CMU and check again: the camera is tested once after each start.\n'
            return 1 ;;
        *) printf 'warning\tCannot detect the reversing camera. This tweak needs a reversing camera and does not support 360 view cameras.\n' ;;
    esac
}

# The detail view asks before the options are chosen; staging asks with them.
if [ "$ACTION" = preflight ]; then
    # An unsupported camera comes first: uninstalling the old tweak would not help then.
    record=$(camera_check) || { printf '%s\n' "$record"; exit 1; }
    mzd_package_replaces remove-safety-warnings 'Remove Safety Warnings' || exit 1
    printf '%s\n' "$record"
    [ -n "${MZD_SETTINGS_FILE:-}" ] || exit 0
    rows=$(camera_rows) || exit 1
    [ -n "$rows" ] || { printf 'block\tTurn on at least one option before installing.\n'; exit 1; }
    exit 0
fi

# Prints installed, uninstalled, unavailable or broken; reasons go to stderr.
# A conflict probe asks only whether this tweak's own payload is present.
camera_state() (
    camera_assets || { printf 'Camera images or their table are missing or invalid.\n' >&2; exit 1; }
    rows=$(camera_rows) || exit 1
    [ -n "$rows" ] || { printf 'No Reverse Camera option is selected.\n' >&2; printf 'unavailable\n'; exit 0; }
    installed=0; original=0; unknown=0; total=0
    tab=$(printf '\t')
    while IFS="$tab" read -r name hash asset setting; do
        total=$((total+1))
        target=$(camera_target "$name")
        mzd_shim_parent_ok "$target" || exit 1
        if ! mzd_asset_readable "$target"; then
            printf 'Missing or unsupported camera file: %s\n' "$target" >&2
            unknown=1; continue
        fi
        backup=missing
        if [ -e "$target.org" ] || [ -L "$target.org" ]; then
            backup=invalid
            if mzd_asset_readable "$target.org"; then
                backup_hash=$(camera_hash "$target.org") || exit 1
                [ "$backup_hash" != "$hash" ] || backup=valid
            fi
            if [ "$backup" = invalid ]; then
                printf 'Invalid camera OEM backup: %s.org\n' "$target" >&2
                unknown=1; continue
            fi
        fi
        current=$(camera_file_state "$target" "$hash" "$asset") || exit 1
        if [ "$current" = original ]; then original=$((original+1))
        elif [ "$current" = installed ]; then
            installed=$((installed+1))
            if [ "$backup" != valid ]; then
                printf 'Replaced camera file has no verified original: %s\n' "$target" >&2
                unknown=1
            fi
        elif [ "${MZD_STATUS_CONFLICT_PROBE:-}" = 1 ]; then original=$((original+1))
        else
            printf 'Unknown camera file; nothing overwritten: %s\n' "$target" >&2
            unknown=1
        fi
    done <<CAMERA_ROWS
$rows
CAMERA_ROWS
    if [ "$unknown" = 1 ]; then
        if [ "$installed" -gt 0 ]; then printf 'broken\n'; else printf 'unavailable\n'; fi
    elif [ "$installed" = "$total" ]; then printf 'installed\n'
    elif [ "$original" = "$total" ]; then printf 'uninstalled\n'
    else printf 'Camera files are only partly replaced.\n' >&2; printf 'broken\n'; fi
)

camera_status() (
    status_restore_report=${MZD_REPORT:-}; status_restore_system=${MZD_SYSTEM:-}
    mzd_status_lock_available || mzd_fail 'Target is busy; retry status after the other operation.'
    mzd_require_assets "$SELF" "$HERE/manifest.conf" || exit 1
    mzd_require_tools awk md5sum cp cmp cut patch mktemp || exit 1
    rc=0
    mzd_check_firmware "$FIRMWARE" || rc=$?
    case "$rc" in
        0) ;;
        1) mzd_fail 'Cannot read the firmware version.' ;;
        *) mzd_status_emit unavailable "Requires firmware $FIRMWARE."; exit 0 ;;
    esac
    state=$(camera_state) || exit 1
    reason=
    case "${MZD_PACKAGE_STATE:-}:$state" in
        uninstalling:uninstalled|restoring:uninstalled|*:broken|*:unavailable) ;;
        *)
            if ! reason=$(mzd_status_dependencies 2>&1); then
                if [ "$state" = installed ]; then state=broken; else state=unavailable; fi
            else reason=; fi ;;
    esac
    # Only a new installation needs the camera. A camera fault must not turn an installed tweak into broken or
    # block its removal.
    case "$ACTION:${MZD_PACKAGE_STATE:-}:${MZD_STATUS_CONFLICT_PROBE:-}:$state" in
        uninstall:*|*:uninstalling:*|*:restoring:*|*:1:*) ;;
        *:uninstalled)
            if ! record=$(camera_check); then state=unavailable; reason=${record#*"$(printf '\t')"}; fi ;;
    esac
    mzd_status_emit "$state" "$reason"
)

# Stage every before/after pair and validate it before any write.
camera_plan() {
    mkdir "$MZD_REPORT/files" || return 1
    rows=$(camera_rows) && [ -n "$rows" ] || return 1
    number=0; tab=$(printf '\t')
    while IFS="$tab" read -r name hash asset setting; do
        number=$((number+1)); folder="$MZD_REPORT/files/$number"
        mkdir "$folder" || return 1
        target=$(camera_target "$name")
        printf '%s\n' "$target" > "$folder/target.path" || return 1
        printf '%s\n' "$hash" > "$folder/oem.md5" || return 1
        cp -a "$target" "$folder/before.data" && cmp -s "$target" "$folder/before.data" || return 1
        if [ "$ACTION" = install ]; then camera_replacement "$folder/before.data" "$asset" "$folder/after.data" || return 1
        elif [ "$(mzd_hash "$target")" = "$hash" ]; then cp "$target" "$folder/after.data" || return 1
        else cp "$target.org" "$folder/after.data" || return 1; fi
        mzd_hash "$folder/before.data" > "$folder/before.md5" || return 1
        mzd_hash "$folder/after.data" > "$folder/after.md5" || return 1
    done <<CAMERA_ROWS
$rows
CAMERA_ROWS
    : > "$MZD_REPORT/changed"
}

# Track failed writer temporaries before rollback writes replace the ledger.
camera_write() (
    mzd_restore_write "$@"; code=$?
    if [ -f "$MZD_REPORT/temp.path" ]; then
        cat "$MZD_REPORT/temp.path" >> "$MZD_REPORT/pending-temps" || exit 2
    fi
    exit "$code"
)

camera_cleanup() (
    result=0
    if [ -f "$MZD_REPORT/temp.path" ]; then
        cat "$MZD_REPORT/temp.path" >> "$MZD_REPORT/pending-temps" || result=1
    fi
    if [ "${CAMERA_COMMITTED:-0}" != 1 ] && [ -f "$MZD_REPORT/changed" ]; then
        awk '{a[NR]=$0} END{for(i=NR;i>0;i--)print a[i]}' "$MZD_REPORT/changed" > "$MZD_REPORT/reverse" || result=1
        while IFS= read -r number; do
            folder="$MZD_REPORT/files/$number"
            target=$(cat "$folder/target.path") || { result=1; continue; }
            if [ "$(mzd_hash "$folder/before.data")" != "$(cat "$folder/before.md5")" ]; then
                printf 'Rollback archive changed. Do NOT reboot.\n' >&4; result=1; continue
            fi
            cmp -s "$target" "$folder/before.data" && continue
            if cmp -s "$target" "$folder/after.data"; then
                camera_write "$target" "$folder/before.data" || {
                    printf 'Rollback write failed: %s. Do NOT reboot.\n' "$target" >&4; result=1;
                }
            else printf 'Concurrent change prevents rollback: %s. Do NOT reboot.\n' "$target" >&4; result=1; fi
        done < "$MZD_REPORT/reverse"
    fi
    if [ -f "$MZD_REPORT/pending-temps" ]; then
        while IFS= read -r temp; do
            owned=0
            for folder in "$MZD_REPORT/files/"*; do
                [ -f "$folder/target.path" ] || continue
                target=$(cat "$folder/target.path") || continue
                for path in "$target" "$target.org"; do
                    case "$temp" in "$path".mzd-restore-*)
                        suffix=${temp#"$path.mzd-restore-"}
                        case "$suffix" in ''|*[!0-9]*) ;; *) owned=1 ;; esac ;;
                    esac
                done
            done
            if [ "$owned" != 1 ] || ! rm -f "$temp"; then
                printf 'Cannot remove temporary file: %s. Do NOT reboot.\n' "$temp" >&4; result=1
            fi
        done < "$MZD_REPORT/pending-temps"
    fi
    mzd_system_cleanup || result=1
    exit "$result"
)

camera_apply() {
    # Create verified OEM backups. Managed uninstall removes owned backups after final verification.
    for folder in "$MZD_REPORT/files/"*; do
        target=$(cat "$folder/target.path") || return 1
        hash=$(cat "$folder/oem.md5") || return 1
        cmp -s "$target" "$folder/before.data" || mzd_fail 'Camera file changed after preflight.'
        if [ -e "$target.org" ] || [ -L "$target.org" ]; then
            mzd_asset_readable "$target.org" && [ "$(mzd_hash "$target.org")" = "$hash" ] || mzd_fail 'OEM backup changed after preflight.'
        elif ! cmp -s "$folder/before.data" "$folder/after.data"; then
            [ "$(mzd_hash "$target")" = "$hash" ] || mzd_fail 'No verified original; backup refused.'
            # Reuse the atomic writer so a failed copy never publishes a partial backup.
            camera_write "$target.org" "$folder/before.data" "$target" || return 1
            [ "$(mzd_hash "$target.org")" = "$hash" ] || return 1
        fi
    done
    for folder in "$MZD_REPORT/files/"*; do
        target=$(cat "$folder/target.path") || return 1
        [ "$(mzd_hash "$folder/before.data")" = "$(cat "$folder/before.md5")" ] &&
            [ "$(mzd_hash "$folder/after.data")" = "$(cat "$folder/after.md5")" ] || mzd_fail 'Transaction archive changed.'
        cmp -s "$target" "$folder/before.data" || mzd_fail 'Camera file changed before commit.'
        cmp -s "$folder/before.data" "$folder/after.data" && continue
        printf '%s\n' "${folder##*/}" >> "$MZD_REPORT/changed" || return 1
        camera_write "$target" "$folder/after.data" || return 1
    done
    for folder in "$MZD_REPORT/files/"*; do
        target=$(cat "$folder/target.path") || return 1
        cmp -s "$target" "$folder/after.data" || return 1
    done
    CAMERA_COMMITTED=1
}

if [ "$ACTION" = status ]; then camera_status; exit $?; fi
state=$(camera_status) || exit 1
case "$state" in
    installed|uninstalled) ;;
    *) printf 'Unsupported or incomplete camera file state; nothing changed.\n' >&2; exit 1 ;;
esac
CAMERA_COMMITTED=0
mzd_begin "$SELF" "$ID" camera_cleanup
mzd_system_begin
mzd_require_tools awk md5sum cp cmp cut patch mktemp readlink dirname mv rm cat sync || exit 1
mzd_validate_firmware "$FIRMWARE" || exit 1
mzd_system_lock "$LOCK" || exit 1
# Recheck under the lock: only OEM images or this tweak's own may be replaced.
state=$(camera_state 2> "$MZD_REPORT/state-reason") || mzd_fail "Cannot inspect the camera files. $(cat "$MZD_REPORT/state-reason")"
case "$state" in
    installed|uninstalled) ;;
    *) mzd_fail "The camera files are not in a complete supported state. $(cat "$MZD_REPORT/state-reason")" ;;
esac
mzd_report_start
if [ "$ACTION:$state" = install:installed ] || [ "$ACTION:$state" = uninstall:uninstalled ]; then
    CAMERA_COMMITTED=1
    MZD_SUCCESS="Camera files are already $state; nothing changed.
Reports: $MZD_REPORT"
    exit 0
fi
camera_plan || mzd_fail 'Cannot prepare all camera files; nothing changed.'
mzd_system_watchdog_disable || exit 1
mount_point=$(mzd_shim_mount "$CAMERA_ROOT") || exit 1
mzd_system_remount_rw "$mount_point" || exit 1
camera_apply || mzd_fail 'Camera file transaction failed; restoring entry state.'
MZD_SUCCESS="$number camera screen files verified. Restart to apply.
Reports: $MZD_REPORT"
