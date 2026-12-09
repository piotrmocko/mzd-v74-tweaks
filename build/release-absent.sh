#!/bin/sh
# Fails unless GitHub has no release for the tag, not even a draft.
#
#   sh build/release-absent.sh <tag>
#
# GitHub shows draft releases only to tokens with push access: with a read-only
# token this finds published releases only. Errors are GitHub Actions
# annotations on stderr. Needs `gh` (GH_TOKEN; GH_REPO or a GitHub remote).
set -eu

fail() {
  echo "::error::$*" >&2
  exit 1
}

[ $# -eq 1 ] || fail "usage: sh build/release-absent.sh <tag>"
tag=$1

# Any failure other than "release not found" (auth, network, rate limit) stops here.
if out=$(gh release view "$tag" --json isDraft --jq .isDraft 2>&1); then
  if [ "$out" = "true" ]; then
    fail "A draft release '$tag' exists, probably left by an interrupted Publish release run. Delete it (gh release delete $tag --yes), then run the failed workflow again."
  fi
  fail "Release '$tag' already exists."
fi
case $out in
  *'release not found'*) ;;
  *) fail "Could not check for an existing release '$tag': $out" ;;
esac
