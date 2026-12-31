#!/bin/sh
# Runs the shipped ARM curl under qemu-arm against local test servers, with a fake RTC.
# Usage (Linux, as root; needs qemu-user-static and openssl):
#   sh tests/tweaks/curl-ssl/tls.sh [path/to/m3-toolchain] [online]
# "online" also downloads from github.com with the shipped CA certificates.
set -eu
ROOT=$(CDPATH= cd "$(dirname "$0")/../../.." && pwd)
TC="${1:-$ROOT/src/mazda/m3-toolchain}"
ASSETS="$ROOT/usb/tweaks/curl-ssl/assets"
CA=/tmp/mnt/data_persist/mzd-tweaks/curl-ssl/cacert.pem
RTC=/sys/class/rtc/rtc0/since_epoch
DAY=86400

work=$(mktemp -d)
servers=
trap 'kill $servers 2>/dev/null || :; rm -rf "$work"' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

# In a chroot, so that a missing RTC file is missing and not the one of this machine.
car="$work/car"
mkdir -p "$car/dev" "$car/etc" "$car$(dirname "$RTC")" "$car$(dirname "$CA")"
cp -a "$TC/arm-cortexa9_neon-linux-gnueabi/sysroot/lib" "$car/lib"
cp "$(command -v qemu-arm-static)" "$car/qemu"
cp "$ASSETS/curl" "$car/curl"
chmod 755 "$car/curl"
mknod "$car/dev/null" c 1 3
mknod "$car/dev/urandom" c 1 9
cp /etc/resolv.conf "$car/etc/"
printf 'hosts: files dns\n' > "$car/etc/nsswitch.conf"
printf '127.0.0.1 good.test other.test\n' > "$car/etc/hosts"

cd "$work"
openssl req -x509 -newkey rsa:2048 -nodes -keyout ca.key -out ca.pem -days 3000 -subj /CN=test-ca 2>/dev/null
openssl req -newkey rsa:2048 -nodes -keyout good.key -out good.csr -subj /CN=good.test 2>/dev/null
printf 'subjectAltName=DNS:good.test\n' > good.ext
openssl x509 -req -in good.csr -CA ca.pem -CAkey ca.key -CAcreateserial -days 5 -extfile good.ext -out good.pem 2>/dev/null
openssl s_server -accept 4433 -cert good.pem -key good.key -www >/dev/null 2>&1 &
servers=$!
tries=0
until openssl s_client -connect 127.0.0.1:4433 </dev/null >/dev/null 2>&1; do
    tries=$((tries + 1))
    [ "$tries" -lt 50 ] || { echo "ERROR: the test server did not start" >&2; exit 1; }
    sleep 0.2
done

failed=0
# check NAME EXPECTED-EXIT-CODE EXPECTED-TEXT CURL-ARGUMENT...
check() {
    name=$1; expected=$2; text=$3; shift 3
    code=0
    output=$(chroot "$car" /qemu /curl -q -sS -o /dev/null -w 'HTTP %{http_code}\n' --connect-timeout 20 "$@" 2>&1) || code=$?
    if [ "$code" = "$expected" ] && printf '%s\n' "$output" | grep -qF -- "$text"; then
        echo "ok    $name"
    else
        printf 'FAIL  %s (exit %s, expected %s and "%s")\n%s\n' "$name" "$code" "$expected" "$text" "$output"
        failed=1
    fi
}
now=$(date +%s)
good=https://good.test:4433/

cp ca.pem "$car$CA"
echo "$((now + 3600))" > "$car$RTC"
check 'valid certificate' 0 'HTTP 200' "$good"
check 'wrong hostname' 60 'does not match' https://other.test:4433/
check 'other protocols are not built in' 1 'is disabled' ftp://good.test/
echo "$((now + 10 * DAY))" > "$car$RTC"
check 'expired certificate' 60 'expired' "$good"
echo "$((now - DAY))" > "$car$RTC"
check 'certificate from the future' 60 'future' "$good"
for value in 345600 1659311999 junk -1 99999999999; do
    echo "$value" > "$car$RTC"
    check "RTC without a valid date ($value)" 60 'future' "$good"
done
: > "$car$RTC"
check 'empty RTC file' 60 'future' "$good"
rm "$car$RTC"
check 'missing RTC file' 60 'future' "$good"

echo "$((now + 3600))" > "$car$RTC"
cp "$ASSETS/cacert.pem" "$car$CA"
check 'untrusted CA' 60 'not correctly signed by the trusted CA' "$good"
rm "$car$CA"
check 'missing CA file' 77 '' "$good"
if [ "${2:-}" = online ]; then
    cp "$ASSETS/cacert.pem" "$car$CA"
    check 'github.com with the shipped CA certificates' 0 'HTTP 200' https://github.com/
fi
[ "$failed" = 0 ] || exit 1
echo CURL_SSL_TLS_PASSED
