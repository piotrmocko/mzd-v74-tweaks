#!/bin/sh
# Run MZD-AIO Full System Restore safely through MZD Installer on firmware 74.00.324.
set -u

case "${1:-}" in
    ''|-h|--help)
        [ "$#" -le 1 ] || { printf 'Expected at most one argument.\n' >&2; exit 1; }
        printf 'Usage: sh run.sh <run|status> [delete_backups=true|false]\n'
        exit 0
        ;;
esac

ACTION=$1
case "$ACTION" in
    status)
        [ "$#" = 1 ] || { printf 'Unexpected arguments for status.\n' >&2; exit 1; }
        ;;
    run)
        shift
        ;;
    *)
        printf 'Unsupported action. Use run or status.\n' >&2
        exit 1
        ;;
esac

SELF=$(readlink -f "$0") || exit 1
HERE=$(dirname "$SELF")
ROOT=$(CDPATH= cd "$HERE/../.." && pwd) || exit 1
for library in manifest report system export settings packages; do
    file="$ROOT/lib/$library.sh"
    [ -f "$file" ] && [ ! -L "$file" ] && [ -r "$file" ] || {
        printf 'ERROR: Missing or unreadable library: %s\n' "$library" >&2
        exit 1
    }
    . "$file" || exit 1
done

mzd_manifest_load "$HERE/manifest.conf" || exit 1

aio_restore_has_saved_packages() {
    [ -d "$MZD_PACKAGE_STORE" ] || return 1
    for entry in "$MZD_PACKAGE_STORE"/* "$MZD_PACKAGE_STORE"/.[!.]* "$MZD_PACKAGE_STORE"/..?*; do
        [ -e "$entry" ] || [ -L "$entry" ] || continue
        return 0
    done
    return 1
}

aio_restore_check() {
    [ -r /jci/version.ini ] || { printf 'Cannot read firmware version.\n' >&2; return 1; }
    mzd_line_is "JCI_SW_VER=\"MAZ_CMU-150_$FIRMWARE\"" /jci/version.ini || {
        printf 'Requires firmware %s.\n' "$FIRMWARE" >&2
        return 2
    }
    mzd_export_mount || return 2
    [ -f "$HERE/assets/full-restore.sh" ] && [ ! -L "$HERE/assets/full-restore.sh" ] &&
        [ -r "$HERE/assets/full-restore.sh" ] || {
        printf 'Missing or unreadable AIO restore script.\n' >&2
        return 1
    }
    [ -d "$HERE/assets/config_org" ] && [ ! -L "$HERE/assets/config_org" ] &&
        [ -r "$HERE/assets/config_org" ] || {
        printf 'Missing or unreadable config_org assets.\n' >&2
        return 1
    }
    for tool in awk cat chmod cmp cp cut df dirname du find grep killall ln mkdir mv pkill readlink rm sed sort sync tr; do
        command -v "$tool" >/dev/null 2>&1 || {
            printf 'Required tool is missing: %s\n' "$tool" >&2
            return 2
        }
    done
    available_kb=$(df -Pk "$EXPORT_MOUNT" | awk 'NR==2 {print $4}')
    case "$available_kb" in
        ''|*[!0-9]*)
            printf 'Cannot determine USB free space.\n' >&2
            return 1
            ;;
    esac
    [ "$available_kb" -ge 32768 ] || {
        printf 'Not enough free space on the originating USB (need at least 32768 KiB).\n' >&2
        return 2
    }
    if aio_restore_has_saved_packages; then
        printf 'Uninstall MZD Tweaks packages (or run Tools > Restore originals) before running AIO Restore.\n' >&2
        return 2
    fi
    return 0
}

if [ "$ACTION" = status ]; then
    reason=$(aio_restore_check 2>&1); code=$?
    case "$code" in
        0) printf 'uninstalled\n' ;;
        2) printf 'unavailable\n'; printf '%s\n' "$reason" >&2 ;;
        *) printf '%s\n' "$reason" >&2; exit 1 ;;
    esac
    exit 0
fi

aio_restore_check || exit 1

settings_tmp=''
pre_cleanup() {
    [ -z "${settings_tmp:-}" ] || rm -f "$settings_tmp"
}
trap 'pre_cleanup' 0
trap 'exit 1' INT TERM

if [ -z "${MZD_SETTINGS_FILE:-}" ]; then
    settings_tmp=$(mktemp /tmp/mzd-aio-restore-settings.XXXXXX) || exit 1
    mzd_settings_normalize "$HERE/manifest.conf" "$@" > "$settings_tmp" || exit 1
    MZD_SETTINGS_FILE=$settings_tmp
    export MZD_SETTINGS_FILE
else
    [ "$#" = 0 ] || { printf 'Values already supplied by the controller.\n' >&2; exit 1; }
fi
mzd_settings_check "$HERE/manifest.conf" "$MZD_SETTINGS_FILE" || exit 1

DELETE_BACKUPS=$(mzd_setting delete_backups) || exit 1
case "$DELETE_BACKUPS" in
    true) DEL_BAKUPS=1 ;;
    false) DEL_BAKUPS=0 ;;
    *) printf 'Invalid delete_backups setting: %s\n' "$DELETE_BACKUPS" >&2; exit 1 ;;
esac

AIO_RESTORE_STARTED=0
aio_restore_cleanup() (
    result=0
    [ -z "${settings_tmp:-}" ] || rm -f "$settings_tmp" || result=1
    if [ "${AIO_RESTORE_STARTED:-0}" = 1 ]; then
        mzd_system_cleanup allow-busy-remount || result=1
    else
        mzd_system_cleanup || result=1
    fi
    exit "$result"
)

aio_restore_mount_for() {
    awk -v path="$1" '
        $3!="rootfs" && ($2=="/" || path==$2 || index(path,$2 "/")==1) {
            if (length($2) > length(best)) best = $2
        }
        END { if (best == "") exit 1; print best }
    ' /proc/mounts
}

mzd_begin "$SELF" "$ID" aio_restore_cleanup
mzd_system_begin

mzd_system_lock "$MZD_PACKAGE_LOCK" || exit 1
mzd_system_lock /tmp/mzd-restore-originals.lock || exit 1

if aio_restore_has_saved_packages; then
    mzd_fail 'Uninstall MZD Tweaks packages (or run Tools > Restore originals) before running AIO Restore.'
fi

mzd_export_progress 0 0 'Preparing system for AIO Restore'
mzd_system_watchdog_disable || exit 1

for target_dir in / /jci /etc /usr/lib /tmp/mnt/resources /tmp/mnt/data_persist /tmp/mnt/data; do
    if mp=$(aio_restore_mount_for "$target_dir" 2>/dev/null); then
        mzd_system_remount_rw "$mp" || exit 1
    fi
done

AIO_RESTORE_STARTED=1
MYDIR=$MZD_REPORT
ASSETS_DIR="$HERE/assets"
USER_COLOR_DIR="$MZD_USB/user/$ID/color-schemes/Red/jci"
STAGE_WIFI='/jci/scripts/stage_wifi.sh'
NEW_BKUP_DIR='/tmp/mnt/resources/dev/org_files'
OEM_CATALOG="$ROOT/tweaks/restore-originals/assets/oem-catalog.tsv"
CAMERA_CATALOG="$ROOT/tweaks/remove-safety-warnings/assets/camera-images.tsv"

export MYDIR ASSETS_DIR USER_COLOR_DIR STAGE_WIFI NEW_BKUP_DIR DEL_BAKUPS OEM_CATALOG CAMERA_CATALOG

restore_rc=0
(
    unset MZD_SETTINGS_FILE MZD_SETTINGS_LIVE INSTALLER_STATE INSTALLER_LOG
    exec /bin/sh "$HERE/assets/full-restore.sh"
) || restore_rc=$?

if [ "$restore_rc" != 0 ]; then
    # Map non-zero child exit codes (including 2) to 1 per worker contract.
    mzd_fail "AIO Restore failed (script exit $restore_rc). Check the USB report."
fi

sync
mzd_export_progress 1 1 'AIO Restore complete'
MZD_SUCCESS="MZD-AIO Full System Restore completed.
Restored .org backups (if any) are archived at: $MZD_REPORT/org_files
If sm.conf, opera.ini, or stock 74.00.324 files still need restoration, run Tools > Restore originals or re-flash 74.00.324.
Restart the CMU manually after closing the installer."
