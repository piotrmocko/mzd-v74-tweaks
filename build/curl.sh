#!/bin/sh
# Developer step only: the tweak ships the compiled program.
# Builds usb/tweaks/update-installer/assets/curl from the pinned curl and Mbed TLS releases and
# writes the pinned Mozilla CA certificates next to it.
#
# Usage (Linux x86_64; needs cmake, make, curl, xz, bzip2, python3):
#   sh build/curl.sh [path/to/m3-toolchain]
# The build directory is fixed, because its path can end up in the output. The built-in CA path is not used: fetch.sh
# passes --cacert. It stays as it is, so that the program is the one that was tested in a car.
set -eu
ROOT=$(CDPATH= cd "$(dirname "$0")/.." && pwd)
TC="${1:-$ROOT/src/mazda/m3-toolchain}"
TC=$(CDPATH= cd "$TC" && pwd)
TARGET=arm-cortexa9_neon-linux-gnueabi
CROSS="$TC/bin/$TARGET"
SYSROOT="$TC/$TARGET/sysroot"
ASSETS="$ROOT/usb/tweaks/update-installer/assets"
SOURCES="$ROOT/.cache/curl"
WORK=/tmp/mzd-curl-ssl-build

CURL=8.24.0
CURL_SHA256=fc2186817a3966cc99567da5d7284bcd5ed0538d654a634f666ebeeeebe4b174
MBEDTLS=4.1.2
MBEDTLS_SHA256=392215e5e4846df04e2f4c4516079303bd73edde837d8f3e68fb4d4d7ddf0126
CACERT=2026-12-03
CACERT_SHA256=e356a5219f234da64b8589947e3a6f1ed9fc0906358c8d354d804bf3c0ff2f12

[ -x "$CROSS-gcc" ] || { echo "ERROR: $CROSS-gcc not found (m3-toolchain missing or Git LFS files not pulled)" >&2; exit 1; }

fetch() {
    [ -f "$SOURCES/$1" ] || {
        curl -fsSL --retry 3 -o "$SOURCES/$1.part" "$2"
        mv "$SOURCES/$1.part" "$SOURCES/$1"
    }
    echo "$3  $SOURCES/$1" | sha256sum -c - >/dev/null || { echo "ERROR: unexpected SHA-256 of $1" >&2; exit 1; }
}
step() {
    log="$WORK/$1.log"; shift
    "$@" > "$log" 2>&1 || { tail -n 40 "$log" >&2; exit 1; }
}

mkdir -p "$SOURCES" "$ASSETS"
fetch "curl-$CURL.tar.xz" "https://curl.se/download/curl-$CURL.tar.xz" "$CURL_SHA256"
fetch "mbedtls-$MBEDTLS.tar.bz2" "https://github.com/Mbed-TLS/mbedtls/releases/download/mbedtls-$MBEDTLS/mbedtls-$MBEDTLS.tar.bz2" "$MBEDTLS_SHA256"
fetch "cacert-$CACERT.pem" "https://curl.se/ca/cacert-$CACERT.pem" "$CACERT_SHA256"

rm -rf "$WORK"
mkdir "$WORK"
trap 'rm -rf "$WORK"' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
cd "$WORK"
tar xf "$SOURCES/curl-$CURL.tar.xz"
tar xf "$SOURCES/mbedtls-$MBEDTLS.tar.bz2"
cp "$ROOT/src/mazda/curl/crypto_config.h" "$ROOT/src/mazda/curl/rtc_time.c" .
FLAGS="-march=armv7-a -mtune=cortex-a9 -mfpu=neon --sysroot=$SYSROOT -std=gnu99 -Os -ffunction-sections -fdata-sections"
JOBS=$(nproc)

step mbedtls-configure cmake -S "mbedtls-$MBEDTLS" -B mbedtls-build \
    -DCMAKE_SYSTEM_NAME=Linux -DCMAKE_SYSTEM_PROCESSOR=arm -DCMAKE_TRY_COMPILE_TARGET_TYPE=STATIC_LIBRARY \
    -DCMAKE_C_COMPILER="$CROSS-gcc" -DCMAKE_AR="$CROSS-ar" -DCMAKE_RANLIB="$CROSS-ranlib" \
    -DCMAKE_C_FLAGS="$FLAGS" -DCMAKE_BUILD_TYPE=None -DCMAKE_INSTALL_PREFIX="$WORK/tls" -DCMAKE_INSTALL_LIBDIR=lib \
    -DENABLE_TESTING=OFF -DENABLE_PROGRAMS=OFF -DGEN_FILES=OFF -DMBEDTLS_FATAL_WARNINGS=OFF \
    -DTF_PSA_CRYPTO_USER_CONFIG_FILE="$WORK/crypto_config.h"
step mbedtls-make make -C mbedtls-build -j"$JOBS" install

# shellcheck disable=SC2086
"$CROSS-gcc" $FLAGS -Wall -Wextra -Werror -c rtc_time.c -o rtc_time.o
cd "curl-$CURL"
step curl-configure ./configure --host="$TARGET" \
    CC="$CROSS-gcc" AR="$CROSS-ar" RANLIB="$CROSS-ranlib" STRIP="$CROSS-strip" CFLAGS="$FLAGS" \
    LDFLAGS="-Wl,--gc-sections -Wl,--wrap=time" LIBS="$WORK/rtc_time.o" \
    --disable-shared --enable-static --with-mbedtls="$WORK/tls" \
    --with-ca-bundle=/tmp/mnt/data_persist/mzd-tweaks/curl-ssl/cacert.pem --without-ca-path \
    --without-libpsl --without-zlib --without-brotli --without-zstd --without-nghttp2 --without-libidn2 \
    --disable-docs --disable-manual --disable-ldap --disable-dict --disable-file --disable-ftp --disable-gopher \
    --disable-imap --disable-ipfs --disable-mqtt --disable-pop3 --disable-rtsp --disable-smb --disable-smtp \
    --disable-telnet --disable-tftp --disable-websockets --disable-ntlm --disable-unix-sockets --disable-netrc
step curl-make make -j"$JOBS"
"$CROSS-strip" src/curl

newest=$("$CROSS-readelf" -V src/curl | grep -o 'GLIBC_[0-9.]*' | sort -uV | tail -n 1)
[ "$(printf '%s\nGLIBC_2.11.1\n' "$newest" | sort -V | tail -n 1)" = GLIBC_2.11.1 ] || {
    echo "ERROR: needs $newest, but the CMU has glibc 2.11.1" >&2; exit 1;
}
cp src/curl "$ASSETS/curl"
cp "$SOURCES/cacert-$CACERT.pem" "$ASSETS/cacert.pem"
chmod 644 "$ASSETS/curl" "$ASSETS/cacert.pem"
sha256sum "$ASSETS/curl" "$ASSETS/cacert.pem"
