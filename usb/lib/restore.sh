#!/bin/sh
# Explicit reset of internal file backups and LD_PRELOAD shim directories. Workers retain ownership of extras.
# RESTORE_SCOPE: "tweaks" resets saved MZD Tweaks installations only; "all" also
# restores other installers' backups. Scope "gui" uses mzd_restore_gui_run instead.
MZD_RESTORE_RESOURCES_DIR=/jci/resources
MZD_RESTORE_CAMERA_DIR=/jci/nativegui/images
MZD_RESTORE_BAK_TARGETS='/jci/scripts/get_board_type.sh /usr/bin/autostart /jci/sm/sm.conf /jci/sm/sm_WCP.conf'
MZD_RESTORE_FUELEND_TARGETS='/jci/gui/apps/ecoenergy/controls/FuelConsumption/js/FuelConsumptionCtrl.js /jci/gui/apps/ecoenergy/js/ecoenergyApp.js /jci/sm/sm.conf /jci/sm/sm_WCP.conf'
MZD_RESTORE_PRECPHUD_TARGETS='/jci/sm/sm.conf /jci/sm/sm_WCP.conf /etc/devmgr_config_master.xml'
# Leftover folders are deleted only while these files are stock, so nothing can
# load a library or start a script from them any more.
MZD_RESTORE_SM_CONFIGS='/jci/sm/sm.conf /jci/sm/sm_WCP.conf'
MZD_RESTORE_BOOT_SCRIPTS='/jci/scripts/stage_wifi.sh /jci/scripts/start_normal_mode.sh'
# data_persist folders of upstream installers whose libraries sm.conf loads.
# After a firmware reflash nothing references them, so they are found by name.
MZD_RESTORE_UPSTREAM_DIRS='oem-aa-mod cp-hud-mod fuel-ending'
# Items older GUI runtimes (GUI API 5 and earlier) created in /data/integration.
MZD_RESTORE_LEGACY_INTEGRATION=/tmp/mnt/data/integration
MZD_RESTORE_LEGACY_GUI_ITEMS='mzd-gui-modules mzd-gui-runtime mzd-gui-registry.js mzd-gui-services.tsv'
# SSH and Touch payloads of older versions.
MZD_RESTORE_LEGACY_RESOURCES=/tmp/mnt/resources/mzd-tweaks
# MD5 of the Opera developer hook (boot.js) installed by older GUI runtimes; the
# current one is compared with lib/gui-runtime/boot.js.
MZD_RESTORE_GUI_HOOK_MD5='1d507711efda3de0ca4e7d7631b6fb6d a890d305525489a0173d38b97b58de56 bcbc6fd850ff3122b6e4074b497b16bc'

mzd_restore_canonical_path() (
    path=$1
    [ -n "$path" ] || exit 1
    case "$path" in /*) ;; *) printf '%s\n' "$path"; exit 0 ;; esac
    cur=$path; tail=''
    while [ "$cur" != / ] && [ ! -d "$cur" ]; do
        base=${cur##*/}
        tail="${base}${tail:+/$tail}"
        cur=${cur%/*}; [ -n "$cur" ] || cur=/
    done
    if [ -d "$cur" ] && canon=$(readlink -f "$cur" 2>/dev/null) && [ -n "$canon" ]; then
        if [ -n "$tail" ]; then
            case "$canon" in
                /) printf '/%s\n' "$tail" ;;
                *) printf '%s/%s\n' "${canon%/}" "$tail" ;;
            esac
        else
            printf '%s\n' "$canon"
        fi
    else
        printf '%s\n' "$path"
    fi
)
mzd_restore_target_in_list() (
    target=$1; list=$2
    canon=$(mzd_restore_canonical_path "$target") || exit 1
    for item in $list; do
        [ "$target" != "$item" ] || exit 0
        item_canon=$(mzd_restore_canonical_path "$item") || continue
        [ "$canon" != "$item_canon" ] || exit 0
    done
    exit 1
)
mzd_restore_target_for() (
    backup=$1
    case "$backup" in /*) ;; *) exit 1 ;; esac
    case "$backup" in *"$(printf '\t')"*|*'
'*) exit 1 ;; esac
    target=''
    case "$backup" in
        *.org) target=${backup%.org} ;;
        *.orig) target=${backup%.orig} ;;
        *.bak)
            target=${backup%.bak}
            mzd_restore_target_in_list "$target" "$MZD_RESTORE_BAK_TARGETS" || exit 1
            ;;
        *.fuelend-orig)
            target=${backup%.fuelend-orig}
            mzd_restore_target_in_list "$target" "$MZD_RESTORE_FUELEND_TARGETS" || exit 1
            ;;
        *.bak_precphud)
            target=${backup%.bak_precphud}
            mzd_restore_target_in_list "$target" "$MZD_RESTORE_PRECPHUD_TARGETS" || exit 1
            ;;
        *) exit 1 ;;
    esac
    case "$target" in
        ''|*/) exit 1 ;;
        *.org|*.orig|*.bak|*.fuelend-orig|*.bak_precphud) exit 1 ;;
    esac
    printf '%s\n' "$target"
)
mzd_restore_suffix_rank() {
    case "$1" in
        *.org) printf '1\n' ;;
        *.orig) printf '2\n' ;;
        *.bak) printf '3\n' ;;
        *.fuelend-orig) printf '4\n' ;;
        *.bak_precphud) printf '5\n' ;;
        *) return 1 ;;
    esac
}
mzd_restore_has_oem_backup() (
    target=$1; expected=$2
    for suffix in .org .orig .bak .fuelend-orig .bak_precphud; do
        candidate="${target}${suffix}"
        case "$suffix" in
            .bak) mzd_restore_target_in_list "$target" "$MZD_RESTORE_BAK_TARGETS" || continue ;;
            .fuelend-orig) mzd_restore_target_in_list "$target" "$MZD_RESTORE_FUELEND_TARGETS" || continue ;;
            .bak_precphud) mzd_restore_target_in_list "$target" "$MZD_RESTORE_PRECPHUD_TARGETS" || continue ;;
        esac
        if mzd_asset_readable "$candidate" && mzd_hash_matches "$(mzd_hash "$candidate")" "$expected"; then
            exit 0
        fi
    done
    exit 1
)
mzd_restore_catalog() (
    tab=$(printf '\t')
    while IFS= read -r manifest; do
        mzd_manifest_load "$manifest" || exit 1
        mzd_firmware_contains "$FIRMWARE" "$RESTORE_FIRMWARE" || continue
        tweak_dir=${manifest%/*}
        if [ -n "${COMPONENTS:-}" ]; then
            mzd_components catalog || exit 1
        elif [ "$TYPE" != gui-extension ]; then
            if [ -n "${APP:-}" ] && [ -n "${ORIGINAL:-}" ]; then
                old_ifs=$IFS; IFS=,
                for orig_hash in $ORIGINAL; do
                    printf '%s\t%s\t%s\n' "$APP" "$orig_hash" "$LOCK"
                done
                IFS=$old_ifs
            fi
            if [ -n "${SHIM_PATH:-}" ]; then
                for pair in $SHIM_EXTRA_TARGETS; do printf '%s\t%s\t%s\n' "${pair%:*}" "${pair##*:}" "$LOCK"; done
            fi
        fi
        if [ -f "$tweak_dir/assets/animations.tsv" ] && [ ! -L "$tweak_dir/assets/animations.tsv" ]; then
            awk -F "$tab" -v dir="$MZD_RESTORE_RESOURCES_DIR" -v lock="$LOCK" '
                /^#/ || /^$/ { next }
                NF>=2 && $2 ~ /^[0-9a-f]+$/ && length($2)==32 { printf "%s/%s\t%s\t%s\n", dir, $1, $2, lock }
            ' "$tweak_dir/assets/animations.tsv" || exit 1
        fi
        if [ -f "$tweak_dir/assets/camera-images.tsv" ] && [ ! -L "$tweak_dir/assets/camera-images.tsv" ]; then
            awk -F "$tab" -v dir="$MZD_RESTORE_CAMERA_DIR" -v lock="$LOCK" '
                /^#/ || /^$/ { next }
                NF>=2 && $2 ~ /^[0-9a-f]+$/ && length($2)==32 { printf "%s\t%s\t%s\n", ($1 ~ /^\// ? $1 : dir "/" $1), $2, lock }
            ' "$tweak_dir/assets/camera-images.tsv" || exit 1
        fi
    done < "$MZD_REPORT/manifests"
    extra_catalog="$ROOT/tweaks/restore-system/assets/oem-catalog.tsv"
    if [ -f "$extra_catalog" ] && [ ! -L "$extra_catalog" ]; then
        awk -F "$tab" -v fw="$RESTORE_FIRMWARE" '
            /^#/ || /^$/ { next }
            NF>=3 && $1==fw && $2 ~ /^\// && $3 ~ /^[0-9a-f]+$/ && length($3)==32 { printf "%s\t%s\t\n", $2, $3 }
        ' "$extra_catalog" || exit 1
    fi
)
mzd_restore_catalog_canonical() (
    tab=$(printf '\t')
    last_parent=''; last_canon=''
    while IFS="$tab" read -r target md5 lock; do
        [ -n "$target" ] || continue
        parent=${target%/*}; [ -n "$parent" ] || parent=/
        if [ "$parent" = "$last_parent" ]; then
            canon_parent=$last_canon
        else
            if [ -d "$parent" ] && canon_parent=$(readlink -f "$parent" 2>/dev/null) && [ -n "$canon_parent" ]; then
                :
            else
                canon_parent=$parent
            fi
            last_parent=$parent; last_canon=$canon_parent
        fi
        base=${target##*/}
        case "$canon_parent" in
            /) canon="/$base" ;;
            *) canon="${canon_parent%/}/$base" ;;
        esac
        printf '%s\t%s\t%s\n' "$canon" "$md5" "$lock"
    done < "$MZD_REPORT/catalog"
)
mzd_restore_hook_is_standard_gui() (
    hook=$1
    mzd_manifest_load "${hook%/*}/manifest.conf" || exit 1
    if [ "$TYPE" = gui-extension ] && grep -q 'mzd_gui_reset' "$hook"; then
        printf 'gui\n'; exit 0
    fi
    if [ -n "${COMPONENTS:-}" ] && [ -n "${GUI_API:-}" ] && grep -q 'mzd_bundle_reset_main' "$hook"; then
        printf 'bundle\n'; exit 0
    fi
    exit 1
)
# Hooks use their own saved schema/configuration, never new USB defaults.
mzd_restore_run_hook() (
    hook=$1; action=$2
    unset MZD_SETTINGS_FILE
    config="${hook%/tweaks/*}/settings.conf"
    if [ -f "$config" ] || [ -L "$config" ]; then
        . "${hook%/tweaks/*}/lib/settings.sh" || exit 1
        mzd_settings_check "${hook%/*}/manifest.conf" "$config" || exit 1
        MZD_SETTINGS_FILE=$config; export MZD_SETTINGS_FILE
    fi
    case "$action" in
        check|prepare|finish) MZD_PACKAGE_STATE=restoring; export MZD_PACKAGE_STATE ;;
    esac
    sh "$hook" "$action"
    hook_rc=$?
    if [ "$hook_rc" = 1 ]; then
        pkg_store=${MZD_PACKAGE_STORE:-/tmp/mnt/data_persist/mzd-tweaks/installed}
        case "$hook" in
            "$pkg_store"/*/package/tweaks/*/reset.sh)
                if kind=$(mzd_restore_hook_is_standard_gui "$hook" 2>/dev/null); then
                    printf 'Retrying saved %s reset hook (%s) with current verified reset helper: %s\n' "$kind" "$action" "$hook"
                    MZD_PACKAGE_STATE=restoring; export MZD_PACKAGE_STATE
                    (
                        HERE=${hook%/*}
                        if [ "$kind" = gui ]; then
                            . "$ROOT/lib/gui-extension.sh" || exit 1
                            mzd_gui_reset "$action"
                        else
                            . "$ROOT/lib/bundle.sh" || exit 1
                            mzd_bundle_reset_main "$action"
                        fi
                    )
                    hook_rc=$?
                fi
                ;;
        esac
    fi
    if [ "$hook_rc" != 0 ]; then
        printf 'Reset hook failed (%s, exit %s): %s\n' "$action" "$hook_rc" "$hook" >&2
    fi
    exit "$hook_rc"
)
mzd_restore_cleanup_orphan_gui() (
    pkg_store=${MZD_PACKAGE_STORE:-/tmp/mnt/data_persist/mzd-tweaks/installed}
    if [ -d "$pkg_store" ]; then
        for entry in "$pkg_store"/*; do
            [ -d "$entry" ] || continue
            mzd_manifest_load "$entry/package/tweaks/${entry##*/}/manifest.conf" || exit 1
            if [ "$TYPE" = gui-extension ] || [ -n "${GUI_API:-}" ]; then exit 0; fi
        done
    fi
    . "$ROOT/lib/gui-extension.sh" && . "$ROOT/lib/gui-services.sh" || exit 1
    [ -e "$MZD_GUI_PROVIDER" ] || [ -L "$MZD_GUI_PROVIDER" ] || exit 0
    # A provider below the data_persist layout (GUI API 5, MZD Tweaks 2.0.0) kept its runtime,
    # modules, registry and services in /data/integration and started the services from there.
    # A Factory Reset may have wiped those files while stage_wifi.sh still has its block.
    old_layout=0
    if mzd_gui_use_legacy_layout; then old_layout=1; fi
    mzd_gui_locations remove && mzd_gui_support remove && mzd_gui_services_preflight remove || exit 1
    if [ -d "$MZD_GUI_MODULES" ]; then
        for path in "$MZD_GUI_MODULES"/* "$MZD_GUI_MODULES"/.[!.]* "$MZD_GUI_MODULES"/..?*; do
            [ -e "$path" ] || [ -L "$path" ] || continue
            mzd_gui_error 'Unregistered GUI directory; nothing deleted.'
        done
    fi
    mzd_system_lock /tmp/mzd-gui-extension.lock || exit 1
    if [ -s "$MZD_GUI_SERVICES" ] || [ -e "$MZD_GUI_STARTUP" ]; then
        mzd_system_lock /tmp/mzd-stage_wifi-tweak.lock || exit 1
    fi
    for data_parent in "$MZD_GUI_INTEGRATION" "$MZD_GUI_DATA"; do
        while [ ! -e "$data_parent" ] && [ ! -L "$data_parent" ]; do data_parent=$(dirname "$data_parent"); done
        data_mp=$(mzd_restore_mount_for "$data_parent") || exit 1
        mzd_system_remount_rw "$data_mp" || exit 1
    done
    provider_mp=$(mzd_restore_mount_for "$MZD_GUI_PROVIDER") || exit 1
    mzd_system_remount_rw "$provider_mp" || exit 1
    GUI_TX="$MZD_REPORT/reset-hooks/orphan-gui-support"
    mkdir -p "$GUI_TX/before" || exit 1
    : > "$GUI_TX/changed"
    [ ! -d "$MZD_GUI_MODULES" ] || : > "$GUI_TX/had-modules-root"
    [ ! -d "$MZD_GUI_DATA" ] || : > "$GUI_TX/had-gui-data"
    for key in provider runtime hook registry services startup recovery; do
        path=$(mzd_gui_target "$key") || exit 1
        if [ -e "$path" ]; then
            cp -a "$path" "$GUI_TX/before/$key" || exit 1
            if [ -d "$path" ]; then diff -r "$path" "$GUI_TX/before/$key" >/dev/null || exit 1
            else cmp -s "$path" "$GUI_TX/before/$key" || exit 1; fi
        fi
    done
    trap 'rc=$?; trap - 0; if [ "$rc" != 0 ]; then mzd_gui_rollback "$GUI_TX" || rc=2; fi; exit "$rc"' 0
    mzd_gui_services_stop || exit 1
    mzd_gui_startup_write 0 || exit 1
    mzd_gui_recovery_write 0 || exit 1
    owned_root=0
    if [ -f "$MZD_GUI_PROVIDER/format" ] && mzd_line_is modules-root-owned "$MZD_GUI_PROVIDER/format"; then owned_root=1; fi
    for key in hook registry services runtime provider; do mzd_gui_remove "$key" || exit 1; done
    if [ "$owned_root" = 1 ] && [ -d "$MZD_GUI_MODULES" ]; then rmdir "$MZD_GUI_MODULES" || exit 1; fi
    # The old layout's data folder is the stock /data/integration: keep it.
    [ "$old_layout" = 1 ] || rmdir "$MZD_GUI_DATA" 2>/dev/null || :
    pkg_mount=${MZD_PACKAGE_MOUNT:-/tmp/mnt/data_persist}
    if [ "$pkg_store" = "$pkg_mount/mzd-tweaks/installed" ] && [ -d "$pkg_store" ] && [ ! -L "$pkg_store" ]; then
        rmdir "$pkg_store" 2>/dev/null || :
    fi
    rmdir "$pkg_mount/mzd-tweaks" 2>/dev/null || :
    sync
)
mzd_restore_hooks() (
    while IFS= read -r manifest; do
        # Hooks of tweaks that are only on the USB check targets the installation
        # does not own; outside scope "all" those targets are not restored.
        if [ "${RESTORE_SCOPE:-all}" != all ]; then
            case "$manifest" in "$MZD_PACKAGE_STORE"/*) ;; *) continue ;; esac
        fi
        mzd_manifest_load "$manifest" || exit 1
        mzd_firmware_contains "$FIRMWARE" "$RESTORE_FIRMWARE" || continue
        [ -n "$RESET_ENTRYPOINT" ] || continue
        hook="${manifest%/*}/$RESET_ENTRYPOINT"
        [ -f "$hook" ] && [ ! -L "$hook" ] || exit 1
        printf '%s\n' "$hook"
    done < "$MZD_REPORT/manifests"
)
mzd_restore_mount_for() {
    awk -v path="$1" '
        $3!="rootfs" && ($2=="/" || path==$2 || index(path,$2 "/")==1) {
            if(length($2)>length(best))best=$2
        } END {if(best=="")exit 1; print best}
    ' /proc/mounts
}
# Publish whole files by same-directory rename, retaining current or OEM metadata.
mzd_restore_write() (
    target=$1; data=$2; backup_meta=${3:-}; preserve_mode=${4:-}; temp="$1.mzd-restore-$$"
    [ ! -e "$temp" ] && [ ! -L "$temp" ] || exit 1
    printf '%s\n' "$temp" > "$MZD_REPORT/temp.path" || exit 1
    metadata=$target
    if [ "$preserve_mode" = preserve-mtime ] && [ -n "$backup_meta" ] && [ -f "$backup_meta" ] && [ ! -L "$backup_meta" ]; then
        case "$backup_meta" in
            *.org) metadata=$backup_meta ;;
            *) [ -e "$metadata" ] || metadata=$backup_meta ;;
        esac
    else
        [ -e "$metadata" ] || metadata=$backup_meta
    fi
    [ -n "$metadata" ] && [ -f "$metadata" ] && [ ! -L "$metadata" ] || exit 1
    cp -a "$metadata" "$temp" && cat "$data" > "$temp" && cmp -s "$temp" "$data" || exit 1
    if [ "$preserve_mode" = preserve-mtime ] && [ -n "$backup_meta" ] && [ -f "$backup_meta" ] && [ ! -L "$backup_meta" ]; then
        touch -r "$backup_meta" "$temp" || exit 1
    fi
    sync
    mv -f "$temp" "$target" && sync && cmp -s "$target" "$data" || exit 1
    rm -f "$MZD_REPORT/temp.path"
)
# Create a new file by same-directory rename, refusing to overwrite an existing target.
mzd_restore_create() (
    target=$1; data=$2; mode=${3:-644}; temp="$1.mzd-restore-$$"
    [ ! -e "$target" ] && [ ! -L "$target" ] || exit 1
    [ ! -e "$temp" ] && [ ! -L "$temp" ] || exit 1
    [ -f "$data" ] && [ ! -L "$data" ] || exit 1
    printf '%s\n' "$temp" > "$MZD_REPORT/temp.path" || exit 1
    cat "$data" > "$temp" && chmod "$mode" "$temp" && cmp -s "$temp" "$data" || exit 1
    sync
    mv -f "$temp" "$target" && sync && cmp -s "$target" "$data" || exit 1
    rm -f "$MZD_REPORT/temp.path"
)
mzd_restore_before_matches() {
    if [ -f "$1/before.absent" ]; then
        [ ! -e "$2" ] && [ ! -L "$2" ]
    else
        [ "$(mzd_hash "$1/before.data")" = "$(cat "$1/before.hash")" ] && cmp -s "$2" "$1/before.data"
    fi
}
# True when target equals the archived before.data minus exactly one adjacent
# marker/command pair; every other byte stays verified.
mzd_restore_exact_block_removed() (
    folder=$1; target=$2; marker=$3; command=$4
    awk -v marker="$marker" -v command="$command" '
        $0==marker {
            markers++
            if (getline <= 0 || $0!=command) exit 1
            pairs++; next
        }
        $0==command {exit 1}
        {print}
        END {if(markers!=1 || pairs!=1)exit 1}
    ' "$folder/before.data" > "$folder/without-gui.data" || exit 1
    # awk must not silently repair a missing final newline.
    block_bytes=$(printf '%s\n' "$marker" "$command" | wc -c)
    [ "$(( $(wc -c < "$folder/before.data") - $(wc -c < "$folder/without-gui.data") ))" = "$block_bytes" ] &&
        cmp -s "$target" "$folder/without-gui.data"
)
# Saved GUI reset hooks remove their startup or Factory Reset recovery block during
# prepare. Accept only that exact deletion; every other byte and the OEM backup stay verified.
# Saved GUI API 5 hooks started the services from /data/integration/mzd-gui-runtime.
mzd_restore_gui_block_removed() (
    folder=$1; target=$2
    [ -f "$target" ] && [ ! -L "$target" ] &&
        [ -f "$folder/before.data" ] &&
        [ "$(mzd_hash "$folder/before.data")" = "$(cat "$folder/before.hash")" ] || exit 1
    case "$target" in
        /jci/scripts/stage_wifi.sh)
            mzd_restore_exact_block_removed "$folder" "$target" '# MZD shared GUI services' \
                'sh /data_persist/mzd-tweaks/gui/runtime/service/supervisor.sh boot >/dev/null 2>&1 &' ||
            mzd_restore_exact_block_removed "$folder" "$target" '# MZD shared GUI services' \
                'sh /data/integration/mzd-gui-runtime/service/supervisor.sh boot >/dev/null 2>&1 &' ;;
        /jci/scripts/start_normal_mode.sh)
            mzd_restore_exact_block_removed "$folder" "$target" '# MZD GUI Factory Reset recovery' \
                '(i=0; while [ ! -f /data_persist/mzd-tweaks/gui/runtime/recover.sh ] && [ "$i" -lt 50 ]; do usleep 200000; i=$((i+1)); done; sh /data_persist/mzd-tweaks/gui/runtime/recover.sh) >/dev/null 2>&1' ;;
        *) exit 1 ;;
    esac
)
mzd_restore_extract_preloads() (
    [ -f "$1" ] && [ ! -L "$1" ] || exit 0
    awk -f "$ROOT/lib/restore-preload.awk" "$1"
)
mzd_restore_shim_dir_safe() (
    dir=$1
    case "$dir" in /*) ;; *) exit 1 ;; esac
    case "$dir" in
        *"$(printf '\t')"*|*'
'*|*/../*|*/..|..) exit 1 ;;
    esac
    [ -d "$dir" ] && [ ! -L "$dir" ] || exit 1
    # Never delete a mount point.
    awk -v d="$dir" '$3!="rootfs" && $2==d {found=1} END {exit !found}' /proc/mounts && exit 1
    # Must live on one of the scanned internal Linux mounts.
    mp=$(mzd_restore_mount_for "$dir") || exit 1
    mzd_line_is "$mp" "$MZD_REPORT/scan-mounts" || exit 1
    # Never delete the package store, any ancestor of it, or anything inside it.
    pkg_store=${MZD_PACKAGE_STORE:-/tmp/mnt/data_persist/mzd-tweaks/installed}
    case "$pkg_store/" in "$dir/"*) exit 1 ;; esac
    case "$dir/" in "$pkg_store/"*) exit 1 ;; esac
    # Never delete root, stock CMU system directories, or mzd-tweaks shared directories.
    case "$dir" in
        /|/bin|/sbin|/lib|/lib/*|/usr|/usr/*|/etc|/etc/*|\
        */jci|*/jci/lib|*/jci/lib/*|*/jci/sm|*/jci/mmui|*/jci/mmui/*|*/jci/settings|*/jci/settings/*|\
        */jci/gui|*/jci/gui/*|*/jci/scripts|*/jci/opera|*/jci/opera/*|*/jci/resources|\
        */jci/nativegui|*/jci/nativegui/*|*/jci/bds|*/jci/carplay|*/jci/system|\
        */jci/fonts|*/jci/fonts/*|*/jci/tools|*/jci/bin|\
        /var|/var/*|/tmp|/tmp/mnt|/mnt|/dev|/proc|/sys|\
        */dev|*/dev/*|*/log|*/storage|*/storage/*|*/integration|*/integration/*|\
        */mzd-tweaks|*/mzd-tweaks/shims|*/mzd-tweaks/installed|*/mzd-tweaks/installed/*|\
        */mzd-tweaks/gui-provider|*/mzd-tweaks/gui-data|*/mzd-tweaks/config-owners|\
        */mzd-tweaks/gui|*/mzd-tweaks/gui/*)
            exit 1 ;;
    esac
    exit 0
)
# Known OEM hashes of a canonical target, comma-separated; empty when uncatalogued.
mzd_restore_known_hashes() {
    awk -F "$(printf '\t')" -v path="$1" '$1==path {if(out!="")out=out "," $2; else out=$2} END {print out}' "$MZD_REPORT/catalog.canon"
}
# Files patched by saved MZD Tweaks installations (patch rows of their paths.tsv).
mzd_restore_owned_targets() (
    tab=$(printf '\t')
    : > "$MZD_REPORT/owned-targets.raw" || exit 1
    for entry in "$MZD_PACKAGE_STORE"/*; do
        [ -e "$entry" ] || [ -L "$entry" ] || continue
        [ -f "$entry/paths.tsv" ] && [ ! -L "$entry/paths.tsv" ] || exit 1
        awk -F "$tab" '$1=="patch" {print $2}' "$entry/paths.tsv" >> "$MZD_REPORT/owned-targets.raw" || exit 1
    done
    sort -u "$MZD_REPORT/owned-targets.raw"
)
# True when every listed file exists and matches a catalogued OEM hash.
mzd_restore_files_stock() (
    for target in "$@"; do
        [ -f "$target" ] && [ ! -L "$target" ] || exit 1
        canon=$(mzd_restore_canonical_path "$target") || exit 1
        known=$(mzd_restore_known_hashes "$canon") || exit 1
        [ -n "$known" ] && mzd_hash_matches "$(mzd_hash "$target")" "$known" || exit 1
    done
)
# True when copy holds exactly the entries of orig: same names, same link targets
# (also of broken links), directories as directories and byte-identical files.
mzd_restore_verify_tree() (
    orig=$1; copy=$2
    [ -d "$orig" ] && [ ! -L "$orig" ] && [ -d "$copy" ] && [ ! -L "$copy" ] || exit 1
    list=$(mktemp -d /tmp/mzd-tree-verify.XXXXXX) || exit 1
    trap 'rm -rf "$list"' 0
    (cd "$orig" && find . -print) > "$list/orig.raw" && LC_ALL=C sort "$list/orig.raw" > "$list/orig" || exit 1
    (cd "$copy" && find . -print) > "$list/copy.raw" && LC_ALL=C sort "$list/copy.raw" > "$list/copy" || exit 1
    cmp -s "$list/orig" "$list/copy" || exit 1
    while IFS= read -r rel; do
        [ "$rel" != . ] || continue
        o="$orig/${rel#./}"; c="$copy/${rel#./}"
        if [ -L "$o" ]; then
            [ -L "$c" ] && [ "$(readlink "$o")" = "$(readlink "$c")" ] || exit 1
        elif [ -d "$o" ]; then
            [ -d "$c" ] && [ ! -L "$c" ] || exit 1
        elif [ -f "$o" ]; then
            [ -f "$c" ] && [ ! -L "$c" ] && cmp -s "$o" "$c" || exit 1
        else
            exit 1
        fi
    done < "$list/orig"
)
# Copy a file or folder into folder/data, or folder/archive.tar when it holds links
# or names the USB filesystem cannot store. The copy is verified and flushed to the
# USB before success, so the caller may delete the original.
mzd_restore_archive() (
    path=$1; folder=$2
    if [ -d "$path" ] && [ -n "$(find "$path" \( -type l -o -name '*:*' \) -print 2>/dev/null)" ]; then
        parent=${path%/*}; [ -n "$parent" ] || parent=/
        base=${path##*/}
        tar -cf "$folder/archive.tar" -C "$parent" "$base" && [ -s "$folder/archive.tar" ] && sync || exit 1
        verify=$(mktemp -d /tmp/mzd-archive-verify.XXXXXX) || exit 1
        trap 'rm -rf "$verify"' 0
        # Read the archive back from the USB and compare every entry with the original.
        tar -tf "$folder/archive.tar" >/dev/null &&
            tar -xf "$folder/archive.tar" -C "$verify" &&
            mzd_restore_verify_tree "$path" "$verify/$base" || exit 1
    elif [ -d "$path" ]; then
        cp -R "$path" "$folder/data" && diff -qr "$path" "$folder/data" >/dev/null && sync || exit 1
    else
        cp "$path" "$folder/data" && cmp -s "$path" "$folder/data" && sync || exit 1
    fi
)
mzd_restore_known_gui_hook() (
    [ -f "$1" ] && [ ! -L "$1" ] || exit 1
    ! cmp -s "$1" "$ROOT/lib/gui-runtime/boot.js" || exit 0
    hash=$(mzd_hash "$1")
    for known in $MZD_RESTORE_GUI_HOOK_MD5; do [ "$hash" != "$known" ] || exit 0; done
    exit 1
)
# kind<TAB>path of existing leftovers: "upstream" installer folders (scope all) and
# "mzd" items of MZD Tweaks. Deletion is decided at the end of the run.
mzd_restore_leftover_candidates() (
    pkg_mount=${MZD_PACKAGE_MOUNT:-/tmp/mnt/data_persist}
    if [ "$RESTORE_SCOPE" = all ]; then
        for name in $MZD_RESTORE_UPSTREAM_DIRS; do
            dir="$pkg_mount/$name"
            [ -d "$dir" ] && [ ! -L "$dir" ] || continue
            dir=$(readlink -f "$dir") || continue
            # A referenced folder is already handled as a shim directory.
            ! mzd_line_is "$dir" "$MZD_REPORT/shim-dirs" || continue
            printf 'upstream\t%s\n' "$dir"
        done
    fi
    for item in $MZD_RESTORE_LEGACY_GUI_ITEMS developer_mode_GuiConfig.js; do
        path="$MZD_RESTORE_LEGACY_INTEGRATION/$item"
        [ -e "$path" ] || [ -L "$path" ] || continue
        printf 'mzd\t%s\n' "$path"
    done
    if [ -e "$MZD_RESTORE_LEGACY_RESOURCES" ] || [ -L "$MZD_RESTORE_LEGACY_RESOURCES" ]; then
        printf 'mzd\t%s\n' "$MZD_RESTORE_LEGACY_RESOURCES"
    fi
    # Orphaned payloads in data_persist/mzd-tweaks. The package store, mutable user
    # data (data, gui-data) and retained settings (config-owners) are never leftovers.
    root="$pkg_mount/mzd-tweaks"
    [ -d "$root" ] && [ ! -L "$root" ] || exit 0
    root=$(readlink -f "$root") || exit 0
    for path in "$root"/* "$root"/.[!.]* "$root"/..?* "$root"/shims/* "$root"/shims/.[!.]* "$root"/shims/..?*; do
        [ -e "$path" ] || [ -L "$path" ] || continue
        case "$path" in
            "$root"/installed|"$root"/data|"$root"/gui-data|"$root"/config-owners|"$root"/shims) continue ;;
            "$root"/restore-pending.tsv|"$root"/restore-pending.tsv.next) continue ;;
        esac
        printf 'mzd\t%s\n' "$path"
    done
)
# True when a retained setting (config-owners record) lies in or at this path.
mzd_restore_holds_retained() (
    path=$1; tab=$(printf '\t')
    for owner_file in "${MZD_PACKAGE_MOUNT:-/tmp/mnt/data_persist}/mzd-tweaks/config-owners"/*.tsv; do
        [ -f "$owner_file" ] || continue
        while IFS="$tab" read -r ckey ckind ctarget csource; do
            [ -n "$ctarget" ] || continue
            # An unreadable record keeps everything.
            ccanon=$(mzd_restore_canonical_path "$ctarget") || exit 0
            case "$ccanon/" in "$path/"*) exit 0 ;; esac
        done < "$owner_file"
    done
    exit 1
)
mzd_restore_leftover_safe() (
    path=$1
    case "$path" in /*) ;; *) exit 1 ;; esac
    case "$path" in *"$(printf '\t')"*|*'
'*|*/../*|*/..) exit 1 ;; esac
    [ -e "$path" ] && [ ! -L "$path" ] || exit 1
    awk -v d="$path" '$3!="rootfs" && $2==d {found=1} END {exit !found}' /proc/mounts && exit 1
    mp=$(mzd_restore_mount_for "$path") || exit 1
    mzd_line_is "$mp" "$MZD_REPORT/scan-mounts"
)
# Items of an older MZD Tweaks version that the startup system check reports.
mzd_restore_is_legacy_item() (
    [ "$1" != "$MZD_RESTORE_LEGACY_RESOURCES" ] || exit 0
    for item in $MZD_RESTORE_LEGACY_GUI_ITEMS; do
        [ "$1" != "$MZD_RESTORE_LEGACY_INTEGRATION/$item" ] || exit 0
    done
    exit 1
)
# Count a kept legacy item; the run then ends as incomplete instead of completed.
mzd_restore_keep_legacy() {
    mzd_restore_is_legacy_item "$1" || return 0
    RESTORE_LEGACY_KEPT=$((RESTORE_LEGACY_KEPT+1))
    [ -n "$RESTORE_LEGACY_REASON" ] || RESTORE_LEGACY_REASON=$2
}
# Remove leftovers only when no saved installation can own them and stock boot
# files cannot load or start anything from them. Archived on USB first.
mzd_restore_leftovers() {
    RESTORE_LEFTOVERS=0; tab=$(printf '\t')
    RESTORE_LEGACY_KEPT=0; RESTORE_LEGACY_REASON=''; RESTORE_UNMATCHED_GATES=''
    [ -s "$MZD_REPORT/leftover-candidates" ] || return 0
    for entry in "$MZD_PACKAGE_STORE"/*; do
        [ -e "$entry" ] || [ -L "$entry" ] || continue
        printf 'Keeping leftover folders: a saved MZD Tweaks installation remains.\n'
        while IFS="$tab" read -r kind path; do
            [ -n "$path" ] || continue
            [ -e "$path" ] || [ -L "$path" ] || continue
            mzd_restore_keep_legacy "$path" 'a saved MZD Tweaks installation remains'
        done < "$MZD_REPORT/leftover-candidates"
        return 0
    done
    sm_stock=0; boot_stock=0
    if mzd_restore_files_stock $MZD_RESTORE_SM_CONFIGS; then
        sm_stock=1
        ! mzd_restore_files_stock $MZD_RESTORE_BOOT_SCRIPTS || boot_stock=1
    fi
    if [ "$boot_stock" != 1 ]; then
        for gate in $MZD_RESTORE_SM_CONFIGS $MZD_RESTORE_BOOT_SCRIPTS; do
            mzd_restore_files_stock "$gate" || RESTORE_UNMATCHED_GATES="${RESTORE_UNMATCHED_GATES:+$RESTORE_UNMATCHED_GATES, }$gate"
        done
    fi
    mkdir -p "$MZD_REPORT/leftovers" || exit 1
    while IFS="$tab" read -r kind path; do
        [ -n "$path" ] || continue
        # Orphaned GUI support cleanup may already have removed it.
        [ -e "$path" ] || [ -L "$path" ] || continue
        if ! mzd_restore_leftover_safe "$path"; then
            printf 'Keeping leftover that is a link, a mount point or not on internal storage: %s\n' "$path"
            mzd_restore_keep_legacy "$path" 'it is a link, a mount point or not on internal storage'
            continue
        fi
        if [ "$kind" = upstream ]; then
            if [ "$sm_stock" != 1 ]; then
                printf 'Keeping upstream folder: sm.conf or sm_WCP.conf is not stock: %s\n' "$path"
                continue
            fi
            if mzd_line_is "$path" "$MZD_REPORT/still-referenced-shim-dirs"; then
                printf 'Keeping upstream folder still referenced by an SM config: %s\n' "$path"
                continue
            fi
            if [ -z "$(find "$path" -type f \( -name 'libpatch-*.so' -o -name 'fuel_ending_mmui.so' \) -print 2>/dev/null)" ]; then
                printf 'Keeping folder without a known upstream library: %s\n' "$path"
                continue
            fi
        elif [ "${path##*/}" = developer_mode_GuiConfig.js ]; then
            if ! mzd_restore_known_gui_hook "$path"; then
                printf 'Keeping Opera developer hook that MZD Tweaks did not install: %s\n' "$path"
                continue
            fi
        elif [ "$boot_stock" != 1 ]; then
            printf 'Keeping leftover: sm.conf, sm_WCP.conf, stage_wifi.sh or start_normal_mode.sh is not stock: %s\n' "$path"
            mzd_restore_keep_legacy "$path" 'system files that could still start them are not stock'
            continue
        elif mzd_restore_holds_retained "$path"; then
            printf 'Keeping retained settings: %s\n' "$path"
            mzd_restore_keep_legacy "$path" 'they hold retained settings'
            continue
        fi
        RESTORE_LEFTOVERS=$((RESTORE_LEFTOVERS+1))
        lfolder="$MZD_REPORT/leftovers/$RESTORE_LEFTOVERS"
        mkdir "$lfolder" && printf '%s\n' "$path" > "$lfolder/path" || exit 1
        mzd_restore_archive "$path" "$lfolder" || mzd_fail "Files restored, but a leftover could not be archived: $path; rerun Restore System."
        mount_point=$(mzd_restore_mount_for "$path") || mzd_fail 'Cannot identify leftover mount.'
        mzd_system_remount_rw "$mount_point" || exit 1
        rm -rf "$path" && [ ! -e "$path" ] && [ ! -L "$path" ] || mzd_fail "Files restored, but a leftover could not be removed: $path; rerun Restore System."
        printf 'Removed leftover (archived): %s\n' "$path"
    done < "$MZD_REPORT/leftover-candidates"
    pkg_mount=${MZD_PACKAGE_MOUNT:-/tmp/mnt/data_persist}
    for directory in "$pkg_mount/mzd-tweaks/shims" "$pkg_mount/mzd-tweaks"; do
        [ -d "$directory" ] && [ ! -L "$directory" ] || continue
        rmdir "$directory" 2>/dev/null || :
    done
    sync
}
# Archive the mutable app data of a saved GUI service tweak that declares no
# config: its saved uninstaller deletes that data. Verified and synced first.
mzd_restore_gui_archive_data() (
    id=$1; data=$2
    [ -e "$data" ] || [ -L "$data" ] || exit 0
    [ -d "$data" ] && [ ! -L "$data" ] || mzd_fail "App data of $id is not a directory: $data. Nothing was changed for $id."
    size=$(du -sk "$data" | awk 'NR==1 {printf "%.0f",$1}')
    case "$size" in ''|*[!0-9]*) mzd_fail "Cannot estimate the size of the app data of $id." ;; esac
    available=$(df -Pk "$MZD_USB" | awk 'NR==2{print $4}')
    case "$available" in ''|*[!0-9]*) mzd_fail 'Cannot read USB free space.' ;; esac
    [ "$available" -ge "$((size+16384))" ] || mzd_fail "Not enough USB space to archive the app data of $id. $id was not uninstalled."
    folder="$MZD_REPORT/gui-data/$id"
    mkdir -p "$folder" && printf '%s\n' "$data" > "$folder/path" || exit 1
    mzd_restore_archive "$data" "$folder" || mzd_fail "App data of $id could not be archived on the USB. $id was not uninstalled."
    printf 'Archived app data of %s: %s\n' "$id" "$folder"
)
# Scope "gui": run the saved uninstaller of every installation with an in-car app
# or menu, dependents first. A normal uninstall keeps other tweaks' changes in
# shared files such as sm.conf, which a whole-file restore cannot. Declared app
# data and settings are kept for a reinstall; shared GUI support left without
# any saved GUI installation (an orphaned older provider) is removed afterwards.
mzd_restore_gui_run() {
    RESTORE_FIRMWARE=$(mzd_detect_firmware) || mzd_fail 'Cannot detect the active firmware version.'
    mzd_firmware_contains "$FIRMWARE" "$RESTORE_FIRMWARE" || mzd_fail "This tweak requires firmware $FIRMWARE."
    . "$ROOT/lib/packages.sh" || exit 1
    gui_provider=$(. "$ROOT/lib/gui-extension.sh" && printf '%s\n' "$MZD_GUI_PROVIDER") || exit 1
    gui_user_data=$(. "$ROOT/lib/gui-extension.sh" && . "$ROOT/lib/gui-services.sh" && printf '%s\n' "$MZD_GUI_USER_DATA") || exit 1
    order=$(mzd_package_removal_order) || mzd_fail 'Saved package catalog cannot be verified.'
    gui_ids=''; gui_names=''; gui_total=0
    for id in $order; do
        mzd_manifest_load "$MZD_PACKAGE_STORE/$id/package/tweaks/$id/manifest.conf" || mzd_fail "Saved installation cannot be read: $id"
        [ "$TYPE" = gui-extension ] || [ -n "${GUI_API:-}" ] || continue
        gui_ids="$gui_ids $id"; gui_names="${gui_names:+$gui_names, }$NAME"; gui_total=$((gui_total+1))
    done
    mzd_manifest_load "$HERE/manifest.conf" || exit 1
    if [ "$gui_total" = 0 ] && [ ! -e "$gui_provider" ] && [ ! -L "$gui_provider" ]; then
        MZD_SUCCESS='No MZD Tweaks with an in-car app or menu are installed. Nothing was changed.'
        return 0
    fi
    removed=''; gui_index=0
    for id in $gui_ids; do
        mzd_manifest_load "$MZD_PACKAGE_STORE/$id/package/tweaks/$id/manifest.conf" || mzd_fail "Saved installation cannot be read: $id"
        mzd_export_progress "$((gui_index+1))" "$gui_total" "Uninstalling $NAME"
        if [ -n "${CONFIGS:-}" ]; then
            printf 'Uninstalling %s with its saved uninstaller, keeping its app data and settings.\n' "$id"
            sh "$ROOT/installer.sh" action "$id" uninstall --preserve-config; code=$?
        else
            if [ -n "${GUI_SERVICE:-}" ]; then
                mzd_restore_gui_archive_data "$id" "$gui_user_data/$id" || exit 1
            fi
            printf 'Uninstalling %s with its saved uninstaller.\n' "$id"
            sh "$ROOT/installer.sh" action "$id" uninstall; code=$?
        fi
        case "$code" in
            0) ;;
            2) mzd_fatal "Uninstall of $id did not complete. Do NOT reboot; check reports/$id on this USB." ;;
            *) mzd_fail "Could not uninstall $id.${removed:+ Already uninstalled: $removed.} Choose 'All MZD Tweaks' to reset every MZD Tweak instead." ;;
        esac
        gui_index=$((gui_index+1)); removed="${removed:+$removed, }$id"
    done
    mzd_manifest_load "$HERE/manifest.conf" || exit 1
    orphan_note=''
    if [ -e "$gui_provider" ] || [ -L "$gui_provider" ]; then
        mzd_export_progress "$gui_total" "$gui_total" 'Removing orphaned shared GUI support'
        printf 'Removing shared GUI support that no saved installation uses: %s\n' "$gui_provider"
        mzd_system_lock "$MZD_PACKAGE_LOCK" || exit 1
        mzd_restore_cleanup_orphan_gui; orphan_code=$?
        [ "$orphan_code" != 2 ] || mzd_fatal 'Orphaned shared GUI support cleanup is incomplete. Do NOT reboot; check the USB report.'
        [ "$orphan_code" = 0 ] || mzd_fail "Orphaned shared GUI support cannot be verified; nothing of it was deleted.${removed:+ Already uninstalled: $removed.} See the report on this USB."
        [ ! -e "$gui_provider" ] && [ ! -L "$gui_provider" ] || mzd_fail "Shared GUI support is still in use by a saved installation and was kept.${removed:+ Already uninstalled: $removed.}"
        orphan_note=' Removed orphaned shared GUI support (archived on this USB).'
        printf 'Removed orphaned shared GUI support.\n'
    fi
    mzd_export_progress "$gui_total" "$gui_total" 'Uninstall complete'
    if [ "$gui_total" = 0 ]; then
        MZD_SUCCESS="No MZD Tweaks with an in-car app or menu are installed.$orphan_note Other MZD Tweaks and other mods were not changed. Restart the CMU manually after closing the installer."
    else
        MZD_SUCCESS="Uninstalled $gui_total tweak(s) with an in-car app or menu: $gui_names. Declared app data and settings were kept; other app data was archived on this USB.$orphan_note Other MZD Tweaks and other mods were not changed. Restart the CMU manually after closing the installer."
    fi
}
mzd_restore_cleanup() (
    result=0
    if [ -f "$MZD_REPORT/temp.path" ]; then
        temp=$(cat "$MZD_REPORT/temp.path")
        rm -f "$temp" || result=1
    fi
    if [ "${RESTORE_COMMITTED:-0}" = 0 ] && [ -f "$MZD_REPORT/changed" ]; then
        awk '{item[NR]=$0} END {for(i=NR;i>0;i--)print item[i]}' "$MZD_REPORT/changed" > "$MZD_REPORT/rollback-order" || result=1
        while IFS= read -r index; do
            folder="$MZD_REPORT/files/$index"; target=$(cat "$folder/target.path") || { result=1; continue; }
            mzd_restore_before_matches "$folder" "$target" && continue
            # Never overwrite an unexpected concurrent edit during rollback.
            if cmp -s "$target" "$folder/original.data"; then
                if [ -f "$folder/before.absent" ]; then
                    rm -f "$target" && [ ! -e "$target" ] || result=1
                else
                    if [ "$(mzd_hash "$folder/before.data")" = "$(cat "$folder/before.hash")" ]; then
                        mzd_restore_write "$target" "$folder/before.data" || result=1
                    else
                        printf 'USB rollback archive changed: %s. Do NOT reboot.\n' "$target" >&4
                        result=1
                    fi
                fi
            else
                printf 'Rollback target changed unexpectedly: %s. Do NOT reboot.\n' "$target" >&4
                result=1
            fi
        done < "$MZD_REPORT/rollback-order"
        printf 'Restore did not commit; file changes were rolled back where verifiable. Managed services may remain stopped. Original backups were retained.\n' >&4
    fi
    if [ -f "$MZD_REPORT/temp.path" ]; then
        temp=$(cat "$MZD_REPORT/temp.path")
        rm -f "$temp" || result=1
    fi
    if [ "${RESTORE_COMMITTED:-0}" = 1 ]; then
        mzd_system_cleanup allow-busy-remount || result=1
    else
        mzd_system_cleanup || result=1
    fi
    [ "$result" = 0 ] || printf 'Restore rollback or cleanup failed. Do NOT reboot. Check the USB report.\n' >&4
    exit "$result"
)
# Pending-cleanup journal: kind<TAB>path rows ("target" restored from target.org,
# "shim" LD_PRELOAD directory). Scope "tweaks" finds backups through saved
# installations; the journal keeps them findable after those are forgotten, until
# the verified backups are deleted.
mzd_restore_journal_path() {
    printf '%s/restore-pending.tsv\n' "${MZD_PACKAGE_STORE%/*}"
}
mzd_restore_journal_read() (
    journal=$(mzd_restore_journal_path)
    [ -e "$journal" ] || [ -L "$journal" ] || exit 0
    [ -f "$journal" ] && [ ! -L "$journal" ] || { printf 'Pending restore journal is not a regular file: %s\n' "$journal" >&2; exit 1; }
    awk -F "$(printf '\t')" '
        NF!=2 || ($1!="target" && $1!="shim") || $2 !~ /^\// || $2 ~ /(^|\/)\.\.(\/|$)/ {bad=1}
        {row[NR]=$0}
        END {if(bad)exit 1; for(i=1;i<=NR;i++)print row[i]}
    ' "$journal" || { printf 'Pending restore journal is corrupt: %s\n' "$journal" >&2; exit 1; }
)
mzd_restore_journal_write() (
    tab=$(printf '\t')
    journal=$(mzd_restore_journal_path)
    parent=${journal%/*}
    existing=$parent
    while [ ! -e "$existing" ] && [ ! -L "$existing" ]; do
        existing=${existing%/*}; [ -n "$existing" ] || existing=/
    done
    [ -d "$existing" ] && [ ! -L "$existing" ] || exit 1
    mp=$(mzd_restore_mount_for "$existing") || exit 1
    # Only internal storage can hold it. Without it a rerun could not find the backups
    # once the installations are forgotten, so this is a failure, never a skipped write.
    mzd_line_is "$mp" "$MZD_REPORT/scan-mounts" || { printf 'Pending restore journal is not on internal storage: %s\n' "$journal" >&2; exit 1; }
    mzd_restore_journal_read > "$MZD_REPORT/journal.rows" || exit 1
    while IFS="$tab" read -r index target backup; do
        case "$backup" in *.org) printf 'target\t%s\n' "$target" >> "$MZD_REPORT/journal.rows" || exit 1 ;; esac
    done < "$MZD_REPORT/selected.tsv"
    while IFS= read -r shim_dir; do
        [ -z "$shim_dir" ] || printf 'shim\t%s\n' "$shim_dir" >> "$MZD_REPORT/journal.rows" || exit 1
    done < "$MZD_REPORT/shim-dirs"
    awk '!seen[$0]++' "$MZD_REPORT/journal.rows" > "$MZD_REPORT/journal.next" || exit 1
    mzd_system_remount_rw "$mp" || exit 1
    mkdir -p "$parent" && [ -d "$parent" ] && [ ! -L "$parent" ] || exit 1
    [ ! -L "$journal" ] && [ ! -L "$journal.next" ] || exit 1
    cat "$MZD_REPORT/journal.next" > "$journal.next" && cmp -s "$MZD_REPORT/journal.next" "$journal.next" && sync &&
        mv -f "$journal.next" "$journal" && sync && cmp -s "$MZD_REPORT/journal.next" "$journal" || exit 1
)
# At the end of a run keep only rows whose cleanup is still pending: a target whose .org
# backup remains, or a shim directory that still exists (skipped, protected or still
# referenced by an SM config). Without such rows the journal is removed.
mzd_restore_journal_settle() (
    tab=$(printf '\t')
    journal=$(mzd_restore_journal_path)
    mzd_restore_journal_read > "$MZD_REPORT/journal.final" || exit 1
    : > "$MZD_REPORT/journal.pending" || exit 1
    while IFS="$tab" read -r kind path; do
        case "$kind" in
            target) [ -e "$path.org" ] || [ -L "$path.org" ] || continue ;;
            shim) [ -e "$path" ] || [ -L "$path" ] || continue ;;
            *) continue ;;
        esac
        printf '%s\t%s\n' "$kind" "$path" >> "$MZD_REPORT/journal.pending" || exit 1
    done < "$MZD_REPORT/journal.final"
    if [ ! -s "$MZD_REPORT/journal.pending" ]; then
        mzd_restore_journal_clear
        exit $?
    fi
    : > "$MZD_REPORT/journal.kept" || exit 1
    ! cmp -s "$MZD_REPORT/journal.pending" "$journal" || exit 0
    mp=$(mzd_restore_mount_for "${journal%/*}") || exit 1
    mzd_system_remount_rw "$mp" || exit 1
    [ ! -L "$journal" ] && [ ! -L "$journal.next" ] || exit 1
    cat "$MZD_REPORT/journal.pending" > "$journal.next" && cmp -s "$MZD_REPORT/journal.pending" "$journal.next" && sync &&
        mv -f "$journal.next" "$journal" && sync && cmp -s "$MZD_REPORT/journal.pending" "$journal"
)
mzd_restore_journal_clear() (
    journal=$(mzd_restore_journal_path)
    if [ ! -e "$journal" ] && [ ! -L "$journal" ] && [ ! -e "$journal.next" ] && [ ! -L "$journal.next" ]; then exit 0; fi
    mp=$(mzd_restore_mount_for "${journal%/*}") || exit 1
    mzd_system_remount_rw "$mp" || exit 1
    rm -f "$journal" "$journal.next" || exit 1
    [ ! -e "$journal" ] && [ ! -L "$journal" ] && [ ! -e "$journal.next" ] && [ ! -L "$journal.next" ] || exit 1
    pkg_mount=${MZD_PACKAGE_MOUNT:-/tmp/mnt/data_persist}
    [ "${journal%/*}" != "$pkg_mount/mzd-tweaks" ] || rmdir "${journal%/*}" 2>/dev/null || :
    sync
)
mzd_restore_discover_scoped() {
    suffix=$1; list=$2
    for target in $list; do
        candidate="${target}${suffix}"
        [ -e "$candidate" ] || [ -L "$candidate" ] || continue
        mp=$(mzd_restore_mount_for "$candidate" 2>/dev/null) || continue
        mzd_line_is "$mp" "$MZD_REPORT/scan-mounts" || continue
        case "$candidate" in
            *"
"*|*"	"*) printf '__INVALID_BACKUP_PATH__\n' >> "$MZD_REPORT/discovered" ;;
            *) printf '%s\n' "$candidate" >> "$MZD_REPORT/discovered" ;;
        esac
    done
}
mzd_restore_stage_group() {
    g_canon=$1; g_list=$2
    g_tab=$(printf '\t')
    g_known=$(awk -F "$g_tab" -v path="$g_canon" '$1==path {if(out!="")out=out "," $2; else out=$2} END {print out}' "$MZD_REPORT/catalog.canon")
    g_sel_target=''; g_sel_backup=''; g_first_target=''; g_first_backup=''
    while IFS="$g_tab" read -r g_rank g_target g_backup; do
        [ -n "$g_first_backup" ] || { g_first_target=$g_target; g_first_backup=$g_backup; }
        if [ -n "$g_known" ]; then
            if mzd_hash_matches "$(mzd_hash "$g_backup")" "$g_known"; then
                g_sel_target=$g_target; g_sel_backup=$g_backup
                break
            fi
        elif [ "$g_backup" != "$g_first_backup" ]; then
            cmp -s "$g_first_backup" "$g_backup" || mzd_fail "Multiple differing uncatalogued backups exist for $g_target; cannot determine original."
        fi
    done < "$g_list"
    if [ -n "$g_known" ]; then
        [ -n "$g_sel_backup" ] || mzd_fail "Backup does not match the known OEM original: $g_first_backup"
    else
        g_sel_target=$g_first_target; g_sel_backup=$g_first_backup
        printf 'Uncatalogued backup; OEM provenance cannot be verified: %s\n' "$g_sel_backup"
    fi
    group_index=$((group_index+1))
    printf '%s\t%s\t%s\n' "$group_index" "$g_sel_target" "$g_sel_backup" >> "$MZD_REPORT/selected.tsv" || exit 1
    cut -f3 "$g_list" > "$MZD_REPORT/target-backups/$group_index.list" || exit 1
    g_size_target=$g_sel_target; [ -e "$g_sel_target" ] || g_size_target=$g_sel_backup
    g_size=$(du -sk "$g_size_target" | awk 'NR==1 {printf "%.0f",$1}')
    case "$g_size" in ''|*[!0-9]*) mzd_fail 'Cannot estimate restore archive size.' ;; esac
    required=$((required+g_size))
    while IFS= read -r g_bfile; do
        g_bsize=$(du -sk "$g_bfile" | awk 'NR==1 {printf "%.0f",$1}')
        case "$g_bsize" in ''|*[!0-9]*) mzd_fail 'Cannot estimate restore archive size.' ;; esac
        required=$((required+g_bsize))
    done < "$MZD_REPORT/target-backups/$group_index.list"
}
# Progress of a full reset: <step> <current item> <items> <message>. The step
# tells how far the whole run is; the item count restarts in every step.
mzd_restore_progress() {
    mzd_export_progress "$2" "$3" "Step $1/8: $4"
}
mzd_restore_hook_progress() {
    hook_index=$((hook_index+1))
    hook_name=$(sed -n 's/^name=//p' "${2%/*}/manifest.conf" 2>/dev/null | head -n 1)
    mzd_restore_progress "$1" "$hook_index" "$hook_total" "$3 ${hook_name:-$(basename "${2%/*}")}"
}
mzd_restore_run() {
    RESTORE_SCOPE=${RESTORE_SCOPE:-all}
    case "$RESTORE_SCOPE" in tweaks|all) ;; *) mzd_fail "Unsupported restore scope: $RESTORE_SCOPE" ;; esac
    RESTORE_FIRMWARE=$(mzd_detect_firmware) || mzd_fail 'Cannot detect the active firmware version.'
    mzd_firmware_contains "$FIRMWARE" "$RESTORE_FIRMWARE" || mzd_fail "This tweak requires firmware $FIRMWARE."
    tab=$(printf '\t')
    . "$ROOT/lib/packages.sh" || exit 1
    mzd_system_lock "$MZD_PACKAGE_LOCK" || exit 1
    mzd_restore_progress 1 0 0 'Reading installed tweaks'
    mzd_package_manifests > "$MZD_REPORT/manifests" || mzd_fail 'Saved package catalog cannot be verified.'
    mzd_restore_catalog > "$MZD_REPORT/catalog" || mzd_fail 'Cannot read the target catalog.'
    mzd_restore_catalog_canonical > "$MZD_REPORT/catalog.canon" || mzd_fail 'Cannot canonicalize the target catalog.'
    mzd_restore_hooks > "$MZD_REPORT/hooks" || mzd_fail 'Cannot read reset hooks.'
    # Acquire every known target lock, including shared targets, before scanning.
    cut -f3 "$MZD_REPORT/catalog" | sort -u > "$MZD_REPORT/target-locks" || exit 1
    while IFS= read -r lock; do
        [ -n "$lock" ] || continue
        mzd_system_lock "$lock" || exit 1
    done < "$MZD_REPORT/target-locks"
    hook_total=$(awk 'END {print NR}' "$MZD_REPORT/hooks"); hook_index=0
    while IFS= read -r hook; do
        mzd_restore_hook_progress 1 "$hook" Checking
        mzd_restore_run_hook "$hook" check || mzd_fail 'A managed tweak cannot be safely reset; see the report.'
    done < "$MZD_REPORT/hooks"
    mzd_restore_progress 2 0 0 'Finding internal backups'
    # USB/navigation FAT filesystems and RAM/pseudo mounts are never scanned.
    awk '$3!="rootfs" && ($2=="/" || ($1 ~ /^\/dev\/(mmcblk|mtdblock|ubi|root)/ && $3 !~ /^(vfat|msdos|exfat)$/) || (($2=="/jci" || $2=="/tmp/mnt/data" || $2=="/mnt/data" || $2=="/tmp/mnt/data_persist" || $2=="/mnt/data_persist" || $2=="/tmp/mnt/resources" || $2=="/mnt/resources") && $3 ~ /^(relfs|ext2|ext3|ext4|ubifs|jffs2)$/)) && !seen[$2]++ {print $2}' /proc/mounts > "$MZD_REPORT/scan-mounts" || exit 1
    [ -s "$MZD_REPORT/scan-mounts" ] || mzd_fail 'No internal filesystem mounts were identified.'
    : > "$MZD_REPORT/discovered"
    # Backups and shim directories an interrupted earlier run still has to clean up.
    mzd_restore_journal_read > "$MZD_REPORT/journal" || mzd_fail 'The pending restore journal cannot be verified. Nothing was changed.'
    while IFS="$tab" read -r jkind jpath; do
        [ "$jkind" = target ] || continue
        candidate="$jpath.org"
        [ -e "$candidate" ] || [ -L "$candidate" ] || continue
        mp=$(mzd_restore_mount_for "$candidate" 2>/dev/null) || continue
        mzd_line_is "$mp" "$MZD_REPORT/scan-mounts" || continue
        printf '%s\n' "$candidate" >> "$MZD_REPORT/discovered" || exit 1
    done < "$MZD_REPORT/journal"
    if [ "$RESTORE_SCOPE" = all ]; then
        while IFS= read -r path; do
            # Reject record delimiters before converting paths to newline records.
            find "$path" -xdev -path "$MZD_PACKAGE_STORE" -prune -o \
                \( -name '*.org' -o -name '*.orig' \) -exec /bin/sh -c '
                case "$1" in
                    *"
"*|*"	"*) printf "__INVALID_BACKUP_PATH__\n" ;;
                    *) printf "%s\n" "$1" ;;
                esac
            ' sh '{}' \; >> "$MZD_REPORT/discovered" || mzd_fail 'Could not inspect an internal filesystem.'
        done < "$MZD_REPORT/scan-mounts"
        mzd_restore_discover_scoped '.bak' "$MZD_RESTORE_BAK_TARGETS"
        mzd_restore_discover_scoped '.fuelend-orig' "$MZD_RESTORE_FUELEND_TARGETS"
        mzd_restore_discover_scoped '.bak_precphud' "$MZD_RESTORE_PRECPHUD_TARGETS"
    else
        # Only the .org backups (the MZD Tweaks suffix) of files saved installations patch,
        # plus boot/SM files that still carry an orphaned MZD Tweaks hook or shim entry.
        mzd_restore_owned_targets > "$MZD_REPORT/owned-targets" || mzd_fail 'Saved installation paths cannot be read.'
        while IFS= read -r owned; do
            [ -n "$owned" ] || continue
            candidate="$owned.org"
            [ -e "$candidate" ] || [ -L "$candidate" ] || continue
            mp=$(mzd_restore_mount_for "$candidate" 2>/dev/null) || continue
            mzd_line_is "$mp" "$MZD_REPORT/scan-mounts" || continue
            printf '%s\n' "$candidate" >> "$MZD_REPORT/discovered" || exit 1
        done < "$MZD_REPORT/owned-targets"
        for sm_target in $MZD_RESTORE_SM_CONFIGS; do
            candidate="$sm_target.org"
            [ -f "$sm_target" ] && [ ! -L "$sm_target" ] || continue
            [ -e "$candidate" ] || [ -L "$candidate" ] || continue
            mp=$(mzd_restore_mount_for "$candidate" 2>/dev/null) || continue
            mzd_line_is "$mp" "$MZD_REPORT/scan-mounts" || continue
            if mzd_restore_extract_preloads "$sm_target" | grep -q '/mzd-tweaks/'; then
                printf '%s\n' "$candidate" >> "$MZD_REPORT/discovered" || exit 1
            fi
        done
        for boot_target in $MZD_RESTORE_BOOT_SCRIPTS; do
            candidate="$boot_target.org"
            [ -f "$boot_target" ] && [ ! -L "$boot_target" ] || continue
            [ -e "$candidate" ] || [ -L "$candidate" ] || continue
            mp=$(mzd_restore_mount_for "$candidate" 2>/dev/null) || continue
            mzd_line_is "$mp" "$MZD_REPORT/scan-mounts" || continue
            if grep -qF '# MZD v74 SSH' "$boot_target" ||
               grep -qF '# MZD shared GUI services' "$boot_target" ||
               grep -qF '# MZD GUI Factory Reset recovery' "$boot_target" ||
               grep -qF '/mzd-tweaks/' "$boot_target" ||
               grep -qF '/mzd-gui-runtime/' "$boot_target"; then
                if grep -q 'websocketd\|/jci/gui/apps/_' "$boot_target" 2>/dev/null; then
                    mzd_fail "Another mod also starts from $boot_target. Nothing was changed. Choose 'Everything, including other mods' to remove that mod too, or uninstall it with its own installer first."
                fi
                printf '%s\n' "$candidate" >> "$MZD_REPORT/discovered" || exit 1
            fi
        done
    fi
    sort -u "$MZD_REPORT/discovered" > "$MZD_REPORT/backups" || exit 1
    # Full preflight before any internal file changes. Stage data on USB only.
    : > "$MZD_REPORT/candidates.raw"
    while IFS= read -r backup; do
        target=$(mzd_restore_target_for "$backup") || mzd_fail 'Unsupported backup path; newline/tab paths cannot be restored.'
        mzd_asset_readable "$backup" || mzd_fail "Backup is not a readable regular file: $backup"
        [ ! -L "$target" ] || mzd_fail "Target is a symbolic link: $target"
        if [ -e "$target" ]; then
            mzd_asset_readable "$target" || mzd_fail "Target is not a readable regular file: $target"
        fi
        mzd_system_path "$backup" || exit 1
        case "$backup" in *"$(printf '\t')"*) mzd_fail 'Tabs in backup paths are unsupported.' ;; esac
        canon=$(mzd_restore_canonical_path "$target") || exit 1
        rank=$(mzd_restore_suffix_rank "$backup") || exit 1
        printf '%s\t%s\t%s\t%s\n' "$canon" "$rank" "$target" "$backup" >> "$MZD_REPORT/candidates.raw" || exit 1
    done < "$MZD_REPORT/backups"
    LC_ALL=C sort "$MZD_REPORT/candidates.raw" > "$MZD_REPORT/candidates.sorted" || exit 1
    mkdir "$MZD_REPORT/target-backups" || exit 1
    : > "$MZD_REPORT/selected.tsv"
    required=16384
    group_index=0; current_canon=''
    : > "$MZD_REPORT/group.tmp"
    while IFS="$tab" read -r canon rank target backup; do
        if [ -n "$current_canon" ] && [ "$canon" != "$current_canon" ]; then
            mzd_restore_stage_group "$current_canon" "$MZD_REPORT/group.tmp"
            : > "$MZD_REPORT/group.tmp"
        fi
        current_canon=$canon
        printf '%s\t%s\t%s\n' "$rank" "$target" "$backup" >> "$MZD_REPORT/group.tmp" || exit 1
    done < "$MZD_REPORT/candidates.sorted"
    if [ -n "$current_canon" ]; then
        mzd_restore_stage_group "$current_canon" "$MZD_REPORT/group.tmp"
    fi
    rm -f "$MZD_REPORT/group.tmp"
    # Extract LD_PRELOAD entries from sm(_WCP).conf before restoring them.
    : > "$MZD_REPORT/shim-dirs.raw"
    : > "$MZD_REPORT/sm-dirs.raw"
    while IFS="$tab" read -r index target backup; do
        base=${target##*/}
        [ "$base" = sm.conf ] || [ "$base" = sm_WCP.conf ] || continue
        printf '%s\n' "${target%/*}" >> "$MZD_REPORT/sm-dirs.raw" || exit 1
        [ -f "$target" ] && [ ! -L "$target" ] || continue
        mzd_restore_extract_preloads "$target" > "$MZD_REPORT/preloads.cur" || mzd_fail "Cannot parse LD_PRELOAD entries in $target"
        mzd_restore_extract_preloads "$backup" > "$MZD_REPORT/preloads.oem" || mzd_fail "Cannot parse LD_PRELOAD entries in $backup"
        while IFS= read -r lib_path; do
            [ -n "$lib_path" ] || continue
            ! mzd_line_is "$lib_path" "$MZD_REPORT/preloads.oem" || continue
            # A whole-file restore would also drop another mod's library.
            if [ "$RESTORE_SCOPE" != all ]; then
                case "$lib_path" in
                    */mzd-tweaks/*) ;;
                    *) mzd_fail "Another mod also loads a library through $target: $lib_path. Nothing was changed. Choose 'Everything, including other mods' to remove that mod too, or uninstall it with its own installer first." ;;
                esac
            fi
            case "$lib_path" in /*) ;; *) continue ;; esac
            case "$lib_path" in *"$(printf '\t')"*|*'
'*|*/../*|*/..|..) continue ;; esac
            raw_dir=${lib_path%/*}; [ -n "$raw_dir" ] || raw_dir=/
            [ -d "$raw_dir" ] || continue
            shim_dir=$(readlink -f "$raw_dir" 2>/dev/null) || continue
            if mzd_restore_shim_dir_safe "$shim_dir"; then
                printf '%s\n' "$shim_dir" >> "$MZD_REPORT/shim-dirs.raw" || exit 1
            else
                printf 'Skipping protected directory for LD_PRELOAD shim: %s\n' "$shim_dir"
            fi
        done < "$MZD_REPORT/preloads.cur"
    done < "$MZD_REPORT/selected.tsv"
    # Shim directories of an interrupted earlier run: its SM configs no longer list them.
    # This run may restore no SM config, so add their folders for the still-referenced check.
    while IFS="$tab" read -r jkind jpath; do
        [ "$jkind" = shim ] || continue
        [ -d "$jpath" ] && [ ! -L "$jpath" ] || continue
        if mzd_restore_shim_dir_safe "$jpath"; then
            printf '%s\n' "$jpath" >> "$MZD_REPORT/shim-dirs.raw" || exit 1
            for sm_config in $MZD_RESTORE_SM_CONFIGS; do
                printf '%s\n' "${sm_config%/*}" >> "$MZD_REPORT/sm-dirs.raw" || exit 1
            done
        else
            printf 'Skipping protected directory for LD_PRELOAD shim: %s\n' "$jpath"
        fi
    done < "$MZD_REPORT/journal"
    sort -u "$MZD_REPORT/shim-dirs.raw" > "$MZD_REPORT/shim-dirs" || exit 1
    sort -u "$MZD_REPORT/sm-dirs.raw" > "$MZD_REPORT/sm-dirs" || exit 1
    while IFS= read -r shim_dir; do
        [ -n "$shim_dir" ] || continue
        ssize=$(du -sk "$shim_dir" | awk 'NR==1 {printf "%.0f",$1}')
        case "$ssize" in ''|*[!0-9]*) mzd_fail 'Cannot estimate shim directory archive size.' ;; esac
        required=$((required+ssize))
    done < "$MZD_REPORT/shim-dirs"
    # Leftovers are archived and removed at the end; reserve their space now.
    mzd_restore_leftover_candidates > "$MZD_REPORT/leftover-candidates" || mzd_fail 'Cannot inspect leftover folders.'
    while IFS="$tab" read -r kind path; do
        [ -n "$path" ] || continue
        lsize=$(du -sk "$path" | awk 'NR==1 {printf "%.0f",$1}')
        case "$lsize" in ''|*[!0-9]*) mzd_fail 'Cannot estimate leftover archive size.' ;; esac
        required=$((required+lsize))
    done < "$MZD_REPORT/leftover-candidates"
    available=$(df -Pk "$MZD_USB" | awk 'NR==2{print $4}')
    case "$available" in ''|*[!0-9]*) mzd_fail 'Cannot read USB free space.' ;; esac
    [ "$available" -ge "$required" ] || mzd_fail 'Not enough USB space to archive current files, shim directories and original backups.'
    mkdir "$MZD_REPORT/files" "$MZD_REPORT/reset-hooks" "$MZD_REPORT/shims" || exit 1
    total=$group_index
    while IFS="$tab" read -r index target backup; do
        folder="$MZD_REPORT/files/$index"
        mzd_restore_progress 3 "$index" "$total" "Archiving to USB: ${target##*/}"
        mkdir "$folder" || exit 1
        printf '%s\n' "$target" > "$folder/target.path" || exit 1
        printf '%s\n' "$backup" > "$folder/backup.path" || exit 1
        original_hash=$(mzd_hash "$backup")
        printf '%s\n' "$original_hash" > "$folder/original.hash" || exit 1
        cp "$backup" "$folder/original.data" && cmp -s "$backup" "$folder/original.data" &&
            [ "$(mzd_hash "$folder/original.data")" = "$original_hash" ] || mzd_fail 'USB archive verification failed; no internal file was restored.'
        if [ -e "$target" ]; then
            before_hash=$(mzd_hash "$target")
            printf '%s\n' "$before_hash" > "$folder/before.hash" || exit 1
            cp "$target" "$folder/before.data" && cmp -s "$target" "$folder/before.data" &&
                [ "$(mzd_hash "$folder/before.data")" = "$before_hash" ] || mzd_fail 'Current-file archive verification failed.'
        else
            : > "$folder/before.absent" || exit 1
        fi
        canon=$(mzd_restore_canonical_path "$target") || exit 1
        known=$(awk -F "$tab" -v path="$canon" '$1==path {if(out!="")out=out "," $2; else out=$2} END {print out}' "$MZD_REPORT/catalog.canon")
        [ -z "$known" ] || mzd_hash_matches "$(mzd_hash "$folder/original.data")" "$known" || mzd_fail 'OEM backup changed while staging the USB archive.'
        extra_idx=0
        while IFS= read -r bfile; do
            [ "$bfile" != "$backup" ] || continue
            extra_idx=$((extra_idx+1))
            printf '%s\n' "$bfile" > "$folder/extra-$extra_idx.path" || exit 1
            cp "$bfile" "$folder/extra-$extra_idx.data" && cmp -s "$bfile" "$folder/extra-$extra_idx.data" || mzd_fail 'Extra backup archive verification failed.'
        done < "$MZD_REPORT/target-backups/$index.list"
        printf '%s\t%s\n' "$index" "$target" >> "$MZD_REPORT/plan.tsv" || exit 1
    done < "$MZD_REPORT/selected.tsv"
    shim_total=$(awk 'NF {n++} END {print n+0}' "$MZD_REPORT/shim-dirs")
    shim_index=0
    while IFS= read -r shim_dir; do
        [ -n "$shim_dir" ] || continue
        shim_index=$((shim_index+1))
        sfolder="$MZD_REPORT/shims/$shim_index"
        mzd_restore_progress 3 "$shim_index" "$shim_total" "Archiving folder to USB: ${shim_dir##*/}"
        mkdir "$sfolder" || exit 1
        printf '%s\n' "$shim_dir" > "$sfolder/dir.path" || exit 1
        mzd_restore_archive "$shim_dir" "$sfolder" || mzd_fail 'Shim directory archive verification failed; no internal file was restored.'
    done < "$MZD_REPORT/shim-dirs"
    sync
    # Export session context for reset hooks using the same mount cleanup ledger.
    export MZD_REPORT MZD_SYSTEM MZD_USB ACTION
    mzd_package_mark_restoring || mzd_fail 'Cannot record reset state; no original file restored.'
    hook_index=0
    while IFS= read -r hook; do
        mzd_restore_hook_progress 4 "$hook" Stopping
        hook_id=$(basename "$(dirname "$hook")")
        MZD_RESET_DIR="$MZD_REPORT/reset-hooks/$hook_id"; export MZD_RESET_DIR
        mkdir "$MZD_RESET_DIR" || exit 1
        mzd_restore_run_hook "$hook" prepare; hook_code=$?
        [ "$hook_code" != 2 ] || mzd_fatal 'Managed-service cleanup is incomplete. Do NOT reboot; backups were retained.'
        [ "$hook_code" = 0 ] || mzd_fail 'Managed-service preparation failed. Backups were retained.'
    done < "$MZD_REPORT/hooks"
    while IFS="$tab" read -r index target backup; do
        folder="$MZD_REPORT/files/$index"
        [ "$(mzd_hash "$folder/original.data")" = "$(cat "$folder/original.hash")" ] || mzd_fail 'USB original archive changed before restore.'
        cmp -s "$backup" "$folder/original.data" &&
            { mzd_restore_before_matches "$folder" "$target" || mzd_restore_gui_block_removed "$folder" "$target"; } || mzd_fail 'A target or backup changed after preflight; restore aborted.'
        mount_point=$(mzd_restore_mount_for "$target") || mzd_fail 'Cannot identify target mount.'
        mzd_system_watchdog_disable || exit 1
        mzd_system_remount_rw "$mount_point" || exit 1
        printf '%s\n' "$index" >> "$MZD_REPORT/changed" || exit 1
        mzd_restore_progress 5 "$index" "$total" "Restoring $target"
        mzd_restore_write "$target" "$folder/original.data" "$backup" preserve-mtime || mzd_fail 'Restore write failed; rolling back file changes.'
    done < "$MZD_REPORT/selected.tsv"
    # Every target must be verified before cleanup or deletion of any shim/backup.
    while IFS="$tab" read -r index target backup; do
        cmp -s "$target" "$MZD_REPORT/files/$index/original.data" || mzd_fail 'Final restore verification failed.'
    done < "$MZD_REPORT/selected.tsv"
    RESTORE_COMMITTED=1
    hook_index=0
    while IFS= read -r hook; do
        mzd_restore_hook_progress 6 "$hook" Resetting
        hook_id=$(basename "$(dirname "$hook")")
        MZD_RESET_DIR="$MZD_REPORT/reset-hooks/$hook_id"; export MZD_RESET_DIR
        mzd_restore_run_hook "$hook" finish; hook_code=$?
        [ "$hook_code" != 2 ] || mzd_fatal 'Files restored, but service cleanup is incomplete. Do NOT reboot; backups were retained.'
        [ "$hook_code" = 0 ] || mzd_fail 'Files restored, but managed-tweak cleanup failed. Remaining backups were retained; rerun Restore System.'
    done < "$MZD_REPORT/hooks"
    # Saved installations are how scope "tweaks" finds these backups; record them
    # before the installations are forgotten so a rerun can finish the cleanup.
    if [ "$RESTORE_SCOPE" = tweaks ] && { [ -s "$MZD_REPORT/selected.tsv" ] || [ -s "$MZD_REPORT/shim-dirs" ]; }; then
        mzd_restore_journal_write || mzd_fail 'Files restored, but the pending restore journal could not be saved. Saved installations and backups were retained; rerun Restore System.'
    fi
    mzd_package_forget_restored || mzd_fatal 'Saved installation cleanup failed. Do NOT reboot; backups retained.'
    mzd_restore_cleanup_orphan_gui; orphan_code=$?
    [ "$orphan_code" != 2 ] || mzd_fatal 'Files restored, but orphaned GUI support cleanup is incomplete. Do NOT reboot; backups were retained.'
    [ "$orphan_code" = 0 ] || mzd_fail 'Files restored, but orphaned GUI support cleanup failed. Remaining backups were retained; rerun Restore System.'
    # Delete verified LD_PRELOAD shim directories after sm(_WCP).conf files are restored.
    : > "$MZD_REPORT/still-referenced-shim-dirs"
    while IFS= read -r sm_dir; do
        [ -n "$sm_dir" ] || continue
        for sm_name in sm.conf sm_WCP.conf; do
            sm_file="$sm_dir/$sm_name"
            [ -f "$sm_file" ] && [ ! -L "$sm_file" ] || continue
            mzd_restore_extract_preloads "$sm_file" | while IFS= read -r lib_path; do
                [ -n "$lib_path" ] || continue
                raw_dir=${lib_path%/*}; [ -n "$raw_dir" ] || raw_dir=/
                [ -d "$raw_dir" ] || continue
                readlink -f "$raw_dir" 2>/dev/null || :
            done >> "$MZD_REPORT/still-referenced-shim-dirs"
        done
    done < "$MZD_REPORT/sm-dirs"
    : > "$MZD_REPORT/deleted-shim-dirs"
    while IFS= read -r shim_dir; do
        [ -n "$shim_dir" ] || continue
        if [ ! -e "$shim_dir" ] && [ ! -L "$shim_dir" ]; then
            printf '%s\n' "$shim_dir" >> "$MZD_REPORT/deleted-shim-dirs" || exit 1
            continue
        fi
        if mzd_line_is "$shim_dir" "$MZD_REPORT/still-referenced-shim-dirs"; then
            printf 'Retaining shim directory still referenced by an unrestored SM config: %s\n' "$shim_dir"
            continue
        fi
        mzd_restore_shim_dir_safe "$shim_dir" || mzd_fail "Refusing unsafe shim directory deletion: $shim_dir"
        mount_point=$(mzd_restore_mount_for "$shim_dir") || mzd_fail 'Cannot identify shim directory mount.'
        mzd_system_remount_rw "$mount_point" || exit 1
        rm -rf "$shim_dir" && [ ! -e "$shim_dir" ] && [ ! -L "$shim_dir" ] || mzd_fail "Files restored, but shim directory could not be removed: $shim_dir; rerun Restore System."
        printf '%s\n' "$shim_dir" >> "$MZD_REPORT/deleted-shim-dirs" || exit 1
    done < "$MZD_REPORT/shim-dirs"
    # Prune config-owners records whose paths resided wholly inside deleted shim directories.
    if [ -s "$MZD_REPORT/deleted-shim-dirs" ] && [ -d "${MZD_PACKAGE_MOUNT:-/tmp/mnt/data_persist}/mzd-tweaks/config-owners" ]; then
        for owner_file in "${MZD_PACKAGE_MOUNT:-/tmp/mnt/data_persist}/mzd-tweaks/config-owners"/*.tsv; do
            [ -f "$owner_file" ] && [ ! -L "$owner_file" ] || continue
            all_deleted=1; has_row=0
            while IFS="$tab" read -r ckey ckind ctarget csource; do
                [ -n "$ctarget" ] || continue
                has_row=1
                ccanon=$(mzd_restore_canonical_path "$ctarget") || { all_deleted=0; break; }
                matched=0
                while IFS= read -r ddir; do
                    [ -n "$ddir" ] || continue
                    case "$ccanon/" in "$ddir/"*) matched=1; break ;; esac
                done < "$MZD_REPORT/deleted-shim-dirs"
                [ "$matched" = 1 ] || { all_deleted=0; break; }
            done < "$owner_file"
            if [ "$has_row" = 1 ] && [ "$all_deleted" = 1 ]; then
                cp "$owner_file" "$MZD_REPORT/shims/config-owner-${owner_file##*/}" || exit 1
                mount_point=$(mzd_restore_mount_for "$owner_file") || mzd_fail 'Cannot identify config-owners mount.'
                mzd_system_remount_rw "$mount_point" || exit 1
                rm -f "$owner_file" || mzd_fail "Could not remove orphaned config-owner record: $owner_file"
            fi
        done
    fi
    pkg_mount=${MZD_PACKAGE_MOUNT:-/tmp/mnt/data_persist}
    if [ -d "$pkg_mount/mzd-tweaks" ] && [ ! -L "$pkg_mount/mzd-tweaks" ]; then
        if pkg_mp=$(mzd_restore_mount_for "$pkg_mount/mzd-tweaks" 2>/dev/null); then
            mzd_system_remount_rw "$pkg_mp" 2>/dev/null || :
        fi
        for container in installed config-owners data gui-data gui/modules gui shims ''; do
            directory="$pkg_mount/mzd-tweaks${container:+/$container}"
            [ -d "$directory" ] && [ ! -L "$directory" ] || continue
            rmdir "$directory" 2>/dev/null || :
        done
    fi
    sync
    mzd_restore_progress 8 0 0 'Removing leftover folders'
    mzd_restore_leftovers
    while IFS="$tab" read -r index target backup; do
        folder="$MZD_REPORT/files/$index"
        mzd_restore_progress 8 "$index" "$total" 'Removing verified backups'
        cmp -s "$target" "$folder/original.data" || mzd_fatal 'Restored target changed before backup removal. Do NOT reboot.'
        cmp -s "$backup" "$folder/original.data" || mzd_fatal 'Backup changed before removal. Do NOT reboot; check the USB archive.'
        rm -f "$backup" && [ ! -e "$backup" ] && [ ! -L "$backup" ] || mzd_fail 'Files restored, but some backups could not be removed; rerun Restore System.'
        extra_idx=0
        while IFS= read -r bfile; do
            [ "$bfile" != "$backup" ] || continue
            extra_idx=$((extra_idx+1))
            cmp -s "$bfile" "$folder/extra-$extra_idx.data" || mzd_fatal 'Extra backup changed before removal. Do NOT reboot; check the USB archive.'
            rm -f "$bfile" && [ ! -e "$bfile" ] && [ ! -L "$bfile" ] || mzd_fail 'Files restored, but some backups could not be removed; rerun Restore System.'
        done < "$MZD_REPORT/target-backups/$index.list"
    done < "$MZD_REPORT/selected.tsv"
    mzd_restore_journal_settle || mzd_fail 'Files restored and backups removed, but the pending restore journal could not be updated; rerun Restore System.'
    if [ "${RESTORE_LEGACY_KEPT:-0}" != 0 ]; then
        mzd_export_progress "$total" "$total" 'Incomplete legacy cleanup'
        gates_note=''
        [ -z "${RESTORE_UNMATCHED_GATES:-}" ] || gates_note=" These system files do not match the catalogued OEM originals for firmware $RESTORE_FIRMWARE: $RESTORE_UNMATCHED_GATES (possibly changed by another mod or an unrecognized regional variant)."
        mzd_fail "Restore finished with incomplete legacy cleanup: $total file(s) restored and their backups removed, but $RESTORE_LEGACY_KEPT item(s) of an older MZD Tweaks version were kept because ${RESTORE_LEGACY_REASON:-they could not be removed safely}.$gates_note Running Restore System again will not remove them. If another mod changed those files, uninstall it with its own installer; otherwise flash the stock firmware. Archives and the list of kept items: $MZD_REPORT"
    fi
    forgotten=0
    if [ -f "$MZD_REPORT/forgotten-count" ]; then
        forgotten=$(cat "$MZD_REPORT/forgotten-count")
        case "$forgotten" in ''|*[!0-9]*) forgotten=0 ;; esac
    fi
    mzd_export_progress "$total" "$total" 'Restore complete'
    pkg_note=''
    [ "$forgotten" = 0 ] || pkg_note=" $forgotten managed package(s) reset."
    [ "${RESTORE_LEFTOVERS:-0}" = 0 ] || pkg_note="$pkg_note ${RESTORE_LEFTOVERS} leftover folder(s) or file(s) removed."
    [ ! -f "$MZD_REPORT/journal.kept" ] || pkg_note="$pkg_note Some cleanup could not be done in this run and stays recorded in $(mzd_restore_journal_path) for the next run."
    if [ "$RESTORE_SCOPE" = all ]; then
        scope_note='All patches on restored files were reset, including changes by other mods.'
    else
        scope_note='All MZD Tweaks patches on restored files were reset; backups of other mods were not touched.'
    fi
    MZD_SUCCESS="Restore completed: $total file(s).$pkg_note Internal backups and verified shim directories removed after verification.
Current files, backup snapshots, shim directories and managed payloads are archived at: $MZD_REPORT
$scope_note Restart the CMU manually after closing the installer."
}
