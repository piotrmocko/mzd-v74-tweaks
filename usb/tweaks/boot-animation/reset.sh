#!/bin/sh
# Restore System hook for boot-animation: every modified or deleted animation of an installed
# collection needs a .org backup matching the OEM hash. Current content is not checked:
# Restore System archives it on USB and restores the verified backup.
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
mzd_manifest_load "$HERE/manifest.conf" || exit 1
mzd_require_tools awk md5sum cp cmp cut || exit 1
mzd_validate_firmware "$FIRMWARE" || exit 1

. "$HERE/collections.sh" || exit 1

boot_anim_reset_fail() {
    printf '%s\n' "$*" >&2
    exit 1
}

rows=$(boot_anim_rows) || boot_anim_reset_fail "Cannot list the animations of the selected collection."

if [ "$phase" != check ]; then
    [ "${ACTION:-}" = run ] || boot_anim_reset_fail "Reset phase $phase requires ACTION=run."
    [ -d "${MZD_RESET_DIR:-}" ] || boot_anim_reset_fail "Reset phase $phase requires an existing MZD_RESET_DIR."
    [ -d "${MZD_SYSTEM:-}" ] || boot_anim_reset_fail "Reset phase $phase requires an existing MZD_SYSTEM."
fi

# The hook on the USB drive also runs when this tweak is not installed. It owns no animation
# then, so a missing one or one of another mod must not block the recovery of the CMU.
case "$ROOT" in "$MZD_PACKAGE_STORE"/*/package) owned=1 ;; *) owned=0 ;; esac

tab=$(printf '\t')
while IFS="$tab" read -r name hash asset; do
    target="$RESOURCES_DIR/$name"
    has_oem=0
    ! mzd_restore_has_oem_backup "$target" "$hash" || has_oem=1
    if ! mzd_shim_parent_ok "$target" || ! mzd_asset_readable "$target"; then
        # Restore System recreates a deleted animation from its verified backup.
        if [ "$phase" != finish ] && [ "$has_oem" = 1 ] && [ ! -e "$target" ] && [ ! -L "$target" ]; then continue; fi
        [ "$owned" = 0 ] || boot_anim_reset_fail "Missing or unsupported boot animation resource: $target"
        printf 'Missing or unsupported, not installed by this tweak: %s\n' "$target"
        continue
    fi
    current=$(mzd_hash "$target")
    [ "${#current}" = 32 ] || boot_anim_reset_fail "Cannot hash boot animation resource: $target"
    [ "$current" != "$hash" ] || continue
    if [ "$phase" != finish ] && [ "$has_oem" = 1 ]; then continue; fi
    if [ "$owned" = 0 ]; then
        printf 'Left unchanged, not installed by this tweak: %s\n' "$target"
        continue
    fi
    [ "$phase" != finish ] || boot_anim_reset_fail "Unknown or unrestored boot animation resource: $target"
    if [ -e "$target.org" ] || [ -L "$target.org" ]; then
        mzd_asset_readable "$target.org" || boot_anim_reset_fail "Unreadable boot animation OEM backup: $target.org"
        boot_anim_reset_fail "Boot animation OEM backup does not match the OEM hash: $target.org"
    fi
    boot_anim_reset_fail "Boot animation resource has no verified OEM backup: $target"
done <<EOF
$rows
EOF

if [ "$phase" = prepare ]; then
    cp "$ANIM_TABLE" "$MZD_RESET_DIR/animations.tsv" &&
        cmp -s "$ANIM_TABLE" "$MZD_RESET_DIR/animations.tsv" ||
        boot_anim_reset_fail "Cannot archive the boot animation table in $MZD_RESET_DIR."
fi
