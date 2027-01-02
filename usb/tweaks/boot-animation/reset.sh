#!/bin/sh
# Restore System hook for boot-animation: every modified animation of the collection
# needs a .org backup matching the OEM hash. Current content is not checked:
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
for lib in report system manifest shim restore settings; do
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

tab=$(printf '\t')
while IFS="$tab" read -r name hash asset; do
    target="$RESOURCES_DIR/$name"
    mzd_shim_parent_ok "$target" && mzd_asset_readable "$target" ||
        boot_anim_reset_fail "Missing or unsupported boot animation resource: $target"
    has_oem=0
    if mzd_restore_has_oem_backup "$target" "$hash"; then
        has_oem=1
    elif [ -e "$target.org" ] || [ -L "$target.org" ]; then
        mzd_asset_readable "$target.org" || boot_anim_reset_fail "Unreadable boot animation OEM backup: $target.org"
        [ "$(mzd_hash "$target.org")" = "$hash" ] || boot_anim_reset_fail "Boot animation OEM backup does not match the OEM hash: $target.org"
    fi
    current=$(mzd_hash "$target")
    [ "${#current}" = 32 ] || boot_anim_reset_fail "Cannot hash boot animation resource: $target"
    [ "$current" != "$hash" ] || continue
    [ "$phase" != finish ] || boot_anim_reset_fail "Unknown or unrestored boot animation resource: $target"
    [ "$has_oem" = 1 ] ||
        boot_anim_reset_fail "Boot animation resource has no verified OEM backup: $target"
done <<EOF
$rows
EOF

if [ "$phase" = prepare ]; then
    cp "$ANIM_TABLE" "$MZD_RESET_DIR/animations.tsv" &&
        cmp -s "$ANIM_TABLE" "$MZD_RESET_DIR/animations.tsv" ||
        boot_anim_reset_fail "Cannot archive the boot animation table in $MZD_RESET_DIR."
fi
