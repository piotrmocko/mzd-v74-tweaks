#!/bin/sh
# Native camera images only. Never modify a native executable or camera control.
CAMERA_ROOT=/jci/nativegui/images
CAMERA_TABLE="$HERE/assets/camera-images.tsv"

# Columns: image, OEM MD5, replacement asset, setting that selects the image.
camera_assets() (
    mzd_asset_readable "$CAMERA_TABLE" || exit 1
    awk -F "$(printf '\t')" '
        NF!=4 || $2!~/^[0-9a-f]+$/ || length($2)!=32 || seen[$1]++ {bad=1}
        $4=="hide_warning" {if($1!~/^SafetyText_[A-Za-z_]+[.]png$/ || $3!~/^transparent-80[01]x50[.]png$/)bad=1; warnings++; next}
        $4=="transparent_sensors" {if($1!~/^MiniView\/[A-Za-z0-9_]+[.]png$/ || $3!=("sensors/" substr($1,10)))bad=1; sensors++; next}
        {bad=1}
        END {exit bad || warnings!=46 || sensors!=24}' "$CAMERA_TABLE" || exit 1
    tab=$(printf '\t')
    while IFS="$tab" read -r name hash asset setting; do
        mzd_asset_readable "$HERE/assets/$asset" || exit 1
    done < "$CAMERA_TABLE"
)

# Rows of the selected options. Without saved settings (an inspection from the USB
# drive) every image counts, so nothing on the car can be missed.
camera_rows() (
    settings=${MZD_SETTINGS_FILE:-}
    [ -n "$settings" ] || [ ! -f "$ROOT/settings.conf" ] || settings="$ROOT/settings.conf"
    if [ -z "$settings" ]; then cat "$CAMERA_TABLE"; exit $?; fi
    warning=$(MZD_SETTINGS_FILE=$settings mzd_setting hide_warning) &&
        sensors=$(MZD_SETTINGS_FILE=$settings mzd_setting transparent_sensors) || {
            printf 'Cannot read the saved Reverse Camera options.\n' >&2; exit 1;
        }
    awk -F "$(printf '\t')" -v warning="$warning" -v sensors="$sensors" '
        ($4=="hide_warning" && warning=="true") || ($4=="transparent_sensors" && sensors=="true")' "$CAMERA_TABLE"
)

# A failed md5sum is an inspection error, never evidence of altered content.
camera_hash() (
    sum=$(md5sum "$1") || { printf 'Cannot read camera image: %s\n' "$1" >&2; exit 1; }
    sum=${sum%% *}
    [ "${#sum}" = 32 ] || { printf 'Cannot hash camera image: %s\n' "$1" >&2; exit 1; }
    printf '%s\n' "$sum"
)
