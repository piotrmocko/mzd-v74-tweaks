#!/bin/sh
# Success opens the installer. Anything unclear also opens it, so nobody is locked out.
mzd_auto_open() {
    auto_open_root=${MZD_AUTO_OPEN_ROOT:-/tmp/mnt/data_persist/mzd-tweaks}
    # A running installer must still learn where a replugged USB is mounted.
    [ ! -d "${MZD_SESSION_DIR:-/tmp/mzd-installer-session}" ] || return 0
    if cat "$HERE/installer.conf" 2>/dev/null | tr -d '\r' | grep -q '^auto_open=always$'; then return 0; fi
    # Saved settings can outlive the tweak, or an older version without the Open installer row.
    grep -q '^state=installed$' "$auto_open_root/installed/mzd-tweaks/state.conf" 2>/dev/null || return 0
    grep -q 'open_installer' "$auto_open_root/gui/modules/mzd-tweaks/assets/view.js" 2>/dev/null || return 0
    ! grep -q '"installer_auto_open": false' "$auto_open_root/data/mzd-tweaks/settings.js" 2>/dev/null
}
