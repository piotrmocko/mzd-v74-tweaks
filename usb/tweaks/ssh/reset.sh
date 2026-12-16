#!/bin/sh
# Reset hook for this managed payload only. Called by Restore originals.
set -u
SELF=$(readlink -f "$0") || exit 1
HERE=$(dirname "$SELF")
ROOT=$(CDPATH= cd "$HERE/../.." && pwd) || exit 1
SERVICE=/tmp/mnt/data_persist/mzd-tweaks/ssh
RAM=/tmp/mzd-ssh
TARGET=/jci/scripts/stage_wifi.sh
fail() { printf 'SSH reset: %s\n' "$*" >&2; exit 1; }
critical() { printf 'SSH reset: %s Do NOT reboot.\n' "$*" >&2; exit 2; }
check() {
    [ ! -L "$SERVICE" ] || fail 'Service directory is a symbolic link.'
    if [ ! -e "$SERVICE" ]; then
        [ ! -e "$RAM" ] || fail 'Runtime exists without its verified service payload.'
        if [ -f "$TARGET" ] && grep -qF '# MZD v74 SSH' "$TARGET"; then
            [ -f "$TARGET.org" ] && [ ! -L "$TARGET.org" ] || fail 'Startup hook has no .org backup.'
        fi
        return 0
    fi
    [ -d "$SERVICE" ] || fail 'Service path is not a directory.'
    # Missing files are repairable. During Restore originals, stray or altered
    # non-executable regular files are archived and removed with a warning;
    # symlinks and altered service.sh supervisors remain strictly refused.
    for path in "$SERVICE"/* "$SERVICE"/.[!.]* "$SERVICE"/..?*; do
        [ -e "$path" ] || [ -L "$path" ] || continue
        [ -f "$path" ] && [ ! -L "$path" ] || fail 'Unknown or non-regular entry in SSH service directory.'
        case "${path##*/}" in
            service.sh)
                cmp -s "$path" "$HERE/assets/service.sh" || fail 'Unknown or altered service file; manual review required.' ;;
            sshd_config|password.hash|public.key)
                if ! cmp -s "$path" "$HERE/assets/${path##*/}"; then
                    if [ "${MZD_PACKAGE_STATE:-}" = restoring ]; then
                        printf 'SSH reset: Warning: archiving and removing altered file during Restore: %s\n' "$path" >&2
                    else
                        fail 'Unknown or altered service file; manual review required.'
                    fi
                fi ;;
            settings.conf)
                expected=${MZD_SETTINGS_FILE:-$HERE/assets/settings.conf}
                if ! cmp -s "$path" "$expected"; then
                    if [ "${MZD_PACKAGE_STATE:-}" = restoring ]; then
                        printf 'SSH reset: Warning: archiving and removing altered settings during Restore: %s\n' "$path" >&2
                    else
                        fail 'Unknown or altered SSH settings.'
                    fi
                fi ;;
            enabled)
                if [ "$(cat "$path")" != enabled ]; then
                    if [ "${MZD_PACKAGE_STATE:-}" = restoring ]; then
                        printf 'SSH reset: Warning: archiving and removing altered marker during Restore: %s\n' "$path" >&2
                    else
                        fail 'Unknown enabled marker.'
                    fi
                fi ;;
            *)
                if [ "${MZD_PACKAGE_STATE:-}" = restoring ]; then
                    printf 'SSH reset: Warning: archiving and removing stray file during Restore: %s\n' "$path" >&2
                else
                    fail 'Additional service files found; nothing deleted.'
                fi ;;
        esac
    done
    if [ -e "$RAM" ]; then
        [ -f "$SERVICE/service.sh" ] && [ -f "$SERVICE/sshd_config" ] || fail 'Running service cannot be safely stopped with missing payload files.'
    fi
    if [ -f "$TARGET" ] && grep -qF '# MZD v74 SSH' "$TARGET"; then
        [ -f "$TARGET.org" ] && [ ! -L "$TARGET.org" ] || fail 'Startup hook has no .org backup.'
    fi
}
[ "$#" = 1 ] || exit 1
if [ "$1" != check ]; then
    [ "${ACTION:-}" = run ] && [ -n "${MZD_REPORT:-}" ] && [ -d "${MZD_SYSTEM:-}" ] &&
        [ -n "${MZD_RESET_DIR:-}" ] && [ -d "$MZD_RESET_DIR" ] || fail 'Use the Restore originals worker; reset session is missing.'
fi
case "$1" in
    check) check ;;
    prepare)
        check || exit 1
        [ -e "$SERVICE" ] || exit 0
        [ -n "${MZD_RESET_DIR:-}" ] && [ -d "$MZD_RESET_DIR" ] || fail 'Reset archive is missing.'
        cp -R "$SERVICE" "$MZD_RESET_DIR/payload" || fail 'Cannot archive service files.'
        diff -r "$SERVICE" "$MZD_RESET_DIR/payload" >/dev/null || fail 'Service archive verification failed.'
        sync
        . "$ROOT/lib/report.sh" || exit 1
        . "$ROOT/lib/system.sh" || exit 1
        mzd_system_remount_rw /tmp/mnt/data_persist || exit 1
        rm -f "$SERVICE/enabled" || fail 'Cannot disable SSH.'
        if [ -f "$SERVICE/service.sh" ]; then
            sh "$SERVICE/service.sh" stop || critical 'Service cleanup failed; payload retained.'
        fi
        ;;
    finish)
        check || exit 1
        [ -e "$SERVICE" ] || exit 0
        # Runtime must already have been removed by the prepare phase.
        [ ! -e "$RAM" ] || critical 'SSH runtime still exists; payload retained.'
        for path in "$SERVICE"/* "$SERVICE"/.[!.]* "$SERVICE"/..?*; do
            [ -e "$path" ] || [ -L "$path" ] || continue
            [ -f "$path" ] && [ ! -L "$path" ] || fail 'Unexpected non-file in SSH service directory.'
            rm -f "$path" || exit 1
        done
        rmdir "$SERVICE" || fail 'Service directory could not be removed.'
        # Remove the now-empty owned parent, retaining any other tweak folders.
        rmdir "$(dirname "$SERVICE")" 2>/dev/null || :
        if [ -n "${MZD_USB:-}" ] && [ -f "$MZD_USB/mzd-ssh-log-marker.txt" ] &&
            [ ! -L "$MZD_USB/mzd-ssh-log-marker.txt" ] && cmp -s "$MZD_USB/mzd-ssh-log-marker.txt" "$HERE/assets/usb-log-marker.txt"; then
            cp "$MZD_USB/mzd-ssh-log-marker.txt" "$MZD_RESET_DIR/usb-log-marker.txt" &&
                cmp -s "$MZD_USB/mzd-ssh-log-marker.txt" "$MZD_RESET_DIR/usb-log-marker.txt" || fail 'Cannot archive USB log marker.'
            rm -f "$MZD_USB/mzd-ssh-log-marker.txt" || fail 'Cannot remove owned USB log marker.'
        fi
        printf 'Managed SSH payload removed; native OEM SSH is unchanged.\n'
        ;;
    *) fail 'Expected check, prepare or finish.' ;;
esac
