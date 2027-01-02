#!/bin/sh
# Restore System handles the .org files; this hook verifies image ownership.
set -u
[ "$#" = 1 ] || { printf 'Usage: sh reset.sh <check|prepare|finish>\n' >&2; exit 1; }
case "$1" in
    check|prepare|finish) phase=$1 ;;
    *) printf 'Unknown reset phase: %s\n' "$1" >&2; exit 1 ;;
esac
SELF=$(readlink -f "$0") || exit 1
HERE=$(dirname "$SELF")
ROOT=$(CDPATH= cd "$HERE/../.." && pwd) || exit 1
for lib in report system manifest settings packages shim restore; do
    . "$ROOT/lib/$lib.sh" || { printf 'Cannot load library: %s\n' "$lib" >&2; exit 1; }
done
camera_reset_fail() { printf '%s\n' "$*" >&2; exit 1; }
mzd_manifest_load "$HERE/manifest.conf" || exit 1
. "$HERE/camera.sh" || exit 1
mzd_validate_firmware "$FIRMWARE" || exit 1
camera_assets || camera_reset_fail 'Reverse Camera images or their table are missing or invalid.'
if [ "$phase" != check ]; then
    [ "${ACTION:-}" = run ] && [ -d "${MZD_RESET_DIR:-}" ] && [ -d "${MZD_SYSTEM:-}" ] ||
        camera_reset_fail "Reset phase $phase must be started by Restore System."
fi
# The hook on the USB drive also runs when this tweak is not installed. It owns no
# image then, so a missing image or one of another mod must not block the recovery of the CMU.
case "$ROOT" in "$MZD_PACKAGE_STORE"/*/package) owned=1 ;; *) owned=0 ;; esac
rows=$(camera_rows) || exit 1
tab=$(printf '\t')
while IFS="$tab" read -r name hash asset setting; do
    target=$(camera_target "$name")
    if ! mzd_shim_parent_ok "$target" || ! mzd_asset_readable "$target"; then
        # Restore System recreates a deleted image from its verified backup.
        [ "$phase" = finish ] || [ -e "$target" ] || [ -L "$target" ] ||
            ! mzd_restore_has_oem_backup "$target" "$hash" || continue
        [ "$owned" = 0 ] || camera_reset_fail "Missing or unsupported camera file: $target"
        printf 'Missing or unsupported, not installed by this tweak: %s\n' "$target"
        continue
    fi
    current=$(camera_hash "$target") || exit 1
    [ "$current" != "$hash" ] || continue
    [ "$phase" = finish ] || ! mzd_restore_has_oem_backup "$target" "$hash" || continue
    [ "$owned" = 0 ] || camera_reset_fail "Unknown or unrestored camera file: $target"
    printf 'Left unchanged, not installed by this tweak: %s\n' "$target"
done <<CAMERA_ROWS
$rows
CAMERA_ROWS
if [ "$phase" = prepare ]; then
    cp "$CAMERA_TABLE" "$MZD_RESET_DIR/camera-images.tsv" &&
        cmp -s "$CAMERA_TABLE" "$MZD_RESET_DIR/camera-images.tsv" ||
        camera_reset_fail "Cannot archive the camera file table in $MZD_RESET_DIR."
fi
