#!/bin/sh
# Explicit system reset in one of three scopes; no reboot, GUI or automatic repair.
set -u
case "${1:-}" in
    ''|-h|--help) [ "$#" -le 1 ] || exit 1; printf 'Usage: sh run.sh <run|status> [scope=gui|tweaks|all]\n'; exit 0 ;;
    status) [ "$#" = 1 ] || exit 1 ;;
    run) ;;
    *) printf 'Unsupported action. Use run or status.\n' >&2; exit 1 ;;
esac
ACTION=$1; shift
SELF=$(readlink -f "$0") || exit 1
HERE=$(dirname "$SELF")
ROOT=$(CDPATH= cd "$HERE/../.." && pwd) || exit 1
for library in manifest report system export settings restore; do
    . "$ROOT/lib/$library.sh" || exit 1
done
mzd_manifest_load "$HERE/manifest.conf" || exit 1
EXPORT_SOURCE='/jci'
EXPORT_TOOLS='md5sum cmp cut sort mktemp diff dirname basename readlink tar stat touch'
if [ "$ACTION" = status ]; then
    reason=$(mzd_export_check status 2>&1); code=$?
    case "$code" in
        0) printf 'uninstalled\n' ;;
        2) printf 'unavailable\n'; printf '%s\n' "$reason" >&2 ;;
        *) printf '%s\n' "$reason" >&2; exit 1 ;;
    esac
    exit 0
fi
# The launcher supplies normalized settings; a direct shell run normalizes its arguments.
settings_tmp=''
if [ -z "${MZD_SETTINGS_FILE:-}" ]; then
    settings_tmp=$(mktemp /tmp/mzd-restore-system-settings.XXXXXX) || exit 1
    mzd_settings_normalize "$HERE/manifest.conf" "$@" > "$settings_tmp" || { rm -f "$settings_tmp"; exit 1; }
    MZD_SETTINGS_FILE=$settings_tmp
elif [ "$#" != 0 ]; then
    printf 'Settings are supplied either by the launcher or as arguments, not both.\n' >&2; exit 1
fi
mzd_settings_check "$HERE/manifest.conf" "$MZD_SETTINGS_FILE" || { [ -z "$settings_tmp" ] || rm -f "$settings_tmp"; exit 1; }
RESTORE_SCOPE=$(mzd_setting scope) || { [ -z "$settings_tmp" ] || rm -f "$settings_tmp"; exit 1; }
case "$RESTORE_SCOPE" in
    gui|tweaks|all) ;;
    *) printf 'Invalid scope setting: %s\n' "$RESTORE_SCOPE" >&2; [ -z "$settings_tmp" ] || rm -f "$settings_tmp"; exit 1 ;;
esac
mzd_export_check status || { [ -z "$settings_tmp" ] || rm -f "$settings_tmp"; exit 1; }
if [ "$RESTORE_SCOPE" = gui ]; then
    mzd_begin "$SELF" "$ID" mzd_system_cleanup
else
    mzd_begin "$SELF" "$ID" mzd_restore_cleanup
fi
# mzd_begin copied the settings into the report. Hooks and saved uninstallers
# must never inherit this command's settings.
[ -z "$settings_tmp" ] || rm -f "$settings_tmp"
unset MZD_SETTINGS_FILE MZD_SETTINGS_LIVE
printf 'Scope: %s\n' "$RESTORE_SCOPE"
mzd_system_begin
RESTORE_COMMITTED=0
: > "$MZD_REPORT/changed"
: > "$MZD_REPORT/hooks"
mzd_system_lock /tmp/mzd-restore-system.lock || exit 1
if [ "$RESTORE_SCOPE" = gui ]; then
    mzd_restore_gui_run
else
    mzd_restore_run
fi
