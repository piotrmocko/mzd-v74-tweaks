#!/bin/sh
# Validates a release tag and prints, for $GITHUB_OUTPUT:
#   sha=<tagged commit>
#   prerelease=<true|false>
#
#   sh build/release-tag.sh <tag>
#
# The tag must be X.Y.Z or X.Y.Z-suffix, exist, be on origin/main, match
# usb/VERSION of the tagged commit (for X.Y.Z-suffix, its X.Y.Z part) and have
# no GitHub release yet (build/release-absent.sh; drafts count only with a token
# that can push). Errors are GitHub Actions annotations on stderr; where a fix
# exists they name it. Needs `git` with the full history of origin/main and the tags
# fetched, and `gh` (GH_TOKEN; GH_REPO or a GitHub remote).
set -eu

fail() {
  echo "::error::$*" >&2
  exit 1
}

[ $# -eq 1 ] || fail "usage: sh build/release-tag.sh <tag>"
tag=$1

case $tag in
  *"
"*) fail "Tag must be a single line." ;;
esac
printf '%s\n' "$tag" | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?$' ||
  fail "Tag '$tag' is not X.Y.Z or X.Y.Z-suffix."

git rev-parse --verify --quiet "refs/tags/$tag" >/dev/null ||
  fail "Tag '$tag' does not exist."
sha=$(git rev-parse "refs/tags/$tag^{commit}") ||
  fail "Tag '$tag' does not point to a commit."

# Exit status 1 means "not an ancestor"; anything else is a git error.
status=0
git merge-base --is-ancestor "$sha" origin/main || status=$?
case $status in
  0) ;;
  1) fail "Tag '$tag' ($sha) is not on main. Delete the tag (git tag -d $tag && git push origin :refs/tags/$tag) and tag a commit on main." ;;
  *) fail "Could not check whether tag '$tag' is on main (git merge-base exit $status); origin/main and its full history must be fetched." ;;
esac

listed=$(git ls-tree --name-only "$sha" -- usb/VERSION) ||
  fail "Could not read the tree of $sha."
[ -n "$listed" ] ||
  fail "usb/VERSION is missing in $sha; tags made before it existed cannot be released."
version=$(git show "$sha:usb/VERSION") ||
  fail "Could not read usb/VERSION in $sha."
version=$(printf '%s' "$version" | tr -d '[:space:]')
release=${tag%%-*}
[ "$version" = "$release" ] ||
  fail "usb/VERSION ($version) does not match tag '$tag'. Delete the tag (git tag -d $tag && git push origin :refs/tags/$tag), set usb/VERSION to $release on main and tag that commit."

sh "$(dirname "$0")/release-absent.sh" "$tag"

prerelease=false
case $tag in *-*) prerelease=true ;; esac
printf 'sha=%s\nprerelease=%s\n' "$sha" "$prerelease"
