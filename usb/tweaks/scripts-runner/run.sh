#!/bin/sh
# Run a user-supplied .sh script from scripts/ on the USB root and report its exit code and last output line.
set -u
SELF=$(readlink -f "$0") || exit 1
HERE=$(dirname "$SELF")
ROOT=$(CDPATH= cd "$HERE/../.." && pwd) || exit 1
SCRIPTS_DIR="$ROOT/scripts"

case "${1:-}" in
    ''|-h|--help)
        printf 'Usage: sh run.sh <run|status|settings> [script=s1]\n'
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

scripts_runner_emit_settings() {
    scripts_runner_list | LC_ALL=C awk '
        {
            label = $0
            gsub(/\|/, "_", label)
            if (count >= 64) next
            next_len = (count == 0 ? 0 : length(labels) + 1) + length(label)
            if (next_len > 4000) next
            count++
            tok = "s" count
            options = (count == 1 ? tok : options " " tok)
            labels = (count == 1 ? label : labels "|" label)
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
                print "setting.script.default=s1"
                print "script=s1"
            }
        }
    '
}

scripts_runner_resolve() {
    want=$1
    scripts_runner_list | LC_ALL=C awk -v want="$want" '
        {
            label = $0
            gsub(/\|/, "_", label)
            if (count >= 64) next
            next_len = (count == 0 ? 0 : length(labels) + 1) + length(label)
            if (next_len > 4000) next
            count++
            labels = (count == 1 ? label : labels "|" label)
            if ("s" count == want) {
                print $0
                found = 1
                exit 0
            }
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
        scripts_runner_emit_settings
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

live_tmp=$(mktemp /tmp/mzd-scripts-runner-live.XXXXXX) || exit 1
out_tmp=$(mktemp /tmp/mzd-scripts-runner-out.XXXXXX) || { rm -f "$live_tmp"; exit 1; }
settings_tmp=''
trap 'rm -f "$live_tmp" "$out_tmp" "$settings_tmp"' 0

scripts_runner_emit_settings > "$live_tmp" || exit 1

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

SCRIPT_NAME=$(scripts_runner_resolve "$SELECTED") || {
    printf 'Selected script is no longer available.\n' >&2
    exit 1
}
SCRIPT_PATH="$SCRIPTS_DIR/$SCRIPT_NAME"
[ -f "$SCRIPT_PATH" ] && [ ! -L "$SCRIPT_PATH" ] && [ -r "$SCRIPT_PATH" ] || {
    printf 'Selected script is unreadable: %s\n' "$SCRIPT_NAME" >&2
    exit 1
}

scripts_runner_progress "Running $SCRIPT_NAME"

(
    cd "$SCRIPTS_DIR" || exit 1
    /bin/sh "$SCRIPT_PATH"
) > "$out_tmp" 2>&1
script_code=$?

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
printf 'Exit code: %s\n' "$script_code"
if [ -n "$last_line" ]; then
    printf 'Last output: %s\n' "$last_line"
fi

# Exit code 2 would be treated as a critical failure and lock the launcher.
if [ "$script_code" -eq 0 ]; then
    exit 0
fi
exit 1
