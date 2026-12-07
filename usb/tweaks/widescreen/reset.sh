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
SHIM_SERVICE=system_mazda_my14
SHIM_ASSET="$HERE/assets/lvds-handshake-fix.so"
SHIM_DEPLOY_PATH=/tmp/mnt/data_persist/mzd-tweaks/shims/widescreen/lvds-handshake-fix.so
SHIM_PRIMARY_TARGET=/jci/sm/sm.conf
SHIM_PRIMARY_MD5=74d9fc389b74fb01d0cfc2615a82c782
SHIM_SECOND_TARGET=/jci/sm/sm_WCP.conf
SHIM_SECOND_MD5=030e918f5d6edcd62d196ee37b86fe99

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
        [ "$phase" != finish ] && cmp -s "$target" "$HERE/assets/$asset" &&
            mzd_asset_readable "$target.org" && [ "$(mzd_hash "$target.org")" = "$hash" ] || {
            printf 'Unknown or unrestored widescreen animation resource: %s\n' "$target" >&2
            exit 1
        }
    fi
done < "$ANIM_TABLE"

if [ "$phase" = prepare ]; then
    cp "$ANIM_TABLE" "$MZD_RESET_DIR/animations.tsv" &&
        cmp -s "$ANIM_TABLE" "$MZD_RESET_DIR/animations.tsv" || exit 1
fi

shim_present=0
mzd_shim_parent_ok "$SHIM_DEPLOY_PATH" || exit 1
for path in "${SHIM_DEPLOY_PATH%/*}"/* "${SHIM_DEPLOY_PATH%/*}"/.[!.]* "${SHIM_DEPLOY_PATH%/*}"/..?*; do
    [ -e "$path" ] || [ -L "$path" ] || continue
    [ "$path" = "$SHIM_DEPLOY_PATH" ] || { printf 'Unknown files in the owned shim directory: %s\n' "$path" >&2; exit 1; }
    shim_present=1
done
if [ "$shim_present" = 1 ]; then
    mzd_asset_readable "$SHIM_DEPLOY_PATH" && mzd_asset_readable "$SHIM_ASSET" && cmp -s "$SHIM_DEPLOY_PATH" "$SHIM_ASSET" || {
        printf 'Unknown shim payload; nothing removed.\n' >&2
        exit 1
    }
fi
for pair in "$SHIM_PRIMARY_TARGET:$SHIM_PRIMARY_MD5" "$SHIM_SECOND_TARGET:$SHIM_SECOND_MD5"; do
    target=${pair%:*}
    original=${pair##*:}
    [ -f "$target" ] && [ ! -L "$target" ] && [ -r "$target" ] || continue
    probe=$(SHIM_PATH=$SHIM_DEPLOY_PATH mzd_shim_transform "$target" status) || exit 1
    if [ "$probe" = installed ]; then
        if [ "$phase" = finish ]; then
            printf 'A loader still references the shim: %s\n' "$target" >&2
            exit 1
        fi
        mzd_asset_readable "$target.org" && [ "$(mzd_hash "$target.org")" = "$original" ] || {
            printf 'Reset requires the verified OEM loader backup: %s.org\n' "$target" >&2
            exit 1
        }
        shim_present=1
    fi
done
if [ "$shim_present" = 1 ]; then
    if [ "$phase" = prepare ] && [ -f "$SHIM_DEPLOY_PATH" ]; then
        cp "$SHIM_DEPLOY_PATH" "$MZD_RESET_DIR/lvds-handshake-fix.so" &&
            cmp -s "$SHIM_DEPLOY_PATH" "$MZD_RESET_DIR/lvds-handshake-fix.so" || exit 1
    elif [ "$phase" = finish ] && { [ -e "$SHIM_DEPLOY_PATH" ] || [ -L "$SHIM_DEPLOY_PATH" ]; }; then
        mount_point=$(mzd_shim_mount "$SHIM_DEPLOY_PATH") || exit 1
        mzd_system_remount_rw "$mount_point" || exit 1
        rm -f "$SHIM_DEPLOY_PATH" || exit 1
    fi
fi
