#!/bin/sh
# Update All: drives the normal installer.sh actions, never edits tweak or system files itself.
# Everything is checked and planned first. A tweak that cannot be updated is skipped with its
# reason. Only what a plain Update can never do (new GUI API, changed type, another tweak
# depends on it) is removed and installed again, as one group. The group and its settings are
# saved on the USB first, so Run finishes an interrupted group. A random mark on the head unit
# ties that list to this car until the group is complete.
# Exit codes: 0 done (skipped tweaks are listed), 1 stopped with every tweak on the car
# complete, 2 a tweak was left half changed: do not restart.
set -u
SELF=$(readlink -f "$0") || exit 1
HERE=$(dirname "$SELF")
ROOT=$(CDPATH= cd "$HERE/../.." && pwd) || exit 1
case "${1:-}" in
    ''|-h|--help)
        [ "$#" -le 1 ] || { printf 'Help takes no other arguments.\n' >&2; exit 1; }
        printf 'Usage: sh run.sh <run|status> [mode=update|list]\n'; exit 0 ;;
    status)
        [ "$#" = 1 ] || { printf 'status takes no other arguments.\n' >&2; exit 1; }
        printf 'uninstalled\n'; exit 0 ;;
    run) shift ;;
    *) printf 'Unsupported action. Use run or status.\n' >&2; exit 1 ;;
esac
. "$ROOT/lib/defines.sh" && . "$ROOT/lib/manifest.sh" && . "$ROOT/lib/packages.sh" &&
    . "$ROOT/lib/settings.sh" && . "$ROOT/lib/report.sh" && . "$ROOT/lib/version.sh" && . "$ROOT/lib/system-check.sh" || exit 1
changing=0
interrupted() { [ "$changing" = 0 ] || exit 2; exit "$1"; }
TMP=$(mktemp -d /tmp/mzd-update-all.XXXXXX) || exit 1
trap 'rm -rf "$TMP"' 0
trap 'interrupted 130' INT
trap 'interrupted 143' TERM

if [ -z "${MZD_SETTINGS_FILE:-}" ]; then
    mzd_settings_normalize "$HERE/manifest.conf" "$@" > "$TMP/own" || exit 1
    MZD_SETTINGS_FILE=$TMP/own
elif [ "$#" != 0 ]; then
    printf 'Settings are supplied either by the launcher or as arguments, not both.\n' >&2; exit 1
fi
MODE=$(mzd_setting mode) || exit 1
# Not named PROGRESS: loading a manifest sets that one.
PROGRESS_FILE=${MZD_PROGRESS_FILE:-}
unset MZD_SETTINGS_FILE MZD_SETTINGS_LIVE MZD_PROGRESS_FILE

STORE=$MZD_PACKAGE_STORE
WORK=$ROOT/exports/update-all
# The unfinished group of this car is in pending/<content of MARK>. Another car has no such mark,
# and Restore System removes it as a leftover together with the tweaks.
MARK=$MZD_PACKAGE_MOUNT/mzd-tweaks/update-all.id
mark() (
    [ -f "$MARK" ] && [ ! -L "$MARK" ] && value=$(cat "$MARK") && [ "${#value}" = 20 ] || exit 1
    case "$value" in *[!0-9a-f]*) exit 1 ;; esac
    printf '%s\n' "$value"
)
PENDING=$WORK/pending/$(mark || echo none)
RESTORE_HINT='Use Tools > Restore System with "Apps and menus only", then install the tweaks again.'
say() { printf '%s\n' "$*"; }
stop() { say "STOPPED: $*" >&2; exit 1; }
critical() { say "STOPPED: $* Do NOT restart; see exports/update-all/last-run.log." >&2; exit 2; }

# --- Progress: "3/7" is the third of seven steps; 0/0 is a phase without a count ---
step=0; total=0
show() {
    [ -n "$PROGRESS_FILE" ] || return 0
    printf '%s\n%s\n%s\n' "$1" "$2" "$3" > "$PROGRESS_FILE.tmp.$$" && mv "$PROGRESS_FILE.tmp.$$" "$PROGRESS_FILE"
}
progress() { step=$((step + 1)); [ "$step" -le "$total" ] || total=$step; show "$step" "$total" "$1"; }

# --- Small helpers ------------------------------------------------------------------
saved() { printf '%s\n' "$STORE/$1/package/tweaks/$1/manifest.conf"; }
usb() { printf '%s\n' "$ROOT/tweaks/$1/manifest.conf"; }
# field MANIFEST NAME: one manifest value, without touching this shell's variables.
field() (
    [ -f "$1" ] && mzd_manifest_load "$1" >/dev/null 2>&1 || exit 1
    case "$2" in
        NAME) printf '%s\n' "$NAME" ;;
        VERSION) printf '%s\n' "$VERSION" ;;
        TYPE) printf '%s\n' "$TYPE" ;;
        GUI_API) printf '%s\n' "$GUI_API" ;;
        REQUIRES) printf '%s\n' "$REQUIRES" ;;
        CONFIGS) printf '%s\n' "$CONFIGS" ;;
        *) exit 1 ;;
    esac
)
name() { label=$(field "$(usb "$1")" NAME) || label=$(field "$(saved "$1")" NAME) || label=''; printf '%s\n' "${label:-$1}"; }
is_gui() { [ "$(field "$1" TYPE)" = gui-extension ] || [ -n "$(field "$1" GUI_API)" ]; }
in_list() { case " $2 " in *" $1 "*) return 0 ;; esac; return 1; }
count() { printf '%s\n' "$#"; }
present() { [ -e "$STORE/$1" ] || [ -L "$STORE/$1" ]; }
healthy() { [ -d "$STORE/$1" ] && [ ! -L "$STORE/$1" ] && [ "$(mzd_package_state "$STORE/$1")" = installed ]; }
# brief FILE: the last two useful lines of an output, as one line.
brief() {
    text=$(tr '\t\r' '  ' < "$1" | grep -v -e '^ *$' -e '^Nothing has been changed' -e '^Previous version recovery' |
        tail -n 2 | tr '\n' ' ' | sed 's/ *$//' | cut -c1-240)
    printf '%s\n' "${text:-No reason was reported.}"
}
# newer ID: is the USB version newer than the installed one?
newer() { mzd_package_version_newer "$(field "$(usb "$1")" VERSION)" "$(field "$(saved "$1")" VERSION)"; }
act() {
    changing=1
    sh "$ROOT/installer.sh" action "$@" > "$TMP/out" 2>&1; rc=$?
    { printf '== %s (exit %s)\n' "$*" "$rc"; cat "$TMP/out"; } >> "$WORK/last-run.log"
    rm -f "$TMP"/read.*
    return $rc
}
skipped=''
list_skipped() {
    [ -n "$skipped" ] || return 0
    say "Skipped, not changed ($(count $skipped)):"
    for id in $skipped; do say "- $(name "$id"): $(cat "$TMP/skip.$id")"; done
}
skip() { in_list "$1" "$skipped" || { skipped="$skipped $1"; printf '%s\n' "$2" > "$TMP/skip.$1"; }; }

# --- What is installed, and is it intact? ----------------------------------------------
# The saved worker's own status finds damaged files on the head unit, shared menu support included.
deep_status() (
    result=$(mzd_package_status "$1") && [ "$result" = installed ] || exit 1
    MZD_ORIGIN_USB=$ROOT; MZD_WORKER_DIRECT=1
    result=$(mzd_package_worker "$STORE/$1" status) && [ "$result" = installed ] || {
        printf 'Its files on the head unit are missing or changed (%s).\n' "${result:-no state}" >&2; exit 1; }
)
scan() {
    installed=''; menus=''; damaged=''; menu_damage=''; blocked=''
    for path in "$STORE"/*; do
        [ -e "$path" ] || [ -L "$path" ] || continue
        id=${path##*/}
        # The installer refuses every install and update while one of these exists.
        if ! mzd_manifest_id "$id" || [ ! -d "$path" ] || [ -L "$path" ]; then
            blocked="$blocked
- $id: not a saved installation."; continue
        fi
        show 0 0 "Checking $(name "$id")"
        if ! healthy "$id"; then
            blocked="$blocked
- $(name "$id"): it is in an incomplete state."; continue
        fi
        if ! mzd_package_check "$path" > "$TMP/out" 2>&1; then
            blocked="$blocked
- $(name "$id"): $(brief "$TMP/out")"; continue
        fi
        installed="$installed $id"
        ! is_gui "$(saved "$id")" || menus="$menus $id"
        if ! deep_status "$id" > "$TMP/out" 2>&1; then
            damaged="$damaged $id"; brief "$TMP/out" > "$TMP/damage.$id"
            say "Damaged, will not be touched: $(name "$id"): $(cat "$TMP/damage.$id")"
            ! in_list "$id" "$menus" || menu_damage=$id
        fi
    done
}

# --- What stands in the way of a tweak? ---------------------------------------------------
# Menu tweaks read every installed manifest when they are removed. An older saved one stops
# halfway if another tweak already has a manifest format it does not know.
# can_read MENU ID: can the saved copy of MENU read the USB manifest of ID?
can_read() {
    [ -f "$TMP/read.$1.$2" ] || {
        if ( . "$STORE/$1/package/lib/manifest.sh" && mzd_manifest_load "$(usb "$2")" ) >/dev/null 2>&1
        then echo yes; else echo no; fi > "$TMP/read.$1.$2"; }
    [ "$(cat "$TMP/read.$1.$2")" = yes ]
}
# readers ID FRESH: installed menu tweaks that cannot read the USB version of ID. FRESH ones
# will have the current reader by then.
readers() {
    for menu in $menus; do
        [ "$menu" = "$1" ] || in_list "$menu" "$2" || can_read "$menu" "$1" || printf '%s\n' "$menu"
    done
}
# The installer's own check: is the menu support on the car too old for the USB version of ID?
api_too_old() {
    [ -f "$TMP/api.$1" ] || {
        if [ -n "$menus" ] && is_gui "$(usb "$1")" && ! (
            . "$ROOT/lib/gui-extension.sh" && . "$ROOT/lib/gui-services.sh" || exit 0
            HERE=$ROOT/tweaks/$1
            mzd_manifest_load "$HERE/manifest.conf" && mzd_gui_capabilities ) >/dev/null 2>&1
        then echo yes; else echo no; fi > "$TMP/api.$1"; }
    [ "$(cat "$TMP/api.$1")" = yes ]
}
# Installed tweaks that require ID or live inside its files (as in mzd_package_dependents).
dependents() {
    [ -f "$TMP/dependents.$1" ] || {
        for other in $installed; do
            [ "$other" != "$1" ] && present "$1" || continue
            if in_list "$1" "$(field "$(saved "$other")" REQUIRES)" ||
                ! awk -F "$(printf '\t')" 'NR==FNR {if($1=="create" || $1=="shim")owned[$2]=1; next}
                    {for(p in owned)if(p==$2 || index($2,p "/")==1)bad=1} END {exit bad}' \
                    "$STORE/$1/paths.tsv" "$STORE/$other/paths.tsv"
            then printf '%s\n' "$other"; fi
        done > "$TMP/dependents.$1"; }
    cat "$TMP/dependents.$1"
}
# A plain Update always refuses these, and a reinstall solves exactly these.
needs_reinstall() {
    [ "$(field "$(saved "$1")" TYPE)" != "$(field "$(usb "$1")" TYPE)" ] || api_too_old "$1" || [ -n "$(dependents "$1")" ]
}
# expand ID...: sets $grown to these tweaks and all that have to be reinstalled with them.
expand() {
    grown=$*
    while :; do
        before=$grown
        for member in $before; do
            more="$(readers "$member" "$grown") $(dependents "$member")"
            ! api_too_old "$member" || more="$more $menus"
            for other in $more; do in_list "$other" "$grown" || grown="$grown $other"; done
        done
        [ "$grown" != "$before" ] || break
    done
}

# --- Can a group come back? Checked completely before anything is removed ---------------------
# after/: the store as it will be once the group is installed again: ownership records, and links
# to the packages because the installer's checks read the manifests of all installed tweaks.
future_store() {
    rm -rf "$TMP/after"; mkdir "$TMP/after" || exit 1
    for other in $installed; do
        in_list "$other" "$group" || { mkdir "$TMP/after/$other" && ln -s "$STORE/$other/package" "$TMP/after/$other/package" &&
            cp "$STORE/$other/paths.tsv" "$TMP/after/$other/paths.tsv"; } || exit 1
    done
    for other in $group; do
        package=$TMP/after/$other/package
        mkdir -p "$package/tweaks" && ln -s "$ROOT/lib" "$package/lib" && ln -s "$ROOT/tweaks/$other" "$package/tweaks/$other" || exit 1
        # Ownership can depend on the settings. check_member reports what fails here.
        ! new_settings "$other" >/dev/null 2>&1 || cp "$TMP/normalized.$other" "$package/settings.conf" || exit 1
        mzd_package_paths "$package/tweaks/$other" > "$TMP/after/$other/paths.tsv" 2>/dev/null || : > "$TMP/after/$other/paths.tsv"
    done
}
# The installer's own requirement, conflict, path and config checks, against that future.
future_check() (
    MZD_PACKAGE_STORE=$TMP/after
    mzd_package_check() { :; }
    mzd_package_state() { [ -d "$1" ] && echo installed; }
    mzd_package_worker() { in_list "${1##*/}" "$damaged" || echo installed; }
    source=$ROOT/tweaks/$1
    mzd_package_paths "$TMP/after/$1/package/tweaks/$1" > "$TMP/incoming" && mzd_package_paths_ok "$TMP/incoming" || {
        mzd_package_error 'Its file list is invalid.'; exit 1; }
    mzd_package_install_paths "$TMP/incoming" "$TMP/after/$1" && mzd_package_requirements "$source" || exit 1
    mzd_manifest_load "$source/manifest.conf" || exit 1
    if [ -n "$CONFIGS" ]; then . "$ROOT/lib/config-data.sh" && mzd_config_preflight "$source" || exit 1
    elif [ -e "$MZD_PACKAGE_MOUNT/mzd-tweaks/config-owners/$1.tsv" ]; then
        mzd_package_error 'Its kept configuration is not known to the new version; uninstall it completely first.'; exit 1
    fi
)
# Settings to install ID with: from the unfinished run, else carried over from the saved version.
new_settings() (
    id=$1; values=$TMP/settings.$id
    if [ -f "$PENDING/$id.settings" ] && [ "$resuming" = 1 ]; then cp "$PENDING/$id.settings" "$values" || exit 1
    else mzd_settings_upgrade "$(usb "$id")" "$STORE/$id/package/settings.conf" > "$values" || exit 1; fi
    set --
    while IFS= read -r line || [ -n "$line" ]; do [ -z "$line" ] || set -- "$@" "$line"; done < "$values"
    mzd_settings_normalize "$(usb "$id")" "$@" > "$TMP/normalized.$id"
)
# Copy the package next to the installed ones like the installer does, with the same space,
# override, preflight and validate-install checks, and delete that copy again.
stage_check() (
    id=$1; stage=$STORE/.stage-$id-$$
    mzd_package_storage || exit 1
    mkdir "$MZD_PACKAGE_LOCK" 2>/dev/null || { mzd_package_error 'Another package operation or Restore is active.'; exit 1; }
    trap 'rm -rf "$stage"; rmdir "$STORE" "$MZD_PACKAGE_LOCK" 2>/dev/null || :' 0
    trap 'exit 1' INT TERM
    MZD_SETTINGS_FILE=$TMP/normalized.$id; MZD_WORKER_DIRECT=1; MZD_ORIGIN_USB=$ROOT
    while [ "$MZD_ORIGIN_USB" != / ] && ! grep -q " $MZD_ORIGIN_USB " "$MZD_PACKAGE_MOUNTS"; do MZD_ORIGIN_USB=$(dirname "$MZD_ORIGIN_USB"); done
    export MZD_SETTINGS_FILE MZD_WORKER_DIRECT MZD_ORIGIN_USB
    mzd_manifest_load "$(usb "$id")" || exit 1
    [ "$ID" = "$id" ] || { mzd_package_error 'Manifest ID differs from its folder.'; exit 1; }
    mzd_check_firmware "$FIRMWARE" || { mzd_package_error 'It does not support this firmware.'; exit 1; }
    if [ -n "$SHIM_ASSET" ]; then
        . "$ROOT/lib/shim.sh" && mzd_asset_readable "$ROOT/tweaks/$id/$SHIM_ASSET" && mzd_shim_elf "$ROOT/tweaks/$id/$SHIM_ASSET" || {
            mzd_package_error 'Unsupported or missing shim asset.'; exit 1; }
        mzd_shim_compat || exit 1
    fi
    mzd_package_stage "$ROOT" "$stage" "$id" "$VERSION" || exit 1
    [ "$TYPE" = gui-extension ] || [ -n "$COMPONENTS" ] || exit 0
    # Every menu tweak leaves first, so the old shared support is gone by then. scan checked it.
    [ "$2" = 0 ] || printf '\nmzd_gui_capabilities() { :; }\nmzd_gui_support() { :; }\nmzd_gui_startup_ok() { :; }\n' >> "$stage/package/lib/gui-services.sh"
    mzd_package_exec_worker "$stage/package/tweaks/$id/run.sh" validate-install
)
# Menu tweaks share files: while one is damaged, none may be removed or added, before or after the update.
menu_blocked() { [ -n "$menu_damage" ] && { in_list "$1" "$menus" || is_gui "$(usb "$1")"; }; }
why() { printf '%s\n' "$*" > "$TMP/why"; return 1; }
# can_leave ID: is ID on this USB, and can its installed version be removed? The reason goes to why.
can_leave() {
    [ -f "$(usb "$1")" ] || { why 'it is not on this USB.'; return 1; }
    new=$(field "$(usb "$1")" VERSION) || { why 'its USB package cannot be read.'; return 1; }
    if present "$1"; then
        have=$(field "$(saved "$1")" VERSION)
        [ "$new" = "$have" ] || newer "$1" || { why "it is older on this USB ($have -> $new)."; return 1; }
        ! in_list "$1" "$damaged" || { why "it is damaged: $(cat "$TMP/damage.$1")"; return 1; }
        if in_list "$1" "$menus"; then
            for other in $installed; do
                ( . "$STORE/$1/package/lib/manifest.sh" && mzd_manifest_load "$(saved "$other")" ) >/dev/null 2>&1 ||
                    { why "its saved uninstaller cannot read the newer $(name "$other"). $RESTORE_HINT"; return 1; }
            done
        fi
    fi
    if menu_blocked "$1"; then why "the menu tweak $(name "$menu_damage") is damaged."; return 1; fi
}
# check_member ID: can ID be installed again with $group?
check_member() {
    show 0 0 "Checking $(name "$1")"
    new_settings "$1" > "$TMP/out" 2>&1 && future_check "$1" > "$TMP/out" 2>&1 || { why "$(brief "$TMP/out")"; return 1; }
    all=0; if [ -n "$menus" ]; then all=1; for other in $menus; do in_list "$other" "$group" || all=0; done; fi
    [ -f "$TMP/staged.$1.$all" ] || {
        stage_check "$1" "$all" > "$TMP/out" 2>&1 || { why "$(brief "$TMP/out")"; return 1; }
        : > "$TMP/staged.$1.$all"; }
}
# Room for all new packages together, after the old ones are gone.
space_check() (
    grow=1024
    for id in $group; do
        for path in "$ROOT/tweaks/$id" "$ROOT/lib" "$ROOT/user/$id"; do
            [ ! -d "$path" ] || grow=$((grow + $(du -sk "$path" | awk '{print $1; exit}')))
        done
        ! present "$id" || grow=$((grow - $(du -sk "$STORE/$id" | awk '{print $1; exit}')))
    done
    df -Pk "$MZD_PACKAGE_MOUNT" | awk -v needed="$grow" 'NR==2 {reserve=$2/10; if(reserve<65536)reserve=65536; ok=($4-needed>=reserve)} END {exit !ok}'
)
check_group() {
    bad=''
    for id in $group; do can_leave "$id" || { bad=$id; return 1; }; done
    future_store
    for id in $group; do check_member "$id" || { bad=$id; return 1; }; done
    space_check || { why 'there is not enough persistent space.'; return 1; }
}

# --- The plan --------------------------------------------------------------------------
# settle: largest group from $seeds that can come back. Others go to $rejected with a reason.
settle() {
    while [ -n "$seeds" ]; do
        expand $seeds; group=$grown
        ! check_group || return 0
        reason=$(cat "$TMP/why"); keep=''
        for seed in $seeds; do
            expand "$seed"
            if [ -n "$bad" ] && ! in_list "$bad" "$grown"; then keep="$keep $seed"; continue; fi
            rejected="$rejected $seed"
            if [ -z "$bad" ] || [ "$bad" = "$seed" ]; then printf '%s\n' "$reason"
            else printf '%s\n' "$(name "$bad") would have to be reinstalled with it, but $reason"; fi > "$TMP/reject.$seed"
        done
        keep=${keep# }
        [ "$keep" != "$seeds" ] || stop 'Cannot plan a safe reinstall. Nothing was changed.'
        seeds=$keep
    done
    group=''
}
# plan: from $todo to $group (reinstalled first) and $plain (then updated, in this order).
plan() {
    needs=''; rejected=''; extra=''
    for id in $todo; do
        if in_list "$id" "$damaged"; then skip "$id" "it is damaged: $(cat "$TMP/damage.$id") Uninstall it and install it again."
        elif menu_blocked "$id"; then
            skip "$id" "the menu tweak $(name "$menu_damage") is damaged; repair that one first."
        elif needs_reinstall "$id"; then needs="$needs $id"; fi
    done
    while :; do
        seeds=''
        for id in $needs $extra; do in_list "$id" "$rejected $seeds" || seeds="$seeds $id"; done
        seeds=${seeds# }; group=''; settle
        for id in $needs; do ! in_list "$id" "$rejected" || skip "$id" "$(cat "$TMP/reject.$id")"; done
        # Order the plain updates so that every menu tweak can read what is installed next to it.
        plain=''; rest=''
        for id in $todo; do in_list "$id" "$group $skipped" || rest="$rest $id"; done
        while [ -n "$rest" ]; do
            wait=''; moved=0
            for id in $rest; do
                if [ -n "$(readers "$id" "$group $plain")" ]; then wait="$wait $id"; else plain="$plain $id"; moved=1; fi
            done
            rest=$wait; [ "$moved" = 1 ] || break
        done
        [ -n "$rest" ] || break
        # An old menu tweak is in the way: reinstall it as well, or skip what it cannot read.
        dropped=0
        for id in $rest; do
            for menu in $(readers "$id" "$group $plain"); do
                in_list "$menu" "$rejected" || continue
                skip "$id" "the installed menu tweak $(name "$menu") is too old to work next to it, and it cannot be reinstalled: $(cat "$TMP/reject.$menu")"
                dropped=1; break
            done
        done
        if [ "$dropped" = 1 ]; then extra=''; continue; fi
        for id in $rest; do extra="$extra $(readers "$id" "$group $plain" | tr '\n' ' ')"; done
    done
}

# --- Doing it ----------------------------------------------------------------------------
# Remove what is left of $group, then note that everything still installed is new.
remove_group() {
    for id in $order; do
        in_list "$id" "$group" && present "$id" || continue
        progress "Removing $(name "$id")"
        # Written first: a tweak that is gone without this note was removed by the user.
        : > "$PENDING/$id.removing" && sync || stop 'Cannot write to the USB. Run this again to put the tweaks back.'
        if [ -n "$(field "$(saved "$id")" CONFIGS)" ]; then act "$id" uninstall --preserve-config; else act "$id" uninstall; fi || {
            say "$(brief "$TMP/out")" >&2
            [ "$rc" = 1 ] && healthy "$id" || critical "$(name "$id") failed during its removal."
            rm -f "$PENDING/$id.removing"
            stop "$(name "$id") could not be removed. Run this again: it finishes the removal and puts the others back."; }
    done
    : > "$PENDING/removed" && sync || stop 'Cannot write to the USB. Run this again to put the tweaks back.'
}
install_group() {
    left=''
    for id in $back; do if present "$id"; then : > "$PENDING/$id.done"; else left="$left $id"; fi; done
    tried=''
    while [ -n "$left" ]; do
        next=''; moved=0
        for id in $left; do
            in_list "$id" "$tried" || { tried="$tried $id"; progress "Installing $(name "$id")"; }
            set --
            while IFS= read -r line || [ -n "$line" ]; do [ -z "$line" ] || set -- "$@" "$line"; done < "$PENDING/$id.settings"
            if act "$id" install "$@"; then : > "$PENDING/$id.done"; sync; say "Installed again: $(name "$id") $(field "$(saved "$id")" VERSION)"; moved=1
            elif [ "$rc" = 1 ] && ! present "$id"; then next="$next $id"; brief "$TMP/out" > "$TMP/skip.$id"
            else say "$(brief "$TMP/out")" >&2; critical "$(name "$id") did not install completely."; fi
        done
        left=$next
        [ -z "$left" ] || [ "$moved" = 1 ] || {
            for id in $left; do say "- $(name "$id"): $(cat "$TMP/skip.$id")" >&2; done
            stop 'These tweaks are not installed at the moment. Their settings are saved on this USB; Run this again, or install them one by one.'; }
    done
    forget
}
replace_group() {
    say "Needs reinstall: $(names $group)"
    back=''
    for id in $order; do ! in_list "$id" "$group" || back="$id $back"; done
    value=$(dd if=/dev/urandom bs=64 count=1 2>/dev/null | md5sum | cut -c1-20)
    printf '%s\n' "$value" > "$MARK" && sync && [ "$(mark)" = "$value" ] || {
        rm -f "$MARK"; stop 'Cannot write to the persistent storage. Nothing was changed.'; }
    PENDING=$WORK/pending/$value
    mkdir -p "$PENDING" || stop 'Cannot write to the USB. Nothing was changed.'
    for id in $group; do cp "$TMP/settings.$id" "$PENDING/$id.settings" || stop 'Cannot write to the USB. Nothing was changed.'; done
    printf '%s\n' $back > "$PENDING/order" && sync && : > "$PENDING/ready" && sync || stop 'Cannot write to the USB. Nothing was changed.'
    remove_group
    install_group
}
# Plain updates; a refusal changes nothing. Repeat while one update may make another possible.
plain_updates() {
    left=$plain; tried=''
    while [ -n "$left" ]; do
        next=''; moved=0
        for id in $left; do
            in_list "$id" "$tried" || { tried="$tried $id"; progress "Updating $(name "$id")"; }
            menu=$(readers "$id" '' | head -n 1)
            if [ -n "$menu" ]; then
                next="$next $id"; say "the installed menu tweak $(name "$menu") is too old to work next to it." > "$TMP/refused.$id"; continue
            fi
            new=$(field "$(usb "$id")" VERSION)
            if act "$id" update "$new"; then say "Updated: $(name "$id") $new"; moved=1
            elif [ "$rc" = 1 ] && healthy "$id" && [ "$(field "$(saved "$id")" VERSION)" != "$new" ]; then
                next="$next $id"; brief "$TMP/out" > "$TMP/refused.$id"
            else say "$(brief "$TMP/out")" >&2; critical "$(name "$id") failed during its update."; fi
        done
        left=$next
        [ "$moved" = 1 ] || break
    done
    for id in $left; do skip "$id" "$(cat "$TMP/refused.$id")"; done
}

# --- An unfinished group of an earlier run -----------------------------------------------------
# pending_ids FOLDER: the tweaks of that list. Without "ready" nothing had been removed yet.
# The list survives a lost order file.
pending_ids() {
    [ -f "$1/ready" ] || return 0
    if [ -s "$1/order" ]; then cat "$1/order"
    else for path in "$1"/*.settings; do path=${path##*/}; printf '%s\n' "${path%.settings}"; done; fi |
        while IFS= read -r id || [ -n "$id" ]; do ! mzd_manifest_id "$id" || [ ! -f "$1/$id.settings" ] || printf '%s\n' "$id"; done
}
names() { for id in "$@"; do name "$id"; done | tr '\n' ',' | sed 's/,$//; s/,/, /g'; }
# The list is done with. The mark goes last: alone it means nothing.
forget() { rm -rf "$PENDING"; rmdir "$WORK/pending" 2>/dev/null; sync; rm -f "$MARK"; rmdir "${MARK%/*}" 2>/dev/null; sync; }
# Lists of other cars stay on the USB for them, but are never used here.
foreign_lists() {
    for path in "$WORK"/pending/*/ready; do
        path=${path%/ready}
        [ -f "$path/ready" ] && [ "$path" != "$PENDING" ] || continue
        say "Ignored, not a list of this car as it is now: unfinished reinstall of $(names $(pending_ids "$path")). If no other car needs it, delete exports/update-all/pending/${path##*/} on this USB."
    done
}
# drop_removed: takes out of $back what the user has uninstalled since, and what requires that.
drop_removed() {
    keep=''; gone=''
    for id in $back; do
        if present "$id" || { [ -f "$PENDING/$id.removing" ] && [ ! -f "$PENDING/$id.done" ]; }; then keep="$keep $id"
        else gone="$gone $id"; say "Uninstalled since the earlier run, stays uninstalled: $(name "$id")"; fi
    done
    while :; do
        back=$keep; keep=''
        for id in $back; do
            missing=''
            present "$id" || for other in $(field "$(usb "$id")" REQUIRES); do
                present "$other" || in_list "$other" "$back" || missing=$other
            done
            if [ -z "$missing" ]; then keep="$keep $id"
            else gone="$gone $id"; say "Not installed again: $(name "$id") requires $(name "$missing"), which is no longer installed."; fi
        done
        [ "$keep" != "$back" ] || break
    done
}
find_updates() {
    todo=''
    for id in $installed; do
        [ -f "$(usb "$id")" ] && field "$(usb "$id")" VERSION >/dev/null && newer "$id" && todo="$todo $id"
    done
}
resume() {
    resuming=1; group=$back; rejected=''
    if [ ! -f "$PENDING/removed" ]; then
        check_group || stop "The unfinished reinstall cannot continue: ${bad:+$(name "$bad"): }$(cat "$TMP/why") Nothing more was changed; correct this and Run again."
    fi
    find_updates; total=0
    for id in $back; do
        if ! present "$id"; then total=$((total + 1)); elif [ ! -f "$PENDING/removed" ]; then total=$((total + 2)); fi
    done
    for id in $todo; do in_list "$id" "$group" || total=$((total + 1)); done
    [ -f "$PENDING/removed" ] || remove_group
    install_group
    resuming=0; changed=1
    rm -f "$TMP"/api.* "$TMP"/dependents.* "$TMP"/staged.* "$TMP"/damage.* "$TMP"/skip.*
}

# --- Main --------------------------------------------------------------------------------
resuming=0; changed=0
show 0 0 'Checking installed tweaks'
back=$(pending_ids "$PENDING" | tr '\n' ' ')
scan
foreign_lists
drop_removed
[ -z "$back" ] || say "Unfinished earlier run: $(names $back)"
if [ -n "$blocked" ]; then
    if [ "$MODE" != list ] && [ -n "$back" ]; then
        critical "An earlier run was interrupted while changing a tweak:$blocked
Close and open the installer again, Uninstall that tweak and keep its configuration if it asks, then Run this again."
    fi
    stop "The installer refuses every update until this is repaired or uninstalled:$blocked
If you uninstall it, keep its configuration if it asks. Nothing was changed."
fi
if [ "$MODE" = update ]; then
    mzd_system_check_allows_install "$ROOT" 2> "$TMP/out" || stop "$(cat "$TMP/out") Nothing was changed."
    mkdir -p "$WORK" && : > "$WORK/last-run.log" || stop 'Cannot write to the USB. Nothing was changed.'
    for id in $gone; do rm -f "$PENDING/$id.settings"; done
    if [ -n "$back" ]; then
        order=$(mzd_package_removal_order) || stop 'Cannot determine a safe order. Nothing was changed.'
        resume; scan
        [ -z "$blocked" ] || critical "A tweak is damaged after the reinstall:$blocked"
    elif [ -d "$PENDING" ]; then forget; fi
fi

find_updates
for id in $installed; do
    have=$(field "$(saved "$id")" VERSION)
    if [ ! -f "$(usb "$id")" ]; then say "Not on this USB, stays: $(name "$id") $have"
    elif ! new=$(field "$(usb "$id")" VERSION); then skip "$id" 'its USB package cannot be read.'
    elif in_list "$id" "$todo"; then say "Newer on USB: $(name "$id") $have -> $new"; fi
done
if [ "$MODE" = list ]; then
    list_skipped
    [ -n "$todo" ] || say 'Nothing to update.'
    exit 0
fi
if [ -n "$todo" ]; then
    order=$(mzd_package_removal_order) || stop 'Cannot determine a safe order. Nothing was changed.'
    plan
    total=$((step + 2 * $(count $group) + $(count $plain)))
    if [ -n "$group" ]; then replace_group; changed=1; fi
    plain_updates
    for id in $todo; do in_list "$id" "$skipped" || changed=1; done
fi
show "$step" "$total" 'Finished'
list_skipped
if [ "$changed" = 1 ]; then
    # Asks the launcher for a restart; it does not show this line.
    say 'MZD_REBOOT_REQUIRED'
    say 'All done. Exit and Restart.'
elif [ -n "$skipped" ]; then say 'Nothing was updated.'
else say 'Everything is up to date.'; fi
