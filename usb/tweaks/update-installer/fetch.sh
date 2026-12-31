#!/bin/sh
# HTTPS downloads through "openssl s_client"; the CMU's curl has no SSL support.
# The peer certificate is not trusted (the CMU clock starts in 1970), so callers
# must verify the signature of everything they use. With UPDATE_VERIFIED_TLS set,
# UPDATE_CURL sends the requests instead and refuses an invalid certificate.
UPDATE_STALL_SECONDS=${UPDATE_STALL_SECONDS:-30}
UPDATE_ANSWER_MAX_KB=256
UPDATE_SIGNATURE_MAX_KB=64
UPDATE_ARCHIVE_MAX_KB=24576

update_url_host() {
    case "$1" in https://*) ;; *) return 1 ;; esac
    url_rest=${1#https://}
    url_host=${url_rest%%/*}
    case "$url_host" in ''|-*|*[!a-zA-Z0-9.-]*) return 1 ;; esac
    printf '%s\n' "$url_host"
}
update_url_path() {
    url_rest=${1#https://}
    case "$url_rest" in */*) url_path=/${url_rest#*/} ;; *) url_path=/ ;; esac
    case "$url_path" in *[![:graph:]]*) return 1 ;; esac
    printf '%s\n' "$url_path"
}
update_http_status() {
    awk 'NR == 1 {if ($1 ~ /^HTTP\//) print $2; exit}' "$1"
}
update_http_header() {
    LC_ALL=C awk -v want="$1:" '
        {sub(/\r$/, "")}
        $0 == "" {exit}
        tolower(substr($0, 1, length(want))) == want {
            value = substr($0, length(want) + 1)
            sub(/^[ \t]+/, "", value)
            print value
            exit
        }
    ' "$2"
}
update_http_body() {
    carriage_return=$(printf '\r')
    {
        while IFS= read -r http_line; do
            [ "${http_line%"$carriage_return"}" ] || break
        done
        cat
    } < "$1"
}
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
update_openssl_supported() {
    case "$1" in 'OpenSSL 0.'*|'OpenSSL 1.0.0'*) return 1 ;; 'OpenSSL '[1-9]*) return 0 ;; *) return 1 ;; esac
}

# update_transfer URL FILE MESSAGE MAX_KB
update_transfer() {
    transfer_host=$(update_url_host "$1") && transfer_path=$(update_url_path "$1") || {
        printf 'The server sent an unsupported address.\n' >&2; return 1;
    }
    # Without Accept, GitHub answers a missing file with a page larger than the limits.
    printf 'GET %s HTTP/1.0\r\nHost: %s\r\nUser-Agent: mzd-tweaks-updater\r\nAccept: */*\r\nConnection: close\r\n\r\n' \
        "$transfer_path" "$transfer_host" > "$UPDATE_TMP/request" || return 1
    rm -f "$2"; touch "$2" || return 1
    # ulimit counts 512-byte blocks; the kernel then stops a server that never stops sending.
    (
        ulimit -f "$(($4 * 2))" || exit 1
        [ -z "${UPDATE_VERIFIED_TLS:-}" ] ||
            exec "$UPDATE_CURL" -q -sS -i --http1.0 --proto '=https' --noproxy '*' -A mzd-tweaks-updater "$1"
        exec openssl s_client -quiet -connect "$transfer_host:443" -servername "$transfer_host"
    ) < "$UPDATE_TMP/request" > "$2" 2> "$UPDATE_TMP/connection.log" &
    UPDATE_CHILD=$!
    transfer_last=0; transfer_idle=0; transfer_total=''
    while kill -0 "$UPDATE_CHILD" 2>/dev/null; do
        sleep 1
        transfer_size=$(stat -c %s "$2") || transfer_size=0
        if [ "$transfer_size" -gt "$transfer_last" ]; then
            transfer_last=$transfer_size; transfer_idle=0
            [ -n "$transfer_total" ] || transfer_total=$(update_http_header content-length "$2")
            case "$transfer_total" in ''|*[!0-9]*) transfer_total='' ;; esac
            mzd_export_progress "$((transfer_size / 1024))" "$((${transfer_total:-0} / 1024))" "$3"
        else
            transfer_idle=$((transfer_idle + 1))
        fi
        if [ "$transfer_idle" -ge "$UPDATE_STALL_SECONDS" ]; then
            kill "$UPDATE_CHILD" 2>/dev/null
            wait "$UPDATE_CHILD" 2>/dev/null
            UPDATE_CHILD=''
            printf 'The connection to %s stopped responding.\n' "$transfer_host" >&2
            return 1
        fi
    done
    wait "$UPDATE_CHILD" 2>/dev/null
    transfer_code=$?
    UPDATE_CHILD=''
    if [ -n "${UPDATE_VERIFIED_TLS:-}" ]; then
        case "$transfer_code" in 60|77)
            cat "$UPDATE_TMP/connection.log"
            printf 'Could not verify that the answer comes from %s. Nothing was changed.\n' "$transfer_host" >&2
            return 1 ;;
        esac
    fi
    [ "$(stat -c %s "$2")" -lt "$(($4 * 1024))" ] || {
        printf '%s sent more data than expected. Nothing was changed.\n' "$transfer_host" >&2
        return 1
    }
    [ -s "$2" ] || {
        printf 'No answer from %s. Connection log:\n' "$transfer_host"
        cat "$UPDATE_TMP/connection.log"
        printf 'Could not connect to %s. Check that the car'\''s Wi-Fi has internet access.\n' "$transfer_host" >&2
        return 1
    }
}

# update_fetch URL FILE MESSAGE MAX_KB: follow redirects and store the response body.
# Returns 4 when the file does not exist on the server.
update_fetch() {
    fetch_url=$1; fetch_hops=0
    while :; do
        update_transfer "$fetch_url" "$2.raw" "$3" "$4" || return 1
        fetch_status=$(update_http_status "$2.raw")
        printf 'HTTP %s from %s\n' "${fetch_status:-unknown}" "$(update_url_host "$fetch_url")"
        case "$fetch_status" in
            200) break ;;
            301|302|303|307|308) ;;
            404) return 4 ;;
            *) printf 'Unexpected answer from the server (HTTP %s).\n' "${fetch_status:-unknown}" >&2; return 1 ;;
        esac
        fetch_hops=$((fetch_hops + 1))
        [ "$fetch_hops" -le 5 ] || { printf 'Too many redirects.\n' >&2; return 1; }
        fetch_url=$(update_http_header location "$2.raw")
    done
    fetch_length=$(update_http_header content-length "$2.raw")
    update_http_body "$2.raw" > "$2" || { printf 'Could not write the download.\n' >&2; return 1; }
    rm -f "$2.raw"
    [ "$(stat -c %s "$2")" = "$fetch_length" ] || { printf 'The download is incomplete. Try again.\n' >&2; return 1; }
}
update_latest_tag() {
    update_transfer "https://github.com/$1/releases/latest" "$UPDATE_TMP/latest" "$2" "$UPDATE_ANSWER_MAX_KB" || return 1
    latest_status=$(update_http_status "$UPDATE_TMP/latest")
    printf 'HTTP %s from github.com\n' "${latest_status:-unknown}"
    UPDATE_TAG=$(update_tag_from_url "$(update_http_header location "$UPDATE_TMP/latest")") || {
        printf 'Could not read the latest release (HTTP %s).\n' "${latest_status:-unknown}" >&2; return 1;
    }
}
