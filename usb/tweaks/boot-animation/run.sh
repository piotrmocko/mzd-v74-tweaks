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
    mzd_asset_readable "$ANIM_TABLE" || {
        printf 'Boot animation table is missing or unreadable: %s\n' "$ANIM_TABLE" >&2; exit 1;
    }
    awk -F "$(printf '\t')" 'NF!=3 || $1!~/^[A-Za-z0-9_-]+[.]ivf$/ || $2!~/^[0-9a-f]+$/ || length($2)!=32 || $3!=("animations/" $1) || seen[$1]++ {bad=1} END {exit bad || NR!=2}' "$ANIM_TABLE" || {
        printf 'Boot animation table must list two animations as name, OEM MD5 and asset path: %s\n' "$ANIM_TABLE" >&2; exit 1;
    }
    found_primary=0
    tab=$(printf '\t')
    while IFS="$tab" read -r name hash asset; do
        mzd_asset_readable "$HERE/assets/$asset" || {
            printf 'Boot animation asset is missing or unreadable: %s\n' "$HERE/assets/$asset" >&2; exit 1;
        }
        if [ "$RESOURCES_DIR/$name" = "$APP" ] && [ "$hash" = "$ORIGINAL" ]; then
            found_primary=1
        fi
    done < "$ANIM_TABLE"
    [ "$found_primary" = 1 ] || {
        printf 'Boot animation table does not match the manifest target and OEM backup hash.\n' >&2; exit 1;
    }
)

# A failed md5sum is an inspection error, never evidence of altered content.
boot_anim_hash() (
    sum=$(md5sum "$1") || { printf 'Cannot read boot animation file: %s\n' "$1" >&2; exit 1; }
    sum=${sum%% *}
    [ "${#sum}" = 32 ] || { printf 'Cannot hash boot animation file: %s\n' "$1" >&2; exit 1; }
    printf '%s\n' "$sum"
)

# Prints installed, uninstalled, unavailable or broken; reasons go to stderr.
# A conflict probe from another tweak (lib/status.sh) asks only whether this
# tweak's own payload is present, so other content counts as absent there.
# Widescreen replaces the same files; its own checks still refuse our payload.
boot_anim_state() (
    boot_anim_assets || exit 1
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
        backup=missing
        if [ -e "$target.org" ] || [ -L "$target.org" ]; then
            if ! mzd_asset_readable "$target.org"; then
                printf 'Invalid boot animation OEM backup: %s.org\n' "$target" >&2
                unknown=1; continue
            fi
            backup_hash=$(boot_anim_hash "$target.org") || exit 1
            if [ "$backup_hash" != "$hash" ]; then
                printf 'Invalid boot animation OEM backup: %s.org\n' "$target" >&2
                unknown=1; continue
            fi
            backup=valid
        fi
        current=$(boot_anim_hash "$target") || exit 1
        if [ "$current" = "$hash" ]; then
            original=$((original + 1))
        elif cmp -s "$target" "$HERE/assets/$asset"; then
            installed=$((installed + 1))
            if [ "$backup" != valid ]; then
                printf 'Boot animation resource has no verified original backup: %s\n' "$target" >&2
                unknown=1
            fi
        elif [ "${MZD_STATUS_CONFLICT_PROBE:-}" = 1 ]; then
            original=$((original + 1))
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
    rc=0
    mzd_check_firmware "$FIRMWARE" || rc=$?
    case "$rc" in
        0) ;;
        1) mzd_fail 'Cannot read the firmware version.' ;;
        *)
            mzd_status_emit unavailable "Requires firmware $FIRMWARE."
            exit 0
            ;;
    esac
    state=$(boot_anim_state) || exit 1
    reason=
    # Dependency and conflict rules match mzd_read_status in lib/status.sh. An
    # unavailable state also gets the conflict reason, for example when
    # Widescreen owns the shared transition files.
    case "${MZD_PACKAGE_STATE:-}:$state" in
        uninstalling:uninstalled|restoring:uninstalled|*:broken) ;;
        *)
            if ! reason=$(mzd_status_dependencies 2>&1); then
                case "$state" in
                    installed) state=broken ;;
                    uninstalled) state=unavailable ;;
                esac
            else
                reason=
            fi
            ;;
    esac
    mzd_status_emit "$state" "$reason"
)

# Track failed writer temporaries before rollback writes replace its RAM ledger.
# A lost record could leave an unowned temporary file, which needs attention.
boot_anim_write() (
    mzd_restore_write "$@"; code=$?
    if [ -f "$MZD_REPORT/temp.path" ]; then
        cat "$MZD_REPORT/temp.path" >> "$MZD_REPORT/pending-temps" || {
            printf 'Cannot record temporary file for %s. Do NOT reboot.\n' "$1" >&4
            printf 'Temporary file ledger write failed for %s.\n' "$1" > "$MZD_REPORT/critical-error" || :
            exit 2
        }
    fi
    [ "$code" = 0 ] || printf 'Cannot write boot animation file: %s\n' "$1" >&4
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
        printf '%s\n' "$target" > "$folder/target.path" || return 1
        printf '%s\n' "$hash" > "$folder/oem.md5" || return 1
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
    : > "$MZD_REPORT/anim-backups" || return 1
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
            # Rollback removes only backups recorded here, i.e. created by this run.
            printf '%s\n' "${folder##*/}" >> "$MZD_REPORT/anim-backups" || return 1
            boot_anim_write "$target.org" "$folder/before.data" "$target" || return 1
            [ "$(mzd_hash "$target.org")" = "$hash" ] || {
                printf 'Created OEM backup does not verify: %s.org\n' "$target" >&4; return 1;
            }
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
        cmp -s "$target" "$folder/after.data" || {
            printf 'Boot animation file does not verify after writing: %s\n' "$target" >&4; return 1;
        }
    done
}

# Remove owned writer temporaries and empty the ledger. Every writer in this
# run uses the same temporary name per target, so this runs before rollback.
boot_anim_clear_temps() (
    [ -f "$MZD_REPORT/pending-temps" ] || exit 0
    result=0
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
        if [ "$owned" != 1 ]; then
            printf 'Unexpected temporary file ledger entry: %s. Do NOT reboot.\n' "$temp" >&4
            result=1
        elif ! rm -f "$temp" || [ -e "$temp" ] || [ -L "$temp" ]; then
            printf 'Cannot remove temporary file: %s. Do NOT reboot.\n' "$temp" >&4
            result=1
        fi
    done < "$MZD_REPORT/pending-temps"
    : > "$MZD_REPORT/pending-temps" || result=1
    exit "$result"
)

# Remove OEM backups created by this failed run once their target is OEM again.
# A backup whose target could not be restored is kept; rollback already failed.
boot_anim_drop_backups() (
    [ -f "$MZD_REPORT/anim-backups" ] || exit 0
    result=0
    while IFS= read -r number; do
        folder="$MZD_REPORT/anim-files/$number"
        target=$(cat "$folder/target.path") || { result=1; continue; }
        hash=$(cat "$folder/oem.md5") || { result=1; continue; }
        [ -e "$target.org" ] || [ -L "$target.org" ] || continue
        if [ "$(mzd_hash "$target")" = "$hash" ] && mzd_asset_readable "$target.org" &&
            cmp -s "$target.org" "$folder/before.data"; then
            if ! rm -f "$target.org" || [ -e "$target.org" ] || [ -L "$target.org" ]; then
                printf 'Cannot remove OEM backup created by this run: %s.org. Do NOT reboot.\n' "$target" >&4
                result=1
            fi
        else
            printf 'Kept OEM backup because its target was not restored: %s.org\n' "$target" >&4
        fi
    done < "$MZD_REPORT/anim-backups"
    exit "$result"
)

boot_anim_cleanup() (
    result=0
    if [ -f "$MZD_REPORT/temp.path" ]; then
        cat "$MZD_REPORT/temp.path" >> "$MZD_REPORT/pending-temps" || result=1
    fi
    if [ "${BOOT_ANIM_COMMITTED:-0}" != 1 ]; then
        boot_anim_clear_temps || result=1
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
                    boot_anim_write "$target" "$folder/before.data" || {
                        printf 'Rollback write failed: %s. Do NOT reboot.\n' "$target" >&4; result=1;
                    }
                else
                    printf 'Concurrent change prevents rollback: %s. Do NOT reboot.\n' "$target" >&4; result=1
                fi
            done < "$MZD_REPORT/anim-reverse"
        fi
        boot_anim_drop_backups || result=1
        boot_anim_clear_temps || result=1
        mzd_system_cleanup || result=1
    else
        # Committed writes replace files by rename. A process may still hold the
        # previous file open, so a busy read-only remount waits for the restart.
        mzd_system_cleanup allow-busy-remount || result=1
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

# Conflicts were checked by boot_anim_status above; they cannot be rechecked
# under the shared lock because the other worker's status treats it as busy.
# This recheck still refuses any file that is neither OEM nor our payload.
anim_state=$(boot_anim_state 2> "$MZD_REPORT/state-reason") ||
    mzd_fail "Cannot inspect boot animation resources. $(cat "$MZD_REPORT/state-reason" 2>/dev/null)"
case "$anim_state" in
    installed|uninstalled) ;;
    *) mzd_fail "Boot animation resources are not in a consistent state. $(cat "$MZD_REPORT/state-reason" 2>/dev/null)" ;;
esac

mzd_report_start
if [ "$ACTION:$anim_state" = install:installed ] || [ "$ACTION:$anim_state" = uninstall:uninstalled ]; then
    BOOT_ANIM_COMMITTED=1
    MZD_SUCCESS="Boot animation is already ${anim_state}; nothing changed.
Reports: $MZD_REPORT"
    exit 0
fi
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
BOOT_ANIM_COMMITTED=1
MZD_SUCCESS="Boot animation verified. Restart to apply.
Reports: $MZD_REPORT"
