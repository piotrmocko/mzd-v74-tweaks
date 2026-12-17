#!/bin/sh
# Run the repository checks in Linux containers that match CI.
# Works on macOS, Linux, WSL and Git Bash; needs only Docker on the host.
#
#   tools/test-in-container.sh                  all "Validate tweaks" steps
#   tools/test-in-container.sh online           network-dependent CI steps (only if setup allows network)
#   tools/test-in-container.sh workers          worker suite on the CMU-like BusyBox only
#   tools/test-in-container.sh run CMD...       one command, CI runner image
#   tools/test-in-container.sh busybox CMD...   one command in the test image (only the CMU-like BusyBox)
#
# CMU_TEST_ONLY=<tweak-id> limits the worker suite to one tweak.
# Without CMU_TEST_ONLY, the worker suite runs one case per container, MZD_WORKER_JOBS at a time (default: half
# the CPUs Docker has, at most 8).
# The worker suite and "busybox" use the same scripts as the CI jobs busybox and workers
# (tools/busybox/README.md): the BusyBox is built and checked once, then reused while its files do not change.
# On an x86 machine or an Apple Silicon Mac the ARM BusyBox runs through qemu (Docker Desktop has it); give
# QEMU_STATIC=/path/to/qemu-arm-static if Docker cannot start ARM programs in containers.
set -eu

ROOT=$(cd "$(dirname "$0")/.." && pwd)
IMAGE=mzd-tweaks-test

usage() {
    sed -n '2,14p' "$0" | sed 's/^# \{0,1\}//'
    exit 2
}

command -v docker >/dev/null 2>&1 || {
    echo "Docker is required. Install Docker Desktop, OrbStack or Colima." >&2
    exit 1
}
docker info >/dev/null 2>&1 || {
    echo "The Docker daemon is not running. Start Docker Desktop, OrbStack or 'colima start'." >&2
    exit 1
}

# Git Bash would rewrite the container paths; give Docker a Windows path.
MSYS_NO_PATHCONV=1
export MSYS_NO_PATHCONV
HOST_ROOT=$ROOT
if (cd "$ROOT" && pwd -W) >/dev/null 2>&1; then HOST_ROOT=$(cd "$ROOT" && pwd -W); fi

# Always runs docker build: with the layer cache it takes a moment when nothing changed, and a changed
# Dockerfile is picked up without deleting the image by hand.
build() {
    docker build -q --target "$1" -t "$IMAGE:$1" -f "$HOST_ROOT/tools/container/Dockerfile" \
        "$HOST_ROOT/tools/container" >/dev/null
}

# Same isolation as the CI worker step: no network, read-only repository.
run_in() {
    target=$1; shift
    build "$target"
    docker run --rm --network none --read-only --cap-drop ALL \
        --security-opt no-new-privileges --user "$(id -u):$(id -g)" \
        --tmpfs /tmp:rw,exec,nosuid,size=512m \
        -e MZD_TEST_CONTAINER=1 -e CMU_TEST_ONLY="${CMU_TEST_ONLY:-}" \
        -v "$HOST_ROOT:/repo:ro" -w /repo "$IMAGE:$target" "$@"
}

# Read-only container with default Docker networking for steps that fetch pinned releases.
run_in_online() {
    target=$1; shift
    build "$target"
    docker run --rm --read-only --cap-drop ALL \
        --security-opt no-new-privileges --user "$(id -u):$(id -g)" \
        --tmpfs /tmp:rw,exec,nosuid,size=512m \
        -e MZD_TEST_CONTAINER=1 -e MZD_TEST_NETWORK=1 \
        -v "$HOST_ROOT:/repo:ro" -w /repo "$IMAGE:$target" "$@"
}

online() {
    if [ "${MZD_ALLOW_NETWORK:-1}" = "0" ]; then
        echo "=== online: skipped (MZD_ALLOW_NETWORK=0)"
        return 0
    fi
    if ! run_in_online ubuntu python -c "import urllib.request; urllib.request.urlopen('https://github.com', timeout=5)" >/dev/null 2>&1; then
        echo "=== online: skipped (network access to github.com unavailable in this setup)"
        return 0
    fi
    run_in_online ubuntu python tools/container/run-ci-steps.py --only tplink-rtl8811au-release
}

# cmu_image: a checked CMU-like BusyBox (built only when its files changed) and the test image made from it.
# The steps are joined with && because "workers || ..." below turns set -e off inside the function: without them
# a failed build or check would be ignored.
cmu_image() {
    sh "$ROOT/tools/busybox/prepare.sh" &&
        sh "$ROOT/tools/busybox/image/make-image.sh" "$ROOT/.cache/cmu-busybox/busybox" cmu-tweak-test:local
}

# workers: the worker suite. With CMU_TEST_ONLY set (or in CI, which runs test_workers.py itself) it is one run.
# Without it, each case of tests/contract/cases.py runs in its own container, MZD_WORKER_JOBS at a time (default:
# half the CPUs Docker has, at most 8). test_workers.py runs the two checks outside the case loop only for the cases
# restore-system and ssh, so every check runs exactly once across the cases. The cases are read from cases.py in
# the test image, so none is missed.
#
# A unit is a case id, or ID~K for shard K of a case in SHARDED: restore-system runs test_restore_locks.py, by far
# the slowest check, split into RESTORE_SHARDS runs with MZD_TEST_SHARD=K/RESTORE_SHARDS (each scenario once).
# The units start slowest first, by the times of the last run in .cache/worker-times (new units first), so a long
# unit does not start last and extend the run.
SHARDED=restore-system
RESTORE_SHARDS=4
workers() {
    echo "=== workers: worker suite in the test image (only the CMU-like BusyBox, user cmu, 128 kB stack)"
    cmu_image || return 1
    if [ -n "${CMU_TEST_ONLY:-}" ]; then
        sh "$ROOT/tools/busybox/image/run.sh" /usr/local/bin/python3 tests/contract/test_workers.py
        return
    fi
    # Half the CPUs, so that real-time limits in the workers keep their headroom while the other CI jobs run too
    # (the SSH readiness check allows 15 s of wall time; 8 units on 12 CPUs next to the contract job exceeded it).
    cpus=$(docker info --format '{{.NCPU}}' 2>/dev/null || echo 4)
    case $cpus in ''|*[!0-9]*) cpus=4 ;; esac
    half=$((cpus / 2))
    [ "$half" -ge 1 ] || half=1
    [ "$half" -le 8 ] || half=8
    jobs_n=${MZD_WORKER_JOBS:-$half}
    ids=$(sh "$ROOT/tools/busybox/image/run.sh" /usr/local/bin/python3 -c \
        'import sys; sys.path.insert(0, "tests/contract"); from cases import CASES; print("\n".join(CASES))')
    [ -n "$ids" ] || { echo "no worker cases found in tests/contract/cases.py" >&2; return 1; }
    units=''
    for id in $ids; do
        case " $SHARDED " in
            *" $id "*) k=0; while [ "$k" -lt "$RESTORE_SHARDS" ]; do units="$units $id~$k"; k=$((k + 1)); done ;;
            *) units="$units $id" ;;
        esac
    done
    times=$ROOT/.cache/worker-times
    ordered=$(for unit in $units; do
        printf '%s %s\n' "$(awk -v u="$unit" '$2 == u { print $1 }' "$times" 2>/dev/null | tail -n 1 | grep . || echo 999999)" "$unit"
    done | sort -rn | cut -d ' ' -f 2)
    logs=$(mktemp -d "${TMPDIR:-/tmp}/mzd-workers.XXXXXX")
    export ROOT logs RESTORE_SHARDS
    started=$(date +%s)
    # shellcheck disable=SC2016 # the inner sh expands these, with the unit as $1
    echo "$ordered" | xargs -P "$jobs_n" -n 1 sh -c '
        unit=$1; id=${unit%%~*}; shard=""
        [ "$id" != "$unit" ] && shard=${unit#*~}/$RESTORE_SHARDS
        start=$(date +%s)
        CMU_TEST_ONLY=$id MZD_TEST_SHARD=$shard sh "$ROOT/tools/busybox/image/run.sh" /usr/local/bin/python3 \
            tests/contract/test_workers.py >"$logs/$unit.log" 2>&1 || echo "$unit" >>"$logs/failed"
        echo $(($(date +%s) - start)) >"$logs/$unit.seconds"' sh || true
    failed=0
    for unit in $units; do
        echo "--- case $unit ($(cat "$logs/$unit.seconds" 2>/dev/null || echo '?') s)"
        cat "$logs/$unit.log"
    done
    # Keep this run's times for the order of the next run (local only; .cache is not committed).
    mkdir -p "$ROOT/.cache"
    for unit in $units; do printf '%s %s\n' "$(cat "$logs/$unit.seconds" 2>/dev/null || echo 999999)" "$unit"; done \
        >"$times"
    # The slowest units first: the longest one bounds the run, however many run at a time.
    echo "=== worker suite: $(($(date +%s) - started)) s with $jobs_n at a time; slowest units:"
    sort -rn "$times" | head -n 5 | while read -r s unit; do printf '%7s s  %s\n' "$s" "$unit"; done
    if [ -s "$logs/failed" ]; then
        echo "FAILED worker cases: $(tr '\n' ' ' <"$logs/failed")"
        failed=1
    fi
    rm -rf "$logs"
    return "$failed"
}

# run_bg NAME COMMAND...: runs COMMAND in the background, with its output in the log folder and its exit status
# in NAME.status. Each job has its own container, so its /tmp is its own (the tests use fixed /tmp paths).
run_bg() {
    name=$1; shift
    rc=0
    ( "$@" ) >"$logdir/$name.log" 2>&1 || rc=$?
    echo "$rc" >"$logdir/$name.status"
}

# all: the CI jobs of the ubuntu container run concurrently, each in its own container, together with the worker
# suite (the slowest part, which does not need the others). Their output is shown per job when they finish.
case "${1:-all}" in
    all)
        status=0
        logdir=$(mktemp -d "${TMPDIR:-/tmp}/mzd-checks.XXXXXX")
        trap 'rm -rf "$logdir"' EXIT
        build ubuntu
        jobs=$(run_in ubuntu python tools/container/run-ci-steps.py --list-jobs)
        for job in $jobs; do
            run_bg "$job" run_in ubuntu python tools/container/run-ci-steps.py --only "$job" &
        done
        run_bg workers workers &
        wait
        for name in $jobs workers; do
            cat "$logdir/$name.log"
            if [ "$(cat "$logdir/$name.status")" != 0 ]; then
                status=1
                if [ "$name" = workers ]; then
                    echo "FAILED worker suite on the CMU-like BusyBox"
                else
                    echo "FAILED job: $name"
                fi
            fi
        done
        online || status=1
        [ "$status" = 0 ] && echo "=== All checks passed in containers."
        exit "$status" ;;
    online) online ;;
    workers) workers ;;
    run) shift; [ $# -gt 0 ] || usage; run_in ubuntu "$@" ;;
    busybox) shift; [ $# -gt 0 ] || usage; cmu_image && sh "$ROOT/tools/busybox/image/run.sh" "$@" ;;
    -h|--help|help) usage ;;
    *) usage ;;
esac
