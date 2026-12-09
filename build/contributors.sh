#!/bin/sh
# Prints the GitHub users who contributed to commits, one per line, sorted and
# de-duplicated case-insensitively: commit authors and "Co-authored-by:" users.
# Bots (logins ending in [bot]) and the Copilot user are excluded.
# Needs `gh` (GH_TOKEN).
#
#   sh build/contributors.sh <owner/repo> <head> [<base>]
#
# With <base>: commits in <base>...<head> (GitHub compare, paginated), merge
# commits included. Fails if GitHub returns a different number of commits than
# the comparison reports.
# Without: every commit reachable from <head>.
#
# Commit authors are resolved through their GitHub account, or else a GitHub
# noreply address. Co-authors are resolved only through GitHub noreply addresses.
# Other email addresses are ignored; their number is reported as a notice on
# stderr (without the addresses).
#
# The commits differ from the release notes' change list in release.yml: merge
# commits and release-notes commits count here, so the author of a merge commit
# is credited.
set -eu

if [ $# -lt 2 ] || [ $# -gt 3 ]; then
  echo "usage: sh build/contributors.sh <owner/repo> <head> [<base>]" >&2
  exit 2
fi
repo=$1
head=$2
base=${3:-}

# One "#commit" marker per commit, so the fetched commits can be counted.
jq_fields='"#commit", (.author.login // .commit.author.email // empty),
  (.commit.message | split("\n")[] | select(test("^co-authored-by:"; "i")))'

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

# Each step writes a file: POSIX sh has no pipefail, so a pipeline could hide a failure.
if [ -n "$base" ]; then
  compare="repos/$repo/compare/$base...$head"
  gh api --paginate "$compare?per_page=100" --jq ".commits[] | $jq_fields" > "$tmp/fields"
  total=$(gh api "$compare?per_page=1" --jq .total_commits)
  # grep -c prints 0 and exits 1 when nothing matches; only that status is accepted.
  fetched=$(grep -cx '#commit' "$tmp/fields") || [ $? -eq 1 ]
  if [ "$fetched" != "$total" ]; then
    echo "::error::GitHub returned $fetched of $total commits for $base...$head; its compare API returned an incomplete list. Run the workflow again." >&2
    exit 1
  fi
else
  gh api --paginate "repos/$repo/commits?sha=$head&per_page=100" --jq ".[] | $jq_fields" > "$tmp/fields"
fi

awk -v dropped_file="$tmp/dropped" '
  function noreply(s,   m) {
    if (match(s, /[A-Za-z0-9._+-]+@users\.noreply\.github\.com/)) {
      m = substr(s, RSTART, RLENGTH)
      sub(/@users\.noreply\.github\.com$/, "", m)
      sub(/^[0-9]+\+/, "", m)
      return m
    }
    return ""
  }
  function emit(u) {
    if (u != "" && u !~ /\[bot\]$/ && u != "Copilot") print u
  }
  function resolve(s,   u) {
    u = noreply(s)
    if (u == "" && s !~ /\[bot\]/) dropped[tolower(s)] = 1
    emit(u)
  }
  $0 == "#commit"                  { next }
  tolower($0) ~ /^co-authored-by:/ { resolve($0); next }
  /@/                              { resolve($0); next }
  NF                               { emit($0) }
  END {
    n = 0
    for (s in dropped) n++
    print n > dropped_file
  }
' "$tmp/fields" > "$tmp/users"

dropped=$(cat "$tmp/dropped")
if [ "$dropped" -gt 0 ]; then
  echo "::notice::$dropped commit author or co-author entries without a GitHub account or noreply address were left out." >&2
fi

sort -fu "$tmp/users"
