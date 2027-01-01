#!/bin/sh
# Builds the release ZIP from the checked-out usb/ tree: the contents of usb/ at
# the ZIP root, ready to copy to a USB stick. The .gitattributes files are left
# out; they only hold Git attributes (line endings, binary handling) and are not
# part of the package. lib/release-tweaks.txt is added: the IDs of the tweaks in
# this release, so that the in-car updater can tell them from tweaks a user added.
#
#   sh build/release-zip.sh <output.zip>
#
# Fails if usb/ has local changes, untracked or ignored files (the ZIP must be
# exactly the committed tree), or if the ZIP has a wrapping usb/ directory, has
# no autorun.sh at its root or still contains a .gitattributes file.
# Errors are GitHub Actions annotations on stderr.
set -eu

fail() {
  echo "::error::$*" >&2
  exit 1
}

[ $# -eq 1 ] || fail "usage: sh build/release-zip.sh <output.zip>"
case $1 in
  /*) out=$1 ;;
  *) out=$PWD/$1 ;;
esac

changes=$(git status --porcelain --untracked-files=all --ignored -- usb)
[ -z "$changes" ] || fail "usb/ differs from the checked-out commit: $changes"

mkdir -p "$(dirname "$out")"
rm -f "$out"
(cd usb && zip -qr "$out" . -x '.gitattributes' '*/.gitattributes')

extra=$(mktemp -d)
trap 'rm -rf "$extra"' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
mkdir "$extra/lib"
for folder in usb/tweaks/*/; do basename "$folder"; done > "$extra/lib/release-tweaks.txt"
(cd "$extra" && zip -q "$out" lib/release-tweaks.txt)

# The listing is captured first: sh has no pipefail, so an unzip failure inside
# a pipeline would go unnoticed.
list=$(unzip -Z1 "$out")
if printf '%s\n' "$list" | grep -Eq '^(\./)?usb(/|$)'; then
  fail "Release ZIP contains a wrapping usb/ directory."
fi
if ! printf '%s\n' "$list" | grep -Eq '^(\./)?autorun\.sh$'; then
  fail "Release ZIP has no autorun.sh at its root."
fi
if printf '%s\n' "$list" | grep -Eq '(^|/)\.gitattributes$'; then
  fail "Release ZIP contains a .gitattributes file."
fi
