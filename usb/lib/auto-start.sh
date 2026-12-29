#!/bin/sh
# Decides whether autorun.sh opens the installer. Needs HERE and logging.sh.

# Plugging in: anything unclear opens the installer, so nobody is locked out.
mzd_auto_start() {
    mzd_logging_config && [ "$MZD_AUTO_START" = off ] || return 0
    # A running installer must still learn where a replugged USB is mounted.
    [ ! -d "${MZD_SESSION_DIR:-/tmp/mzd-installer-session}" ] || return 0
    # Without this MZD Tweaks code, selecting the USB in Entertainment only plays music.
    auto_start_root=${MZD_AUTO_START_ROOT:-/tmp/mnt/data_persist/mzd-tweaks}
    # A firmware update removes this startup line but keeps the MZD Tweaks files.
    grep -q '^# MZD shared GUI services$' "${MZD_AUTO_START_BOOT:-/jci/scripts/stage_wifi.sh}" 2>/dev/null || return 0
    grep -q '^state=installed$' "$auto_start_root/installed/mzd-tweaks/state.conf" 2>/dev/null || return 0
    ! grep -q 'open-installer' "$auto_start_root/gui/modules/mzd-tweaks/assets/resident.js" 2>/dev/null
}

# USB_A or USB_B, by the hub ports in the firmware's usbmgr. Cars with a CarPlay hub have one socket on bus 1.
mzd_usb_port() {
    usb_path=$(readlink -f "${MZD_SYS_BLOCK:-/sys/class/block}/${HERE##*/}")
    case "$usb_path" in
        */2-1.2/*) echo USB_A ;;
        */2-1.3/*) echo USB_B ;;
        */1-1.1/*)
            if [ "$(cat "${usb_path%%/1-1.1/*}/idProduct" 2>/dev/null)" = 4501 ]; then echo USB_B; else echo USB_A; fi ;;
    esac
}

# Selected in Entertainment ($1 is USB_A or USB_B). An unknown port counts as this USB.
mzd_selected() {
    mzd_logging_config && [ "$MZD_AUTO_START" = off ] || return 1
    # An installer that is still closing cannot reopen yet.
    session_state=$(sed -n '3p' "${MZD_SESSION_DIR:-/tmp/mzd-installer-session}/owner" 2>/dev/null)
    [ ! -e "$session_state/ui-close" ] && [ ! -e "$session_state/ui-closing" ] || return 1
    usb_port=$(mzd_usb_port)
    [ "${usb_port:-$1}" = "$1" ]
}

# After a tweak install, the GUI service that runs --selected still has the install worker's variables.
mzd_worker_env_clear() {
    unset ACTION
    for name in $(env | sed -n 's/^\(MZD_[A-Z0-9_]*\)=.*/\1/p'); do unset "$name"; done
}
