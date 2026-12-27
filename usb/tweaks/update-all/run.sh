#!/bin/sh
# Update All: drives the normal installer.sh actions, never edits head unit files itself.
# Menu tweaks first, then the rest: a plain Update where possible; what refuses it
# (e.g. a new GUI API) is removed and installed again as a group.
# The group and its settings are saved on the USB first, so Run continues after an interruption.
set -u
SELF=$(readlink -f "$0") || exit 1
HERE=$(dirname "$SELF")
ROOT=$(CDPATH= cd "$HERE/../.." && pwd) || exit 1
case "${1:-}" in
    status) printf 'uninstalled\n'; exit 0 ;;
    run) shift ;;
    *) printf 'Usage: sh run.sh <run|status>\n' >&2; exit 1 ;;
esac
. "$ROOT/lib/defines.sh" && . "$ROOT/lib/manifest.sh" && . "$ROOT/lib/packages.sh" &&
    . "$ROOT/lib/settings.sh" && . "$ROOT/lib/report.sh" || exit 1
TMP=$(mktemp -d /tmp/mzd-update-all.XXXXXX) || exit 1
trap 'rm -rf "$TMP"' 0
trap 'exit 130' INT
trap 'exit 143' TERM

if [ -z "${MZD_SETTINGS_FILE:-}" ]; then
    mzd_settings_normalize "$HERE/manifest.conf" "$@" > "$TMP/own" || exit 1
    MZD_SETTINGS_FILE=$TMP/own
fi
MODE=$(mzd_setting mode) || exit 1
# Not named PROGRESS: loading a manifest sets that one.
PROGRESS_FILE=${MZD_PROGRESS_FILE:-}
unset MZD_SETTINGS_FILE MZD_SETTINGS_LIVE MZD_PROGRESS_FILE
mzd_manifest_load "$HERE/manifest.conf" && mzd_check_firmware "$FIRMWARE" || {
    printf 'This firmware is not supported.\n' >&2; exit 1; }

STORE=$MZD_PACKAGE_STORE
WORK=$ROOT/exports/update-all
PENDING=$WORK/pending
say() { printf '%s\n' "$*"; }
stop() { say "STOPPED: $*" >&2; exit 1; }
step=0; total=1
progress() {
    step=$((step + 1)); [ "$step" -le "$total" ] || total=$step
    [ -n "$PROGRESS_FILE" ] || return 0
    printf '%s\n%s\n%s\n' "$((step - 1))" "$total" "$1" > "$PROGRESS_FILE.tmp.$$" && mv "$PROGRESS_FILE.tmp.$$" "$PROGRESS_FILE"
}
saved() { printf '%s\n' "$STORE/$1/package/tweaks/$1/manifest.conf"; }
usb() { printf '%s\n' "$ROOT/tweaks/$1/manifest.conf"; }
# field MANIFEST NAME: one loaded manifest value, without touching this shell's variables.
field() ( [ -f "$1" ] && mzd_manifest_load "$1" >/dev/null 2>&1 || exit 1; eval "printf '%s\n' \"\${$2:-}\"" )
is_gui() { [ "$(field "$1" TYPE)" = gui-extension ] || [ -n "$(field "$1" GUI_API)" ]; }
in_list() { case " $2 " in *" $1 "*) return 0 ;; esac; return 1; }
# Can the saved package lib of tweak $1 read manifest $2?
can_read() ( . "$STORE/$1/package/lib/manifest.sh" && mzd_manifest_load "$2" ) >/dev/null 2>&1
healthy() { [ -d "$STORE/$1" ] && [ "$(mzd_package_state "$STORE/$1")" = installed ]; }
act() {
    sh "$ROOT/installer.sh" action "$@" > "$TMP/out" 2>&1; rc=$?
    { printf '== %s (exit %s)\n' "$*" "$rc"; cat "$TMP/out"; } >> "$WORK/last-run.log"
    return $rc
}
reason() { grep -v '^$' "$TMP/out" | tail -n 1 | cut -c1-220; }

# Install every tweak of the saved group that is not there yet, in the saved order.
install_pending() {
    left=$(cat "$PENDING/order")
    while [ -n "$left" ]; do
        next=''; moved=0
        for id in $left; do
            if healthy "$id"; then moved=1; continue; fi
            if [ -e "$STORE/$id" ]; then stop "$id is in an incomplete state. Do NOT restart; open it in the installer and use Uninstall, then Run this again."; fi
            progress "Installing $id"
            set --
            while IFS= read -r line || [ -n "$line" ]; do
                [ -z "$line" ] || set -- "$@" "$line"
            done < "$PENDING/$id.settings"
            if act "$id" install "$@"; then
                say "Installed again: $id $(field "$(saved "$id")" VERSION)"; moved=1
            elif [ -e "$STORE/$id" ]; then
                say "$(reason)" >&2; stop "$id did not install completely. Do NOT restart."
            else next="$next $id"; fi
        done
        left=${next# }
        [ -z "$left" ] || [ "$moved" = 1 ] || {
            say "$(reason)" >&2
            stop "Not installed yet: $left. Their settings are saved on this USB; Run this again to continue."; }
    done
    rm -rf "$PENDING"; sync
}

# --- What is there to do -------------------------------------------------------
progress 'Checking installed tweaks'; step=0
todo=''; installed=''
for path in "$STORE"/*; do
    [ -d "$path" ] || continue
    id=${path##*/}; mzd_manifest_id "$id" || continue
    healthy "$id" || stop "$id is in an incomplete state; repair or uninstall it first."
    installed="$installed $id"
    have=$(field "$(saved "$id")" VERSION) || stop "Cannot read the saved package: $id"
    if [ ! -f "$(usb "$id")" ]; then say "Not on this USB, stays: $id $have"; continue; fi
    new=$(field "$(usb "$id")" VERSION) || stop "Cannot read the USB package: $id"
    if mzd_package_version_newer "$new" "$have"; then
        say "Newer on USB: $id $have -> $new"; todo="$todo $id"
    fi
done
[ ! -d "$PENDING" ] || say "Unfinished earlier run: $(tr '\n' ' ' < "$PENDING/order")"
if [ "$MODE" = list ]; then
    [ -n "$todo" ] || say 'Nothing to update.'
    exit 0
fi
if [ -z "$todo" ] && [ ! -d "$PENDING" ]; then say 'Everything is up to date.'; exit 0; fi

mkdir -p "$WORK" && : > "$WORK/last-run.log" || stop 'Cannot write to the USB.'
total=$(set -- $todo; echo $(($# + 1)))
if [ -d "$PENDING" ]; then
    if [ -f "$PENDING/ready" ]; then install_pending; else rm -rf "$PENDING"; fi
    # The tweaks put back just now are current already.
    rest=''; installed=''
    for id in $todo; do [ "$(field "$(saved "$id")" VERSION)" = "$(field "$(usb "$id")" VERSION)" ] || rest="$rest $id"; done
    todo=$rest
    for path in "$STORE"/*; do [ ! -d "$path" ] || installed="$installed ${path##*/}"; done
fi

# --- 1. Plain updates; repeat while one update makes another possible ------------
# Refused tweaks (nothing changed on them) are left in $left.
plain_updates() {
    left=$*
    while [ -n "$left" ]; do
        next=''; moved=0
        for id in $left; do
            new=$(field "$(usb "$id")" VERSION)
            [ "$(field "$(saved "$id")" VERSION)" != "$new" ] || { moved=1; continue; }
            progress "Updating $id"
            if act "$id" update "$new"; then say "Updated: $id $new"; moved=1
            elif [ "$rc" = 1 ] && healthy "$id" && [ "$(field "$(saved "$id")" VERSION)" != "$new" ]; then
                next="$next $id"
            else say "$(reason)" >&2; stop "$id failed during its update. Do NOT restart; see exports/update-all/last-run.log."; fi
        done
        left=${next# }
        [ "$moved" = 1 ] || break
    done
}

# --- 2. Replace tweaks as one group: remove all, then install all ------------------
replace_group() {
    say "Needs reinstall: $*"
    order=$(mzd_package_removal_order) || stop 'Cannot determine a safe order.'
    group=$*; gui=0
    for id in $group; do ! is_gui "$(saved "$id")" && ! is_gui "$(usb "$id")" || gui=1; done
    if [ "$gui" = 1 ]; then
        for id in $order; do in_list "$id" "$group" || ! is_gui "$(saved "$id")" || group="$group $id"; done
    fi
    # Tweaks that depend on a group member have to move with it.
    while :; do
        before=$group
        for id in $order; do
            in_list "$id" "$group" && continue
            for need in $(field "$(saved "$id")" REQUIRES); do
                if in_list "$need" "$group"; then group="$group $id"; break; fi
            done
        done
        [ "$group" != "$before" ] || break
    done
    # Everything must be able to come back before anything is removed.
    for id in $group; do
        [ -f "$(usb "$id")" ] || stop "$id would have to be reinstalled, but it is not on this USB. The remaining tweaks were not changed."
        new=$(field "$(usb "$id")" VERSION); have=$(field "$(saved "$id")" VERSION)
        [ "$new" = "$have" ] || mzd_package_version_newer "$new" "$have" || stop "$id is older on this USB ($have -> $new). The remaining tweaks were not changed."
        fw=$(field "$(usb "$id")" FIRMWARE); mzd_check_firmware "$fw" || stop "$id does not support this firmware."
        for other in $(field "$(usb "$id")" CONFLICTS); do
            [ ! -e "$STORE/$other" ] || stop "$id conflicts with the installed $other. The remaining tweaks were not changed."
        done
        for other in $order; do
            can_read "$id" "$(saved "$other")" || stop "The saved uninstaller of $id cannot read the newer $other. Use Tools > Restore System with \"Apps and menus only\", then install the tweaks again. The remaining tweaks were not changed."
        done
    done
    rm -rf "$PENDING"; mkdir -p "$PENDING" || stop 'Cannot write to the USB.'
    removal=''; back=''
    for id in $order; do in_list "$id" "$group" || continue; removal="$removal $id"; back="$id $back"; done
    for id in $removal; do
        old=$STORE/$id/package/settings.conf; [ -f "$old" ] || old=/dev/null
        mzd_settings_upgrade "$(usb "$id")" "$old" > "$PENDING/$id.settings" || stop "Cannot carry over the settings of $id."
    done
    printf '%s\n' $back > "$PENDING/order" && : > "$PENDING/ready" && sync || stop 'Cannot write to the USB.'
    total=$((step + 2 * $(set -- $group; echo $#) + later + 1))
    for id in $removal; do
        progress "Removing $id"
        if [ -n "$(field "$(saved "$id")" CONFIGS)" ]; then act "$id" uninstall --preserve-config; else act "$id" uninstall; fi || {
            say "$(reason)" >&2
            if healthy "$id"; then stop "$id could not be removed. Run this again to put the others back."; fi
            stop "$id failed during removal. Do NOT restart; see exports/update-all/last-run.log."; }
    done
    install_pending
}

# Menu tweaks go first: their old saved uninstallers read every installed manifest and
# stop halfway when another tweak was already updated to a manifest format they do not know.
menus=''; others=''; readable=1
for id in $todo; do
    if is_gui "$(saved "$id")" || is_gui "$(usb "$id")"; then menus="$menus $id"; else others="$others $id"; fi
done
for id in $installed; do
    is_gui "$(saved "$id")" || continue
    for other in $todo; do can_read "$id" "$(usb "$other")" || readable=0; done
done
later=$(set -- $others; echo $#)     # plain updates still to come after a replaced group
if [ -n "$menus" ]; then
    if [ "$readable" = 1 ]; then plain_updates $menus; else left=${menus# }; fi
    [ -z "$left" ] || replace_group $left
fi
later=0
if [ -n "$others" ]; then
    if [ "$readable" = 0 ] && [ -z "$menus" ]; then
        stop 'An installed menu tweak is too old to work next to these updates, and this USB has no newer version of it. Nothing was changed.'
    fi
    plain_updates $others
    [ -z "$left" ] || replace_group $left
fi
progress Done
say 'All done. Exit and Restart.'
