#!/bin/sh
if [ "${1:-}" = uninstall ] && [ "${2:-}" = --preserve-config ];then . "$(dirname "$(readlink -f "$0")")/../../lib/config-args.sh" || exit 1;fi
set -u
SELF=$(readlink -f "$0") || exit 1
HERE=$(dirname "$SELF")
ROOT=$(CDPATH= cd "$HERE/../.." && pwd) || exit 1
. "$ROOT/lib/bundle.sh" || exit 1
. "$ROOT/lib/vehicle.sh" || exit 1
. "$HERE/settings-patch.sh" || exit 1
. "$HERE/diagnostics.sh" || exit 1

aa_touch_read() (
    TOUCH_NVRAM=/sys/class/nvram/nv-config
    key="$TOUCH_NVRAM/keys/$1"
    [ -d "$TOUCH_NVRAM/keys" ] && [ ! -L "$TOUCH_NVRAM/keys" ] || exit 1
    [ ! -L "$key" ] || exit 1
    # The OEM default is enabled until the setter creates its key.
    if [ ! -e "$key" ]; then printf 'enable\n'; exit 0; fi
    [ -f "$key" ] && [ -r "$key" ] || exit 1
    value=$(cat "$key") || exit 1
    case "$value" in enable|disable) printf '%s\n' "$value" ;; *) exit 1 ;; esac
)

mzd_bundle_prerequisites() (
    # Never load Android Auto Mod shims beside ones installed by older
    # android-auto.sh or another standalone installer.
    records=$(mzd_components records) || exit 1
    own=$(printf '%s\n' "$records" | awk -F "$(printf '\t')" '$1=="shim"{printf "%s ", $2}') || exit 1
    configs=$(printf '%s\n' "$records" | awk -F "$(printf '\t')" '$1=="loader"{print $2}') || exit 1
    for config in $configs; do
        [ -f "$config" ] && [ ! -L "$config" ] || {
            printf 'block\tA required service configuration is missing or linked.\n'; exit 0;
        }
        if ! awk -v own="$own" '
          BEGIN {
            n_own=split(own,o," ")
            for(j=1;j<=n_own;j++)if(o[j]!="")own_set[o[j]]=1
          }
          index($0,"libpatch-") {
            n=split($0,tokens,/[" :<>\t=]+/)
            for(i=1;i<=n;i++)if(tokens[i] ~ /(^|\/)oem-aa-mod\/libpatch-(blmjciaapa|svcjcinavi|aap_service)\.so$/ && !(tokens[i] in own_set))bad=1
          }
          END{exit bad}
        ' "$config"; then
            printf 'block\tAnother Android Auto Mod shim is already referenced. Uninstall it with its original installer, or remove it with Tools > Restore System and "Everything, including other mods", before using this tweak.\n'
            exit 0
        fi
    done
    # mzd_vehicle_hud always exits 0; it encodes dbus failures as the string 'unknown'.
    hud=$(mzd_vehicle_hud)
    case "$hud" in
        WHUD_color)
            lang_code=$(mzd_vehicle_display_language)
            lang_name=$(mzd_vehicle_hud_blocked_language_name "$lang_code" 2>/dev/null || :)
            if [ -n "$lang_name" ] && ! mzd_vehicle_cluster_language_english_installed; then
                printf 'warning\tDetected Windshield HUD with %s CMU language. Install Instrument Cluster and HUD Language tweak with English language for street names to appear on HUD.\n' "$lang_name"
            else
                printf 'info\tDetected supported Windshield HUD. Displaying street names should work.\n'
            fi
            ;;
        CHUD_mono)
            printf 'warning\tDetected Combiner HUD (monochrome). Displaying street names will not work.\n'
            ;;
        CHUD_color)
            printf 'warning\tDetected Combiner HUD (color). Displaying street names will not work.\n'
            ;;
        none)
            printf 'warning\tThis vehicle has no HUD. Displaying navigation information will not work.\n'
            ;;
        unknown|*)
            printf 'warning\tUnknown HUD type. Displaying street names may not work.\n'
            ;;
    esac

    if [ "$(aa_touch_read lvds_speed_restriction)" = enable ] && [ "$(aa_touch_read bus_bcm_speed_restriction)" = enable ]; then
        printf 'warning\tTouchscreen while moving is disabled. Install Touchscreen While Driving tweak to disable speed restriction.\n'
    fi
)

# The installer seeds libpatch.conf from the template just before the install
# worker runs. A file still holding the template's placeholder passphrase gets
# a random one, so no two cars share the wireless AP password. A passphrase the
# user already set (or an earlier install generated) is never touched. The
# phone receives it over Bluetooth, so nobody has to type it.
aa_seed_psk() (
    . "$ROOT/lib/manifest.sh" && . "$ROOT/lib/config-data.sh" || exit 1
    records=$(mzd_config_records "$HERE") || exit 1
    conf=$(printf '%s\n' "$records" | awk -F "$(printf '\t')" '$1=="libpatch" && $2=="file"{print $3}') || exit 1
    [ -n "$conf" ] && [ -f "$conf" ] && [ ! -L "$conf" ] || exit 0
    awk '{sub(/\r$/,"")} /^[ \t]*aa_psk[ \t]*=/ {v=$0; sub(/^[^=]*=[ \t]*/,"",v); sub(/[ \t]+$/,"",v); last=v} END {exit last!="MazdaAndroidAuto"}' "$conf" || exit 0
    psk=$(dd if=/dev/urandom bs=64 count=1 2>/dev/null | md5sum | cut -c1-20) || exit 1
    case "$psk" in *[!0-9a-f]*|'') exit 1 ;; esac
    [ "${#psk}" = 20 ] || exit 1
    # *.tmp names are ignored by the payload directory check if interrupted.
    tmp="$conf.psk$$.tmp"
    (umask 077 && awk -v psk="$psk" '/^[ \t]*aa_psk[ \t]*=/ {print "aa_psk = " psk; next} {print}' "$conf" > "$tmp") &&
        mv "$tmp" "$conf" || { rm -f "$tmp"; exit 1; }
)

aa_disable_unsupported_hud_options() (
    hud_type=$(mzd_vehicle_hud)
    # The street name, exit number and Latin-folding options need a windshield
    # color HUD. Speed limit recognition needs a color HUD (WHUD_color or CHUD_color).
    # An undetected type ('unknown') leaves the defaults untouched.
    case "$hud_type" in
        none) no_hud=1; no_color_hud=1; no_whud=1 ;;
        CHUD_mono) no_hud=0; no_color_hud=1; no_whud=1 ;;
        CHUD_color) no_hud=0; no_color_hud=0; no_whud=1 ;;
        *) exit 0 ;;
    esac
    . "$ROOT/lib/manifest.sh" && . "$ROOT/lib/config-data.sh" || exit 1
    records=$(mzd_config_records "$HERE") || exit 1
    conf=$(printf '%s\n' "$records" | awk -F "$(printf '\t')" '$1=="libpatch" && $2=="file"{print $3}') || exit 1
    [ -n "$conf" ] && [ -f "$conf" ] && [ ! -L "$conf" ] || exit 0
    tmp="$conf.hud$$.tmp"
    (umask 077 && awk -v no_hud="$no_hud" -v no_color_hud="$no_color_hud" -v no_whud="$no_whud" '
        BEGIN { seen_hud = 0; seen_v16 = 0; seen_street = 0; seen_exit = 0; seen_latin = 0; seen_splimit = 0 }
        {
            raw = $0
            sub(/\r$/, "", raw)
            if (no_hud == 1 && raw ~ /^[ \t]*hud[ \t]*=/) { print "hud = false"; seen_hud = 1; next }
            if (no_hud == 1 && raw ~ /^[ \t]*use_protocol_v1_6[ \t]*=/) { print "use_protocol_v1_6 = false"; seen_v16 = 1; next }
            if (no_color_hud == 1 && raw ~ /^[ \t]*aa_speed_limit[ \t]*=/) { print "aa_speed_limit = false"; seen_splimit = 1; next }
            if (no_whud == 1 && raw ~ /^[ \t]*force_street_name[ \t]*=/) { print "force_street_name = false"; seen_street = 1; next }
            if (no_whud == 1 && raw ~ /^[ \t]*roundabout_prepend_exit_number[ \t]*=/) { print "roundabout_prepend_exit_number = false"; seen_exit = 1; next }
            if (no_whud == 1 && raw ~ /^[ \t]*hud_fold_latin[ \t]*=/) { print "hud_fold_latin = false"; seen_latin = 1; next }
            print
        }
        END {
            if (no_hud == 1 && !seen_hud) print "hud = false"
            if (no_hud == 1 && !seen_v16) print "use_protocol_v1_6 = false"
            if (no_color_hud == 1 && !seen_splimit) print "aa_speed_limit = false"
            if (no_whud == 1 && !seen_street) print "force_street_name = false"
            if (no_whud == 1 && !seen_exit) print "roundabout_prepend_exit_number = false"
            if (no_whud == 1 && !seen_latin) print "hud_fold_latin = false"
        }
    ' "$conf" > "$tmp") && mv "$tmp" "$conf" || { rm -f "$tmp"; exit 1; }
)

aa_disable_speed_limit_without_flavors() (
    flavors_dir="$HERE/assets/shims/speed_limit"
    has_flavor=0
    if [ -d "$flavors_dir" ] && [ ! -L "$flavors_dir" ]; then
        for entry in "$flavors_dir"/*; do
            [ -d "$entry" ] && [ ! -L "$entry" ] || continue
            if [ -f "$entry/flavor.conf" ] && [ ! -L "$entry/flavor.conf" ]; then
                has_flavor=1
                break
            fi
        done
    fi
    [ "$has_flavor" = 0 ] || exit 0
    . "$ROOT/lib/manifest.sh" && . "$ROOT/lib/config-data.sh" || exit 1
    records=$(mzd_config_records "$HERE") || exit 1
    conf=$(printf '%s\n' "$records" | awk -F "$(printf '\t')" '$1=="libpatch" && $2=="file"{print $3}') || exit 1
    [ -n "$conf" ] && [ -f "$conf" ] && [ ! -L "$conf" ] || exit 0
    tmp="$conf.splimit$$.tmp"
    (umask 077 && awk '
        BEGIN { seen_enabled = 0; seen_flavors = 0 }
        {
            raw = $0
            sub(/\r$/, "", raw)
            if (raw ~ /^[ \t]*aa_speed_limit[ \t]*=/) { print "aa_speed_limit = false"; seen_enabled = 1; next }
            if (raw ~ /^[ \t]*aa_speed_limit_flavors[ \t]*=/) { print "aa_speed_limit_flavors ="; seen_flavors = 1; next }
            print
        }
        END {
            if (!seen_enabled) print "aa_speed_limit = false"
            if (!seen_flavors) print "aa_speed_limit_flavors ="
        }
    ' "$conf" > "$tmp") && mv "$tmp" "$conf" || { rm -f "$tmp"; exit 1; }
)

if [ "${1:-}" = install ] && [ "${MZD_WORKER_DIRECT:-}" = 1 ]; then
    aa_seed_psk || { printf 'Cannot generate the wireless AP passphrase in libpatch.conf.\n' >&2; exit 1; }
    aa_disable_unsupported_hud_options || { printf 'Cannot update HUD defaults in libpatch.conf.\n' >&2; exit 1; }
    aa_disable_speed_limit_without_flavors || { printf 'Cannot update Speed Limit defaults in libpatch.conf.\n' >&2; exit 1; }
fi

mzd_bundle_main "$@"
code=$?
if [ "$code" = 0 ] && [ "${1:-}" = uninstall ] && [ "${MZD_PRESERVE_CONFIG:-0}" != 1 ]; then
    aa_diagnostics_remove || printf 'Warning: Could not remove all Android Auto diagnostic logs.\n' >&2
fi
exit "$code"
