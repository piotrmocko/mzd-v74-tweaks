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
    # Exact adjacency detection: the whole inserted block, in order, between
    # its anchor neighbours. Anything else containing our service names is
    # partial/ambiguous and fails closed instead of falling back to the
    # current patch (which could add a second load_wlan1 entry).
    legacy_start=
    if [ -n "$before" ] && [ -f "$before" ]; then
        detected=$(awk '
            function is_load(s) { return s ~ /^        <service type="process" name="load_wlan1" / }
            function is_ap(s) { return s ~ /^        <service type="process" name="start_aa_ap" / }
            { lines[NR]=$0
              if (is_load($0)) loads++
              if (is_ap($0)) aps++
            }
            END {
                if (!loads && !aps) { print "none"; exit }
                if (loads != 1 || aps != 1) { print "ambiguous"; exit }
                for (i=1; i<=NR; i++) if (is_load(lines[i])) at=i
                # Block: load, 2 deps, close, blank, ap, 2 deps, close, blank, anchor.
                ok = is_ap(lines[at+5]) \
                    && lines[at+1] ~ /value="start_wifi"\/>$/ \
                    && lines[at+2] ~ /value="stage_usb"\/>$/ \
                    && lines[at+3] == "        </service>" \
                    && lines[at+4] == "" \
                    && lines[at+6] ~ /value="load_wlan1"\/>$/ \
                    && lines[at+7] ~ /value="aap_service"\/>$/ \
                    && lines[at+8] == "        </service>" \
                    && lines[at+9] == ""
                if (!ok) { print "ambiguous"; exit }
                anchor = lines[at+10]
                if (anchor ~ /^        <service type="jci_service" name="jciUSBMGR" / \
                    && lines[at-1] == "" \
                    && lines[at-2] == "        </service>" \
                    && lines[at-3] ~ /value="stage_usb"\/>$/) {
                    print "current"; exit
                }
                if (anchor ~ /^        <service type="jci_service" name="NMS_svc" / \
                    && lines[at+11] ~ /value="stage_wifi"\/>$/ \
                    && lines[at+12] ~ /value="start_wifi"\/>$/ \
                    && lines[at-1] ~ /^ *$/ \
                    && lines[at-2] == "        </service>" \
                    && lines[at-3] ~ /value="start_network"\/>$/) {
                    # Hunk context starts at the start_network dependency.
                    print "legacy " (at-3); exit
                }
                print "ambiguous"
            }
        ' "$before") || exit 1
        case "$detected" in
            none|current) cp "$patch_source" "$patch_target" || exit 1; exit 0 ;;
            legacy\ *) legacy_start=${detected#legacy } ;;
            *) printf 'Ambiguous TP-Link boot service block; refusing to prepare a patch.\n' >&2; exit 1 ;;
        esac
    else
        cp "$patch_source" "$patch_target" || exit 1
        exit 0
    fi
    # Rewrite the current-anchor patch to the legacy anchor, verifying every
    # substitution happens exactly once and the hunk header counts match the
    # body. The legacy hunk start comes from the target file, not a constant.
    awk -v start="$legacy_start" '
        /^--- / { headers++; print; next }
        /^\+\+\+ / { headers++; print; next }
        /^@@ / {
            hunks++
            if (!match($0, /^@@ -[0-9]+,[0-9]+ \+[0-9]+,[0-9]+ @@$/)) bad=1
            split($2, old_part, ","); split($3, new_part, ",")
            old_count = old_part[2]; new_count = new_part[2]
            printf "@@ -%d,%d +%d,%d @@\n", start, old_count, start, new_count
            next
        }
        /^             <dependency type="service" value="stage_usb"\/>$/ && !seen_dep {
            seen_dep++; print "             <dependency type=\"service\" value=\"start_network\"/>"; body_old++; body_new++; next
        }
        /^ $/ && !seen_blank { seen_blank++; print "          "; body_old++; body_new++; next }
        /^         <service type="jci_service" name="jciUSBMGR"/ {
            seen_anchor++
            print "         <service type=\"jci_service\" name=\"NMS_svc\" path=\"/jci/nms/nms.so\" autorun=\"yes\" retry_count=\"6\" reset_board=\"yes\" args=\"\" save_at_shutdown=\"yes\" save_blocking=\"no\" save_timeout=\"3500\" >"
            tail=1; body_old++; body_new++; next
        }
        /^             <dependency type="service" value="usb_drivers"\/>$/ {
            seen_usb++; print "             <dependency type=\"service\" value=\"stage_wifi\"/>"; body_old++; body_new++; next
        }
        /^         <\/service>$/ && tail {
            seen_tail++; print "             <dependency type=\"service\" value=\"start_wifi\"/>"; body_old++; body_new++; next
        }
        /^\+/ { body_new++; print; next }
        /^-/ { body_old++; print; next }
        /^ / { body_old++; body_new++; print; next }
        { bad=1; print }
        END {
            if (bad || headers != 2 || hunks != 1 || seen_dep != 1 || seen_blank != 1 \
                || seen_anchor != 1 || seen_usb != 1 || seen_tail != 1 \
                || body_old != old_count || body_new != new_count) exit 1
        }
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
