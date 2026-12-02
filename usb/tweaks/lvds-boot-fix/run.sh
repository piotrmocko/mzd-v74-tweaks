#!/bin/sh
# LVDS Boot Hang Fix for Mazda firmware 74.00.324.
# Launcher worker; shared runtime helpers are in ../../lib/.
set -u

mzd_worker_usage() {
    echo 'Usage: sh run.sh <install|uninstall|status>'
    echo 'No arguments or --help: show usage without changing anything.'
}

if [ "$#" -gt 1 ]; then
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
    install|uninstall|status)
        ;;
    *)
        echo 'Unknown action. Use install, uninstall or status.' >&2
        exit 1
        ;;
esac

SELF=$(readlink -f "$0") || exit 1
HERE=$(dirname "$SELF")
ROOT=$(CDPATH='' cd "$HERE/../.." && pwd) || exit 1
if [ "${MZD_WORKER_DIRECT:-}" != 1 ]; then
    exec sh "$ROOT/installer.sh" action "$(basename "$HERE")" "$ACTION"
fi

for library in manifest report system status restore shim; do
    file="$ROOT/lib/$library.sh"
    if [ ! -f "$file" ] || [ -L "$file" ] || [ ! -r "$file" ]; then
        printf 'ERROR: Missing or unreadable library: %s\n' "$library" >&2
        exit 1
    fi
    # shellcheck disable=SC1090
    . "$file" || exit 1
done

mzd_manifest_load "$HERE/manifest.conf" || exit 1

VERSION_FILE=/jci/version.ini

# Exact 16-byte instruction windows in /jci/lvds/lvds_service (74.00.324):
#   Site 1 (InitDisp_Id failure, VMA 0x14fb8, offset 53176): mov r0, #0 -> mov r0, #1
#   Site 2 (Wakeup failure,      VMA 0x158b4, offset 55476): mov r0, #0 -> mov r0, #1
SITE1_WIN_OFFSET=53172
SITE1_PATCH_OFFSET=53176
SITE1_CMP_POS=53177
SITE1_STOCK_HEX='ecae00eb0000a0e3bd6000ebc70300ea'
SITE1_PATCHED_HEX='ecae00eb0100a0e3bd6000ebc70300ea'

SITE2_WIN_OFFSET=55472
SITE2_PATCH_OFFSET=55476
SITE2_CMP_POS=55477
SITE2_STOCK_HEX='adac00eb0000a0e37e5e00eb880100ea'
SITE2_PATCHED_HEX='adac00eb0100a0e37e5e00eb880100ea'

lvds_read_window() (
    file=$1
    offset=$2
    raw=$(od -An -tx1 -j "$offset" -N 16 "$file") || exit 1
    printf '%s' "$raw" | tr -d ' \n\r\t'
)

lvds_inspect_file() (
    file=$1
    w1=$(lvds_read_window "$file" "$SITE1_WIN_OFFSET") || exit 1
    w2=$(lvds_read_window "$file" "$SITE2_WIN_OFFSET") || exit 1
    if [ "$w1" = "$SITE1_STOCK_HEX" ]; then s1=stock
    elif [ "$w1" = "$SITE1_PATCHED_HEX" ]; then s1=patched
    else s1=unknown
    fi
    if [ "$w2" = "$SITE2_STOCK_HEX" ]; then s2=stock
    elif [ "$w2" = "$SITE2_PATCHED_HEX" ]; then s2=patched
    else s2=unknown
    fi
    case "$s1:$s2" in
        stock:stock) printf 'uninstalled\n' ;;
        patched:patched) printf 'installed\n' ;;
        patched:*|*:patched) printf 'broken\n' ;;
        *) printf 'unavailable\n' ;;
    esac
)

# Return 0 if backup state is valid, 1 with stderr if missing/mismatched, 2 if unreadable.
lvds_check_backup() (
    current_md5=$1
    backup="$APP.org"
    if [ -e "$backup" ] || [ -L "$backup" ]; then
        if [ -f "$backup" ] && [ ! -L "$backup" ] && [ ! -r "$backup" ]; then
            printf 'Cannot read the original backup.\n' >&2
            exit 2
        fi
        if [ ! -f "$backup" ] || [ -L "$backup" ] || [ "$(mzd_hash "$backup")" != "$ORIGINAL" ]; then
            printf 'The .org backup is not the known OEM original.\n' >&2
            exit 1
        fi
    elif [ "$current_md5" != "$ORIGINAL" ]; then
        printf 'The shared OEM .org backup is missing. Nothing changed.\n' >&2
        exit 1
    fi
)

lvds_status() (
    status_restore_report=${MZD_REPORT:-}
    status_restore_system=${MZD_SYSTEM:-}
    export status_restore_report status_restore_system
    mzd_status_lock_available || mzd_fail 'Target is busy; retry status after the other operation.'
    mzd_require_assets "$SELF" "$HERE/manifest.conf" || exit 1
    mzd_require_tools awk cut cmp md5sum mktemp od rm tr wc || exit 1
    [ -r "$VERSION_FILE" ] || mzd_fail 'Cannot read the firmware version.'
    if ! mzd_line_is "JCI_SW_VER=\"MAZ_CMU-150_$FIRMWARE\"" "$VERSION_FILE"; then
        mzd_status_emit unavailable "Requires firmware $FIRMWARE."; exit 0
    fi
    if [ ! -f "$APP" ] || [ -L "$APP" ]; then
        mzd_status_emit unavailable 'The supported target file is missing or is a symbolic link.'
        exit 0
    fi
    [ -r "$APP" ] || mzd_fail 'Cannot read the target file.'
    observed=$(mzd_hash "$APP")
    state=$(lvds_inspect_file "$APP") || mzd_fail 'Cannot inspect target binary layout.'
    reason=
    case "$state" in
        broken)
            reason='Only part of the LVDS boot fix patch is present; automatic changes are disabled.'
            ;;
        unavailable)
            reason='The target lvds_service binary does not match a supported 74.00.324 layout.'
            ;;
    esac
    mzd_status_lock_available || mzd_fail 'Target is busy; retry status.'
    [ "$(mzd_hash "$APP")" = "$observed" ] || mzd_fail 'Target changed during status inspection; retry status.'
    if [ "$state" = installed ] || [ "$state" = uninstalled ]; then
        tmp_dir=$(mktemp -d /tmp/mzd-lvds-status.XXXXXX) || exit 1
        trap 'rm -rf "$tmp_dir"' 0
        trap 'exit 130' INT
        trap 'exit 143' TERM
        if ! lvds_check_backup "$observed" 2> "$tmp_dir/backup-reason"; then
            rc=$?
            reason=$(cat "$tmp_dir/backup-reason")
            [ "$rc" != 2 ] || { printf '%s\n' "$reason" >&2; exit 1; }
            if [ "$state" = installed ]; then state=broken; else state=unavailable; fi
        fi
        if [ "$state" = installed ] || [ "$state" = uninstalled ]; then
            case "${MZD_PACKAGE_STATE:-}:$state" in
                uninstalling:uninstalled|restoring:uninstalled) ;;
                *)
                    if ! mzd_status_dependencies 2> "$tmp_dir/deps-reason"; then
                        reason=$(cat "$tmp_dir/deps-reason")
                        if [ "$state" = installed ]; then state=broken; else state=unavailable; fi
                    fi
                    ;;
            esac
        fi
    fi
    mzd_status_emit "$state" "$reason"
)

lvds_apply_bytes() (
    file=$1
    direction=$2
    case "$direction" in
        install)
            printf '\001' | dd of="$file" bs=1 seek="$SITE1_PATCH_OFFSET" count=1 conv=notrunc 2>/dev/null || exit 1
            printf '\001' | dd of="$file" bs=1 seek="$SITE2_PATCH_OFFSET" count=1 conv=notrunc 2>/dev/null || exit 1
            ;;
        uninstall)
            printf '\000' | dd of="$file" bs=1 seek="$SITE1_PATCH_OFFSET" count=1 conv=notrunc 2>/dev/null || exit 1
            printf '\000' | dd of="$file" bs=1 seek="$SITE2_PATCH_OFFSET" count=1 conv=notrunc 2>/dev/null || exit 1
            ;;
        *) exit 1 ;;
    esac
)

lvds_verify_diff() (
    before=$1
    after=$2
    direction=$3
    case "$direction" in
        install) expected_old=0; expected_new=1 ;;
        uninstall) expected_old=1; expected_new=0 ;;
        *) exit 1 ;;
    esac
    size_before=$(wc -c < "$before") || exit 1
    size_after=$(wc -c < "$after") || exit 1
    [ "$((size_before))" = "$((size_after))" ] || exit 1
    diff_out=$(cmp -l "$before" "$after")
    [ "$?" = 1 ] || exit 1
    printf '%s\n' "$diff_out" | awk \
        -v p1="$SITE1_CMP_POS" -v p2="$SITE2_CMP_POS" \
        -v o="$expected_old" -v n="$expected_new" '
        NR == 1 { if ($1 + 0 != p1 || $2 + 0 != o || $3 + 0 != n) bad = 1 }
        NR == 2 { if ($1 + 0 != p2 || $2 + 0 != o || $3 + 0 != n) bad = 1 }
        NR > 2 { bad = 1 }
        END { exit (bad || NR != 2) }
    '
)

lvds_cleanup() (
    result=0
    if [ -f "$MZD_REPORT/temp.path" ]; then
        temp=$(cat "$MZD_REPORT/temp.path") || temp=
        case "$temp" in *.mzd-restore-*) rm -f "$temp" || result=1 ;; esac
    fi
    if [ "${LVDS_COMMITTED:-0}" != 1 ]; then
        if [ "${LVDS_WRITTEN:-0}" = 1 ] && [ -f "$MZD_REPORT/target/before.data" ]; then
            before_file="$MZD_REPORT/target/before.data"
            before_md5=$(cat "$MZD_REPORT/target/before.md5") || before_md5=
            desired_md5=$(cat "$MZD_REPORT/target/desired.md5") || desired_md5=
            current_md5=$(mzd_hash "$APP" 2>/dev/null || printf '')
            if [ -n "$before_md5" ] && [ "$current_md5" != "$before_md5" ]; then
                if [ "$(mzd_hash "$before_file")" != "$before_md5" ]; then
                    printf 'Rollback copy changed: %s. Do NOT reboot.\n' "$APP" >&4
                    result=1
                elif [ -n "$desired_md5" ] && [ "$current_md5" = "$desired_md5" ]; then
                    if ! mzd_restore_write "$APP" "$before_file" "$before_file" || [ "$(mzd_hash "$APP")" != "$before_md5" ]; then
                        printf 'Target rollback failed: %s. Do NOT reboot.\n' "$APP" >&4
                        result=1
                    fi
                else
                    printf 'Rollback target changed unexpectedly: %s. Do NOT reboot.\n' "$APP" >&4
                    result=1
                fi
            fi
        fi
        mzd_system_cleanup || result=1
    else
        mzd_system_cleanup allow-busy-remount || result=1
    fi
    exit "$result"
)

if [ "$ACTION" = status ]; then
    lvds_status
    exit $?
fi

state=$(lvds_status) || exit 1
case "$state" in
    installed|uninstalled) ;;
    *)
        printf 'Unsupported or incomplete lvds_service state; nothing changed.\n' >&2
        exit 1
        ;;
esac

LVDS_COMMITTED=0
LVDS_WRITTEN=0
mzd_begin "$SELF" "$ID" lvds_cleanup
mzd_system_begin
mzd_require_tools awk cmp cp cut dd md5sum mktemp mv od rm sync tr wc || exit 1
mzd_validate_firmware "$FIRMWARE" || exit 1
mzd_system_lock "$LOCK" || exit 1

CONTEXT="$MZD_REPORT/target"
mkdir "$CONTEXT" || mzd_fail 'Cannot create target context.'
if [ ! -f "$APP" ] || [ -L "$APP" ] || [ ! -r "$APP" ]; then
    mzd_fail 'Target is missing, linked, or unreadable.'
fi

before_file="$CONTEXT/before.data"
prepared="$CONTEXT/prepared.data"
inverse="$CONTEXT/inverse.data"

cp "$APP" "$before_file" || mzd_fail 'Cannot copy target binary to USB report.'
before_md5=$(mzd_hash "$APP")
[ "$(mzd_hash "$before_file")" = "$before_md5" ] || mzd_fail 'USB rollback copy verification failed.'
printf '%s\n' "$before_md5" > "$CONTEXT/before.md5" || exit 1

lvds_check_backup "$before_md5" || mzd_fail 'OEM backup validation failed; nothing changed.'
live_state=$(lvds_inspect_file "$before_file") || mzd_fail 'Cannot inspect target binary layout.'

case "$ACTION:$live_state" in
    install:uninstalled)
        expected_state=installed
        inverse_action=uninstall
        ;;
    uninstall:installed)
        expected_state=uninstalled
        inverse_action=install
        ;;
    install:installed|uninstall:uninstalled)
        LVDS_COMMITTED=1
        MZD_SUCCESS="LVDS Boot Hang Fix verified. Restart to apply.
Reports: $MZD_REPORT"
        export MZD_SUCCESS
        exit 0
        ;;
    *)
        mzd_fail 'Target state is unsupported or partial; nothing changed.'
        ;;
esac

cp "$before_file" "$prepared" || mzd_fail 'Cannot prepare binary staging copy.'
lvds_apply_bytes "$prepared" "$ACTION" || mzd_fail 'Cannot apply binary patch bytes.'
[ "$(lvds_inspect_file "$prepared")" = "$expected_state" ] || mzd_fail 'Prepared binary window verification failed.'
lvds_verify_diff "$before_file" "$prepared" "$ACTION" || mzd_fail 'Prepared binary byte-diff verification failed.'

cp "$prepared" "$inverse" || mzd_fail 'Cannot prepare inverse verification copy.'
lvds_apply_bytes "$inverse" "$inverse_action" || mzd_fail 'Cannot apply inverse verification bytes.'
cmp -s "$before_file" "$inverse" || mzd_fail 'Inverse verification failed; nothing changed.'

desired_md5=$(mzd_hash "$prepared")
printf '%s\n' "$desired_md5" > "$CONTEXT/desired.md5" || exit 1

mzd_report_start
mzd_system_watchdog_disable || exit 1
mount_point=$(mzd_shim_mount "$APP") || exit 1
mzd_system_remount_rw "$mount_point" || exit 1

[ "$(mzd_hash "$APP")" = "$before_md5" ] || mzd_fail 'Target changed while preparing tweak; nothing changed.'

backup="$APP.org"
if [ ! -e "$backup" ]; then
    cp -a "$APP" "$backup" || { rm -f "$backup"; mzd_fail 'Cannot create original backup.'; }
    sync
    [ "$(mzd_hash "$backup")" = "$ORIGINAL" ] || { rm -f "$backup"; mzd_fail 'Original backup verification failed.'; }
fi

LVDS_WRITTEN=1
mzd_restore_write "$APP" "$prepared" || mzd_fail 'Failed to write patched lvds_service.'
[ "$(mzd_hash "$APP")" = "$desired_md5" ] || mzd_fail 'Patched lvds_service checksum verification failed.'
sync
LVDS_COMMITTED=1
MZD_SUCCESS="LVDS Boot Hang Fix verified. Restart to apply.
Reports: $MZD_REPORT"
export MZD_SUCCESS
