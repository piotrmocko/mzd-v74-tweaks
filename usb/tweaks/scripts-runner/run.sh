#!/bin/sh
# Run a user-supplied .sh script from scripts/ on the USB root and report its exit code and last output line.
set -u
SELF=$(readlink -f "$0") || exit 1
HERE=$(dirname "$SELF")
ROOT=$(CDPATH= cd "$HERE/../.." && pwd) || exit 1
SCRIPTS_DIR="$ROOT/scripts"

case "${1:-}" in
    ''|-h|--help)
        printf 'Usage: sh run.sh <run|status|settings> [script=<token>] [timeout=30|60|300|0]\n'
        printf 'Actions:\n'
        printf '  run       Execute the selected .sh script from scripts/ on USB\n'
        printf '  status    Check firmware and whether any .sh scripts are available\n'
        printf '  settings  List available .sh scripts from scripts/ on USB\n'
        exit 0
        ;;
esac

. "$ROOT/lib/manifest.sh" || exit 1
mzd_manifest_load "$HERE/manifest.conf" || exit 1

scripts_runner_line_is() {
    awk -v expected="$1" '$0 == expected {found=1} END {exit !found}' "$2"
}

scripts_runner_check_firmware() {
    if [ ! -r /jci/version.ini ]; then
        printf 'Cannot read firmware version.\n' >&2
        return 1
    fi
    if ! scripts_runner_line_is "JCI_SW_VER=\"MAZ_CMU-150_$FIRMWARE\"" /jci/version.ini; then
        return 2
    fi
    return 0
}

scripts_runner_list() {
    [ -d "$SCRIPTS_DIR" ] && [ ! -L "$SCRIPTS_DIR" ] || return 0
    (
        for path in "$SCRIPTS_DIR"/*.sh; do
            [ -f "$path" ] && [ ! -L "$path" ] && [ -r "$path" ] || continue
            name=${path##*/}
            case "$name" in
                ''|.*|*'
'*) continue ;;
            esac
            printf '%s\n' "$name"
        done
    ) | LC_ALL=C sort | LC_ALL=C awk '!/[[:cntrl:]]/'
}

scripts_runner_catalog() {
    tab=$(printf '\t')
    scripts_runner_list | LC_ALL=C awk '
        {
            label = $0
            gsub(/\|/, "_", label)
            if (count >= 64) next
            next_len = (count == 0 ? 0 : length(labels) + 1) + length(label)
            if (next_len > 4000) next
            count++
            labels = (count == 1 ? label : labels "|" label)
            printf "%s\t%s\n", label, $0
        }
    ' | while IFS="$tab" read -r label name; do
        [ -n "$name" ] || continue
        sum=$(printf '%s' "$name" | md5sum) || return 1
        sum=${sum%% *}
        case "$sum" in
            ''|*[!0-9a-f]*) return 1 ;;
        esac
        [ "${#sum}" = 32 ] || return 1
        tail=${sum#????????????????}
        tok="s_${sum%"$tail"}"
        printf '%s\t%s\t%s\n' "$tok" "$label" "$name"
    done
}

scripts_runner_emit_from_catalog() {
    LC_ALL=C awk -F"$(printf '\t')" '
        NF >= 3 {
            tok = $1
            label = $2
            if (seen[tok]++) next
            count++
            options = (count == 1 ? tok : options " " tok)
            labels = (count == 1 ? label : labels "|" label)
            if (count == 1) first_tok = tok
        }
        END {
            if (count == 0) {
                print "setting.script.options=none"
                print "setting.script.labels=No scripts found"
                print "setting.script.default=none"
                print "script=none"
            } else {
                print "setting.script.options=" options
                print "setting.script.labels=" labels
                print "setting.script.default=" first_tok
                print "script=" first_tok
            }
        }
    '
}

scripts_runner_resolve_from_catalog() {
    want=$1
    LC_ALL=C awk -F"$(printf '\t')" -v want="$want" '
        NF >= 3 && $1 == want {
            print $3
            found = 1
            exit 0
        }
        END { exit !found }
    '
}

scripts_runner_progress() {
    [ -n "${MZD_PROGRESS_FILE:-}" ] || return 0
    printf '0\n0\n%s\n' "$1" > "$MZD_PROGRESS_FILE.tmp" &&
        mv "$MZD_PROGRESS_FILE.tmp" "$MZD_PROGRESS_FILE"
}

scripts_runner_status() {
    fw_rc=0
    scripts_runner_check_firmware || fw_rc=$?
    case "$fw_rc" in
        1) return 1 ;;
        2)
            printf 'unavailable\n'
            printf 'Requires firmware %s.\n' "$FIRMWARE" >&2
            return 0
            ;;
    esac
    first=$(scripts_runner_list | sed -n '1p')
    if [ -z "$first" ]; then
        printf 'unavailable\n'
        printf 'No .sh scripts found in scripts/ on USB.\n' >&2
        return 0
    fi
    printf 'uninstalled\n'
}

case "${1:-}" in
    settings)
        [ "$#" = 1 ] || { printf 'Unexpected arguments for settings.\n' >&2; exit 1; }
        scripts_runner_catalog | scripts_runner_emit_from_catalog
        exit $?
        ;;
    status)
        [ "$#" = 1 ] || { printf 'Unexpected arguments for status.\n' >&2; exit 1; }
        scripts_runner_status
        exit $?
        ;;
    run)
        shift
        ;;
    *)
        printf 'Unsupported action. Use run, status or settings.\n' >&2
        exit 1
        ;;
esac

fw_rc=0
scripts_runner_check_firmware || fw_rc=$?
case "$fw_rc" in
    1) exit 1 ;;
    2) printf 'Requires firmware %s.\n' "$FIRMWARE" >&2; exit 1 ;;
esac

. "$ROOT/lib/settings.sh" || exit 1

catalog_tmp=''
live_tmp=''
out_tmp=''
timed_out_flag=''
settings_tmp=''
watchdog_pid=''
child_pid=''

scripts_runner_cleanup() {
    if [ -n "${watchdog_pid:-}" ]; then
        kill "$watchdog_pid" 2>/dev/null || :
        wait "$watchdog_pid" 2>/dev/null || :
    fi
    if [ -n "${child_pid:-}" ]; then
        kill "$child_pid" 2>/dev/null || :
        pkill -TERM -P "$child_pid" 2>/dev/null || :
    fi
    [ -z "${catalog_tmp:-}" ] || rm -f "$catalog_tmp"
    [ -z "${live_tmp:-}" ] || rm -f "$live_tmp"
    [ -z "${out_tmp:-}" ] || rm -f "$out_tmp"
    [ -z "${timed_out_flag:-}" ] || rm -f "$timed_out_flag"
    [ -z "${settings_tmp:-}" ] || rm -f "$settings_tmp"
}
trap 'scripts_runner_cleanup' 0
trap 'exit 1' INT TERM

catalog_tmp=$(mktemp /tmp/mzd-scripts-runner-catalog.XXXXXX) || exit 1
live_tmp=$(mktemp /tmp/mzd-scripts-runner-live.XXXXXX) || exit 1
out_tmp=$(mktemp /tmp/mzd-scripts-runner-out.XXXXXX) || exit 1

scripts_runner_catalog > "$catalog_tmp" || exit 1
scripts_runner_emit_from_catalog < "$catalog_tmp" > "$live_tmp" || exit 1

if [ -z "${MZD_SETTINGS_FILE:-}" ]; then
    settings_tmp=$(mktemp /tmp/mzd-scripts-runner-settings.XXXXXX) || exit 1
    MZD_SETTINGS_LIVE=$live_tmp mzd_settings_normalize "$HERE/manifest.conf" "$@" > "$settings_tmp" || exit 1
    MZD_SETTINGS_FILE=$settings_tmp; export MZD_SETTINGS_FILE
else
    [ "$#" = 0 ] || { printf 'Values already supplied by the controller.\n' >&2; exit 1; }
fi
MZD_SETTINGS_LIVE=$live_tmp mzd_settings_check "$HERE/manifest.conf" "$MZD_SETTINGS_FILE" || exit 1

SELECTED=$(mzd_setting script) || exit 1
if [ "$SELECTED" = none ]; then
    printf 'No .sh scripts found in scripts/ on USB.\n' >&2
    exit 1
fi

TIMEOUT_SECS=$(mzd_setting timeout) || exit 1
case "$TIMEOUT_SECS" in
    ''|*[!0-9]*)
        printf 'Invalid timeout setting: %s\n' "$TIMEOUT_SECS" >&2
        exit 1
        ;;
esac

SCRIPT_NAME=$(scripts_runner_resolve_from_catalog "$SELECTED" < "$catalog_tmp") || {
    printf 'Selected script is no longer available.\n' >&2
    exit 1
}
SCRIPT_PATH="$SCRIPTS_DIR/$SCRIPT_NAME"
[ -f "$SCRIPT_PATH" ] && [ ! -L "$SCRIPT_PATH" ] && [ -r "$SCRIPT_PATH" ] || {
    printf 'Selected script is unreadable: %s\n' "$SCRIPT_NAME" >&2
    exit 1
}

scripts_runner_progress "Running $SCRIPT_NAME"

timed_out_flag="$out_tmp.timeout"
rm -f "$timed_out_flag"
(
    cd "$SCRIPTS_DIR" || exit 1
    unset MZD_SETTINGS_FILE MZD_SETTINGS_LIVE MZD_PROGRESS_FILE INSTALLER_STATE INSTALLER_LOG
    exec /bin/sh "$SCRIPT_PATH"
) </dev/null > "$out_tmp" 2>&1 &
child_pid=$!

if [ "$TIMEOUT_SECS" -gt 0 ]; then
    (
        sleep_pid=''
        trap '[ -z "$sleep_pid" ] || kill "$sleep_pid" 2>/dev/null || :; exit 0' TERM INT
        sleep "$TIMEOUT_SECS" &
        sleep_pid=$!
        wait "$sleep_pid" 2>/dev/null || exit 0
        if kill -0 "$child_pid" 2>/dev/null; then
            : > "$timed_out_flag"
            kill -TERM "$child_pid" 2>/dev/null || :
            pkill -TERM -P "$child_pid" 2>/dev/null || :
            sleep 2 &
            sleep_pid=$!
            wait "$sleep_pid" 2>/dev/null || exit 0
            kill -KILL "$child_pid" 2>/dev/null || :
            pkill -KILL -P "$child_pid" 2>/dev/null || :
        fi
    ) </dev/null >/dev/null 2>&1 &
    watchdog_pid=$!
fi

wait "$child_pid"
script_code=$?
child_pid=''

if [ -n "$watchdog_pid" ]; then
    kill "$watchdog_pid" 2>/dev/null || :
    wait "$watchdog_pid" 2>/dev/null || :
    watchdog_pid=''
fi

last_line=$(LC_ALL=C awk '
    {
        sub(/\r$/, "")
        gsub(/[[:cntrl:]]/, " ")
        if ($0 ~ /[^ ]/) last = $0
    }
    END {
        if (length(last) > 200) last = substr(last, 1, 197) "..."
        if (last != "") print last
    }
' "$out_tmp")

printf 'Script: %s\n' "$SCRIPT_NAME"
if [ -f "$timed_out_flag" ]; then
    printf 'Timed out after %ss\n' "$TIMEOUT_SECS"
    printf 'Script timed out after %s seconds.\n' "$TIMEOUT_SECS" >&2
else
    printf 'Exit code: %s\n' "$script_code"
fi
if [ -n "$last_line" ]; then
    printf 'Last output: %s\n' "$last_line"
fi

# Exit code 2 would be treated as a critical failure and lock the launcher.
if [ ! -f "$timed_out_flag" ] && [ "$script_code" -eq 0 ]; then
    exit 0
fi
exit 1
