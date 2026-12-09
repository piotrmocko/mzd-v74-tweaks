#!/bin/sh
# Boot Animation transition replacement for Mazda firmware 74.00.324.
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
ROOT=$(CDPATH= cd "$HERE/../.." && pwd) || exit 1
if [ "${MZD_WORKER_DIRECT:-}" != 1 ]; then
    exec sh "$ROOT/installer.sh" action "$(basename "$HERE")" "$ACTION"
fi

for library in manifest report system status restore shim; do
    file="$ROOT/lib/$library.sh"
    [ -f "$file" ] && [ ! -L "$file" ] && [ -r "$file" ] || {
        printf 'ERROR: Missing or unreadable library: %s\n' "$library" >&2
        exit 1
    }
    . "$file" || exit 1
done

mzd_manifest_load "$HERE/manifest.conf" || exit 1

RESOURCES_DIR=/jci/resources
ANIM_TABLE="$HERE/assets/animations.tsv"

boot_anim_assets() (
    mzd_asset_readable "$ANIM_TABLE" || exit 1
    awk -F "$(printf '\t')" 'NF!=3 || $1!~/^[A-Za-z0-9_-]+[.]ivf$/ || $2!~/^[0-9a-f]+$/ || length($2)!=32 || $3!=("animations/" $1) || seen[$1]++ {bad=1} END {exit bad || NR!=2}' "$ANIM_TABLE" || exit 1
    found_primary=0
    tab=$(printf '\t')
    while IFS="$tab" read -r name hash asset; do
        [ -n "$name" ] && [ -n "$hash" ] || exit 1
        mzd_asset_readable "$HERE/assets/$asset" || exit 1
        if [ "$RESOURCES_DIR/$name" = "$APP" ] && [ "$hash" = "$ORIGINAL" ]; then
            found_primary=1
        fi
    done < "$ANIM_TABLE"
    [ "$found_primary" = 1 ]
)

boot_anim_state() (
    boot_anim_assets || { printf 'Boot animation assets are missing or invalid.\n' >&2; exit 1; }
    installed=0; original=0; unknown=0; total=0
    tab=$(printf '\t')
    while IFS="$tab" read -r name hash asset; do
        total=$((total + 1))
        target="$RESOURCES_DIR/$name"
        mzd_shim_parent_ok "$target" || {
            printf 'Invalid or missing parent directory for: %s\n' "$target" >&2
            unknown=1; continue
        }
        if ! mzd_asset_readable "$target"; then
            printf 'Missing or unsupported boot animation resource: %s\n' "$target" >&2
            unknown=1; continue
        fi
        if [ -e "$target.org" ] || [ -L "$target.org" ]; then
            if ! mzd_asset_readable "$target.org" || [ "$(mzd_hash "$target.org")" != "$hash" ]; then
                printf 'Invalid boot animation OEM backup: %s.org\n' "$target" >&2
                unknown=1; continue
            fi
        fi
        if [ "$(mzd_hash "$target")" = "$hash" ]; then
            original=$((original + 1))
        elif cmp -s "$target" "$HERE/assets/$asset"; then
            installed=$((installed + 1))
            if ! mzd_asset_readable "$target.org" || [ "$(mzd_hash "$target.org")" != "$hash" ]; then
                printf 'Boot animation resource has no verified original backup: %s\n' "$target" >&2
                unknown=1
            fi
        else
            printf 'Unknown or altered resource at boot animation path; nothing overwritten: %s\n' "$target" >&2
            unknown=1
        fi
    done < "$ANIM_TABLE"
    if [ "$unknown" = 1 ]; then
        if [ "$installed" -gt 0 ]; then printf 'broken\n'; else printf 'unavailable\n'; fi
    elif [ "$installed" = "$total" ]; then
        printf 'installed\n'
    elif [ "$original" = "$total" ]; then
        printf 'uninstalled\n'
    else
        printf 'Boot animation resources are only partly replaced.\n' >&2
        printf 'broken\n'
    fi
)

boot_anim_status() (
    status_restore_report=${MZD_REPORT:-}; status_restore_system=${MZD_SYSTEM:-}
    mzd_status_lock_available || mzd_fail 'Target is busy; retry status after the other operation.'
    mzd_require_assets "$SELF" "$HERE/manifest.conf" || exit 1
    mzd_require_tools awk md5sum cp cmp cut || exit 1
    [ -r /jci/version.ini ] || mzd_fail 'Cannot read the firmware version.'
    if ! mzd_line_is "JCI_SW_VER=\"MAZ_CMU-150_$FIRMWARE\"" /jci/version.ini; then
        mzd_status_emit unavailable "Requires firmware $FIRMWARE."
        exit 0
    fi
    boot_anim_state
)

# Track failed writer temporaries before rollback writes replace its RAM ledger.
boot_anim_write() (
    mzd_restore_write "$@"; code=$?
    if [ -f "$MZD_REPORT/temp.path" ]; then
        cat "$MZD_REPORT/temp.path" >> "$MZD_REPORT/pending-temps" || exit 2
    fi
    exit "$code"
)

boot_anim_plan() {
    mkdir "$MZD_REPORT/anim-files" || return 1
    number=0
    tab=$(printf '\t')
    while IFS="$tab" read -r name hash asset; do
        number=$((number + 1))
        folder="$MZD_REPORT/anim-files/$number"
        mkdir "$folder" || return 1
        target="$RESOURCES_DIR/$name"
        printf '%s\n' "$target" > "$folder/target.path"
        printf '%s\n' "$hash" > "$folder/oem.md5"
        cp -a "$target" "$folder/before.data" && cmp -s "$target" "$folder/before.data" || return 1
        if [ "$ACTION" = install ]; then
            cp "$HERE/assets/$asset" "$folder/after.data" || return 1
        elif [ "$(mzd_hash "$target")" = "$hash" ]; then
            cp "$target" "$folder/after.data" || return 1
        else
            cp "$target.org" "$folder/after.data" || return 1
        fi
    done < "$ANIM_TABLE"
    for folder in "$MZD_REPORT/anim-files/"*; do
        mzd_hash "$folder/before.data" > "$folder/before.md5" || return 1
        mzd_hash "$folder/after.data" > "$folder/after.md5" || return 1
    done
    : > "$MZD_REPORT/anim-changed" || return 1
}

boot_anim_apply() {
    for folder in "$MZD_REPORT/anim-files/"*; do
        target=$(cat "$folder/target.path") || return 1
        hash=$(cat "$folder/oem.md5") || return 1
        cmp -s "$target" "$folder/before.data" || mzd_fail 'Animation resource changed after preflight.'
        if [ -e "$target.org" ] || [ -L "$target.org" ]; then
            mzd_asset_readable "$target.org" && [ "$(mzd_hash "$target.org")" = "$hash" ] || mzd_fail 'Animation OEM backup changed after preflight.'
        elif ! cmp -s "$folder/before.data" "$folder/after.data"; then
            [ "$(mzd_hash "$target")" = "$hash" ] || mzd_fail 'No verified original; animation backup refused.'
            boot_anim_write "$target.org" "$folder/before.data" "$target" || return 1
            [ "$(mzd_hash "$target.org")" = "$hash" ] || return 1
        fi
    done
    for folder in "$MZD_REPORT/anim-files/"*; do
        target=$(cat "$folder/target.path") || return 1
        [ "$(mzd_hash "$folder/before.data")" = "$(cat "$folder/before.md5")" ] &&
            [ "$(mzd_hash "$folder/after.data")" = "$(cat "$folder/after.md5")" ] || mzd_fail 'Animation transaction archive changed.'
        cmp -s "$target" "$folder/before.data" || mzd_fail 'Animation resource changed before commit.'
        cmp -s "$folder/before.data" "$folder/after.data" && continue
        printf '%s\n' "${folder##*/}" >> "$MZD_REPORT/anim-changed" || return 1
        if [ "$ACTION" = uninstall ] && [ -f "$target.org" ]; then
            boot_anim_write "$target" "$folder/after.data" "$target.org" || return 1
        else
            boot_anim_write "$target" "$folder/after.data" || return 1
        fi
    done
    for folder in "$MZD_REPORT/anim-files/"*; do
        target=$(cat "$folder/target.path") || return 1
        cmp -s "$target" "$folder/after.data" || return 1
    done
}

boot_anim_cleanup() (
    result=0
    if [ -f "$MZD_REPORT/temp.path" ]; then
        cat "$MZD_REPORT/temp.path" >> "$MZD_REPORT/pending-temps" || result=1
    fi
    if [ "${BOOT_ANIM_COMMITTED:-0}" != 1 ]; then
        if [ -f "$MZD_REPORT/anim-changed" ]; then
            awk '{a[NR]=$0} END{for(i=NR;i>0;i--)print a[i]}' "$MZD_REPORT/anim-changed" > "$MZD_REPORT/anim-reverse" || result=1
            while IFS= read -r number; do
                folder="$MZD_REPORT/anim-files/$number"
                target=$(cat "$folder/target.path") || { result=1; continue; }
                if [ "$(mzd_hash "$folder/before.data")" != "$(cat "$folder/before.md5")" ]; then
                    printf 'Rollback archive changed. Do NOT reboot.\n' >&4; result=1; continue
                fi
                cmp -s "$target" "$folder/before.data" && continue
                if cmp -s "$target" "$folder/after.data"; then
                    boot_anim_write "$target" "$folder/before.data" || result=1
                else
                    printf 'Concurrent change prevents rollback: %s. Do NOT reboot.\n' "$target" >&4; result=1
                fi
            done < "$MZD_REPORT/anim-reverse"
        fi
        if [ -f "$MZD_REPORT/pending-temps" ]; then
            while IFS= read -r temp; do
                [ -n "$temp" ] || continue
                owned=0
                for folder in "$MZD_REPORT/anim-files/"*; do
                    [ -f "$folder/target.path" ] || continue
                    anim_target=$(cat "$folder/target.path") || continue
                    for path in "$anim_target" "$anim_target.org"; do
                        case "$temp" in "$path".mzd-restore-*)
                            suffix=${temp#"$path.mzd-restore-"}
                            case "$suffix" in ''|*[!0-9]*) ;; *) owned=1 ;; esac ;;
                        esac
                    done
                done
                if [ "$owned" = 1 ]; then rm -f "$temp" || result=1; else result=1; fi
            done < "$MZD_REPORT/pending-temps"
        fi
        mzd_system_cleanup || result=1
    elif [ "${ACTION:-}" = uninstall ]; then
        mzd_system_cleanup allow-busy-remount || result=1
    else
        mzd_system_cleanup || result=1
    fi
    exit "$result"
)

if [ "$ACTION" = status ]; then boot_anim_status; exit $?; fi
state=$(boot_anim_status) || exit 1
case "$state" in
    installed|uninstalled) ;;
    *) printf 'Unsupported or incomplete boot animation state; nothing changed.\n' >&2; exit 1 ;;
esac

BOOT_ANIM_COMMITTED=0
mzd_begin "$SELF" "$ID" boot_anim_cleanup
mzd_system_begin
mzd_require_tools awk md5sum cp cmp chmod readlink dirname mv rm cat sync cut || exit 1
mzd_validate_firmware "$FIRMWARE" || exit 1
mzd_system_lock "$LOCK" || exit 1

anim_state=$(boot_anim_state) || exit 1
case "$anim_state" in
    installed|uninstalled) ;;
    *) mzd_fail 'Boot animation resources are not in a consistent state.' ;;
esac

mzd_report_start
if [ "$ACTION:$anim_state" != install:installed ] && [ "$ACTION:$anim_state" != uninstall:uninstalled ]; then
    boot_anim_plan || mzd_fail 'Cannot stage boot animation resources.'
    mzd_system_watchdog_disable || exit 1
    res_mount=$(mzd_shim_mount "$RESOURCES_DIR") || exit 1
    mzd_system_remount_rw "$res_mount" || exit 1
    if [ "$ACTION" = install ]; then
        boot_anim_apply || mzd_fail 'Failed to install boot animation resources; restoring entry state.'
    else
        boot_anim_apply || mzd_fail 'Failed to restore boot animation resources; restoring entry state.'
    fi
    sync
fi
BOOT_ANIM_COMMITTED=1
MZD_SUCCESS="Boot animation verified. Restart to apply.
Reports: $MZD_REPORT"
