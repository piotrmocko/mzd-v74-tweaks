#!/bin/sh
# start-aa-ap.sh — start the AP for wireless Android Auto, once at boot, and
# keep it up for the whole drive. Two setups, chosen by aa_iface in
# libpatch.conf:
#
# 1. USB adapter (aa_iface = wlan1, default): 5 GHz, e.g. aa_channel = 36.
#    Runs as a one-shot sm service that depends on the Wi-Fi driver service
#    (load_wlan1) and on aap_service; see sm.conf.snippet. While the unit is
#    woken without ignition the USB hub is powered down, so the script waits
#    for the hub and the adapter.
#
# 2. Built-in radio (aa_iface = wlan0, no USB adapter): 2.4 GHz only, so set
#    aa_channel to 1..11 (6 is a good start; hostapd then uses hw_mode=g).
#    libpatch-aap_service starts this script itself when aap_service loads, so
#    no sm.conf service is needed (one would also be harmless: see the lock
#    below). The unit's own Wi-Fi must not use the radio: turn the car's Wi-Fi
#    hotspot / Wi-Fi off in the car settings. If wpa_supplicant or a hostapd
#    that is not ours is running, the script leaves the radio alone and logs
#    why. Bluetooth shares the 2.4 GHz band on this chip, so a call or a
#    pairing can briefly disturb the video.
#
# hostapd runs from /tmp/aa-hostapd-wlan1.conf (the name is historical; it is
# used for both setups), which libpatch-aap_service writes from libpatch.conf
# when aap_service loads, so the AP matches what the phone is told over
# Bluetooth. The wait for the file below covers running it by hand.
#
# NMS is not involved. The unit may run its own hostapd too (OEM Wi-Fi,
# wireless CarPlay), so hostapd is always matched by its config path in
# /proc/<pid>/cmdline, never by name. Every step is idempotent, because
# aap_service starts the script again whenever it restarts.

SELF_SCRIPT=$(readlink -f "$0" 2>/dev/null)
[ -n "$SELF_SCRIPT" ] || SELF_SCRIPT=$0
HERE=$(dirname "$SELF_SCRIPT")
# libpatch.conf and the helpers: next to this script (MZD Tweaks layout), else
# the classic /data_persist/oem-aa-mod. AA_CONF_LP / AAW_DIR override both.
if [ -n "${AAW_DIR:-}" ]; then TOOLS_DIR=$AAW_DIR
elif [ -f "$HERE/aaw_listend" ]; then TOOLS_DIR=$HERE
else TOOLS_DIR=/data_persist/oem-aa-mod; fi
if [ -n "${AA_CONF_LP:-}" ]; then CONF_LP=$AA_CONF_LP
elif [ -f "$HERE/libpatch.conf" ]; then CONF_LP=$HERE/libpatch.conf
else CONF_LP=/data_persist/oem-aa-mod/libpatch.conf; fi
# aa_iface: AA_IFACE, else the last aa_iface line of libpatch.conf, else wlan1.
# The key is case-insensitive and blanks around it are ignored, as in the shims.
IFACE=${AA_IFACE:-$(awk -F= '
    { k = tolower($1); gsub(/[ \t]/, "", k) }
    k == "aa_iface" { v = $2; sub(/^[ \t]+/, "", v); sub(/[ \t\r]+$/, "", v); r = v }
    END { print r }' "$CONF_LP" 2>/dev/null)}
case "$IFACE" in
    *[!A-Za-z0-9_.-]*) log_early="ignoring invalid aa_iface '$IFACE'"; IFACE= ;;
esac
[ -n "$IFACE" ] || IFACE=wlan1
HUB_SPOOF=1
case "$(awk -F= '
    { raw = $0; sub(/\r$/, "", raw); sub(/#.*/, "", raw) }
    index(raw, "=") {
        k = tolower(substr(raw, 1, index(raw, "=") - 1)); gsub(/[ \t]/, "", k)
        if (k == "aa_hub_spoof") {
            v = tolower(substr(raw, index(raw, "=") + 1))
            sub(/^[ \t]+/, "", v); sub(/[ \t]+$/, "", v); r = v
        }
    }
    END { print r }' "$CONF_LP" 2>/dev/null)" in
    false|0|no|off) HUB_SPOOF=0 ;;
esac
AA_SYS_USB=${AA_SYS_USB:-/sys/bus/usb/devices}
AA_SYS_NET=${AA_SYS_NET:-/sys/class/net}
AA_HMI_BUS=${AA_HMI_BUS:-unix:path=/tmp/dbus_hmi_socket}
AA_SERVICE_BUS=${AA_SERVICE_BUS:-unix:path=/tmp/dbus_service_socket}
AA_PROC=${AA_PROC:-/proc}
HUB_SCHEME_PID=${AA_HUB_PID:-/tmp/aa-hub-scheme.pid}
HUB_SCHEME_LOG=${AA_HUB_LOG:-/tmp/aa-hub-scheme.log}
AA_HUB_POLL_SECS=${AA_HUB_POLL_SECS:-3}
AA_HUB_BOOT_WAIT=${AA_HUB_BOOT_WAIT:-90}
AA_HUB_SETTLE_SECS=${AA_HUB_SETTLE_SECS:-12}
AA_HUB_WAKE_SECS=${AA_HUB_WAKE_SECS:-15}
AA_HUB_REPEAT=${AA_HUB_REPEAT:-6}
AA_HUB_REPEAT_SECS=${AA_HUB_REPEAT_SECS:-5}
AP_IP=192.168.53.1
CONF=${AA_HOSTAPD_CONF:-/tmp/aa-hostapd-wlan1.conf}
DHCP=${AA_DHCP_CONF:-/tmp/aa-udhcpd.conf}
LEASES=${AA_DHCP_LEASES:-/tmp/aa-udhcpd.leases}     # udhcpd's default /var/lib/misc/ does not exist here
log() { echo "start-aa-ap: $*"; }
[ -n "${log_early:-}" ] && log "$log_early"


# ---- per-boot breadcrumb -----------------------------------------------------
# Runtime logs are in /tmp and lost at reboot, so one line per boot goes to a
# persistent file. Lines are keyed by the first 8 characters of
# /proc/sys/kernel/random/boot_id, because the clock restarts at 1970 on every
# boot. reset-aa-dongle.sh and aaw_listend use the same key. A driver loader may
# write its own line to the same file; if that line is present and this one is
# missing, aap_service never came up.
BOOTLOG=${BOOTLOG:-/data_persist/log/aaw-boot.log}
BOOTLOG_DIR=$(dirname "$BOOTLOG")
# /data_persist/log is an OEM directory and always exists; it is never created
# here. If it is missing, say so and keep the AP going without the breadcrumb.
if [ ! -d "$BOOTLOG_DIR" ]; then
    log "ERROR: $BOOTLOG_DIR does not exist — no boot breadcrumb this time"
    BOOTLOG=
fi
BOOT_ID=$(cut -c1-8 /proc/sys/kernel/random/boot_id 2>/dev/null)
[ -z "$BOOT_ID" ] && BOOT_ID=noid

# State read from /sys. The full USB device list tells "hub down", "dongle
# absent" and "present but not bound" apart without assuming a dongle model.
bc_common() {
    bc_up=$(cut -d. -f1 /proc/uptime 2>/dev/null)
    bc_usb=$(ls /sys/bus/usb/devices 2>/dev/null | tr '\n' ',')
    bc_mod=no
    for m in rtl8812au rt2800usb; do
        grep -q "^$m " /proc/modules 2>/dev/null && bc_mod=$m
    done
    bc_bound=no
    if [ "$bc_mod" != no ]; then
        set -- /sys/bus/usb/drivers/$bc_mod/*-*:*
        [ -e "$1" ] && bc_bound=${1##*/}
    fi
    bc_wlans=$(ls -d /sys/class/net/wlan* 2>/dev/null | sed 's|.*/||' | tr '\n' ',')
    [ -z "$bc_wlans" ] && bc_wlans=NONE
}

# On a failing boot, keep the relevant dmesg lines (bounded, keyed to the boot).
bc_dmesg() {
    [ -n "$BOOTLOG" ] || return 0
    dmesg 2>/dev/null | grep -iE 'usb|hub|8812|rtl87|rt2800|wlan' | tail -40 \
        >> "$BOOTLOG_DIR/aaw-boot-$BOOT_ID.dmesg" 2>/dev/null
}

# Is the external USB hub powered and enumerated? Every USB device sits behind
# it, so this separates "unit still in standby" from "dongle missing". Root hubs
# (N-0:1.0) and host controllers (usbN) are always present; anything else is a
# device behind the hub.
hub_present() {
    for d in "$AA_SYS_USB"/*; do
        [ -e "$d" ] || continue
        case "${d##*/}" in
            usb[0-9]*|[0-9]-0:1.0|'*') continue ;;
            *) return 0 ;;
        esac
    done
    return 1
}

# Signature of root-attached external USB hubs (e.g. "1-1:2 "), ignoring root
# controllers (usbN), interfaces (*:*) and downstream ports (*.*). Linux bumps
# devnum on every re-enumeration, so even a sub-second voltage dip during
# engine cranking is detected while USB sticks plugged into the hub are ignored.
hub_signature() {
    sig=
    for d in "$AA_SYS_USB"/*; do
        [ -e "$d" ] || continue
        name=${d##*/}
        case "$name" in
            usb[0-9]*|*:*|*.*|'*') continue ;;
        esac
        dv=present
        [ -r "$d/devnum" ] && read -r dv < "$d/devnum" 2>/dev/null
        sig="${sig}${name}:${dv} "
    done
    if [ -z "$sig" ] && hub_present; then
        sig="subdevice:present "
    fi
    printf '%s\n' "$sig"
}

uptime_sec() {
    u=
    [ -r "$AA_PROC/uptime" ] && read -r u _ < "$AA_PROC/uptime" 2>/dev/null
    u=${u%%.*}
    case "$u" in ''|*[!0-9]*) return 1 ;; esac
    printf '%s\n' "$u"
}

keeper_should_run() {
    [ -f "$CONF_LP" ] && [ -f "$SELF_SCRIPT" ]
}

# ---- stock USB hub compatibility (USBHubScheme = 4) --------------------------
# On non-retrofit USB hubs (Desay MY14 = 1, Desay MY15 = 2, or unpowered = 0),
# jciUSBMGR reports a non-Clarion hub scheme on /tmp/dbus_service_socket, so
# blmjciaapa.so (ChangeHubSchemeToAvailable) maps:
#   scheme 0 (unpowered/unknown) -> Available = 0 (AAPA_AVAILABLE_PEND)
#   scheme 1, 2 (Desay stock)    -> Available = 1 (AAPA_UNAVAILABLE)
#   scheme 4 (Clarion MY15)      -> Available = 2 or 3 (AAPA_AVAILABLE)
# While Available is 0 or 1, jciAAPA and jciMMUI keep Android Auto hidden and
# refuse to switch video focus even though Wireless AA uses only Bluetooth +
# Wi-Fi (no MFi chip or USB data). Announcing scheme 4 (Clarion MY15) once
# jciAAPA is up — and re-announcing if the external USB hub powers up or resets
# later — unlocks Wireless AA on stock hubs while leaving genuine Clarion MY15
# hubs (already Available=2 or 3) untouched.
hub_log() {
    if [ -f "$HUB_SCHEME_LOG" ]; then
        sz=$(wc -c < "$HUB_SCHEME_LOG" 2>/dev/null || echo 0)
        case "$sz" in ''|*[!0-9]*) sz=0 ;; esac
        [ "$sz" -gt 16384 ] && : > "$HUB_SCHEME_LOG" 2>/dev/null
    fi
    up=$(cut -d. -f1 "$AA_PROC/uptime" 2>/dev/null)
    printf '[+%ss] aa-hub-scheme: %s\n' "${up:-?}" "$*" >> "$HUB_SCHEME_LOG" 2>/dev/null || :
}

hub_scheme_keeper_running() {
    [ -f "$HUB_SCHEME_PID" ] || return 1
    hp_pid=$(cat "$HUB_SCHEME_PID" 2>/dev/null)
    case "$hp_pid" in ''|*[!0-9]*) return 1 ;; esac
    kill -0 "$hp_pid" 2>/dev/null || return 1
    [ ! -r "$AA_PROC/$hp_pid/cmdline" ] ||
        tr '\0' ' ' < "$AA_PROC/$hp_pid/cmdline" 2>/dev/null | grep -q 'start-aa-ap\.sh'
}

aapa_available() {
    for bus in "$AA_HMI_BUS" "$AA_SERVICE_BUS"; do
        reply=$(dbus-send --address="$bus" --print-reply \
            --reply-timeout=1500 --dest=com.jci.aapa /com/jci/aapa \
            com.jci.aapa.GetAvailable 2>/dev/null) || continue
        val=$(printf '%s\n' "$reply" | awk '$1 == "byte" && $2 ~ /^[0-9]+$/ { print $2; exit }')
        if [ -n "$val" ]; then
            printf '%s\n' "$val"
            return 0
        fi
    done
    printf 'unknown\n'
}

carplay_bus_ready() {
    reply=$(dbus-send --address="$AA_HMI_BUS" --print-reply \
        --reply-timeout=1000 --dest=org.freedesktop.DBus /org/freedesktop/DBus \
        org.freedesktop.DBus.NameHasOwner string:com.jci.carplay 2>/dev/null) || return 1
    printf '%s\n' "$reply" | awk '$1 == "boolean" && $2 == "true" { found = 1 } END { exit !found }'
}

jciaapa_pid() {
    for c in "$AA_PROC"/[0-9]*/cmdline; do
        [ -r "$c" ] || continue
        case "$(tr '\0' ' ' < "$c" 2>/dev/null)" in
            *jciAAPA*|*blmjciaapa*)
                p=${c%/cmdline}
                printf '%s\n' "${p##*/}"
                return 0
                ;;
        esac
    done
    return 1
}

jciaapa_running() {
    jciaapa_pid >/dev/null
}

emit_hub_scheme_4() {
    if dbus-send --address="$AA_SERVICE_BUS" --type=signal \
        /com/jci/usbmgr com.jci.usbmgr.USBHubScheme int32:4 >/dev/null 2>&1; then
        hub_log "emitted com.jci.usbmgr.USBHubScheme int32:4 ($1)"
        return 0
    fi
    hub_log "WARN: dbus-send USBHubScheme int32:4 failed ($1)"
    return 1
}

run_hub_scheme_keeper() {
    LOCKED=
    trap - EXIT
    boot_limit=$AA_HUB_BOOT_WAIT
    fallback_limit=${AA_HUB_FALLBACK_WAIT:-15}
    start_up=$(uptime_sec || echo 0)
    waited=0
    aapa_unknown=0
    spoofed=0
    tracks_avail=0
    cp_synced=0
    carplay_bus_ready && cp_synced=1

    while [ "$waited" -lt "$boot_limit" ]; do
        keeper_should_run || exit 0
        now_up=$(uptime_sec || echo "$start_up")
        [ "$((now_up - start_up))" -ge "$boot_limit" ] && break
        avail=$(aapa_available)
        case "$avail" in
            2|3)
                hub_log "jciAAPA already reports Available=$avail after ${waited}s"
                tracks_avail=1
                break
                ;;
            0|1)
                emit_hub_scheme_4 "boot-${waited}s-avail${avail}"
                spoofed=1
                carplay_bus_ready && cp_synced=1
                sleep 1
                post=$(aapa_available)
                case "$post" in
                    2|3)
                        tracks_avail=1
                        hub_log "jciAAPA confirmed Available=$post"
                        ;;
                esac
                break
                ;;
            *)
                if jciaapa_running; then
                    aapa_unknown=$((aapa_unknown + 1))
                    if [ "$aapa_unknown" -ge "$fallback_limit" ]; then
                        emit_hub_scheme_4 "boot-fallback-${waited}s"
                        spoofed=1
                        carplay_bus_ready && cp_synced=1
                        break
                    fi
                fi
                ;;
        esac
        sleep 1
        waited=$((waited + 1))
    done
    # GetAvailable never gave an answer (bus policy, renamed method or an
    # unexpected process name): announce scheme 4 anyway rather than never.
    if [ "$spoofed" = 0 ] && [ "$tracks_avail" = 0 ]; then
        emit_hub_scheme_4 "boot-timeout-${waited}s" && spoofed=1
        carplay_bus_ready && cp_synced=1
    fi

    prev_hub=$(hub_signature)
    prev_aapa_pid=$(jciaapa_pid || :)
    settle_left=$AA_HUB_SETTLE_SECS
    fallback_reemit_at=0
    [ "$spoofed" = 1 ] && [ "$tracks_avail" = 0 ] && [ "$settle_left" -ge 5 ] &&
        fallback_reemit_at=$((settle_left - 5))
    cp_checks=0
    loops=0
    # Other listeners (jciMMUI menu, CarPlay, navigation) may subscribe later
    # than jciAAPA, and GetAvailable only reflects jciAAPA. After every
    # announcement, repeat it a few times so late subscribers also get it.
    burst_left=0
    burst_wait=$AA_HUB_REPEAT_SECS
    [ "$spoofed" = 1 ] && burst_left=$AA_HUB_REPEAT

    while keeper_should_run; do
        if [ -n "${AA_HUB_MAX_LOOPS:-}" ] && [ "$loops" -ge "$AA_HUB_MAX_LOOPS" ]; then
            hub_log "max loops ($AA_HUB_MAX_LOOPS) reached — exiting"
            exit 0
        fi
        loops=$((loops + 1))

        cur_hub=$(hub_signature)
        if [ -n "$cur_hub" ] && [ "$cur_hub" != "$prev_hub" ]; then
            hub_log "external USB hub enumerated (${cur_hub% }) — watching USBHubScheme for ${AA_HUB_WAKE_SECS}s"
            settle_left=$AA_HUB_WAKE_SECS
            fallback_reemit_at=0
            [ "$spoofed" = 1 ] && [ "$tracks_avail" = 0 ] && [ "$settle_left" -ge 5 ] &&
                fallback_reemit_at=$((settle_left - 5))
            if [ "$spoofed" = 1 ]; then
                burst_left=$AA_HUB_REPEAT
                burst_wait=$AA_HUB_REPEAT_SECS
            fi
        fi
        prev_hub=$cur_hub

        if [ -z "$prev_aapa_pid" ] || ! kill -0 "$prev_aapa_pid" 2>/dev/null; then
            cur_aapa_pid=$(jciaapa_pid || :)
            if [ -n "$cur_aapa_pid" ] && [ "$cur_aapa_pid" != "$prev_aapa_pid" ]; then
                if [ -n "$prev_aapa_pid" ]; then
                    hub_log "jciAAPA restarted (pid $prev_aapa_pid -> $cur_aapa_pid) — watching USBHubScheme for ${AA_HUB_WAKE_SECS}s"
                    settle_left=$AA_HUB_WAKE_SECS
                fi
                prev_aapa_pid=$cur_aapa_pid
            fi
        fi

        if [ "$burst_left" -gt 0 ]; then
            burst_wait=$((burst_wait - 1))
            if [ "$burst_wait" -le 0 ]; then
                emit_hub_scheme_4 "repeat-$burst_left"
                burst_left=$((burst_left - 1))
                burst_wait=$AA_HUB_REPEAT_SECS
            fi
        fi

        if [ "$spoofed" = 1 ] && [ "$cp_synced" = 0 ] && [ "$cp_checks" -lt 30 ]; then
            cp_checks=$((cp_checks + 1))
            if carplay_bus_ready; then
                emit_hub_scheme_4 "carplay-ready"
                cp_synced=1
            fi
        fi

        if [ "$settle_left" -gt 0 ]; then
            settle_left=$((settle_left - 1))
            avail=$(aapa_available)
            case "$avail" in
                0|1)
                    emit_hub_scheme_4 "hub-reset-avail${avail}"
                    if [ "$spoofed" = 0 ] || [ "$burst_left" = 0 ]; then
                        burst_left=$AA_HUB_REPEAT
                        burst_wait=$AA_HUB_REPEAT_SECS
                    fi
                    spoofed=1
                    ;;
                2|3)
                    tracks_avail=1
                    ;;
                *)
                    if [ "$spoofed" = 1 ] && [ "$tracks_avail" = 0 ] &&
                       [ "$settle_left" = "$fallback_reemit_at" ]; then
                        emit_hub_scheme_4 "settle-fallback"
                    fi
                    ;;
            esac
        fi
        if [ "$settle_left" -gt 0 ] || [ "$burst_left" -gt 0 ]; then
            sleep 1
        else
            sleep "$AA_HUB_POLL_SECS"
        fi
    done
}

ensure_hub_scheme() {
    if [ "$HUB_SPOOF" = 0 ]; then
        log "aa_hub_spoof is disabled — skipping USBHubScheme keeper"
        return 0
    fi
    if ! command -v dbus-send >/dev/null 2>&1; then
        # The parent service may start this script with a minimal PATH.
        for p in /usr/bin /bin /usr/sbin /sbin; do
            [ -x "$p/dbus-send" ] && PATH=$PATH:$p && export PATH && break
        done
    fi
    if ! command -v dbus-send >/dev/null 2>&1; then
        log "WARN: dbus-send not found — skipping USBHubScheme keeper"
        return 0
    fi
    if hub_scheme_keeper_running; then
        log "aa-hub-scheme keeper already running (pid $(cat "$HUB_SCHEME_PID" 2>/dev/null))"
        return 0
    fi
    ( run_hub_scheme_keeper ) </dev/null >/dev/null 2>&1 &
    hp_new=$!
    echo "$hp_new" > "$HUB_SCHEME_PID" 2>/dev/null || :
    log "aa-hub-scheme keeper started (pid $hp_new) — log: $HUB_SCHEME_LOG"
}

RESULT=started-unexpected-exit    # updated as the script progresses
WAIT_CONF=0; WAIT_IFACE=0; HOSTAPD_TRIES=0; HOSTAPD_ERR=-; HUB_AT=never

breadcrumb() {
    [ -n "$LOCKED" ] && rm -rf "$LOCK"
    [ -n "$BOOTLOG" ] || return 0
    bc_common
    hp=no; for pid in $(pidof hostapd 2>/dev/null); do
        tr '\0' ' ' < "$AA_PROC/$pid/cmdline" 2>/dev/null | grep -q "$CONF" && hp=yes
    done
    dp=no; for pid in $(pidof udhcpd 2>/dev/null); do
        tr '\0' ' ' < "$AA_PROC/$pid/cmdline" 2>/dev/null | grep -q "$DHCP" && dp=yes
    done
    lp=no; pidof aaw_listend >/dev/null 2>&1 && lp=yes
    mac=-; [ -e "$AA_SYS_NET/$IFACE/address" ] && mac=$(cat "$AA_SYS_NET/$IFACE/address")
    echo "id=$BOOT_ID stage=ap up=${bc_up:-?}s iface=$IFACE:$( [ -e "$AA_SYS_NET/$IFACE" ] \
         && echo present || echo MISSING ) mod=$bc_mod bound=$bc_bound wlans=$bc_wlans" \
         "usb=$bc_usb mac=$mac conf=$( [ -f "$CONF" ] && echo yes || echo NO )" \
         "waitconf=${WAIT_CONF}s waitiface=${WAIT_IFACE}s hubat=$HUB_AT hostapd=$hp tries=$HOSTAPD_TRIES" \
         "hostapderr=$HOSTAPD_ERR udhcpd=$dp listend=$lp result=$RESULT" >> "$BOOTLOG" 2>/dev/null
    [ "$RESULT" = ap-up ] || bc_dmesg
}
# One instance at a time: on the built-in radio aap_service starts the script,
# and an sm.conf service or an aap_service restart may start it again while the
# first one is still waiting. mkdir is atomic; a lock left by a dead instance
# is taken over.
LOCK=${AA_AP_LOCK:-/tmp/aa-ap-start.lock}
LOCKED=
if ! mkdir "$LOCK" 2>/dev/null; then
    other=$(cat "$LOCK/pid" 2>/dev/null)
    if [ -n "$other" ] && kill -0 "$other" 2>/dev/null; then
        log "another start-aa-ap.sh (pid $other) is running — nothing to do"
        exit 0
    fi
    rm -rf "$LOCK"
    if ! mkdir "$LOCK" 2>/dev/null; then
        log "another start-aa-ap.sh took the lock — nothing to do"
        exit 0
    fi
fi
echo $$ > "$LOCK/pid"
LOCKED=1
trap breadcrumb EXIT
log "boot id $BOOT_ID (breadcrumb -> ${BOOTLOG:-none})"

# Is our hostapd (the one serving $CONF) running?
our_hostapd_running() {
    for pid in $(pidof hostapd 2>/dev/null); do
        tr '\0' ' ' < "$AA_PROC/$pid/cmdline" 2>/dev/null | grep -q "$CONF" && return 0
    done
    return 1
}

# Already up: nothing to do (safe on an sm retry).
if our_hostapd_running; then
    ensure_hub_scheme
    log "our hostapd ($CONF) already running — nothing to do"
    RESULT=already-running
    exit 0
fi

# Wait up to 30 s for libpatch-aap_service to write the conf.
i=0
while [ ! -f "$CONF" ] && [ "$i" -lt 30 ]; do sleep 1; i=$((i + 1)); done
WAIT_CONF=$i
if [ ! -f "$CONF" ]; then
    RESULT=no-ap-conf
    log "ERROR: $CONF not present after ${i}s — is wireless=true and is"
    log "       libpatch-aap_service.so preloaded into aap_service? Aborting AP."
    exit 0
fi

# Wait for the interface to appear. The driver service exits as soon as the
# module is loaded, and the interface appears a moment later; starting hostapd
# before that fails.
#
# The wait has to be long. When the unit wakes without ignition (door, CAN), it
# powers the external USB hub down, so no USB device exists until ignition
# arrives, which can be several minutes after boot. This is a one-shot service:
# giving up early means no wireless Android Auto for the rest of the drive.
#
# While the hub is down, keep waiting (up to 15 minutes, so a unit with no
# dongle does not wait forever). Once the hub is up the dongle appears within a
# second or two, so allow 30 s from that point. Progress is logged once a
# minute. Nothing else depends on this service, so nothing is blocked.
# Built-in radio: on the SoC bus (SDIO), not behind the USB hub. It exists from
# boot, so wait briefly and never for the hub. Leave it alone if the unit's own
# Wi-Fi is using it.
case "$(readlink -f "$AA_SYS_NET/$IFACE/device" 2>/dev/null)" in
    */usb*|'') BUILTIN=0 ;;
    *) BUILTIN=1 ;;
esac
[ "$IFACE" = wlan0 ] && BUILTIN=1
if [ "$BUILTIN" = 1 ]; then
    i=0
    while [ ! -e "$AA_SYS_NET/$IFACE" ] && [ "$i" -lt 60 ]; do sleep 1; i=$((i + 1)); done
    WAIT_IFACE=$i
    if [ ! -e "$AA_SYS_NET/$IFACE" ]; then
        RESULT=NO-IFACE-builtin
        log "ERROR: built-in $IFACE did not appear in ${i}s — AP not started"
        exit 0
    fi
    if pidof wpa_supplicant >/dev/null 2>&1; then
        RESULT=builtin-busy-wpa_supplicant
        log "built-in $IFACE is in use by the unit's Wi-Fi (wpa_supplicant) — leaving it alone"
        exit 0
    fi
    for pid in $(pidof hostapd 2>/dev/null); do
        if ! tr '\0' ' ' < "$AA_PROC/$pid/cmdline" 2>/dev/null | grep -q "$CONF"; then
            RESULT=builtin-busy-hostapd
            log "built-in $IFACE is in use by another hostapd (pid $pid) — leaving it alone"
            exit 0
        fi
    done
    log "built-in radio $IFACE (2.4 GHz unless aa_channel > 14) — no USB wait"
fi
i=0
while [ "$BUILTIN" = 0 ] && [ ! -e "$AA_SYS_NET/$IFACE" ] && [ "$i" -lt 900 ]; do
    sleep 1; i=$((i + 1))
    if hub_present; then
        if [ "$HUB_AT" = never ]; then
            HUB_AT=${i}s
            log "USB hub tree enumerated after ${i}s — now waiting for $IFACE"
        fi
        # 30 s from the moment the hub appeared.
        [ "$((i - ${HUB_AT%s}))" -ge 30 ] && break
    elif [ $((i % 60)) -eq 0 ]; then
        log "no USB hub yet (${i}s) — powered down until ignition; holding the AP wait open"
    fi
done
[ "$BUILTIN" = 1 ] || WAIT_IFACE=$i
if [ ! -e "$AA_SYS_NET/$IFACE" ]; then
    RESULT=NO-IFACE-dongle-absent
    if [ "$HUB_AT" = never ]; then
        RESULT=NO-USB-HUB-still-in-standby
        log "ERROR: the external USB hub never powered up in ${i}s — the unit stayed in"
        log "       standby (woken without ignition), so nothing could be on USB. Not a"
        log "       dongle fault; SYSTEM re-energises the hub when ignition arrives."
    else
        log "ERROR: hub came up at $HUB_AT but $IFACE never appeared (${i}s total) — the"
        log "       dongle is absent or its probe failed. See the breadcrumb dmesg dump."
    fi
    exit 0
fi
sleep 1                                   # let the new interface settle

# Bring the interface up with the AP address.
ifconfig "$IFACE" up 2>/dev/null
ifconfig "$IFACE" "$AP_IP" netmask 255.255.255.0 2>/dev/null

# The INPUT chain's policy is DROP and only wlan0 is allowed, so the phone's
# DHCP request and its connection to the AA TCP server would be dropped on
# wlan1. Accept everything on the AP interface. -C avoids duplicate rules on a
# re-run.
iptables -C INPUT -i "$IFACE" -j ACCEPT 2>/dev/null || iptables -I INPUT -i "$IFACE" -j ACCEPT
log "firewall: INPUT accept on $IFACE ensured"

# Start hostapd, with retries: the new interface can be briefly busy.
started=0; t=0
while [ "$t" -lt 5 ]; do
    HOSTAPD_ERR=$(hostapd -B "$CONF" 2>&1 >/dev/null | tail -1 | tr ' ' '_')
    [ -z "$HOSTAPD_ERR" ] && HOSTAPD_ERR=-
    if our_hostapd_running; then started=1; break; fi
    t=$((t + 1)); HOSTAPD_TRIES=$t
    log "hostapd attempt $t failed ($HOSTAPD_ERR); retrying in 2s..."
    sleep 2; ifconfig "$IFACE" up 2>/dev/null
done
if [ "$started" = 1 ]; then
    log "hostapd up on $IFACE ($AP_IP) from $CONF (after $t retr$( [ "$t" = 1 ] && echo y || echo ies ))"
else
    RESULT=hostapd-failed
    log "ERROR: hostapd failed to start on $CONF after $t attempts"
    exit 0
fi

# DHCP for the phone. The AA TCP server listens on $AP_IP:<aa_tcp_port>.
printf 'start 192.168.53.20\nend 192.168.53.254\ninterface %s\noption subnet 255.255.255.0\nopt router %s\nopt lease 86400\nlease_file %s\n' \
    "$IFACE" "$AP_IP" "$LEASES" > "$DHCP"
mkdir -p /var/lib/misc 2>/dev/null        # some udhcpd builds use this path regardless
: > "$LEASES" 2>/dev/null
if udhcpd "$DHCP" 2>/dev/null; then
    log "udhcpd up on $IFACE (leases in $LEASES)"
else
    log "WARNING: udhcpd failed — phone may associate but get no IP"
fi

# aaw_listend waits for the phone's wireless AA Bluetooth connection and runs
# aaw_handler for it. Skipped if not installed; the AP still comes up.
LISTEND=$TOOLS_DIR/aaw_listend
HANDLER=$TOOLS_DIR/aaw_handler
# The dongle re-probe script unbinds a USB device; it has no meaning for the
# built-in radio, so recovery stays off there.
[ "$BUILTIN" = 1 ] && AAW_RESET=${AAW_RESET:-/nonexistent-builtin-radio} && export AAW_RESET
if pidof aaw_listend >/dev/null 2>&1; then
    # Checked first: copying over a running /tmp/aaw/aaw_listend would fail
    # with "Text file busy".
    log "aaw_listend already running"
elif [ -f "$LISTEND" ] && [ -f "$HANDLER" ]; then
    # Installers that cannot set the executable bit (MZD Tweaks installs files
    # 0644) get runnable copies in RAM; /tmp is not mounted noexec on the unit.
    if [ ! -x "$LISTEND" ] || [ ! -x "$HANDLER" ]; then
        mkdir -p /tmp/aaw && cp "$LISTEND" "$HANDLER" /tmp/aaw/ \
            && chmod 755 /tmp/aaw/aaw_listend /tmp/aaw/aaw_handler \
            && LISTEND=/tmp/aaw/aaw_listend && HANDLER=/tmp/aaw/aaw_handler
    fi
    if [ -x "$LISTEND" ] && [ -x "$HANDLER" ]; then
        AAW_HANDLER="$HANDLER" AAW_IFACE="$IFACE" "$LISTEND" "$CONF_LP" >/tmp/aaw_listend.log 2>&1 &
        log "aaw_listend started (pid $!) — log: /tmp/aaw_listend.log"
    else
        log "ERROR: could not make aaw_listend/aaw_handler runnable — skipping auto-spawn"
    fi
else
    log "aaw_listend/aaw_handler not in $TOOLS_DIR — skipping auto-spawn"
fi
ensure_hub_scheme
RESULT=ap-up
exit 0
