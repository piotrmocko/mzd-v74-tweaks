#!/bin/sh
# Signs the release ZIP for the in-car updater (development/Installer-updates.md).
#
#   RELEASE_SIGNING_KEY=<PEM private key> sh build/release-sign.sh <zip> <public-key.pem>
#
# Writes <zip>.sig. A package without the public key (a tag made before in-car
# updates) is not signed. A package with it must be: cars could not update to it.
set -eu

fail() {
  echo "::error::$*" >&2
  exit 1
}

[ $# -eq 2 ] || fail "usage: sh build/release-sign.sh <zip> <public-key.pem>"
zip=$1
public=$2

if [ ! -f "$public" ]; then
  echo "::warning::$public is not in the tagged commit; the release is not signed for in-car updates."
  exit 0
fi
[ -n "${RELEASE_SIGNING_KEY:-}" ] || fail "$public is in the package, but the RELEASE_SIGNING_KEY secret is not set."

umask 077
private=$(mktemp)
trap 'rm -f "$private"' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
printf '%s\n' "$RELEASE_SIGNING_KEY" > "$private"
openssl dgst -sha256 -sign "$private" -out "$zip.sig" "$zip" || fail "Could not sign $zip."
openssl dgst -sha256 -verify "$public" -signature "$zip.sig" "$zip" ||
  fail "RELEASE_SIGNING_KEY does not belong to $public."
