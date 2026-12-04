#!/bin/sh
# Builds dist/mzd-v74-tweaks-mazda2.zip: a ready-to-copy USB drive for Mazda 2 (DJ/DL).
# Leaves out hud-eu-region.sh (combiner HUD). android-auto.sh is included, but its shims are only
# in the official release ZIP (see README-MAZDA2-TH.md); without them it changes nothing.
set -eu
ROOT=$(CDPATH= cd "$(dirname "$0")/.." && pwd)
cd "$ROOT"
sh build/md5sync.sh >/dev/null
for m in *.sh.md5; do md5sum -c "$m" >/dev/null; done
pkg=$(mktemp -d)
trap 'rm -rf "$pkg"' 0
for f in *.sh
do
  case "$f" in hud-eu-region.sh) continue ;; esac
  cp "$f" "$pkg/"
  [ -f "$f.md5" ] && cp "$f.md5" "$pkg/"
done
cp -R jci-mods jci-org jci-shims "$pkg/"
cp -R autorun/. "$pkg/"
cp README-MAZDA2-TH.md LICENSE "$pkg/"
mkdir -p dist
rm -f dist/mzd-v74-tweaks-mazda2.zip
(cd "$pkg" && zip -qrX "$ROOT/dist/mzd-v74-tweaks-mazda2.zip" .)
unzip -l dist/mzd-v74-tweaks-mazda2.zip
