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
# Without CMU_TEST_ONLY, the worker suite runs one unit (a case, or a part of a slow one) per container,
# MZD_WORKER_JOBS at a time (default: half the CPUs Docker has, at most 8).
# The worker suite and "busybox" use the same scripts as the CI jobs busybox and workers-arm
# (tools/busybox/README.md): the BusyBox is built and checked once, then reused while its files do not change.
# On an x86 machine they use a 32-bit x86 build of that BusyBox (same source, configuration and checks), which needs
# no emulation. CMU_BUSYBOX_ARCH=arm uses the ARM build, as CI does: through qemu on such a machine, many times
# slower. Any other machine uses the ARM build by default (an Apple Silicon Mac through qemu; Docker Desktop has it);
# give QEMU_STATIC=/path/to/qemu-arm-static if Docker cannot start ARM programs in containers.
set -eu

ROOT=$(cd "$(dirname "$0")/.." && pwd)
IMAGE=mzd-tweaks-test

usage() {
    sed -n '2,19p' "$0" | sed 's/^# \{0,1\}//'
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

# The processor the BusyBox is built for. Each has its own program, image and times, so changing it rebuilds nothing.
arch=${CMU_BUSYBOX_ARCH:-}
if [ -z "$arch" ]; then
    case $(docker version --format '{{.Server.Arch}}') in amd64|386) arch=x86 ;; *) arch=arm ;; esac
fi
case $arch in
    arm) suffix='' tag=local ;;
    x86) suffix=-x86 tag=local-x86 ;;
    *) echo "CMU_BUSYBOX_ARCH must be arm or x86, not '$arch'" >&2; exit 2 ;;
esac
export CMU_BUSYBOX_ARCH="$arch"
cmu_image_name=cmu-tweak-test:$tag

# cmu_image: a checked CMU-like BusyBox (built only when its files changed) and the test image made from it.
# The steps are joined with && because "workers || ..." below turns set -e off inside the function: without them
# a failed build or check would be ignored.
cmu_image() {
    sh "$ROOT/tools/busybox/prepare.sh" &&
        sh "$ROOT/tools/busybox/image/make-image.sh" "$ROOT/.cache/cmu-busybox$suffix/busybox" "$cmu_image_name"
}

# workers: the worker suite, split into units and run in parallel by tools/busybox/image/run-workers.sh (the same
# script the CI jobs workers-arm run; see its header for CMU_TEST_ONLY, MZD_WORKER_JOBS and how the units are chosen).
workers() {
    echo "=== workers: worker suite in the test image (only the CMU-like BusyBox, $arch build, user cmu, 128 kB stack)"
    cmu_image && IMAGE=$cmu_image_name MZD_WORKER_TIMES=${MZD_WORKER_TIMES:-$ROOT/.cache/worker-times$suffix} \
        sh "$ROOT/tools/busybox/image/run-workers.sh"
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
    busybox) shift; [ $# -gt 0 ] || usage; cmu_image && IMAGE=$cmu_image_name sh "$ROOT/tools/busybox/image/run.sh" "$@" ;;
    -h|--help|help) usage ;;
    *) usage ;;
esac
