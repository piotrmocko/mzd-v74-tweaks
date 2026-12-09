#!/bin/sh
# Detached shutdown diagnostic collector for CMU + aftermarket LVDS displays.
# Read-only during shutdown; requires no changes to / or /jci/scripts/stage_1.sh.
# Compatible with POSIX sh and CMU BusyBox 1.19.2.
set -u
umask 022

PATH=/usr/sbin:/usr/bin:/sbin:/bin
export PATH

SELF=$(readlink -f "$0" 2>/dev/null) || SELF=$0

SHUTDOWN_DIAG_ROOT=${SHUTDOWN_DIAG_ROOT:-}
SHUTDOWN_DIAG_ROOT=${SHUTDOWN_DIAG_ROOT%/}
SHUTDOWN_DIAG_PROC=${SHUTDOWN_DIAG_PROC:-/proc}
SHUTDOWN_DIAG_WAIT=${SHUTDOWN_DIAG_WAIT:-120}
SHUTDOWN_DIAG_DURATION=${SHUTDOWN_DIAG_DURATION:-60}
SHUTDOWN_DIAG_SKIP_REMOUNT=${SHUTDOWN_DIAG_SKIP_REMOUNT:-0}

MAX_RUNS=5

rpath() {
    if [ -n "$SHUTDOWN_DIAG_ROOT" ]; then
        printf '%s%s\n' "$SHUTDOWN_DIAG_ROOT" "$1"
    else
        printf '%s\n' "$1"
    fi
}

DATA_DIR=$(rpath /data/mzd-shutdown-diag)
INSTALLED_SELF="$DATA_DIR/diagnose-shutdown.sh"
PID_FILE="$DATA_DIR/collector.pid"
LOG_DIR=$(rpath /var/log/running_log)
SYS_GPIO=$(rpath /sys/class/gpio)
SYS_BACKLIGHT=$(rpath /sys/class/backlight)
SYS_NVRAM=$(rpath /sys/class/nvram/nv-config/keys)
FB_DEV=$(rpath /dev/fb0)
VERSION_INI=$(rpath /jci/version.ini)
LVDS_BIN=$(rpath /jci/lvds/lvds_service)
OEM_LVDS_SERVICE_MD5='1d3e74362d4a97814a9f0fb316ff583f'
LVDS_SHIM=$(rpath /tmp/mnt/data_persist/mzd-tweaks/shims/lvds-handshake-fix/lvds_handshake_fix.so)
SM_CONF=$(rpath /jci/sm/sm.conf)
SM_WCP_CONF=$(rpath /jci/sm/sm_WCP.conf)
ECO_APP=$(rpath /jci/gui/apps/ecoenergy/js/ecoenergyApp.js)
FUEL_SHIM_DIR=$(rpath /tmp/mnt/data_persist/mzd-tweaks/shims/fuel-consumption-ending)
JCI_LOG_SH=$(rpath /jci/scripts/jci-log.sh)
TMP_DIR=$(rpath /tmp)
USB_MNT_BASE=$(rpath /tmp/mnt)

usage() {
    cat <<'EOF'
Usage: sh diagnose-shutdown.sh <arm|status|stop|pack|clean> [options]

Subcommands:
  arm [--wait SEC] [--duration SEC] [--now]
                          Detach background collector waiting for ACC_Sense change
                          (defaults: wait 120s, capture duration 60s)
  status                  Show collector status, ACC_Sense value, and captured runs
  stop                    Stop an armed or active background collector
  pack [FILE.tar.gz]      Archive /data/mzd-shutdown-diag (default: script USB mount, else /tmp)
  clean                   Stop any collector and remove /data/mzd-shutdown-diag
EOF
}

is_uint() {
    case "$1" in
        ''|*[!0-9]*) return 1 ;;
    esac
    return 0
}

read_uptime_sec() {
    if [ -r "$SHUTDOWN_DIAG_PROC/uptime" ]; then
        awk '{ printf "%d\n", $1 }' "$SHUTDOWN_DIAG_PROC/uptime" 2>/dev/null || printf '0\n'
    else
        date +%s 2>/dev/null || printf '0\n'
    fi
}

read_uptime_raw() {
    if [ -r "$SHUTDOWN_DIAG_PROC/uptime" ]; then
        tr '\n' ' ' < "$SHUTDOWN_DIAG_PROC/uptime" 2>/dev/null || printf 'unknown'
    else
        printf 'unknown'
    fi
}

read_acc_value() {
    if [ -r "$SYS_GPIO/ACC_Sense/value" ]; then
        tr -d ' \n\r\t' < "$SYS_GPIO/ACC_Sense/value" 2>/dev/null || printf 'err'
    else
        printf 'missing'
    fi
}

collector_pid() {
    [ -f "$PID_FILE" ] || return 1
    pid=$(tr -d ' \n\r\t' < "$PID_FILE" 2>/dev/null) || return 1
    is_uint "$pid" || return 1
    kill -0 "$pid" 2>/dev/null || return 1
    if [ -r "$SHUTDOWN_DIAG_PROC/$pid/cmdline" ]; then
        cmd=$(tr '\000' ' ' < "$SHUTDOWN_DIAG_PROC/$pid/cmdline" 2>/dev/null) || cmd=''
        case "$cmd" in
            *diagnose-shutdown.sh* | *_collect*) ;;
            '') ;;
            *) return 1 ;;
        esac
    fi
    printf '%s\n' "$pid"
    return 0
}

sleep_200ms() {
    if command -v usleep >/dev/null 2>&1; then
        usleep 200000 2>/dev/null || sleep 1
        return 0
    fi
    return 1
}

sleep_500ms() {
    if command -v usleep >/dev/null 2>&1; then
        usleep 500000 2>/dev/null || sleep 1
        return 0
    fi
    sleep 1
}

prune_old_runs() {
    set -- "$DATA_DIR"/run-[0-9]*
    count=0
    for d do
        [ -d "$d" ] && count=$((count + 1))
    done
    [ "$count" -gt "$MAX_RUNS" ] || return 0
    remove_n=$((count - MAX_RUNS))
    for d do
        [ -d "$d" ] || continue
        [ "$remove_n" -gt 0 ] || break
        rm -rf "$d"
        remove_n=$((remove_n - 1))
    done
}

next_run_dir() {
    seq_file="$DATA_DIR/seq.txt"
    max_seq=0
    if [ -r "$seq_file" ]; then
        raw_seq=$(cat "$seq_file" 2>/dev/null || printf '')
        is_uint "$raw_seq" && max_seq=$raw_seq
    fi
    for d in "$DATA_DIR"/run-[0-9]*; do
        [ -d "$d" ] || continue
        d_base=${d##*/}
        d_num=${d_base#run-}
        d_num=${d_num%%-*}
        while :; do
            case "$d_num" in 0[0-9]*) d_num=${d_num#0} ;; *) break ;; esac
        done
        is_uint "$d_num" && [ "$d_num" -gt "$max_seq" ] && max_seq=$d_num
    done

    seq=$((max_seq + 1))
    attempts=0
    while [ "$attempts" -lt 100 ]; do
        tag=$(printf '%04d' "$seq")
        cand="$DATA_DIR/run-$tag-u$START_UP"
        if mkdir "$cand" 2>/dev/null; then
            if ! printf '%s\n' "$seq" > "$seq_file"; then
                printf 'warning: failed to update %s\n' "$seq_file" >&2
            fi
            printf '%s\n' "$cand"
            return 0
        fi
        seq=$((seq + 1))
        attempts=$((attempts + 1))
    done
    printf 'error: failed to create unique run directory in %s\n' "$DATA_DIR" >&2
    return 1
}

write_static_snapshot() {
    out="$RUN_DIR/static.txt"
    {
        printf '=== CMU Shutdown Diagnostic - Static Snapshot ===\n'
        printf 'start_uptime=%s\n' "$START_UP"
        printf 'proc_uptime=%s\n' "$(read_uptime_raw)"

        if [ -r "$VERSION_INI" ]; then
            printf '\n=== version.ini ===\n'
            cat "$VERSION_INI"
        fi

        if [ -r "$SHUTDOWN_DIAG_PROC/mounts" ]; then
            printf '\n=== /proc/mounts ===\n'
            cat "$SHUTDOWN_DIAG_PROC/mounts"
        fi

        printf '\n=== lvds_service status ===\n'
        if [ -r "$LVDS_BIN" ]; then
            if command -v md5sum >/dev/null 2>&1; then
                lvds_md5=$(md5sum "$LVDS_BIN" 2>/dev/null | awk '{print $1}')
                printf 'md5=%s\n' "${lvds_md5:-unknown}"
                if [ "$lvds_md5" = "$OEM_LVDS_SERVICE_MD5" ]; then
                    printf 'state=stock\n'
                else
                    printf 'state=modified\n'
                fi
            fi
        else
            printf 'missing: %s\n' "$LVDS_BIN"
        fi

        printf '\n=== lvds-handshake-fix status ===\n'
        if [ -f "$LVDS_SHIM" ]; then
            shim_md5=''
            if command -v md5sum >/dev/null 2>&1; then
                shim_md5=$(md5sum "$LVDS_SHIM" 2>/dev/null | awk '{print $1}')
            fi
            printf 'shim=present md5=%s (%s)\n' "${shim_md5:-unknown}" "$LVDS_SHIM"
        else
            printf 'shim=absent (%s)\n' "$LVDS_SHIM"
        fi
        for sc in "$SM_CONF" "$SM_WCP_CONF"; do
            if [ -r "$sc" ]; then
                if grep -q 'lvds_handshake_fix.so' "$sc" 2>/dev/null; then
                    printf 'loader=%s preload=present\n' "$sc"
                else
                    printf 'loader=%s preload=absent\n' "$sc"
                fi
            else
                printf 'loader=%s unreadable\n' "$sc"
            fi
        done

        printf '\n=== fuel-consumption-ending status ===\n'
        if [ -d "$FUEL_SHIM_DIR" ]; then
            printf 'shim_dir=present (%s)\n' "$FUEL_SHIM_DIR"
        else
            printf 'shim_dir=absent\n'
        fi
        if [ -r "$ECO_APP" ]; then
            if grep -q 'MOD fuel-ending' "$ECO_APP" 2>/dev/null; then
                printf 'ecoenergy_patch=present\n'
            else
                printf 'ecoenergy_patch=absent\n'
            fi
        else
            printf 'ecoenergy_js=missing (%s)\n' "$ECO_APP"
        fi

        printf '\n=== GPIO values ===\n'
        if [ -d "$SYS_GPIO" ]; then
            for gf in "$SYS_GPIO"/*/value; do
                [ -r "$gf" ] || continue
                gname=$(basename "$(dirname "$gf")")
                printf '%s=%s\n' "$gname" "$(tr '\n' ' ' < "$gf" 2>/dev/null)"
            done
        else
            printf 'missing: %s\n' "$SYS_GPIO"
        fi

        printf '\n=== Backlight ===\n'
        if [ -d "$SYS_BACKLIGHT" ]; then
            for bf in "$SYS_BACKLIGHT"/*/*; do
                if [ ! -f "$bf" ] || [ ! -r "$bf" ]; then continue; fi
                printf '%s=%s\n' "$bf" "$(tr '\n' ' ' < "$bf" 2>/dev/null)"
            done
        else
            printf 'none\n'
        fi

        printf '\n=== NVRAM lvds_* and region ===\n'
        if [ -d "$SYS_NVRAM" ]; then
            for kf in "$SYS_NVRAM"/lvds_* "$SYS_NVRAM"/region_info; do
                [ -r "$kf" ] || continue
                printf '%s=%s\n' "$(basename "$kf")" "$(tr '\n' ' ' < "$kf" 2>/dev/null)"
            done
        else
            printf 'missing: %s\n' "$SYS_NVRAM"
        fi

        if [ -x "$JCI_LOG_SH" ]; then
            printf '\n=== jci-log.sh status all ===\n'
            "$JCI_LOG_SH" status all 2>&1 || :
        fi
    } > "$out" 2>&1
    sync 2>/dev/null || :
}

query_dbus_state() {
    command -v dbus-send >/dev/null 2>&1 || return 0
    sock=''
    if [ -S "$TMP_DIR/dbus_service_socket" ]; then
        sock="$TMP_DIR/dbus_service_socket"
    elif [ -S "$TMP_DIR/dbus_hmi_socket" ]; then
        sock="$TMP_DIR/dbus_hmi_socket"
    fi
    [ -n "$sock" ] || return 0
    for method in GetCurrentSystemState GetCurrentAccStatus; do
        res=$(dbus-send --address="unix:path=$sock" --type=method_call --print-reply \
            --reply-timeout=1000 --dest=com.jci.blm.system /com/jci/blm/system \
            "com.jci.blmsystem.Interface.$method" 2>&1) || res="ERR: $res"
        if [ "$sock" = "$TMP_DIR/dbus_service_socket" ] && [ -S "$TMP_DIR/dbus_hmi_socket" ]; then
            case "$res" in
                ERR:*|*Error*)
                    res2=$(dbus-send --address="unix:path=$TMP_DIR/dbus_hmi_socket" --type=method_call --print-reply \
                        --reply-timeout=1000 --dest=com.jci.blm.system /com/jci/blm/system \
                        "com.jci.blmsystem.Interface.$method" 2>&1) || res2="ERR: $res2"
                    case "$res2" in ERR:*|*Error*) ;; *) res=$res2 ;; esac
                    ;;
            esac
        fi
        printf '  dbus %s: %s\n' "$method" "$(printf '%s' "$res" | tr '\n' ' ')"
    done
}

sample_fb_hash() {
    if [ ! -r "$FB_DEV" ]; then
        printf '  fb0=unreadable\n'
        return 0
    fi
    if command -v md5sum >/dev/null 2>&1; then
        h=$(dd if="$FB_DEV" bs=4096 count=128 2>/dev/null | md5sum 2>/dev/null | awk '{print $1}')
        printf '  fb0_md5_512k=%s\n' "${h:-err}"
    fi
}

sample_processes() {
    for p in "$SHUTDOWN_DIAG_PROC"/[0-9]*; do
        [ -r "$p/cmdline" ] || continue
        cmd=$(tr '\000' ' ' < "$p/cmdline" 2>/dev/null) || continue
        case "$cmd" in
            *splashplayer*|*opera*|*lvds_service*|*svcjcinativeguictrl*|*system_mazda_my14*|*jciMMUI*)
                printf '  pid=%s %s\n' "${p##*/}" "$cmd"
                ;;
        esac
    done
}

sample_timeline() {
    el=$1
    acc_now=$(read_acc_value)
    rev_now='missing'
    if [ -r "$SYS_GPIO/Reverse/value" ]; then
        rev_now=$(tr -d ' \n\r\t' < "$SYS_GPIO/Reverse/value" 2>/dev/null || printf 'err')
    fi
    {
        printf -- '--- t=%ss uptime=%s ---\n' "$el" "$(read_uptime_raw)"
        printf '  gpio ACC_Sense=%s Reverse=%s\n' "$acc_now" "$rev_now"
        query_dbus_state
        sample_fb_hash
        sample_processes
    } >> "$RUN_DIR/timeline.log" 2>&1
}

extract_logs() {
    tag=$1
    if [ -d "$LOG_DIR" ]; then
        filter='LVDS|BLM_LVDS|lvds-handshake-fix|SYSTEM|DisplayStateManager|NormalMode|ExtendMode|Extend|SleepMode|ACCOff|DispOff|brightness|HDCP|DESERR|fault|linefault|MMUI_SYSTEM|ECOENERGY|Ending|fuel-ending|PowerDown|Standby|DelayState|NATGUICTRL|VBS|EEM|ACC'
        {
            archives=$(
                for af in "$LOG_DIR"/log_*.tar.gz; do
                    [ -f "$af" ] || continue
                    mt=$(stat -c '%Y' "$af" 2>/dev/null || printf '0')
                    printf '%s\t%s\n' "$mt" "$af"
                done | sort -rn | awk -F "$(printf '\t')" 'NR <= 3 { print $2 }'
            ) || archives=''
            if [ -n "$archives" ]; then
                printf '%s\n' "$archives" | awk '{line[NR]=$0} END {for(i=NR;i>0;i--) print line[i]}' | while IFS= read -r af; do
                    if [ ! -f "$af" ] || [ ! -r "$af" ]; then continue; fi
                    printf '=== %s ===\n' "$af"
                    tar -xzOf "$af" 2>/dev/null | grep -E "$filter" 2>/dev/null || :
                done
            fi
            for lf in "$LOG_DIR"/*; do
                if [ ! -f "$lf" ] || [ ! -r "$lf" ]; then continue; fi
                case "$lf" in
                    */count.bin|*.tar.gz) continue ;;
                esac
                printf '=== %s ===\n' "$lf"
                grep -E "$filter" "$lf" 2>/dev/null || :
            done
        } | awk 'NR <= 5000 { print }' > "$RUN_DIR/running_log-${tag}.txt"
    fi
    if command -v dmesg >/dev/null 2>&1 && { [ "$tag" = t10 ] || [ "$tag" = final ]; }; then
        dmesg 2>/dev/null | tail -n 400 > "$RUN_DIR/dmesg-${tag}.txt" || :
    fi
    sync 2>/dev/null || :
}

collect_cleanup() {
    if [ -f "$PID_FILE" ]; then
        cur=$(tr -d ' \n\r\t' < "$PID_FILE" 2>/dev/null || printf '')
        if [ "$cur" = "$$" ]; then
            rm -f "$PID_FILE"
        fi
    fi
    sync 2>/dev/null || :
}

do_collect() {
    wait_sec=$1
    dur_sec=$2
    now_flag=$3

    trap '' HUP
    trap collect_cleanup 0 INT TERM

    mkdir -p "$DATA_DIR" || exit 1
    printf '%s\n' "$$" > "$PID_FILE" || exit 1

    START_UP=$(read_uptime_sec)
    RUN_DIR=$(next_run_dir) || exit 1
    prune_old_runs

    write_static_snapshot

    init_acc=$(read_acc_value)
    armed_up=$(read_uptime_sec)
    {
        printf 'armed_at_uptime=%s\n' "$armed_up"
        printf 'init_acc=%s wait_sec=%s duration_sec=%s now=%s\n' "$init_acc" "$wait_sec" "$dur_sec" "$now_flag"
    } > "$RUN_DIR/timeline.log" 2>&1
    sync 2>/dev/null || :

    if [ "$now_flag" = 1 ]; then
        printf 'TRIGGER: immediate (--now) acc=%s uptime=%s\n' "$init_acc" "$(read_uptime_raw)" >> "$RUN_DIR/timeline.log"
    else
        polls=0
        if sleep_200ms; then
            max_polls=$((wait_sec * 5))
            step_mode=fast
        else
            max_polls=$wait_sec
            step_mode=slow
        fi
        triggered=0
        while [ "$polls" -lt "$max_polls" ]; do
            cur_acc=$(read_acc_value)
            if [ "$cur_acc" != "$init_acc" ]; then
                printf 'TRIGGER: acc_changed old=%s new=%s uptime=%s\n' "$init_acc" "$cur_acc" "$(read_uptime_raw)" >> "$RUN_DIR/timeline.log"
                triggered=1
                break
            fi
            if [ "$step_mode" = fast ]; then
                sleep_200ms || :
            else
                sleep 1
            fi
            polls=$((polls + 1))
        done
        if [ "$triggered" = 0 ]; then
            printf 'TIMEOUT: no ACC_Sense change after %ss (acc=%s); capturing anyway uptime=%s\n' \
                "$wait_sec" "$(read_acc_value)" "$(read_uptime_raw)" >> "$RUN_DIR/timeline.log"
        fi
    fi
    sync 2>/dev/null || :

    cap_start=$(read_uptime_sec)
    cp_t2=0
    cp_t5=0
    cp_t10=0
    cp_t20=0
    cp_t40=0
    prev_el=-1

    while :; do
        now=$(read_uptime_sec)
        el=$((now - cap_start))
        if [ "$el" -lt 0 ]; then
            el=0
        fi
        if [ "$el" -ne "$prev_el" ] || [ "$el" -lt 15 ]; then
            sample_timeline "$el"
            prev_el=$el
        fi
        if [ "$cp_t2" = 0 ] && [ "$el" -ge 2 ]; then
            cp_t2=1
            extract_logs t2
        fi
        if [ "$cp_t5" = 0 ] && [ "$el" -ge 5 ]; then
            cp_t5=1
            extract_logs t5
        fi
        if [ "$cp_t10" = 0 ] && [ "$el" -ge 10 ]; then
            cp_t10=1
            extract_logs t10
        fi
        if [ "$cp_t20" = 0 ] && [ "$el" -ge 20 ]; then
            cp_t20=1
            extract_logs t20
        fi
        if [ "$cp_t40" = 0 ] && [ "$el" -ge 40 ]; then
            cp_t40=1
            extract_logs t40
        fi
        if [ "$el" -ge "$dur_sec" ]; then
            break
        fi
        if [ "$el" -lt 15 ]; then
            sleep_500ms
        else
            sleep 2
        fi
    done

    sample_timeline "$(( $(read_uptime_sec) - cap_start ))"
    extract_logs final
    printf 'DONE uptime=%s\n' "$(read_uptime_raw)" >> "$RUN_DIR/timeline.log"
    sync 2>/dev/null || :
    return 0
}

do_arm() {
    wait_sec=$SHUTDOWN_DIAG_WAIT
    dur_sec=$SHUTDOWN_DIAG_DURATION
    now_flag=0

    while [ "$#" -gt 0 ]; do
        case "$1" in
            --wait)
                [ "$#" -ge 2 ] || { printf 'error: --wait requires a number of seconds.\n' >&2; return 1; }
                is_uint "$2" || { printf 'error: invalid --wait seconds: %s\n' "$2" >&2; return 1; }
                wait_sec=$2
                shift 2
                ;;
            --duration)
                [ "$#" -ge 2 ] || { printf 'error: --duration requires a number of seconds.\n' >&2; return 1; }
                is_uint "$2" || { printf 'error: invalid --duration seconds: %s\n' "$2" >&2; return 1; }
                dur_sec=$2
                shift 2
                ;;
            --now)
                now_flag=1
                shift
                ;;
            *)
                printf 'error: unknown arm option: %s\n' "$1" >&2
                return 1
                ;;
        esac
    done

    mkdir -p "$DATA_DIR" || {
        printf 'error: cannot create %s\n' "$DATA_DIR" >&2
        return 1
    }

    if live_pid=$(collector_pid 2>/dev/null); then
        printf 'error: collector is already running (pid=%s).\n' "$live_pid" >&2
        return 1
    fi

    if [ "$SELF" != "$INSTALLED_SELF" ]; then
        if ! cp "$SELF" "$INSTALLED_SELF" || ! chmod 755 "$INSTALLED_SELF"; then
            printf 'error: failed to copy script to %s\n' "$INSTALLED_SELF" >&2
            return 1
        fi
    fi

    rm -f "$PID_FILE"
    sh "$INSTALLED_SELF" _collect "$wait_sec" "$dur_sec" "$now_flag" </dev/null >"$DATA_DIR/collector.err" 2>&1 &
    bg_pid=$!
    [ -f "$PID_FILE" ] || printf '%s\n' "$bg_pid" > "$PID_FILE"
    sleep 1
    if ! kill -0 "$bg_pid" 2>/dev/null; then
        rm -f "$PID_FILE"
        printf 'error: collector failed to stay running.\n' >&2
        return 1
    fi

    printf 'Shutdown diagnostic collector armed (pid=%s).\n' "$bg_pid"
    printf 'Current ACC_Sense=%s, wait=%ss, duration=%ss, now=%s\n' "$(read_acc_value)" "$wait_sec" "$dur_sec" "$now_flag"
    printf 'Logs directory: %s\n' "$DATA_DIR"
    if [ "$now_flag" = 0 ]; then
        printf 'Next step: turn IGN/ACC OFF within %ss, wait ~30-60s, then turn ACC ON and check status.\n' "$wait_sec"
    fi
    return 0
}

do_status() {
    if live_pid=$(collector_pid 2>/dev/null); then
        printf 'collector: RUNNING (pid=%s)\n' "$live_pid"
    else
        printf 'collector: idle\n'
    fi
    printf 'ACC_Sense: %s\n' "$(read_acc_value)"
    printf 'data_dir: %s\n' "$DATA_DIR"
    if [ -d "$DATA_DIR" ]; then
        printf 'captured runs:\n'
        found=0
        for d in "$DATA_DIR"/run-[0-9]*; do
            [ -d "$d" ] || continue
            found=1
            fcount=$(find "$d" -type f 2>/dev/null | wc -l | awk '{print $1}')
            sz=$(du -sk "$d" 2>/dev/null | awk '{print $1}')
            trig=$(grep -m1 -E '^(TRIGGER:|TIMEOUT:)' "$d/timeline.log" 2>/dev/null || printf 'pending')
            printf '  %s (%s files, %s KB) [%s]\n' "$(basename "$d")" "${fcount:-0}" "${sz:-0}" "$trig"
        done
        [ "$found" = 1 ] || printf '  (none)\n'
    else
        printf 'captured runs: (data dir absent)\n'
    fi
}

do_stop() {
    if live_pid=$(collector_pid 2>/dev/null); then
        kill "$live_pid" 2>/dev/null || :
        i=0
        while [ "$i" -lt 10 ] && kill -0 "$live_pid" 2>/dev/null; do
            sleep_200ms || sleep 1
            i=$((i + 1))
        done
        if kill -0 "$live_pid" 2>/dev/null; then
            kill -9 "$live_pid" 2>/dev/null || :
            sleep_200ms || sleep 1
        fi
        if kill -0 "$live_pid" 2>/dev/null; then
            printf 'error: shutdown collector (pid=%s) did not stop.\n' "$live_pid" >&2
            return 1
        fi
        rm -f "$PID_FILE"
        printf 'Stopped shutdown collector (pid=%s).\n' "$live_pid"
    else
        rm -f "$PID_FILE"
        printf 'No running shutdown collector.\n'
    fi
    return 0
}

is_usb_mount_candidate() {
    case "$2" in
        rootfs|tmpfs|ramfs|proc|sysfs|devtmpfs|devpts|cgroup|debugfs|securityfs)
            return 1 ;;
    esac
    case "$1" in
        "$USB_MNT_BASE"/sd[a-z][0-9]*|/tmp/mnt/sd[a-z][0-9]*|/mnt/sd[a-z][0-9]*|*/sd[a-z][0-9]*)
            return 0 ;;
    esac
    return 1
}

detect_script_usb_mount() {
    mounts_file="$SHUTDOWN_DIAG_PROC/mounts"
    [ -r "$mounts_file" ] || return 0
    self=$SELF
    case "$self" in
        /*) ;;
        *)
            if [ -n "${PWD:-}" ] && [ -e "$PWD/${self#./}" ]; then
                self="$PWD/${self#./}"
            fi
            ;;
    esac
    [ -f "$self" ] || return 0
    mp=$(dirname "$self")
    while [ "$mp" != / ] && [ "$mp" != . ]; do
        fs=$(awk -v mp="$mp" '$2 == mp { print $3; exit }' "$mounts_file" 2>/dev/null)
        if [ -n "$fs" ]; then
            if is_usb_mount_candidate "$mp" "$fs"; then
                printf '%s\n' "$mp"
                return 0
            fi
            break
        fi
        mp=$(dirname "$mp")
    done
}

do_pack() {
    usb_mp=''
    usb_remounted=0
    if [ -n "${1:-}" ]; then
        out_file=$1
    else
        usb_mp=$(detect_script_usb_mount)
        if [ -n "$usb_mp" ]; then
            out_file="$usb_mp/mzd-shutdown-diag.tar.gz"
        else
            out_file="$TMP_DIR/mzd-shutdown-diag.tar.gz"
        fi
    fi
    [ -d "$DATA_DIR" ] || {
        printf 'error: %s does not exist.\n' "$DATA_DIR" >&2
        return 1
    }
    has_run=0
    for d in "$DATA_DIR"/run-[0-9]*; do
        [ -d "$d" ] && { has_run=1; break; }
    done
    [ "$has_run" = 1 ] || {
        printf 'error: no captured run directories in %s.\n' "$DATA_DIR" >&2
        return 1
    }
    if [ -n "$usb_mp" ] && [ "$SHUTDOWN_DIAG_SKIP_REMOUNT" != 1 ]; then
        usb_opts=$(awk -v mp="$usb_mp" '$2 == mp { print $4; exit }' "$SHUTDOWN_DIAG_PROC/mounts" 2>/dev/null)
        case ",$usb_opts," in
            *,ro,*)
                mount -o rw,remount "$usb_mp" || {
                    printf 'error: failed to remount %s read-write.\n' "$usb_mp" >&2
                    return 1
                }
                usb_remounted=1
                ;;
        esac
    fi
    pack_rc=0
    mkdir -p "$(dirname "$out_file")" || pack_rc=1
    if [ "$pack_rc" = 0 ] && ! tar -czf "$out_file" -C "$(dirname "$DATA_DIR")" "$(basename "$DATA_DIR")"; then
        printf 'error: tar failed creating %s\n' "$out_file" >&2
        pack_rc=1
    fi
    if [ "$pack_rc" = 0 ] && [ ! -s "$out_file" ]; then
        printf 'error: archive is empty: %s\n' "$out_file" >&2
        pack_rc=1
    fi
    if [ "$usb_remounted" = 1 ]; then
        sync 2>/dev/null || :
        if ! mount -o ro,remount "$usb_mp"; then
            printf 'warning: failed to remount %s read-only; do not remove the USB stick yet.\n' "$usb_mp" >&2
            pack_rc=1
        fi
    fi
    [ "$pack_rc" = 0 ] || return 1
    sz=$(wc -c < "$out_file" 2>/dev/null | awk '{print $1}')
    printf 'Created %s (%s bytes)\n' "$out_file" "${sz:-0}"
    return 0
}

do_clean() {
    do_stop || return 1
    if [ -d "$DATA_DIR" ]; then
        rm -rf "$DATA_DIR" || {
            printf 'error: failed to remove %s\n' "$DATA_DIR" >&2
            return 1
        }
        printf 'Removed %s.\n' "$DATA_DIR"
    else
        printf '%s already absent.\n' "$DATA_DIR"
    fi
    return 0
}

if [ "$#" -lt 1 ]; then
    usage
    exit 0
fi

SUBCMD=$1
shift

case "$SUBCMD" in
    --help|-h)
        [ "$#" -eq 0 ] || { printf 'error: unexpected argument for %s\n' "$SUBCMD" >&2; exit 1; }
        usage
        exit 0
        ;;
    arm)
        do_arm "$@"
        ;;
    status)
        [ "$#" -eq 0 ] || { printf 'error: unexpected argument for status\n' >&2; exit 1; }
        do_status
        ;;
    stop)
        [ "$#" -eq 0 ] || { printf 'error: unexpected argument for stop\n' >&2; exit 1; }
        do_stop
        ;;
    pack)
        [ "$#" -le 1 ] || { printf 'error: too many arguments for pack\n' >&2; exit 1; }
        do_pack "$@"
        ;;
    clean)
        [ "$#" -eq 0 ] || { printf 'error: unexpected argument for clean\n' >&2; exit 1; }
        do_clean
        ;;
    _collect)
        [ "$#" -eq 3 ] || exit 1
        do_collect "$1" "$2" "$3"
        ;;
    *)
        printf 'error: unknown subcommand: %s\n' "$SUBCMD" >&2
        usage >&2
        exit 1
        ;;
esac
