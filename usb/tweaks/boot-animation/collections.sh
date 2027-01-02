#!/bin/sh
# Animation collections, shared by run.sh and reset.sh. assets/animations.tsv lists the stock
# animations and the Mazda.png logo (name, OEM MD5). assets/collections/<collection>/ holds the
# replacements; a file that is not there stays stock.
RESOURCES_DIR=/jci/resources
ANIM_TABLE="$HERE/assets/animations.tsv"

boot_anim_table() (
    mzd_asset_readable "$ANIM_TABLE" || {
        printf 'Boot animation table is missing or unreadable: %s\n' "$ANIM_TABLE" >&2; exit 1;
    }
    awk -F "$(printf '\t')" 'NF!=2 || $1!~/^[A-Za-z0-9_-]+[.](ivf|png)$/ || $2!~/^[0-9a-f]+$/ || length($2)!=32 || seen[$1]++ {bad=1} END {exit bad || NR==0}' "$ANIM_TABLE" || {
        printf 'Boot animation table must list animations as name and OEM MD5: %s\n' "$ANIM_TABLE" >&2; exit 1;
    }
    while IFS="$(printf '\t')" read -r name hash; do
        [ "$RESOURCES_DIR/$name" != "$APP" ] || [ "$hash" != "$ORIGINAL" ] || exit 0
    done < "$ANIM_TABLE"
    printf 'Boot animation table does not match the manifest target and OEM backup hash.\n' >&2
    exit 1
)

# The saved choice. Without settings (an inspection from the USB drive) the default.
boot_anim_collection() (
    if [ -n "${MZD_SETTINGS_FILE:-}" ]; then
        mzd_setting collection || { printf 'Cannot read the selected animation collection.\n' >&2; exit 1; }
    else
        awk -F= '$1=="setting.collection.default" {sub(/\r$/,"",$2); print $2}' "$HERE/manifest.conf"
    fi
)

# Prints name, OEM MD5 and asset path for each animation of the selected collection.
boot_anim_rows() (
    boot_anim_table || exit 1
    collection=$(boot_anim_collection) || exit 1
    folder="$HERE/assets/collections/$collection"
    [ -n "$collection" ] && [ -d "$folder" ] && [ ! -L "$folder" ] || {
        printf 'Boot animation collection is missing: %s\n' "$folder" >&2; exit 1;
    }
    found=0
    for asset in "$folder"/*.ivf "$folder"/*.png; do
        # A pattern without a match stays literal.
        [ -e "$asset" ] || [ -L "$asset" ] || continue
        found=1
        mzd_asset_readable "$asset" || {
            printf 'Boot animation asset is missing or unreadable: %s\n' "$asset" >&2; exit 1;
        }
        name=${asset##*/}
        hash=$(awk -F "$(printf '\t')" -v name="$name" '$1==name {print $2}' "$ANIM_TABLE") || exit 1
        [ -n "$hash" ] || {
            printf 'Boot animation collection contains an unknown file: %s\n' "$asset" >&2; exit 1;
        }
        printf '%s\t%s\t%s\n' "$name" "$hash" "$asset"
    done
    [ "$found" = 1 ] || { printf 'Boot animation collection is empty: %s\n' "$folder" >&2; exit 1; }
)
