#!/bin/sh
# Restore System hook for widescreen: removes the created CSS and fonts.
set -u
[ "$#" = 1 ] || exit 1
case "$1" in check|prepare|finish) phase=$1 ;; *) exit 1 ;; esac
SELF=$(readlink -f "$0") || exit 1
HERE=$(dirname "$SELF")
ROOT=$(CDPATH= cd "$HERE/../.." && pwd) || exit 1
for lib in report system manifest packages shim; do . "$ROOT/lib/$lib.sh" || exit 1; done
mzd_manifest_load "$HERE/manifest.conf" || exit 1
mzd_require_tools awk cmp rm || exit 1
mzd_validate_firmware "$FIRMWARE" || exit 1

GUI_CSS_DIR=/jci/gui/common/css
FONT_BASE_DIR=/jci/fonts
FONT_CHN_DIR="$FONT_BASE_DIR/CHN"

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

if [ "$phase" != check ]; then
    [ "${ACTION:-}" = run ] && [ -d "${MZD_RESET_DIR:-}" ] && [ -d "${MZD_SYSTEM:-}" ] || {
        printf 'Reset phase %s requires ACTION=run, MZD_RESET_DIR and MZD_SYSTEM.\n' "$phase" >&2
        exit 1
    }
fi

# The hook on the USB drive also runs when this tweak is not installed. It owns no file
# then, so a file of another mod must not block the recovery of the CMU.
case "$ROOT" in "$MZD_PACKAGE_STORE"/*/package) owned=1 ;; *) owned=0 ;; esac

tab=$(printf '\t')
while IFS="$tab" read -r target asset; do
    mzd_asset_readable "$asset" || exit 1
    mzd_shim_parent_ok "$target" || {
        [ "$owned" = 0 ] || { printf 'Symbolic link in the path of a widescreen file: %s\n' "$target" >&2; exit 1; }
        printf 'Symbolic link in the path, not installed by this tweak: %s\n' "$target"
        continue
    }
    if [ -e "$target" ] || [ -L "$target" ]; then
        mzd_asset_readable "$target" && cmp -s "$target" "$asset" || {
            [ "$owned" = 1 ] || { printf 'Left unchanged, not installed by this tweak: %s\n' "$target"; continue; }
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
