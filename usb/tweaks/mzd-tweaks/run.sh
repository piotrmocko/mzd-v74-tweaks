#!/bin/sh
if [ "${1:-}" = uninstall ] && [ "${2:-}" = --preserve-config ];then . "$(dirname "$(readlink -f "$0")")/../../lib/config-args.sh" || exit 1;fi

MZD_TWEAKS_MAIN_MENU='/jci/gui/apps/system/controls/MainMenu/js/MainMenuCtrl.js'
MZD_TWEAKS_MAIN_MENU_OEM_MD5='40ccb293b8c6f80960f0b953dd2e173e'
MZD_TWEAKS_LIST_MENU='/jci/gui/common/controls/List2/js/List2Ctrl.js'
MZD_TWEAKS_LIST_MENU_OEM_MD5='e111883b9dcbeb6bb154521826fcacac'
MZD_TWEAKS_STATUS_BAR='/jci/gui/common/controls/StatusBar/js/StatusBarCtrl.js'
MZD_TWEAKS_STATUS_BAR_OEM_MD5='e72cec4e0be72866de5437ab3f7c9cd4'

mzd_tweaks_check_stock_file() {
    [ -f "$1" ] && [ -r "$1" ] || return 1
    actual=$(mzd_hash "$1") || return 1
    [ "$actual" = "$2" ]
}

mzd_tweaks_modified_reason() {
    modified=''
    if ! mzd_tweaks_check_stock_file "$MZD_TWEAKS_MAIN_MENU" "$MZD_TWEAKS_MAIN_MENU_OEM_MD5"; then
        modified='Main Menu'
    fi
    if ! mzd_tweaks_check_stock_file "$MZD_TWEAKS_LIST_MENU" "$MZD_TWEAKS_LIST_MENU_OEM_MD5"; then
        modified="${modified:+$modified, }List Menu"
    fi
    if ! mzd_tweaks_check_stock_file "$MZD_TWEAKS_STATUS_BAR" "$MZD_TWEAKS_STATUS_BAR_OEM_MD5"; then
        modified="${modified:+$modified, }Status Bar"
    fi
    [ -z "$modified" ] && return 0
    printf 'Modified files: %s. Uninstall the mod that changed them, or restore them with Tools > Restore System and "Everything, including other mods", before installing.\n' "$modified"
    return 1
}

mzd_gui_preflight() {
    reason=$(mzd_tweaks_modified_reason) || {
        printf 'block\t%s\n' "$reason"
        return 1
    }
    return 0
}

mzd_check_prerequisites() {
    case "${MZD_PACKAGE_STATE:-}" in
        uninstalling|restoring) return 0 ;;
    esac
    reason=$(mzd_tweaks_modified_reason) || {
        printf '%s\n' "$reason" >&2
        return 1
    }
    return 0
}

SELF=$(readlink -f "$0") || exit 1
. "$(dirname "$SELF")/../../lib/gui-extension.sh" || exit 1
mzd_gui_main "$@"
