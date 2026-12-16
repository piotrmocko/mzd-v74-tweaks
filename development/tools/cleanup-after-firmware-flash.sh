#!/bin/sh
# Standalone cleanup of stale tweak data after a firmware reflash.
# Copies each of the directories below to <usb>/cleaned-up-data/<timestamp>/ and,
# only after the copy is verified, deletes the original from /tmp/mnt/data_persist.
# /tmp/mnt/data_persist/mzd-tweaks/ holds all tweak payloads, including the shared
# GUI runtime (gui/), SSH (ssh/) and the TP-Link driver (wl/). Also cleans the legacy
# /tmp/mnt/resources/mzd-tweaks/ (SSH and Touch payloads of older versions) and the
# GUI extension files in /tmp/mnt/data/integration: only the Opera boot hook and the
# items older GUI runtimes created there (modules, runtime, registry, services list);
# other files in those folders are never touched. Before touching anything,
# verifies that /jci/scripts/stage_wifi.sh, /jci/sm/sm.conf and /jci/sm/sm_WCP.conf
# match stock 74.00.324 OEM MD5s so deleting files cannot cause a CMU crash loop.
# The shared GUI, Android Auto wireless and SSH services are stopped first when present.
# The USB drive is $USB_MOUNT when set, otherwise the mounted sd[a-z][0-9]* drive
# containing this script. Refuses to run (deletes nothing) without a USB drive.
# Remounts the USB drive, data_persist, data and resources read-write only if they
# are mounted read-only, restoring that state on exit. Needs root and BusyBox 1.19 applets.
# Usage: sh cleanup-after-firmware-flash.sh [-n|--dry-run]
# No set -e: one failing directory must not stop the others; each reason is reported.
set -u

PROC_MOUNTS=${PROC_MOUNTS:-/proc/mounts}
DATA_PERSIST=${DATA_PERSIST:-/tmp/mnt/data_persist}
CLEAN_DIRS='mzd-tweaks oem-aa-mod cp-hud-mod fuel-ending'
DATA=${DATA:-/tmp/mnt/data}
INTEGRATION="$DATA/integration"
INTEGRATION_ITEMS='mzd-gui-modules mzd-gui-runtime mzd-gui-registry.js mzd-gui-services.tsv developer_mode_GuiConfig.js'
RESOURCES=${RESOURCES:-/tmp/mnt/resources}

STAGE_WIFI=${STAGE_WIFI:-/jci/scripts/stage_wifi.sh}
STAGE_WIFI_OEM_MD5='d740449dea568696660a62fce0fb35bd'
SM_CONF=${SM_CONF:-/jci/sm/sm.conf}
SM_CONF_OEM_MD5='74d9fc389b74fb01d0cfc2615a82c782'
SM_WCP_CONF=${SM_WCP_CONF:-/jci/sm/sm_WCP.conf}
SM_WCP_CONF_OEM_MD5='030e918f5d6edcd62d196ee37b86fe99'

DRY_RUN=0
case "${1:-}" in
    '') ;;
    -n|--dry-run) DRY_RUN=1 ;;
    *)
        printf 'Usage: sh %s [-n|--dry-run]\n' "$0" >&2
        exit 2
        ;;
esac

USB_REMOUNTED=0
DATA_REMOUNTED=0
INT_REMOUNTED=0
RES_REMOUNTED=0

is_usb_mount_candidate() {
    case "$2" in
        rootfs|tmpfs|ramfs|proc|sysfs|devtmpfs|devpts|cgroup|debugfs|securityfs)
            return 1 ;;
    esac
    case "$1" in
        /tmp/mnt/sd[a-z][0-9]*|/mnt/sd[a-z][0-9]*|*/sd[a-z][0-9]*)
            return 0 ;;
    esac
    return 1
}

detect_script_usb_mount() {
    [ -r "$PROC_MOUNTS" ] || return 0
    self=$(readlink -f "$0" 2>/dev/null || printf '%s\n' "$0")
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
        fs=$(awk -v mp="$mp" '$2 == mp { print $3; exit }' "$PROC_MOUNTS")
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

mount_options() {
    awk -v mp="$1" '$2 == mp { print $4; exit }' "$PROC_MOUNTS"
}

restore_ro() {
    rc_ro=0
    sync
    if [ "$DATA_REMOUNTED" = 1 ]; then
        if mount -o ro,remount "$DATA_PERSIST"; then
            DATA_REMOUNTED=0
        else
            printf 'WARNING: failed to remount %s read-only.\n' "$DATA_PERSIST" >&2
            rc_ro=1
        fi
    fi
    if [ "$INT_REMOUNTED" = 1 ]; then
        if mount -o ro,remount "$DATA"; then
            INT_REMOUNTED=0
        else
            printf 'WARNING: failed to remount %s read-only.\n' "$DATA" >&2
            rc_ro=1
        fi
    fi
    if [ "$RES_REMOUNTED" = 1 ]; then
        if mount -o ro,remount "$RESOURCES"; then
            RES_REMOUNTED=0
        else
            printf 'WARNING: failed to remount %s read-only.\n' "$RESOURCES" >&2
            rc_ro=1
        fi
    fi
    if [ "$USB_REMOUNTED" = 1 ]; then
        if mount -o ro,remount "$USB_MOUNT"; then
            USB_REMOUNTED=0
        else
            printf 'WARNING: failed to remount %s read-only; it is still read-write, do not remove the USB stick.\n' "$USB_MOUNT" >&2
            rc_ro=1
        fi
    fi
    return "$rc_ro"
}

trap 'restore_ro; exit 130' INT TERM HUP

if [ "$(id -u)" != 0 ]; then
    printf 'This script must run as root.\n' >&2
    exit 1
fi

if [ ! -r "$PROC_MOUNTS" ]; then
    printf '%s is unreadable.\n' "$PROC_MOUNTS" >&2
    exit 1
fi

check_stock_file() {
    if [ ! -f "$1" ] || [ -L "$1" ] || [ ! -r "$1" ]; then
        printf 'ERROR: %s is missing, a symbolic link, or unreadable.\n' "$1" >&2
        return 1
    fi
    actual=$(md5sum "$1" | cut -d' ' -f1)
    if [ "$actual" != "$2" ]; then
        printf 'ERROR: %s is not stock OEM (expected MD5 %s, actual %s).\n' "$1" "$2" "$actual" >&2
        return 1
    fi
    return 0
}

stock_ok=1
check_stock_file "$STAGE_WIFI" "$STAGE_WIFI_OEM_MD5" || stock_ok=0
check_stock_file "$SM_CONF" "$SM_CONF_OEM_MD5" || stock_ok=0
check_stock_file "$SM_WCP_CONF" "$SM_WCP_CONF_OEM_MD5" || stock_ok=0
if [ "$stock_ok" = 0 ]; then
    printf 'Refusing to clean up: boot or service configuration files are not stock OEM. Deleting referenced files could cause a CMU boot/crash loop. Nothing was changed.\n' >&2
    exit 1
fi

if [ -n "${USB_MOUNT:-}" ]; then
    while [ "${USB_MOUNT%/}" != "$USB_MOUNT" ] && [ "$USB_MOUNT" != / ]; do
        USB_MOUNT=${USB_MOUNT%/}
    done
    usb_opts=$(mount_options "$USB_MOUNT")
    if [ -z "$usb_opts" ]; then
        printf '%s is not mounted.\n' "$USB_MOUNT" >&2
        exit 1
    fi
else
    USB_MOUNT=$(detect_script_usb_mount)
    if [ -z "$USB_MOUNT" ]; then
        printf 'No USB drive found. Run this script from a mounted USB drive or set USB_MOUNT. Nothing was changed.\n' >&2
        exit 1
    fi
    usb_opts=$(mount_options "$USB_MOUNT")
fi

# Select the sources first so nothing is touched when there is nothing to do.
# FOUND holds one "source|backup-name" entry per line.
FOUND=''
NL='
'
add_found() {
    FOUND="$FOUND$1|$2$NL"
}
select_item() {
    # select_item SOURCE BACKUP_NAME KIND(dir|file)
    if [ -L "$1" ]; then
        printf 'skip %s (symbolic link, not touched)\n' "$1" >&2
    elif [ "$3" = dir ] && [ -d "$1" ]; then
        add_found "$1" "$2"
    elif [ "$3" = file ] && [ -f "$1" ]; then
        add_found "$1" "$2"
    elif [ -e "$1" ]; then
        printf 'skip %s (unexpected file type, not touched)\n' "$1" >&2
    else
        printf 'skip %s (not present)\n' "$1"
    fi
}
for name in $CLEAN_DIRS; do
    select_item "$DATA_PERSIST/$name" "$name" dir
done
select_item "$RESOURCES/mzd-tweaks" "resources/mzd-tweaks" dir
if [ -d "$INTEGRATION" ] && [ ! -L "$INTEGRATION" ]; then
    for name in $INTEGRATION_ITEMS; do
        case "$name" in
            mzd-gui-modules|mzd-gui-runtime) kind=dir ;;
            *) kind=file ;;
        esac
        src="$INTEGRATION/$name"
        if [ "$name" = developer_mode_GuiConfig.js ] && [ -f "$src" ] && [ ! -L "$src" ]; then
            # Remove the boot hook only when it is the GUI runtime's own boot.js.
            own=0
            for boot in "$DATA_PERSIST/mzd-tweaks/gui/runtime/boot.js" \
                "$INTEGRATION/mzd-gui-runtime/boot.js" \
                "$DATA_PERSIST/mzd-tweaks/gui-provider/package/lib/gui-runtime/boot.js"; do
                if [ -f "$boot" ] && cmp -s "$boot" "$src"; then own=1; fi
            done
            if [ "$own" = 0 ]; then
                printf 'skip %s (not the GUI runtime boot hook, not touched)\n' "$src" >&2
                continue
            fi
        fi
        select_item "$src" "integration/$name" "$kind"
    done
elif [ -e "$INTEGRATION" ] || [ -L "$INTEGRATION" ]; then
    printf 'skip %s (not a directory, not touched)\n' "$INTEGRATION" >&2
else
    printf 'skip %s (not present)\n' "$INTEGRATION"
fi
if [ -z "$FOUND" ]; then
    printf 'Nothing to clean up.\n'
    exit 0
fi

STAMP=$(date +%Y%m%d-%H%M%S)
BACKUP="$USB_MOUNT/cleaned-up-data/$STAMP"
LOG="$BACKUP/cleanup.log"

if [ "$DRY_RUN" = 1 ]; then
    printf '%s' "$FOUND" | while IFS='|' read -r src name; do
        printf 'dry-run: would copy %s to %s/%s, verify it, then delete it\n' \
            "$src" "$BACKUP" "$name"
    done
    exit 0
fi

case ",$usb_opts," in
    *,ro,*)
        mount -o rw,remount "$USB_MOUNT" || {
            printf 'Failed to remount %s read-write.\n' "$USB_MOUNT" >&2
            exit 1
        }
        USB_REMOUNTED=1
        ;;
esac

mkdir -p "$BACKUP" || {
    printf 'Failed to create backup directory %s.\n' "$BACKUP" >&2
    restore_ro
    exit 1
}

log() {
    printf '%s\n' "$*"
    printf '%s\n' "$*" >> "$LOG"
}

# manifest DIR: sorted file list with checksums, relative to DIR.
manifest() {
    (
        cd "$1" || exit 1
        find . | sort | while IFS= read -r entry; do
            if [ -f "$entry" ]; then
                printf '%s %s\n' "$(cksum < "$entry")" "$entry"
            else
                printf 'dir-or-other %s\n' "$entry"
            fi
        done
    )
}

verify_copy() {
    if [ -f "$1" ]; then
        cmp -s "$1" "$2"
        return
    fi
    manifest "$1" > "$BACKUP/.src.manifest" 2>&1 || return 1
    manifest "$2" > "$BACKUP/.dst.manifest" 2>&1 || return 1
    cmp -s "$BACKUP/.src.manifest" "$BACKUP/.dst.manifest"
}

printf 'PRIVACY: %s may contain device and personal data. Do not publish it.\n' "$BACKUP" >> "$LOG"
log "Backup folder: $BACKUP"

stop_aa_services() {
    stopped_any=0
    for proc_name in aaw_listend aaw_handler; do
        for pid in $(pidof "$proc_name" 2>/dev/null); do
            if [ -r "/proc/$pid/cmdline" ] && tr '\000' '\n' < "/proc/$pid/cmdline" 2>/dev/null | grep -qF "$proc_name"; then
                if kill -TERM "$pid" 2>/dev/null; then
                    log "stopped Android Auto process: $proc_name (pid $pid)"
                    stopped_any=1
                else
                    log "WARNING: could not stop $proc_name (pid $pid) (continuing)."
                fi
            fi
        done
    done
    for pair in "hostapd:/tmp/aa-hostapd-wlan1.conf" "udhcpd:/tmp/aa-udhcpd.conf"; do
        proc_name=${pair%%:*}
        conf_match=${pair#*:}
        for pid in $(pidof "$proc_name" 2>/dev/null); do
            if [ -r "/proc/$pid/cmdline" ] && tr '\000' ' ' < "/proc/$pid/cmdline" 2>/dev/null | grep -qF "$conf_match"; then
                if kill -TERM "$pid" 2>/dev/null; then
                    log "stopped Android Auto process: $proc_name (pid $pid)"
                    stopped_any=1
                else
                    log "WARNING: could not stop $proc_name (pid $pid) (continuing)."
                fi
            fi
        done
    done
    [ "$stopped_any" = 0 ] || sleep 1
}

rc=0
case "$FOUND" in
    *"$DATA_PERSIST/mzd-tweaks|"*|*"$INTEGRATION/"*)
        # Stop the shared GUI services before removing their runtime or gui-data.
        for supervisor in "$DATA_PERSIST/mzd-tweaks/gui/runtime/service/supervisor.sh" \
            "$INTEGRATION/mzd-gui-runtime/service/supervisor.sh"; do
            if [ -f "$supervisor" ] && [ ! -L "$supervisor" ]; then
                sh "$supervisor" stop >/dev/null 2>&1 \
                    && log 'stopped GUI services' || log 'WARNING: could not stop GUI services (continuing).'
            fi
        done
        ;;
esac

case "$FOUND" in
    *"$DATA_PERSIST/mzd-tweaks|"*)
        # Stop the SSH service before removing its payload directory.
        if [ -f "$DATA_PERSIST/mzd-tweaks/ssh/service.sh" ] && [ ! -L "$DATA_PERSIST/mzd-tweaks/ssh/service.sh" ]; then
            sh "$DATA_PERSIST/mzd-tweaks/ssh/service.sh" stop >/dev/null 2>&1 \
                && log 'stopped SSH service' || log 'WARNING: could not stop SSH service (continuing).'
        fi
        ;;
esac

case "$FOUND" in
    *"$DATA_PERSIST/mzd-tweaks|"*|*"$DATA_PERSIST/oem-aa-mod|"*)
        stop_aa_services
        ;;
esac

case "$FOUND" in
    *"$DATA_PERSIST/"*)
        data_opts=$(mount_options "$DATA_PERSIST")
        case ",$data_opts," in
            *,ro,*)
                if mount -o rw,remount "$DATA_PERSIST"; then
                    DATA_REMOUNTED=1
                else
                    log "ERROR: failed to remount $DATA_PERSIST read-write; data_persist directories were not deleted."
                    rc=1
                    FOUND=$(printf '%s' "$FOUND" | grep -v "^$DATA_PERSIST/")
                fi
                ;;
        esac
        ;;
esac

# The integration folder lives on /tmp/mnt/data.
case "$FOUND" in
    *"$INTEGRATION/"*)
        data_opts=$(mount_options "$DATA")
        case ",$data_opts," in
            *,ro,*)
                if mount -o rw,remount "$DATA"; then
                    INT_REMOUNTED=1
                else
                    log "ERROR: failed to remount $DATA read-write; GUI integration files were not deleted."
                    rc=1
                    FOUND=$(printf '%s' "$FOUND" | grep -v "^$INTEGRATION/")
                fi
                ;;
        esac
        ;;
esac

# Older SSH and Touch versions kept their payloads on /tmp/mnt/resources.
case "$FOUND" in
    *"$RESOURCES/"*)
        res_opts=$(mount_options "$RESOURCES")
        case ",$res_opts," in
            *,ro,*)
                if mount -o rw,remount "$RESOURCES"; then
                    RES_REMOUNTED=1
                else
                    log "ERROR: failed to remount $RESOURCES read-write; resources/mzd-tweaks was not deleted."
                    rc=1
                    FOUND=$(printf '%s' "$FOUND" | grep -v "^$RESOURCES/")
                fi
                ;;
        esac
        # Stop the SSH service before removing its payload directory.
        if [ -n "$FOUND" ] && [ -f "$RESOURCES/mzd-tweaks/ssh/service.sh" ] && [ ! -L "$RESOURCES/mzd-tweaks/ssh/service.sh" ]; then
            sh "$RESOURCES/mzd-tweaks/ssh/service.sh" stop >/dev/null 2>&1 \
                && log 'stopped SSH service' || log 'WARNING: could not stop SSH service (continuing).'
        fi
        ;;
esac

printf '%s' "$FOUND" | {
    while IFS='|' read -r src name; do
        [ -n "$src" ] || continue
        dst="$BACKUP/$name"
        mkdir -p "$(dirname "$dst")" 2>/dev/null
        if ! cp -a "$src" "$dst" 2>/dev/null; then
            # FAT cannot keep owners or symbolic links; retry with plain contents.
            cp -RL "$src" "$dst" 2>/dev/null
        fi
        if [ -e "$dst" ] && verify_copy "$src" "$dst"; then
            log "copied and verified: $src"
            if rm -rf "$src" && [ ! -e "$src" ]; then
                log "deleted: $src"
            else
                log "ERROR: backup is safe but deleting $src failed."
                echo fail >> "$BACKUP/.fail"
            fi
        else
            log "ERROR: backup of $src could not be verified; original kept."
            echo fail >> "$BACKUP/.fail"
        fi
    done
}
if [ -f "$BACKUP/.fail" ]; then rc=1; rm -f "$BACKUP/.fail"; fi
rm -f "$BACKUP/.src.manifest" "$BACKUP/.dst.manifest"

sync
restore_ro || rc=1
if [ "$rc" -eq 0 ]; then
    printf 'Cleanup finished. Backup saved to %s\n' "$BACKUP"
else
    printf 'Finished with errors; see %s\n' "$LOG" >&2
fi
exit "$rc"
