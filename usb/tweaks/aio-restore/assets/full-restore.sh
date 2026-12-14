#!/bin/sh
# Adapted from Trevelopment/MZD-AIO app/files/tweaks/00___fullRestore.sh
# (commit 409c724ed860497b2a34f9367cb4a019287846ea, GPL-3.0).
#
# Fallback CSS and PNG assets under assets/config_org/ are sourced from stock
# Mazda Connect firmware 74.00.324A EU (cmu150_EU).
#
# Adaptations for MZD Installer on firmware 74.00.324:
# - POSIX sh / BusyBox 1.19.2 compatibility (no bashisms, no basename --).
# - No jci-dialog, sleep-to-reboot, or reboot calls (installer owns UI/restart).
# - No mount/watchdog mutations inside this script (run.sh manages locks, mounts,
#   and watchdog via mzd_system_* helpers and restores them on exit).
# - Skips v70_integrity_check (never replaces 74.00.324 files with v70 backups).
# - Routes org_files/ and backups into $MYDIR ($MZD_REPORT) instead of USB tweak dir.
# - Protects /jci/scripts/stage_wifi.sh (restores .org if present, otherwise strips
#   only known AIO entries instead of overwriting with "#!/bin/sh").
# - Fixes upstream StatusBarCtrl.js and diagApp.js path typos.
# - Guards config_org fallback copies so verified 74.00.324 stock files are preserved.
set -u

MYDIR=${MYDIR:-/tmp/mzd-aio-restore}
ASSETS_DIR=${ASSETS_DIR:-.}
USER_COLOR_DIR=${USER_COLOR_DIR:-}
STAGE_WIFI=${STAGE_WIFI:-/jci/scripts/stage_wifi.sh}
NEW_BKUP_DIR=${NEW_BKUP_DIR:-/tmp/mnt/resources/dev/org_files}
DEL_BAKUPS=${DEL_BAKUPS:-0}
OEM_CATALOG=${OEM_CATALOG:-}
CAMERA_CATALOG=${CAMERA_CATALOG:-}

RESTORE_ERRORS=0
RESTORED_COUNT=0

log_message() {
  printf '%s\n' "$*"
}

show_message() {
  msg=$(printf '%s' "$*" | tr '\n' ' ')
  log_message "$msg"
  if [ -n "${MZD_PROGRESS_FILE:-}" ]; then
    printf '0\n0\n%s\n' "$msg" > "${MZD_PROGRESS_FILE}.tmp.$$" &&
      mv "${MZD_PROGRESS_FILE}.tmp.$$" "$MZD_PROGRESS_FILE" || :
  fi
}

mkdir -p "${MYDIR}/org_files" || exit 1

archive_org_backup() {
  src_bak=$1
  orig_name=${src_bak##*/}
  dest_bak="${MYDIR}/org_files/${orig_name}"
  if [ -e "${dest_bak}" ] && ! cmp -s "${src_bak}" "${dest_bak}"; then
    idx=1
    while [ -e "${MYDIR}/org_files/${orig_name}.${idx}" ]; do
      idx=$((idx + 1))
    done
    dest_bak="${MYDIR}/org_files/${orig_name}.${idx}"
  fi
  if [ ! -e "${dest_bak}" ]; then
    cp "${src_bak}" "${dest_bak}" && cmp -s "${src_bak}" "${dest_bak}" || {
      log_message "ERROR: Failed to archive ${src_bak} to ${dest_bak}"
      return 1
    }
  fi
  return 0
}

restore_full() {
  FILE=$1
  BACKUP_FILE="${FILE}.org"
  FILENAME=${FILE##*/}
  if [ -e "${BACKUP_FILE}" ] && [ ! -L "${BACKUP_FILE}" ]; then
    if [ -s "${BACKUP_FILE}" ]; then
      archive_org_backup "${BACKUP_FILE}" || {
        RESTORE_ERRORS=$((RESTORE_ERRORS + 1))
        return 1
      }
      if cp -a "${BACKUP_FILE}" "${FILE}" && cmp -s "${BACKUP_FILE}" "${FILE}"; then
        log_message "***+++ Restored ${FILENAME} From ${BACKUP_FILE} +++***"
        RESTORED_COUNT=$((RESTORED_COUNT + 1))
      else
        log_message "ERROR: Failed to restore ${FILE} from ${BACKUP_FILE}"
        RESTORE_ERRORS=$((RESTORE_ERRORS + 1))
        return 1
      fi
      if [ "${DEL_BAKUPS}" -eq 1 ]; then
        if rm -f "${BACKUP_FILE}" && [ ! -e "${BACKUP_FILE}" ]; then
          log_message "***===--- Deleted backup: ${FILENAME}.org ---===***"
        else
          log_message "ERROR: Failed to delete backup ${BACKUP_FILE}"
          RESTORE_ERRORS=$((RESTORE_ERRORS + 1))
          return 1
        fi
      fi
      return 0
    else
      log_message "!!!+++ WARNING: BACKUP FILE ${BACKUP_FILE} WAS BLANK; SKIPPING +++!!!"
      return 1
    fi
  else
    BACKUP_FILE="${NEW_BKUP_DIR}/${FILENAME}.org"
    if [ -s "${BACKUP_FILE}" ] && [ ! -L "${BACKUP_FILE}" ]; then
      archive_org_backup "${BACKUP_FILE}" || {
        RESTORE_ERRORS=$((RESTORE_ERRORS + 1))
        return 1
      }
      if cp -a "${BACKUP_FILE}" "${FILE}" && cmp -s "${BACKUP_FILE}" "${FILE}"; then
        log_message "+++*** Restored ${FILENAME} From Backup ${BACKUP_FILE} ***+++"
        RESTORED_COUNT=$((RESTORED_COUNT + 1))
      else
        log_message "ERROR: Failed to restore ${FILE} from ${BACKUP_FILE}"
        RESTORE_ERRORS=$((RESTORE_ERRORS + 1))
        return 1
      fi
      if [ "${DEL_BAKUPS}" -eq 1 ]; then
        if rm -f "${BACKUP_FILE}" && [ ! -e "${BACKUP_FILE}" ]; then
          log_message "***===--- Deleted secondary backup: ${FILENAME}.org ---===***"
        else
          log_message "ERROR: Failed to delete backup ${BACKUP_FILE}"
          RESTORE_ERRORS=$((RESTORE_ERRORS + 1))
          return 1
        fi
      fi
      return 0
    fi
    return 1
  fi
}

is_stock_74_file() {
  target_file=$1
  [ -f "$target_file" ] && [ ! -L "$target_file" ] || return 1
  cur_md5=$(md5sum "$target_file" 2>/dev/null | cut -d' ' -f1)
  case "$cur_md5" in
    ''|*[!0-9a-f]*) return 1 ;;
  esac
  [ "${#cur_md5}" = 32 ] || return 1
  tab=$(printf '\t')
  if [ -n "${OEM_CATALOG}" ] && [ -r "${OEM_CATALOG}" ]; then
    if awk -F "$tab" -v p="$target_file" -v h="$cur_md5" '
      /^#/ || /^$/ { next }
      $1 == "74.00.324" && $2 == p && $3 == h { found = 1; exit 0 }
      END { exit !found }
    ' "${OEM_CATALOG}"; then
      return 0
    fi
  fi
  case "$target_file" in
    /jci/nativegui/images/SafetyText_*.png)
      if [ -n "${CAMERA_CATALOG}" ] && [ -r "${CAMERA_CATALOG}" ]; then
        base_name=${target_file##*/}
        if awk -F "$tab" -v n="$base_name" -v h="$cur_md5" '
          /^#/ || /^$/ { next }
          $1 == n && $2 == h { found = 1; exit 0 }
          END { exit !found }
        ' "${CAMERA_CATALOG}"; then
          return 0
        fi
      fi
      ;;
  esac
  return 1
}

copy_fallback_file() {
  src_file=$1
  dst_file=$2
  [ -f "$src_file" ] || return 0
  dst_dir=${dst_file%/*}
  [ -d "$dst_dir" ] || return 0
  if is_stock_74_file "$dst_file"; then
    log_message "=== Preserved verified 74.00.324 stock file: ${dst_file} ==="
    return 0
  fi
  if [ -f "$dst_file" ] && cmp -s "$src_file" "$dst_file"; then
    return 0
  fi
  cp -a "$src_file" "$dst_file" && cmp -s "$src_file" "$dst_file" || {
    log_message "ERROR: Failed to copy fallback ${src_file} to ${dst_file}"
    RESTORE_ERRORS=$((RESTORE_ERRORS + 1))
    return 1
  }
  return 0
}

clean_stage_wifi() {
  if [ -e "${STAGE_WIFI}.org" ] && [ ! -L "${STAGE_WIFI}.org" ]; then
    if restore_full "${STAGE_WIFI}"; then
      chmod 755 "${STAGE_WIFI}" || :
    fi
  elif [ -f "${STAGE_WIFI}" ] && [ ! -L "${STAGE_WIFI}" ]; then
    cp "${STAGE_WIFI}" "${MYDIR}/stage_wifi.sh.before" &&
      cmp -s "${STAGE_WIFI}" "${MYDIR}/stage_wifi.sh.before" || {
      log_message "ERROR: Failed to archive ${STAGE_WIFI}"
      RESTORE_ERRORS=$((RESTORE_ERRORS + 1))
      return 1
    }
    sw_tmp="${MYDIR}/stage_wifi.sh.filtered"
    awk '
      /^### find swap file/ { in_swap = 1; next }
      in_swap && /^done$/ { in_swap = 0; next }
      in_swap { next }
      /^### Castscreen/ || /^### MZD Meter/ || /^### Terminal/ || /^### Video/ ||
      /^### Speedometer/ || /^### Android Auto/ || /^### AIO/ || /^### CASDK/ { next }
      /websocketd/ || /headunit-wrapper/ || /check-usb\.sh/ || /mirroring\.sh/ ||
      /cs_receiver/ || /mzd-casdk\.start/ || /mzdmonitor\.sh/ ||
      /app\.terminal\/terminal\.sh/ || /--port=9998/ || /_videoplayer/ ||
      /_speedometer/ || /_aiotweaks/ || index($0, "/tmp/mnt/resources/aio/") { next }
      { print }
    ' "${STAGE_WIFI}" > "$sw_tmp" || {
      log_message "ERROR: Failed to filter AIO lines from ${STAGE_WIFI}"
      RESTORE_ERRORS=$((RESTORE_ERRORS + 1))
      return 1
    }
    if ! cmp -s "$sw_tmp" "${STAGE_WIFI}"; then
      sw_stage="${STAGE_WIFI}.mzd-tmp.$$"
      cp -a "${STAGE_WIFI}" "$sw_stage" && cat "$sw_tmp" > "$sw_stage" &&
        cmp -s "$sw_tmp" "$sw_stage" && mv -f "$sw_stage" "${STAGE_WIFI}" &&
        cmp -s "$sw_tmp" "${STAGE_WIFI}" || {
        rm -f "$sw_stage"
        log_message "ERROR: Failed to update ${STAGE_WIFI}"
        RESTORE_ERRORS=$((RESTORE_ERRORS + 1))
        return 1
      }
      log_message "=== Removed AIO entries from ${STAGE_WIFI} (stock lines preserved) ==="
    fi
    rm -f "$sw_tmp"
  fi
  rm -f "${STAGE_WIFI}.org2" "${STAGE_WIFI}.org3" "${STAGE_WIFI}.AA" \
    "${STAGE_WIFI}.bak" "${STAGE_WIFI}.bak1" "${STAGE_WIFI}.bak2" "${STAGE_WIFI}.old"
}

log_message "*************************************************************************"
log_message "********************* BEGIN FULL SYSTEM RESTORE *************************"
log_message "*************************************************************************"
show_message "BEGIN FULL SYSTEM RESTORE..."

log_message "=======************ ENABLE TOUCHSCREEN RESTRICTION ... ***********======="
if [ -x /jci/scripts/set_lvds_speed_restriction_config.sh ]; then
  /jci/scripts/set_lvds_speed_restriction_config.sh enable ||
    log_message "WARNING: set_lvds_speed_restriction_config.sh enable returned $?"
fi
if [ -x /jci/scripts/set_speed_restriction_config.sh ]; then
  /jci/scripts/set_speed_restriction_config.sh enable ||
    log_message "WARNING: set_speed_restriction_config.sh enable returned $?"
fi

if [ -e /jci/nng/jci-linux_imx6_volans-release.org ]; then
  if restore_full /jci/nng/jci-linux_imx6_volans-release; then
    log_message "========*********      REMOVING SPEEDCAM PATCH ...    ***********========"
    log_message "=======********  jci-linux_imx6_volans-release RESTORED   *********======"
    chmod 755 /jci/nng/jci-linux_imx6_volans-release || :
  fi
fi
if restore_full /jci/nng/data.zip; then
  log_message "=============************  data.zip RESTORED   *************============="
  chmod 755 /jci/nng/data.zip || :
fi
rm -f /jci/nng/2
if [ -e /mnt/sd_nav/content/speedcam/speedcam.txt ] || [ -e /mnt/sd_nav/content/speedcam/speedcam.spdb ]; then
  log_message "===*** Remove speedcam.txt and speedcam.spdb from SD card to complete uninstallation of speedcam patch ***==="
fi

if restore_full /jci/gui/apps/system/js/systemApp.js; then
  log_message "==========***************  systemApp.js RESTORED   ************=========="
  rm -f /jci/gui/apps/system/js/systemApp.js.audio
  rm -f /jci/gui/apps/system/js/systemApp.js.disclaimer
  log_message "===***  Removed systemApp.js.audio & systemApp.js.disclaimer flags ***==="
fi

if restore_full /jci/gui/apps/system/controls/MainMenu/js/MainMenuCtrl.js; then
  log_message "==========************  MainMenuCtrl.js RESTORED   ************=========="
fi

if restore_full /jci/gui/common/controls/List2/js/List2Ctrl.js; then
  log_message "============************  List2Ctrl.js RESTORED   *************=========="
fi

if [ -e /jci/gui/apps/diag/js/diagApp.js.org2 ] && [ ! -L /jci/gui/apps/diag/js/diagApp.js.org2 ]; then
  if archive_org_backup /jci/gui/apps/diag/js/diagApp.js.org2 &&
     cp -a /jci/gui/apps/diag/js/diagApp.js.org2 /jci/gui/apps/diag/js/diagApp.js &&
     cmp -s /jci/gui/apps/diag/js/diagApp.js.org2 /jci/gui/apps/diag/js/diagApp.js; then
    log_message "============*************  diagApp.js RESTORED   *************==========="
    RESTORED_COUNT=$((RESTORED_COUNT + 1))
    [ "${DEL_BAKUPS}" -ne 1 ] || rm -f /jci/gui/apps/diag/js/diagApp.js.org2
  else
    log_message "ERROR: Failed to restore diagApp.js from diagApp.js.org2"
    RESTORE_ERRORS=$((RESTORE_ERRORS + 1))
  fi
elif restore_full /jci/gui/apps/diag/js/diagApp.js; then
  log_message "============*************  diagApp.js RESTORED   *************==========="
fi

if [ -s /jci/gui/common/controls/StatusBar/js/StatusBarCtrl.js.org2 ] && [ ! -L /jci/gui/common/controls/StatusBar/js/StatusBarCtrl.js.org2 ]; then
  if ! grep -Fq "formatDateCustom" /jci/gui/common/controls/StatusBar/js/StatusBarCtrl.js.org2; then
    cp -a /jci/gui/common/controls/StatusBar/js/StatusBarCtrl.js.org2 /jci/gui/common/controls/StatusBar/js/StatusBarCtrl.js.org ||
      RESTORE_ERRORS=$((RESTORE_ERRORS + 1))
  fi
  rm -f /jci/gui/common/controls/StatusBar/js/StatusBarCtrl.js.org2
fi
if [ -e /jci/gui/common/controls/StatusBar/js/StatusBarCtrl.js.org ] &&
   grep -Fq "formatDateCustom" /jci/gui/common/controls/StatusBar/js/StatusBarCtrl.js.org; then
  log_message "===           Repairing backup file StatusBarCtrl.js.org             ==="
  sed -i '/this.date/d' /jci/gui/common/controls/StatusBar/js/StatusBarCtrl.js.org
fi
if restore_full /jci/gui/common/controls/StatusBar/js/StatusBarCtrl.js; then
  log_message "============*********** StatusBarCtrl.js RESTORED **************========="
else
  if [ -f /jci/gui/common/controls/StatusBar/js/StatusBarCtrl.js ] &&
     grep -Fq "formatDateCustom" /jci/gui/common/controls/StatusBar/js/StatusBarCtrl.js; then
    log_message "==========********* Repairing file StatusBarCtrl.js ***********=========="
    sed -i '/this.date/d' /jci/gui/common/controls/StatusBar/js/StatusBarCtrl.js
  fi
fi

if [ -e /jci/gui/common/js/Common.js.org2 ] && [ ! -L /jci/gui/common/js/Common.js.org2 ]; then
  if ! grep -q 'isMuted ? "Global.Pause" : "Global.Resume");' /jci/gui/common/js/Common.js.org2; then
    cp -a /jci/gui/common/js/Common.js.org2 /jci/gui/common/js/Common.js.org ||
      RESTORE_ERRORS=$((RESTORE_ERRORS + 1))
  fi
  rm -f /jci/gui/common/js/Common.js.org2
fi
if restore_full /jci/gui/common/js/Common.js; then
  log_message "==============*********** Common.js RESTORED ***********================="
fi
if restore_full /jci/gui/apps/diag/controls/Test/js/TestCtrl.js; then
  log_message "============*********** TestCtrl.js RESTORED ***********================="
fi
if restore_full /jci/gui/apps/diag/controls/Test/css/TestCtrl.css; then
  log_message "===========*********** TestCtrl.css RESTORED ***********================="
fi
if restore_full /jci/gui/common/controls/Sbn/css/SbnCtrl.css; then
  log_message "============************* SbnCtrl.css RESTORED ***************==========="
  rm -f /jci/gui/common/controls/Sbn/css/SbnCtrl.all.css
fi
if restore_full /jci/gui/common/controls/StatusBar/css/StatusBarCtrl.css; then
  log_message "===========************ StatusBarCtrl.css RESTORED ************=========="
fi
if restore_full /jci/gui/common/controls/StatusBar/images/StatusBarBg.png; then
  log_message "============************ StatusBarBg.png RESTORED ***************========"
fi
if restore_full /jci/gui/framework/js/Utility.js; then
  log_message "============************* Utility.js RESTORED **************============="
fi

if [ -f /jci/gui/apps/diag/js/diagApp.js ] && grep -Fq '"settleTime" : 1000,' /jci/gui/apps/diag/js/diagApp.js; then
  sed -i 's/"settleTime" : 1000,/"settleTime" : 20000,/g' /jci/gui/apps/diag/js/diagApp.js
fi
if [ -f /jci/gui/common/js/Common.js ] && grep -Fq 'Sumire Racing' /jci/gui/common/js/Common.js; then
  sed -i '/Sumire Racing/d' /jci/gui/common/js/Common.js
fi
if [ -f /jci/gui/common/controls/StatusBar/js/StatusBarCtrl.js ] && grep -Fq '"holdTimeout" : 1000,' /jci/gui/common/controls/StatusBar/js/StatusBarCtrl.js; then
  sed -i 's/"holdTimeout" : 1000,/"holdTimeout" : 5000,/g' /jci/gui/common/controls/StatusBar/js/StatusBarCtrl.js
fi

if restore_full /jci/gui/common/css/common.css; then
  log_message "=============*********** Common.css RESTORED ***********================="
fi
if [ -f /jci/gui/common/css/common.css ] && grep -Fq "keyframes slide" /jci/gui/common/css/common.css; then
  if copy_fallback_file "${ASSETS_DIR}/config_org/BackgroundRotator/jci/gui/common/css/common.css" /jci/gui/common/css/common.css; then
    log_message "=======******* Common.css RESTORED FROM FALLBACK **********=========="
  fi
fi

show_message "RESTORING TWEAKED FILES..."
if restore_full /jci/settings/configurations/blm_msg-system.xml; then
  log_message "==========*********** blm_msg-system.xml RESTORED ***********============"
fi

for logo in newLoopLogo.ivf LoopLogo.ivf ExitLogo.ivf TranLogo.ivf TranLogoEnd.ivf; do
  if restore_full "/jci/resources/${logo}"; then
    log_message "============*********** ${logo} RESTORED ************============"
  fi
done

if restore_full /jci/gui/common/controls/Ump3/css/Ump3Ctrl.css; then
  log_message "===========************ Ump3Ctrl.css RESTORED **************============="
fi
if restore_full /jci/gui/common/controls/Ump3/images/UMP_Bg.png; then
  log_message "==============************** UMP_Bg RESTORED ****************============"
  if restore_full /jci/gui/common/controls/Ump3/images/UMP_Bg_Arch.png; then
    log_message "============************* UMP_Bg_Arch RESTORED **************============"
    if restore_full /jci/gui/common/controls/Ump3/images/UMP_Btn_Separator.png; then
      log_message "===========*********** UMP_Btn_Separator RESTORED ************==========="
    fi
  fi
fi

if restore_full /jci/gui/common/controls/List2/css/List2Ctrl.css; then
  log_message "============************ List2Ctrl.css RESTORED *************============"
fi
if restore_full /jci/gui/common/controls/NowPlaying4/css/NowPlaying4Ctrl.css; then
  log_message "==========*********** NowPlaying4Ctrl.css RESTORED ***********==========="
fi
if restore_full /jci/gui/apps/system/controls/MainMenu/css/MainMenuCtrl.css; then
  log_message "===========*********** MainMenuCtrl.css RESTORED *************==========="
fi
if restore_full /jci/gui/apps/ecoenergy/controls/FuelConsumption/css/FuelConsumptionCtrl.css; then
  log_message "========************ FuelConsumptionCtrl.css RESTORED ************======="
fi
if restore_full /jci/gui/apps/ecoenergy/controls/FuelConsumption/images/FuelConsBG.png; then
  log_message "=========*************** FuelConsBG.png RESTORED **************=========="
fi
if restore_full /jci/gui/apps/ecoenergy/controls/FuelConsumption/js/FuelConsumptionCtrl.js; then
  log_message "========*********** FuelConsumptionCtrl.js RESTORED *************======="
fi
if restore_full /jci/gui/apps/system/controls/OffScreen/images/OffScreenBackground.png; then
  log_message "========********** OffScreenBackground.png RESTORED *************======="
fi
if restore_full /jci/gui/apps/usbaudio/js/usbaudioApp.js; then
  log_message "===========************ usbaudioApp.js RESTORED **************=========="
fi
if restore_full /jci/gui/common/controls/NowPlaying4/js/NowPlaying4Ctrl.js; then
  log_message "=========*********** NowPlaying4Ctrl.js RESTORED **************=========="
fi

if [ -e /etc/asound.conf.org ]; then
  if [ ! -L /etc/asound.conf ]; then
    if [ -e /etc/asound.conf ]; then
      cp /etc/asound.conf "${MYDIR}/asound.conf.AA" &&
        cmp -s /etc/asound.conf "${MYDIR}/asound.conf.AA" || RESTORE_ERRORS=$((RESTORE_ERRORS + 1))
      rm -f /etc/asound.conf
    fi
    ln -sf /data/asound.conf /etc/asound.conf || RESTORE_ERRORS=$((RESTORE_ERRORS + 1))
  fi
  [ "${DEL_BAKUPS}" -ne 1 ] || rm -f /etc/asound.conf.org
  log_message "=== /etc/asound.conf reverted from factory /data/asound.conf ==="
fi

if restore_full /jci/gui/apps/phone/js/phoneApp.js; then
  log_message "=======********* phoneApp.js RESTORED ********========"
fi

show_message "REMOVING LEGACY AIO APPS, SCRIPTS, AND BINARIES..."
log_message "=======********* UNINSTALL VIDEOPLAYER, SPEEDOMETER, ANDROID AUTO & CASTSCREEN ... ********========"

killall -q -9 headunit 2>/dev/null || :
pkill cs_receiver_arm 2>/dev/null || :
pkill websocketd 2>/dev/null || :

if [ -e /jci/gui/addon-common ] || [ -L /jci/gui/addon-common ]; then
  rm -rf /jci/gui/addon-common && log_message "==========**************** Removed addon-common **************==========="
fi

if [ -f /jci/sm/sm.conf ] && grep -Fq "input_filter" /jci/sm/sm.conf; then
  sed -i '/input_filter/d' /jci/sm/sm.conf
  log_message "========********* input_filter removed from sm.conf. ************========"
fi

rm -rf /tmp/mnt/data_persist/dev/androidauto
rm -rf /tmp/mnt/data_persist/dev/bin/headunit*
rm -rf /tmp/mnt/data_persist/dev/headunit*
rm -rf /tmp/mnt/data_persist/dev/system_restore
rm -rf /jci/gui/addon-player
rm -rf /jci/gui/addon-speedometer
rm -rf /jci/gui/speedometer
rm -rf /jci/gui/apps/_speedometer
rm -rf /jci/gui/apps/_videoplayer
rm -rf /jci/gui/apps/_aiotweaks
rm -rf /jci/gui/apps/_androidauto
rm -rf /jci/gui/apps/_mzdmeter
rm -f /jci/opera/opera_dir/userjs/mySpeedometer*
rm -f /jci/opera/opera_dir/userjs/speedometer*
rm -f /jci/opera/opera_dir/userjs/*-startup.*
rm -f /jci/opera/opera_dir/userjs/additionalApps.*
rm -f /jci/opera/opera_dir/userjs/aio*
rm -f /jci/scripts/get-gps-data*
rm -f /jci/scripts/get-log-data*
rm -f /jci/scripts/get-vehicle-data-other*
rm -f /jci/scripts/get-vehicle-gear*
rm -f /jci/scripts/get-vehicle-speed*
rm -f /jci/scripts/wait_adb_arm.sh
rm -f /jci/scripts/adb
rm -f /jci/scripts/cs_receiver_arm
rm -f /jci/scripts/cs_receiver_conn_arm
rm -f /jci/scripts/mirroring.sh
rm -f /tmp/mnt/data_persist/dev/bin/flac-usb-recover
rm -f /tmp/mnt/data_persist/dev/bin/websocketd
rm -f /tmp/mnt/data_persist/dev/bin/aaserver
rm -f /tmp/mnt/data_persist/dev/bin/input_filter
rm -f /tmp/mnt/data_persist/dev/bin/check-usb.sh
rm -f /tmp/mnt/data_persist/dev/bin/usb-allow.list
rm -f /tmp/mnt/data/enable_input_filter
rm -f /tmp/mnt/data/input_filter
rm -f /usr/lib/gstreamer-0.10/libgsth264parse.so

clean_stage_wifi

show_message "RESTORING STOCK FALLBACK IMAGES..."
if [ -d /jci/nativegui/images ]; then
  for img in "${ASSETS_DIR}/config_org/safety-warning-reverse-camera/jci/nativegui/images"/*.png; do
    [ -f "$img" ] || continue
    copy_fallback_file "$img" "/jci/nativegui/images/${img##*/}" || :
  done
  log_message "=======******* SAFETY WARNING FROM REVERSE CAMERA RESTORED *******======="

  for sub in HorizontalSensors VerticalSensors MiniView; do
    if [ -d "${ASSETS_DIR}/config_org/transparent-parking-sensor/jci/nativegui/images/${sub}" ] &&
       [ -d "/jci/nativegui/images/${sub}" ]; then
      for img in "${ASSETS_DIR}/config_org/transparent-parking-sensor/jci/nativegui/images/${sub}"/*.png; do
        [ -f "$img" ] || continue
        copy_fallback_file "$img" "/jci/nativegui/images/${sub}/${img##*/}" || :
      done
    fi
  done
  log_message "===========********* PARKING SENSOR GRAPHICS RESTORED **********========="
fi

copy_fallback_file "${ASSETS_DIR}/config_org/blank-album-art-frame/jci/gui/common/controls/InCall2/images/NowPlayingImageFrame.png" /jci/gui/common/controls/InCall2/images/NowPlayingImageFrame.png || :
copy_fallback_file "${ASSETS_DIR}/config_org/blank-album-art-frame/jci/gui/common/controls/NowPlaying4/images/NowPlayingImageFrame.png" /jci/gui/common/controls/NowPlaying4/images/NowPlayingImageFrame.png || :
copy_fallback_file "${ASSETS_DIR}/config_org/blank-album-art-frame/jci/gui/common/images/no_artwork_icon.png" /jci/gui/common/images/no_artwork_icon.png || :
log_message "===========*********** BLANK ALBUM ART FRAME RESTORED ***********========"

if [ -n "${USER_COLOR_DIR}" ] && [ -d "${USER_COLOR_DIR}" ] && [ ! -L "${USER_COLOR_DIR}" ]; then
  log_message "===**** RESTORE INFOTAINMENT COLORS AND IMAGES (BACK TO RED) FROM USB ... *****==="
  cp -a "${USER_COLOR_DIR}/." /jci/ || RESTORE_ERRORS=$((RESTORE_ERRORS + 1))
else
  log_message "=== Red color scheme assets not provided; skipping color PNG copy (cleaning markers only) ==="
fi

if [ -e /jci/nng/ux/_skin_jci_bluedemo.zip ]; then
  rm -f /jci/nng/ux/_skin_jci_bluedemo.zip
  log_message "=======********* Deleted blue color scheme for NAV App **********========"
fi
rm -f /jci/gui/common/images/blue.aio \
  /jci/gui/common/images/green.aio \
  /jci/gui/common/images/orange.aio \
  /jci/gui/common/images/pink.aio \
  /jci/gui/common/images/purple.aio \
  /jci/gui/common/images/silver.aio \
  /jci/gui/common/images/yellow.aio

copy_fallback_file "${ASSETS_DIR}/config_org/background.png" /jci/gui/common/images/background.png || :
log_message "============******** RESTORED ORIGINAL BACKGROUND ***********============"

rm -rf /tmp/mnt/resources/aio

if [ -e /jci/casdk/casdk.aio ]; then
  show_message "UNINSTALLING CASDK..."
  log_message "==========************ BEGIN UNINSTALLING CASDK ************==========="
  pkill -f 'watch -n 1' 2>/dev/null || :
  pkill -f 'watch -n 60' 2>/dev/null || :
  pkill -f 'watch -n 300' 2>/dev/null || :
  pkill -f 'mzd-casdk\.start' 2>/dev/null || :
  rm -rf /jci/casdk /jci/gui/apps/custom
  rm -f /jci/opera/opera_dir/userjs/CustomApplicationsProxy.js /jci/opera/opera_dir/userjs/nativeApps.js
  log_message "==========************ Removed CASDK files and watch processes ************==========="

  if [ -e /tmp/mnt/data_persist/storage ]; then
    rm -rf /tmp/mnt/data_persist/storage
    log_message "==========************ Removing storage folder *************==========="
  fi
  if [ -e /jci/opera/opera_home/pstorage/psindex.dat ]; then
    if [ -f /jci/opera/opera_home/pstorage/psindex.dat.org ] && [ ! -L /jci/opera/opera_home/pstorage/psindex.dat.org ]; then
      cp -a /jci/opera/opera_home/pstorage/psindex.dat.org /jci/opera/opera_home/pstorage/psindex.dat ||
        RESTORE_ERRORS=$((RESTORE_ERRORS + 1))
      [ "${DEL_BAKUPS}" -ne 1 ] || rm -f /jci/opera/opera_home/pstorage/psindex.dat.org
      log_message "==========********* Restored local storage settings ********==========="
    else
      rm -rf /jci/opera/opera_home/pstorage
      log_message "======***** Removing local storage settings and pstorage ********======"
    fi
  fi
fi

log_message "************************* SYSTEM FULLY RESTORED (restored=${RESTORED_COUNT}, errors=${RESTORE_ERRORS}) *************************"
[ "${RESTORE_ERRORS}" -eq 0 ] || exit 1
exit 0
