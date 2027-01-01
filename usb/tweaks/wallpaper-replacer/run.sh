#!/bin/sh
# Replaces the stock GUI background with the user's picture.
# Launcher worker; shared runtime helpers are in ../../lib/.
set -u

mzd_worker_usage() {
    echo 'Usage: sh run.sh <install|uninstall|status|preflight>'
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
    install|uninstall|status|preflight)
        ;;
    *)
        echo 'Unknown action. Use install, uninstall, status or preflight.' >&2
        exit 1
        ;;
esac

SELF=$(readlink -f "$0") || exit 1
HERE=$(dirname "$SELF")
ROOT=$(CDPATH= cd "$HERE/../.." && pwd) || exit 1
case "${MZD_WORKER_DIRECT:-}:$ACTION" in
    1:*|*:preflight) ;;
    *) exec sh "$ROOT/installer.sh" action "$(basename "$HERE")" "$ACTION" ;;
esac

for library in manifest report system patch status; do
    file="$ROOT/lib/$library.sh"
    [ -f "$file" ] && [ ! -L "$file" ] && [ -r "$file" ] || {
        printf 'ERROR: Missing or unreadable library: %s\n' "$library" >&2
        exit 1
    }
    . "$file" || exit 1
done

mzd_manifest_load "$HERE/manifest.conf" || exit 1

PICTURE="${MZD_ORIGIN_USB:-$ROOT}/wallpapers/wallpaper.png"

# A failed md5sum is an inspection error, never evidence of altered content.
wallpaper_hash() (
    sum=$(md5sum "$1") || { printf 'Cannot read file: %s\n' "$1" >&2; exit 1; }
    sum=${sum%% *}
    [ "${#sum}" = 32 ] || { printf 'Cannot hash file: %s\n' "$1" >&2; exit 1; }
    printf '%s\n' "$sum"
)

# Prints the reason when $1 is not a complete 800 x 480 PNG of at most 1 MiB, or is the stock image.
wallpaper_check() (
    refuse() { printf '%s\n' "$1"; exit 1; }
    mzd_asset_readable "$1" ||
        refuse 'No picture found. Copy a PNG of 800 x 480 pixels, at most 1 MiB, to wallpapers/wallpaper.png on the USB drive.'
    # PNG signature, IHDR header, width and height.
    header=$(od -An -v -tx1 -N24 "$1" | tr -d ' \n')
    [ "$header" = 89504e470d0a1a0a0000000d4948445200000320000001e0 ] ||
        refuse 'wallpapers/wallpaper.png is not a PNG of 800 x 480 pixels.'
    size=$(wc -c < "$1") && [ "$size" -le 1048576 ] ||
        refuse 'wallpapers/wallpaper.png is larger than 1 MiB.'
    # The closing IEND chunk.
    [ "$(tail -c 12 "$1" | od -An -v -tx1 | tr -d ' \n')" = 0000000049454e44ae426082 ] ||
        refuse 'wallpapers/wallpaper.png is incomplete. Copy it to the USB drive again.'
    hash=$(wallpaper_hash "$1" 2>&1) || refuse "$hash"
    ! mzd_hash_matches "$hash" "$ORIGINAL" ||
        refuse 'wallpapers/wallpaper.png is the stock background. Use another picture.'
)

if [ "$ACTION" = preflight ]; then
    reason=$(wallpaper_check "$PICTURE") && exit 0
    printf 'block\t%s\n' "$reason"
    exit 1
fi

# Prints installed, uninstalled, unavailable or broken; reasons go to stderr.
wallpaper_state() (
    # Only a saved installation can be broken; otherwise the files are not ours.
    case "${MZD_PACKAGE_STATE:-}" in ''|installing) blocked=unavailable ;; *) blocked=broken ;; esac
    if [ ! -f "$APP" ] || [ -L "$APP" ]; then
        printf 'The background image is missing or is a symbolic link: %s\n' "$APP" >&2
        printf '%s\n' "$blocked"; exit 0
    fi
    current=$(wallpaper_hash "$APP") || exit 1
    backup=missing
    if [ -e "$APP.org" ] || [ -L "$APP.org" ]; then
        backup=invalid
        if [ -f "$APP.org" ] && [ ! -L "$APP.org" ]; then
            backup_hash=$(wallpaper_hash "$APP.org") || exit 1
            ! mzd_hash_matches "$backup_hash" "$ORIGINAL" || backup=valid
        fi
    fi
    if mzd_hash_matches "$current" "$ORIGINAL"; then
        state=uninstalled
    elif wallpaper_check "$APP" >/dev/null; then
        # The USB picture may have changed since Install, so any suitable picture counts as ours.
        state=installed
    else
        printf 'The background image is neither the stock one nor a picture this tweak could have installed; nothing overwritten: %s\n' "$APP" >&2
        printf '%s\n' "$blocked"; exit 0
    fi
    case "$state:$backup" in
        *:invalid)
            printf 'The backup is not the known stock background: %s.org\n' "$APP" >&2
            state=$blocked ;;
        installed:missing)
            printf 'The backup of the stock background is missing: %s.org\n' "$APP" >&2
            state=$blocked ;;
    esac
    printf '%s\n' "$state"
)

wallpaper_status() (
    status_restore_report=${MZD_REPORT:-}; status_restore_system=${MZD_SYSTEM:-}
    mzd_status_lock_available || mzd_fail 'Target is busy; retry status after the other operation.'
    mzd_require_assets "$SELF" "$HERE/manifest.conf" || exit 1
    mzd_require_tools awk md5sum cmp od tail tr wc || exit 1
    rc=0
    mzd_check_firmware "$FIRMWARE" || rc=$?
    case "$rc" in
        0) wallpaper_state ;;
        1) mzd_fail 'Cannot read the firmware version.' ;;
        *) mzd_status_emit unavailable "Requires firmware $FIRMWARE." ;;
    esac
)

# A process may still hold the replaced image open until the restart.
wallpaper_cleanup() {
    if [ "$COMMITTED" = 1 ]; then mzd_system_cleanup allow-busy-remount; else mzd_system_cleanup; fi
}

# mzd_patch_apply records a text diff, and GNU diff reports binary files as an error.
# For the two images it only needs to know whether they differ.
diff() {
    ! cmp -s "$3" "$4" || return 0
    echo 'The images differ.'
    return 1
}

# Fills the context that mzd_patch_prepare creates for text patches: $1 is the new
# content, $2 the current state.
wallpaper_prepare() {
    mkdir "$CONTEXT" "$CONTEXT/$ACTION" &&
        printf '%s\n' "$APP" > "$CONTEXT/target.path" &&
        printf '%s\n' "$ORIGINAL" > "$CONTEXT/original.md5" &&
        printf '%s\n' "$2" > "$CONTEXT/state" &&
        cp "$APP" "$CONTEXT/before.data" && cmp -s "$APP" "$CONTEXT/before.data" &&
        wallpaper_hash "$CONTEXT/before.data" > "$CONTEXT/before.md5" &&
        cp "$1" "$CONTEXT/$ACTION/target.data" && cmp -s "$1" "$CONTEXT/$ACTION/target.data" &&
        wallpaper_hash "$CONTEXT/$ACTION/target.data" > "$CONTEXT/desired.md5"
}

if [ "$ACTION" = status ]; then wallpaper_status; exit $?; fi
state=$(wallpaper_status) || exit 1
case "$state" in
    installed|uninstalled) ;;
    *) printf 'Action refused: %s. Nothing changed.\n' "$state" >&2; exit 1 ;;
esac

COMMITTED=0
mzd_begin "$SELF" "$ID" wallpaper_cleanup
CONTEXT="$MZD_REPORT/target"
mzd_system_begin
mzd_validate_firmware "$FIRMWARE" || exit 1
mzd_system_lock "$LOCK" || exit 1

# Repeat the MD5 checks under the lock: only the stock image or our own may be replaced.
state=$(wallpaper_state 2> "$MZD_REPORT/state-reason") || mzd_fail "Cannot inspect the background image. $(cat "$MZD_REPORT/state-reason")"
case "$state" in
    installed|uninstalled) ;;
    *) mzd_fail "$(cat "$MZD_REPORT/state-reason")" ;;
esac

mzd_report_start
case "$ACTION:$state" in
    install:installed|uninstall:uninstalled)
        COMMITTED=1
        MZD_SUCCESS="The background is already $state; nothing changed.
Reports: $MZD_REPORT"
        exit 0 ;;
    install:*)
        reason=$(wallpaper_check "$PICTURE") || mzd_fail "$reason"
        source=$PICTURE ;;
    uninstall:*) source="$APP.org" ;;
esac
wallpaper_prepare "$source" "$state" || mzd_fail 'Cannot prepare the background image on the USB drive. Nothing changed.'

mzd_system_watchdog_disable || exit 1
mzd_system_remount_rw / || exit 1
# Creates and verifies .org, checks free space, writes atomically and rolls back.
mzd_patch_apply "$CONTEXT" "$ACTION" || exit $?
COMMITTED=1
MZD_SUCCESS="$MZD_ACTION_LABEL completed. Restart to apply.
Reports: $MZD_REPORT"
