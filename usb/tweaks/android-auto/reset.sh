#!/bin/sh
set -u
SELF=$(readlink -f "$0") || exit 1
HERE=$(dirname "$SELF")
ROOT=$(CDPATH= cd "$HERE/../.." && pwd) || exit 1
. "$ROOT/lib/bundle.sh" || exit 1
. "$HERE/diagnostics.sh" || exit 1
mzd_bundle_reset_main "$@"
code=$?
if [ "$code" = 0 ] && [ -n "${MZD_SETTINGS_FILE:-}" ]; then
    case "${1:-}" in
        check) aa_diagnostics_check || code=1 ;;
        prepare)
            if [ "${ACTION:-}" = run ] && [ -d "${MZD_RESET_DIR:-}" ]; then
                aa_diagnostics_archive "$MZD_RESET_DIR" || code=1
            fi
            ;;
        finish)
            aa_diagnostics_remove && sync || code=1
            ;;
    esac
fi
exit "$code"
