#!/bin/sh
# Boot-time diagnostic collector for CMU boot-animation hang (read-only during boot).
# Designed for POSIX sh / CMU BusyBox 1.19.2. Install/uninstall only modifies stage_1.sh
# with an idempotent, non-blocking background hook and reversible backup.
set -u
umask 022

PATH=/usr/sbin:/usr/bin:/sbin:/bin
export PATH

SELF=$(readlink -f "$0" 2>/dev/null) || SELF=$0

BOOT_DIAG_ROOT=${BOOT_DIAG_ROOT:-}
BOOT_DIAG_ROOT=${BOOT_DIAG_ROOT%/}
BOOT_DIAG_PROC=${BOOT_DIAG_PROC:-/proc}
BOOT_DIAG_DURATION=${BOOT_DIAG_DURATION:-120}
BOOT_DIAG_SKIP_REMOUNT=${BOOT_DIAG_SKIP_REMOUNT:-0}

OEM_STAGE1_MD5='d740449dea568696660a62fce0fb35bd'
HOOK_MARKER='# MZD boot-hang diag'
MAX_BOOTS=5

rpath() {
    if [ -n "$BOOT_DIAG_ROOT" ]; then
        printf '%s%s\n' "$BOOT_DIAG_ROOT" "$1"
    else
        printf '%s\n' "$1"
    fi
}

STAGE1=$(rpath /jci/scripts/stage_1.sh)
STAGE1_ORG="${STAGE1}.bootdiag.org"
DATA_DIR=$(rpath /data/mzd-boot-diag)
INSTALLED_SELF="$DATA_DIR/diagnose-boot-hang.sh"
LOG_DIR=$(rpath /var/log/running_log)
VAR_RUN=$(rpath /var/run)
TMP_DIR=$(rpath /tmp)
SYS_NVRAM=$(rpath /sys/class/nvram/nv-config/keys)
SYS_GPIO=$(rpath /sys/class/gpio)
FB_DEV=$(rpath /dev/fb0)
VERSION_INI=$(rpath /jci/version.ini)
SM_CONF=$(rpath /jci/sm/sm.conf)
SM_WCP_CONF=$(rpath /jci/sm/sm_WCP.conf)
LVDS_SHIM=$(rpath /tmp/mnt/data_persist/mzd-tweaks/shims/lvds-handshake-fix/lvds_handshake_fix.so)
START_NORMAL=$(rpath /jci/scripts/start_normal_mode.sh)
STAGE_WIFI=$(rpath /jci/scripts/stage_wifi.sh)
JCI_LOG_SH=$(rpath /jci/scripts/jci-log.sh)
SMCTL_BIN=$(rpath /jci/sm/smctl)
USB_MNT_BASE=$(rpath /tmp/mnt)

usage() {
    cat <<'EOF'
Usage: sh diagnose-boot-hang.sh <install|uninstall|status|collect|pack> [options]

Subcommands:
  install [--allow-non-oem]
                          Copy script to /data/mzd-boot-diag and hook /jci/scripts/stage_1.sh
  uninstall [--keep-logs] Restore /jci/scripts/stage_1.sh and remove /data/mzd-boot-diag
  status                  Show hook status, backup MD5, and captured boot directories
  collect                 Run boot-time sampling window (called automatically by stage_1.sh)
  pack [FILE.tar.gz]      Archive /data/mzd-boot-diag (default: script USB mount, else /tmp)
EOF
}

line_is() {
    awk -v expected="$1" '$0 == expected { found=1 } END { exit !found }' "$2" 2>/dev/null
}

strip_hook_to() {
    awk -v marker="$HOOK_MARKER" '
        skip {
            skip = 0
            if (index($0, "diagnose-boot-hang.sh collect") > 0) next
        }
        $0 == marker { skip = 1; next }
        { print }
    ' "$1" > "$2"
}

file_md5() {
    if command -v md5sum >/dev/null 2>&1; then
        md5sum "$1" 2>/dev/null | awk '{print $1}'
    fi
}

root_is_ro() {
    [ -r "$BOOT_DIAG_PROC/mounts" ] || return 1
    awk '$2 == "/" { if ($4 ~ /(^|,)ro(,|$)/) found=1 } END { exit !found }' "$BOOT_DIAG_PROC/mounts" 2>/dev/null
}

REMOUNTED_RW=0

cleanup_remount() {
    if [ "$REMOUNTED_RW" = 1 ] && [ "$BOOT_DIAG_SKIP_REMOUNT" != 1 ]; then
        sync 2>/dev/null || :
        if ! mount -o ro,remount /; then
            printf 'error: failed to remount / read-only; check mount state before rebooting.\n' >&2
            return 1
        fi
        REMOUNTED_RW=0
    fi
    return 0
}

ensure_root_rw() {
    [ "$BOOT_DIAG_SKIP_REMOUNT" = 1 ] && return 0
    if [ "$(id -u)" != 0 ]; then
        printf 'error: root shell required.\n' >&2
        return 1
    fi
    if root_is_ro; then
        mount -o rw,remount / || {
            printf 'error: failed to remount / read-write.\n' >&2
            return 1
        }
        REMOUNTED_RW=1
    fi
    return 0
}

now_uptime() {
    if [ -r "$BOOT_DIAG_PROC/uptime" ]; then
        awk '{printf "%d\n", $1}' "$BOOT_DIAG_PROC/uptime" 2>/dev/null || printf '0\n'
    else
        printf '0\n'
    fi
}

do_status() {
    printf 'Target script: %s\n' "$STAGE1"
    if [ ! -f "$STAGE1" ]; then
        printf 'Hook status: target missing\n'
    elif line_is "$HOOK_MARKER" "$STAGE1"; then
        printf 'Hook status: installed\n'
    else
        printf 'Hook status: not installed\n'
    fi
    if [ -f "$STAGE1_ORG" ]; then
        org_md5=$(file_md5 "$STAGE1_ORG")
        if [ "$org_md5" = "$OEM_STAGE1_MD5" ]; then
            printf 'Backup: %s (MD5 %s - matches OEM)\n' "$STAGE1_ORG" "$org_md5"
        else
            printf 'Backup: %s (MD5 %s - differs from OEM %s)\n' "$STAGE1_ORG" "${org_md5:-unknown}" "$OEM_STAGE1_MD5"
        fi
    else
        printf 'Backup: none (%s)\n' "$STAGE1_ORG"
    fi
    printf 'Data directory: %s\n' "$DATA_DIR"
    if [ -d "$DATA_DIR" ]; then
        found=0
        for d in "$DATA_DIR"/boot-[0-9]*; do
            [ -d "$d" ] || continue
            found=$((found + 1))
            printf '  %s\n' "$d"
        done
        [ "$found" -gt 0 ] || printf '  (no boot captures yet)\n'
    else
        printf '  (directory does not exist)\n'
    fi
}

do_install() {
    allow_non_oem=0
    if [ "${1:-}" = '--allow-non-oem' ]; then
        allow_non_oem=1
    elif [ -n "${1:-}" ]; then
        printf 'error: unknown install option: %s\n' "$1" >&2
        return 1
    fi

    if [ ! -f "$STAGE1" ] || [ ! -r "$STAGE1" ]; then
        printf 'error: cannot read %s\n' "$STAGE1" >&2
        return 1
    fi
    mkdir -p "$DATA_DIR" || {
        printf 'error: cannot create %s\n' "$DATA_DIR" >&2
        return 1
    }
    if ! cp "$SELF" "$INSTALLED_SELF" || ! chmod 755 "$INSTALLED_SELF"; then
        printf 'error: failed to copy script to %s\n' "$INSTALLED_SELF" >&2
        return 1
    fi

    trap cleanup_remount 0
    ensure_root_rw || return 1

    if [ ! -e "$STAGE1_ORG" ] && [ ! -L "$STAGE1_ORG" ]; then
        if line_is "$HOOK_MARKER" "$STAGE1"; then
            printf 'error: %s already contains boot diagnostic hook and %s is missing; refusing to save hooked backup.\n' "$STAGE1" "$STAGE1_ORG" >&2
            return 1
        fi
        cur_md5=$(file_md5 "$STAGE1")
        if [ "$cur_md5" != "$OEM_STAGE1_MD5" ] && [ "$allow_non_oem" != 1 ]; then
            printf 'error: %s MD5 (%s) differs from OEM (%s); pass --allow-non-oem to back up anyway.\n' \
                "$STAGE1" "${cur_md5:-unknown}" "$OEM_STAGE1_MD5" >&2
            return 1
        fi
        cp -p "$STAGE1" "$STAGE1_ORG" || {
            printf 'error: failed to back up %s to %s\n' "$STAGE1" "$STAGE1_ORG" >&2
            return 1
        }
        org_md5=$(file_md5 "$STAGE1_ORG")
        if [ "$org_md5" = "$OEM_STAGE1_MD5" ]; then
            printf 'Backed up OEM %s (MD5 %s)\n' "$STAGE1" "$org_md5"
        else
            printf 'Backed up %s (MD5 %s; OEM is %s)\n' "$STAGE1" "${org_md5:-unknown}" "$OEM_STAGE1_MD5"
        fi
    fi

    if line_is "$HOOK_MARKER" "$STAGE1"; then
        printf 'Boot diagnostic hook already present in %s.\n' "$STAGE1"
    else
        if [ -s "$STAGE1" ] && [ -n "$(tail -c 1 "$STAGE1")" ]; then
            printf '\n' >> "$STAGE1" || {
                printf 'error: failed to append newline to %s\n' "$STAGE1" >&2
                return 1
            }
        fi
        printf '%s\n( exec </dev/null >/dev/null 2>"%s/collector.err"; sh %s collect ) &\n' \
            "$HOOK_MARKER" "$DATA_DIR" "$INSTALLED_SELF" >> "$STAGE1" || {
            printf 'error: failed to append hook to %s\n' "$STAGE1" >&2
            return 1
        }
        printf 'Installed boot diagnostic hook into %s.\n' "$STAGE1"
    fi

    sync 2>/dev/null || :
    cleanup_remount || {
        trap - 0
        return 1
    }
    trap - 0
    printf 'Done. Reboot the CMU; logs will be stored under %s/boot-*\n' "$DATA_DIR"
    return 0
}

do_uninstall() {
    keep_logs=0
    if [ "${1:-}" = '--keep-logs' ]; then
        keep_logs=1
    elif [ -n "${1:-}" ]; then
        printf 'error: unknown uninstall option: %s\n' "$1" >&2
        return 1
    fi

    trap cleanup_remount 0
    ensure_root_rw || return 1

    if [ -f "$STAGE1_ORG" ] && [ -f "$STAGE1" ]; then
        tmp_stage=$(mktemp "$TMP_DIR/stage1-uninst.XXXXXX" 2>/dev/null) || {
            printf 'error: failed to create temp file.\n' >&2
            return 1
        }
        if ! strip_hook_to "$STAGE1" "$tmp_stage"; then
            rm -f "$tmp_stage"
            printf 'error: failed to strip hook from %s\n' "$STAGE1" >&2
            return 1
        fi
        if cmp -s "$tmp_stage" "$STAGE1_ORG"; then
            rm -f "$tmp_stage"
            cp -p "$STAGE1_ORG" "$STAGE1" || {
                printf 'error: failed to restore %s from %s\n' "$STAGE1" "$STAGE1_ORG" >&2
                return 1
            }
            printf 'Restored %s from backup.\n' "$STAGE1"
        else
            cat "$tmp_stage" > "$STAGE1"
            rc=$?
            rm -f "$tmp_stage"
            [ "$rc" = 0 ] || {
                printf 'error: failed to update %s\n' "$STAGE1" >&2
                return 1
            }
            printf 'Removed boot diagnostic hook from %s (preserved later edits).\n' "$STAGE1"
        fi
        rm -f "$STAGE1_ORG" || {
            printf 'error: failed to remove backup %s\n' "$STAGE1_ORG" >&2
            return 1
        }
    elif [ -f "$STAGE1_ORG" ]; then
        cp -p "$STAGE1_ORG" "$STAGE1" || {
            printf 'error: failed to restore %s from %s\n' "$STAGE1" "$STAGE1_ORG" >&2
            return 1
        }
        rm -f "$STAGE1_ORG" || {
            printf 'error: failed to remove backup %s\n' "$STAGE1_ORG" >&2
            return 1
        }
        printf 'Restored %s from backup.\n' "$STAGE1"
    elif [ -f "$STAGE1" ] && line_is "$HOOK_MARKER" "$STAGE1"; then
        tmp_stage=$(mktemp "$TMP_DIR/stage1-uninst.XXXXXX" 2>/dev/null) || {
            printf 'error: failed to create temp file.\n' >&2
            return 1
        }
        strip_hook_to "$STAGE1" "$tmp_stage" && cat "$tmp_stage" > "$STAGE1"
        rc=$?
        rm -f "$tmp_stage"
        [ "$rc" = 0 ] || {
            printf 'error: failed to strip hook from %s\n' "$STAGE1" >&2
            return 1
        }
        printf 'Removed boot diagnostic hook from %s.\n' "$STAGE1"
    else
        printf 'No boot diagnostic hook found in %s.\n' "$STAGE1"
    fi

    if [ "$keep_logs" = 0 ] && [ -d "$DATA_DIR" ]; then
        rm -rf "$DATA_DIR"
        printf 'Removed %s.\n' "$DATA_DIR"
    fi

    sync 2>/dev/null || :
    cleanup_remount || {
        trap - 0
        return 1
    }
    trap - 0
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
    mounts_file="$BOOT_DIAG_PROC/mounts"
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
            out_file="$usb_mp/mzd-boot-diag.tar.gz"
        else
            out_file="$TMP_DIR/mzd-boot-diag.tar.gz"
        fi
    fi
    [ -d "$DATA_DIR" ] || {
        printf 'error: %s does not exist.\n' "$DATA_DIR" >&2
        return 1
    }
    has_boot=0
    for d in "$DATA_DIR"/boot-[0-9]*; do
        [ -d "$d" ] && { has_boot=1; break; }
    done
    [ "$has_boot" = 1 ] || {
        printf 'error: no captured boot directories in %s.\n' "$DATA_DIR" >&2
        return 1
    }
    if [ -n "$usb_mp" ] && [ "$BOOT_DIAG_SKIP_REMOUNT" != 1 ]; then
        usb_opts=$(awk -v mp="$usb_mp" '$2 == mp { print $4; exit }' "$BOOT_DIAG_PROC/mounts" 2>/dev/null)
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

DBUS_PID_FILES=''
DBUS_SUB_PIDS=''

collect_cleanup() {
    for pf in $DBUS_PID_FILES; do
        if [ -f "$pf" ]; then
            p=$(cat "$pf" 2>/dev/null)
            case "$p" in ''|*[!0-9]*) ;; *) kill "$p" 2>/dev/null || : ;; esac
            rm -f "$pf"
        fi
    done
    for sp in $DBUS_SUB_PIDS; do
        kill "$sp" 2>/dev/null || :
    done
    wait 2>/dev/null || :
    sync 2>/dev/null || :
}

prune_old_boots() {
    set -- "$DATA_DIR"/boot-[0-9]*
    count=0
    for d do
        [ -d "$d" ] && count=$((count + 1))
    done
    [ "$count" -gt "$MAX_BOOTS" ] || return 0
    remove_n=$((count - MAX_BOOTS))
    for d do
        [ -d "$d" ] || continue
        [ "$remove_n" -gt 0 ] || break
        rm -rf "$d"
        remove_n=$((remove_n - 1))
    done
}

write_static_snapshot() {
    out="$RUN_DIR/static.txt"
    {
        printf '=== CMU Boot Hang Diagnostic - Static Snapshot ===\n'
        printf 'start_uptime=%s\n' "$START_UP"
        [ ! -r "$BOOT_DIAG_PROC/uptime" ] || { printf 'proc_uptime='; cat "$BOOT_DIAG_PROC/uptime"; }
        if [ -r "$VERSION_INI" ]; then
            printf '\n=== version.ini ===\n'
            cat "$VERSION_INI"
        fi
        if [ -r "$BOOT_DIAG_PROC/mounts" ]; then
            printf '\n=== /proc/mounts ===\n'
            cat "$BOOT_DIAG_PROC/mounts"
        fi
        printf '\n=== NVRAM lvds_* keys ===\n'
        if [ -d "$SYS_NVRAM" ]; then
            for k in "$SYS_NVRAM"/lvds_* "$SYS_NVRAM"/region_info; do
                [ -r "$k" ] || continue
                printf '%s=%s\n' "$(basename "$k")" "$(tr '\n' ' ' < "$k" 2>/dev/null)"
            done
        else
            printf 'missing: %s\n' "$SYS_NVRAM"
        fi
        printf '\n=== GPIO ===\n'
        for g in ACC_Sense/value Reverse/value; do
            if [ -r "$SYS_GPIO/$g" ]; then
                printf '%s=%s\n' "$g" "$(tr '\n' ' ' < "$SYS_GPIO/$g" 2>/dev/null)"
            else
                printf '%s=missing\n' "$g"
            fi
        done
        if [ -r "$SM_CONF" ]; then
            printf '\n=== sm.conf relevant entries ===\n'
            grep -E 'system_mazda_my14|tranlogo|quicktranlogo|Opera|jcilvds_blm|stage_wifi|lvds_service|nativeguictrl|lvds_handshake_fix' "$SM_CONF" || :
        fi
        printf '\n=== lvds-handshake-fix shim ===\n'
        if [ -f "$LVDS_SHIM" ]; then
            printf 'shim=present md5=%s (%s)\n' "$(file_md5 "$LVDS_SHIM")" "$LVDS_SHIM"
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
        for sf in "$START_NORMAL" "$STAGE1" "$STAGE_WIFI"; do
            if [ -r "$sf" ]; then
                printf '\n=== %s ===\n' "$sf"
                cat "$sf"
            fi
        done
        if [ -x "$JCI_LOG_SH" ]; then
            printf '\n=== jci-log.sh status all ===\n'
            "$JCI_LOG_SH" status all 2>&1 || :
        fi
    } > "$out" 2>&1
}

start_dbus_capture() {
    sock=$1
    out=$2
    pf=$3
    command -v dbus-monitor >/dev/null 2>&1 || return 0
    [ -S "$sock" ] || return 0
    rm -f "$pf"
    DBUS_PID_FILES="$DBUS_PID_FILES $pf"
    (
        sh -c 'printf "%s\n" "$$" > "$1"; shift; exec "$@"' _ "$pf" \
            dbus-monitor --address="unix:path=$sock" 2>/dev/null |
            awk -v max=2500 '
                /^[^ ]/ {
                    keep = ($0 ~ /lvds|blm\.system|blmsystem|nativeguictrl|NormalMode|DisplayStatus|NotifySystemStateChange|NotifyStateTransition|ReportGuiAvailable|SetRequiredSurfaces|Hdcp|ErrorStatus|FaultStatus|TranLogo/)
                }
                keep {
                    print
                    c++
                    if (c >= max) exit 0
                }
            ' > "$out"
    ) &
    DBUS_SUB_PIDS="$DBUS_SUB_PIDS $!"
}

sample_processes() {
    for p in "$BOOT_DIAG_PROC"/[0-9]*; do
        [ -r "$p/cmdline" ] || continue
        cmd=$(tr '\000' ' ' < "$p/cmdline" 2>/dev/null) || continue
        case "$cmd" in
            *splashplayer*|*opera*|*lvds_service*|*svcjcinativeguictrl*|*sm_svclauncher*|*/jci/sm/sm*|*syslog-ng*|*sshd*|*blm_nms*|*/jci/*)
                printf '  pid=%s %s\n' "${p##*/}" "$cmd"
                ;;
        esac
    done
}

sample_flags() {
    for f in \
        "$VAR_RUN/tranlogo_ready_flag" \
        "$VAR_RUN/tranlogoend.pid" \
        "$VAR_RUN/tranlogoend_ready_flag" \
        "$VAR_RUN/looplogo.pid" \
        "$VAR_RUN/nativeguictrl.pid" \
        "$TMP_DIR/lvds_service.pid" \
        "$TMP_DIR/dbus_service_socket" \
        "$TMP_DIR/dbus_hmi_socket" \
        "$TMP_DIR/mzd-ssh/ready"
    do
        if [ -S "$f" ]; then
            printf '  flag %s=socket\n' "$f"
        elif [ -f "$f" ]; then
            val=$(tr '\n' ' ' < "$f" 2>/dev/null)
            printf '  flag %s=%s\n' "$f" "${val:-empty}"
        fi
    done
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
            --reply-timeout=1500 --dest=com.jci.blm.system /com/jci/blm/system \
            "com.jci.blmsystem.Interface.$method" 2>&1) || res="ERR: $res"
        if [ "$sock" = "$TMP_DIR/dbus_service_socket" ] && [ -S "$TMP_DIR/dbus_hmi_socket" ]; then
            case "$res" in
                ERR:*|*Error*)
                    res2=$(dbus-send --address="unix:path=$TMP_DIR/dbus_hmi_socket" --type=method_call --print-reply \
                        --reply-timeout=1500 --dest=com.jci.blm.system /com/jci/blm/system \
                        "com.jci.blmsystem.Interface.$method" 2>&1) || res2="ERR: $res2"
                    case "$res2" in ERR:*|*Error*) ;; *) res=$res2 ;; esac
                    ;;
            esac
        fi
        printf '  dbus %s (2=NORMAL): %s\n' "$method" "$(printf '%s' "$res" | tr '\n' ' ')"
    done
}

sample_fb_hash() {
    [ -r "$FB_DEV" ] || { printf '  fb0: unreadable\n'; return 0; }
    h=$(dd if="$FB_DEV" bs=4096 count=128 2>/dev/null | md5sum 2>/dev/null | awk '{print $1}')
    printf '  fb0_md5_512k=%s\n' "${h:-err}"
}

sample_net() {
    if command -v netstat >/dev/null 2>&1; then
        printf '  loopback_tcp:\n'
        netstat -tn 2>/dev/null | awk '$4 ~ /127\.0\.0\.1/ || $5 ~ /127\.0\.0\.1/ { print "    " $0 }' || :
    fi
    if command -v ip >/dev/null 2>&1; then
        printf '  wlan0: %s\n' "$(ip -o addr show wlan0 2>/dev/null | tr '\n' ';')"
    elif command -v ifconfig >/dev/null 2>&1; then
        printf '  wlan0: %s\n' "$(ifconfig wlan0 2>/dev/null | tr '\n' ';')"
    fi
}

extract_logs() {
    tag=$1
    if [ -d "$LOG_DIR" ]; then
        {
            for lf in "$LOG_DIR"/*; do
                if [ ! -f "$lf" ] || [ ! -r "$lf" ]; then continue; fi
                printf '=== %s ===\n' "$lf"
                grep -E 'LVDS|BLM_LVDS|lvds-handshake-fix|SYSTEM|DisplayStateManager|NormalMode|HDCP|NATGUICTRL|NATIVEGUI|TranLogo|tranlogo|IntroAnimation|Disclaimer|GUICORE|OPERA|UIAMGR|BUCPSA|VIDEOCTRL|SM|Reboot CMU|wlan|nms' "$lf" 2>/dev/null || :
            done
        } | awk 'NR <= 4000 { print }' > "$RUN_DIR/running_log-${tag}.txt"
    fi
    if command -v dmesg >/dev/null 2>&1; then
        dmesg 2>/dev/null | tail -n 500 > "$RUN_DIR/dmesg-${tag}.txt" || :
    fi
}

run_smctl() {
    if [ -x "$SMCTL_BIN" ]; then
        "$SMCTL_BIN" -g > "$RUN_DIR/smctl-$1.txt" 2>&1 || :
    fi
}

run_checkpoints() {
    el=$1
    if [ "$CP_SM10" = 0 ] && [ "$el" -ge 10 ]; then
        CP_SM10=1
        run_smctl "t${el}"
    fi
    if [ "$CP_SM25" = 0 ] && [ "$el" -ge 25 ]; then
        CP_SM25=1
        run_smctl "t${el}"
    fi
    if [ "$CP_SM45" = 0 ] && [ "$el" -ge 45 ]; then
        CP_SM45=1
        run_smctl "t${el}"
    fi
    if [ "$CP_SM90" = 0 ] && [ "$el" -ge 90 ]; then
        CP_SM90=1
        run_smctl "t${el}"
    fi
    if [ "$CP_NET15" = 0 ] && [ "$el" -ge 15 ]; then
        CP_NET15=1
        { sample_fb_hash; sample_net; } >> "$RUN_DIR/timeline.log" 2>&1
    fi
    if [ "$CP_NET45" = 0 ] && [ "$el" -ge 45 ]; then
        CP_NET45=1
        { sample_fb_hash; sample_net; } >> "$RUN_DIR/timeline.log" 2>&1
    fi
    if [ "$CP_FB30" = 0 ] && [ "$el" -ge 30 ]; then
        CP_FB30=1
        sample_fb_hash >> "$RUN_DIR/timeline.log" 2>&1
    fi
    if [ "$CP_FB60" = 0 ] && [ "$el" -ge 60 ]; then
        CP_FB60=1
        sample_fb_hash >> "$RUN_DIR/timeline.log" 2>&1
    fi
    if [ "$CP_FB90" = 0 ] && [ "$el" -ge 90 ]; then
        CP_FB90=1
        sample_fb_hash >> "$RUN_DIR/timeline.log" 2>&1
    fi
    if [ "$CP_LOG35" = 0 ] && [ "$el" -ge 35 ]; then
        CP_LOG35=1
        extract_logs "t${el}"
        sync 2>/dev/null || :
    fi
}

export_to_usb_if_marked() {
    for u in "$USB_MNT_BASE"/sd[a-z][0-9]*; do
        [ -d "$u" ] || continue
        [ -f "$u/mzd-boot-diag-export.txt" ] || continue
        mkdir -p "$u/mzd-boot-diag" 2>/dev/null || continue
        cp -r "$RUN_DIR" "$u/mzd-boot-diag/" 2>/dev/null || continue
        sync 2>/dev/null || :
    done
}

do_collect() {
    case "$BOOT_DIAG_DURATION" in
        ''|*[!0-9]*) BOOT_DIAG_DURATION=120 ;;
    esac
    mkdir -p "$DATA_DIR" || return 1

    max_seq=0
    if [ -r "$DATA_DIR/seq.txt" ]; then
        seq_raw=$(cat "$DATA_DIR/seq.txt" 2>/dev/null)
        case "$seq_raw" in ''|*[!0-9]*) ;; *) max_seq=$seq_raw ;; esac
    fi
    for d in "$DATA_DIR"/boot-[0-9]*; do
        [ -d "$d" ] || continue
        d_base=${d##*/}
        d_num=${d_base#boot-}
        d_num=${d_num%%-*}
        while :; do
            case "$d_num" in 0[0-9]*) d_num=${d_num#0} ;; *) break ;; esac
        done
        case "$d_num" in
            ''|*[!0-9]*) ;;
            *) [ "$d_num" -gt "$max_seq" ] && max_seq=$d_num ;;
        esac
    done

    START_UP=$(now_uptime)
    seq_num=$((max_seq + 1))
    attempts=0
    RUN_DIR=''
    while [ "$attempts" -lt 100 ]; do
        seq_fmt=$(printf '%04d' "$seq_num")
        cand="$DATA_DIR/boot-${seq_fmt}-u${START_UP}"
        if mkdir "$cand" 2>/dev/null; then
            RUN_DIR=$cand
            break
        fi
        seq_num=$((seq_num + 1))
        attempts=$((attempts + 1))
    done
    [ -n "$RUN_DIR" ] || {
        printf 'error: failed to create unique boot directory in %s\n' "$DATA_DIR" >&2
        return 1
    }
    if ! printf '%s\n' "$seq_num" > "$DATA_DIR/seq.txt"; then
        printf 'warning: failed to update %s/seq.txt\n' "$DATA_DIR" >&2
    fi
    prune_old_boots

    trap 'collect_cleanup; exit 0' INT TERM
    trap 'collect_cleanup' 0

    write_static_snapshot

    SVC_CAP_STARTED=0
    HMI_CAP_STARTED=0
    CP_SM10=0; CP_SM25=0; CP_SM45=0; CP_SM90=0
    CP_NET15=0; CP_NET45=0
    CP_FB30=0; CP_FB60=0; CP_FB90=0
    CP_LOG35=0

    while :; do
        now_up=$(now_uptime)
        elapsed=$((now_up - START_UP))
        [ "$elapsed" -ge 0 ] || elapsed=0

        if [ "$SVC_CAP_STARTED" = 0 ] && [ -S "$TMP_DIR/dbus_service_socket" ]; then
            SVC_CAP_STARTED=1
            start_dbus_capture "$TMP_DIR/dbus_service_socket" "$RUN_DIR/dbus-service.log" "$RUN_DIR/.dbus-svc.pid"
        fi
        if [ "$HMI_CAP_STARTED" = 0 ] && [ -S "$TMP_DIR/dbus_hmi_socket" ]; then
            HMI_CAP_STARTED=1
            start_dbus_capture "$TMP_DIR/dbus_hmi_socket" "$RUN_DIR/dbus-hmi.log" "$RUN_DIR/.dbus-hmi.pid"
        fi

        {
            printf '%s\n' "--- t=${elapsed}s uptime=$(tr '\n' ' ' < "$BOOT_DIAG_PROC/uptime" 2>/dev/null) ---"
            sample_processes
            sample_flags
            query_dbus_state
        } >> "$RUN_DIR/timeline.log" 2>&1

        run_checkpoints "$elapsed"

        [ "$elapsed" -lt "$BOOT_DIAG_DURATION" ] || break
        if [ "$elapsed" -lt 45 ]; then step=3; else step=10; fi
        remain=$((BOOT_DIAG_DURATION - elapsed))
        if [ "$remain" -lt "$step" ]; then step=$remain; fi
        [ "$step" -gt 0 ] || step=1
        sleep "$step"
    done

    {
        printf '%s\n' '--- final fb0/net/smctl ---'
        sample_fb_hash
        sample_net
    } >> "$RUN_DIR/timeline.log" 2>&1
    run_smctl "final"
    extract_logs "final"
    collect_cleanup
    trap - 0 INT TERM
    export_to_usb_if_marked
    return 0
}

case "${1:-}" in
    ''|-h|--help) usage; exit 0 ;;
    status) shift; [ "$#" = 0 ] || { usage >&2; exit 1; }; do_status ;;
    install) shift; [ "$#" -le 1 ] || { usage >&2; exit 1; }; do_install "${1:-}" ;;
    uninstall) shift; [ "$#" -le 1 ] || { usage >&2; exit 1; }; do_uninstall "${1:-}" ;;
    collect) shift; [ "$#" = 0 ] || { usage >&2; exit 1; }; do_collect ;;
    pack) shift; [ "$#" -le 1 ] || { usage >&2; exit 1; }; do_pack "${1:-}" ;;
    *) printf 'error: unknown subcommand: %s\n' "$1" >&2; usage >&2; exit 1 ;;
esac
