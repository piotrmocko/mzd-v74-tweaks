#!/bin/sh
# Prints GitHub users who contributed to commits, one per line, sorted:
# commit authors and "Co-authored-by:" users. Bots are excluded. Needs `gh` (GH_TOKEN).
#
#   sh build/contributors.sh <owner/repo> <head> [<base>]
#
# With <base>: commits in <base>...<head> (GitHub compare, paginated).
# Without: every commit reachable from <head>.
#
# Commit authors are resolved through GitHub accounts or noreply addresses.
# Co-authors are resolved only through GitHub noreply addresses.
set -eu
repo=$1
head=$2
base=${3:-}

jq_fields='(.author.login // .commit.author.email // empty),
  (.commit.message | split("\n")[] | select(test("^co-authored-by:"; "i")))'

tmp=$(mktemp)
trap 'rm -f "$tmp"' EXIT

if [ -n "$base" ]; then
  gh api --paginate "repos/$repo/compare/$base...$head?per_page=100" --jq ".commits[] | $jq_fields" > "$tmp"
else
  gh api --paginate "repos/$repo/commits?sha=$head&per_page=100" --jq ".[] | $jq_fields" > "$tmp"
fi

awk '
  function noreply(s,   m) {
    if (match(s, /[A-Za-z0-9._+-]+@users\.noreply\.github\.com/)) {
      m = substr(s, RSTART, RLENGTH)
      sub(/@users\.noreply\.github\.com$/, "", m)
      sub(/^[0-9]+\+/, "", m)
      return m
    }
    return ""
  }
  tolower($0) ~ /^co-authored-by:/ { u = noreply($0); if (u != "") print u; next }
  /@/                              { u = noreply($0); if (u != "") print u; next }
  NF                               { print $0 }
' "$tmp" |
  awk '$0 !~ /\[bot\]$/ && $0 != "Copilot"' |
  sort -fu
