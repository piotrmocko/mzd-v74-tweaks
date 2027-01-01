#!/bin/sh
# Start bridge, then the separate styled menu. Uses the confirmed test-6 path.
set -u
umask 077
SELF=$(readlink -f "$0") || exit 1
HERE=$(dirname "$SELF")
# Release the firmware USB invocation; all three standard streams are detached.
if [ "${1:-}" != --session ]; then
  sh "$SELF" --session </dev/null >/dev/null 2>&1 &
  exit 0
fi

# Finish an update that Exit did not apply or a power cut interrupted. lib/ may be missing here.
if [ -f "$HERE/update/ready" ] && [ ! -e /tmp/mzd-installer-session ]; then
  update_helper=$(mktemp /tmp/mzd-update-apply.XXXXXX) && cp "$HERE/update/apply.sh" "$update_helper" && sh "$update_helper" "$HERE"
  update_code=$?
  rm -f "$update_helper"
  case "$update_code" in 0) exec sh "$HERE/autorun.sh" --session ;; 3) exit 0 ;; esac
fi

. "$HERE/lib/defines.sh" || exit 1
. "$HERE/lib/version.sh" || exit 1
MZD_INSTALLER_VERSION=$(mzd_installer_version "$HERE"); export MZD_INSTALLER_VERSION
STATE=$(mktemp -d /tmp/cmu-installer.XXXXXX) || exit 1
INSTALLER_STATE=$STATE; export INSTALLER_STATE
. "$HERE/lib/session.sh" || exit 1
mzd_session_claim; session_code=$?
if [ "$session_code" != 0 ]; then
  rmdir "$STATE" 2>/dev/null || :
  [ "$session_code" = 2 ] && exit 0
  printf 'Installer session is starting or closing; retry shortly.\n' >&2;exit 1
fi
trap 'mzd_session_release' 0

# Car local time for the folder name and file dates (development/CMU-time.md).
# Asked once here; workers inherit MZD_DATETIME_ASKED=1 (and the offset) and never ask.
. "$HERE/lib/datetime.sh" || exit 1
mzd_datetime_snapshot
LOG_DIR="$HERE/installer-logs/$(mzd_datetime_name)-$$"
# The uptime stamps below (00:03:48 ...) are tied to the real time by this line.
mzd_datetime_start > "$STATE/launcher.log"
INSTALLER_LOG=$STATE; export INSTALLER_LOG
MZD_LOG_LEVEL=debug
HTTP_PID=''; OPERA_PID=''; ACTIVE=0
checkpoint() { printf '%s %s\n' "$(date +%H:%M:%S)" "$*" >> "$STATE/launcher.log"; }
save_logs() {
  [ "$MZD_LOG_LEVEL" != off ] || return 0
  [ -d "$LOG_DIR" ] || return 0
  for name in launcher.log http.log opera.log native.log ui.log; do
    [ ! -f "$STATE/$name" ] || cp "$STATE/$name" "$LOG_DIR/$name" 2>/dev/null || :
  done
  # Our own logs only: the whole folder may get the current date.
  mzd_datetime_touch -r "$LOG_DIR" 2>/dev/null || :
  sync
}
native_surface() {
  /usr/bin/dbus-send --address=unix:path=/tmp/dbus_hmi_socket --type=method_call --print-reply --reply-timeout=2000 --dest=com.jci.nativeguictrl /com/jci/nativeguictrl com.jci.nativeguictrl.SetRequiredSurfaces "string:$1" int16:0
}
finish() {
  code=$?; trap - 0
  : > "$STATE/ui-closing"
  # Normal Exit first returns keyboard focus through the native JS plugin.
  # The direct D-Bus API is the additional, vehicle-confirmed visibility path.
  if [ "$ACTIVE" = 1 ]; then native_surface 9 >> "$STATE/native.log" 2>&1 || checkpoint 'Primary fallback request failed'; fi
  if [ -n "$OPERA_PID" ]; then kill "$OPERA_PID" 2>/dev/null || :; wait "$OPERA_PID" 2>/dev/null || :; fi
  # A progress-enabled export is detached from the short bridge request. If the
  # browser disappears, let that export finish before changing USB mount state.
  for job in "$STATE"/job.*; do
    [ -d "$job" ] || continue
    for pid_file in pid worker.pid; do
      [ ! -f "$job/done" ] || break
      pid=$(cat "$job/$pid_file" 2>/dev/null)
      case "$pid" in ''|*[!0-9]*) continue ;; esac
      while kill -0 "$pid" 2>/dev/null && [ ! -f "$job/done" ]; do
        tr '\000' ' ' < "/proc/$pid/cmdline" 2>/dev/null | grep -Fq "$HERE/" || break
        sleep 1
      done
    done
  done
  # The bridge completes an already-running worker before it exits. Do not
  # terminate an install worker just because the browser has disappeared.
  if [ -n "$HTTP_PID" ]; then
    kill "$HTTP_PID" 2>/dev/null || :
    wait "$HTTP_PID" 2>/dev/null || :
  fi
  update_reopen=false
  if [ "$code" = 0 ]; then
    # The System check has shown this failure.
    rm -f "$HERE/update/failed" 2>/dev/null
    # An unfinished update is retried at startup only. Here it would reopen the installer after every Exit.
    if [ -f "$HERE/update/ready" ] && ! mzd_update_unfinished "$HERE"; then
      if cp "$HERE/update/apply.sh" "$STATE/update-apply.sh" && sh "$STATE/update-apply.sh" "$HERE"; then
        checkpoint 'Installer update applied'
      else checkpoint 'Installer update was not applied; see update/apply.log'; fi
      # An update that still waits must not reopen the installer after every Exit.
      [ -f "$HERE/update/ready" ] || update_reopen=true
    fi
  fi
  checkpoint "Installer closed; exit=$code"; save_logs
  # Flush even when USB logging is disabled; leave the stick writable.
  if ! sync; then
    code=1
    checkpoint "ERROR: Could not flush filesystem writes."; save_logs
  fi
  if command -v mzd_session_release >/dev/null 2>&1; then mzd_session_release || code=1; fi
  if [ "$code" = 0 ] && [ -f "$STATE/ui-restart" ]; then
    # All workers, services owned by the launcher and storage cleanup are done.
    . "$HERE/lib/restart.sh" && mzd_launcher_restart "$code" || code=1
  elif [ "$code" = 0 ] && [ "$update_reopen" = true ]; then
    sh "$HERE/autorun.sh"
  fi
  exit "$code"
}
fail() {
  checkpoint "ERROR: $*"; save_logs
  printf 'ERROR: %s\nLogs: installer-logs on USB.\n' "$*" >&2
  exit 1
}
trap finish 0
trap 'exit 130' INT
trap 'exit 143' TERM
. "$HERE/lib/logging.sh" && mzd_logging_config || fail 'Invalid installer.conf; expected logging=normal, debug or off.'
MP=$HERE
while [ "$MP" != / ]; do
  MODE=$(awk -v p="$MP" '$2==p {print $4; exit}' /proc/mounts)
  [ -z "$MODE" ] || break
  MP=$(dirname "$MP")
done
[ "$MP" != / ] || fail 'Cannot identify USB mount.'
case ",$MODE," in *,ro,*) mount -o rw,remount "$MP" || fail 'Cannot write USB logs.' ;; esac
if [ "$MZD_LOG_LEVEL" != off ]; then
  mkdir -p "$LOG_DIR" || fail 'Cannot create USB logs.'
fi
checkpoint "Installer version: $MZD_INSTALLER_VERSION"
checkpoint "USB logging: $MZD_LOG_LEVEL"
# Delay the whole installer startup, before transport or Secondary Opera starts.
checkpoint 'Waiting 3 seconds before starting installer'
sleep 3
# The styled UI owns the startup notice and Exit. Never block on jci-dialog.
export XDG_RUNTIME_DIR=/tmp
export WAYLAND_DISPLAY=${WAYLAND_DISPLAY:-wayland-0}
export WAYLAND_IVI_SURFACE_ID=2
export OPERA_DIR=/jci/opera/opera_dir
export OPERA_FONTS=/jci/fonts/CHN
export FREETYPE_FONT_SET=YES
export JCI_HMI_BUS=unix:path=/tmp/dbus_hmi_socket
export JCI_SERVICE_BUS=unix:path=/tmp/dbus_service_socket
export DBUS_SESSION_BUS_ADDRESS=$JCI_HMI_BUS
export DBUS_STARTER_ADDRESS=$JCI_HMI_BUS
export DBUS_SYSTEM_BUS_ADDRESS=$JCI_SERVICE_BUS
export LD_LIBRARY_PATH="/jci/lib:/jci/opera/3rdpartylibs/freetype:/usr/lib/imx-mm/audio-codec:/usr/lib/imx-mm/parser:/data_persist/dev/lib:${LD_LIBRARY_PATH:-}"
[ -S "$XDG_RUNTIME_DIR/$WAYLAND_DISPLAY" ] || fail 'CMU Wayland socket is missing.'
[ -x /usr/bin/dbus-send ] || fail 'Native surface activation is unavailable.'
[ -d /jci/opera/opera_home ] || fail 'Original Opera profile is missing.'
cp -R /jci/opera/opera_home "$STATE/opera-home" || fail 'Cannot create private RAM profile.'
export OPERA_HOME="$STATE/opera-home/"
cd "$HERE" || exit 1
. "$HERE/lib/transport.sh" || fail 'Transport startup helper is missing.'
mzd_transport_start || fail 'Shell transport did not start. See http.log in installer-logs.'
checkpoint "Transport backend: $TRANSPORT_BACKEND"
PORT=$(sed -n '1p' "$STATE/ready"); TOKEN=$(sed -n '2p' "$STATE/ready")
case "$PORT" in ''|*[!0-9]*) fail 'Invalid adapter port.' ;; esac
case "$TOKEN" in ''|*[!0-9a-f]*) fail 'Invalid adapter token.' ;; esac
mkdir "$STATE/ui" || exit 1
cp "$HERE/ui/style.css" "$HERE/ui/app.js" "$STATE/ui/" || fail 'Cannot copy menu assets.'
sed -e "s|@INSTALLER_VERSION@|$MZD_INSTALLER_VERSION|g" -e "s|@ORIGIN@|http://127.0.0.1:$PORT|g" -e "s|@TOKEN@|$TOKEN|g" "$HERE/ui/index-template.html" > "$STATE/ui/index.html" || fail 'Cannot prepare menu.'
checkpoint 'Launching Secondary Opera'
(
  cd /jci/opera || exit 1
  exec /jci/opera/opera --secondary --noWatchdogs -u "file://localhost$STATE/ui/index.html"
) > "$STATE/opera.log" 2>&1 &
OPERA_PID=$!; ACTIVE=1; ACTIVATED=0; SECONDS_WAITED=0
while [ ! -f "$STATE/ui-close" ]; do
  kill -0 "$OPERA_PID" 2>/dev/null || fail 'Secondary Opera exited. Any active worker will be allowed to finish.'
  if [ -f "$STATE/usb-root" ]; then
    NEW_ROOT=$(cat "$STATE/usb-root")
    if [ "$NEW_ROOT" != "$HERE" ]; then
      case "$NEW_ROOT" in /tmp/mnt/sd[a-z][0-9]*|/mnt/sd[a-z][0-9]*)
        if [ -f "$NEW_ROOT/installer.sh" ]; then
          mount -o rw,remount "$NEW_ROOT" >> "$STATE/native.log" 2>&1 || checkpoint 'Replug: USB remount failed'
          HERE=$NEW_ROOT;LOG_DIR="$HERE/installer-logs/${LOG_DIR##*/}"
          [ "$MZD_LOG_LEVEL" = off ] || mkdir -p "$LOG_DIR"
          checkpoint 'Replug: USB source location refreshed'
        fi ;;
      esac
    fi
  fi
  mzd_transport_alive || fail 'Shell transport stopped.'
  if [ "$ACTIVATED" = 0 ]; then
    if [ -f "$STATE/ui-ready" ]; then
      # Numeric 10 is SECONDARY in the original native controller. This exact
      # extra call made the display sweep's TEST 6 visible and interactive.
      native_surface 10 >> "$STATE/native.log" 2>&1 || fail 'Secondary visibility request failed.'
      ACTIVATED=1; checkpoint 'Secondary visibility requested through direct D-Bus'
    elif [ "$SECONDS_WAITED" -ge 30 ]; then fail 'Menu did not report ready within 30 seconds.'; fi
  fi
  if [ -f "$STATE/ui-refocus-ready" ]; then
    rm -f "$STATE/ui-refocus-ready"
    if native_surface 10 >> "$STATE/native.log" 2>&1; then checkpoint 'Replug: Secondary visibility requested';
    else checkpoint 'Replug: Secondary visibility request failed'; fi
  fi
  if [ "$MZD_LOG_LEVEL" = debug ] && [ "$((SECONDS_WAITED % 30))" = 0 ]; then save_logs; fi
  sleep 1; SECONDS_WAITED=$((SECONDS_WAITED + 1))
done
checkpoint 'Menu requested Exit'
exit 0
