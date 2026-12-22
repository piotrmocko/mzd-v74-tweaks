#!/bin/sh
set -u
SELF=$(readlink -f "$0") || exit 1
HERE=$(dirname "$SELF")
ROOT=$(CDPATH= cd "$HERE/../.." && pwd) || exit 1
USB_DEVICES=/sys/bus/usb/devices
# The cmu150-rtl8811au install guide puts the driver here; this package uses PAYLOAD_DIR.
MANUAL_DIR=/tmp/mnt/data_persist/wl
. "$ROOT/lib/bundle.sh" || exit 1
. "$HERE/diagnostics.sh" || exit 1

# Releases before the JP re-anchor inserted the boot services before NMS_svc
# (sm.conf line 603, sm_WCP.conf line 605); current releases insert them
# before jciUSBMGR so one patch applies to EU and JP. When the target still
# holds the legacy insertion, prepare the legacy patch instead: status then
# reports installed, an upgrade adds no second load_wlan1 entry, and
# uninstall removes the legacy block exactly.
mzd_bundle_patch() (
    patch_source=$1; patch_target=$2; before=${4:-}
    legacy=
    if [ -n "$before" ] && [ -f "$before" ]; then
        legacy=$(awk '
            /name="load_wlan1"/ { seen=1 }
            seen && /name="NMS_svc"/ { print "legacy"; exit }
            seen && /name="jciUSBMGR"/ { exit }
        ' "$before") || exit 1
    fi
    if [ "$legacy" != legacy ]; then
        cp "$patch_source" "$patch_target" || exit 1
        exit 0
    fi
    awk '
        /^@@ / {
            if ($0 ~ /-245,/) print "@@ -605,6 +605,16 @@"
            else print "@@ -603,6 +603,16 @@"
            next
        }
        /^             <dependency type="service" value="stage_usb"\/>$/ {
            print "             <dependency type=\"service\" value=\"start_network\"/>"
            next
        }
        /^ $/ { print "          "; next }
        /^         <service type="jci_service" name="jciUSBMGR"/ {
            print "         <service type=\"jci_service\" name=\"NMS_svc\" path=\"/jci/nms/nms.so\" autorun=\"yes\" retry_count=\"6\" reset_board=\"yes\" args=\"\" save_at_shutdown=\"yes\" save_blocking=\"no\" save_timeout=\"3500\" >"
            tail=1
            next
        }
        /^             <dependency type="service" value="usb_drivers"\/>$/ {
            print "             <dependency type=\"service\" value=\"stage_wifi\"/>"
            next
        }
        /^         <\/service>$/ && tail {
            print "             <dependency type=\"service\" value=\"start_wifi\"/>"
            next
        }
        { print }
    ' "$patch_source" > "$patch_target" || exit 1
)

mzd_bundle_prerequisites() (
    # The cmu150-rtl8811au install guide adds the same boot entry and files by
    # hand. Never add a second load_wlan1 service or adopt files this package
    # did not write. The entry and files are this package's own only while it
    # is registered as installed (an older version during an upgrade).
    . "$ROOT/lib/packages.sh" || exit 1
    state=
    if [ -e "$MZD_PACKAGE_STORE/$ID" ] || [ -L "$MZD_PACKAGE_STORE/$ID" ]; then
        state=$(mzd_package_state "$MZD_PACKAGE_STORE/$ID") || exit 1
    fi
    records=$(mzd_components records) || exit 1
    configs=$(printf '%s\n' "$records" | awk -F "$(printf '\t')" '$1=="patch"{print $2}') || exit 1
    # The start_aa_ap entry is this package's own only if the installed version
    # added it (1.1.0 and later). An older version left it to the user, who may
    # have added upstream oem-aa-mod's sm.conf.snippet by hand.
    own_ap=
    if [ "$state" = installed ] && grep -q 'name="start_aa_ap"' "$MZD_PACKAGE_STORE/$ID/package/tweaks/$ID/assets/sm.conf.patch" 2>/dev/null; then
        own_ap=1
    fi
    for config in $configs; do
        if [ "$state" != installed ] && { [ ! -f "$config" ] || [ -L "$config" ]; }; then
            printf 'block\tA required service configuration is missing or linked.\n'; exit 0
        fi
        if [ "$state" != installed ] && grep -q 'name="load_wlan1"' "$config"; then
            printf 'block\tA load_wlan1 boot entry is already in %s, probably added by hand from the cmu150-rtl8811au install guide. Remove it as described in that guide (Uninstall) before using this tweak.\n' "$config"
            exit 0
        fi
        if [ -z "$own_ap" ] && grep -q 'name="start_aa_ap"' "$config"; then
            printf 'block\tA start_aa_ap boot entry is already in %s, probably added by hand from the oem-aa-mod install guide (sm.conf.snippet). Remove it before using this tweak, which adds its own.\n' "$config"
            exit 0
        fi
    done
    for dir in "$MANUAL_DIR" "$PAYLOAD_DIR"; do
        if [ "$state" != installed ] && { [ -e "$dir" ] || [ -L "$dir" ]; }; then
            printf 'block\t%s already exists, probably from a driver installed by hand. Remove it as described in the cmu150-rtl8811au install guide (Uninstall) before using this tweak.\n' "$dir"
            exit 0
        fi
    done
    # Informational only: the external USB hub follows ACC/ignition, so the
    # adapter is often not powered while the installer runs.
    found=
    for device in "$USB_DEVICES"/*; do
        [ -r "$device/idVendor" ] && [ -r "$device/idProduct" ] || continue
        case "$(cat "$device/idVendor"):$(cat "$device/idProduct")" in
            2357:011e|2357:011f|2357:0120) found=1 ;;
        esac
    done
    if [ -n "$found" ]; then
        printf 'info\tA supported TP-Link Archer T2U adapter is connected.\n'
    else
        printf 'info\tNo supported adapter is connected right now. This is normal with ACC/ignition off; the driver binds when the adapter appears.\n'
    fi
)
mzd_bundle_main "$@"
code=$?
if [ "$code" = 0 ] && [ "${1:-}" = uninstall ]; then
    driver_diagnostics_remove || code=1
fi
exit "$code"
