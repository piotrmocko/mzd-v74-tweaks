#!/bin/sh
# HTTPS downloads through the curl in assets/, which verifies certificates.
UPDATE_STALL_SECONDS=${UPDATE_STALL_SECONDS:-30}
UPDATE_ANSWER_MAX_KB=256
UPDATE_SIGNATURE_MAX_KB=64
UPDATE_ARCHIVE_MAX_KB=24576

update_tag_from_url() {
    case "$1" in */releases/tag/*) ;; *) return 1 ;; esac
    printf '%s\n' "${1##*/releases/tag/}" |
        awk '/^[0-9]+[.][0-9]+[.][0-9]+$/ {print; found=1} END {exit !found}'
}
update_is_newer() {
    printf '%s\n%s\n' "$1" "$2" | awk -F. '
        NR == 1 {for (i = 1; i <= 3; i++) candidate[i] = $i + 0}
        NR == 2 {
            for (i = 1; i <= 3; i++) if (candidate[i] != $i + 0) {newer = candidate[i] > $i + 0; break}
        }
        END {exit !newer}
    '
}
# Size of the last answer in a curl header dump; 0 while it is unknown.
update_total_kb() {
    awk 'tolower($1) == "content-length:" {bytes = $2} END {print int(bytes / 1024)}' "$1"
}

update_progress_loop() {
    while kill -0 "$UPDATE_CHILD" 2>/dev/null; do
        fetch_size=$(stat -c %s "$1" 2>/dev/null) || fetch_size=0
        mzd_export_progress "$((fetch_size / 1024))" "$(update_total_kb "$UPDATE_TMP/headers")" "$2"
        sleep 1
    done
}

# The program runs from RAM, so it does not depend on how the USB drive is mounted.
update_curl_prepare() {
    [ ! -x "$UPDATE_TMP/curl" ] || return 0
    mzd_asset_readable "$HERE/assets/cacert.pem" && mzd_asset_readable "$HERE/assets/curl" &&
        cp "$HERE/assets/curl" "$UPDATE_TMP/curl.part" && chmod 700 "$UPDATE_TMP/curl.part" &&
        mv "$UPDATE_TMP/curl.part" "$UPDATE_TMP/curl" && return 0
    printf 'Cannot start the download program. Restart the car and try again. If that does not help, copy MZD Installer to this USB drive again on a computer.\n' >&2
    return 1
}

# update_fetch URL FILE MESSAGE MAX_KB [CURL_OPTION...]
# Sets UPDATE_ANSWER to the last HTTP status and address.
# Returns 4 when the file does not exist on the server.
update_fetch() {
    fetch_url=$1; fetch_file=$2; fetch_message=$3; fetch_max=$(($4 * 1024)); shift 4
    update_curl_prepare || return 1
    rm -f "$fetch_file"; : > "$UPDATE_TMP/headers" || return 1
    "$UPDATE_TMP/curl" -q -fsSL --cacert "$HERE/assets/cacert.pem" --max-redirs 5 --proto '=https' --noproxy '*' -A mzd-tweaks-updater --max-filesize "$fetch_max" \
        --connect-timeout "$UPDATE_STALL_SECONDS" --speed-limit 1 --speed-time "$UPDATE_STALL_SECONDS" \
        -D "$UPDATE_TMP/headers" -o "$fetch_file" -w '%{http_code} %{url_effective}' "$@" "$fetch_url" \
        > "$UPDATE_TMP/answer" 2> "$UPDATE_TMP/curl.log" &
    UPDATE_CHILD=$!
    # Its last sleep outlives it and must not keep the worker's output open.
    update_progress_loop "$fetch_file" "$fetch_message" > /dev/null 2>&1 3>&- 4>&- &
    UPDATE_TICKER=$!
    wait "$UPDATE_CHILD"
    fetch_code=$?
    UPDATE_CHILD=''
    kill "$UPDATE_TICKER" 2>/dev/null
    wait "$UPDATE_TICKER" 2>/dev/null
    UPDATE_TICKER=''
    UPDATE_ANSWER=$(cat "$UPDATE_TMP/answer")
    printf 'HTTP %s, curl exit %s: %s\n' "${UPDATE_ANSWER%% *}" "$fetch_code" "$fetch_url"
    case "$fetch_code:$UPDATE_ANSWER" in
        0:*) return 0 ;;
        22:404*) return 4 ;;
        60:*|77:*) printf 'Could not verify that the answer comes from GitHub. Nothing was changed. The car may have no valid date: turn on GPS sync in its settings and wait for a signal. If that does not help, update the USB drive on a computer.\n' >&2 ;;
        *) printf 'The download from GitHub failed. Check that the car'\''s Wi-Fi has internet access.\n%s\n' "$(cat "$UPDATE_TMP/curl.log")" >&2 ;;
    esac
    return 1
}
# /releases/latest redirects to the page of the newest release, so the headers are enough.
update_latest_tag() {
    update_fetch "https://github.com/$1/releases/latest" "$UPDATE_TMP/latest" "$2" "$UPDATE_ANSWER_MAX_KB" -I ||
        [ "$?" = 4 ] || return 1
    UPDATE_TAG=$(update_tag_from_url "${UPDATE_ANSWER#* }") || { printf 'There is no release in %s.\n' "$1" >&2; return 1; }
}
