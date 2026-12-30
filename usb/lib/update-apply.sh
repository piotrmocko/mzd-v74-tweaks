#!/bin/sh
# Swap a staged installer update into place: sh update-apply.sh USB_ROOT
# Runs from a RAM copy and uses nothing from lib/, which it replaces. It can be
# interrupted at any point and run again. The old autorun.sh is replaced last,
# because it is what resumes an interrupted update.
# VERSION says "updating" from the first change to the last but one. Any other content then means
# that somebody copied an installer over the unfinished update.
# Exit: 0 applied, 1 not applied, 3 another update is running.
set -u
USB=$1
UPDATE="$USB/update"; NEW="$UPDATE/new"; OLD="$UPDATE/old"
LOCK=/tmp/mzd-update-apply.lock

[ -f "$UPDATE/ready" ] && [ -d "$NEW" ] || exit 1
if ! mkdir "$LOCK" 2>/dev/null; then
    owner=$(cat "$LOCK/pid" 2>/dev/null)
    case "$owner" in ''|*[!0-9]*) exit 3 ;; esac
    ! kill -0 "$owner" 2>/dev/null || exit 3
fi
printf '%s\n' "$$" > "$LOCK/pid"
trap 'rm -rf "$LOCK"' 0
trap 'exit 130' INT
trap 'exit 143' TERM

touch "$UPDATE/apply.log" 2>/dev/null || mount -o rw,remount "$USB" || exit 1
exec > "$UPDATE/apply.log" 2>&1
mkdir -p "$OLD" || exit 1

swap_folder() {
    if [ -e "$USB/$1" ]; then
        [ ! -e "$OLD/$1" ] && mv "$USB/$1" "$OLD/$1" || return 1
    fi
    mv "$NEW/$1" "$USB/$1"
}
mark_updating() { printf 'updating\n' > "$UPDATE/copy.tmp" && mv -f "$UPDATE/copy.tmp" "$USB/VERSION" && sync; }
begin() {
    cp "$USB/VERSION" "$UPDATE/copy.tmp" && mv -f "$UPDATE/copy.tmp" "$OLD/VERSION" && sync && mark_updating
}
swap_file() {
    if [ -e "$USB/$1" ]; then
        cp "$USB/$1" "$UPDATE/copy.tmp" && mv -f "$UPDATE/copy.tmp" "$OLD/$1" || return 1
    fi
    mv -f "$NEW/$1" "$USB/$1"
}
apply() {
    for path in "$NEW"/*; do
        [ -d "$path" ] || continue
        case "${path##*/}" in user|scripts|reports|exports|installer-logs|update) continue ;; esac
        swap_folder "${path##*/}" || return 1
    done
    sync
    for path in "$NEW"/*; do
        [ -f "$path" ] || continue
        case "${path##*/}" in
            autorun.sh|VERSION) continue ;;
            installer.conf) [ ! -e "$USB/installer.conf" ] || continue ;;
        esac
        swap_file "${path##*/}" || return 1
    done
    sync
    [ ! -f "$NEW/VERSION" ] || mv -f "$NEW/VERSION" "$USB/VERSION" || return 1
    sync
    [ ! -f "$NEW/autorun.sh" ] || swap_file autorun.sh
}
roll_back() {
    if [ ! -e "$NEW/VERSION" ]; then
        cp "$USB/VERSION" "$UPDATE/copy.tmp" && mv "$UPDATE/copy.tmp" "$NEW/VERSION" && sync && mark_updating || return 1
    fi
    for path in "$OLD"/*; do
        [ -e "$path" ] || continue
        name=${path##*/}
        [ "$name" != VERSION ] || continue
        if [ -d "$path" ]; then
            if [ -e "$USB/$name" ]; then
                [ ! -e "$NEW/$name" ] && mv "$USB/$name" "$NEW/$name" || return 1
            fi
            mv "$path" "$USB/$name" || return 1
        else
            # Keep new/ complete, so that a retry after a failed restore can still finish.
            if [ ! -e "$NEW/$name" ]; then
                cp "$USB/$name" "$UPDATE/copy.tmp" && mv "$UPDATE/copy.tmp" "$NEW/$name" || return 1
            fi
            mv -f "$path" "$USB/$name" || return 1
        fi
    done
    sync
    [ ! -f "$OLD/VERSION" ] || mv -f "$OLD/VERSION" "$USB/VERSION"
}
started() {
    for path in "$OLD"/*; do
        case "${path##*/}" in VERSION) ;; *) [ ! -e "$path" ] || return 0 ;; esac
    done
    return 1
}
# A copy made while tweaks/ was moved away does not contain the user's own tweaks.
keep_moved_tweaks() {
    [ -d "$NEW/tweaks" ] || return 0
    for path in "$OLD/tweaks"/*; do
        [ -d "$path" ] && [ ! -e "$USB/tweaks/${path##*/}" ] || continue
        mv "$path" "$USB/tweaks/" || return 1
    done
}

version=$(sed -n '1p' "$UPDATE/ready")
base=$(sed -n '2p' "$UPDATE/ready")
first_step=:
present=$(tr -d '\r' < "$USB/VERSION")
# Every installer copy has a VERSION, so only a power cut can have removed it.
[ -n "$present" ] || ! started || present=updating
if [ "$present" != updating ] && { [ "$present" != "$version" ] || [ -e "$NEW/VERSION" ]; }; then
    if started || [ "$present" != "$base" ]; then
        printf 'Version %s was copied to the USB drive after this update was downloaded; discarding the update.\n' "$present"
        keep_moved_tweaks && rm -f "$UPDATE/ready"
        exit 1
    fi
    for path in "$USB/exports/update-all/pending"/*/ready; do
        [ ! -e "$path" ] || { printf 'Update All is not finished; the update waits.\n'; exit 1; }
    done
    first_step=begin
fi
if $first_step && apply && sync && rm -f "$UPDATE/ready"; then
    rm -rf "$NEW"
    sync
    printf 'Applied version %s.\n' "$version"
    exit 0
fi
printf 'Could not apply version %s; restoring the previous files.\n' "$version"
if roll_back; then
    mv -f "$UPDATE/ready" "$UPDATE/failed"
    printf 'Previous version restored.\n'
else
    printf 'Restore incomplete; the update is retried at the next start.\n'
fi
sync
exit 1
