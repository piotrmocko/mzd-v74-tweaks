#!/bin/sh
# Shared by run.sh and apply-settings.sh. Builds the XML patch for the effective
# settings in MZD_SETTINGS_FILE, so install, status, uninstall and an in-car
# change always derive the same target content from the same saved values.

# The installed libpatch.conf (the "libpatch" config of the manifest).
aa_libpatch_path() (
    . "$ROOT/lib/manifest.sh" && . "$ROOT/lib/config-data.sh" || exit 1
    records=$(mzd_config_records "$HERE") || exit 1
    conf=$(printf '%s\n' "$records" | awk -F "$(printf '\t')" '$1=="libpatch" && $2=="file"{print $3}') || exit 1
    [ -n "$conf" ] || exit 1
    printf '%s\n' "$conf"
)

# Prints true or false: the wireless key of MZD_AA_LIBPATCH, or of the installed
# libpatch.conf when that is unset. Parsed like the GUI service and the shims:
# '#' starts a comment, keys are case-insensitive, the last value wins, and a
# missing file, key or unknown value means the default, false.
aa_wireless_enabled() (
    conf=${MZD_AA_LIBPATCH:-}
    [ -n "$conf" ] || conf=$(aa_libpatch_path) || exit 1
    if [ ! -e "$conf" ] && [ ! -L "$conf" ]; then printf 'false\n'; exit 0; fi
    [ -f "$conf" ] && [ ! -L "$conf" ] && [ -r "$conf" ] || exit 1
    awk '
        { sub(/\r$/, ""); sub(/#.*/, "") }
        index($0, "=") {
            key = substr($0, 1, index($0, "=") - 1); value = substr($0, index($0, "=") + 1)
            gsub(/^[ \t]+|[ \t]+$/, "", key); gsub(/^[ \t]+|[ \t]+$/, "", value)
            if (tolower(key) != "wireless") next
            value = tolower(value)
            if (value == "true" || value == "1" || value == "yes" || value == "on") enabled = "true"
            else if (value == "false" || value == "0" || value == "no" || value == "off") enabled = "false"
        }
        END { print (enabled == "true") ? "true" : "false" }
    ' "$conf"
)

aa_bds_patch() (
    patch_source=$1; patch_target=$2; wireless=$3
    awk -v wireless="$wireless" '
        /^\+[ \t]*<serialPort id="15" / && wireless != "true" { dropped++; next }
        { line[++n] = $0 }
        END {
            for (i = 1; i <= n; i++) {
                if (dropped && line[i] ~ /^@@ /) {
                    # One hunk: shrink its new-side length by the dropped line.
                    if (!match(line[i], /\+[0-9]+,[0-9]+/)) exit 1
                    spec = substr(line[i], RSTART + 1, RLENGTH - 1)
                    split(spec, part, ",")
                    line[i] = substr(line[i], 1, RSTART) part[1] "," (part[2] - dropped) substr(line[i], RSTART + RLENGTH)
                }
                print line[i]
            }
            if (wireless != "true" && dropped != 1) exit 1
        }
    ' "$patch_source" > "$patch_target"
)

aa_bds_probe_reverse() (
    before=$1; patch_file=$2
    probe=$(mktemp -d /tmp/mzd-aa-bds-probe.XXXXXX) || exit 1
    trap 'rm -rf "$probe"' 0
    cp "$before" "$probe/before.data" || exit 1
    mzd_patch_probe "$probe" uninstall "$patch_file" && [ ! -e "$probe/probe-error" ]
)

mzd_bundle_patch() {
    patch_source=$1; patch_target=$2; patch_action=${3:-}; patch_before=${4:-}
    case "$patch_source" in
        */BdsConfiguration.patch)
            # The Android Auto Wireless RFCOMM record exists only while wireless
            # is on. Off, the patch adds just its comment: the record is gone, so
            # the CMU Bluetooth no longer offers wireless Android Auto and an
            # external dongle can win the phone, yet the patch state stays
            # provable for status, Update and Uninstall.
            wireless=$(aa_wireless_enabled) || return 1
            aa_bds_patch "$patch_source" "$patch_target" "$wireless" || return 1
            if [ "$patch_action" = uninstall ] && [ -z "${MZD_AA_LIBPATCH:-}" ] &&
               [ -n "$patch_before" ] && [ -f "$patch_before" ] &&
               ! aa_bds_probe_reverse "$patch_before" "$patch_target"; then
                if [ "$wireless" = true ]; then alt=false; else alt=true; fi
                alt_patch=$(mktemp /tmp/mzd-aa-bds-alt.XXXXXX) || return 1
                if aa_bds_patch "$patch_source" "$alt_patch" "$alt" &&
                   aa_bds_probe_reverse "$patch_before" "$alt_patch"; then
                    cp "$alt_patch" "$patch_target" || { rm -f "$alt_patch"; return 1; }
                fi
                rm -f "$alt_patch"
            fi
            return 0
            ;;
    esac
    dpi=$(mzd_setting resolution_dpi) || return 1
    par=$(mzd_setting resolution_par) || return 1
    awk -v dpi="$dpi" -v par="$par" '
        /^-[ \t]*<density>141<\/density>/ { if (dpi == "141") next }
        /^\+[ \t]*<density>/ {
            if (dpi == "141") { sub(/^\+/, " "); print; next }
            sub(/<density>[0-9]+<\/density>/, "<density>" dpi "</density>")
        }
        /^\+[ \t]*<real_density>/ { sub(/<real_density>[0-9]+<\/real_density>/, "<real_density>" dpi "</real_density>") }
        /^\+[ \t]*<par>/ { sub(/<par>[0-9]+<\/par>/, "<par>" par "</par>") }
        { print }
    ' "$patch_source" > "$patch_target" || return 1
}
