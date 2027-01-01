#!/bin/sh
# Runs usb/tweaks/lvds-handshake-fix/assets/lvds_handshake_fix.so under qemu-arm
# against stand-in libraries (fixture.c; the Mazda libraries cannot be in the repo),
# in a small root with the /jci paths the shim looks for.
#
# Usage (Linux x86_64, needs qemu-user):  sh tests/tweaks/lvds-handshake-fix/shim/run.sh [path/to/m3-toolchain]
# Exit code: 0 if every check passed.
set -u
ROOT=$(cd "$(dirname "$0")/../../../.." && pwd)
TC="${1:-$ROOT/src/mazda/m3-toolchain}"
TARGET=arm-cortexa9_neon-linux-gnueabi
CC="$TC/bin/$TARGET-gcc"
READELF="$TC/bin/$TARGET-readelf"
SYSROOT="$TC/$TARGET/sysroot"
SHIM="$ROOT/usb/tweaks/lvds-handshake-fix/assets/lvds_handshake_fix.so"
FIXTURE="$ROOT/tests/tweaks/lvds-handshake-fix/shim/fixture.c"
A="-march=armv7-a -mtune=cortex-a9 -mfpu=neon --sysroot=$SYSROOT -std=gnu99 -O2 -Wall"
command -v qemu-arm >/dev/null || { echo "ERROR: qemu-arm not found (qemu-user)"; exit 2; }
[ -x "$CC" ] || { echo "ERROR: $CC not found"; exit 2; }
[ -x "$READELF" ] || { echo "ERROR: $READELF not found"; exit 2; }

W=$(mktemp -d)
trap 'rm -rf "$W"' EXIT
R="$W/root"
mkdir -p "$R/jci/lib" "$R/jci/system" "$R/shim" "$R/other"
for d in lib usr etc; do
  if [ -e "$SYSROOT/$d" ]; then ln -s "$SYSROOT/$d" "$R/$d"; fi
done
set -e
# shellcheck disable=SC2086
"$CC" $A -shared -fPIC -DCLIENT -o "$R/jci/lib/libjcilvds_client.so" "$FIXTURE"
# shellcheck disable=SC2086
"$CC" $A -shared -fPIC -DSERVICE -o "$R/jci/system/svcjciblmsystem.so" "$FIXTURE" \
    -L"$R/jci/lib" -ljcilvds_client
cp "$R/jci/system/svcjciblmsystem.so" "$R/other/service.so"
# shellcheck disable=SC2086
"$CC" $A -rdynamic -o "$R/sm_svclauncher" "$FIXTURE" -ldl
cp "$SHIM" "$R/shim/shim.so"
set +e

FAILS=0
CHECKS=0
OUT=""

# run <preload 0|1> <launcher arguments...>
EXTRA_ENV=""
run() {
  _preload=$1
  shift
  _env="LD_LIBRARY_PATH=/jci/lib"
  [ "$_preload" = 1 ] && _env="$_env,LD_PRELOAD=/shim/shim.so"
  [ -n "$EXTRA_ENV" ] && _env="$_env,$EXTRA_ENV"
  OUT=$(QEMU_LD_PREFIX="$R" QEMU_SET_ENV="$_env" qemu-arm "$R/sm_svclauncher" "$@" 2>&1)
  RC=$?
}
fail() { FAILS=$((FAILS + 1)); echo "    FAIL $*"; }
check() {  # check <name> <0|1: must contain> <pattern>
  CHECKS=$((CHECKS + 1))
  if echo "$OUT" | grep -q -- "$3"; then _has=1; else _has=0; fi
  if [ "$_has" != "$2" ]; then
    if [ "$2" = 1 ]; then fail "($1): missing: $3"; else fail "($1): unexpected: $3"; fi
    echo "$OUT" | sed 's/^/      | /'
  fi
}
check_count() {  # check_count <name> <expected> <pattern>
  CHECKS=$((CHECKS + 1))
  _n=$(echo "$OUT" | grep -c -- "$3")
  if [ "$_n" != "$2" ]; then
    fail "($1): count $_n of $2 for: $3"
    echo "$OUT" | sed 's/^/      | /'
  fi
}
exit_ok() { CHECKS=$((CHECKS + 1)); [ "$RC" = 0 ] || fail "($1): exit code $RC"; }
check_mode_untouched() {
  _tag="$1" _mode="$2" _user="$3"
  check_count "$_tag $2 status=0" 2 "service_cb mode=$_mode conn=0x11 status=0 user=$_user"
  check_count "$_tag $2 status=1" 1 "service_cb mode=$_mode conn=0x11 status=1 user=$_user"
  check "$_tag" 1 "ret_enable mode=$_mode ret=7"
  check "$_tag" 1 "unregistered_match mode=$_mode match=0"
  check "$_tag" 1 "unregistered_match mode=$_mode match=1"
}
REQUEST="real_set_normal_mode conn=0x11 arg1=21 arg2=22 cb=0x23 user=0x24"
HDCP_OFF="real_set_hdcp_mode conn=0x11 mode=0 cb_null=1 user_null=1"
untouched() {
  exit_ok "$1"
  check_mode_untouched "$1" normal 0x44
  check_mode_untouched "$1" extend 0x55
  check_mode_untouched "$1" sleep 0x66
  check_count "$1 normal requests" 2 "$REQUEST"
  check_count "$1 normal request result" 2 "ret_set_normal=9"
  check "$1" 0 "lvds-handshake-fix:"
  check_count "$1 hdcp mode" 0 "real_set_hdcp_mode"
}

SVC=/jci/system/svcjciblmsystem.so

run 0 "$SVC"; untouched "no shim"
run 1 /other/service.so; untouched "other process"

# Every failed response is reported as 1, from the first one on, in all three modes.
run 1 "$SVC"
exit_ok "system service"
for _spec in "normal 0x44 NormalModeResp" "extend 0x55 ExtendModeResp" "sleep 0x66 SleepModeResp"; do
  # shellcheck disable=SC2086
  set -- $_spec
  check_count "system service $1 status=0" 0 "service_cb mode=$1 conn=0x11 status=0 user=$2"
  check_count "system service $1 status=1" 3 "service_cb mode=$1 conn=0x11 status=1 user=$2"
  check "system service $1" 1 "syslog\[info\]: lvds-handshake-fix: hooked $3"
  check_count "system service $1 remaps" 2 "syslog\[info\]: lvds-handshake-fix: $3 status 0 -> 1"
  check "system service $1" 1 "unregistered_match mode=$1 match=0"
  check "system service $1" 1 "unregistered_match mode=$1 match=1"
done
check_count "system service normal requests" 2 "$REQUEST"
check_count "system service normal request result" 2 "ret_set_normal=9"
check_count "system service hdcp disable" 1 "$HDCP_OFF"

run 1 direct
exit_ok "no original"
check "no original" 1 'ret=-1'
check "no original" 1 'ret_set_normal=-1'
check "no original" 1 'syslog\[warn\]: lvds-handshake-fix: original LVDS_NormalModeResp_enable not found'
check "no original" 1 'syslog\[warn\]: lvds-handshake-fix: original LVDS_SetNormalMode not found'

run 1 direct /jci/lib/libjcilvds_client.so
exit_ok "late original"
check "late original" 1 'ret=-1'
check "late original" 1 'ret=7'
check "late original" 1 'ret_set_normal=-1'
check "late original" 1 'ret_set_normal=9'

run 1 idle
exit_ok "idle"
check "idle" 0 "lvds-handshake-fix:"

# In-memory /sys HDCP & GPIO 130 recovery tests.
run 1 recovery "$SVC"
exit_ok "recovery"
ALL=$OUT
phase() {  # phase <start marker> <end marker>: following checks see only this part
  OUT=$(echo "$ALL" | awk -v a="$1" -v b="$2" '$0 == b {f=0} $0 == a {f=1} f')
}
phase recovery_phase=silent_display recovery_marker=registered
check_count "silent display: key at registration" 1 "sysfs_hdcp_write val=disable"
check "silent display" 1 "syslog\[info\]: lvds-handshake-fix: disabled LVDS HDCP (lvds_hdcp_mode -> disable)"
phase recovery_marker=registered recovery_phase=hdcp_already_disabled
check "silent display" 0 "service_cb"
check_count "silent display: hdcp off" 1 "$HDCP_OFF"
CHECKS=$((CHECKS + 1))
echo "$OUT" | awk '/^real_set_hdcp_mode /{h=NR} /^real_set_normal_mode /{n=NR} END {exit (h && n && h < n) ? 0 : 1}' ||
  fail "(silent display): HDCP must be off before the normal mode request"

phase recovery_phase=hdcp_already_disabled recovery_phase=hdcp_reenabled
check "hdcp already disabled" 1 "$REQUEST"
check "hdcp already disabled" 1 "NormalModeResp status 0 -> 1"
check "hdcp already disabled" 0 "sysfs_hdcp_write"
check "hdcp already disabled" 0 "real_set_hdcp_mode"

phase recovery_phase=hdcp_reenabled recovery_phase=hdcp_reenabled_after_request
check "hdcp re-enabled" 1 "sysfs_hdcp_write val=disable"
check "hdcp re-enabled" 1 "$HDCP_OFF"

phase recovery_phase=hdcp_reenabled_after_request recovery_phase=real_success
check "hdcp re-enabled after request" 0 "$REQUEST"
check "hdcp re-enabled after request" 1 "sysfs_hdcp_write val=disable"
check "hdcp re-enabled after request" 1 "$HDCP_OFF"

phase recovery_phase=real_success recovery_phase=hdcp_write_fail
check "real success" 1 "service_cb mode=normal conn=0x11 status=1"
check "real success" 0 "sysfs_"
check "real success" 0 "status 0 -> 1"

phase recovery_phase=hdcp_write_fail recovery_phase=hdcp_read_fail
check "hdcp write fail" 1 "syslog\[warn\]: lvds-handshake-fix: failed to disable lvds_hdcp_mode (errno="
check "hdcp write fail" 1 "$HDCP_OFF"
check "hdcp write fail" 1 "$REQUEST"

phase recovery_phase=hdcp_read_fail recovery_phase=gpio_primary
check "hdcp read fail" 1 "syslog\[warn\]: lvds-handshake-fix: failed to read lvds_hdcp_mode (errno=2)"
check "hdcp read fail" 1 "$REQUEST"
OUT=$ALL

_r5=$(echo "$OUT" | awk '/recovery_phase=gpio_primary/{f=1} /recovery_phase=gpio_alt_already_exported/{f=0} f')
CHECKS=$((CHECKS + 1))
echo "$_r5" | grep -q "sysfs_gpio_export=" && fail "(gpio_primary): unexpected export"
CHECKS=$((CHECKS + 1))
echo "$_r5" | grep -q "sysfs_gpio_write path=LVDS Line Diagnostics/value val=0" || fail "(gpio_primary): missing primary clear"

_r6=$(echo "$OUT" | awk '/recovery_phase=gpio_alt_already_exported/{f=1} /recovery_phase=gpio_export_unexport/{f=0} f')
CHECKS=$((CHECKS + 1))
echo "$_r6" | grep -Eq "sysfs_gpio_export=|sysfs_gpio_unexport=" && fail "(gpio_alt_already_exported): unexpected export/unexport"
CHECKS=$((CHECKS + 1))
echo "$_r6" | grep -q "sysfs_gpio_write path=gpio130/value val=0" || fail "(gpio_alt_already_exported): missing gpio130 clear"

_r7=$(echo "$OUT" | awk '/recovery_phase=gpio_export_unexport/{f=1} /recovery_phase=gpio_export_ebusy/{f=0} f')
CHECKS=$((CHECKS + 1))
echo "$_r7" | grep -q "sysfs_gpio_export=130 mode=2" || fail "(gpio_export_unexport): missing export"
CHECKS=$((CHECKS + 1))
echo "$_r7" | grep -q "sysfs_gpio_write path=gpio130/value val=0" || fail "(gpio_export_unexport): missing gpio130 clear"
CHECKS=$((CHECKS + 1))
echo "$_r7" | grep -q "sysfs_gpio_unexport=130" || fail "(gpio_export_unexport): missing unexport"

_r8=$(echo "$OUT" | awk '/recovery_phase=gpio_export_ebusy/{f=1} /recovery_phase=gpio_eof_no_export/{f=0} f')
CHECKS=$((CHECKS + 1))
echo "$_r8" | grep -q "sysfs_gpio_export=130 mode=3" || fail "(gpio_export_ebusy): missing export attempt"
CHECKS=$((CHECKS + 1))
echo "$_r8" | grep -q "sysfs_gpio_unexport=" && fail "(gpio_export_ebusy): unexpected unexport after EBUSY"
CHECKS=$((CHECKS + 1))
echo "$_r8" | grep -q "sysfs_gpio_write path=gpio130/value val=0" || fail "(gpio_export_ebusy): missing gpio130 clear"

_r9=$(echo "$OUT" | awk '/recovery_phase=gpio_eof_no_export/{f=1} /recovery_phase=gpio_write_fail/{f=0} f')
CHECKS=$((CHECKS + 1))
echo "$_r9" | grep -q "sysfs_gpio_export=" && fail "(gpio_eof_no_export): unexpected export on EOF"

_r10=$(echo "$OUT" | awk '/recovery_phase=gpio_write_fail/{f=1} f')
_r10_n=$(echo "$_r10" | grep -c "syslog\[warn\]: lvds-handshake-fix: failed to clear LVDS Line Diagnostics pin (errno=")
CHECKS=$((CHECKS + 1))
[ "$_r10_n" = 1 ] || fail "(gpio_write_fail): expected 1 write failure warning with errno, got $_r10_n"

# A failed LVDS_SetHdcpMode is logged, retried with the next request or failed response and stops nothing.
EXTRA_ENV="TEST_HDCP_RC=-5"
run 1 "$SVC"
EXTRA_ENV=""
exit_ok "hdcp error"
check_count "hdcp error warning" 4 "syslog\[warn\]: lvds-handshake-fix: LVDS_SetHdcpMode(0) failed (rc=-5)"
check_count "hdcp error requests" 2 "$REQUEST"
check_count "hdcp error remaps" 2 "syslog\[info\]: lvds-handshake-fix: NormalModeResp status 0 -> 1"

# Missing LVDS_SetHdcpMode symbol degrades gracefully with a one-shot warning.
# shellcheck disable=SC2086
"$CC" $A -shared -fPIC -DCLIENT -DNO_HDCP_MODE -o "$R/jci/lib/libjcilvds_client.so" "$FIXTURE"
run 1 "$SVC"
exit_ok "missing hdcp"
check_count "missing hdcp calls" 0 "real_set_hdcp_mode"
check_count "missing hdcp warning" 1 "syslog\[warn\]: lvds-handshake-fix: LVDS_SetHdcpMode not found"
check_count "missing hdcp requests" 2 "$REQUEST"
check_count "missing hdcp remaps" 2 "syslog\[info\]: lvds-handshake-fix: NormalModeResp status 0 -> 1"

# The head unit's glibc: only libc, libdl and libpthread, no symbol newer than GLIBC_2.4.
_needed=$("$READELF" -d "$SHIM" | sed -n 's/.*(NEEDED).*\[\(.*\)\]/\1/p' | sort | tr '\n' ' ')
CHECKS=$((CHECKS + 1))
[ "$_needed" = "libc.so.6 libdl.so.2 libpthread.so.0 " ] || fail "(NEEDED): $_needed"
_new=$("$READELF" -V "$SHIM" | sed -n 's/.*Name: GLIBC_\([0-9.]*\).*/\1/p' | sort -t. -k1,1n -k2,2n | tail -1)
CHECKS=$((CHECKS + 1))
case "$_new" in 2.4|2.[0-3]|2.[0-3].*) ;; *) fail "(glibc): needs GLIBC_$_new";; esac

echo "lvds-handshake-fix shim: $CHECKS checks, $FAILS failed"
[ "$FAILS" = 0 ]
