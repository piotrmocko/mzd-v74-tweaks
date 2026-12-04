#!/bin/sh
# Mazda 2 (DJ/DL) compatibility check for mzd-v74-tweaks.
# READ-ONLY: it changes nothing on the head unit. It only reads files and
# settings, writes a report to the USB drive and shows a summary on screen.
#
# Output on the USB drive:
#   logs/mazda2-check.log                 full report
#   mazda2-originals/<version>/           copies of the head unit's GUI files that
#                                         differ from the files the tweaks were made
#                                         for (send these if you need a port)

TITLE="Mazda 2 Compatibility Check"

# MZD2_ROOT is only for testing on a PC; it is empty on the car.
R="${MZD2_ROOT:-}"

hwclock --hctosys 2>/dev/null

SELF=$(readlink -f "$0")
SELF_NAME=$(basename "$SELF")
MYDIR=$(dirname "$SELF")

# Make the USB drive writable: find its mount point (also works from a subfolder).
MP="$MYDIR"
while [ "$MP" != "/" ] && ! grep -q " $MP " /proc/mounts; do MP=$(dirname "$MP"); done
[ -z "$R" ] && mount -o rw,remount "$MP"

mkdir -p "${MYDIR}/logs"
LOG_FILE="${SELF_NAME%.sh}.log"
LOG="${MYDIR}/logs/${LOG_FILE}"

exec > "$LOG" 2>&1
echo "=== ${TITLE} start ==="
date

md5_of() { md5sum "$1" 2>/dev/null | cut -d' ' -f1; }
md5_from() { cut -c1-32 "$1" 2>/dev/null; }

DIALOG="${R}/jci/tools/jci-dialog"
dialog_kill() { killall -q jci-dialog 2>/dev/null; }

info() {
  dialog_kill
  "$DIALOG" --info --title="$TITLE" --text="$1" --no-cancel &
}

confirm() {
  dialog_kill
  "$DIALOG" --info --title="$TITLE" --text="$1" --no-cancel
}

# --- Integrity of this script ---
_want=$(md5_from "${SELF}.md5")
if [ -z "$_want" ] || [ "$_want" != "$(md5_of "$SELF")" ]
then
  echo "ERROR: md5 of ${SELF_NAME} does not match ${SELF_NAME}.md5"
  sync
  confirm "The script on the USB drive is damaged (md5).\nNOTHING was changed.\nCopy it again."
  exit 1
fi
echo "md5 OK   ${SELF_NAME}"

info "Checking this car...\nNothing will be changed.\nPlease wait about 30 seconds."

# ----------------------------------------------------------------------
# 1. Firmware version and region
# ----------------------------------------------------------------------
VINI="${R}/jci/version.ini"
echo "--- version.ini"
grep -E '^JCI_SW_(VER|VER_PATCH|FLAVOR)=' "$VINI"
CMU_VER=$(grep '^JCI_SW_VER=' "$VINI" | grep -oE '[0-9]+\.[0-9]+\.[0-9]+' | head -n1)
FLAVOR=$(grep '^JCI_SW_FLAVOR=' "$VINI" | sed 's/^JCI_SW_FLAVOR="\(.*\)".*$/\1/')
PATCH=$(grep '^JCI_SW_VER_PATCH=' "$VINI" | sed 's/^.*\"\([^\"]*\)\"$/\1/')
echo "CMU version: ${CMU_VER}${PATCH} flavor: ${FLAVOR}"

if [ "$CMU_VER" = "74.00.324" ]
then
  VER_LINE="Firmware: ${CMU_VER}${PATCH} ${FLAVOR} - OK"
  VER_OK=1
else
  VER_LINE="Firmware: ${CMU_VER}${PATCH} ${FLAVOR} - NOT 74.00.324\nUpdate the firmware first (only touchscreen works on v70+)."
  VER_OK=0
fi

# ----------------------------------------------------------------------
# 2. HUD type (same method as android-auto.sh)
# ----------------------------------------------------------------------
BUS_SVC="unix:path=/tmp/dbus_service_socket"
BUS_HMI="unix:path=/tmp/dbus_hmi_socket"
TRIES=3
RETRY_SLEEP=${RETRY_SLEEP:-2}

vbs_get()
{
  _t=$1
  _n=0
  command -v dbus-send >/dev/null 2>&1 || return 1
  while [ ${_n} -lt ${TRIES} ]
  do
    for _bus in "${BUS_SVC}" "${BUS_HMI}"
    do
      _reply=$(dbus-send --address="${_bus}" --print-reply --reply-timeout=2000 \
        --dest=com.jci.vbs.settings /com/jci/vbs/settings \
        com.jci.vbs.settings.GetCMUControlReq byte:${_t} uint32:0 2>&1)
      echo "type ${_t}: ${_bus}: $(echo "${_reply}" | tr '\n' ' ')" >&2
      _v=$(echo "${_reply}" | awk '$1=="byte"{print $2; exit}')
      if [ -n "${_v}" ] && [ "${_v}" != "255" ]
      then
        echo "${_v}"
        return 0
      fi
    done
    _n=$((_n + 1))
    [ ${_n} -lt ${TRIES} ] && sleep ${RETRY_SLEEP}
  done
  return 1
}

echo "--- HUD"
HUD_EQUIP=$(vbs_get 13)
HUD_TYPE=""
[ "${HUD_EQUIP}" = "1" ] && HUD_TYPE=$(vbs_get 26)
echo "HUD equip='${HUD_EQUIP}' type='${HUD_TYPE}'"
case "${HUD_EQUIP}:${HUD_TYPE}" in
  1:0) HUD_LINE="HUD: Combiner (mono) - street names NOT possible" ;;
  1:1) HUD_LINE="HUD: Combiner (color) - street names NOT possible" ;;
  1:2) HUD_LINE="HUD: Windshield color - street names possible" ;;
  0:*) HUD_LINE="HUD: none" ;;
  *)   HUD_LINE="HUD: could not be read" ;;
esac

# ----------------------------------------------------------------------
# 3. Files the tweaks replace: are they the known originals?
# ----------------------------------------------------------------------
ORIG_DIR="${MYDIR}/mazda2-originals/${CMU_VER}${PATCH}-${FLAVOR}"
rm -rf "$ORIG_DIR"

# check_js <label> <head unit path> <name in jci-org/jci-mods>
# Prints one summary word: original / installed / DIFFERENT / missing
check_js() {
  _p="${R}$2"
  _org=$(md5_from "${MYDIR}/jci-org/$3.org.md5")
  _mod=$(md5_from "${MYDIR}/jci-mods/$3.md5")
  _cur=$(md5_of "$_p")
  echo "$1: $2 = ${_cur:-missing} (original ${_org}, tweak ${_mod})" >&2
  if [ -z "$_cur" ]
  then
    echo "missing"
  elif [ "$_cur" = "$_org" ]
  then
    echo "original"
  elif [ "$_cur" = "$_mod" ]
  then
    echo "installed"
  else
    mkdir -p "$ORIG_DIR" && cp "$_p" "${ORIG_DIR}/$3" && md5sum "${ORIG_DIR}/$3" >&2
    echo "DIFFERENT"
  fi
}

# check_bin <label> <head unit path> <expected md5>
check_bin() {
  _cur=$(md5_of "${R}$2")
  echo "$1: $2 = ${_cur:-missing} (expected $3)" >&2
  if [ -z "$_cur" ]; then echo "missing"
  elif [ "$_cur" = "$3" ]; then echo "original"
  else echo "DIFFERENT"
  fi
}

echo "--- files"
S_DISC=$(check_js "No More Disclaimer" /jci/gui/apps/system/js/systemApp.js systemApp.js)
S_BAR=$(check_js "Bar values" /jci/gui/apps/ecoenergy/controls/FuelConsumption/js/FuelConsumptionCtrl.js FuelConsumptionCtrl.js)
S_END=$(check_js "Fuel ending screen" /jci/gui/apps/ecoenergy/js/ecoenergyApp.js ecoenergyApp.js)
# Same values as in fuel-consumption.sh
S_ECO=$(check_bin "Fuel module" /jci/mmui/uia/libjciuiaecoenergy.so ac44a5f1bbcbe32d83d4076e6e6f4562)
S_MMUI=$(check_bin "MMUI" /jci/mmui/svcjcimmui.so 3b63fa37aa2ae4989c1febaa18c1f292)
if [ -f "${R}/jci/scripts/set_lvds_speed_restriction_config.sh" ]; then S_TOUCH="available"; else S_TOUCH="missing"; fi
echo "touchscreen script: ${S_TOUCH}"

verdict() {
  case "$1" in
    original)  echo "can install" ;;
    installed) echo "already installed" ;;
    DIFFERENT) echo "NOT compatible (file differs)" ;;
    *)         echo "NOT possible ($1)" ;;
  esac
}

if [ "$S_ECO" = "original" ] && [ "$S_MMUI" = "original" ]; then S_DATA="original"
elif [ "$S_ECO" = "missing" ] || [ "$S_MMUI" = "missing" ]; then S_DATA="missing"
else S_DATA="DIFFERENT"; fi

if [ "$VER_OK" = "1" ]
then
  R_DISC=$(verdict "$S_DISC")
  R_BAR=$(verdict "$S_BAR")
  R_END=$(verdict "$S_END")
  R_DATA=$(verdict "$S_DATA")
else
  R_DISC="needs 74.00.324"; R_BAR="needs 74.00.324"; R_END="needs 74.00.324"; R_DATA="needs 74.00.324"
fi
if [ "$S_TOUCH" = "available" ]; then R_TOUCH="can install"; else R_TOUCH="NOT possible"; fi

# USB free space for backup-jci.sh (needs ~170 MB)
FREE_KB=$(df -k "$MYDIR" 2>/dev/null | awk 'NR==2{print $4}')
if [ -n "$FREE_KB" ] && [ "$FREE_KB" -ge 174080 ]; then R_BACKUP="OK (${FREE_KB} KB free)"
else R_BACKUP="USB needs 170 MB free (${FREE_KB:-?} KB)"; fi

PAGE1="(1/2)\n${VER_LINE}\n${HUD_LINE}\n\
Backup JCI: ${R_BACKUP}\n\
Touchscreen: ${R_TOUCH}"
PAGE2="(2/2)\nNo More Disclaimer: ${R_DISC}\n\
Fuel bar values: ${R_BAR}\n\
Fuel ending screen: ${R_END}\n\
Fuel ending data: ${R_DATA}"
[ -d "$ORIG_DIR" ] && PAGE2="${PAGE2}\nDiffering files copied to\nmazda2-originals/ on the USB."

echo "--- summary"
printf '%b\n%b\n' "$PAGE1" "$PAGE2"
echo "=== ${TITLE} complete, nothing was changed ==="
sync
confirm "$PAGE1"
confirm "${PAGE2}\nNOTHING was changed."
exit 0
