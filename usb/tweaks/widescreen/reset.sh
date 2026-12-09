#!/bin/sh
# Restore originals hook for widescreen: verifies created CSS/fonts and animation resource ownership.
set -u
[ "$#" = 1 ] || exit 1
case "$1" in check|prepare|finish) phase=$1 ;; *) exit 1 ;; esac
SELF=$(readlink -f "$0") || exit 1
HERE=$(dirname "$SELF")
ROOT=$(CDPATH= cd "$HERE/../.." && pwd) || exit 1
for lib in report system manifest shim; do . "$ROOT/lib/$lib.sh" || exit 1; done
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
    printf '%s\t%s\n' "$FONT_BASE_DIR/SairaExtraCondensed-Regular.ttf" "$HERE/assets/fonts/SairaExtraCondensed-Regular.ttf"
    printf '%s\t%s\n' "$FONT_BASE_DIR/SairaExtraCondensed-Medium.ttf" "$HERE/assets/fonts/SairaExtraCondensed-Medium.ttf"
    printf '%s\t%s\n' "$FONT_CHN_DIR/SairaExtraCondensed-Regular.ttf" "$HERE/assets/fonts/SairaExtraCondensed-Regular.ttf"
    printf '%s\t%s\n' "$FONT_CHN_DIR/SairaExtraCondensed-Medium.ttf" "$HERE/assets/fonts/SairaExtraCondensed-Medium.ttf"
}

widescreen_reset_anim_assets() (
    mzd_asset_readable "$ANIM_TABLE" || exit 1
    awk -F "$(printf '\t')" 'NF!=3 || $1!~/^[A-Za-z0-9_-]+[.](ivf|png)$/ || $2!~/^[0-9a-f]+$/ || length($2)!=32 || $3!=("animations/" $1) || seen[$1]++ {bad=1} END {exit bad || NR!=6}' "$ANIM_TABLE" || exit 1
    tab=$(printf '\t')
    while IFS="$tab" read -r name hash asset; do
        [ -n "$name" ] && [ -n "$hash" ] || exit 1
        mzd_asset_readable "$HERE/assets/$asset" || exit 1
    done < "$ANIM_TABLE"
)

widescreen_reset_anim_assets || exit 1

if [ "$phase" != check ]; then
    [ "${ACTION:-}" = run ] && [ -d "${MZD_RESET_DIR:-}" ] && [ -d "${MZD_SYSTEM:-}" ] || exit 1
fi

tab=$(printf '\t')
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

while IFS="$tab" read -r name hash asset; do
    target="$RESOURCES_DIR/$name"
    mzd_shim_parent_ok "$target" && mzd_asset_readable "$target" || exit 1
    if [ -e "$target.org" ] || [ -L "$target.org" ]; then
        mzd_asset_readable "$target.org" && [ "$(mzd_hash "$target.org")" = "$hash" ] || exit 1
    fi
    if [ "$(mzd_hash "$target")" != "$hash" ]; then
        shared=0
        case "$name" in TranLogo.ivf|TranLogoEnd.ivf) shared=1 ;; esac
        if [ "$phase" = finish ] || ! mzd_asset_readable "$target.org" || [ "$(mzd_hash "$target.org")" != "$hash" ] ||
            { [ "$shared" = 0 ] && ! cmp -s "$target" "$HERE/assets/$asset"; }; then
            printf 'Unknown or unrestored widescreen animation resource: %s\n' "$target" >&2
            exit 1
        fi
    fi
done < "$ANIM_TABLE"

if [ "$phase" = prepare ]; then
    cp "$ANIM_TABLE" "$MZD_RESET_DIR/animations.tsv" &&
        cmp -s "$ANIM_TABLE" "$MZD_RESET_DIR/animations.tsv" || exit 1
fi
