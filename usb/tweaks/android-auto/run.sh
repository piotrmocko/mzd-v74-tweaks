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

aa_hud_blocked_language_name() {
    # Display Characters codes (VBS control type 2) known to hide street names
    # on a color windshield HUD. Add codes as users confirm them (see
    # src/mazda/patches/libpatch-svcjciblmsettings/cluster_language.c).
    case "${1:-}" in
        21) printf 'Hungarian\n' ;;
        *) return 1 ;;
    esac
}

aa_cluster_language_english_installed() (
    . "$ROOT/lib/packages.sh" || exit 1
    entry="$MZD_PACKAGE_STORE/cluster-language"
    [ -d "$entry" ] && [ ! -L "$entry" ] || exit 1
    [ "$(mzd_package_state "$entry" 2>/dev/null || :)" = installed ] || exit 1
    package="$entry/package"
    [ -d "$package" ] && [ ! -L "$package" ] || exit 1
    settings="$package/settings.conf"
    [ -f "$settings" ] && [ ! -L "$settings" ] && [ -r "$settings" ] || exit 1
    awk '
        BEGIN { lang = ""; code = "0" }
        { sub(/\r$/, "") }
        /^hud_display_language=/ { lang = substr($0, 22); next }
        /^hud_display_code=/ { code = substr($0, 18); next }
        END {
            if (code ~ /^[0-9]+$/ && (code + 0) > 0) {
                c = code + 0
                exit !(c == 2 || c == 4 || c == 7)
            }
            exit !(lang == "en-uk" || lang == "en-us" || lang == "en-au")
        }
    ' "$settings"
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
            for(i=1;i<=n;i++)if(tokens[i] ~ /(^|\/)libpatch-(blmjciaapa|svcjcinavi|aap_service)\.so$/ && !(tokens[i] in own_set))bad=1
          }
          END{exit bad}
        ' "$config"; then
            printf 'block\tAnother Android Auto Mod shim is already referenced. Uninstall it with its original installer before using this tweak.\n'
            exit 0
        fi
    done
    # mzd_vehicle_hud always exits 0; it encodes dbus failures as the string 'unknown'.
    hud=$(mzd_vehicle_hud)
    case "$hud" in
        WHUD_color)
            lang_code=$(mzd_vehicle_display_language)
            lang_name=$(aa_hud_blocked_language_name "$lang_code" 2>/dev/null || :)
            if [ -n "$lang_name" ] && ! aa_cluster_language_english_installed; then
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

aa_disable_hud_if_absent() (
    [ "$(mzd_vehicle_hud)" = none ] || exit 0
    . "$ROOT/lib/manifest.sh" && . "$ROOT/lib/config-data.sh" || exit 1
    records=$(mzd_config_records "$HERE") || exit 1
    conf=$(printf '%s\n' "$records" | awk -F "$(printf '\t')" '$1=="libpatch" && $2=="file"{print $3}') || exit 1
    [ -n "$conf" ] && [ -f "$conf" ] && [ ! -L "$conf" ] || exit 0
    tmp="$conf.hud$$.tmp"
    (umask 077 && awk '
        BEGIN { seen_hud = 0; seen_v16 = 0 }
        {
            raw = $0
            sub(/\r$/, "", raw)
            if (raw ~ /^[ \t]*hud[ \t]*=/) { print "hud = false"; seen_hud = 1; next }
            if (raw ~ /^[ \t]*use_protocol_v1_6[ \t]*=/) { print "use_protocol_v1_6 = false"; seen_v16 = 1; next }
            print
        }
        END {
            if (!seen_hud) print "hud = false"
            if (!seen_v16) print "use_protocol_v1_6 = false"
        }
    ' "$conf" > "$tmp") && mv "$tmp" "$conf" || { rm -f "$tmp"; exit 1; }
)

if [ "${1:-}" = install ]; then
    aa_seed_psk || { printf 'Cannot generate the wireless AP passphrase in libpatch.conf.\n' >&2; exit 1; }
    aa_disable_hud_if_absent || { printf 'Cannot update HUD defaults in libpatch.conf.\n' >&2; exit 1; }
fi

mzd_bundle_main "$@"
code=$?
if [ "$code" = 0 ] && [ "${1:-}" = uninstall ] && [ "${MZD_PRESERVE_CONFIG:-0}" != 1 ]; then
    aa_diagnostics_remove || printf 'Warning: Could not remove all Android Auto diagnostic logs.\n' >&2
fi
exit "$code"
