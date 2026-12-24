#!/bin/sh
# run-workers.sh
# Runs the worker suite (tests/contract/test_workers.py) in the test image (make-image.sh), as run.sh runs a command:
# the way a tweak runs on the CMU. The CI job workers and tools/test-in-container.sh both use this script, so the
# suite is split and run the same way everywhere.
#
# CMU_TEST_ONLY=<tweak-id>  runs that one case in one container.
# Without it, each case of tests/contract/cases.py runs in its own container, MZD_WORKER_JOBS at a time (default:
# half the CPUs Docker has, at most 8). test_workers.py runs the two checks outside its case loop only for the cases
# restore-system and ssh, so every check runs exactly once across the cases. The cases are read from cases.py in
# the test image, so none is missed.
#
# A unit is a case id, or ID~K for shard K of a case in SHARDED: restore-system runs test_restore_locks.py, by far
# the slowest check, split into RESTORE_SHARDS runs with MZD_TEST_SHARD=K/RESTORE_SHARDS (each scenario once).
# The units start slowest first, so a long unit does not start last and extend the run: by the times of the last run
# in MZD_WORKER_TIMES (default .cache/worker-times; a unit without a time starts first), and without such a file
# by SLOW_FIRST below (the cases that were slowest when this list was made).
#
# Half the CPUs is the default because the workers have real-time limits (the SSH readiness check allows 15 s):
# too many units at once on a busy machine can exceed them. Give MZD_WORKER_JOBS for a machine you know.
set -eu

here=$(cd "$(dirname "$0")" && pwd)    # tools/busybox/image
repo=$(cd "$here/../../.." && pwd)     # the repository root

SHARDED=restore-system
RESTORE_SHARDS=4
SLOW_FIRST='android-auto disable-services restore-system ssh widescreen'

if [ -n "${CMU_TEST_ONLY:-}" ]; then
    exec sh "$here/run.sh" /usr/local/bin/python3 tests/contract/test_workers.py
fi

cpus=$(docker info --format '{{.NCPU}}' 2>/dev/null || echo 4)
case $cpus in ''|*[!0-9]*) cpus=4 ;; esac
half=$((cpus / 2))
[ "$half" -ge 1 ] || half=1
[ "$half" -le 8 ] || half=8
jobs_n=${MZD_WORKER_JOBS:-$half}

ids=$(sh "$here/run.sh" /usr/local/bin/python3 -c \
    'import sys; sys.path.insert(0, "tests/contract"); from cases import CASES; print("\n".join(CASES))')
[ -n "$ids" ] || { echo "no worker cases found in tests/contract/cases.py" >&2; exit 1; }

units=''
for id in $ids; do
    case " $SHARDED " in
        *" $id "*) k=0; while [ "$k" -lt "$RESTORE_SHARDS" ]; do units="$units $id~$k"; k=$((k + 1)); done ;;
        *) units="$units $id" ;;
    esac
done

times=${MZD_WORKER_TIMES:-$repo/.cache/worker-times}
# weight UNIT: what the unit sorts by (bigger starts earlier).
weight() {
    w=$(awk -v u="$1" '$2 == u { print $1 }' "$times" 2>/dev/null | tail -n 1)
    if [ -n "$w" ]; then
        echo "$w"
    elif [ -s "$times" ]; then
        echo 999999
    else
        case " $SLOW_FIRST " in *" ${1%%~*} "*) echo 999999 ;; *) echo 0 ;; esac
    fi
}
ordered=$(for unit in $units; do printf '%s %s\n' "$(weight "$unit")" "$unit"; done | sort -rn | cut -d ' ' -f 2)

logs=$(mktemp -d "${TMPDIR:-/tmp}/mzd-workers.XXXXXX")
trap 'rm -rf "$logs"' EXIT
export here logs RESTORE_SHARDS
started=$(date +%s)
# shellcheck disable=SC2016 # the inner sh expands these, with the unit as $1
echo "$ordered" | xargs -P "$jobs_n" -n 1 sh -c '
    unit=$1; id=${unit%%~*}; shard=""
    [ "$id" != "$unit" ] && shard=${unit#*~}/$RESTORE_SHARDS
    start=$(date +%s)
    CMU_TEST_ONLY=$id MZD_TEST_SHARD=$shard sh "$here/run.sh" /usr/local/bin/python3 \
        tests/contract/test_workers.py >"$logs/$unit.log" 2>&1 || echo "$unit" >>"$logs/failed"
    echo $(($(date +%s) - start)) >"$logs/$unit.seconds"' sh || true

# The output of each unit, in the order of the cases. In GitHub Actions a passing unit is a collapsed group and a
# failing one stays open.
for unit in $units; do
    title="case $unit ($(cat "$logs/$unit.seconds" 2>/dev/null || echo '?') s)"
    if [ -n "${GITHUB_ACTIONS:-}" ] && ! grep -qx "$unit" "$logs/failed" 2>/dev/null; then
        echo "::group::$title"; cat "$logs/$unit.log"; echo "::endgroup::"
    else
        echo "--- $title"; cat "$logs/$unit.log"
    fi
done

failed=0
if [ -s "$logs/failed" ]; then
    echo "FAILED worker cases: $(tr '\n' ' ' <"$logs/failed")"
    failed=1
else
    # Keep this run's times for the order of the next run (only after a pass: a failed unit stops early).
    mkdir -p "$(dirname "$times")"
    for unit in $units; do printf '%s %s\n' "$(cat "$logs/$unit.seconds")" "$unit"; done >"$times"
fi

# The slowest units first: the longest one bounds the run, however many run at a time.
echo "=== worker suite: $(($(date +%s) - started)) s with $jobs_n at a time; slowest units:"
for unit in $units; do printf '%s %s\n' "$(cat "$logs/$unit.seconds" 2>/dev/null || echo 0)" "$unit"; done |
    sort -rn | head -n 5 | while read -r s unit; do printf '%7s s  %s\n' "$s" "$unit"; done
exit "$failed"
