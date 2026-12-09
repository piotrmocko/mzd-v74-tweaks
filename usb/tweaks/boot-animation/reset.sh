#!/bin/sh
# Restore originals hook for boot-animation: verifies transition animation resource ownership.
set -u
[ "$#" = 1 ] || exit 1
case "$1" in check|prepare|finish) phase=$1 ;; *) exit 1 ;; esac
SELF=$(readlink -f "$0") || exit 1
HERE=$(dirname "$SELF")
ROOT=$(CDPATH= cd "$HERE/../.." && pwd) || exit 1
for lib in report system manifest shim; do . "$ROOT/lib/$lib.sh" || exit 1; done
mzd_manifest_load "$HERE/manifest.conf" || exit 1
mzd_require_tools awk md5sum cp cmp cut || exit 1
mzd_validate_firmware "$FIRMWARE" || exit 1

RESOURCES_DIR=/jci/resources
ANIM_TABLE="$HERE/assets/animations.tsv"

boot_anim_reset_assets() (
    mzd_asset_readable "$ANIM_TABLE" || exit 1
    awk -F "$(printf '\t')" 'NF!=3 || $1!~/^[A-Za-z0-9_-]+[.]ivf$/ || $2!~/^[0-9a-f]+$/ || length($2)!=32 || $3!=("animations/" $1) || seen[$1]++ {bad=1} END {exit bad || NR!=2}' "$ANIM_TABLE" || exit 1
    tab=$(printf '\t')
    while IFS="$tab" read -r name hash asset; do
        [ -n "$name" ] && [ -n "$hash" ] || exit 1
        mzd_asset_readable "$HERE/assets/$asset" || exit 1
    done < "$ANIM_TABLE"
)

boot_anim_reset_assets || exit 1

if [ "$phase" != check ]; then
    [ "${ACTION:-}" = run ] && [ -d "${MZD_RESET_DIR:-}" ] && [ -d "${MZD_SYSTEM:-}" ] || exit 1
fi

tab=$(printf '\t')
while IFS="$tab" read -r name hash asset; do
    target="$RESOURCES_DIR/$name"
    mzd_shim_parent_ok "$target" && mzd_asset_readable "$target" || exit 1
    if [ -e "$target.org" ] || [ -L "$target.org" ]; then
        mzd_asset_readable "$target.org" && [ "$(mzd_hash "$target.org")" = "$hash" ] || exit 1
    fi
    if [ "$(mzd_hash "$target")" != "$hash" ]; then
        if [ "$phase" = finish ] || ! mzd_asset_readable "$target.org" || [ "$(mzd_hash "$target.org")" != "$hash" ]; then
            printf 'Unknown or unrestored boot animation resource: %s\n' "$target" >&2
            exit 1
        fi
    fi
done < "$ANIM_TABLE"

if [ "$phase" = prepare ]; then
    cp "$ANIM_TABLE" "$MZD_RESET_DIR/animations.tsv" &&
        cmp -s "$ANIM_TABLE" "$MZD_RESET_DIR/animations.tsv" || exit 1
fi
