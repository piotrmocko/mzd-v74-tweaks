#!/bin/sh
# Widescreen compensation for Mazda firmware 74.00.324.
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

for library in manifest report system patch status settings; do
    file="$ROOT/lib/$library.sh"
    [ -f "$file" ] && [ ! -L "$file" ] && [ -r "$file" ] || {
        printf 'ERROR: Missing or unreadable library: %s\n' "$library" >&2
        exit 1
    }
    . "$file" || exit 1
done

mzd_manifest_load "$HERE/manifest.conf" || exit 1
PATCH_FILE="$HERE/assets/gui-index.patch"
. "$ROOT/lib/restore.sh" || exit 1
. "$ROOT/lib/shim.sh" || exit 1

GUI_CSS_DIR=/jci/gui/common/css
FONT_BASE_DIR=/jci/fonts
FONT_CHN_DIR="$FONT_BASE_DIR/CHN"
RESOURCES_DIR=/jci/resources
RESOURCES_LOCK=/tmp/mzd-widescreen-resources.lock
ANIM_TABLE="$HERE/assets/animations.tsv"
SHIM_SERVICE=system_mazda_my14
SHIM_ASSET=assets/lvds-handshake-fix.so
SHIM_DEPLOY_PATH=/tmp/mnt/data_persist/mzd-tweaks/shims/widescreen/lvds-handshake-fix.so
SHIM_PRIMARY_TARGET=/jci/sm/sm.conf
SHIM_PRIMARY_MD5=74d9fc389b74fb01d0cfc2615a82c782
SHIM_SECOND_TARGET=/jci/sm/sm_WCP.conf
SHIM_SECOND_MD5=030e918f5d6edcd62d196ee37b86fe99
SHIM_COMPAT_CHECKS='/jci/system/svcjciblmsystem.so:99e69bc2ce43e73be2f6001d9eec6a83 /jci/lib/libjcilvds_client.so:3e8fbfa2870ce3f54ff26cb2934ba0b6'
SHIM_LOCK=/tmp/mzd-sm-config-tweak.lock

widescreen_shim_set_env() {
    APP=$SHIM_PRIMARY_TARGET
    ORIGINAL=$SHIM_PRIMARY_MD5
    SHIM_EXTRA_TARGETS="$SHIM_SECOND_TARGET:$SHIM_SECOND_MD5"
    SHIM_PATH=$SHIM_DEPLOY_PATH
    SHIM_CHECKS=$SHIM_COMPAT_CHECKS
}

widescreen_lvds_fix_enabled() (
    if [ -n "${MZD_SETTINGS_FILE:-}" ]; then
        mzd_settings_check "$HERE/manifest.conf" "$MZD_SETTINGS_FILE" || exit 1
        val=$(mzd_setting lvds_handshake_fix) || exit 1
        printf '%s\n' "$val"
        exit 0
    fi
    if [ "$ACTION" = status ]; then
        printf 'false\n'
        exit 0
    fi
    mzd_settings_check "$HERE/manifest.conf" "${MZD_SETTINGS_FILE:-}" || exit 1
)

widescreen_shim_state() (
    lvds_fix=$1
    widescreen_shim_set_env
    if [ "$lvds_fix" = true ]; then
        mzd_shim_inspect
        exit $?
    fi
    for path in "${SHIM_PATH%/*}"/* "${SHIM_PATH%/*}"/.[!.]* "${SHIM_PATH%/*}"/..?*; do
        [ -e "$path" ] || [ -L "$path" ] || continue
        printf 'LVDS handshake fix shim file is present while disabled: %s\n' "$path" >&2
        printf 'broken\n'
        exit 0
    done
    targets=$(mzd_shim_targets) || exit 1
    printf '%s\n' "$targets" | while IFS=: read -r target original; do
        [ -f "$target" ] && [ ! -L "$target" ] && [ -r "$target" ] || continue
        probe=$(mzd_shim_transform "$target" status 2>/dev/null) || continue
        if [ "$probe" = installed ]; then
            printf 'LVDS handshake fix loader entry is present while disabled: %s\n' "$target" >&2
            exit 2
        fi
    done
    case $? in
        0) printf 'disabled\n' ;;
        2) printf 'broken\n' ;;
        *) exit 1 ;;
    esac
)

widescreen_pairs() {
    printf '%s\t%s\n' "$GUI_CSS_DIR/widescreen.css" "$HERE/assets/widescreen.css"
    printf '%s\t%s\n' "$FONT_BASE_DIR/SairaExtraCondensed-Regular.ttf" "$HERE/assets/fonts/SairaExtraCondensed-Regular.ttf"
    printf '%s\t%s\n' "$FONT_BASE_DIR/SairaExtraCondensed-Medium.ttf" "$HERE/assets/fonts/SairaExtraCondensed-Medium.ttf"
    printf '%s\t%s\n' "$FONT_CHN_DIR/SairaExtraCondensed-Regular.ttf" "$HERE/assets/fonts/SairaExtraCondensed-Regular.ttf"
    printf '%s\t%s\n' "$FONT_CHN_DIR/SairaExtraCondensed-Medium.ttf" "$HERE/assets/fonts/SairaExtraCondensed-Medium.ttf"
}

widescreen_assets() {
    tab=$(printf '\t')
    widescreen_pairs | while IFS="$tab" read -r target asset; do
        [ -n "$target" ] || exit 1
        mzd_asset_readable "$asset" || exit 1
    done
}

widescreen_anim_assets() (
    mzd_asset_readable "$ANIM_TABLE" || exit 1
    awk -F "$(printf '\t')" 'NF!=3 || $1!~/^[A-Za-z0-9_-]+[.](ivf|png)$/ || $2!~/^[0-9a-f]+$/ || length($2)!=32 || $3!=("animations/" $1) || seen[$1]++ {bad=1} END {exit bad || NR!=6}' "$ANIM_TABLE" || exit 1
    tab=$(printf '\t')
    while IFS="$tab" read -r name hash asset; do
        [ -n "$name" ] && [ -n "$hash" ] || exit 1
        mzd_asset_readable "$HERE/assets/$asset" || exit 1
    done < "$ANIM_TABLE"
)

widescreen_files_state() (
    widescreen_assets || { printf 'Widescreen assets are missing or unreadable.\n' >&2; exit 1; }
    present=0; absent=0; unknown=0; total=0
    tab=$(printf '\t')
    while IFS="$tab" read -r target asset; do
        total=$((total + 1))
        mzd_shim_parent_ok "$target" || {
            printf 'Invalid or missing parent directory for: %s\n' "$target" >&2
            unknown=1; continue
        }
        parent=$(dirname "$target")
        [ -d "$parent" ] && [ ! -L "$parent" ] || {
            printf 'Target directory is missing or linked: %s\n' "$parent" >&2
            unknown=1; continue
        }
        if [ -e "$target" ] || [ -L "$target" ]; then
            if mzd_asset_readable "$target" && cmp -s "$target" "$asset"; then
                present=$((present + 1))
            else
                printf 'Unknown or altered file at widescreen path; nothing overwritten: %s\n' "$target" >&2
                unknown=1
            fi
        else
            absent=$((absent + 1))
        fi
    done <<EOF
$(widescreen_pairs)
EOF
    if [ "$unknown" = 1 ]; then
        if [ "$present" -gt 0 ]; then printf 'broken\n'; else printf 'unavailable\n'; fi
    elif [ "$present" = "$total" ]; then
        printf 'installed\n'
    elif [ "$absent" = "$total" ]; then
        printf 'uninstalled\n'
    else
        printf 'Widescreen CSS and font files are only partly installed.\n' >&2
        printf 'broken\n'
    fi
)

widescreen_anim_state() (
    widescreen_anim_assets || { printf 'Widescreen animation assets are missing or invalid.\n' >&2; exit 1; }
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
            printf 'Missing or unsupported widescreen animation resource: %s\n' "$target" >&2
            unknown=1; continue
        fi
        if [ -e "$target.org" ] || [ -L "$target.org" ]; then
            if ! mzd_asset_readable "$target.org" || [ "$(mzd_hash "$target.org")" != "$hash" ]; then
                printf 'Invalid widescreen resource OEM backup: %s.org\n' "$target" >&2
                unknown=1; continue
            fi
        fi
        if [ "$(mzd_hash "$target")" = "$hash" ]; then
            original=$((original + 1))
        elif cmp -s "$target" "$HERE/assets/$asset"; then
            installed=$((installed + 1))
            if ! mzd_asset_readable "$target.org" || [ "$(mzd_hash "$target.org")" != "$hash" ]; then
                printf 'Widescreen resource has no verified original backup: %s\n' "$target" >&2
                unknown=1
            fi
        else
            printf 'Unknown or altered resource at widescreen path; nothing overwritten: %s\n' "$target" >&2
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
        printf 'Widescreen animation resources are only partly replaced.\n' >&2
        printf 'broken\n'
    fi
)

widescreen_status() (
    [ ! -e "$RESOURCES_LOCK" ] && [ ! -L "$RESOURCES_LOCK" ] || {
        printf 'Widescreen animation resources are busy; retry later.\n' >&2
        exit 1
    }
    lvds_fix=$(widescreen_lvds_fix_enabled) || exit 1
    index_state=$(mzd_read_status) || exit 1
    files_state=$(widescreen_files_state) || exit 1
    anim_state=$(widescreen_anim_state) || exit 1
    shim_state=$(widescreen_shim_state "$lvds_fix") || exit 1
    case "$lvds_fix:$index_state:$files_state:$anim_state:$shim_state" in
        false:installed:installed:installed:disabled|true:installed:installed:installed:installed)
            printf 'installed\n' ;;
        false:uninstalled:uninstalled:uninstalled:disabled|true:uninstalled:uninstalled:uninstalled:uninstalled)
            printf 'uninstalled\n' ;;
        *broken*|*:installed:*:*:*|*:*:installed:*:*|*:*:*:installed:*|*:*:*:*:installed)
            printf 'Widescreen index.html patch, payload, and animation resources are incomplete or inconsistent.\n' >&2
            printf 'broken\n' ;;
        *)
            printf 'Widescreen target or payload state is unsupported.\n' >&2
            printf 'unavailable\n' ;;
    esac
)

# Track failed writer temporaries before rollback writes replace its RAM ledger.
widescreen_write() (
    mzd_restore_write "$@"; code=$?
    if [ -f "$MZD_REPORT/temp.path" ]; then
        cat "$MZD_REPORT/temp.path" >> "$MZD_REPORT/pending-temps" || exit 2
    fi
    exit "$code"
)

widescreen_anim_plan() {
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

widescreen_anim_apply() {
    for folder in "$MZD_REPORT/anim-files/"*; do
        target=$(cat "$folder/target.path") || return 1
        hash=$(cat "$folder/oem.md5") || return 1
        cmp -s "$target" "$folder/before.data" || mzd_fail 'Animation resource changed after preflight.'
        if [ -e "$target.org" ] || [ -L "$target.org" ]; then
            mzd_asset_readable "$target.org" && [ "$(mzd_hash "$target.org")" = "$hash" ] || mzd_fail 'Animation OEM backup changed after preflight.'
        elif ! cmp -s "$folder/before.data" "$folder/after.data"; then
            [ "$(mzd_hash "$target")" = "$hash" ] || mzd_fail 'No verified original; animation backup refused.'
            widescreen_write "$target.org" "$folder/before.data" "$target" || return 1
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
            widescreen_write "$target" "$folder/after.data" "$target.org" || return 1
        else
            widescreen_write "$target" "$folder/after.data" || return 1
        fi
    done
    for folder in "$MZD_REPORT/anim-files/"*; do
        target=$(cat "$folder/target.path") || return 1
        cmp -s "$target" "$folder/after.data" || return 1
    done
}

widescreen_shim_plan() (
    widescreen_shim_set_env
    scratch="$MZD_REPORT/shim-files"; mkdir "$scratch" || exit 1
    : > "$MZD_REPORT/shim-changed" || exit 1
    targets=$(mzd_shim_targets) || exit 1
    printf '%s\n' "$targets" > "$MZD_REPORT/shim-targets" || exit 1
    number=0
    while IFS=: read -r target original; do
        number=$((number + 1)); folder="$scratch/$number"; mkdir "$folder" || exit 1
        printf '%s\n' "$target" > "$folder/target.path" || exit 1
        printf '%s\n' "$original" > "$folder/original.md5" || exit 1
        cp "$target" "$folder/before.data" || exit 1
        mzd_shim_transform "$target" "$ACTION" > "$folder/after.data" || exit 1
        if [ "$ACTION" = install ]; then
            mzd_shim_transform "$folder/after.data" uninstall > "$folder/inverse.data" || exit 1
            cmp -s "$folder/before.data" "$folder/inverse.data" || mzd_fail 'Loader insertion is not exactly reversible; nothing changed.'
        else
            probe=$(mzd_shim_transform "$folder/after.data" status) || exit 1
            [ "$probe" = uninstalled ] || mzd_fail 'Shim reference removal could not be verified.'
        fi
        mount_point=$(mzd_shim_mount "$target") || mzd_fail 'Unsupported loader filesystem.'
        printf '%s\n' "$mount_point" > "$folder/mount.path" || exit 1
    done < "$MZD_REPORT/shim-targets"
    mount_point=$(mzd_shim_mount "$SHIM_PATH") || mzd_fail 'Unsupported persistent shim filesystem.'
    [ "$mount_point" = /tmp/mnt/data_persist ] || mzd_fail 'Shim storage must be the mounted persistent partition.'
    printf '%s\n' "$mount_point" > "$MZD_REPORT/shim-persist-mount" || exit 1
    needed=$(du -sk "$HERE/$SHIM_ASSET" | awk '{print $1+1024}')
    available=$(df -Pk "$mount_point" | awk 'NR==2{print $4}')
    case "$needed:$available" in *[!0-9:]*|:*|*:) mzd_fail 'Cannot determine shim storage space.' ;; esac
    [ "$available" -ge "$needed" ] || mzd_fail 'Insufficient persistent shim storage.'
)

widescreen_shim_apply() (
    widescreen_shim_set_env
    scratch="$MZD_REPORT/shim-files"
    if [ "$ACTION" = install ]; then
        [ ! -e "$SHIM_PATH" ] && [ ! -L "$SHIM_PATH" ] || mzd_fail 'Shim destination appeared during preparation.'
        mkdir -p "${SHIM_PATH%/*}" || exit 1
        : > "$MZD_REPORT/shim-payload-created" || exit 1
        cp "$HERE/$SHIM_ASSET" "$SHIM_PATH" || exit 1
        cmp -s "$HERE/$SHIM_ASSET" "$SHIM_PATH" || mzd_fail 'Shim copy verification failed.'
    else
        cp "$SHIM_PATH" "$MZD_REPORT/shim-payload.data" && cmp -s "$SHIM_PATH" "$MZD_REPORT/shim-payload.data" || exit 1
    fi
    number=0
    while IFS=: read -r target original; do
        number=$((number + 1)); folder="$scratch/$number"
        cmp -s "$target" "$folder/before.data" || mzd_fail 'Loader configuration changed during preparation.'
        if [ -e "$target.org" ] || [ -L "$target.org" ]; then
            mzd_asset_readable "$target.org" && [ "$(mzd_hash "$target.org")" = "$original" ] || mzd_fail 'OEM backup changed during preparation.'
        else
            [ "$(mzd_hash "$target")" = "$original" ] || mzd_fail 'Cannot create an OEM backup from modified content.'
            cp -a "$target" "$target.org" && [ "$(mzd_hash "$target.org")" = "$original" ] || mzd_fail 'OEM backup failed.'
        fi
        printf '%s\n' "$number" >> "$MZD_REPORT/shim-changed" || exit 1
        widescreen_write "$target" "$folder/after.data" || mzd_fail 'Loader write failed; rolling back.'
    done < "$MZD_REPORT/shim-targets"
    number=0
    while IFS=: read -r target original; do
        number=$((number + 1))
        cmp -s "$target" "$scratch/$number/after.data" || mzd_fail 'Loader configuration changed after publication.'
    done < "$MZD_REPORT/shim-targets"
    if [ "$ACTION" = uninstall ]; then
        cmp -s "$SHIM_PATH" "$MZD_REPORT/shim-payload.data" || mzd_fail 'Shim payload changed before removal.'
        : > "$MZD_REPORT/shim-payload-removed" || exit 1
        rm -f "$SHIM_PATH" || mzd_fail 'Cannot remove the shim payload.'
    fi
)

widescreen_cleanup() (
    result=0
    if [ -f "$MZD_REPORT/temp.path" ]; then
        cat "$MZD_REPORT/temp.path" >> "$MZD_REPORT/pending-temps" || result=1
    fi
    if [ "${WIDESCREEN_COMMITTED:-0}" != 1 ]; then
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
                    widescreen_write "$target" "$folder/before.data" || result=1
                else
                    printf 'Concurrent change prevents rollback: %s. Do NOT reboot.\n' "$target" >&4; result=1
                fi
            done < "$MZD_REPORT/anim-reverse"
        fi
        if [ -f "$MZD_REPORT/created" ]; then
            while IFS= read -r target; do
                [ -n "$target" ] || continue
                rm -f "$target" || result=1
            done < "$MZD_REPORT/created"
        fi
        if [ -f "$MZD_REPORT/removed" ]; then
            while IFS= read -r entry; do
                target=${entry%%	*}
                backup=${entry#*	}
                [ -n "$target" ] && [ -f "$backup" ] || continue
                widescreen_write "$target" "$backup" "$backup" || result=1
            done < "$MZD_REPORT/removed"
        fi
        if [ -d "$MZD_REPORT/index" ] && [ -f "$MZD_REPORT/index/target.path" ]; then
            mzd_patch_rollback "$MZD_REPORT/index" || result=1
        fi
        if [ -f "$MZD_REPORT/shim-changed" ]; then
            awk '{a[NR]=$0} END{for(i=NR;i>0;i--)print a[i]}' "$MZD_REPORT/shim-changed" > "$MZD_REPORT/shim-reverse" || result=1
            while IFS= read -r number; do
                folder="$MZD_REPORT/shim-files/$number"
                target=$(cat "$folder/target.path") || { result=1; continue; }
                cmp -s "$target" "$folder/before.data" && continue
                if cmp -s "$target" "$folder/after.data"; then
                    widescreen_write "$target" "$folder/before.data" || result=1
                else
                    printf 'Concurrent change prevents loader rollback: %s. Do NOT reboot.\n' "$target" >&4; result=1
                fi
            done < "$MZD_REPORT/shim-reverse"
        fi
        if [ -f "$MZD_REPORT/shim-payload-created" ] && [ -e "$SHIM_DEPLOY_PATH" ]; then
            rm -f "$SHIM_DEPLOY_PATH" || result=1
        fi
        if [ -f "$MZD_REPORT/shim-payload-removed" ] && [ -f "$MZD_REPORT/shim-payload.data" ]; then
            cp "$MZD_REPORT/shim-payload.data" "$SHIM_DEPLOY_PATH" && cmp -s "$SHIM_DEPLOY_PATH" "$MZD_REPORT/shim-payload.data" || result=1
        fi
        if [ -f "$MZD_REPORT/pending-temps" ]; then
            tab=$(printf '\t')
            while IFS= read -r temp; do
                [ -n "$temp" ] || continue
                owned=0
                while IFS="$tab" read -r pair_target pair_asset; do
                    [ -n "$pair_asset" ] || continue
                    case "$temp" in "$pair_target".mzd-restore-*)
                        suffix=${temp#"$pair_target.mzd-restore-"}
                        case "$suffix" in ''|*[!0-9]*) ;; *) owned=1 ;; esac ;;
                    esac
                done <<EOF
$(widescreen_pairs)
EOF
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
                case "$temp" in "$APP".mzd-restore-*)
                    suffix=${temp#"$APP.mzd-restore-"}
                    case "$suffix" in ''|*[!0-9]*) ;; *) owned=1 ;; esac ;;
                esac
                if [ -f "$MZD_REPORT/shim-targets" ]; then
                    while IFS=: read -r shim_target _shim_md5; do
                        [ -n "$shim_target" ] || continue
                        case "$temp" in "$shim_target".mzd-restore-*)
                            suffix=${temp#"$shim_target.mzd-restore-"}
                            case "$suffix" in ''|*[!0-9]*) ;; *) owned=1 ;; esac ;;
                        esac
                    done < "$MZD_REPORT/shim-targets"
                fi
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

if [ "$ACTION" = status ]; then widescreen_status; exit $?; fi
state=$(widescreen_status) || exit 1
case "$state" in
    installed|uninstalled) ;;
    *) printf 'Unsupported or incomplete widescreen state; nothing changed.\n' >&2; exit 1 ;;
esac

WIDESCREEN_COMMITTED=0
mzd_begin "$SELF" "$ID" widescreen_cleanup
mzd_system_begin
mzd_require_tools awk md5sum cp cmp chmod patch diff readlink dirname mv rm cat sync cut du df dd od || exit 1
mzd_validate_firmware "$FIRMWARE" || exit 1
lvds_fix=$(widescreen_lvds_fix_enabled) || exit 1
mzd_system_lock "$LOCK" || exit 1
mzd_system_lock "$RESOURCES_LOCK" || exit 1
if [ "$lvds_fix" = true ]; then
    mzd_system_lock "$SHIM_LOCK" || exit 1
fi

CONTEXT="$MZD_REPORT/index"
mzd_patch_prepare "$APP" "$PATCH_FILE" "$ORIGINAL" "$CONTEXT" || exit 1
mzd_patch_validate_backup "$CONTEXT" || exit 1
index_state=$(mzd_patch_state "$CONTEXT") || exit 1
files_state=$(widescreen_files_state) || exit 1
anim_state=$(widescreen_anim_state) || exit 1
shim_state=$(widescreen_shim_state "$lvds_fix") || exit 1
case "$lvds_fix:$index_state:$files_state:$anim_state:$shim_state" in
    false:installed:installed:installed:disabled|false:uninstalled:uninstalled:uninstalled:disabled) ;;
    true:installed:installed:installed:installed|true:uninstalled:uninstalled:uninstalled:uninstalled) ;;
    *) mzd_fail 'Widescreen target, payload, and animation resources are not in a consistent state.' ;;
esac

mzd_report_start
if [ "$ACTION:$index_state" != install:installed ] && [ "$ACTION:$index_state" != uninstall:uninstalled ]; then
    widescreen_anim_plan || mzd_fail 'Cannot stage widescreen animation resources.'
    if [ "$lvds_fix" = true ]; then
        widescreen_shim_plan || mzd_fail 'Cannot stage LVDS handshake fix shim.'
    fi
    mzd_system_watchdog_disable || exit 1
    gui_mount=$(mzd_shim_mount "$APP") || exit 1
    mzd_system_remount_rw "$gui_mount" || exit 1
    css_mount=$(mzd_shim_mount "$GUI_CSS_DIR") || exit 1
    mzd_system_remount_rw "$css_mount" || exit 1
    font_base_mount=$(mzd_shim_mount "$FONT_BASE_DIR") || exit 1
    mzd_system_remount_rw "$font_base_mount" || exit 1
    font_mount=$(mzd_shim_mount "$FONT_CHN_DIR") || exit 1
    mzd_system_remount_rw "$font_mount" || exit 1
    res_mount=$(mzd_shim_mount "$RESOURCES_DIR") || exit 1
    mzd_system_remount_rw "$res_mount" || exit 1
    if [ "$lvds_fix" = true ]; then
        for folder in "$MZD_REPORT/shim-files/"*; do
            [ -f "$folder/mount.path" ] || continue
            shim_mount=$(cat "$folder/mount.path") || exit 1
            mzd_system_remount_rw "$shim_mount" || exit 1
        done
        persist_mount=$(cat "$MZD_REPORT/shim-persist-mount") || exit 1
        mzd_system_remount_rw "$persist_mount" || exit 1
    fi

    tab=$(printf '\t')
    if [ "$ACTION" = install ]; then
        : > "$MZD_REPORT/created" || mzd_fail 'Cannot initialize created file log.'
        while IFS="$tab" read -r target asset; do
            [ ! -e "$target" ] && [ ! -L "$target" ] || mzd_fail "Target already exists before widescreen install: $target"
            printf '%s\n' "$target" >> "$MZD_REPORT/created" || mzd_fail 'Cannot record created file.'
            mzd_restore_create "$target" "$asset" || mzd_fail "Failed to install widescreen file: $target"
        done <<EOF
$(widescreen_pairs)
EOF
        mzd_patch_apply "$CONTEXT" install || mzd_fail 'Failed to patch index.html; restoring entry state.'
        widescreen_anim_apply || mzd_fail 'Failed to install widescreen animation resources; restoring entry state.'
        if [ "$lvds_fix" = true ]; then
            widescreen_shim_apply || mzd_fail 'Failed to install LVDS handshake fix shim; restoring entry state.'
        fi
    else
        mkdir -p "$MZD_REPORT/removed-backup" || mzd_fail 'Cannot create rollback backup directory.'
        : > "$MZD_REPORT/removed" || mzd_fail 'Cannot initialize removed file log.'
        n=0
        while IFS="$tab" read -r target asset; do
            n=$((n + 1))
            backup="$MZD_REPORT/removed-backup/$n"
            cp "$target" "$backup" && cmp -s "$target" "$backup" || mzd_fail "Cannot archive $target before removal."
            printf '%s\t%s\n' "$target" "$backup" >> "$MZD_REPORT/removed" || mzd_fail 'Cannot record removed file.'
            rm -f "$target" || mzd_fail "Failed to remove widescreen file: $target"
        done <<EOF
$(widescreen_pairs)
EOF
        mzd_patch_apply "$CONTEXT" uninstall || mzd_fail 'Failed to restore index.html; restoring entry state.'
        widescreen_anim_apply || mzd_fail 'Failed to restore widescreen animation resources; restoring entry state.'
        if [ "$lvds_fix" = true ]; then
            widescreen_shim_apply || mzd_fail 'Failed to remove LVDS handshake fix shim; restoring entry state.'
        fi
    fi
    sync
fi
WIDESCREEN_COMMITTED=1
MZD_SUCCESS="Widescreen compensation verified. Restart to apply.
Reports: $MZD_REPORT"
