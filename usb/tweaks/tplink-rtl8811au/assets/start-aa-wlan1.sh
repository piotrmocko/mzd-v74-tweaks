#!/bin/sh
# SPDX-License-Identifier: GPL-2.0-only
# Start wireless Android Auto on the USB adapter (wlan1), once at boot.
#
# Run by the start_aa_ap service in the service manifest (/jci/sm/sm.conf, or
# /jci/sm/sm_WCP.conf), after load_wlan1 and aap_service, as upstream's
# sm.conf.snippet does. reset-aa-dongle.sh runs it again to restart the AP
# after re-probing the adapter.
#
# Android Auto Mod owns the AP script (start-aa-ap.sh) and its settings
# (libpatch.conf). This only starts that script when Android Auto Mod is
# installed with wireless on and aa_iface = wlan1. With the built-in radio
# (aa_iface = wlan0) libpatch-aap_service.so starts it itself, so this does
# nothing. Never fails: nothing else depends on this service.

AA_DIR=${AA_DIR:-/data_persist/mzd-tweaks/shims/android-auto}
HERE=$(dirname "$(readlink -f "$0")")
CONF=$AA_DIR/libpatch.conf

log() { echo "start-aa-wlan1: $*"; }

# The last value of a key, as the shims read it: the key is case-insensitive
# and blanks around the key and the value are ignored.
value() {
    awk -F= -v key="$1" '
        { k = tolower($1); gsub(/[ \t]/, "", k) }
        k == key { v = $2; sub(/^[ \t]+/, "", v); sub(/[ \t\r]+$/, "", v); r = v }
        END { print r }' "$CONF" 2>/dev/null
}

if [ ! -f "$AA_DIR/start-aa-ap.sh" ] || [ ! -f "$CONF" ]; then
    log "Android Auto Mod is not installed - nothing to do"
    exit 0
fi
case "$(value wireless)" in
    [Tt][Rr][Uu][Ee]|1|[Yy][Ee][Ss]|[Oo][Nn]) ;;
    *) log "wireless Android Auto is off - nothing to do"; exit 0 ;;
esac
# aa_iface defaults to wlan1 in the shims and in start-aa-ap.sh.
IFACE=$(value aa_iface)
if [ -n "$IFACE" ] && [ "$IFACE" != wlan1 ]; then
    log "aa_iface is $IFACE, not wlan1 - nothing to do"
    exit 0
fi

# aaw_listend inherits these from start-aa-ap.sh and passes them to
# reset-aa-dongle.sh, whose defaults are upstream's /data_persist/oem-aa-mod
# layout.
LIBPATCH_CONF=$CONF
AP_START=$HERE/start-aa-wlan1.sh
AAW_RESET=$HERE/reset-aa-dongle.sh
export LIBPATCH_CONF AP_START AAW_RESET
log "starting $AA_DIR/start-aa-ap.sh on wlan1"
exec /bin/sh "$AA_DIR/start-aa-ap.sh"
