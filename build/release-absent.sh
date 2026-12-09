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

err=$(mktemp)
trap 'rm -f "$err"' EXIT

# stderr goes to a file, so that a notice from gh cannot change the parsed value.
# Any failure other than "release not found" (auth, network, rate limit) stops here.
if out=$(gh release view "$tag" --json isDraft --jq .isDraft 2> "$err"); then
  if [ "$out" = "true" ]; then
    fail "A draft release '$tag' exists (an interrupted Publish release run leaves one). Delete it if unwanted (gh release delete $tag --yes), then run the failed workflow again."
  fi
  fail "Release '$tag' already exists."
fi
grep -q 'release not found' "$err" ||
  fail "Could not check for an existing release '$tag': $(cat "$err")"
