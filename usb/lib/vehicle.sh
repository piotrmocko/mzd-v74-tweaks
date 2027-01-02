#!/bin/sh
# Read-only vehicle facts. A tweak, not this library, decides compatibility.
# No dialogs, mounts, persistent caches or writes. A bounded query may fail.
mzd_vehicle_control() (
    case "${1:-}" in ''|*[!0-9]*) return 1 ;; esac
    [ "$1" -le 254 ] || exit 1
    command -v dbus-send >/dev/null 2>&1 || exit 1
    for bus in unix:path=/tmp/dbus_service_socket unix:path=/tmp/dbus_hmi_socket; do
        reply=$(dbus-send --address="$bus" --print-reply --reply-timeout=1000 \
            --dest=com.jci.vbs.settings /com/jci/vbs/settings \
            com.jci.vbs.settings.GetCMUControlReq "byte:$1" uint32:0 2>/dev/null) || continue
        value=$(printf '%s\n' "$reply" | awk '$1=="byte" && $2~/^[0-9]+$/ {print $2;exit}')
        case "$value" in ''|*[!0-9]*) continue ;; esac
        [ "$value" -le 254 ] || continue
        printf '%s\n' "$value"; exit 0
    done
    exit 1
)
mzd_vehicle_hud() (
    equip=$(mzd_vehicle_control 13) || { printf 'unknown\n'; exit 0; }
    case "$equip" in
        0) printf 'none\n' ;;
        1)
            type=$(mzd_vehicle_control 26) || { printf 'unknown\n'; exit 0; }
            case "$type" in
                0) printf 'CHUD_mono\n' ;; 1) printf 'CHUD_color\n' ;;
                2) printf 'WHUD_color\n' ;; *) printf 'unknown\n' ;;
            esac ;;
        *) printf 'unknown\n' ;;
    esac
)
# mzd_vehicle_setting GROUP NAME ACTIONS MAX: prints a 0..MAX S16 value from com.jci.settings.
# ACTIONS is (setting ID << 16) | flags, as the stock getter in /jci/lib/libjcisettings_client.so sends it.
mzd_vehicle_setting() (
    [ "$#" = 4 ] || exit 1
    command -v dbus-send >/dev/null 2>&1 || exit 1
    reply=$(dbus-send --address=unix:path=/tmp/dbus_hmi_socket --print-reply --reply-timeout=1500 \
        --dest=com.jci.settings /com/jci/settings com.jci.settings.Get_Settings_S16 \
        string:com/jci/blm/settings "string:$1" "string:$2" \
        uint32:0 "uint32:$3" 2>/dev/null) || exit 1
    value=$(printf '%s\n' "$reply" | awk '
        $1=="int16" && $2~/^[0-9]+$/ && val=="" { val=$2 }
        $1=="uint32" && $2~/^[0-9]+$/ { u++; st=$2 }
        END { if (val!="" && u==2 && st=="100") print val }
    ')
    case "$value" in ''|*[!0-9]*) exit 1 ;; esac
    [ "$value" -le "$4" ] || exit 1
    printf '%s\n' "$value"
)
mzd_vehicle_display_language() (
    # SystemSettings/LanguageDisplay (S16, 0..45): ID 59, flags 0x201.
    mzd_vehicle_setting SystemSettings LanguageDisplay 3867137 45 || printf 'unknown\n'
)
# Prints none, rear, 360 or unknown. Follows the logic of the stock camera services, not a list of cars.
mzd_vehicle_camera() (
    # Vehicle/BackCameraType (S16, 0..3): ID 170, flags 0x204. The car reports it over CAN. svcjcibucpsa.so opens
    # the 360 view (TVM) screens for 3 and takes the camera as installed for 2 and 3.
    type=$(mzd_vehicle_setting Vehicle BackCameraType 11141636 3) || { printf 'unknown\n'; exit 0; }
    case "$type" in
        3) printf '360\n'; exit 0 ;;
        2) printf 'rear\n'; exit 0 ;;
    esac
    # For other types svcjcivideoctrl.so tests the camera signal after each start and writes 2 (installed) or
    # 1 (not installed) and a NUL byte. No file: the test has not finished.
    result=/tmp/buc_installed
    [ -f "$result" ] && [ ! -L "$result" ] || { printf 'unknown\n'; exit 0; }
    case "$(dd if="$result" bs=1 count=1 2>/dev/null)" in
        2) printf 'rear\n' ;;
        1) printf 'none\n' ;;
        *) printf 'unknown\n' ;;
    esac
)
mzd_vehicle_hud_blocked_language_name() {
    # SystemSettings/LanguageDisplay (S16) enum values (LANGS_language_e, 0..45)
    # whose stock Display Characters code hides street names on a color windshield HUD.
    # To check a code on the CMU (switch CMU language first):
    #   dbus-send --address=unix:path=/tmp/dbus_hmi_socket --print-reply \
    #     --dest=com.jci.settings /com/jci/settings com.jci.settings.Get_Settings_S16 \
    #     string:com/jci/blm/settings string:SystemSettings string:LanguageDisplay \
    #     uint32:0 uint32:3867137
    # Full LANGS_language_e table (from /jci/mmui/uia/libjciuiasyssettings.so):
    #   -1 LANGS_NO_VR          0 LANGS_US_ENGLISH     1 LANGS_NA_SPANISH
    #    2 LANGS_CN_FRENCH      3 LANGS_MN_CHINESE     4 LANGS_UK_ENGLISH
    #    5 LANGS_JA_JAPANESE    6 LANGS_BR_PORTUGUESE  7 LANGS_SP_SPANISH
    #    8 LANGS_FR_FRENCH      9 LANGS_IT_ITALIAN    10 LANGS_DE_GERMAN
    #   11 LANGS_NL_DUTCH      12 LANGS_PT_PORTUGUESE 13 LANGS_AU_ENGLISH
    #   14 LANGS_RU_RUSSIAN    15 LANGS_FI_FINNISH    16 LANGS_SW_SWEDISH
    #   17 LANGS_DA_DANISH     18 LANGS_KO_KOREAN     19 LANGS_TW_CHINESE
    #   20 LANGS_CN_CHINESE    21 LANGS_CH_CANTONESE  22 LANGS_GCC_ARABIC
    #   23 LANGS_CZ_CZECH      24 LANGS_HU_HUNGARIAN  25 LANGS_NO_NORWEGIAN
    #   26 LANGS_PL_POLISH     27 LANGS_SK_SLOVAK     28 LANGS_TR_TURKISH
    #   29 LANGS_ADR_ENGLISH   30 LANGS_ET_ESTONIAN   31 LANGS_LV_LATVIAN
    #   32 LANGS_LT_LITHUANIAN 33 LANGS_GR_GREEK      34 LANGS_CN_CROATIAN
    #   35 LANGS_BG_BULGARIAN  36 LANGS_RO_ROMANIAN   37 LANGS_SE_SERBIAN
    #   38 LANGS_HB_HEBREW     39 LANGS_BS_MALAYSIA   40 LANGS_ML_MALAY
    #   41 LANGS_TH_THAI       42 LANGS_IN_INDONESIA  43 LANGS_HK_CANTONESE
    #   44 LANGS_TW_MANDARIN   45 LANGS_UK_UKRAINIAN
    case "${1:-}" in
        24) printf 'Hungarian\n' ;;
        *) return 1 ;;
    esac
}
mzd_vehicle_cluster_language_english_installed() (
    [ -n "${ROOT:-}" ] && . "$ROOT/lib/packages.sh" || exit 1
    entry="$MZD_PACKAGE_STORE/cluster-language"
    [ -d "$entry" ] && [ ! -L "$entry" ] || exit 1
    [ "$(mzd_package_state "$entry" 2>/dev/null || :)" = installed ] || exit 1
    package="$entry/package"
    [ -d "$package" ] && [ ! -L "$package" ] || exit 1
    settings="$package/settings.conf"
    [ -f "$settings" ] && [ ! -L "$settings" ] && [ -r "$settings" ] || exit 1
    awk '
        BEGIN { lang = ""; code = "0" }
        { sub(/\r$/, "") }
        /^hud_display_language=/ { lang = substr($0, 22); next }
        /^hud_display_code=/ { code = substr($0, 18); next }
        END {
            if (code ~ /^[0-9]+$/ && (code + 0) > 0) {
                c = code + 0
                exit !(c == 2 || c == 4 || c == 7)
            }
            exit !(lang == "en-uk" || lang == "en-us" || lang == "en-au")
        }
    ' "$settings"
)
mzd_vehicle_wcp_hardware() (
    tp1056=/sys/class/gpio/DI_TP1056/value
    tp1029=/sys/class/gpio/DI_TP1029/value
    [ -e "$tp1056" ] && [ -e "$tp1029" ] || { printf 'unknown\n'; exit 0; }
    v1=""
    v2=""
    for _ in 0 1 2; do
        v1=$(cat "$tp1056" 2>/dev/null || :)
        v2=$(cat "$tp1029" 2>/dev/null || :)
        if { [ "$v1" = "0" ] || [ "$v1" = "1" ]; } && { [ "$v2" = "0" ] || [ "$v2" = "1" ]; }; then
            break
        fi
        sleep 1
    done
    if [ "$v1" = "1" ] || [ "$v2" = "1" ]; then
        printf 'native_wcp\n'
    elif [ "$v1" = "0" ] && [ "$v2" = "0" ]; then
        printf 'legacy\n'
    else
        printf 'unknown\n'
    fi
)
