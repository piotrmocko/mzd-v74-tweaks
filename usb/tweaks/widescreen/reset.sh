#!/bin/sh
# Restore originals hook for widescreen: removes created CSS/fonts and requires
# a .org backup matching the OEM hash for every modified animation resource.
# Current animation content is not checked: Restore originals archives it on
# USB and restores the verified backup.
set -u
[ "$#" = 1 ] || exit 1
case "$1" in check|prepare|finish) phase=$1 ;; *) exit 1 ;; esac
SELF=$(readlink -f "$0") || exit 1
HERE=$(dirname "$SELF")
ROOT=$(CDPATH= cd "$HERE/../.." && pwd) || exit 1
for lib in report system manifest shim restore; do . "$ROOT/lib/$lib.sh" || exit 1; done
mzd_manifest_load "$HERE/manifest.conf" || exit 1
mzd_require_tools awk md5sum cp cmp rm cut || exit 1
mzd_validate_firmware "$FIRMWARE" || exit 1

GUI_CSS_DIR=/jci/gui/common/css
FONT_BASE_DIR=/jci/fonts
FONT_CHN_DIR="$FONT_BASE_DIR/CHN"
RESOURCES_DIR=/jci/resources
ANIM_TABLE="$HERE/assets/animations.tsv"

widescreen_reset_pairs() {
    printf '%s\t%s\n' "$GUI_CSS_DIR/widescreen.css" "$HERE/assets/widescreen.css"
    printf '%s\t%s\n' "$FONT_BASE_DIR/Tipperary_ExtraCondensed.ttf" "$HERE/assets/fonts/Tipperary_ExtraCondensed.ttf"
    printf '%s\t%s\n' "$FONT_BASE_DIR/Tipperary_ExtraCondensed-Bold.ttf" "$HERE/assets/fonts/Tipperary_ExtraCondensed-Bold.ttf"
    printf '%s\t%s\n' "$FONT_BASE_DIR/Tipperary_ExtraCondensed-BoldItalic.ttf" "$HERE/assets/fonts/Tipperary_ExtraCondensed-BoldItalic.ttf"
    printf '%s\t%s\n' "$FONT_BASE_DIR/Tipperary_ExtraCondensed-Italic.ttf" "$HERE/assets/fonts/Tipperary_ExtraCondensed-Italic.ttf"
    printf '%s\t%s\n' "$FONT_CHN_DIR/Tipperary_ExtraCondensed.ttf" "$HERE/assets/fonts/Tipperary_ExtraCondensed.ttf"
    printf '%s\t%s\n' "$FONT_CHN_DIR/Tipperary_ExtraCondensed-Bold.ttf" "$HERE/assets/fonts/Tipperary_ExtraCondensed-Bold.ttf"
    printf '%s\t%s\n' "$FONT_CHN_DIR/Tipperary_ExtraCondensed-BoldItalic.ttf" "$HERE/assets/fonts/Tipperary_ExtraCondensed-BoldItalic.ttf"
    printf '%s\t%s\n' "$FONT_CHN_DIR/Tipperary_ExtraCondensed-Italic.ttf" "$HERE/assets/fonts/Tipperary_ExtraCondensed-Italic.ttf"
}

widescreen_reset_anim_table() {
    mzd_asset_readable "$ANIM_TABLE" &&
        awk -F "$(printf '\t')" 'NF!=3 || $1!~/^[A-Za-z0-9_-]+[.](ivf|png)$/ || $2!~/^[0-9a-f]+$/ || length($2)!=32 || $3!=("animations/" $1) || seen[$1]++ {bad=1} END {exit bad || NR!=6}' "$ANIM_TABLE"
}

widescreen_reset_anim_table || {
    printf 'Widescreen animation table is missing or invalid: %s\n' "$ANIM_TABLE" >&2
    exit 1
}

if [ "$phase" != check ]; then
    [ "${ACTION:-}" = run ] && [ -d "${MZD_RESET_DIR:-}" ] && [ -d "${MZD_SYSTEM:-}" ] || {
        printf 'Reset phase %s requires ACTION=run, MZD_RESET_DIR and MZD_SYSTEM.\n' "$phase" >&2
        exit 1
    }
fi

tab=$(printf '\t')

widescreen_reset_fail() {
    printf '%s\n' "$*" >&2
    exit 1
}

# Verify animation resources first: finish deletes CSS and fonts below.
while IFS="$tab" read -r name hash asset; do
    target="$RESOURCES_DIR/$name"
    mzd_shim_parent_ok "$target" && mzd_asset_readable "$target" ||
        widescreen_reset_fail "Missing or unsupported widescreen animation resource: $target"
    has_oem=0
    if mzd_restore_has_oem_backup "$target" "$hash"; then
        has_oem=1
    elif [ -e "$target.org" ] || [ -L "$target.org" ]; then
        mzd_asset_readable "$target.org" && [ "$(mzd_hash "$target.org")" = "$hash" ] ||
            widescreen_reset_fail "Invalid widescreen resource OEM backup: $target.org"
    fi
    current=$(mzd_hash "$target")
    [ "${#current}" = 32 ] || widescreen_reset_fail "Cannot hash widescreen animation resource: $target"
    [ "$current" != "$hash" ] || continue
    [ "$phase" != finish ] || widescreen_reset_fail "Unknown or unrestored widescreen animation resource: $target"
    [ "$has_oem" = 1 ] ||
        widescreen_reset_fail "Widescreen animation resource has no verified OEM backup: $target"
done < "$ANIM_TABLE"

while IFS="$tab" read -r target asset; do
    mzd_asset_readable "$asset" || exit 1
    mzd_shim_parent_ok "$target" || exit 1
    if [ -e "$target" ] || [ -L "$target" ]; then
        mzd_asset_readable "$target" && cmp -s "$target" "$asset" || {
            printf 'Unknown or altered widescreen file: %s\n' "$target" >&2
            exit 1
        }
        [ "$phase" != finish ] || {
            mount_point=$(mzd_shim_mount "$target") || exit 1
            mzd_system_remount_rw "$mount_point" || exit 1
            rm -f "$target" || exit 1
        }
    fi
done <<EOF
$(widescreen_reset_pairs)
EOF

if [ "$phase" = prepare ]; then
    cp "$ANIM_TABLE" "$MZD_RESET_DIR/animations.tsv" &&
        cmp -s "$ANIM_TABLE" "$MZD_RESET_DIR/animations.tsv" || exit 1
fi
