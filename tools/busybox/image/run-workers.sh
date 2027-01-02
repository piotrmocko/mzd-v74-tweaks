#!/bin/sh
# run-workers.sh
# Runs the worker suite (tests/contract/test_workers.py) in the test image (make-image.sh), as run.sh runs a command:
# the way a tweak runs on the CMU. The CI jobs workers-arm and tools/test-in-container.sh both use this script, so
# the suite is split and run the same way everywhere.
#
# CMU_TEST_ONLY=<tweak-id>  runs that one case in one container. MZD_WORKER_PART and MZD_WORKER_LIST split the whole
#                           suite, so giving one of them too is refused.
# MZD_WORKER_PART=K/N       runs only part K (1 to N) of the units: the N parts together run each unit exactly once.
#                           CI runs each part on its own runner.
# MZD_WORKER_LIST=1         only prints the units it would run.
# Without CMU_TEST_ONLY, each unit runs in its own container, MZD_WORKER_JOBS at a time (default: half the CPUs
# Docker has, at most 8). A unit is one of:
#   ID        a case of tests/contract/cases.py, read from the test image, so none is missed
#   ID~K      shard K of a case in SHARDED (MZD_TEST_SHARD=K/n, tests/contract/shard.py)
#   FILE.py   a test of tests/contract/ in EXTRA, which is not a case of test_workers.py
#
# The units start slowest first, so a long unit does not start last and extend the run: by the times of the last run
# in MZD_WORKER_TIMES (default .cache/worker-times; a unit without a time starts first), and without such a file
# by WEIGHTS below.
#
# Half the CPUs is the default because the workers have real-time limits (the SSH readiness check allows 15 s):
# too many units at once on a busy machine can exceed them. Give MZD_WORKER_JOBS for a machine you know.
set -eu

here=$(cd "$(dirname "$0")" && pwd)    # tools/busybox/image
repo=$(cd "$here/../../.." && pwd)     # the repository root

SHARDED='restore-system:8 android-auto:4 update-all:4 ssh:3'     # ID:n, the case runs as n units
EXTRA='test_package_inventory.py test_packages.py test_update_installer.py'
# Seconds under qemu-arm on a GitHub runner, where the split matters most. They only balance the parts: a wrong or
# missing number makes a part slower, never incomplete. A sharded case has the time of one shard.
WEIGHTS='android-auto:350 restore-system:275 ssh:290 update-all:235 widescreen:210 test_update_installer.py:260
test_packages.py:223 snake:213 minesweeper:212
solitaire:211 reverse-camera:207 boot-animation:260 hud-street-name:152 carplay-hud:128
wallpaper-manager:124 drivedash:106 cluster-language:94 carplay-display:92 mzd-tweaks:90 touch-while-driving:89
fuel-consumption-values:89 audio-source:75 lvds-handshake-fix:68 tetris:67 tplink-rtl8811au:55 fuel-consumption-ending:45
carplay-wireless:41 curl-ssl:60 test_package_inventory.py:3 backup-cmu:1 update-installer:1 logs-collector:1 scripts-runner:1 terminal:1'
NEW_WEIGHT=150    # a unit without a number

if [ -n "${CMU_TEST_ONLY:-}" ]; then
    if [ -n "${MZD_WORKER_PART:-}${MZD_WORKER_LIST:-}" ]; then
        echo "CMU_TEST_ONLY cannot be combined with MZD_WORKER_PART or MZD_WORKER_LIST" >&2; exit 2
    fi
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
for id in $ids $EXTRA; do
    n=''
    for entry in $SHARDED; do [ "${entry%:*}" != "$id" ] || n=${entry#*:}; done
    if [ -n "$n" ]; then
        k=0; while [ "$k" -lt "$n" ]; do units="$units $id~$k"; k=$((k + 1)); done
    else
        units="$units $id"
    fi
done

# known UNIT: its number in WEIGHTS.
known() {
    for entry in $WEIGHTS; do
        if [ "${entry%:*}" = "${1%%~*}" ]; then echo "${entry#*:}"; return; fi
    done
    echo "$NEW_WEIGHT"
}

# part K/N: goes through all units, slowest first, and gives each to the part with the least work so far. The order
# and the weights come only from this file and cases.py, never from local times, so every runner gets the same split.
if [ -n "${MZD_WORKER_PART:-}" ]; then
    part=${MZD_WORKER_PART%%/*} parts=${MZD_WORKER_PART#*/}
    case $MZD_WORKER_PART in
        *[!0-9/]* | */*/* | /* | */ | 0* | */0*) part=0 parts=0 ;;
        */*) ;;
        *) part=0 parts=0 ;;
    esac
    if [ "$part" -lt 1 ] || [ "$part" -gt "$parts" ]; then
        echo "MZD_WORKER_PART must be K/N with 1 <= K <= N, not '$MZD_WORKER_PART'" >&2; exit 2
    fi
    units=$(for unit in $units; do printf '%s %s\n' "$(known "$unit")" "$unit"; done | LC_ALL=C sort -k1,1nr -k2,2 |
        awk -v part="$part" -v parts="$parts" '{
            least = 1
            for (i = 2; i <= parts; i++) if (load[i] < load[least]) least = i
            load[least] += $1
            if (least == part) print $2
        }')
    [ -n "$units" ] || { echo "part $MZD_WORKER_PART has no units: use fewer parts" >&2; exit 2; }
fi
# shellcheck disable=SC2086 # the unit names are separate words
[ -z "${MZD_WORKER_LIST:-}" ] || { printf '%s\n' $units; exit 0; }
# shellcheck disable=SC2086
[ -z "${MZD_WORKER_PART:-}" ] || echo "part $MZD_WORKER_PART:" $units

times=${MZD_WORKER_TIMES:-$repo/.cache/worker-times}
# weight UNIT: what the unit sorts by (bigger starts earlier).
weight() {
    w=$(awk -v u="$1" '$2 == u { print $1 }' "$times" 2>/dev/null | tail -n 1)
    if [ -n "$w" ]; then
        echo "$w"
    elif [ -s "$times" ]; then
        echo 999999
    else
        known "$1"
    fi
}
ordered=$(for unit in $units; do printf '%s %s\n' "$(weight "$unit")" "$unit"; done | sort -rn | cut -d ' ' -f 2)

logs=$(mktemp -d "${TMPDIR:-/tmp}/mzd-workers.XXXXXX")
trap 'rm -rf "$logs"' EXIT
export here logs SHARDED
started=$(date +%s)
# shellcheck disable=SC2016 # the inner sh expands these, with the unit as $1
echo "$ordered" | xargs -P "$jobs_n" -n 1 sh -c '
    unit=$1; id=${unit%%~*}; shard=""
    if [ "$id" != "$unit" ]; then
        for entry in $SHARDED; do [ "${entry%:*}" != "$id" ] || shard=${unit#*~}/${entry#*:}; done
    fi
    case $unit in *.py) test=$unit id="" ;; *) test=test_workers.py ;; esac
    start=$(date +%s)
    CMU_TEST_ONLY=$id MZD_TEST_SHARD=$shard sh "$here/run.sh" /usr/local/bin/python3 \
        "tests/contract/$test" >"$logs/$unit.log" 2>&1 || echo "$unit" >>"$logs/failed"
    echo $(($(date +%s) - start)) >"$logs/$unit.seconds"' sh || true

# The output of each unit, in the order of the cases (of a part: slowest first). In GitHub Actions a
# passing unit is a collapsed group and a failing one stays open.
for unit in $units; do
    title="case $unit ($(cat "$logs/$unit.seconds" 2>/dev/null || echo '?') s)"
    if [ -n "${GITHUB_ACTIONS:-}" ] && ! grep -qx "$unit" "$logs/failed" 2>/dev/null; then
        echo "::group::$title"; cat "$logs/$unit.log"; echo "::endgroup::"
    else
        echo "--- $title"; cat "$logs/$unit.log"
    fi
done

failed=0
missing=$(for unit in $units; do [ -s "$logs/$unit.seconds" ] || printf '%s ' "$unit"; done)
if [ -n "$missing" ]; then
    echo "FAILED: these units did not run to the end: $missing"
    failed=1
elif [ -s "$logs/failed" ]; then
    echo "FAILED worker cases: $(tr '\n' ' ' <"$logs/failed")"
    failed=1
elif [ -z "${MZD_WORKER_PART:-}" ]; then
    # Keep this run's times for the order of the next run (only after a full pass: a failed unit stops early).
    mkdir -p "$(dirname "$times")"
    for unit in $units; do printf '%s %s\n' "$(cat "$logs/$unit.seconds")" "$unit"; done >"$times"
fi

# The slowest units first: the longest one bounds the run, however many run at a time.
echo "=== worker suite: $(($(date +%s) - started)) s with $jobs_n at a time; slowest units:"
for unit in $units; do printf '%s %s\n' "$(cat "$logs/$unit.seconds" 2>/dev/null || echo 0)" "$unit"; done |
    sort -rn | head -n 5 | while read -r s unit; do printf '%7s s  %s\n' "$s" "$unit"; done
exit "$failed"
