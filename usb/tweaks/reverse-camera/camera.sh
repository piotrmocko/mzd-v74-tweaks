#!/bin/sh
# Native camera images and the camera page script. Never modify a native executable.
CAMERA_ROOT=/jci/nativegui/images
CAMERA_APP=/jci/gui/apps/backupparking/js/backupparkingApp.js
CAMERA_TABLE="$HERE/assets/camera-images.tsv"

# Columns: image or absolute path, OEM MD5, replacement asset, setting that selects the file.
# A .patch asset is applied to the stock file.
camera_target() {
    case "$1" in /*) printf '%s\n' "$1" ;; *) printf '%s\n' "$CAMERA_ROOT/$1" ;; esac
}

camera_assets() (
    mzd_asset_readable "$CAMERA_TABLE" || exit 1
    awk -F "$(printf '\t')" -v app="$CAMERA_APP" '
        NF!=4 || $2!~/^[0-9a-f]+$/ || length($2)!=32 || seen[$1]++ {bad=1}
        $4=="hide_warning" {if($1!~/^SafetyText_[A-Za-z_]+[.]png$/ || $3!~/^transparent-80[01]x50[.]png$/)bad=1; warnings++; next}
        $4=="transparent_sensors" {if($1!~/^MiniView\/[A-Za-z0-9_]+[.]png$/ || $3!=("sensors/" substr($1,10)))bad=1; sensors++; next}
        $4=="hide_buttons" {if(!($1~/^(AdjustBtn|PSMClose|PSMOpen)_Ds[.]png$/ && $3=="transparent-60x70.png") && !($1==app && $3=="backupparkingApp.patch"))bad=1; buttons++; next}
        {bad=1}
        END {exit bad || warnings!=46 || sensors!=24 || buttons!=4}' "$CAMERA_TABLE" || exit 1
    tab=$(printf '\t')
    while IFS="$tab" read -r name hash asset setting; do
        mzd_asset_readable "$HERE/assets/$asset" || exit 1
    done < "$CAMERA_TABLE"
)

# Rows of the selected options. Without saved settings (an inspection from the USB
# drive) every file counts, so nothing on the car can be missed.
camera_rows() (
    settings=${MZD_SETTINGS_FILE:-}
    [ -n "$settings" ] || [ ! -f "$ROOT/settings.conf" ] || settings="$ROOT/settings.conf"
    if [ -z "$settings" ]; then cat "$CAMERA_TABLE"; exit $?; fi
    warning=$(MZD_SETTINGS_FILE=$settings mzd_setting hide_warning) &&
        sensors=$(MZD_SETTINGS_FILE=$settings mzd_setting transparent_sensors) &&
        buttons=$(MZD_SETTINGS_FILE=$settings mzd_setting hide_buttons) || {
            printf 'Cannot read the saved Reverse Camera options.\n' >&2; exit 1;
        }
    awk -F "$(printf '\t')" -v warning="$warning" -v sensors="$sensors" -v buttons="$buttons" '
        ($4=="hide_warning" && warning=="true") || ($4=="transparent_sensors" && sensors=="true") ||
        ($4=="hide_buttons" && buttons=="true")' "$CAMERA_TABLE"
)

# A failed md5sum is an inspection error, never evidence of altered content.
camera_hash() (
    sum=$(md5sum "$1") || { printf 'Cannot read camera file: %s\n' "$1" >&2; exit 1; }
    sum=${sum%% *}
    [ "${#sum}" = 32 ] || { printf 'Cannot hash camera file: %s\n' "$1" >&2; exit 1; }
    printf '%s\n' "$sum"
)

# Print the state of a patched script: original, installed or unknown. Only the stock file
# and the stock file with exactly this patch count. work is an empty private directory.
camera_patch_state() (
    target=$1; hash=$2; patch_file=$3; work=$4
    current=$(camera_hash "$target") || exit 1
    [ "$current" != "$hash" ] || { printf 'original\n'; exit 0; }
    cp "$target" "$work/target.data" || exit 1
    if mzd_patch_tool "$work" "$work" -R "$patch_file" "$work/patch.log"; then
        current=$(camera_hash "$work/target.data") || exit 1
        [ "$current" != "$hash" ] || { printf 'installed\n'; exit 0; }
    fi
    [ ! -e "$work/probe-error" ] || { printf 'Patch tool failed; cannot inspect %s\n' "$target" >&2; exit 1; }
    printf 'unknown\n'
)

# Print the state of one file: original, installed or unknown.
camera_file_state() (
    target=$1; hash=$2; asset="$HERE/assets/$3"
    case "$asset" in
        *.patch)
            work=$(mktemp -d /tmp/mzd-camera.XXXXXX) || exit 1
            trap 'rm -rf "$work"' 0
            trap 'exit 130' INT
            trap 'exit 143' TERM
            camera_patch_state "$target" "$hash" "$asset" "$work" ;;
        *)
            current=$(camera_hash "$target") || exit 1
            if [ "$current" = "$hash" ]; then printf 'original\n'
            elif cmp -s "$target" "$asset"; then printf 'installed\n'
            else printf 'unknown\n'; fi ;;
    esac
)

# Write the replacement of a stock file to output; its folder also receives the patch log.
camera_replacement() (
    stock=$1; asset="$HERE/assets/$2"; output=$3
    case "$asset" in
        *.patch)
            work="${output%/*}/patch"
            mkdir "$work" && cp "$stock" "$work/target.data" &&
                mzd_patch_tool "$work" "$work" '' "$asset" "$work/patch.log" &&
                mv "$work/target.data" "$output" ;;
        *) cp "$asset" "$output" ;;
    esac
)
