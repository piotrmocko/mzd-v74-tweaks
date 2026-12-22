#!/bin/sh
# arm32.sh [--machine | --register | --tries-left N]
# Checks that this machine can start 32-bit ARM programs, which the CMU-like BusyBox and the compilers of its build
# are: it starts one in a container, the way build.sh does. Exit code 0: it can.
#
# Not every ARM machine can. Some 64-bit ARM processors have no 32-bit mode (Arm Neoverse-V3, Apple Silicon): there
# the kernel refuses a 32-bit ARM program with "exec format error". GitHub is taking these programs off its hosted
# runners (README.md, "Where the jobs run", has the announcement): an ubuntu-24.04-arm job gets either a machine
# of the older kind (Neoverse-N2), which still runs them directly, or one of the newer kind (Neoverse-V3), which
# cannot, and the older kind is going away.
#
# Without an option the script changes nothing: it says what it found and how to go on, and fails if it cannot.
# It first prints the machine's processor, so that a CI log shows which kind of runner a job got.
#
# --machine: only prints the processor. Always exit code 0.
#
# --register (Linux with apt, as root or with sudo; CI uses it before a build and for the last try of the worker
# tests): if the machine cannot start them, installs the package qemu-user-static when it is missing, registers its
# qemu-arm for 32-bit ARM programs (binfmt_misc) and checks again. The registration is the one the package makes
# by itself on an x86 machine (on an ARM machine it makes none): it has the F flag, so it also works inside
# containers, and it lasts until the machine restarts. A machine that starts these programs already is left as it
# is.
#
# --tries-left N (N above 0; for a CI job that another job repeats on another runner; it changes nothing either):
# a machine that cannot is no failure here, because the next job gets another runner.
#
# In GitHub Actions (the file $GITHUB_OUTPUT) the script also tells the steps and jobs that follow what it found:
# arm32=yes (directly), arm32=qemu (through qemu-arm, several times slower) or arm32=no.
set -eu

fail() { printf 'arm32.sh: %s\n' "$*" >&2; exit 1; }   # stop with a message
usage() { echo "usage: sh $0 [--machine | --register | --tries-left N]" >&2; exit 2; }

mode=check
tries=
case "$#:${1:-}" in
    0:) ;;
    1:--machine) mode=machine ;;
    1:--register) mode=register ;;
    2:--tries-left)
        mode=tries
        tries=$2
        case $tries in '' | 0 | *[!0-9]*) usage ;; esac ;;
    *) usage ;;
esac

# The image of the build (build.sh): Debian squeeze for 32-bit ARM, pinned by digest and started the same way.
image=debian/eol:squeeze@sha256:80ed3d6f933f102b35efaa1a9a7513e5ed9937c5a93c289dd6e2e1db51d6f331

# Where Linux keeps the programs registered for other kinds of programs, and the entry of qemu-arm in it.
binfmt=/proc/sys/fs/binfmt_misc
entry=$binfmt/qemu-arm

# machine: the processor, for the log: a CI failure can then be tied to the kind of runner. "CPU op-mode(s)"
# lists 32-bit only where the processor has a 32-bit mode. On a GitHub runner also the size of its virtual
# machine, if the cloud's own address for it answers within 2 seconds (Azure; the two kinds have different sizes).
machine() {
    if command -v lscpu >/dev/null 2>&1; then
        lscpu | grep -E '^(Architecture|Model name|CPU op-mode)' || true
    else
        echo "arm32.sh: no lscpu on this machine; processor: $(uname -m)"
    fi
    if [ "${GITHUB_ACTIONS:-}" = true ] && command -v curl >/dev/null 2>&1; then
        url='http://169.254.169.254/metadata/instance/compute/vmSize?api-version=2021-02-01&format=text'
        size=$(curl -s -m 2 -H Metadata:true "$url" 2>/dev/null) || size=
        case $size in '' | *[!A-Za-z0-9_]*) ;; *) echo "VM size: $size" ;; esac
    fi
}

# starts: starts a 32-bit ARM program in a container; $said holds what Docker printed.
starts() { said=$(docker run --rm --network none --platform linux/arm/v5 "$image" true 2>&1); }

# through_qemu: whether these programs go to qemu-arm on this machine (known only on Linux).
through_qemu() { [ -e "$entry" ] && grep -q '^enabled' "$entry"; }

# found: reports that the machine can, and whether directly or through qemu.
found() {
    if through_qemu; then
        echo "arm32.sh: this machine starts 32-bit ARM programs through qemu-arm (emulation, several times slower)"
    elif [ -d "$binfmt" ]; then
        echo "arm32.sh: this machine starts 32-bit ARM programs directly"
    else
        echo "arm32.sh: this machine starts 32-bit ARM programs"
    fi
}

# answer: tells the steps and jobs that follow (GitHub Actions reads this file after the step).
answer() { if [ -n "${GITHUB_OUTPUT:-}" ]; then echo "arm32=$1" >>"$GITHUB_OUTPUT"; fi; }

machine
[ "$mode" != machine ] || exit 0

if starts; then
    found
    if through_qemu; then answer qemu; else answer yes; fi
    exit 0
fi
case $said in
    *[Ee]"xec format error"*) ;;
    *) printf '%s\n' "$said" >&2; fail "could not start the test container (see above)" ;;
esac

if [ "$mode" = tries ]; then
    answer no
    echo "arm32.sh: this machine cannot start 32-bit ARM programs: its processor has no 32-bit mode."
    echo "The job that comes next tries another runner (tries left: $tries)."
    if [ "${GITHUB_ACTIONS:-}" = true ]; then
        echo "::notice title=Runner with a 64-bit-only processor::This runner cannot start 32-bit ARM programs." \
            "The tests run in the next job, on another runner."
    fi
    exit 0
fi
if [ "$mode" = check ]; then
    answer no
    echo "arm32.sh: this machine cannot start 32-bit ARM programs (\"exec format error\"): its processor has no" >&2
    echo "32-bit mode and no emulator is registered for them. On Linux, \"sh tools/busybox/arm32.sh --register\"" >&2
    echo "registers qemu-arm until the next restart; tools/busybox/README.md (Use) has the other cases." >&2
    exit 1
fi

[ "$(uname -s)" = Linux ] || fail "--register works on Linux only, on the machine that runs Docker"
as_root() { if [ "$(id -u)" = 0 ]; then "$@"; else sudo "$@"; fi; }

# qemu-arm under the name Ubuntu's and Debian's own registrations use: started under this name, it takes the
# program's own name from the kernel (the P flag below), as BusyBox needs to tell its applets apart.
qemu=/usr/libexec/qemu-binfmt/arm-binfmt-P
if [ ! -x "$qemu" ]; then
    command -v apt-get >/dev/null 2>&1 || fail "no $qemu and no apt-get to install qemu-user-static"
    echo "arm32.sh: installing qemu-user-static"
    as_root apt-get update -qq
    as_root env DEBIAN_FRONTEND=noninteractive apt-get install -y -qq -o Dpkg::Use-Pty=0 --no-install-recommends \
        qemu-user-static
    [ -x "$qemu" ] || fail "the package qemu-user-static has no $qemu (Ubuntu 24.04 has it)"
fi

# The entry is the package's own (usr/lib/binfmt.d/qemu-arm.conf on x86): every 32-bit little-endian ARM
# program (the first 20 bytes of its ELF header, under the mask) goes to qemu-arm. Flags: O hands qemu the opened
# program, P keeps the name the program was called by, F loads qemu now, so that containers need no copy of it.
magic='\x7f\x45\x4c\x46\x01\x01\x01\x00\x00\x00\x00\x00\x00\x00\x00\x00\x02\x00\x28\x00'
mask='\xff\xff\xff\xff\xff\xff\xff\x00\xff\xff\xff\xff\xff\xff\xff\xff\xfe\xff\xff\xff'
[ -e "$binfmt/register" ] || as_root mount -t binfmt_misc binfmt_misc "$binfmt"
if [ -e "$entry" ]; then
    echo -1 | as_root tee "$entry" >/dev/null   # an entry that did not work in containers: replace it
fi
printf ':qemu-arm:M::%s:%s:%s:OPF\n' "$magic" "$mask" "$qemu" | as_root tee "$binfmt/register" >/dev/null

if ! starts; then
    printf '%s\n' "$said" >&2
    fail "qemu-arm is registered, but a 32-bit ARM program still does not start (see above)"
fi
found
answer qemu
if [ "${GITHUB_ACTIONS:-}" = true ]; then
    echo "::notice title=32-bit ARM under qemu::The processor of this runner has no 32-bit mode: the 32-bit ARM" \
        "programs of this job run under qemu-arm, several times slower than on a runner that has one."
fi
