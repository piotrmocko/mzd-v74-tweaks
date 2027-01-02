#!/bin/sh
# MZD Menu / GUI Extension preview tool for macOS and POSIX systems.
# Generates an interactive, standalone HTML preview of MZD Menu & GUI Extensions.

set -eu

REPO_DIR=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)
ALL_GUI_TWEAKS="android-auto mzd-tweaks wallpaper-manager"
SELECTED_TWEAKS=""
TWEAKS_SPECIFIED=0
TWEAK_ID="android-auto"
NO_OPEN=0
USE_EMU=0
WIDESCREEN=0
SHOW_DISCLAIMER=0
EMU_PATH="${MZD_EMU_DIR:-}"
FAIL_SAVE=0
FAIL_REBOOT=0
TAKE_SCREENSHOT=0
SCREENSHOT_OUT=""
SBN_TEXT=""
FOCUS_ROW=""
SCROLL_MODE="nearest"
FLAVORS_OVERRIDE=""
FLAVORS_SPECIFIED=0
PREVIEW_HTML="${PREVIEW_OUT:-/tmp/mzd-menu-preview.html}"

mzd_normalize_tweak() {
    case "$1" in
        aa|android_auto) echo "android-auto" ;;
        wallpaper|wallpaper_manager) echo "wallpaper-manager" ;;
        mzd|mzd_tweaks) echo "mzd-tweaks" ;;
        fuel|fuel_consumption_values) echo "fuel-consumption-values" ;;
        hud|hud_street_name) echo "hud-street-name" ;;
        *) echo "$1" ;;
    esac
}

usage() {
    cat << HELP
Usage: $(basename "$0") [options]

Options:
  --tweak <id|list|all> Tweak ID, comma-separated list, or 'all' to preview
                        (default in --emu: all; default standalone: android-auto)
                        Aliases: aa (android-auto), wallpaper (wallpaper-manager),
                                 mzd (mzd-tweaks), fuel (fuel-consumption-values),
                                 hud (hud-street-name)
  --all                 Preview all GUI extension tweaks at the same time in the emulator
  --out <path>          Output path for generated preview HTML
  --no-open             Generate preview HTML file without launching browser
  --emu [path]          Sync GUI assets into mzd-emu and launch emulator (default: ../mzd-emu, or ./mzd-emu if present)
  --widescreen          Stage widescreen fonts, CSS, animations, and index.html patch in --emu
  --show-disclaimer     Keep the stock startup disclaimer in --emu (default: skipped with the disclaimer tweak's patch)
  --sbn <text>          Display an MZD Status Bar Notification (SBN) toast
  --focus <id|idx>      Focus menu row by index or ID (e.g. 7 or hud_maneuver_max_distance_m)
  --scroll <mode>       Scroll mode for initial render (nearest, start, bottom)
  --screenshot [path]   Capture 800x480 screenshot using Google Chrome
  --fail-save           Simulate saving failure on setting changes
  --fail-reboot         Simulate reboot failure
  --fail <target>       Simulate failure (save, reboot, or all)
  --flavors <list|none> Override Android Auto sign reader profiles (e.g. google_maps,waze,yanosik or none)
  -h, --help            Show this help message
HELP
    exit 0
}

while [ $# -gt 0 ]; do
    case "$1" in
        --tweak)
            TWEAKS_SPECIFIED=1
            old_ifs=$IFS
            IFS=','
            for t in $2; do
                case "$t" in
                    all|ALL) norm="$ALL_GUI_TWEAKS" ;;
                    *) norm=$(mzd_normalize_tweak "$t") ;;
                esac
                if [ -z "$SELECTED_TWEAKS" ]; then
                    SELECTED_TWEAKS="$norm"
                else
                    SELECTED_TWEAKS="$SELECTED_TWEAKS $norm"
                fi
            done
            IFS=$old_ifs
            shift 2
            ;;
        --all|--all-gui)
            TWEAKS_SPECIFIED=1
            SELECTED_TWEAKS="$ALL_GUI_TWEAKS"
            shift
            ;;
        --out)
            PREVIEW_HTML="$2"
            shift 2
            ;;
        --no-open)
            NO_OPEN=1
            shift
            ;;
        --emu)
            USE_EMU=1
            if [ $# -gt 1 ] && [ "${2#-}" = "$2" ]; then
                EMU_PATH="$2"
                shift 2
            else
                shift
            fi
            ;;
        --emu=*)
            USE_EMU=1
            EMU_PATH="${1#*=}"
            shift
            ;;
        --widescreen)
            WIDESCREEN=1
            shift
            ;;
        --show-disclaimer)
            SHOW_DISCLAIMER=1
            shift
            ;;
        --sbn)
            SBN_TEXT="$2"
            shift 2
            ;;
        --focus)
            FOCUS_ROW="$2"
            shift 2
            ;;
        --scroll)
            SCROLL_MODE="$2"
            shift 2
            ;;
        --screenshot)
            TAKE_SCREENSHOT=1
            if [ $# -gt 1 ] && [ "${2#-}" = "$2" ]; then
                SCREENSHOT_OUT="$2"
                shift 2
            else
                shift
            fi
            ;;
        --fail-save)
            FAIL_SAVE=1
            shift
            ;;
        --fail-reboot)
            FAIL_REBOOT=1
            shift
            ;;
        --fail)
            case "$2" in
                save) FAIL_SAVE=1 ;;
                reboot) FAIL_REBOOT=1 ;;
                all|both|save,reboot|reboot,save) FAIL_SAVE=1; FAIL_REBOOT=1 ;;
                *) echo "Unknown --fail target: $2 (expected save, reboot, or all)" >&2; exit 1 ;;
            esac
            shift 2
            ;;
        --flavors)
            FLAVORS_SPECIFIED=1
            FLAVORS_OVERRIDE="$2"
            shift 2
            ;;
        -h|--help)
            usage
            ;;
        *)
            echo "Unknown option: $1" >&2
            usage
            ;;
    esac
done

if [ "$TWEAKS_SPECIFIED" -eq 0 ]; then
    if [ "$USE_EMU" -eq 1 ]; then
        SELECTED_TWEAKS="$ALL_GUI_TWEAKS"
    else
        SELECTED_TWEAKS="android-auto"
    fi
fi

tweak_count=0
for t in $SELECTED_TWEAKS; do
    tweak_count=$((tweak_count + 1))
done

if [ "$USE_EMU" -eq 0 ] && [ "$tweak_count" -gt 1 ]; then
    echo "Error: Previewing multiple GUI extension tweaks at the same time is only supported in the emulator (--emu). Specify a single tweak or add --emu." >&2
    exit 1
fi

. "$REPO_DIR/usb/lib/manifest.sh"

mzd_extract_settings_json() {
    _tweak_dir="$1"
    _manifest_conf="$2"
    _conf_file=""
    _is_libpatch=0
    if [ -f "$_tweak_dir/assets/settings.conf" ]; then
        _conf_file="$_tweak_dir/assets/settings.conf"
    elif [ -f "$_tweak_dir/assets/libpatch.conf" ]; then
        _conf_file="$_tweak_dir/assets/libpatch.conf"
    else
        _cfg_src=$(awk -F= '$1=="config.libpatch.source" || $1=="config.settings.source"{print $2; exit}' "$_manifest_conf")
        if [ -n "$_cfg_src" ] && [ -f "$_tweak_dir/$_cfg_src" ]; then
            _conf_file="$_tweak_dir/$_cfg_src"
        fi
    fi
    case "$_conf_file" in */libpatch.conf) _is_libpatch=1 ;; esac

    _settings_json="{}"
    if [ -n "$_conf_file" ]; then
        case "$_conf_file" in
            *.js)
                _settings_json=$(awk '
                BEGIN { inside = 0; brace_count = 0 }
                /{/ {
                    if (!inside) {
                        inside = 1
                        sub(/^[^{]*/, "")
                    }
                }
                inside {
                    line = $0
                    n = length(line)
                    for (i = 1; i <= n; i++) {
                        c = substr(line, i, 1)
                        if (c == "{") brace_count++
                        else if (c == "}") {
                            brace_count--
                            if (brace_count == 0) {
                                print substr(line, 1, i)
                                exit
                            }
                        }
                    }
                    print line
                }
                ' "$_conf_file")
                ;;
            *)
                _settings_json=$(awk '
                BEGIN { count = 0; printf "{" }
                /^[ \t]*#/ { next }
                /^[ \t]*$/ { next }
                /=/ {
                    split($0, parts, "=")
                    sub(/^[ \t]+/, "", parts[1]); sub(/[ \t]+$/, "", parts[1])
                    sub(/^[ \t]+/, "", parts[2]); sub(/[ \t]+$/, "", parts[2])
                    k = tolower(parts[1])
                    v = parts[2]
                    if (v ~ /^[0-9]+$/) val = v
                    else if (v == "true" || v == "yes" || v == "on") val = "true"
                    else if (v == "false" || v == "no" || v == "off") val = "false"
                    else val = "\"" v "\""
                    if (count++ > 0) printf ","
                    printf "\"%s\":%s", k, val
                }
                END { printf "}" }
                ' "$_conf_file")
                ;;
        esac
    fi

    if [ -f "$_manifest_conf" ] && grep -q '^setting\.resolution_dpi\.default=' "$_manifest_conf"; then
        _dpi_default=$(awk -F= '$1=="setting.resolution_dpi.default" {print $2+0}' "$_manifest_conf")
        if [ -n "$_dpi_default" ]; then
            if [ "$_settings_json" = "{}" ]; then
                _settings_json="{\"resolution_dpi\":$_dpi_default}"
            else
                _settings_json=$(printf '%s' "$_settings_json" | sed "s/^{/{\"resolution_dpi\":$_dpi_default,/")
            fi
        fi
    fi
    if [ "$_is_libpatch" -eq 1 ] && ! printf '%s' "$_settings_json" | grep -q '"aa_speed_limit"'; then
        if [ "$_settings_json" = "{}" ]; then
            _settings_json='{"aa_speed_limit":false}'
        else
            _settings_json=$(printf '%s' "$_settings_json" | sed 's/^{/{"aa_speed_limit":false,/')
        fi
    fi
    if [ "$_is_libpatch" -eq 1 ] && ! printf '%s' "$_settings_json" | grep -q '"aa_speed_limit_flavors"'; then
        if [ "$_settings_json" = "{}" ]; then
            _settings_json='{"aa_speed_limit_flavors":""}'
        else
            _settings_json=$(printf '%s' "$_settings_json" | sed 's/^{/{"aa_speed_limit_flavors":"",/')
        fi
    fi
    printf '%s' "$_settings_json"
}

mzd_extract_flavors_json() {
    _tweak_dir="$1"
    if [ "$FLAVORS_SPECIFIED" -eq 1 ]; then
        case "$FLAVORS_OVERRIDE" in
            ''|none|NONE)
                printf '[]'
                return 0
                ;;
        esac
        printf '%s' "$FLAVORS_OVERRIDE" | tr ',' '\n' | awk '
            { gsub(/^[ \t]+|[ \t]+$/, "") }
            /^[A-Za-z0-9_-]+$/ && !seen[$0]++ { print }
        ' | LC_ALL=C sort | awk '
            BEGIN { printf "[" }
            { if (NR > 1) printf ","; printf "\"%s\"", $0 }
            END { printf "]" }
        '
        return 0
    fi
    _sp_rel=""
    if [ -f "$_tweak_dir/components.tsv" ]; then
        _sp_rel=$(awk -F "$(printf '\t')" '$1=="dir" && $2 ~ /\/speed_limit$/ { print $3; exit }' "$_tweak_dir/components.tsv")
    fi
    if [ -n "$_sp_rel" ] && [ -d "$_tweak_dir/$_sp_rel" ]; then
        _sp_dir="$_tweak_dir/$_sp_rel"
    elif [ -d "$_tweak_dir/assets/shims/speed_limit" ]; then
        _sp_dir="$_tweak_dir/assets/shims/speed_limit"
    else
        _sp_dir="$_tweak_dir/assets/speed_limit"
    fi
    if [ ! -d "$_sp_dir" ]; then
        printf '[]'
        return 0
    fi
    (
        for _entry in "$_sp_dir"/*; do
            [ -d "$_entry" ] && [ ! -L "$_entry" ] || continue
            [ -f "$_entry/flavor.conf" ] && [ ! -L "$_entry/flavor.conf" ] || continue
            _name=${_entry##*/}
            case "$_name" in *[!A-Za-z0-9_-]*|'') continue ;; esac
            _prio=$(awk '
                BEGIN { prio = 100 }
                {
                    sub(/#.*/, "")
                    sub(/^[ \t]+/, "")
                    if (substr($0, 1, 1) == "[") exit
                    if ($0 ~ /^priority[ \t]*=[ \t]*[+-]?[0-9]+/) {
                        sub(/^priority[ \t]*=[ \t]*/, "")
                        prio = $0 + 0
                    }
                }
                END { print prio }
            ' "$_entry/flavor.conf")
            printf '%d\t%s\n' "$_prio" "$_name"
        done
    ) | LC_ALL=C sort -t "$(printf '\t')" -k1,1n -k2,2 | awk -F "$(printf '\t')" '
        BEGIN { printf "[" }
        { if (NR > 1) printf ","; printf "\"%s\"", $2 }
        END { printf "]" }
    '
}

mzd_extract_wallpapers_json() {
    _wp_dir="$REPO_DIR/wiki/images/wallpapers"
    if [ ! -d "$_wp_dir" ]; then
        printf '[]'
        return 0
    fi
    printf '['
    find "$_wp_dir" -maxdepth 1 -type f \( -name '*.png' -o -name '*.PNG' \) | LC_ALL=C sort | {
        _wp_first=1
        while IFS= read -r _wp_file; do
            [ -f "$_wp_file" ] && [ ! -L "$_wp_file" ] || continue
            _wp_name=${_wp_file##*/}
            case "$_wp_name" in *\"*|*\\*) continue ;; esac
            _wp_bytes=$(wc -c < "$_wp_file" | tr -d ' \t')
            _wp_b64=$(base64 < "$_wp_file" | tr -d '\r\n')
            [ -n "$_wp_b64" ] || continue
            if [ "$_wp_first" -eq 0 ]; then
                printf ','
            fi
            _wp_first=0
            printf '{"source":"sda1","name":"%s","label":"%s","bytes":%s,"url":"data:image/png;base64,%s"}' \
                "$_wp_name" "$_wp_name" "${_wp_bytes:-0}" "$_wp_b64"
        done
    }
    printf ']'
}

if [ "$USE_EMU" -eq 1 ]; then
    if [ -n "$EMU_PATH" ]; then
        if [ -d "$EMU_PATH" ]; then
            EMU_DIR="$(CDPATH='' cd -- "$EMU_PATH" && pwd)"
        elif [ -d "$REPO_DIR/$EMU_PATH" ]; then
            EMU_DIR="$(CDPATH='' cd -- "$REPO_DIR/$EMU_PATH" && pwd)"
        else
            EMU_DIR="$EMU_PATH"
        fi
    elif [ -d "$REPO_DIR/mzd-emu" ]; then
        EMU_DIR="$REPO_DIR/mzd-emu"
    else
        EMU_DIR="$REPO_DIR/../mzd-emu"
    fi

    if [ ! -d "$EMU_DIR" ]; then
        echo "Error: mzd-emu repository not found at $EMU_DIR" >&2
        echo "Clone mzd-emu from https://github.com/ScorpAL/mzd-emu and copy the /jci folder from your CMU into it." >&2
        echo "You can pass --emu <path>, set MZD_EMU_DIR, or clone into ./mzd-emu or ../mzd-emu." >&2
        exit 1
    fi

    echo "Syncing shared GUI runtime to $EMU_DIR..."
    # The CMU serves the shared GUI from /data_persist (mzd-emu needs a /data_persist/ mount);
    # only the Opera developer hook stays in /data/integration.
    EMU_GUI="$EMU_DIR/data_persist/mzd-tweaks/gui"
    mkdir -p "$EMU_GUI/runtime" "$EMU_DIR/data/integration"
    cp -R "$REPO_DIR/usb/lib/gui-runtime/"* "$EMU_GUI/runtime/"

    # Restore any previously patched OEM/emulator files if .orig backups exist in the emulator.
    for target_rel in /jci/gui/index.html /jci/gui/common/controls/List2/js/List2Ctrl.js /jci/gui/apps/system/controls/MainMenu/js/MainMenuCtrl.js /jci/gui/apps/system/js/systemApp.js /jci/gui/apps/backupparking/js/backupparkingApp.js /client/ui-polyfills.html; do
        if [ -f "$EMU_DIR$target_rel.orig" ]; then
            cp "$EMU_DIR$target_rel.orig" "$EMU_DIR$target_rel"
            rm -f "$EMU_DIR$target_rel.orig"
            echo "Restored original $target_rel in emulator"
        fi
    done
    if [ -f "$REPO_DIR/usb/tweaks/widescreen/assets/animations.tsv" ]; then
        tab=$(printf '\t')
        while IFS="$tab" read -r anim_name _anim_hash _anim_asset; do
            [ -n "$anim_name" ] || continue
            res_rel="/jci/resources/$anim_name"
            if [ -f "$EMU_DIR$res_rel.orig" ]; then
                cp "$EMU_DIR$res_rel.orig" "$EMU_DIR$res_rel"
                rm -f "$EMU_DIR$res_rel.orig"
                echo "Restored original $res_rel in emulator"
            fi
        done < "$REPO_DIR/usb/tweaks/widescreen/assets/animations.tsv"
    fi
    for tweak_manifest in "$REPO_DIR/usb/tweaks/"*/manifest.conf; do
        [ -f "$tweak_manifest" ] || continue
        tweak_root=$(dirname "$tweak_manifest")
        target_rel=$(awk -F= '$1=="target"{print $2; exit}' "$tweak_manifest")
        if [ -n "$target_rel" ] && [ -f "$EMU_DIR$target_rel.orig" ]; then
            cp "$EMU_DIR$target_rel.orig" "$EMU_DIR$target_rel"
            rm -f "$EMU_DIR$target_rel.orig"
            echo "Restored original $target_rel in emulator"
        fi
        comp_file=$(awk -F= '$1=="components"{print $2; exit}' "$tweak_manifest")
        if [ -n "$comp_file" ] && [ -f "$tweak_root/$comp_file" ]; then
            while IFS="$(printf '\t')" read -r c_type c_target _c_rest || [ -n "$c_type" ]; do
                case "$c_type" in ''|'#'*) continue ;; esac
                [ "$c_type" = "patch" ] || continue
                case "$c_target" in
                    /*) c_emu="$EMU_DIR$c_target" ;;
                    *) c_emu="$EMU_DIR/$c_target" ;;
                esac
                if [ -f "$c_emu.orig" ]; then
                    cp "$c_emu.orig" "$c_emu"
                    rm -f "$c_emu.orig" "$c_emu.rej"
                    echo "Restored original $c_target in emulator"
                fi
            done < "$tweak_root/$comp_file"
        fi
    done
    rm -f "$EMU_DIR/jci/gui/common/css/widescreen.css" \
        "$EMU_DIR/jci/fonts/Tipperary_ExtraCondensed.ttf" \
        "$EMU_DIR/jci/fonts/Tipperary_ExtraCondensed-Bold.ttf" \
        "$EMU_DIR/jci/fonts/Tipperary_ExtraCondensed-BoldItalic.ttf" \
        "$EMU_DIR/jci/fonts/Tipperary_ExtraCondensed-Italic.ttf" \
        "$EMU_DIR/jci/fonts/CHN/Tipperary_ExtraCondensed.ttf" \
        "$EMU_DIR/jci/fonts/CHN/Tipperary_ExtraCondensed-Bold.ttf" \
        "$EMU_DIR/jci/fonts/CHN/Tipperary_ExtraCondensed-BoldItalic.ttf" \
        "$EMU_DIR/jci/fonts/CHN/Tipperary_ExtraCondensed-Italic.ttf"

    if [ "$WIDESCREEN" -eq 1 ]; then
        ws_dir="$REPO_DIR/usb/tweaks/widescreen"
        ws_index="$EMU_DIR/jci/gui/index.html"
        ws_patch="$ws_dir/assets/gui-index.patch"
        if [ -f "$ws_index" ] && [ -f "$ws_patch" ]; then
            cp "$ws_index" "$ws_index.orig"
            if patch_log=$(patch -p0 -t -N -i "$ws_patch" "$ws_index" < /dev/null 2>&1); then
                echo "Patched /jci/gui/index.html for widescreen in emulator"
            else
                echo "ERROR: Patching /jci/gui/index.html for widescreen failed:" >&2
                echo "$patch_log" >&2
                exit 1
            fi
        fi
        mkdir -p "$EMU_DIR/jci/gui/common/css" "$EMU_DIR/jci/fonts/CHN"
        cp "$ws_dir/assets/widescreen.css" "$EMU_DIR/jci/gui/common/css/widescreen.css"
        cp "$ws_dir/assets/fonts/Tipperary_ExtraCondensed.ttf" "$EMU_DIR/jci/fonts/CHN/"
        cp "$ws_dir/assets/fonts/Tipperary_ExtraCondensed-Bold.ttf" "$EMU_DIR/jci/fonts/CHN/"
        cp "$ws_dir/assets/fonts/Tipperary_ExtraCondensed-BoldItalic.ttf" "$EMU_DIR/jci/fonts/CHN/"
        cp "$ws_dir/assets/fonts/Tipperary_ExtraCondensed-Italic.ttf" "$EMU_DIR/jci/fonts/CHN/"
        ws_polyfills="$EMU_DIR/client/ui-polyfills.html"
        if [ -f "$ws_polyfills" ]; then
            cp "$ws_polyfills" "$ws_polyfills.orig"
            ws_polyfills_tmp=$(mktemp /tmp/mzd-ui-polyfills.XXXXXX)
            awk '
                BEGIN { q = sprintf("%c", 39) }
                !inserted && /<\/style>/ {
                    print "    @font-face {"
                    print "        font-family: " q "Tipperary ExtraCondensed" q ";"
                    print "        src: url(" q "../fonts/CHN/Tipperary_ExtraCondensed.ttf" q ") format(" q "truetype" q ");"
                    print "        font-weight: normal;"
                    print "        font-style: normal;"
                    print "    }"
                    print "    @font-face {"
                    print "        font-family: " q "Tipperary ExtraCondensed" q ";"
                    print "        src: url(" q "../fonts/CHN/Tipperary_ExtraCondensed-Bold.ttf" q ") format(" q "truetype" q ");"
                    print "        font-weight: bold;"
                    print "        font-style: normal;"
                    print "    }"
                    print "    @font-face {"
                    print "        font-family: " q "Tipperary ExtraCondensed" q ";"
                    print "        src: url(" q "../fonts/CHN/Tipperary_ExtraCondensed-Italic.ttf" q ") format(" q "truetype" q ");"
                    print "        font-weight: normal;"
                    print "        font-style: italic;"
                    print "    }"
                    print "    @font-face {"
                    print "        font-family: " q "Tipperary ExtraCondensed" q ";"
                    print "        src: url(" q "../fonts/CHN/Tipperary_ExtraCondensed-BoldItalic.ttf" q ") format(" q "truetype" q ");"
                    print "        font-weight: bold;"
                    print "        font-style: italic;"
                    print "    }"
                    print "    body.widescreen {"
                    print "        transform: scaleX(1.492537);"
                    print "        transform-origin: 0 0;"
                    print "    }"
                    print "    body.widescreen .List2Ctrl .List2CtrlScrollIndicator {"
                    print "        background-attachment: scroll;"
                    print "        background-position: 0 50%;"
                    print "    }"
                    print "    #emulator-controls {"
                    print "        left: 1224px !important;"
                    print "    }"
                    inserted = 1
                }
                { print }
            ' "$ws_polyfills" > "$ws_polyfills_tmp"
            mv "$ws_polyfills_tmp" "$ws_polyfills"
            echo "Patched /client/ui-polyfills.html with widescreen @font-face rules in emulator"
        fi
        if [ -f "$ws_dir/assets/animations.tsv" ]; then
            tab=$(printf '\t')
            staged_anims=0
            while IFS="$tab" read -r anim_name _anim_hash anim_asset; do
                [ -n "$anim_name" ] && [ -n "$anim_asset" ] || continue
                res_target="$EMU_DIR/jci/resources/$anim_name"
                res_asset="$ws_dir/assets/$anim_asset"
                if [ -f "$res_target" ] && [ -f "$res_asset" ]; then
                    if [ ! -f "$res_target.orig" ]; then
                        cp "$res_target" "$res_target.orig"
                    fi
                    cp "$res_asset" "$res_target"
                    staged_anims=1
                fi
            done < "$ws_dir/assets/animations.tsv"
            if [ "$staged_anims" -eq 1 ]; then
                echo "Staged widescreen animations in emulator"
            fi
        fi
        echo "Staged widescreen CSS, fonts, and animations in emulator"
    fi

    # Overwrite target XML files with fresh copies from src/mazda/cmu/etc directory if they exist in emulator.
    if [ -d "$REPO_DIR/src/mazda/cmu" ] && [ -d "$REPO_DIR/src/mazda/cmu/etc" ]; then
        for fresh_xml in "$REPO_DIR/src/mazda/cmu/etc/"*.xml; do
            [ -f "$fresh_xml" ] || continue
            xml_name=$(basename "$fresh_xml")
            if [ -f "$EMU_DIR/etc/$xml_name" ]; then
                cp "$fresh_xml" "$EMU_DIR/etc/$xml_name"
                rm -f "$EMU_DIR/etc/$xml_name.orig" "$EMU_DIR/etc/$xml_name.rej"
            fi
        done
    fi

    REGISTRY_TMP=$(mktemp /tmp/mzd-registry-records.XXXXXX)
    DEFAULTS_ENTRIES=""
    AA_FLAVORS_JSON=""
    WP_USB_JSON=""

    # Skip the startup disclaimer with the tweak's own patch, unless --show-disclaimer is given.
    DISCLAIMER_ADDED=0
    case "$SHOW_DISCLAIMER: $SELECTED_TWEAKS " in
        1:*|*" disclaimer "*) ;;
        *) SELECTED_TWEAKS="$SELECTED_TWEAKS disclaimer"; DISCLAIMER_ADDED=1 ;;
    esac

    for tid in $SELECTED_TWEAKS; do
        tweak_dir="$REPO_DIR/usb/tweaks/$tid"
        manifest_conf="$tweak_dir/manifest.conf"

        if [ ! -f "$manifest_conf" ]; then
            echo "Error: manifest.conf not found in $tweak_dir" >&2
            rm -f "$REGISTRY_TMP"
            exit 1
        fi

        mzd_manifest_load "$manifest_conf" || {
            echo "Error: Failed to load manifest for $tid" >&2
            rm -f "$REGISTRY_TMP"
            exit 1
        }

        # A files tweak can patch a GUI script next to its other files: assets/<name>.patch for a managed
        # /jci/gui/.../<name>.js. Only that patch is applied; the emulator does not draw native GUI images.
        gui_script=""
        if [ "$TYPE" = "files" ] && [ -f "$tweak_dir/managed-paths.tsv" ]; then
            for patch_file in "$tweak_dir"/assets/*.patch; do
                gui_script=$(awk -F '\t' -v name="$(basename "$patch_file" .patch).js" '
                    $1=="patch" && index($2,"/jci/gui/")==1 {
                        n=split($2,part,"/"); if (part[n]==name) {print $2; exit}
                    }' "$tweak_dir/managed-paths.tsv")
                [ -z "$gui_script" ] || break
            done
        fi

        if [ "$TYPE" = "patch" ] || [ -n "$gui_script" ]; then
            if [ -n "$gui_script" ]; then
                APP=$gui_script
            else
                for patch_file in "$tweak_dir"/assets/*.patch; do break; done
            fi
            case "${APP:-}" in
                /*) emu_target="$EMU_DIR$APP" ;;
                *) emu_target="$EMU_DIR/${APP:-}" ;;
            esac
            if [ -z "${APP:-}" ] || [ ! -f "$emu_target" ] || [ ! -f "$patch_file" ]; then
                echo "Error: Target (${APP:-}) or patch ($patch_file) not found for $tid in emulator." >&2
                rm -f "$REGISTRY_TMP"
                exit 1
            fi
            if [ ! -f "$emu_target.orig" ]; then
                cp "$emu_target" "$emu_target.orig"
                echo "Backed up $APP to $APP.orig"
            fi
            if patch_log=$(patch -p0 -t -N -i "$patch_file" "$emu_target" < /dev/null 2>&1); then
                echo "Patched $APP for $tid in emulator"
            elif [ "$tid" = disclaimer ] && [ "$DISCLAIMER_ADDED" -eq 1 ]; then
                # Not requested by the user: keep the emulator usable with its own file.
                mv "$emu_target.orig" "$emu_target"
                rm -f "$emu_target.rej"
                echo "WARNING: $APP does not take the $tid patch; the emulator keeps its own copy:" >&2
                echo "$patch_log" >&2
            else
                echo "ERROR: Patching $APP for $tid failed:" >&2
                echo "$patch_log" >&2
                rm -f "$REGISTRY_TMP"
                exit 1
            fi
            continue
        fi

        if [ "$TYPE" != "gui-extension" ] && [ -z "${GUI_API:-}" ]; then
            echo "Error: Tweak $tid is neither a GUI extension nor a patch tweak." >&2
            rm -f "$REGISTRY_TMP"
            exit 1
        fi

        if [ -z "${GUI_ENTRYPOINT:-}" ] || [ ! -f "$tweak_dir/$GUI_ENTRYPOINT" ]; then
            echo "Error: GUI entrypoint ($GUI_ENTRYPOINT) not found in $tweak_dir" >&2
            rm -f "$REGISTRY_TMP"
            exit 1
        fi

        echo "Staging $NAME ($tid) assets to $EMU_DIR..."
        mkdir -p "$EMU_GUI/modules/$ID"
        cp "$manifest_conf" "$EMU_GUI/modules/$ID/"
        cp -R "$tweak_dir/assets" "$EMU_GUI/modules/$ID/"

        resident=-; service=-; translations=-
        [ -z "$GUI_RESIDENT" ] || resident="/data_persist/mzd-tweaks/gui/modules/$ID/$GUI_RESIDENT"
        [ -z "$GUI_SERVICE" ] || service=$GUI_SERVICE
        [ -z "$GUI_TRANSLATIONS" ] || translations="/data_persist/mzd-tweaks/gui/modules/$ID/$GUI_TRANSLATIONS"
        printf '%s\t%s\t%s\t/data_persist/mzd-tweaks/gui/modules/%s/%s\t%s\t%s\t%s\n' \
            "$ID" "$GUI_MENU_PATH" "$GUI_LABEL" "$ID" "$GUI_ENTRYPOINT" "$resident" "$service" "$translations" >> "$REGISTRY_TMP"

        t_json=$(mzd_extract_settings_json "$tweak_dir" "$manifest_conf")
        if [ -z "$DEFAULTS_ENTRIES" ]; then
            DEFAULTS_ENTRIES="\"$ID\": $t_json"
        else
            DEFAULTS_ENTRIES="$DEFAULTS_ENTRIES, \"$ID\": $t_json"
        fi
        if [ "$ID" = "android-auto" ]; then
            AA_FLAVORS_JSON=$(mzd_extract_flavors_json "$tweak_dir")
        fi
        if [ "$ID" = "wallpaper-manager" ]; then
            WP_USB_JSON=$(mzd_extract_wallpapers_json)
        fi

        # Ensure persistent config files/directories declared in manifest exist in the emulator
        if [ -n "$CONFIGS" ]; then
            tab=$(printf '\t')
            awk -v base="/tmp/mnt/data_persist" -f "$REPO_DIR/usb/lib/configs.awk" "$manifest_conf" | while IFS="$tab" read -r cfg_key cfg_kind cfg_target cfg_source; do
                emu_cfg_target="$EMU_DIR$cfg_target"
                if [ "$cfg_kind" = "dir" ]; then
                    mkdir -p "$emu_cfg_target"
                    if [ "$cfg_source" != "-" ] && [ -d "$tweak_dir/$cfg_source" ]; then
                        cp -R "$tweak_dir/$cfg_source/"* "$emu_cfg_target/" 2>/dev/null || true
                    fi
                elif [ "$cfg_kind" = "file" ]; then
                    mkdir -p "$(dirname "$emu_cfg_target")"
                    if [ ! -f "$emu_cfg_target" ]; then
                        if [ "$cfg_source" != "-" ] && [ -f "$tweak_dir/$cfg_source" ]; then
                            cp "$tweak_dir/$cfg_source" "$emu_cfg_target"
                            echo "Copied default $cfg_key to emulator persistent storage ($emu_cfg_target)"
                        fi
                    fi
                fi
            done
        fi

        # Ensure saved package settings.conf exists in emulator if the tweak defines settings
        if [ -n "$SETTINGS" ]; then
            EMU_PACKAGE_DIR="$EMU_DIR/tmp/mnt/data_persist/mzd-tweaks/installed/$ID/package"
            mkdir -p "$EMU_PACKAGE_DIR/tweaks/$ID"
            cp "$manifest_conf" "$EMU_PACKAGE_DIR/tweaks/$ID/manifest.conf"
            if [ ! -f "$EMU_PACKAGE_DIR/settings.conf" ]; then
                (
                    . "$REPO_DIR/usb/lib/manifest.sh"
                    . "$REPO_DIR/usb/lib/settings.sh"
                    mzd_manifest_load "$manifest_conf"
                    mzd_settings_normalize "$manifest_conf" > "$EMU_PACKAGE_DIR/settings.conf"
                ) || true
                echo "Initialized settings.conf in emulator ($EMU_PACKAGE_DIR/settings.conf)"
            fi
        fi

        # If the tweak defines components, apply any GUI patches to mzd-emu's files.
        if [ -n "${COMPONENTS:-}" ] && [ -f "$tweak_dir/$COMPONENTS" ]; then
            echo "Applying component patches for $tid to $EMU_DIR..."
            while IFS="$(printf '\t')" read -r comp_type comp_target comp_source comp_rest || [ -n "$comp_type" ]; do
                case "$comp_type" in ''|'#'*) continue ;; esac
                if [ "$comp_type" = "dir" ]; then
                    case "$comp_target" in
                        /*) emu_dir_target="$EMU_DIR$comp_target" ;;
                        *) emu_dir_target="$EMU_DIR/$comp_target" ;;
                    esac
                    if [ -d "$tweak_dir/$comp_source" ]; then
                        rm -rf "$emu_dir_target"
                        mkdir -p "$(dirname "$emu_dir_target")"
                        cp -R "$tweak_dir/$comp_source" "$emu_dir_target"
                        echo "Staged component directory $comp_source to emulator ($emu_dir_target)"
                    fi
                    continue
                fi
                [ "$comp_type" = "patch" ] || continue
                case "$comp_target" in
                    /*) emu_target="$EMU_DIR$comp_target" ;;
                    *) emu_target="$EMU_DIR/$comp_target" ;;
                esac
                patch_file="$tweak_dir/$comp_source"
                if [ -d "$REPO_DIR/src/mazda/cmu" ]; then
                    case "$comp_target" in
                        *.xml)
                            target_name=$(basename "$comp_target")
                            fresh_xml=""
                            if [ -f "$REPO_DIR/src/mazda/cmu/etc/$target_name" ]; then
                                fresh_xml="$REPO_DIR/src/mazda/cmu/etc/$target_name"
                            elif [ -f "$REPO_DIR/src/mazda/cmu$comp_target" ]; then
                                fresh_xml="$REPO_DIR/src/mazda/cmu$comp_target"
                            fi
                            if [ -f "$emu_target" ] && [ -n "$fresh_xml" ] && [ -f "$fresh_xml" ]; then
                                cp "$fresh_xml" "$emu_target"
                                rm -f "$emu_target.orig" "$emu_target.rej"
                            fi
                            ;;
                    esac
                fi
                if [ -f "$emu_target" ] && [ -f "$patch_file" ]; then
                    already_patched=0
                    if grep -q 'mzdTweaks' "$emu_target"; then
                        already_patched=1
                    else
                        patch_check_tmp=$(mktemp "${TMPDIR:-/tmp}/mzd-preview-patch.XXXXXX")
                        cp "$emu_target" "$patch_check_tmp"
                        if patch -p0 -f -R -i "$patch_file" "$patch_check_tmp" < /dev/null >/dev/null 2>&1; then
                            already_patched=1
                        fi
                        rm -f "$patch_check_tmp" "$patch_check_tmp.orig" "$patch_check_tmp.rej"
                    fi
                    if [ "$already_patched" -eq 0 ]; then
                        if [ ! -f "$emu_target.orig" ]; then
                            cp "$emu_target" "$emu_target.orig"
                            echo "Backed up $comp_target to $comp_target.orig"
                        fi
                        if patch_log=$(patch -p0 -t -N -i "$patch_file" "$emu_target" < /dev/null 2>&1); then
                            echo "Patched $comp_target in emulator"
                        else
                            echo "ERROR: Patching $comp_target failed; the preview would run unpatched:" >&2
                            echo "$patch_log" >&2
                            exit 1
                        fi
                    else
                        echo "$comp_target is already patched in emulator"
                    fi
                fi
            done < "$tweak_dir/$COMPONENTS"
        fi
    done

    awk -f "$REPO_DIR/usb/lib/gui-registry.awk" "$REGISTRY_TMP" > "$EMU_GUI/registry.js"
    rm -f "$REGISTRY_TMP"

    # The Lua GUI services do not run in mzd-emu. The hook emulates them, then
    # runs the real boot hook. A hand-written hook is kept once as .orig.
    HOOK="$EMU_DIR/data/integration/developer_mode_GuiConfig.js"
    if [ -f "$HOOK" ] && ! grep -q 'mzdPreviewServiceDefaults' "$HOOK" && [ ! -e "$HOOK.orig" ]; then
        cp "$HOOK" "$HOOK.orig"
        echo "Kept the previous GUI hook as $HOOK.orig"
    fi
    {
        printf '/* Generated by tools/preview-menu.sh --emu. */\n'
        printf 'window.mzdPreviewServiceDefaults = {%s};\n' "$DEFAULTS_ENTRIES"
        if [ -n "$AA_FLAVORS_JSON" ]; then
            printf 'window.mzdPreviewAndroidAutoFlavors = %s;\n' "$AA_FLAVORS_JSON"
        fi
        if [ -n "$WP_USB_JSON" ]; then
            printf 'window.mzdPreviewWallpaperUsbItems = %s;\n' "$WP_USB_JSON"
        fi
        if [ "$FAIL_SAVE" -eq 1 ]; then
            printf 'window.mzdPreviewFailSave = true;\n'
        fi
        if [ "$FAIL_REBOOT" -eq 1 ]; then
            printf 'window.mzdPreviewFailReboot = true;\n'
        fi
        cat "$REPO_DIR/tools/preview-gui-services.js" "$REPO_DIR/usb/lib/gui-runtime/boot.js"
    } > "$HOOK"

    # Inside a VS Code terminal, keep mzd-emu from launching the system browser.
    # Cmd/Ctrl+click on the printed URL goes through VS Code, which honours
    # workbench.externalUriOpeners (Simple Browser), and the "Preview tweak in
    # mzd-emu" launch configuration opens it there automatically.
    if [ "${TERM_PROGRAM:-}" = "vscode" ] && [ -z "${MZD_OPEN_BROWSER:-}" ]; then
        MZD_OPEN_BROWSER=0
        export MZD_OPEN_BROWSER
        echo "VS Code terminal detected: Cmd/Ctrl+click the GUI URL to open it in VS Code."
    fi

    echo "Starting mzd-emu..."
    cd "$EMU_DIR"
    exec npm start
fi

TWEAK_ID="$SELECTED_TWEAKS"
TWEAK_DIR="$REPO_DIR/usb/tweaks/$TWEAK_ID"
MANIFEST_CONF="$TWEAK_DIR/manifest.conf"

if [ ! -f "$MANIFEST_CONF" ]; then
    echo "Error: manifest.conf not found in $TWEAK_DIR" >&2
    exit 1
fi

mzd_manifest_load "$MANIFEST_CONF" || {
    echo "Error: Failed to load manifest for $TWEAK_ID" >&2
    exit 1
}

if [ "$TYPE" != "gui-extension" ] && [ -z "${GUI_API:-}" ]; then
    echo "Error: Tweak $TWEAK_ID is not a GUI extension (requires type=gui-extension or gui_api)." >&2
    exit 1
fi

if [ -z "${GUI_ENTRYPOINT:-}" ] || [ ! -f "$TWEAK_DIR/$GUI_ENTRYPOINT" ]; then
    echo "Error: GUI entrypoint ($GUI_ENTRYPOINT) not found in $TWEAK_DIR" >&2
    exit 1
fi

SETTINGS_JSON=$(mzd_extract_settings_json "$TWEAK_DIR" "$MANIFEST_CONF")
FLAVORS_JSON=$(mzd_extract_flavors_json "$TWEAK_DIR")

if [ -e "$PREVIEW_HTML" ] && [ ! -w "$PREVIEW_HTML" ]; then
    PREVIEW_HTML="/tmp/mzd-menu-preview-$$.html"
fi

TRANSLATIONS_JS=""
if [ -n "${GUI_TRANSLATIONS:-}" ] && [ -f "$TWEAK_DIR/$GUI_TRANSLATIONS" ]; then
    TRANSLATIONS_JS=$(cat "$TWEAK_DIR/$GUI_TRANSLATIONS")
fi

ASSETS_DIR="$TWEAK_DIR/assets"
SDK_FILE="$REPO_DIR/usb/lib/gui-runtime/sdk.js"
SETTINGS_VIEW_FILE="$REPO_DIR/usb/lib/gui-runtime/settings-view.js"
INLINED_ENTRY_HTML=$(sed 's/>[ \t]*</>\
</g' "$TWEAK_DIR/$GUI_ENTRYPOINT" | awk -v assets_dir="$ASSETS_DIR" -v sdk_file="$SDK_FILE" -v settings_view_file="$SETTINGS_VIEW_FILE" '
BEGIN {
    while ((getline l < sdk_file) > 0) sdk = sdk (sdk ? "\n" : "") l
    close(sdk_file)
    while ((getline l < settings_view_file) > 0) settings_view = settings_view (settings_view ? "\n" : "") l
    close(settings_view_file)
}
/<script[ \t]+src="\/data_persist\/mzd-tweaks\/gui\/runtime\/sdk\.js"/ {
    print "<script>\n" sdk "\n</script>"
    skip_script = 1
    next
}
/<script[ \t]+src="\/data_persist\/mzd-tweaks\/gui\/runtime\/settings-view\.js"/ {
    print "<script>\n" settings_view "\n</script>"
    skip_script = 1
    next
}
/<\/script>/ {
    if (skip_script) { skip_script = 0; next }
}
/<link[ \t]+.*rel="stylesheet".*href="[^"]+".*>/ {
    s = $0
    sub(/.*href="/, "", s)
    sub(/".*/, "", s)
    css_file = assets_dir "/" s
    css = ""
    while ((getline l < css_file) > 0) css = css (css ? "\n" : "") l
    close(css_file)
    if (css != "") {
        print "<style>\n" css "\n</style>"
        next
    }
}
/<script[ \t]+src="[^"]+"/ {
    s = $0
    sub(/.*src="/, "", s)
    sub(/".*/, "", s)
    js_file = assets_dir "/" s
    js = ""
    while ((getline l < js_file) > 0) js = js (js ? "\n" : "") l
    close(js_file)
    if (js != "") {
        print "<script>\n" js "\n</script>"
        skip_script = 1
        next
    }
}
{ print }
')

cat << HEADER > "$PREVIEW_HTML"
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>MZD Menu - ${GUI_LABEL:-$ID} (Preview)</title>
<style>
* { box-sizing: border-box; margin: 0; padding: 0; }
body {
    background: #000;
    color: #fff;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    min-height: 100vh;
    margin: 0;
}
#cmu-screen {
    width: 800px;
    height: 480px;
    background: #0c0d0e;
    position: relative;
    overflow: hidden;
    box-shadow: 0 10px 40px rgba(0,0,0,0.8);
    border: 1px solid #222;
}
#cmu-frame {
    width: 800px;
    height: 480px;
    border: 0;
    display: block;
    background: transparent;
}
#cmu-native-menu {
    display: none;
    position: absolute;
    left: 0;
    top: 0;
    width: 800px;
    height: 480px;
    background: #0c0d0e;
    color: #fff;
    overflow: hidden;
    z-index: 10;
}
#cmu-menu-header {
    height: 64px;
    border-bottom: 1px solid #222;
    display: flex;
    align-items: center;
    padding: 0 24px;
}
#cmu-menu-back {
    cursor: pointer;
    font-size: 26px;
    margin-right: 16px;
    user-select: none;
}
#cmu-menu-title {
    font-size: 24px;
    font-weight: 600;
}
#cmu-status-msg {
    margin-left: auto;
    font-size: 14px;
    color: #8899a6;
}
#cmu-menu-list {
    height: 416px;
    overflow-y: auto;
    padding: 8px 0;
}
#preview-help {
    margin-top: 16px;
    color: #8899a6;
    font-size: 14px;
    text-align: center;
    max-width: 800px;
}
#preview-help kbd {
    background: #222;
    padding: 2px 6px;
    border-radius: 4px;
    border: 1px solid #444;
    color: #eee;
}
#cmu-sbn {
    display: none;
    position: absolute;
    top: 1px;
    left: 59px;
    width: 626px;
    height: 58px;
    background-image: url('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAnIAAAA8CAYAAADi41egAAAACXBIWXMAAAsTAAALEwEAmpwYAAAAGXRFWHRTb2Z0d2FyZQBBZG9iZSBJbWFnZVJlYWR5ccllPAAAA4xJREFUeNrs209rE3kcx/GZZPrfiltqQd1lWWXBw4K3vXjYJyYkBR+Aj8YnoF48e/BUFyzbpZa6tuo2sTZ+f/E3Ogl4sjYZeL3gQ9JAL3N685uZsghPbl9biY9bsc3YUmwh1o2VeZ3iq7IAAOC8jab+Psu/pc+PsQ+xk9hBbOfu872TMkfcX7FfY1dj67HVRsx1GvEm4gAALibozhoRN4y9j72J7cdexh5XxeeTuBRxv8d+iW3E1mLLQg4AYOYhl07iBrHj2GFsN/fZXgq5dDv1ao64+lTuUmyxmLy9CgDAxQZdfSJXh9zl3GVHqeFSyKVn4tLt1I0ccWmrOeIAAJi909hKjrh3OeiWUsgt5HBLt1PTSdzq8U+b3Z0//iz2f/7NZQMAmKGt3RfFzWdPq/XXB6nVBrnX0veFFHLdHHPpmbjx7dQccdv93r2+ywcAMDv97fupx3p3Hj2s76Qu53br1i8ydBsbn8SJOACAufDgcOt6/T21W5XXqUOuU0y+nQoAwBzo9+79d7q41Ay5L2sGnLdTAQDm20S3dVwPAIBWKZtVVxRO4wAAWhdznosDAGgpt1YBANqjeQDnGTkAgLYScgAA7VIKOQCAlhNyAABCDgAAIQcAgJADABByAAAIOQAAhBwAgJADAEDIAQAg5AAAEHIAAEIOAAAhBwCAkAMAEHIAAEIOAAAhBwCAkAMAEHIAAEIOAAAhBwCAkAMAEHIAAEIOAAAhBwCAkAMAEHIAAPhOo2bIjVwPAID2BZ0TOQCAFsVb849O40cncwAALQo6J3IAAC2VQu6sMadyAADzq+618eqXHZoxBwDAfJrotvpE7mPsQ/4stnZfFP3t+33XCgBgdqLHrqQmS22W1d2WNqriy/D2f429jx3FVn98Xrh7dO8/AAAA///sfU0OACAIw1j7/6f7AQ8mUeZ4U7K54Vn165/wM/kAAOYb9e9y3W2Z9y7j3t+69wAAwP+vE94w0iU+4bEAAAAASUVORK5CYII=');
    background-position: center;
    background-repeat: no-repeat;
    z-index: 100;
    overflow: hidden;
}
#cmu-sbn-icon {
    position: absolute;
    top: 11px;
    left: 14px;
    width: 37px;
    height: 37px;
    background-image: url('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACUAAAAlCAYAAADFniADAAAAGXRFWHRTb2Z0d2FyZQBBZG9iZSBJbWFnZVJlYWR5ccllPAAAApZJREFUeNrkmM9L40AUx6ehkKO5hCgIDQgeW/+ELlZvdncRjy77B7gFF/+ArvUiRUTrTWR1Pa6gW/+ApP4DNoWt1+RW6GHjYYWCEOc7NMUfSU1qMin4IISZDn2fvHnvzXtDHMcpO/GLRsKIw0k2K5XAYGmvycbVFYlaTMvKp0Xx632vdxwKymi1SGFxkdi2jaFOEpIUTOsO5MlJIgiC2bq+biqKIsWo16TPeiqVsof6lN5oONS8TqfTOefhY3/bbY3q8/xw4dlYj9lCA+l2u3n62g3s6I+lfnlJ9mu1yKHs21u81NBQAFpeWSGyLOub5bIpSZIaJZg0MWEXCoUyfIz617GfT2lIdO7c/MKCMzU9jfE/nglWeO1rqtvbiBAefoY8pgWCEn0iJC6wQFBJyPuAQqjj7MSRNTZQv05P2fmJVDI2UEi0NJ8Ry7JGrjYihQIEYHaq1YHVRpF01FsHK31ZXWWAOBHgYzRzJ2MpKAcEgCAfi0VWl9Xr9eS2D8oB4UIVl5aY1fYPDpKDgvJcLkdy2exgDoCGYTA/4w6FnATlpbW1J/Ou1cJaKx1VGnCVe0XcH7q1bkRysxQcPJPJeEYZthTbhzVhLKW7p/OoaQAOfnR4yJzbKyplRSEndJ3X755QtOL78K1U0v7f3eXfkpv8FMJ6RZoeWHSGzVm0wPqEZvF55fn77EzzKxVN02Qd0PeNjaElJfUptm6vVhu6Dmv8Wq7AUIDBHzUN49Vad2Z2lj2jQv0MChW1uFBeKWG9fXOjoi/rt0Hc5QUUWmlK/LnfKKpog8auNOV0f/Vk+4Ikz+bY1eh0Oy94XAtVtrbCnX1IsNm5OY227/k4gHCg9+/EfjB9oaJCFFW/S4kIpHnf6zGyBwEGAJ2HWLEHNMcuAAAAAElFTkSuQmCC');
    background-position: center;
    background-repeat: no-repeat;
}
#cmu-sbn-text {
    position: absolute;
    top: 0;
    left: 56px;
    width: 550px;
    height: 58px;
    line-height: 58px;
    font-size: 22px;
    font-weight: 500;
    color: #fff;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}
#cmu-dialog {
    display: none;
    position: absolute;
    left: 0;
    top: 0;
    width: 800px;
    height: 480px;
    background: rgba(0, 0, 0, 0.85);
    z-index: 50;
    align-items: center;
    justify-content: center;
}
#cmu-dialog-box {
    width: 620px;
    max-width: 90%;
    background: #1a1c1e;
    border: 1px solid #444;
    border-radius: 6px;
    padding: 24px;
    box-shadow: 0 12px 36px rgba(0, 0, 0, 0.8);
}
#cmu-dialog-title {
    font-size: 22px;
    font-weight: 600;
    margin-bottom: 12px;
    color: #fff;
}
#cmu-dialog-text {
    font-size: 18px;
    line-height: 1.4;
    color: #ddd;
    white-space: pre-line;
    margin-bottom: 20px;
}
#cmu-dialog-buttons {
    display: flex;
    justify-content: flex-end;
    gap: 12px;
}
.cmu-dialog-btn {
    min-width: 110px;
    padding: 10px 20px;
    font-size: 18px;
    font-weight: 600;
    border: 1px solid #555;
    border-radius: 4px;
    background: #2b2e31;
    color: #fff;
    cursor: pointer;
}
.cmu-dialog-btn.primary {
    background: #e52100;
    border-color: #e52100;
}
</style>
</head>
<body>
<div id="cmu-screen">
    <iframe id="cmu-frame"></iframe>
    <div id="cmu-sbn">
        <div id="cmu-sbn-icon"></div>
        <div id="cmu-sbn-text"></div>
    </div>
    <div id="cmu-native-menu">
        <div id="cmu-menu-header">
            <span id="cmu-menu-back">&larr;</span>
            <span id="cmu-menu-title"></span>
            <div id="cmu-status-msg"></div>
        </div>
        <div id="cmu-menu-list"></div>
    </div>
    <div id="cmu-dialog">
        <div id="cmu-dialog-box">
            <div id="cmu-dialog-title"></div>
            <div id="cmu-dialog-text"></div>
            <div id="cmu-dialog-buttons"></div>
        </div>
    </div>
</div>
<div id="preview-help">
    Use <kbd>&uarr;</kbd> <kbd>&darr;</kbd> or <kbd>N</kbd> / <kbd>M</kbd> to rotate multicontroller &bull; <kbd>Enter</kbd> to toggle setting &bull; <kbd>Backspace</kbd> / <kbd>ESC</kbd> for Back
</div>

<script id="tweak-frame-src" type="text/template">
HEADER

printf '%s\n' "$INLINED_ENTRY_HTML" | sed 's#</script>#<\\/script>#g' >> "$PREVIEW_HTML"

cat << 'FOOTER_START' >> "$PREVIEW_HTML"
</script>

<script>
(function() {
FOOTER_START

cat << SCRIPT_VARS >> "$PREVIEW_HTML"
    var tweakId = "$ID";
    var token = "preview";
    var settings = $SETTINGS_JSON;
    var availableFlavors = $FLAVORS_JSON;
    var initialSbnText = "$SBN_TEXT";
    var initialFocus = "$FOCUS_ROW";
    var initialScroll = "$SCROLL_MODE";
    var failSave = $FAIL_SAVE;
    var failReboot = $FAIL_REBOOT;
SCRIPT_VARS

cat << 'FOOTER_BODY' >> "$PREVIEW_HTML"
    var currentMenu = null;
    var focusedIndex = 0;

    window.MzdGuiI18n = {
        registry: {},
        register: function(id, data) {
            this.registry[id] = data;
        }
    };
FOOTER_BODY

if [ -n "$TRANSLATIONS_JS" ]; then
    printf '%s\n' "$TRANSLATIONS_JS" >> "$PREVIEW_HTML"
fi

cat << 'FOOTER_END' >> "$PREVIEW_HTML"
    var frame = document.getElementById('cmu-frame');
    var nativeMenu = document.getElementById('cmu-native-menu');
    var menuTitle = document.getElementById('cmu-menu-title');
    var menuList = document.getElementById('cmu-menu-list');
    var statusMsg = document.getElementById('cmu-status-msg');
    var menuBackBtn = document.getElementById('cmu-menu-back');
    var sbnEl = document.getElementById('cmu-sbn');
    var sbnTextEl = document.getElementById('cmu-sbn-text');
    var sbnTimer = null;
    var dialogEl = document.getElementById('cmu-dialog');
    var dialogTitleEl = document.getElementById('cmu-dialog-title');
    var dialogTextEl = document.getElementById('cmu-dialog-text');
    var dialogButtonsEl = document.getElementById('cmu-dialog-buttons');

    function dialogButtonLabel(btn) {
        if (btn && btn.label) return btn.label;
        var id = (btn && btn.labelId) || '';
        if (id === 'common.Yes') return 'Yes';
        if (id === 'common.No') return 'No';
        if (id === 'common.Ok') return 'OK';
        return (btn && btn.value) ? String(btn.value) : 'OK';
    }

    function renderNativeDialog(dialog) {
        if (!dialogEl) return;
        if (!dialog) {
            dialogEl.style.display = 'none';
            dialogButtonsEl.innerHTML = '';
            return;
        }
        dialogTitleEl.textContent = dialog.title || '';
        dialogTitleEl.style.display = dialog.title ? 'block' : 'none';
        dialogTextEl.textContent = dialog.text || '';
        dialogTextEl.style.fontSize = dialog.smallText ? '16px' : '18px';
        dialogButtonsEl.innerHTML = '';
        var buttons = (dialog.buttons && dialog.buttons.length) ? dialog.buttons : [
            { value: 'no', label: 'No' },
            { value: 'yes', label: 'Yes' }
        ];
        var respType = (tweakId === 'mzd-tweaks') ? 'mzd-tweaks-native-dialog-select' : 'aa-native-dialog-select';
        buttons.forEach(function(btn, idx) {
            var b = document.createElement('button');
            b.type = 'button';
            b.className = 'cmu-dialog-btn' + (idx === buttons.length - 1 ? ' primary' : '');
            b.textContent = dialogButtonLabel(btn);
            b.addEventListener('click', function() {
                dialogEl.style.display = 'none';
                sendToFrame({ type: respType, token: token, value: btn.value });
            });
            dialogButtonsEl.appendChild(b);
        });
        dialogEl.style.display = 'flex';
    }

    function showSbn(text) {
        if (!sbnEl || !sbnTextEl) return;
        var str = String(text || '');
        sbnTextEl.style.fontSize = str.length > 35 ? '17px' : '22px';
        sbnTextEl.textContent = str;
        sbnEl.style.display = 'block';
        window.clearTimeout(sbnTimer);
        sbnTimer = window.setTimeout(function() {
            sbnEl.style.display = 'none';
        }, 5000);
    }

    function getTranslations() {
        var bundle = window.MzdGuiI18n.registry[tweakId];
        return (bundle && bundle.languages && bundle.languages.en_US) || {};
    }

    function renderNativeMenu(menu) {
        currentMenu = menu;
        focusedIndex = typeof menu.index === 'number' ? menu.index : 0;
        if (initialFocus !== '') {
            if (/^\d+$/.test(initialFocus)) {
                focusedIndex = parseInt(initialFocus, 10);
            } else {
                for (var fi = 0; fi < (menu.rows || []).length; fi++) {
                    var r = menu.rows[fi];
                    if (r.id === initialFocus || r.key === initialFocus ||
                        (initialFocus === 'distance' && r.type === 'distance')) {
                        focusedIndex = fi;
                        break;
                    }
                }
            }
            initialFocus = '';
        }
        menuTitle.textContent = menu.title || '';
        menuList.innerHTML = '';
        nativeMenu.style.display = 'block';

        (menu.rows || []).forEach(function(row, idx) {
            var isHint = row.styleMod === 'hint' || row.type === 'hint';
            var isSection = !isHint && row.disabled && row.background === 'lightGrey';
            var item = document.createElement('div');
            item.className = 'menu-item' + (idx === focusedIndex ? ' focused' : '') + (row.disabled ? ' disabled' : '');
            var rowStyle = isHint
                ? 'background:#1f1f1f;color:#bbb;font-size:15px;cursor:default;'
                : (isSection
                    ? 'background:#2a2a2a;color:#fff;font-size:22px;font-weight:bold;cursor:default;'
                    : (idx === focusedIndex
                        ? 'background:#e52100;color:#fff;cursor:pointer;'
                        : (row.disabled ? 'background:transparent;color:#666;cursor:default;' : 'background:transparent;color:#ddd;cursor:pointer;')));
            item.style.cssText = 'min-height:56px;padding:6px 24px;display:flex;align-items:center;border-bottom:1px solid #1a1a1a;font-size:20px;' + rowStyle;

            if (isHint && row.image1 && row.image1.indexOf('Info') !== -1) {
                var infoBadge = document.createElement('span');
                infoBadge.textContent = 'ⓘ';
                infoBadge.style.cssText = 'margin-right:10px;font-size:18px;color:#8ab4f8;';
                item.appendChild(infoBadge);
            }

            var textCol = document.createElement('div');
            textCol.style.cssText = 'flex:1;min-width:0;display:flex;flex-direction:column;justify-content:center;';

            var labelSpan = document.createElement('span');
            labelSpan.textContent = row.label;
            labelSpan.style.cssText = 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;';
            textCol.appendChild(labelSpan);

            if (row.text2) {
                var text2Span = document.createElement('span');
                text2Span.textContent = row.text2;
                text2Span.style.cssText = 'font-size:14px;line-height:1.25;margin-top:2px;color:' +
                    (idx === focusedIndex ? '#eee' : (row.disabled ? '#666' : '#9aa6b2')) +
                    ';overflow:hidden;text-overflow:ellipsis;white-space:nowrap;';
                textCol.appendChild(text2Span);
            }

            item.appendChild(textCol);

            if (row.detail) {
                var detailSpan = document.createElement('span');
                detailSpan.textContent = row.detail;
                detailSpan.style.cssText = 'margin-left:16px;font-size:18px;color:' + (idx === focusedIndex ? '#fff' : '#888') + ';';
                item.appendChild(detailSpan);
            }

            if (row.spinner) {
                var spinSpan = document.createElement('span');
                spinSpan.textContent = '↻';
                spinSpan.style.cssText = 'margin-left:12px;font-size:18px;color:#ffd54f;';
                item.appendChild(spinSpan);
            }

            if (row.itemStyle === 'styleOnOff' || (row.checkable && !row.radio)) {
                var toggle = document.createElement('span');
                toggle.textContent = row.checked ? '[ON]' : '[OFF]';
                toggle.style.cssText = 'margin-left:16px;font-size:16px;font-weight:bold;padding:2px 8px;border-radius:3px;' +
                    (row.checked ? (idx === focusedIndex ? 'background:#fff;color:#e52100;' : 'background:#2e7d32;color:#fff;') :
                                   (idx === focusedIndex ? 'background:#333;color:#fff;' : 'background:#444;color:#aaa;'));
                item.appendChild(toggle);
            } else if (row.checkable && row.radio) {
                var radio = document.createElement('span');
                radio.textContent = row.checked ? '●' : '○';
                radio.style.cssText = 'margin-left:16px;font-size:20px;';
                item.appendChild(radio);
            } else if (row.itemStyle === 'styleStep') {
                var stepContainer = document.createElement('div');
                stepContainer.style.cssText = 'display:flex;align-items:center;gap:12px;margin-left:16px;';

                var stepButtonCss = 'width:32px;height:32px;line-height:30px;text-align:center;font-size:20px;font-weight:bold;cursor:pointer;border-radius:4px;border:1px solid #555;background:#333;color:#fff;padding:0;';
                var minusBtn = document.createElement('button');
                minusBtn.textContent = '−';
                minusBtn.style.cssText = stepButtonCss;

                var valSpan = document.createElement('span');
                valSpan.textContent = row.value != null ? row.value : '';
                valSpan.style.cssText = 'min-width:36px;text-align:center;font-weight:bold;font-size:18px;';

                var plusBtn = document.createElement('button');
                plusBtn.textContent = '+';
                plusBtn.style.cssText = stepButtonCss;

                minusBtn.addEventListener('click', function(e) {
                    e.stopPropagation();
                    stepRow(row, idx, -1);
                });

                plusBtn.addEventListener('click', function(e) {
                    e.stopPropagation();
                    stepRow(row, idx, 1);
                });

                stepContainer.appendChild(minusBtn);
                stepContainer.appendChild(valSpan);
                stepContainer.appendChild(plusBtn);
                item.appendChild(stepContainer);
            } else if (row.image1 && row.image1.indexOf('Checkmark') !== -1) {
                var checkSpan = document.createElement('span');
                checkSpan.textContent = '✓';
                checkSpan.style.cssText = 'margin-left:16px;font-size:20px;font-weight:bold;';
                item.appendChild(checkSpan);
            } else if (row.caret) {
                var caret = document.createElement('span');
                caret.innerHTML = '&rsaquo;';
                caret.style.cssText = 'margin-left:16px;font-size:24px;';
                item.appendChild(caret);
            }

            if (!row.disabled) {
                item.addEventListener('click', function() {
                    setFocus(idx);
                    sendSelect(idx);
                });
                item.addEventListener('mouseenter', function() {
                    setFocus(idx);
                });
            }
            menuList.appendChild(item);
        });

        var activeEl = menuList.children[focusedIndex];
        if (initialScroll === 'bottom') {
            menuList.scrollTop = menuList.scrollHeight;
        } else if (initialScroll === 'start' || initialScroll === 'top') {
            if (activeEl) activeEl.scrollIntoView({ block: 'start' });
        } else if (activeEl) {
            activeEl.scrollIntoView({ block: 'nearest' });
        }
    }

    function setFocus(idx) {
        if (!currentMenu || !currentMenu.rows || !currentMenu.rows.length) return;
        var total = currentMenu.rows.length;
        idx = (idx % total + total) % total;
        focusedIndex = idx;
        for (var i = 0; i < menuList.children.length; i++) {
            var row = currentMenu.rows[i] || {};
            var isHint = row.styleMod === 'hint' || row.type === 'hint';
            var isSection = !isHint && row.disabled && row.background === 'lightGrey';
            var el = menuList.children[i];
            var isFocus = (i === focusedIndex);
            if (isHint) {
                el.style.background = '#1f1f1f';
                el.style.color = '#bbb';
            } else if (isSection) {
                el.style.background = '#2a2a2a';
                el.style.color = '#fff';
            } else if (isFocus) {
                el.style.background = '#e52100';
                el.style.color = '#fff';
            } else if (row.disabled) {
                el.style.background = 'transparent';
                el.style.color = '#666';
            } else {
                el.style.background = 'transparent';
                el.style.color = '#ddd';
            }
        }
        sendToFrame({ type: (tweakId === 'mzd-tweaks' ? 'mzd-tweaks-native-focus' : 'aa-native-focus'), token: token, index: focusedIndex });
        var activeEl = menuList.children[focusedIndex];
        if (activeEl) activeEl.scrollIntoView({ block: 'nearest' });
    }

    function stepRow(row, idx, direction) {
        var inc = typeof row.increment === 'number' ? row.increment : 1;
        var value = row.value + direction * inc;
        if (typeof row.min === 'number' && value < row.min) { return; }
        if (typeof row.max === 'number' && value > row.max) { return; }
        row.value = value;
        var el = menuList.children[idx];
        if (el) {
            var valSpan = el.querySelector('span[style*="min-width"]');
            if (valSpan) { valSpan.textContent = value; }
        }
        sendSelect(idx, { value: value, finalAdjustment: false });
    }

    function sendSelect(idx, params) {
        var reqType = (tweakId === 'mzd-tweaks') ? 'mzd-tweaks-native-select' : 'aa-native-select';
        var msg = { type: reqType, token: token, index: idx };
        if (params) { msg.params = params; }
        sendToFrame(msg);
    }

    function sendBack() {
        sendToFrame({ type: 'mzd-gui-input', token: token, action: 'back', phase: 'step' });
    }

    function sendToFrame(data) {
        if (frame && frame.contentWindow) {
            frame.contentWindow.postMessage(data, '*');
        }
    }

    menuBackBtn.addEventListener('click', sendBack);

    var applied = {};
    var rebootRequired = false;
    var saving = false;
    var pendingKeys = [];

    function rememberBaseline(key) {
        if (!Object.prototype.hasOwnProperty.call(applied, key)) {
            applied[key] = settings[key];
        }
    }

    function isRebootRequired() {
        for (var key in applied) {
            if (Object.prototype.hasOwnProperty.call(applied, key) && settings[key] !== applied[key]) {
                return true;
            }
        }
        return false;
    }

    window.addEventListener('message', function(event) {
        var data = event.data;
        if (!data) return;

        if (data.type === 'mzd-gui-language-request') {
            sendToFrame({
                type: 'mzd-gui-language',
                token: data.token || token,
                value: {
                    language: 'en_US',
                    direction: 'ltr',
                    texts: getTranslations()
                }
            });
        } else if (data.type === 'aa-request' || data.type === 'mzd-tweaks-request') {
            var act = data.action;
            var respType = (data.type === 'mzd-tweaks-request') ? 'mzd-tweaks-response' : 'aa-response';
            var currentLimits = function() {
                if (tweakId === 'mzd-tweaks') {
                    return { fuel_ending_delay: { min: 5, max: 30, step: 1 } };
                }
                return {
                    resolution_dpi: { min: 100, max: 240, step: 1 },
                    aa_speed_limit_flavors: availableFlavors.slice()
                };
            };
            if (act === 'get' || act === 'sync') {
                sendToFrame({
                    type: respType,
                    token: data.token || token,
                    id: data.id,
                    state: settings,
                    limits: currentLimits(),
                    unavailable: {},
                    rebootRequired: rebootRequired,
                    restart_required: rebootRequired,
                    saving: saving,
                    pending: pendingKeys,
                    error: ''
                });
            } else if (act === 'set' || act === 'save') {
                var isBatch = (act === 'save');
                var primaryKey = (data.payload && data.payload.key) ? data.payload.key : (isBatch ? 'wireless' : '');
                var isWirelessKey = (primaryKey === 'wireless' || primaryKey === 'aa_iface' || primaryKey === 'aa_channel');
                var saveDelay = (primaryKey === 'resolution_dpi' || isWirelessKey || isBatch) ? 1500 : 0;
                if (saveDelay > 0 && primaryKey) {
                    saving = true;
                    pendingKeys = [primaryKey];
                    sendToFrame({
                        type: respType,
                        token: data.token || token,
                        id: data.id,
                        state: settings,
                        limits: currentLimits(),
                        unavailable: {},
                        rebootRequired: rebootRequired,
                        restart_required: rebootRequired,
                        saving: true,
                        pending: pendingKeys,
                        error: ''
                    });
                }
                window.setTimeout(function () {
                    saving = false;
                    pendingKeys = [];
                    if (failSave) {
                        showSbn('Failed to save settings');
                        sendToFrame({
                            type: respType,
                            token: data.token || token,
                            id: data.id,
                            state: settings,
                            limits: currentLimits(),
                            unavailable: {},
                            rebootRequired: rebootRequired,
                            restart_required: rebootRequired,
                            saving: false,
                            pending: [],
                            error: 'Failed to save settings'
                        });
                    } else {
                        if (isBatch && data.payload && data.payload.settings && typeof data.payload.settings === 'object') {
                            for (var bk in data.payload.settings) {
                                if (Object.prototype.hasOwnProperty.call(data.payload.settings, bk)) {
                                    rememberBaseline(bk);
                                    settings[bk] = data.payload.settings[bk];
                                }
                            }
                        } else if (data.payload && data.payload.key !== undefined) {
                            rememberBaseline(data.payload.key);
                            settings[data.payload.key] = data.payload.value;
                            if ((data.payload.key === 'audio_order' || data.payload.key === 'main_menu_order') && typeof data.payload.value === 'object' && data.payload.value !== null) {
                                for (var aok in data.payload.value) {
                                    if (Object.prototype.hasOwnProperty.call(data.payload.value, aok)) {
                                        settings[data.payload.key + '.' + aok] = data.payload.value[aok];
                                    }
                                }
                            }
                        }
                        rebootRequired = isRebootRequired();
                        sendToFrame({
                            type: respType,
                            token: data.token || token,
                            id: data.id,
                            state: settings,
                            limits: currentLimits(),
                            unavailable: {},
                            rebootRequired: rebootRequired,
                            restart_required: rebootRequired,
                            saving: false,
                            pending: [],
                            error: ''
                        });
                    }
                }, saveDelay);
            } else if (act === 'reboot') {
                if (failReboot) {
                    showSbn('Hold NAV + MUTE to reboot');
                } else {
                    showSbn('Rebooting...');
                    window.setTimeout(function() { window.location.reload(); }, 1500);
                }
            }
        } else if (data.type === 'aa-native-render' || data.type === 'mzd-tweaks-native-render') {
            renderNativeMenu(data.menu);
        } else if (data.type === 'aa-native-dialog' || data.type === 'mzd-tweaks-native-dialog') {
            renderNativeDialog(data.dialog);
        } else if (data.type === 'aa-native-release' || data.type === 'mzd-tweaks-native-release') {
            nativeMenu.style.display = 'none';
            currentMenu = null;
            if (rebootRequired) { showSbn('Reboot to apply changes'); }
        } else if (data.type === 'mzd-gui-home' || data.type === 'aa-native-home' || data.type === 'mzd-tweaks-native-home') {
            if (nativeMenu.style.display !== 'none') {
                nativeMenu.style.display = 'none';
                currentMenu = null;
            }
            if (statusMsg) statusMsg.textContent = 'Home';
        } else if (data.type === 'aa-native-input' || data.type === 'mzd-tweaks-native-input') {
            var inputAct = data.action;
            if (data.phase !== 'release' && currentMenu && nativeMenu.style.display !== 'none') {
                if (inputAct === 'up' || inputAct === 'rotateLeft') {
                    setFocus(focusedIndex - 1);
                } else if (inputAct === 'down' || inputAct === 'rotateRight') {
                    setFocus(focusedIndex + 1);
                } else if (inputAct === 'left' || inputAct === 'right') {
                    var curRow = currentMenu.rows && currentMenu.rows[focusedIndex];
                    if (curRow && curRow.itemStyle === 'styleStep') {
                        stepRow(curRow, focusedIndex, inputAct === 'right' ? 1 : -1);
                    }
                } else if (inputAct === 'select') {
                    var curRow = currentMenu.rows && currentMenu.rows[focusedIndex];
                    if (curRow && curRow.itemStyle === 'styleStep') {
                        sendSelect(focusedIndex, { value: curRow.value, finalAdjustment: true });
                    } else {
                        sendSelect(focusedIndex);
                    }
                } else if (inputAct === 'back') {
                    sendBack();
                }
            }
        } else if (data.type === 'aa-sbn' || data.type === 'mzd-tweaks-sbn') {
            showSbn(data.text);
        } else if (data.type === 'aa-sbn-end' || data.type === 'mzd-tweaks-sbn-end') {
            if (sbnEl) sbnEl.style.display = 'none';
        } else if (data.type === 'mzd-gui-close') {
            if (nativeMenu.style.display !== 'none') {
                nativeMenu.style.display = 'none';
                currentMenu = null;
            }
            if (statusMsg) statusMsg.textContent = 'Closed';
        }
    });

    window.addEventListener('keydown', function(e) {
        var code = e.keyCode;
        var map = {38:'up', 40:'down', 37:'left', 39:'right', 13:'select', 77:'rotateRight', 78:'rotateLeft', 27:'back', 8:'back', 36:'home', 72:'home'};
        var act = map[code];
        if (!act) return;
        e.preventDefault();

        sendToFrame({ type: 'mzd-gui-input', token: token, action: act, phase: 'press' });
    });

    window.addEventListener('keyup', function(e) {
        var code = e.keyCode;
        var map = {38:'up', 40:'down', 37:'left', 39:'right', 13:'select', 77:'rotateRight', 78:'rotateLeft', 27:'back', 8:'back', 36:'home', 72:'home'};
        var act = map[code];
        if (!act) return;
        sendToFrame({ type: 'mzd-gui-input', token: token, action: act, phase: 'release' });
    });

    if (initialSbnText) {
        showSbn(initialSbnText);
    }

    var doc = frame.contentWindow.document;
    doc.open();
    doc.write('<script>window.location.hash="mzdgui=' + token + '";<\/script>' +
        document.getElementById('tweak-frame-src').textContent.replace(/<\\\/script>/g, '<\/script>'));
    doc.close();
})();
</script>
</body>
</html>
FOOTER_END

echo "Generated preview HTML at: $PREVIEW_HTML"

if [ "$TAKE_SCREENSHOT" -eq 1 ]; then
    CHROME_BIN="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
    if [ ! -x "$CHROME_BIN" ]; then
        CHROME_BIN=$(command -v google-chrome 2>/dev/null || command -v chromium 2>/dev/null || true)
    fi
    if [ -z "$CHROME_BIN" ] || [ ! -x "$CHROME_BIN" ]; then
        echo "Error: Google Chrome or Chromium executable not found." >&2
        exit 1
    fi
    OUT_FILE="${SCREENSHOT_OUT:-/tmp/mzd-menu-screenshot.png}"
    PROFILE_DIR=$(mktemp -d /tmp/chrome-preview-profile.XXXXXX)
    "$CHROME_BIN" --headless=new --user-data-dir="$PROFILE_DIR" --virtual-time-budget=2000 --screenshot="$OUT_FILE" --window-size=800,480 --no-sandbox "file://$PREVIEW_HTML"
    rm -rf "$PROFILE_DIR"
    echo "Screenshot saved to: $OUT_FILE"
fi

if [ "$NO_OPEN" -eq 0 ] && [ "$TAKE_SCREENSHOT" -eq 0 ]; then
    if [ "$(uname)" = "Darwin" ]; then
        open "$PREVIEW_HTML"
    elif command -v xdg-open >/dev/null 2>&1; then
        xdg-open "$PREVIEW_HTML"
    fi
fi
