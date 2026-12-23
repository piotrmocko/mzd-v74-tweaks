#!/bin/sh
# Shared resource coordinator. Called only by managed gui-extension workers.
# Everything persistent lives on data_persist, which survives a Factory Reset.
# Only the stock Opera developer hook stays on /data; gui/runtime/recover.sh
# recreates it on the first boot after a Factory Reset (start_normal_mode.sh).
MZD_GUI_INTEGRATION=/tmp/mnt/data/integration
MZD_GUI_DATA=/tmp/mnt/data_persist/mzd-tweaks/gui
MZD_GUI_PROVIDER=/tmp/mnt/data_persist/mzd-tweaks/gui-provider
MZD_GUI_MODULES="$MZD_GUI_DATA/modules"
MZD_GUI_RUNTIME="$MZD_GUI_DATA/runtime"
MZD_GUI_HOOK="$MZD_GUI_INTEGRATION/developer_mode_GuiConfig.js"
MZD_GUI_REGISTRY="$MZD_GUI_DATA/registry.js"
# Browser URL of MZD_GUI_DATA (the factory /data_persist link to /tmp/mnt/data_persist).
MZD_GUI_URL=/data_persist/mzd-tweaks/gui
MZD_GUI_MODULES_URL="$MZD_GUI_URL/modules"
# Lowest GUI API level of this storage layout; older saved GUI tweaks must be uninstalled first.
MZD_GUI_MIN_API=6
# Factory Reset recovery: one marker/command pair after the first line of the stock
# boot script, present while the shared GUI provider is installed. The stock init does
# not order that script after the data_persist mount, so the command waits up to 10
# seconds for recover.sh; a subshell keeps its counter out of the sourcing autostart shell.
MZD_GUI_RECOVERY=/jci/scripts/start_normal_mode.sh
MZD_GUI_RECOVERY_MARKER='# MZD GUI Factory Reset recovery'
MZD_GUI_RECOVERY_COMMAND='(i=0; while [ ! -f /data_persist/mzd-tweaks/gui/runtime/recover.sh ] && [ "$i" -lt 50 ]; do usleep 200000; i=$((i+1)); done; sh /data_persist/mzd-tweaks/gui/runtime/recover.sh) >/dev/null 2>&1'
mzd_gui_error() { printf 'GUI: %s\n' "$*" >&2; exit 1; }
# GUI API level of a gui-runtime/api.conf: the positive integer after "api=", else failure.
mzd_gui_api_level() (
    awk -F= '$1=="api" && $2 ~ /^[1-9][0-9]*$/ && !found {print $2; found=1} END {exit !found}' "$1"
)
# Switch GUI paths and startup hook to the GUI API 5 (/data/integration, MZD Tweaks 2.0.0)
# layout when resetting or removing an older installation. Returns 0 when applied.
mzd_gui_use_legacy_layout() {
    legacy_api=''
    if [ -e "$MZD_GUI_PROVIDER" ] || [ -L "$MZD_GUI_PROVIDER" ]; then
        legacy_api=$(mzd_gui_api_level "$MZD_GUI_PROVIDER/package/lib/gui-runtime/api.conf" 2>/dev/null) || legacy_api=''
    elif [ -n "${1:-}" ] && [ -f "$1" ] && [ ! -L "$1" ]; then
        legacy_api=$(mzd_gui_api_level "$1" 2>/dev/null) || legacy_api=''
    fi
    [ -n "$legacy_api" ] && [ "$legacy_api" -lt "$MZD_GUI_MIN_API" ] || return 1
    MZD_GUI_DATA=$MZD_GUI_INTEGRATION
    MZD_GUI_MODULES="$MZD_GUI_DATA/mzd-gui-modules"
    MZD_GUI_RUNTIME="$MZD_GUI_DATA/mzd-gui-runtime"
    MZD_GUI_REGISTRY="$MZD_GUI_DATA/mzd-gui-registry.js"
    MZD_GUI_SERVICES="$MZD_GUI_DATA/mzd-gui-services.tsv"
    MZD_GUI_URL=/data/integration
    MZD_GUI_MODULES_URL="$MZD_GUI_URL/mzd-gui-modules"
    MZD_GUI_STARTUP_COMMAND='sh /data/integration/mzd-gui-runtime/service/supervisor.sh boot >/dev/null 2>&1 &'
    MZD_GUI_STARTUP_SCRIPT=/mzd-gui-runtime/service/supervisor.sh
    return 0
}
mzd_gui_assets() (
    folder=$1
    [ -d "$folder/assets" ] && [ ! -L "$folder/assets" ] && mzd_package_tree_ok "$folder/assets" || exit 1
    find "$folder/assets" -print | LC_ALL=C awk -v p="$folder/" 'index($0,p)!=1 {bad=1} {s=substr($0,length(p)+1);if(s!~/^[A-Za-z0-9_.\/-]+$/ || s~/(^|\/)\.\.?($|\/)/)bad=1;n++} END {exit(bad || n>512)}' || mzd_gui_error 'Unsupported or excessive GUI asset paths.'
    for capability in "$GUI_RESIDENT" "$GUI_SERVICE" "$GUI_TRANSLATIONS"; do
        [ -z "$capability" ] || { [ -f "$folder/$capability" ] && [ ! -L "$folder/$capability" ]; } || mzd_gui_error 'Declared GUI capability is missing.'
    done
    [ -f "$folder/$GUI_ENTRYPOINT" ] && [ ! -L "$folder/$GUI_ENTRYPOINT" ] || mzd_gui_error 'GUI entrypoint is missing.'
)
mzd_gui_paths() (
    mzd_gui_assets "$1" || exit 1
    # Every consumer shares the recovery hook; the last one restores the OEM script.
    printf 'patch\t%s\n' "$MZD_GUI_RECOVERY"
    if [ -n "$GUI_SERVICE" ]; then
        printf 'patch\t%s\n' "${MZD_GUI_STARTUP:-/jci/scripts/stage_wifi.sh}"
        module_data="${MZD_GUI_USER_DATA:-/tmp/mnt/data_persist/mzd-tweaks/gui-data}/$ID"
        declared=0
        if [ -n "$CONFIGS" ]; then
            . "${1%/tweaks/*}/lib/config-data.sh" || exit 1
            records=$(mzd_config_records "$1") || exit 1
            if printf '%s\n' "$records" | awk -F "$(printf '\t')" -v p="$module_data" '$2=="dir" && $3==p {found=1} END {exit !found}'; then declared=1; fi
        fi
        [ "$declared" = 1 ] || printf 'create\t%s\n' "$module_data"
    fi
    printf 'create\t%s/%s\ncreate\t%s/%s/manifest.conf\n' "$MZD_GUI_MODULES" "$ID" "$MZD_GUI_MODULES" "$ID"
    find "$1/assets" -print | LC_ALL=C sort | while IFS= read -r path; do printf 'create\t%s/%s/%s\n' "$MZD_GUI_MODULES" "$ID" "${path#"$1/"}"; done
)
mzd_gui_canonical_parent() (
    parent=$(dirname "$1")
    while [ ! -e "$parent" ] && [ ! -L "$parent" ]; do parent=$(dirname "$parent"); done
    [ "$(readlink -f "$parent")" = "$parent" ]
)
mzd_gui_locations() (
    mode=${1:-install}
    # The stock start_normal_mode.sh creates /data/integration on every boot.
    if [ -e "$MZD_GUI_INTEGRATION" ] || [ -L "$MZD_GUI_INTEGRATION" ]; then
        [ -d "$MZD_GUI_INTEGRATION" ] && [ ! -L "$MZD_GUI_INTEGRATION" ] || mzd_gui_error 'GUI integration directory is missing or a link.'
        [ "$(readlink -f "$MZD_GUI_INTEGRATION")" = "$MZD_GUI_INTEGRATION" ] || mzd_gui_error 'GUI integration path is not canonical.'
    elif [ "$mode" = remove ]; then
        mzd_gui_canonical_parent "$MZD_GUI_INTEGRATION" || mzd_gui_error 'GUI integration path is not canonical.'
    else
        mzd_gui_error 'GUI integration directory is missing or a link.'
    fi
    if [ -e "$MZD_GUI_DATA" ] || [ -L "$MZD_GUI_DATA" ]; then
        [ -d "$MZD_GUI_DATA" ] && [ ! -L "$MZD_GUI_DATA" ] && [ "$(readlink -f "$MZD_GUI_DATA")" = "$MZD_GUI_DATA" ] || mzd_gui_error 'GUI data path is not a canonical directory.'
    else
        mzd_gui_canonical_parent "$MZD_GUI_DATA" || mzd_gui_error 'GUI data path is not canonical.'
    fi
    mzd_gui_canonical_parent "$MZD_GUI_PROVIDER" || mzd_gui_error 'GUI provider parent is not canonical.'
    if [ -e "$MZD_GUI_MODULES" ]; then [ -d "$MZD_GUI_MODULES" ] || mzd_gui_error 'GUI modules path is not a directory.'; fi
    [ ! -L "$MZD_GUI_MODULES" ] && [ ! -L "$MZD_GUI_RUNTIME" ] && [ ! -L "$MZD_GUI_PROVIDER" ] &&
        [ ! -L "$MZD_GUI_HOOK" ] && [ ! -L "$MZD_GUI_REGISTRY" ] && [ ! -L "$MZD_GUI_RECOVERY" ] || mzd_gui_error 'A GUI resource is a symbolic link.'
)
# Factory Reset recovery hook in the stock start_normal_mode.sh (exactly one adjacent pair).
mzd_gui_recovery_ok() {
    [ -f "$MZD_GUI_RECOVERY" ] && [ ! -L "$MZD_GUI_RECOVERY" ] || return 1
    awk -v marker="$MZD_GUI_RECOVERY_MARKER" -v command="$MZD_GUI_RECOVERY_COMMAND" '
      $0==marker {markers++; adjacent=1; next}
      $0==command {commands++; if(adjacent)pairs++}
      {adjacent=0}
      END {exit !(markers==1 && commands==1 && pairs==1)}' "$MZD_GUI_RECOVERY"
}
mzd_gui_recovery_present() {
    [ -f "$MZD_GUI_RECOVERY" ] || return 1
    grep -qF "$MZD_GUI_RECOVERY_MARKER" "$MZD_GUI_RECOVERY" || grep -qF '/mzd-tweaks/gui/runtime/recover.sh' "$MZD_GUI_RECOVERY"
}
mzd_gui_recovery_target() (
    [ -f "$MZD_GUI_RECOVERY" ] && [ ! -L "$MZD_GUI_RECOVERY" ] && head -n 1 "$MZD_GUI_RECOVERY" | grep -q '^#!/bin/sh' ||
        mzd_gui_error 'Unsupported Factory Reset recovery target: /jci/scripts/start_normal_mode.sh.'
)
# Replace a stock script by same-directory rename, retaining its metadata.
mzd_gui_script_replace() {
    replace_tmp="$1.mzd-gui-$$"
    rm -f "$replace_tmp" 2>/dev/null || :
    if cp -a "$1" "$replace_tmp" &&
        cat "$2" > "$replace_tmp" &&
        cmp -s "$2" "$replace_tmp" &&
        sync &&
        mv -f "$replace_tmp" "$1" &&
        cmp -s "$2" "$1"; then
        return 0
    fi
    rm -f "$replace_tmp" 2>/dev/null || :
    return 1
}
mzd_gui_recovery_write() {
    enabled=$1
    if [ "$enabled" = 1 ]; then
        mzd_gui_recovery_ok && return 0
        mzd_gui_recovery_target || return 1
    else
        mzd_gui_recovery_ok || return 0
    fi
    mzd_system_remount_rw "${MZD_GUI_STARTUP_MOUNT:-/}" || return 1
    mzd_gui_mark recovery || return 1
    if [ "$enabled" = 1 ]; then
        awk -v marker="$MZD_GUI_RECOVERY_MARKER" -v command="$MZD_GUI_RECOVERY_COMMAND" 'NR==1 {print;print marker;print command;next} {print}' "$MZD_GUI_RECOVERY" > "$GUI_TX/recovery.new" || return 1
    else
        awk -v marker="$MZD_GUI_RECOVERY_MARKER" '$0==marker {getline;next} {print}' "$MZD_GUI_RECOVERY" > "$GUI_TX/recovery.new" || return 1
    fi
    mzd_gui_script_replace "$MZD_GUI_RECOVERY" "$GUI_TX/recovery.new"
}
# Existing files must match source; missing files are tolerated for partial-tree cleanup.
mzd_gui_tree_owned() (
    source=$1; target=$2
    [ ! -L "$target" ] || mzd_gui_error 'Deployed GUI support is a symbolic link.'
    [ -e "$target" ] || exit 0
    mzd_package_tree_ok "$target" || mzd_gui_error 'Deployed GUI support is missing or changed.'
    find "$target" -print | while IFS= read -r path; do
        [ "$path" != "$target" ] || continue
        rel=${path#"$target/"}
        if [ -d "$path" ]; then
            [ -d "$source/$rel" ] && [ ! -L "$source/$rel" ] || mzd_gui_error 'Deployed GUI support is missing or changed.'
        else
            [ -f "$source/$rel" ] && [ ! -L "$source/$rel" ] && cmp -s "$source/$rel" "$path" || mzd_gui_error 'Deployed GUI support is missing or changed.'
        fi
    done
)
# Existing files must match this package; missing files may be removed safely.
# During Restore System, stray or altered non-symlink regular entries are
# archived by the caller and warned on rather than blocking whole-CMU recovery.
mzd_gui_module_owned() (
    source=$1; target=$2
    [ ! -L "$target" ] || mzd_gui_error 'GUI module is a symbolic link.'
    [ -e "$target" ] || exit 0
    mzd_package_tree_ok "$target" || mzd_gui_error 'GUI module contains unsupported files.'
    find "$target" -print | while IFS= read -r path; do
        [ "$path" != "$target" ] || continue
        rel=${path#"$target/"}
        case "$rel" in
            manifest.conf|assets|assets/*)
                if [ -d "$path" ]; then
                    [ -d "$source/$rel" ] && continue
                    if [ "${MZD_PACKAGE_STATE:-}" = restoring ]; then
                        printf 'GUI: Warning: archiving and removing stray module directory during Restore: %s\n' "$path" >&2
                        continue
                    fi
                    exit 1
                elif [ -f "$source/$rel" ] && cmp -s "$source/$rel" "$path"; then
                    continue
                elif [ "${MZD_PACKAGE_STATE:-}" = restoring ] && [ -f "$path" ] && [ ! -L "$path" ]; then
                    printf 'GUI: Warning: archiving and removing altered module file during Restore: %s\n' "$path" >&2
                    continue
                else
                    mzd_gui_error 'Changed module file; nothing removed.'
                    exit 1
                fi
                ;;
            *)
                if [ "${MZD_PACKAGE_STATE:-}" = restoring ] && { [ -f "$path" ] || [ -d "$path" ]; } && [ ! -L "$path" ]; then
                    printf 'GUI: Warning: archiving and removing stray module entry during Restore: %s\n' "$path" >&2
                    continue
                fi
                mzd_gui_error 'Unknown module file; nothing removed.'
                exit 1
                ;;
        esac
    done
)
# A complete module needs one content comparison, not per-file cmp plus diff.
mzd_gui_module_complete() (
    source=$1; target=$2
    mzd_package_tree_ok "$target" || exit 1
    for path in "$target"/* "$target"/.[!.]* "$target"/..?*; do
        [ -e "$path" ] || continue
        case "${path##*/}" in manifest.conf|assets) ;; *) exit 1 ;; esac
    done
    [ -f "$target/manifest.conf" ] && [ -d "$target/assets" ] &&
        cmp -s "$source/manifest.conf" "$target/manifest.conf" &&
        diff -r "$source/assets" "$target/assets" >/dev/null
)
mzd_gui_support() (
    remove_mode=0
    [ "${1:-}" != remove ] || remove_mode=1
    if [ ! -e "$MZD_GUI_PROVIDER" ]; then
        [ ! -e "$MZD_GUI_HOOK" ] && [ ! -e "$MZD_GUI_RUNTIME" ] && [ ! -e "$MZD_GUI_REGISTRY" ] && [ ! -e "$MZD_GUI_SERVICES" ] || mzd_gui_error 'Foreign GUI hook/runtime exists; nothing overwritten.'
        ! mzd_gui_recovery_present || mzd_gui_error 'Foreign GUI Factory Reset recovery hook exists; nothing overwritten.'
        [ "$remove_mode" = 1 ] || mzd_gui_recovery_target || exit 1
        exit 0
    fi
    mzd_package_tree_ok "$MZD_GUI_PROVIDER" || mzd_gui_error 'GUI provider receipt is invalid.'
    for path in "$MZD_GUI_PROVIDER"/* "$MZD_GUI_PROVIDER"/.[!.]* "$MZD_GUI_PROVIDER"/..?*; do
        [ -e "$path" ] || continue
        case "${path##*/}" in package|provider.files|format|registry.js|services.tsv) ;; *) mzd_gui_error 'Unknown provider receipt file.'; exit 1 ;; esac
    done
    awk 'NR==1 {if($0!="MZD_GUI_PROVIDER_V1")bad=1;next} NR==2 {if($0!="modules-root-owned")bad=1;next} {bad=1} END {exit(bad || NR<1)}' "$MZD_GUI_PROVIDER/format" &&
        mzd_gui_api_level "$MZD_GUI_PROVIDER/package/lib/gui-runtime/api.conf" >/dev/null || mzd_gui_error 'Incompatible GUI provider API.'
    scratch=$(mktemp /tmp/mzd-gui-inventory.XXXXXX) || exit 1
    trap 'rm -f "$scratch"' 0
    mzd_package_inventory "$MZD_GUI_PROVIDER" > "$scratch" && cmp -s "$scratch" "$MZD_GUI_PROVIDER/provider.files" || mzd_gui_error 'GUI provider snapshot is changed.'
    if [ "$remove_mode" = 0 ]; then
        mzd_package_tree_ok "$MZD_GUI_RUNTIME" || mzd_gui_error 'Deployed GUI runtime is missing or invalid; run Restore System or uninstall broken GUI tweaks first.'
        if [ -e "$MZD_GUI_SERVICES" ] || [ -e "$MZD_GUI_PROVIDER/services.tsv" ]; then
            [ ! -L "$MZD_GUI_SERVICES" ] && [ ! -L "$MZD_GUI_PROVIDER/services.tsv" ] && cmp -s "$MZD_GUI_SERVICES" "$MZD_GUI_PROVIDER/services.tsv" || mzd_gui_error 'Shared service registry is missing or changed.'
        fi
        diff -r "$MZD_GUI_PROVIDER/package/lib/gui-runtime" "$MZD_GUI_RUNTIME" >/dev/null &&
            cmp -s "$MZD_GUI_REGISTRY" "$MZD_GUI_PROVIDER/registry.js" || mzd_gui_error 'Deployed GUI support is missing or changed.'
        if ! cmp -s "$MZD_GUI_HOOK" "$MZD_GUI_PROVIDER/package/lib/gui-runtime/boot.js"; then
            mzd_gui_error 'Deployed GUI support is missing or changed.'
        fi
        mzd_gui_recovery_ok || mzd_gui_error 'GUI Factory Reset recovery hook in start_normal_mode.sh is missing or changed.'
    else
        if mzd_gui_recovery_present && ! mzd_gui_recovery_ok; then
            mzd_gui_error 'Partial GUI Factory Reset recovery hook; nothing changed.'
        fi
        if [ -e "$MZD_GUI_RUNTIME" ] || [ -L "$MZD_GUI_RUNTIME" ]; then
            mzd_gui_tree_owned "$MZD_GUI_PROVIDER/package/lib/gui-runtime" "$MZD_GUI_RUNTIME" || exit 1
        fi
        if [ -e "$MZD_GUI_SERVICES" ] || [ -L "$MZD_GUI_SERVICES" ]; then
            [ ! -L "$MZD_GUI_SERVICES" ] && [ -f "$MZD_GUI_PROVIDER/services.tsv" ] && [ ! -L "$MZD_GUI_PROVIDER/services.tsv" ] &&
                cmp -s "$MZD_GUI_SERVICES" "$MZD_GUI_PROVIDER/services.tsv" || mzd_gui_error 'Shared service registry is missing or changed.'
        fi
        if [ -e "$MZD_GUI_REGISTRY" ] || [ -L "$MZD_GUI_REGISTRY" ]; then
            [ ! -L "$MZD_GUI_REGISTRY" ] && cmp -s "$MZD_GUI_REGISTRY" "$MZD_GUI_PROVIDER/registry.js" || mzd_gui_error 'Deployed GUI support is missing or changed.'
        fi
        if [ -e "$MZD_GUI_HOOK" ] || [ -L "$MZD_GUI_HOOK" ]; then
            [ ! -L "$MZD_GUI_HOOK" ] && cmp -s "$MZD_GUI_HOOK" "$MZD_GUI_PROVIDER/package/lib/gui-runtime/boot.js" || mzd_gui_error 'Deployed GUI support is missing or changed.'
        fi
    fi
)
# Caller has loaded this exact manifest; verification helpers use subshells.
mzd_gui_record_loaded() (
    resident=-; service=-; translations=-
    [ -z "$GUI_RESIDENT" ] || resident="$MZD_GUI_MODULES_URL/$ID/$GUI_RESIDENT"
    [ -z "$GUI_SERVICE" ] || service=$GUI_SERVICE
    [ -z "$GUI_TRANSLATIONS" ] || translations="$MZD_GUI_MODULES_URL/$ID/$GUI_TRANSLATIONS"
    printf '%s\t%s\t%s\t%s/%s/%s\t%s\t%s\t%s\n' "$ID" "$GUI_MENU_PATH" "$GUI_LABEL" "$MZD_GUI_MODULES_URL" "$ID" "$GUI_ENTRYPOINT" "$resident" "$service" "$translations"
)
# Caller/candidate is excluded; all other consumers come from verified receipts.
mzd_gui_collect() (
    exclude=$1; mode=${2:-install}; consumers=' '
    for entry in "$MZD_PACKAGE_STORE"/*; do
        [ -d "$entry" ] || continue
        [ "${entry##*/}" != "$exclude" ] || continue
        mzd_manifest_load "$entry/package/tweaks/${entry##*/}/manifest.conf" || exit 1
        [ "$TYPE" = gui-extension ] || [ -n "${GUI_API:-}" ] || continue
        mzd_package_check "$entry" || exit 1
        state=$(mzd_package_state "$entry") || exit 1
        path="$MZD_GUI_MODULES/${entry##*/}"
        if [ "$mode" = remove ]; then
            case "$state" in
                installed|restoring|failed|installing|uninstalling|prepared) ;;
                *) mzd_gui_error 'Resolve incomplete GUI consumers before changing shared support.'; exit 1 ;;
            esac
            if [ ! -e "$path" ] && [ ! -L "$path" ]; then continue; fi
            consumers="$consumers${entry##*/} "
            if [ "$state" = installed ] && [ "${MZD_PACKAGE_STATE:-}" != restoring ]; then
                mzd_gui_module_complete "$entry/package/tweaks/${entry##*/}" "$path" || exit 1
            else
                mzd_gui_module_owned "$entry/package/tweaks/${entry##*/}" "$path" || exit 1
            fi
        else
            consumers="$consumers${entry##*/} "
            if [ "$state" = restoring ] && [ ! -e "$path" ]; then continue; fi
            [ "$state" = installed ] || [ "$state" = restoring ] || { mzd_gui_error 'Resolve incomplete GUI consumers before changing shared support.'; exit 1; }
            mzd_gui_module_complete "$entry/package/tweaks/${entry##*/}" "$path" || exit 1
        fi
        mzd_gui_record_loaded || exit 1
    done
    if [ -d "$MZD_GUI_MODULES" ]; then
        for path in "$MZD_GUI_MODULES"/* "$MZD_GUI_MODULES"/.[!.]* "$MZD_GUI_MODULES"/..?*; do
            [ -e "$path" ] || [ -L "$path" ] || continue
            [ "${path##*/}" != "$exclude" ] || continue
            mzd_manifest_id "${path##*/}" && [ -d "$MZD_PACKAGE_STORE/${path##*/}" ] || { mzd_gui_error 'Unregistered GUI directory; nothing deleted.'; exit 1; }
            # Only consumers already checked above may own deployed directories.
            case "$consumers" in *" ${path##*/} "*) ;; *) exit 1 ;; esac
        done
    fi
)
mzd_gui_status() (
    if [ -e "$LOCK" ] || [ -L "$LOCK" ]; then
        # Restore verifies saved absence while retaining its own shared lock.
        [ "${MZD_PACKAGE_STATE:-}" = restoring ] && [ -n "${MZD_REPORT:-}" ] &&
            [ "${MZD_SYSTEM:-}" = "$MZD_REPORT/system" ] && mzd_line_is "$LOCK" "$MZD_SYSTEM/locks" || {
            printf 'GUI resources are busy; retry status after the other operation.\n' >&2; exit 1;
        }
    fi
    remove_mode=''
    case "${MZD_PACKAGE_STATE:-}" in uninstalling|restoring) remove_mode=remove ;; esac
    module_complete=0
    mzd_gui_locations $remove_mode && mzd_gui_support $remove_mode && {
        if mzd_gui_module_complete "$HERE" "$MZD_GUI_MODULES/$ID"; then
            module_complete=1
        else
            # On incomplete/changed modules retain the ownership diagnosis and
            # allow safe removal of missing files. Healthy modules skip this scan.
            mzd_gui_module_owned "$HERE" "$MZD_GUI_MODULES/$ID"
        fi
    } || {
        if [ -e "$MZD_GUI_MODULES/$ID" ] && mzd_package_check "$MZD_PACKAGE_STORE/$ID" >/dev/null 2>&1; then printf 'broken\n'; else printf 'unavailable\n'; fi
        exit 0
    }
    if [ ! -e "$MZD_GUI_MODULES/$ID" ]; then
        if [ "$(mzd_package_state "$MZD_PACKAGE_STORE/$ID" 2>/dev/null)" = installed ] &&
            mzd_package_check "$MZD_PACKAGE_STORE/$ID" >/dev/null 2>&1; then
            printf 'broken\n'; printf 'Registered GUI module directory is missing.\n' >&2
        else printf 'uninstalled\n'; fi
        exit 0
    fi
    if [ "$module_complete" != 1 ] || [ ! -e "$MZD_GUI_PROVIDER" ]; then
        printf 'broken\n'; printf 'GUI module is incomplete.\n' >&2; exit 0
    fi
    if [ -n "$GUI_SERVICE" ]; then
        mzd_gui_startup_ok && mzd_gui_data_owned "$MZD_GUI_USER_DATA/$ID" "$ID" || {
                printf 'broken\n'; printf 'GUI service startup or data ownership is incomplete.\n' >&2; exit 0;
            }
    fi
    printf 'installed\n'
)
mzd_gui_target() {
    case "$1" in
        module) printf '%s/%s\n' "$MZD_GUI_MODULES" "$ID" ;;
        provider) printf '%s\n' "$MZD_GUI_PROVIDER" ;;
        runtime) printf '%s\n' "$MZD_GUI_RUNTIME" ;;
        hook) printf '%s\n' "$MZD_GUI_HOOK" ;;
        services) printf '%s\n' "$MZD_GUI_SERVICES" ;;
        startup) printf '%s\n' "$MZD_GUI_STARTUP" ;;
        recovery) printf '%s\n' "$MZD_GUI_RECOVERY" ;;
        registry) printf '%s\n' "$MZD_GUI_REGISTRY" ;;
        *) return 1 ;;
    esac
}
mzd_gui_backup() {
    for key in module provider runtime hook registry services startup recovery; do
        path=$(mzd_gui_target "$key") || return 1
        if [ -e "$path" ]; then
            cp -a "$path" "$GUI_TX/before/$key" || return 1
            if [ -d "$path" ]; then diff -r "$path" "$GUI_TX/before/$key" >/dev/null || return 1
            else cmp -s "$path" "$GUI_TX/before/$key" || return 1; fi
        fi
    done
}
mzd_gui_mark() { mzd_line_is "$1" "$GUI_TX/changed" || printf '%s\n' "$1" >> "$GUI_TX/changed"; }
mzd_gui_remove() {
    path=$(mzd_gui_target "$1") || return 1
    mzd_gui_mark "$1" || return 1
    [ ! -L "$path" ] || return 1
    rm -rf "$path"
}
mzd_gui_put() {
    key=$1; prepared=$2
    path=$(mzd_gui_target "$key") || return 1
    mzd_gui_mark "$key" || return 1
    [ ! -e "$path" ] && [ ! -L "$path" ] || return 1
    cp -a "$prepared" "$path" || return 1
    if [ -d "$prepared" ]; then diff -r "$prepared" "$path" >/dev/null
    else cmp -s "$prepared" "$path"; fi
}
mzd_gui_write_registry() {
    mzd_gui_mark provider && mzd_gui_mark registry || return 1
    # The runtime snapshot stays unchanged; only the derived provider state moves.
    cp "$GUI_TX/registry.js" "$MZD_GUI_PROVIDER/registry.new" && cmp -s "$GUI_TX/registry.js" "$MZD_GUI_PROVIDER/registry.new" || return 1
    mv "$MZD_GUI_PROVIDER/registry.new" "$MZD_GUI_PROVIDER/registry.js" || return 1
    cp "$GUI_TX/registry.js" "$MZD_GUI_DATA/.mzd-gui-registry-$$" && cmp -s "$GUI_TX/registry.js" "$MZD_GUI_DATA/.mzd-gui-registry-$$" || return 1
    mv "$MZD_GUI_DATA/.mzd-gui-registry-$$" "$MZD_GUI_REGISTRY"
}
mzd_gui_undo() {
    result=0
    # Restore every asset before exposing the previous boot hook again.
    if mzd_line_is hook "$GUI_TX/changed"; then rm -f "$MZD_GUI_HOOK" || result=1; fi
    for key in module runtime provider registry services startup recovery hook; do
        mzd_line_is "$key" "$GUI_TX/changed" || continue
        path=$(mzd_gui_target "$key") || { result=1; continue; }
        [ ! -L "$path" ] || { result=1; continue; }
        case "$key" in startup|recovery)
            if [ -f "$path" ] && [ -f "$GUI_TX/before/$key" ]; then
                mzd_gui_script_replace "$path" "$GUI_TX/before/$key" || result=1
                continue
            fi
            ;;
        esac
        rm -rf "$path" || result=1
        if [ -e "$GUI_TX/before/$key" ]; then
            mkdir -p "$(dirname "$path")" && cp -a "$GUI_TX/before/$key" "$path" || result=1
            if [ -d "$path" ]; then diff -r "$GUI_TX/before/$key" "$path" >/dev/null || result=1
            else cmp -s "$GUI_TX/before/$key" "$path" || result=1; fi
        fi
    done
    return "$result"
}
mzd_gui_rollback() {
    GUI_TX=$1
    [ -n "$GUI_TX" ] && [ -d "$GUI_TX" ] || return 1
    rollback_failed=0
    if ! mzd_gui_undo; then rollback_failed=1; fi
    rm -f "$MZD_GUI_DATA/.mzd-gui-registry-$$"
    if [ ! -f "$GUI_TX/had-modules-root" ]; then rmdir "$MZD_GUI_MODULES" 2>/dev/null || :; fi
    if [ "$MZD_GUI_DATA" != "$MZD_GUI_INTEGRATION" ] && [ ! -f "$GUI_TX/had-gui-data" ]; then rmdir "$MZD_GUI_DATA" 2>/dev/null || :; fi
    sync
    if [ "$rollback_failed" = 0 ]; then mzd_gui_services_start || rollback_failed=1; fi
    [ "$rollback_failed" = 0 ] || return 1
}
mzd_gui_transaction_finish() {
    code=$?; trap - 0
    rollback_failed=0
    if [ "$code" != 0 ]; then
        if ! mzd_gui_rollback "$GUI_TX"; then
            rollback_failed=1; code=2
        fi
        rm -f "${GUI_TX%/*}/gui-transaction.path"
    fi
    rm -f "$MZD_GUI_DATA/.mzd-gui-registry-$$"
    sync
    if [ "$rollback_failed" = 0 ] && [ "$code" = 0 ]; then mzd_gui_services_start || code=2; fi
    [ "$rollback_failed" != 1 ] || mzd_fatal 'GUI rollback failed. Do NOT reboot.'
    [ "$code" != 2 ] || mzd_fatal 'GUI operation was interrupted. Do NOT reboot; inspect the retained report.'
    exit "$code"
}
mzd_gui_mutate() (
    operation=$1
    mode=install
    [ "$operation" != uninstall ] || mode=remove
    mzd_gui_locations "$mode" || exit 1
    # Older saved GUI tweaks are named before their changed layout is diagnosed.
    [ "$operation" != install ] || mzd_gui_capabilities || exit 1
    mzd_gui_support "$mode" || exit 1
    mzd_gui_module_owned "$HERE" "$MZD_GUI_MODULES/$ID" || exit 1
    mzd_gui_services_preflight "$mode" || exit 1
    if [ -n "$GUI_SERVICE" ] || [ -s "$MZD_GUI_SERVICES" ]; then mzd_system_lock /tmp/mzd-stage_wifi-tweak.lock || exit 1; fi
    GUI_TX=$(mktemp -d "${2:-$MZD_REPORT}/gui-transaction.XXXXXX") || exit 1
    printf '%s\n' "$GUI_TX" > "${2:-$MZD_REPORT}/gui-transaction.path" || exit 1
    mkdir "$GUI_TX/before" || exit 1
    : > "$GUI_TX/changed"
    [ ! -d "$MZD_GUI_MODULES" ] || : > "$GUI_TX/had-modules-root"
    [ ! -d "$MZD_GUI_DATA" ] || : > "$GUI_TX/had-gui-data"
    mzd_gui_backup || exit 1
    mzd_gui_collect "$ID" "$mode" > "$GUI_TX/records" || exit 1
    if [ "$operation" = install ]; then
        [ ! -e "$MZD_GUI_MODULES/$ID" ] || { mzd_gui_error 'Existing module must be removed by its saved worker.'; exit 1; }
        mzd_gui_record_loaded >> "$GUI_TX/records" || exit 1
    fi
    LC_ALL=C sort "$GUI_TX/records" > "$GUI_TX/sorted" || exit 1
    awk -f "$ROOT/lib/gui-registry.awk" "$GUI_TX/sorted" > "$GUI_TX/registry.js" || exit 1
    trap mzd_gui_transaction_finish 0
    trap 'exit 2' INT TERM
    mzd_gui_services_stop || exit 1
    if [ "$operation" = uninstall ] && [ -s "$GUI_TX/records" ] &&
        [ "${MZD_PACKAGE_STATE:-}" != restoring ] && [ -d "$MZD_GUI_RUNTIME" ] && [ -d "$MZD_GUI_INTEGRATION" ] &&
        [ ! -e "$MZD_GUI_HOOK" ] && [ ! -L "$MZD_GUI_HOOK" ]; then
        mzd_gui_put hook "$MZD_GUI_PROVIDER/package/lib/gui-runtime/boot.js" || exit 1
    fi
    if [ "$operation" = install ]; then
        mkdir -p "$MZD_GUI_MODULES" "$(dirname "$MZD_GUI_PROVIDER")" || exit 1
        mkdir "$GUI_TX/module" || exit 1
        cp "$HERE/manifest.conf" "$GUI_TX/module/manifest.conf" && cp -R "$HERE/assets" "$GUI_TX/module/assets" || exit 1
        mzd_gui_data_prepare || exit 1
        mzd_gui_put module "$GUI_TX/module" || exit 1
        if [ ! -e "$MZD_GUI_PROVIDER" ]; then
            [ -f "$ROOT/lib/gui-runtime/api.conf" ] && mzd_gui_api_level "$ROOT/lib/gui-runtime/api.conf" >/dev/null || exit 1
            mkdir -p "$GUI_TX/provider/package/lib" || exit 1
            cp -R "$ROOT/lib/gui-runtime" "$GUI_TX/provider/package/lib/gui-runtime" || exit 1
            cp "$ROOT/lib/lua-bridge/process.lua" "$GUI_TX/provider/package/lib/gui-runtime/service/process.lua" || exit 1
            printf 'MZD_GUI_PROVIDER_V1\n' > "$GUI_TX/provider/format"
            [ -f "$GUI_TX/had-modules-root" ] || printf 'modules-root-owned\n' >> "$GUI_TX/provider/format"
            mzd_package_inventory "$GUI_TX/provider" > "$GUI_TX/provider/provider.files" || exit 1
            mzd_gui_put provider "$GUI_TX/provider" && mzd_gui_put runtime "$GUI_TX/provider/package/lib/gui-runtime" || exit 1
            mzd_gui_write_registry || exit 1
            mzd_gui_services_write install || exit 1
            # The recovery hook references the runtime published above.
            mzd_gui_recovery_write 1 || exit 1
            # Optional boot hook is always last on the first consumer install.
            mzd_gui_put hook "$GUI_TX/provider/package/lib/gui-runtime/boot.js" || exit 1
        else mzd_gui_write_registry && mzd_gui_services_write install || exit 1; fi
    else
        if [ ! -s "$GUI_TX/records" ] && [ "${MZD_GUI_REPLACEMENT:-0}" != 1 ]; then
            owned_root=0
            if [ -f "$MZD_GUI_PROVIDER/format" ] && mzd_line_is modules-root-owned "$MZD_GUI_PROVIDER/format"; then owned_root=1; fi
            mzd_gui_startup_write 0 || exit 1
            mzd_gui_recovery_write 0 || exit 1
            mzd_gui_remove module || exit 1
            # No consumer remains; remove only the verified support we own.
            for key in hook registry services runtime provider; do mzd_gui_remove "$key" || exit 1; done
            if [ "$owned_root" = 1 ] && [ -d "$MZD_GUI_MODULES" ]; then rmdir "$MZD_GUI_MODULES" || exit 1; fi
            [ "$MZD_GUI_DATA" = "$MZD_GUI_INTEGRATION" ] || rmdir "$MZD_GUI_DATA" 2>/dev/null || :
        else
            if [ -e "$MZD_GUI_PROVIDER" ] && [ -d "$MZD_GUI_DATA" ]; then mzd_gui_write_registry || exit 1; fi
            mzd_gui_services_write uninstall || exit 1
            mzd_gui_remove module || exit 1
        fi
    fi
    sync
)
mzd_gui_main() {
    [ "$#" -le 1 ] || { printf 'Expected one action.\n' >&2; exit 1; }
    ACTION=${1:-}
    case "$ACTION" in
        ''|-h|--help)
            if command -v mzd_gui_preflight >/dev/null 2>&1; then
                printf 'Usage: sh run.sh <install|uninstall|status|preflight>\n'
            else
                printf 'Usage: sh run.sh <install|uninstall|status>\n'
            fi
            exit 0
            ;;
        install|uninstall|status|validate-install) ;;
        preflight) command -v mzd_gui_preflight >/dev/null 2>&1 || { printf 'Unsupported action.\n' >&2; exit 1; } ;;
        *) printf 'Unsupported action.\n' >&2; exit 1 ;;
    esac
    SELF=$(readlink -f "$0") || exit 1
    HERE=$(dirname "$SELF"); ROOT=$(CDPATH= cd "$HERE/../.." && pwd) || exit 1
    if [ "${MZD_WORKER_DIRECT:-}" != 1 ] && [ "$ACTION" != validate-install ] && [ "$ACTION" != preflight ]; then exec sh "$ROOT/installer.sh" action "$(basename "$HERE")" "$ACTION"; fi
    for library in manifest report system packages gui-services; do . "$ROOT/lib/$library.sh" || exit 1; done
    mzd_manifest_load "$HERE/manifest.conf" || exit 1
    [ "$TYPE" = gui-extension ] || [ -n "${GUI_API:-}" ] || exit 1
    if [ "$ACTION" = preflight ]; then mzd_gui_preflight; exit $?; fi
    mzd_gui_assets "$HERE" || exit 1
    if [ "$ACTION" = validate-install ]; then
        mzd_validate_firmware "$FIRMWARE" && mzd_gui_locations && mzd_gui_capabilities && mzd_gui_support && mzd_gui_services_preflight || exit $?
        if command -v mzd_check_prerequisites >/dev/null 2>&1; then mzd_check_prerequisites || exit $?; fi
        exit 0
    fi
    if [ "$ACTION" = status ]; then
        [ -r /jci/version.ini ] || { printf 'Cannot read firmware version.\n' >&2; exit 1; }
        if ! mzd_validate_firmware "$FIRMWARE"; then printf 'unavailable\n'; exit 0; fi
        GUI_STATE=$(mzd_gui_status) || exit $?
        if [ "$GUI_STATE" = uninstalled ] && [ "${MZD_STATUS_CONFLICT_PROBE:-0}" != 1 ] && command -v mzd_check_prerequisites >/dev/null 2>&1; then
            if ! mzd_check_prerequisites; then printf 'unavailable\n'; exit 0; fi
        fi
        printf '%s\n' "$GUI_STATE"; exit 0
    fi
    if [ "$ACTION" = install ]; then
        mzd_validate_firmware "$FIRMWARE" || exit 1
        if command -v mzd_check_prerequisites >/dev/null 2>&1; then mzd_check_prerequisites || exit 1; fi
    fi
    mzd_begin "$SELF" "$ID" mzd_system_cleanup
    mzd_system_begin
    mzd_system_lock "$LOCK" || exit 1
    mzd_system_remount_rw /tmp/mnt/data && mzd_system_remount_rw /tmp/mnt/data_persist || exit 1
    mzd_gui_mutate "$ACTION" || exit $?
    MZD_SUCCESS="GUI extension $ACTION completed. Restart to apply. Reports: $MZD_REPORT"
}
mzd_gui_reset() {
    [ "$#" = 1 ] || exit 1
    SELF=$(readlink -f "$0") || exit 1; HERE=${HERE:-$(dirname "$SELF")}; ROOT=${ROOT:-$(CDPATH= cd "$HERE/../.." && pwd)} || exit 1
    for library in manifest report system packages gui-services; do . "$ROOT/lib/$library.sh" || exit 1; done
    mzd_manifest_load "$HERE/manifest.conf" || exit 1
    case "$1" in check|prepare|finish) ;; *) exit 1 ;; esac
    mzd_gui_use_legacy_layout "$HERE/../../lib/gui-runtime/api.conf" || :
    # Restore also visits uninstalled USB tweaks. Retained user data alone is not
    # an installation: do not initialize its service or rewrite shared support.
    if [ ! -e "$MZD_GUI_MODULES/$ID" ] && [ ! -L "$MZD_GUI_MODULES/$ID" ] &&
        [ ! -e "$MZD_PACKAGE_STORE/$ID" ] && [ ! -L "$MZD_PACKAGE_STORE/$ID" ]; then exit 0; fi
    mzd_gui_locations remove && mzd_gui_support remove && mzd_gui_module_owned "$HERE" "$MZD_GUI_MODULES/$ID" && mzd_gui_services_preflight remove || exit 1
    [ "$1" != check ] || exit 0
    [ "${ACTION:-}" = run ] && [ -d "${MZD_SYSTEM:-}" ] && [ -d "${MZD_RESET_DIR:-}" ] || exit 1
    if [ "$1" = prepare ]; then
        mzd_system_lock /tmp/mzd-gui-extension.lock && mzd_system_lock "$LOCK" && mzd_system_remount_rw /tmp/mnt/data && mzd_system_remount_rw /tmp/mnt/data_persist || exit 1
        mzd_gui_mutate uninstall "$MZD_RESET_DIR" || exit $?
    else [ ! -e "$MZD_GUI_MODULES/$ID" ] || exit 1; fi
}
