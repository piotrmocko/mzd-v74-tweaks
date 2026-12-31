#!/bin/sh
# Read-only startup check: does this CMU need Restore System before tweaks are
# installed, or do installed tweaks have updates on this USB? No writes, mounts, workers or D-Bus calls.
# Source after packages.sh and report.sh. Output, tab-separated data only:
#   mode<TAB>clean|legacy_mzd|post_reflash|reinstall_unfinished|tweak_updates|gui_update|aio_installed|upstream_or_modified
#   block_installs<TAB>true|false
#   action<TAB>update-all|restore-system:gui|restore-system:tweaks|restore-system:all|none<TAB>guidance
#   firmware<TAB>full-version        (optional, when readable from /jci/version.ini)
#   finding<TAB>tag<TAB>message      (at most 16 lines)
MZD_CHECK_LEGACY_ITEMS='/tmp/mnt/resources/mzd-tweaks /tmp/mnt/data/integration/mzd-gui-modules /tmp/mnt/data/integration/mzd-gui-runtime /tmp/mnt/data/integration/mzd-gui-registry.js /tmp/mnt/data/integration/mzd-gui-services.tsv'
# Where GUI API 5 and older kept the shared GUI support (module folders in mzd-gui-modules).
MZD_CHECK_LEGACY_INTEGRATION=/tmp/mnt/data/integration
MZD_CHECK_GUI_PROVIDER=/tmp/mnt/data_persist/mzd-tweaks/gui-provider
MZD_CHECK_GUI_MIN_API=6
MZD_CHECK_SM_CONFIGS='/jci/sm/sm.conf /jci/sm/sm_WCP.conf'
MZD_CHECK_AIO_MARKERS='/jci/gui/apps/_speedometer /jci/gui/apps/_videoplayer /jci/gui/apps/_aiotweaks /jci/gui/apps/_androidauto /jci/gui/apps/_mzdmeter /jci/gui/apps/custom /jci/casdk/casdk.aio /tmp/mnt/resources/aio /jci/opera/opera_dir/userjs/additionalApps.json /jci/opera/opera_dir/userjs/additionalApps.js'
MZD_CHECK_AIO_STARTUP=/jci/scripts/stage_wifi.sh
# Stock files other mods change most often; each is compared with the OEM catalog.
MZD_CHECK_STOCK_FILES='/jci/sm/sm.conf /jci/sm/sm_WCP.conf /jci/scripts/stage_wifi.sh /jci/scripts/start_normal_mode.sh /jci/scripts/get_board_type.sh /usr/bin/autostart /jci/gui/apps/system/js/systemApp.js /jci/gui/apps/system/controls/MainMenu/js/MainMenuCtrl.js /jci/gui/common/controls/List2/js/List2Ctrl.js /jci/gui/common/controls/StatusBar/js/StatusBarCtrl.js /jci/gui/apps/ecoenergy/controls/FuelConsumption/js/FuelConsumptionCtrl.js /jci/gui/apps/ecoenergy/js/ecoenergyApp.js'
MZD_CHECK_BACKUP_SUFFIXES='.org .orig .bak .fuelend-orig .bak_precphud'
# Restore System removes legacy files only while these are stock (catalogued OEM hashes).
MZD_CHECK_LEGACY_GATES='/jci/sm/sm.conf /jci/sm/sm_WCP.conf /jci/scripts/stage_wifi.sh /jci/scripts/start_normal_mode.sh'

mzd_check_api() {
    awk -F= '$1=="api" && $2 ~ /^[1-9][0-9]*$/ {print $2; exit}' "$1" 2>/dev/null
}

# True for a saved installation with an in-car app or menu below the storage layout of
# MZD_CHECK_GUI_MIN_API (GUI API 5 and older kept the shared GUI support in /data/integration).
mzd_check_old_gui_receipt() (
    receipt=$1
    [ -d "$receipt" ] && [ ! -L "$receipt" ] || exit 1
    awk -F= '($1=="type" && $2=="gui-extension") || ($1=="gui_api" && $2!="") {found=1} END {exit !found}' \
        "$receipt/package/tweaks/${receipt##*/}/manifest.conf" 2>/dev/null || exit 1
    have=$(mzd_check_api "$receipt/package/lib/gui-runtime/api.conf")
    [ -n "$have" ] && [ "$have" -lt "$MZD_CHECK_GUI_MIN_API" ]
)

# Gate files whose .org backup Restore System with "All MZD Tweaks" (scope tweaks) looks for,
# one per line, as mzd_restore_run does: files saved installations patch, targets of the
# pending restore journal, SM configs that still load an MZD Tweaks library, and boot
# scripts with an MZD Tweaks block (unless MZD-AIO also starts from them; that run stops).
mzd_check_tweaks_finds() (
    root=$1; tab=$(printf '\t')
    for paths in "$MZD_PACKAGE_STORE"/*/paths.tsv; do
        [ -f "$paths" ] && [ ! -L "$paths" ] || continue
        awk -F "$tab" '$1=="patch" {print $2}' "$paths" 2>/dev/null
    done
    journal="${MZD_PACKAGE_STORE%/*}/restore-pending.tsv"
    if [ -f "$journal" ] && [ ! -L "$journal" ]; then
        awk -F "$tab" '$1=="target" {print $2}' "$journal" 2>/dev/null
    fi
    for gate in $MZD_CHECK_LEGACY_GATES; do
        [ -f "$gate" ] && [ ! -L "$gate" ] || continue
        case "$gate" in
            */sm.conf|*/sm_WCP.conf)
                if awk -f "$root/lib/restore-preload.awk" "$gate" 2>/dev/null | grep -q '/mzd-tweaks/'; then
                    printf '%s\n' "$gate"
                fi ;;
            *)
                ! grep -q 'websocketd\|/jci/gui/apps/_' "$gate" 2>/dev/null || continue
                for pattern in '# MZD v74 SSH' '# MZD shared GUI services' '# MZD GUI Factory Reset recovery' '/mzd-tweaks/' '/mzd-gui-runtime/'; do
                    if grep -qF "$pattern" "$gate" 2>/dev/null; then printf '%s\n' "$gate"; break; fi
                done ;;
        esac
    done
)

# True when intact saved installations registered everything inside an old folder, or it is
# empty: their saved uninstallers remove these files on Update. Shared GUI support in
# /data/integration has no single owner and gets its own check below.
mzd_check_legacy_saved() (
    item=$1; tab=$(printf '\t')
    case "$item" in "$MZD_CHECK_LEGACY_INTEGRATION"/*) exit 1 ;; esac
    [ -d "$item" ] && [ ! -L "$item" ] || exit 1
    links=$(find "$item" ! -type d ! -type f -print 2>/dev/null) && [ -z "$links" ] || exit 1
    present=$(find "$item" -print 2>/dev/null) || exit 1
    owned=$(
        for receipt in "$MZD_PACKAGE_STORE"/*; do
            [ "$(mzd_package_status "${receipt##*/}" 2>/dev/null)" = installed ] || continue
            awk -F "$tab" '$1=="create" {print "owned\t" $2}' "$receipt/paths.tsv"
        done
    )
    printf '%s\n%s\n' "$owned" "$present" | awk -F "$tab" -v root="$item" '
        $1=="owned" {ok[$2]=1; next}
        $0!="" && $0!=root && !ok[$0] {bad=1}
        END {exit bad}'
)

# True when every legacy item is old shared GUI support in /data/integration that a saved
# older installation owns: an older GUI provider, at least one saved older GUI tweak and a
# saved older GUI tweak for every module folder. Their saved uninstallers remove exactly
# these files, so "Apps and menus only" is enough; anything else needs "All MZD Tweaks".
mzd_check_legacy_gui_owned() (
    for item in $MZD_CHECK_LEGACY_ITEMS; do
        [ -e "$item" ] || [ -L "$item" ] || continue
        ! mzd_check_legacy_saved "$item" || continue
        [ ! -L "$item" ] || exit 1
        case "$item" in "$MZD_CHECK_LEGACY_INTEGRATION"/*) ;; *) exit 1 ;; esac
    done
    [ -d "$MZD_CHECK_GUI_PROVIDER" ] && [ ! -L "$MZD_CHECK_GUI_PROVIDER" ] || exit 1
    have=$(mzd_check_api "$MZD_CHECK_GUI_PROVIDER/package/lib/gui-runtime/api.conf")
    [ -n "$have" ] && [ "$have" -lt "$MZD_CHECK_GUI_MIN_API" ] || exit 1
    owner=0
    for receipt in "$MZD_PACKAGE_STORE"/*; do
        ! mzd_check_old_gui_receipt "$receipt" || owner=1
    done
    [ "$owner" = 1 ] || exit 1
    modules="$MZD_CHECK_LEGACY_INTEGRATION/mzd-gui-modules"
    [ ! -e "$modules" ] || [ -d "$modules" ] || exit 1
    for module in "$modules"/* "$modules"/.[!.]* "$modules"/..?*; do
        [ -e "$module" ] || [ -L "$module" ] || continue
        [ -d "$module" ] && [ ! -L "$module" ] && mzd_check_old_gui_receipt "$MZD_PACKAGE_STORE/${module##*/}" || exit 1
    done
)

# Names of the tweaks that an interrupted Update All removed and did not install again yet.
# Fails when this car has no unfinished reinstall on this USB (see usb/tweaks/update-all/README.md).
mzd_check_unfinished_reinstall() (
    root=$1; mark=$MZD_PACKAGE_MOUNT/mzd-tweaks/update-all.id
    [ -f "$mark" ] && [ ! -L "$mark" ] && value=$(cat "$mark") && [ "${#value}" = 20 ] || exit 1
    case "$value" in *[!0-9a-f]*) exit 1 ;; esac
    pending=$root/exports/update-all/pending/$value
    [ -f "$pending/ready" ] || exit 1
    for path in "$pending"/*.removing; do
        id=${path##*/}; id=${id%.removing}
        [ -f "$path" ] && [ ! -e "$MZD_PACKAGE_STORE/$id" ] && [ ! -f "$pending/$id.done" ] || continue
        name=$(awk -F= '$1=="name" {print substr($0,6); exit}' "$root/tweaks/$id/manifest.conf" 2>/dev/null)
        printf '%s\n' "${name:-$id}"
    done
)

# "Name: installed -> newer" for each complete installation that this USB can update on this firmware.
mzd_check_updates() (
    root=$1; tab=$(printf '\t')
    for entry in "$MZD_PACKAGE_STORE"/*; do
        id=${entry##*/}; usb=$root/tweaks/$id/manifest.conf
        saved=$entry/package/tweaks/$id/manifest.conf
        [ -d "$entry" ] && [ ! -L "$entry" ] && [ -f "$usb" ] && [ -f "$saved" ] || continue
        # One line: installed version, USB version, firmware list and name.
        info=$(awk -F= -v tab="$tab" '
            FNR==1 {file++}
            file==1 && $1=="version" {have=$2}
            file==2 && $1=="version" {new=$2}
            file==2 && $1=="firmware" {firmware=$2}
            file==2 && $1=="name" {name=substr($0,6)}
            END {print have tab new tab firmware tab name}' "$saved" "$usb" 2>/dev/null) || continue
        IFS="$tab" read -r have new firmware name <<MZD_CHECK_INFO
$info
MZD_CHECK_INFO
        mzd_package_version_newer "$new" "$have" && mzd_check_firmware "$firmware" 2>/dev/null &&
            [ "$(mzd_package_state "$entry" 2>/dev/null)" = installed ] || continue
        printf '%s: %s -> %s\n' "${name:-$id}" "$have" "$new"
    done
)

mzd_system_check() (
    root=$1
    tab=$(printf '\t')
    findings=''; count=0
    note() {
        count=$((count+1))
        [ "$count" -le 16 ] || return 0
        findings="${findings}finding$tab$1$tab$2
"
    }
    saved=0
    for entry in "$MZD_PACKAGE_STORE"/*; do
        [ -d "$entry" ] && [ ! -L "$entry" ] && saved=$((saved+1))
    done

    # Layout of an older MZD Tweaks version (GUI API 5 and older, /resources).
    legacy=0
    for item in $MZD_CHECK_LEGACY_ITEMS; do
        [ -e "$item" ] || [ -L "$item" ] || continue
        ! mzd_check_legacy_saved "$item" || continue
        legacy=1; note legacy "Files of an older MZD Tweaks version: $item"
    done
    # Old shared GUI support that saved older GUI tweaks own is a GUI update (below), not
    # a legacy layout: their saved uninstallers remove it with "Apps and menus only".
    if [ "$legacy" = 1 ] && mzd_check_legacy_gui_owned; then
        legacy=0
    fi
    # Can Restore System remove them? Each catalogued gate file must be stock afterwards:
    # stock now, or restorable from a catalogued backup. "All MZD Tweaks" restores a .org
    # only where mzd_restore_run looks for one (mzd_check_tweaks_finds); "Everything,
    # including other mods" finds every catalogued backup. A missing gate file counts as
    # changed. Otherwise a rerun cannot help.
    legacy_unmatched=0; legacy_needs_all=0
    if [ "$legacy" = 1 ]; then
        firmware=$(mzd_detect_firmware 2>/dev/null) || firmware=''
        catalog="$root/tweaks/restore-system/assets/oem-catalog.tsv"
        gate_files=''
        for gate in $MZD_CHECK_LEGACY_GATES; do
            [ -f "$gate" ] && [ ! -L "$gate" ] && gate_files="$gate_files $gate"
            # Restore System accepts .bak, .fuelend-orig and .bak_precphud only for the SM configs.
            case "$gate" in
                */sm.conf|*/sm_WCP.conf) suffixes=$MZD_CHECK_BACKUP_SUFFIXES ;;
                *) suffixes='.org .orig' ;;
            esac
            for suffix in $suffixes; do
                [ -f "$gate$suffix" ] && [ ! -L "$gate$suffix" ] && gate_files="$gate_files $gate$suffix"
            done
        done
        found=$(mzd_check_tweaks_finds "$root")
        if [ -n "$firmware" ] && [ -f "$catalog" ]; then
            # shellcheck disable=SC2086
            gates=$({ [ -z "$gate_files" ] || md5sum $gate_files 2>/dev/null; } | awk -v fw="$firmware" -v gates="$MZD_CHECK_LEGACY_GATES" -v found="$found" '
              BEGIN {n=split(gates,g," "); m=split(found,f,"\n"); for(i=1;i<=m;i++)finds[f[i]]=1}
              NR==FNR {if($0 !~ /^#/ && $1==fw && NF>=3 && NF<=4 && $2 ~ /^\// && $3 ~ /^[0-9a-f]+$/ && length($3)==32){ok[$2 SUBSEP $3]=1; known[$2]=1}; next}
              NF==2 {
                for(i=1;i<=n;i++){
                  if($2==g[i]) {present[g[i]]=1; if(ok[g[i] SUBSEP $1])stock[g[i]]=1}
                  else if(index($2,g[i] ".")==1 && ok[g[i] SUBSEP $1]) {
                    if(substr($2,length(g[i])+1)==".org")org[g[i]]=1; else other[g[i]]=1
                  }
                }
              }
              END {
                for(i=1;i<=n;i++){
                  x=g[i]; if(!known[x] || stock[x] || (org[x] && finds[x]))continue
                  print ((org[x] || other[x]) ? "all" : (present[x] ? "unmatched" : "missing")) "\t" x
                }
              }
            ' "$catalog" -) || gates=''
            while IFS="$tab" read -r verdict file; do
                case "$verdict" in
                    all) legacy_needs_all=1 ;;
                    unmatched)
                        legacy_unmatched=1
                        note legacy "$file differs from catalogued stock and has no matching backup (possibly modified by another mod or an unrecognized regional variant)." ;;
                    missing)
                        legacy_unmatched=1
                        note legacy "$file is missing and has no matching backup." ;;
                esac
            done <<MZD_CHECK_GATES
$gates
MZD_CHECK_GATES
        fi
    fi

    # Saved GUI runtimes below the level the tweaks on this USB need.
    want=$MZD_CHECK_GUI_MIN_API
    for manifest in "$root"/tweaks/*/manifest.conf; do
        [ -f "$manifest" ] || continue
        level=$(awk -F= '$1=="gui_api" && $2 ~ /^[1-9][0-9]*$/ {print $2; exit}' "$manifest" 2>/dev/null)
        [ -n "$level" ] && [ "$level" -gt "$want" ] && want=$level
    done
    gui_old=0; gui_have=''; gui_names=''; nl='
'
    if [ -d "$MZD_CHECK_GUI_PROVIDER" ] && [ ! -L "$MZD_CHECK_GUI_PROVIDER" ]; then
        have=$(mzd_check_api "$MZD_CHECK_GUI_PROVIDER/package/lib/gui-runtime/api.conf")
        if [ -z "$have" ] || [ "$have" -lt "$want" ]; then
            gui_old=1; gui_have=${have:-unknown}
        fi
    fi
    for receipt in "$MZD_PACKAGE_STORE"/*; do
        [ -d "$receipt" ] && [ ! -L "$receipt" ] || continue
        manifest="$receipt/package/tweaks/${receipt##*/}/manifest.conf"
        awk -F= '($1=="type" && $2=="gui-extension") || ($1=="gui_api" && $2!="") {found=1} END {exit !found}' "$manifest" 2>/dev/null || continue
        have=$(mzd_check_api "$receipt/package/lib/gui-runtime/api.conf")
        [ -n "$have" ] && [ "$have" -ge "$want" ] && continue
        gui_old=1
        if [ -z "$gui_have" ]; then
            gui_have=${have:-unknown}
        elif [ -n "$have" ] && [ "$gui_have" != unknown ] && [ "$have" -lt "$gui_have" ]; then
            gui_have=$have
        fi
        name=$(awk -F= '$1=="name" {print substr($0,6); exit}' "$manifest" 2>/dev/null)
        [ -n "$name" ] || name=${receipt##*/}
        gui_names="${gui_names}${name}${nl}"
    done
    if [ "$gui_old" = 1 ]; then
        # Not a block: other tweaks still install, and a GUI install names
        # what to uninstall. Old files in old locations are found above.
        note gui_update "Installed MZD Tweaks use GUI API level ${gui_have:-unknown}; tweaks on this USB need level $want."
        if [ -n "$gui_names" ]; then
            while IFS= read -r name; do
                [ -n "$name" ] || continue
                note gui_update "- $name"
            done <<MZD_CHECK_GUI_NAMES
$gui_names
MZD_CHECK_GUI_NAMES
        fi
    fi

    # Firmware flashed over installed tweaks: a patched target is back to the
    # original saved before installation (or a created file is gone again).
    reflash=0
    for entry in "$MZD_PACKAGE_STORE"/*; do
        records="$entry/package/originals/records.tsv"
        [ -d "$entry" ] && [ ! -L "$entry" ] && [ -f "$records" ] && [ ! -L "$records" ] || continue
        [ "$(mzd_package_state "$entry" 2>/dev/null)" = installed ] || continue
        while IFS="$tab" read -r _number target hash _rest; do
            case "$target" in /*) ;; *) continue ;; esac
            if [ "$hash" = - ]; then
                if [ -e "$target" ] || [ -L "$target" ]; then continue; fi
            else
                [ -f "$target" ] && [ ! -L "$target" ] || continue
                [ "$(md5sum "$target" 2>/dev/null | cut -d ' ' -f1)" = "$hash" ] || continue
            fi
            reflash=1; note post_reflash "${entry##*/}: $target is back to its state before installation."
            break
        done < "$records"
    done

    # Other mods matter only before the first MZD Tweak is installed; afterwards
    # each tweak checks its own conflicts.
    aio=0; shim=0; upstream=0; backups=0
    if [ "$saved" = 0 ] && [ ! -d "$MZD_CHECK_GUI_PROVIDER" ]; then
        for item in $MZD_CHECK_AIO_MARKERS; do
            [ -e "$item" ] || [ -L "$item" ] || continue
            aio=1; note aio "MZD-AIO file: $item"
        done
        if [ -f "$MZD_CHECK_AIO_STARTUP" ] && grep -q 'websocketd\|/jci/gui/apps/_' "$MZD_CHECK_AIO_STARTUP" 2>/dev/null; then
            aio=1; note aio "MZD-AIO starts from $MZD_CHECK_AIO_STARTUP."
        fi
        for config in $MZD_CHECK_SM_CONFIGS; do
            [ -f "$config" ] || continue
            libs=$(awk -f "$root/lib/restore-preload.awk" "$config" 2>/dev/null) || libs=''
            while IFS= read -r lib; do
                case "$lib" in ''|*/mzd-tweaks/*) continue ;; esac
                shim=1; upstream=1; note shim "${config##*/} loads a library of another mod: $lib"
            done <<MZD_CHECK_LIBS
$libs
MZD_CHECK_LIBS
        done
        firmware=$(mzd_detect_firmware 2>/dev/null) || firmware=''
        catalog="$root/tweaks/restore-system/assets/oem-catalog.tsv"
        files=''
        for file in $MZD_CHECK_STOCK_FILES; do
            [ -f "$file" ] && [ ! -L "$file" ] && files="$files $file"
        done
        if [ -n "$firmware" ] && [ -f "$catalog" ] && [ -n "$files" ]; then
            # Catalog rows are "firmware target md5 [region]"; md5sum prints "md5  path".
            # shellcheck disable=SC2086
            modified=$(md5sum $files 2>/dev/null | awk -v fw="$firmware" '
              NR==FNR {if($0 !~ /^#/ && $1==fw && NF>=3 && NF<=4 && $2 ~ /^\// && $3 ~ /^[0-9a-f]+$/ && length($3)==32){ok[$2 SUBSEP $3]=1; known[$2]=1}; next}
              NF==2 && known[$2] && !ok[$2 SUBSEP $1] {print $2}
            ' "$catalog" -) || modified=''
            for file in $modified; do
                upstream=1; note modified "$file differs from catalogued stock (possibly modified or an unrecognized regional variant)."
                for suffix in $MZD_CHECK_BACKUP_SUFFIXES; do
                    [ -f "$file$suffix" ] && [ ! -L "$file$suffix" ] && backups=1
                done
            done
        fi
    fi

    # What Update All Tweaks can do. It is refused while installs are blocked.
    unfinished=0; updates=''
    if [ "$legacy" = 0 ] && [ "$reflash" = 0 ]; then
        if names=$(mzd_check_unfinished_reinstall "$root"); then unfinished=1
        else updates=$(mzd_check_updates "$root"); fi
    fi
    # These lists replace the GUI API findings, which the same run takes care of.
    list() {
        findings=''; count=0
        while IFS= read -r name; do
            [ -z "$name" ] || note "$1" "- $name"
        done <<MZD_CHECK_LIST
$2
MZD_CHECK_LIST
        [ "$count" -le 16 ] || findings="$(printf '%s\n' "$findings" | sed -n '1,15p')
finding$tab$1$tab- and $((count-15)) more
"
    }

    block=false
    if [ "$legacy" = 1 ] && [ "$legacy_unmatched" = 1 ]; then
        mode=legacy_mzd; block=true; action='none'
        guide='Files of an older MZD Tweaks version were found, but Restore System cannot remove them: system files that could still start them differ from catalogued stock and have no matching backup (possibly modified by another mod or an unrecognized regional variant). If another mod changed them, uninstall it with its own installer; otherwise flash the stock firmware. Then run Tools > Restore System with "All MZD Tweaks" and install your tweaks again from this USB.'
    elif [ "$legacy" = 1 ] && [ "$legacy_needs_all" = 1 ]; then
        mode=legacy_mzd; block=true; action='restore-system:all'
        guide='Files of an older MZD Tweaks version were found, and another mod changed system files that could still start them. Run Tools > Restore System with "Everything, including other mods", restart the CMU, then install your tweaks again from this USB.'
    elif [ "$legacy" = 1 ]; then
        mode=legacy_mzd; block=true; action='restore-system:tweaks'
        guide='Files of an older MZD Tweaks version were found. Run Tools > Restore System with "All MZD Tweaks", restart the CMU, then install your tweaks again from this USB.'
    elif [ "$reflash" = 1 ]; then
        mode=post_reflash; block=true; action='restore-system:tweaks'
        guide='The Mazda firmware was flashed over installed MZD Tweaks. Run Tools > Restore System with "All MZD Tweaks" to remove what is left, restart the CMU, then install your tweaks again.'
    elif [ "$unfinished" = 1 ]; then
        mode=reinstall_unfinished; action='update-all'
        guide='Update All Tweaks was interrupted while it was installing tweaks again. Run Tools > Update All Tweaks to finish. The settings of these tweaks are saved on this USB.'
        list reinstall_unfinished "$names"
    elif [ -n "$updates" ]; then
        mode=tweak_updates; action='update-all'
        guide='This USB has newer versions of installed tweaks. Run Tools > Update All Tweaks to update them and keep their settings.'
        [ "$gui_old" = 0 ] || guide="$guide If it skips tweaks with an in-car app or menu, run Tools > Restore System with \"Apps and menus only\", then install them again from this USB."
        list tweak_updates "$updates"
    elif [ "$gui_old" = 1 ]; then
        mode=gui_update; action='restore-system:gui'
        guide='Installed MZD tweaks with an in-car app or menu are from an older version. Run Tools > Restore System with "Apps and menus only", then install them again from this USB.'
    elif [ "$aio" = 1 ]; then
        mode=aio_installed; action='none'
        guide='MZD-AIO was found on this CMU. Remove it with the Full Restore of the MZD-AIO desktop app, then run MZD Tweaks - Tools > Restore System with "Everything, including other mods", and then flash the stock firmware (recommended), before installing MZD Tweaks.'
    elif [ "$upstream" = 1 ] && [ "$backups" = 1 ]; then
        mode=upstream_or_modified; action='restore-system:all'
        if [ "$shim" = 1 ]; then
            guide='Other mods changed system files. Uninstall them with their own installers, or run Tools > Restore System with "Everything, including other mods", before installing MZD Tweaks. Tweaks that conflict with them stay blocked.'
        else
            guide='System files differ from catalogued stock (possibly another mod or an unrecognized regional variant). If another mod changed them, uninstall it with its own installer or run Tools > Restore System with "Everything, including other mods" before installing MZD Tweaks. Tweaks that conflict with them stay blocked.'
        fi
    elif [ "$upstream" = 1 ]; then
        mode=upstream_or_modified; action='none'
        if [ "$shim" = 1 ]; then
            guide='Other mods changed system files without a backup. Uninstall them with their own installers, or flash the stock firmware, before installing MZD Tweaks. Tweaks that conflict with them stay blocked.'
        else
            guide='System files differ from catalogued stock without a backup (possibly modified by another mod or an unrecognized regional variant). If another mod changed them, uninstall it with its own installer or flash the stock firmware before installing MZD Tweaks. Tweaks that conflict with them stay blocked.'
        fi
    else
        mode=clean; action='none'; guide=''
    fi
    firmware_full=$(mzd_detect_firmware_full 2>/dev/null) || firmware_full=''
    fw_line=''
    [ -z "$firmware_full" ] || fw_line="firmware${tab}${firmware_full}
"
    printf 'mode\t%s\nblock_installs\t%s\naction\t%s\t%s\n%s%s' "$mode" "$block" "$action" "$guide" "$fw_line" "$findings"
)

# Installs and updates are refused while the check blocks them.
mzd_system_check_allows_install() (
    report=$(mzd_system_check "$1") || exit 0
    tab=$(printf '\t')
    case "$report" in *"block_installs${tab}true"*) ;; *) exit 0 ;; esac
    guide=$(printf '%s\n' "$report" | awk -F "$tab" '$1=="action" {print $3; exit}')
    printf 'Installing is blocked: %s\n' "$guide" >&2
    exit 1
)
