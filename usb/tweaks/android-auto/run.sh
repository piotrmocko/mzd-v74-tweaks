#!/bin/sh
if [ "${1:-}" = uninstall ] && [ "${2:-}" = --preserve-config ];then . "$(dirname "$(readlink -f "$0")")/../../lib/config-args.sh" || exit 1;fi
set -u
SELF=$(readlink -f "$0") || exit 1
HERE=$(dirname "$SELF")
ROOT=$(CDPATH= cd "$HERE/../.." && pwd) || exit 1
. "$ROOT/lib/bundle.sh" || exit 1
. "$ROOT/lib/vehicle.sh" || exit 1
. "$HERE/settings-patch.sh" || exit 1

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
            printf 'info\tDetected supported Windshield HUD. Displaying street names should work.\n'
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

mzd_bundle_main "$@"
