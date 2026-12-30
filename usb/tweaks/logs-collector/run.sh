#!/bin/sh
# Copy running logs to USB or change rotation size in syslog-ng.conf.
set -u
SELF=$(readlink -f "$0") || exit 1
HERE=$(dirname "$SELF")
ROOT=$(CDPATH= cd "$HERE/../.." && pwd) || exit 1

case "${1:-}" in
    ''|-h|--help)
        printf 'Usage: sh run.sh <run|status|settings> [log_rotation_size=512|1024|5120]\n'
        printf 'Actions:\n'
        printf '  run       Copy running logs to USB, or update rotation size if setting changed\n'
        printf '  status    Check export readiness\n'
        printf '  settings  Print current rotation size setting from syslog-ng.conf\n'
        exit 0
        ;;
esac

. "$ROOT/lib/manifest.sh" || exit 1
mzd_manifest_load "$HERE/manifest.conf" || exit 1

CONF="$APP"
OEM_MD5="$ORIGINAL"

LOG_ROTATION_PATH='/var/log/running_log/'
EXPORT_SOURCE=${LOG_ROTATION_PATH%/}

EXPORT_TOOLS='wc sed mktemp'
EXPORT_OWN_FILES='source-files.txt system.txt'

# Empty on the CMU; the tests point it at a fake one.
DIAG_ROOT=''
# The log files the tweaks of this repository write on the CMU, saved to tweak-logs/: those of CarPlay HUD Mod,
# Wireless CarPlay, Android Auto Mod, Instrument Cluster and HUD Language, Fuel Consumption Ending Screen, the TP-Link
# driver and the GUI service. Logs that a tweak writes to the USB drive (reports/) are already there. A tweak's new
# log file belongs in this list: tests/contract/test_exports.py fails when a tweak names one that is missing here.
TWEAK_LOGS='
/tmp/carplay_bridge.log
/tmp/wcp_board.log
/tmp/aaw_listend.log
/tmp/aa-ap-start.log
/tmp/cluster-language.log
/tmp/fuel-ending-mmui.log
/data_persist/log/aaw-boot.log
/data_persist/log/aaw-boot-*.dmesg
/data_persist/log/aaw-dongle-reset.log
/data_persist/log/mzd-tplink-rtl8811au-boot.log
/data_persist/log/mzd-tplink-rtl8811au-boot.log.1
/data_persist/log/mzd-tplink-rtl8811au-dmesg.log
/tmp/mzd-gui-service/service.log
/tmp/mzd-gui-service/service.previous.log
'
# They are small. All of them together may take this much, so that the export keeps within its free-space margin
# (lib/export.sh asks for 16 MB more than the running logs need); a file that no longer fits is skipped.
TWEAK_LOGS_MAX_BYTES=8388608

logs_collector_raw_size() {
    [ -f "$CONF" ] && [ -r "$CONF" ] || return 1
    sed -n "s|.*${LOG_ROTATION_PATH} *\([0-9]*\)[\" ].*|\1|p" "$CONF" 2>/dev/null | sed -n '1p'
}

logs_collector_read_size() {
    kib=$(logs_collector_raw_size) || return 1
    case "$kib" in
        512|1024|5120) printf '%s\n' "$kib" ;;
        *) return 1 ;;
    esac
}

mzd_export_ready() {
    first=$(find "$EXPORT_SOURCE" -type f | sed -n '1p')
    [ -n "$first" ] || { printf 'No running log files are available.\n' >&2; return 2; }
}

mzd_export_run() {
    find "$EXPORT_SOURCE" -type f > "$EXPORT_PARTIAL/source-files.txt" || return 1
    total=$(wc -l < "$EXPORT_PARTIAL/source-files.txt" | awk '{print $1}')
    [ "$total" -gt 0 ] || { printf 'No running log files found.\n' >&2; return 1; }
    mkdir "$EXPORT_PARTIAL/logs" || return 1
    count=0
    while IFS= read -r file; do
        relative=${file#"$EXPORT_SOURCE"/}
        mkdir -p "$EXPORT_PARTIAL/logs/$(dirname "$relative")" || return 1
        cp "$file" "$EXPORT_PARTIAL/logs/$relative" >> "$EXPORT_PARTIAL/run.log" 2>&1 || {
            printf 'Cannot copy a running log (it may have rotated): %s\n' "$file" >&2; return 1;
        }
        count=$((count + 1))
        mzd_export_progress "$count" "$total" 'Copying running log files'
    done < "$EXPORT_PARTIAL/source-files.txt"
    printf 'Copied %s log files.\n' "$count"
    mzd_export_progress "$total" "$total" 'Copying tweak log files'
    logs_collector_tweak_logs || printf 'The tweak logs are incomplete; see run.log.\n'
    logs_collector_system || printf 'Could not save system.txt.\n'
}

# Copies the tweaks' own log files. Reads only; nothing in it can stop the export. A tweak that is not installed
# or has not run has no log: run.log names the files that were not there. Returns 1 when a log could not be copied.
logs_collector_tweak_logs() {
    out="$EXPORT_PARTIAL/tweak-logs"
    mkdir "$out" 2>> "$EXPORT_PARTIAL/run.log" || return 1
    saved=0
    failed=0
    left=$TWEAK_LOGS_MAX_BYTES
    for pattern in $TWEAK_LOGS; do
        # A pattern with * stands for all files it matches; without a match it stays as it is and is reported.
        # shellcheck disable=SC2086
        set -- "$DIAG_ROOT"$pattern
        for source_file in "$@"; do
            file=${source_file#"$DIAG_ROOT"}
            if [ ! -e "$source_file" ] && [ ! -L "$source_file" ]; then
                printf 'Tweak log not present: %s\n' "$file" >> "$EXPORT_PARTIAL/run.log"
                continue
            fi
            if [ ! -f "$source_file" ] || [ -L "$source_file" ] || [ ! -r "$source_file" ]; then
                printf 'Tweak log skipped: %s (a link or not a readable file)\n' "$file" >> "$EXPORT_PARTIAL/run.log"
                continue
            fi
            bytes=$(wc -c < "$source_file" 2>/dev/null | awk '{print $1}')
            case "$bytes" in ''|*[!0-9]*) bytes=$((left + 1)) ;; esac
            if [ "$bytes" -gt "$left" ]; then
                printf 'Tweak log skipped: %s (%s bytes, %s left for tweak logs)\n' "$file" "$bytes" "$left" >> "$EXPORT_PARTIAL/run.log"
            elif { mkdir -p "$out/$(dirname "${file#/}")" && cp "$source_file" "$out/${file#/}"; } 2>> "$EXPORT_PARTIAL/run.log"; then
                saved=$((saved + 1))
                left=$((left - bytes))
            else
                failed=1
                rm -f "$out/${file#/}"
                printf 'Tweak log not copied: %s\n' "$file" >> "$EXPORT_PARTIAL/run.log"
            fi
        done
    done
    printf 'Copied %s tweak log files.\n' "$saved"
    [ "$failed" = 0 ]
}

# The CMU display language: the firmware's name for it and its code. The names are the LANGS_language_e table of
# lib/vehicle.sh in the order of the codes, 0 first.
logs_collector_language() {
    code=$(mzd_vehicle_display_language 2>/dev/null) || code=unknown
    case "$code" in ''|*[!0-9]*) printf 'unknown\n'; return 0 ;; esac
    set -- US_ENGLISH NA_SPANISH CN_FRENCH MN_CHINESE UK_ENGLISH JA_JAPANESE BR_PORTUGUESE SP_SPANISH FR_FRENCH \
        IT_ITALIAN DE_GERMAN NL_DUTCH PT_PORTUGUESE AU_ENGLISH RU_RUSSIAN FI_FINNISH SW_SWEDISH DA_DANISH \
        KO_KOREAN TW_CHINESE CN_CHINESE CH_CANTONESE GCC_ARABIC CZ_CZECH HU_HUNGARIAN NO_NORWEGIAN PL_POLISH \
        SK_SLOVAK TR_TURKISH ADR_ENGLISH ET_ESTONIAN LV_LATVIAN LT_LITHUANIAN GR_GREEK CN_CROATIAN BG_BULGARIAN \
        RO_ROMANIAN SE_SERBIAN HB_HEBREW BS_MALAYSIA ML_MALAY TH_THAI IN_INDONESIA HK_CANTONESE TW_MANDARIN \
        UK_UKRAINIAN
    [ "$code" -lt "$#" ] || { printf 'code %s\n' "$code"; return 0; }
    shift "$code"
    printf 'LANGS_%s (code %s)\n' "$1" "$code"
}

# What the tweak Instrument Cluster and HUD Language is set to, from its saved installation: "not installed", "off"
# (the cluster and the HUD follow the CMU language), a language such as en-uk, or a custom code.
logs_collector_cluster_language() (
    . "$ROOT/lib/packages.sh" || { printf 'unknown\n'; exit 0; }
    entry="$DIAG_ROOT$MZD_PACKAGE_STORE/cluster-language"
    [ -d "$entry" ] && [ ! -L "$entry" ] || { printf 'not installed\n'; exit 0; }
    state=$(mzd_package_state "$entry" 2>/dev/null) || state=unknown
    [ "$state" = installed ] || { printf 'not installed (state: %s)\n' "$state"; exit 0; }
    settings="$entry/package/settings.conf"
    [ -f "$settings" ] && [ ! -L "$settings" ] && [ -r "$settings" ] || { printf 'unknown\n'; exit 0; }
    awk '
        { sub(/\r$/, "") }
        /^hud_display_language=/ { lang = substr($0, 22) }
        /^hud_display_code=/ { code = substr($0, 18) }
        END {
            if (code ~ /^[0-9]+$/ && code + 0 > 0) print "custom code " (code + 0)
            else if (lang ~ /^[a-z-]+$/) print lang
            else print "unknown"
        }
    ' "$settings"
)

# The details of the system, for the reader of the export: the firmware version, the board type, the HUD, the CMU
# language and the cluster and HUD language setting. lib/vehicle.sh reads the board type from the board itself (so
# it is the real one even when Wireless CarPlay is installed) and asks the car's own services for the HUD and the
# language, with a time limit. A value that cannot be read is "unknown".
logs_collector_system() {
    . "$ROOT/lib/vehicle.sh" || return 1
    firmware=$(mzd_detect_firmware_full 2>/dev/null) || firmware=unknown
    case "$(mzd_vehicle_wcp_hardware 2>/dev/null)" in
        legacy) board='legacy (no native wireless CarPlay)' ;;
        native_wcp) board='newer revision (native wireless CarPlay)' ;;
        *) board=unknown ;;
    esac
    case "$(mzd_vehicle_hud 2>/dev/null)" in
        none) hud=none ;;
        CHUD_mono) hud='Combiner HUD, monochrome (CHUD_mono)' ;;
        CHUD_color) hud='Combiner HUD, color (CHUD_color)' ;;
        WHUD_color) hud='Windshield HUD, color (WHUD_color)' ;;
        *) hud=unknown ;;
    esac
    language=$(logs_collector_language) && [ -n "$language" ] || language=unknown
    cluster=$(logs_collector_cluster_language) && [ -n "$cluster" ] || cluster=unknown
    {
        printf 'Firmware: %s\nBoard type: %s\nHUD: %s\n' "$firmware" "$board" "$hud"
        printf 'CMU language: %s\nInstrument Cluster and HUD Language: %s\n' "$language" "$cluster"
    } > "$EXPORT_PARTIAL/system.txt"
}

case "${1:-}" in
    settings)
        val=$(logs_collector_read_size) || exit 1
        printf 'log_rotation_size=%s\n' "$val"
        exit 0
        ;;
    status)
        . "$ROOT/lib/export.sh" || exit 1
        mzd_export_main status
        exit $?
        ;;
    run)
        shift
        ;;
    *)
        printf 'Unsupported action. Use run, status or settings.\n' >&2
        exit 1
        ;;
esac

. "$ROOT/lib/settings.sh" || exit 1

if [ -z "${MZD_SETTINGS_FILE:-}" ]; then
    temporary=$(mktemp /tmp/mzd-logs-collector.XXXXXX) || exit 1
    trap 'rm -f "$temporary"' 0
    mzd_settings_normalize "$HERE/manifest.conf" "$@" > "$temporary" || exit 1
    MZD_SETTINGS_FILE=$temporary; export MZD_SETTINGS_FILE
else
    [ "$#" = 0 ] || { printf 'Values already supplied by the controller.\n' >&2; exit 1; }
fi
mzd_settings_check "$HERE/manifest.conf" "$MZD_SETTINGS_FILE" || exit 1

WANT_KIB=$(mzd_setting log_rotation_size) || exit 1
case "$WANT_KIB" in
    512) LABEL="Stock 512 KB" ;;
    1024) LABEL="Medium 1 MB" ;;
    5120) LABEL="Enlarged 5 MB" ;;
    *) printf 'Invalid log rotation size: %s\n' "$WANT_KIB" >&2; exit 1 ;;
esac

RAW_KIB=$(logs_collector_raw_size 2>/dev/null || :)

if [ "$WANT_KIB" != "$RAW_KIB" ] && { [ -n "$RAW_KIB" ] || [ "$WANT_KIB" != 512 ]; }; then
    [ -f "$CONF" ] || { printf 'error: configuration file not found: %s\n' "$CONF" >&2; exit 1; }
    grep -Fq "$LOG_ROTATION_PATH" "$CONF" || {
        printf 'error: running_log rotation entry not found in %s\n' "$CONF" >&2
        exit 1
    }
    warn_msg=''
    case "$RAW_KIB" in
        512|1024|5120) ;;
        *)
            warn_msg="Warning: current log rotation size (${RAW_KIB} KiB) in ${CONF} is not a recognized preset."
            ;;
    esac
    if [ "$WANT_KIB" != 512 ]; then
        if [ -e "$CONF.org" ] || [ -L "$CONF.org" ]; then
            conf_org_md5=$(md5sum "$CONF.org" 2>/dev/null | awk '{print $1}')
            if [ "$conf_org_md5" != "$OEM_MD5" ]; then
                printf 'error: OEM backup is invalid: %s.org (expected MD5 %s)\n' "$CONF" "$OEM_MD5" >&2
                exit 1
            fi
        else
            conf_md5=$(md5sum "$CONF" 2>/dev/null | awk '{print $1}')
            if [ "$conf_md5" = "$OEM_MD5" ]; then
                cp -p "$CONF" "$CONF.org" || {
                    printf 'error: failed to back up %s to %s.org\n' "$CONF" "$CONF" >&2
                    exit 1
                }
            else
                backup_warn="Warning: %s does not match OEM checksum; OEM backup (.org) was not created."
                warn_msg="${warn_msg:+${warn_msg}
}$(printf "$backup_warn" "$CONF")"
            fi
        fi
    else
        if [ -e "$CONF.org" ] || [ -L "$CONF.org" ]; then
            conf_org_md5=$(md5sum "$CONF.org" 2>/dev/null | awk '{print $1}')
            if [ "$conf_org_md5" != "$OEM_MD5" ]; then
                printf 'error: OEM backup is invalid: %s.org (expected MD5 %s)\n' "$CONF" "$OEM_MD5" >&2
                exit 1
            fi
        fi
    fi
    if ! sed -i "s|\(${LOG_ROTATION_PATH} \)[0-9]*\"|\1$WANT_KIB\"|" "$CONF" ||
       ! grep -Fq "${LOG_ROTATION_PATH} ${WANT_KIB}\"" "$CONF"; then
        printf 'error: failed to set running_log rotation size to %s KiB in %s\n' "$WANT_KIB" "$CONF" >&2
        exit 1
    fi
    if [ "$WANT_KIB" = 512 ]; then
        current_md5=$(md5sum "$CONF" 2>/dev/null | awk '{print $1}')
        if [ "$current_md5" = "$OEM_MD5" ]; then
            rm -f "$CONF.org"
        fi
    fi
    sync
    printf 'MZD_REBOOT_REQUIRED\n'
    [ -z "$warn_msg" ] || printf '%s\n' "$warn_msg"
    printf 'Running logs rotation size set to %s (%s KiB).\nReboot the CMU for changes to take effect.\n' "$LABEL" "$WANT_KIB"
    exit 0
fi

. "$ROOT/lib/export.sh" || exit 1
mzd_export_main run
