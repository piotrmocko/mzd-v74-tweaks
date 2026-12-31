#!/bin/sh
# Releases and branches of every source, read from GitHub while the details open.
# Needs fetch.sh, update_sources, update_online and update_ready_check from run.sh.
UPDATE_VERSIONS=/tmp/mzd-update-installer-versions
UPDATE_VERSIONS_SECONDS=60
UPDATE_LOOKUP_SECONDS=8
UPDATE_MAX_RELEASES=10
# A choice setting allows 64 options, one of which is always offered.
UPDATE_MAX_CHOICES=63

# update_releases FILE KEY: rows of GitHub's release list: kind, version, details.
# A release without the installer ZIP and a prerelease are left out.
update_releases() {
    [ "$(head -c 1 "$1" 2>/dev/null)" = '[' ] || return 1
    awk -v RS='"' -v key="$2" '
        BEGIN {split("Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec", month, " ")}
        last == "prerelease" && /^: *true/ {tag = ""}
        last ~ /^: *$/ {
            if (name == "tag_name") {tag = $0 ~ /^[0-9]+[.][0-9]+[.][0-9]+$/ ? $0 : ""; file = "/mzd-v74-tweaks-" tag ".zip"}
            if (name == "published_at") published = $0
            if (name == "browser_download_url" && tag != "") {
                count = split($0, path, "/")
                if ("/" path[count] == file) date[tag] = published
                if ("/" path[count] == file ".sig") signed[tag] = 1
            }
        }
        {name = last; last = $0}
        END {
            for (tag in date) {
                split(substr(date[tag], 1, 10), part, "-")
                print tag "\t" part[3] + 0 " " month[part[2] + 0] " " part[1] (key == "unsigned" || signed[tag] ? "" : ", no signature")
            }
        }
    ' "$1" | sort -t . -k 1,1nr -k 2,2nr -k 3,3nr | head -n "$UPDATE_MAX_RELEASES" | awk '{print "release\t" $0}'
}
# update_refs FILE ACTIVITY: rows of the branches in a Git ref advertisement: kind, name, commit.
# ACTIVITY is the push history of the repository, newest first. It can be missing.
update_refs() {
    [ "$(tail -c 4 "$1" 2>/dev/null)" = 0000 ] || return 1
    LC_ALL=C tr '\000' '\n' < "$1" > "$1.lines" || return 1
    {
        awk '{for (i = 1; i <= NF; i++) if (index($i, "symref=HEAD:refs/heads/") == 1) print "first", substr($i, 24)}' "$1.lines"
        [ ! -f "$2" ] || tr ',' '\n' < "$2" | awk -F'"' '$2 == "ref" && index($4, "refs/heads/") == 1 {print "first", substr($4, 12)}'
        awk '
            $2 ~ "^refs/heads/[A-Za-z0-9._/-]+$" && length($2) <= 91 {
                commit = substr($1, length($1) - 39)
                if (length(commit) == 40 && commit ~ /^[0-9a-f]+$/) print "branch", substr($2, 12), commit
            }
        ' "$1.lines"
    } | awk -v max="$UPDATE_MAX_CHOICES" '
        {order[++n] = $2}
        $1 == "branch" {commit[$2] = $3}
        END {
            for (i = 1; i <= n; i++) {
                name = order[i]
                if (!(name in commit) || done[name]++) continue
                if (++count > max) {print "more\t-\t-"; exit}
                print "branch\t" name "\t" commit[name]
            }
        }
    '
}
# update_lookup_fetch NAME URL MAX_KB: a download next to others, so it needs its own scratch folder.
update_lookup_fetch() (
    lookup_file="$UPDATE_TMP/$1"; UPDATE_TMP="$UPDATE_TMP/$1.fetch"
    mkdir "$UPDATE_TMP" || exit 1
    update_fetch "$2" "$lookup_file" '' "$3" --max-time "$UPDATE_LOOKUP_SECONDS" || rm -f "$lookup_file"
) >/dev/null 2>&1
# update_lookup_rows SOURCE PREVIOUS KIND COMMAND...: the rows COMMAND prints, or the earlier ones when it fails.
update_lookup_rows() {
    rows_source=$1; rows_previous=$2; rows_kind=$3; shift 3
    if "$@" > "$UPDATE_TMP/rows"; then
        while IFS="$TAB" read -r kind name details; do
            option=$(printf '%s %s %s' "$rows_source" "$kind" "$name" | md5sum) || return 1
            printf '%s\tv%.12s\t%s\t%s\t%s\n' "$rows_source" "$option" "$kind" "$name" "$details"
        done < "$UPDATE_TMP/rows"
    else
        awk -F"$TAB" -v source="$rows_source" -v kind="$rows_kind" \
            '$1 == source && ($3 == kind || kind == "branch" && $3 == "more")' "$rows_previous"
        return 1
    fi
}
# update_lookup SOURCE REPOSITORY KEY BRANCHES PREVIOUS
# Rows: source, option, kind, name, details (the commit of a branch). The row "loaded" has the time of the answer.
# A list that did not load keeps its rows from the file PREVIOUS and the source gets a row "failed".
update_lookup() {
    lookup_api="https://api.github.com/repos/$2"; lookup_failed=''
    update_lookup_fetch releases "$lookup_api/releases?per_page=20" "$UPDATE_RELEASES_MAX_KB" &
    if [ "$4" = true ]; then
        update_lookup_fetch pushes "$lookup_api/activity?per_page=100" "$UPDATE_ANSWER_MAX_KB" &
        update_lookup_fetch refs "https://github.com/$2.git/info/refs?service=git-upload-pack" "$UPDATE_ANSWER_MAX_KB" &
    fi
    wait
    update_lookup_rows "$1" "$5" release update_releases "$UPDATE_TMP/releases" "$3" || lookup_failed=1
    [ "$4" != true ] || update_lookup_rows "$1" "$5" branch update_refs "$UPDATE_TMP/refs" "$UPDATE_TMP/pushes" || lookup_failed=1
    if [ -n "$lookup_failed" ]; then printf '%s\t-\tfailed\t%s\t-\n' "$1" "$2"
    else printf '%s\t-\tloaded\t%s\t%s\n' "$1" "$2" "$(date +%s)"; fi
}
update_versions_key() { update_sources | md5sum | cut -c 1-32; }
update_cached_versions() {
    awk -v key="$(update_versions_key)" 'NR == 1 {if ($0 != key) exit; next} {print}' "$UPDATE_VERSIONS" 2>/dev/null
}
# update_is_recent SOURCE FILE
update_is_recent() {
    awk -F"$TAB" -v source="$1" -v now="$(date +%s)" -v limit="$UPDATE_VERSIONS_SECONDS" '
        $1 == source && $3 == "loaded" && now >= $5 && now - $5 < limit {found = 1}
        END {exit !found}
    ' "$2"
}
# The launcher asks for the settings when the details open and again before Run, so a recent answer is reused.
update_load_versions() (
    lookup=$(mktemp -d /tmp/mzd-update-lookup.XXXXXX) || exit 1
    trap 'rm -rf "$lookup"' 0
    trap 'exit 130' INT
    trap 'exit 143' TERM
    update_sources > "$lookup/sources"
    update_cached_versions > "$lookup/previous"
    while IFS="$TAB" read -r source_id repository key branches; do
        update_is_recent "$source_id" "$lookup/previous" || printf '%s\t%s\t%s\t%s\n' "$source_id" "$repository" "$key" "$branches"
    done < "$lookup/sources" > "$lookup/old"
    [ -s "$lookup/old" ] && update_online && update_ready_check || exit 0
    while IFS="$TAB" read -r source_id repository key branches; do
        UPDATE_TMP="$lookup/$source_id.lookup"
        mkdir "$UPDATE_TMP" || exit 1
        (trap - 0; update_lookup "$source_id" "$repository" "$key" "$branches" "$lookup/previous") > "$lookup/$source_id.rows" 2>/dev/null &
    done < "$lookup/old"
    wait
    {
        update_versions_key
        while IFS="$TAB" read -r source_id repository key branches; do
            if [ -f "$lookup/$source_id.rows" ]; then cat "$lookup/$source_id.rows"
            else awk -F"$TAB" -v source="$source_id" '$1 == source' "$lookup/previous"; fi
        done < "$lookup/sources"
    } > "$lookup/versions" && mv "$lookup/versions" "$UPDATE_VERSIONS"
)
# update_listed KIND: the rows that fit in one choice setting. The sources take turns, so each gets a share.
# A source with more versions than its share gets a row "more".
update_listed() {
    update_cached_versions | awk -F"$TAB" -v kind="$1" -v max="$UPDATE_MAX_CHOICES" '
        $3 != kind {next}
        !($1 in rows) {source[++sources] = $1}
        {row[$1, ++rows[$1]] = $0; size[$1, rows[$1]] = length($4) + 1 + (kind == "release" ? length($5) + 3 : 0)}
        END {
            for (turn = 1; !full && turn <= max; turn++) for (i = 1; i <= sources && !full; i++) {
                name = source[i]
                if (turn > rows[name]) continue
                bytes += size[name, turn]
                if (++count > max || bytes > 4000) full = 1
                else taken[name] = turn
            }
            for (i = 1; i <= sources; i++) {
                name = source[i]
                for (turn = 1; turn <= taken[name]; turn++) print row[name, turn]
                if (taken[name] < rows[name]) print name "\t-\tmore\t-\t-"
            }
        }
    '
}
# update_choices SETTING KIND OPTION LABEL
update_choices() {
    update_listed "$2" | awk -F"$TAB" -v setting="$1" -v options="$3" -v labels="$4" '
        BEGIN {owners = "*"}
        $3 != "more" {options = options " " $2; labels = labels "|" $4 ($3 == "release" ? " (" $5 ")" : ""); owners = owners " " $1}
        END {
            print "setting." setting ".options=" options
            print "setting." setting ".labels=" labels
            print "setting." setting ".parent_options=" owners
        }
    '
}
update_version_settings() {
    update_sources | awk -F"$TAB" '
        $4 == "true" {sources = sources separator $1; separator = ","}
        END {print "setting.kind.when=source:" sources}
    '
    update_choices version release latest 'Latest release'
    update_choices branch branch none 'Choose a branch'
}
update_version_warnings() {
    { update_sources; update_cached_versions; update_listed release; update_listed branch; } | awk -F"$TAB" '
        NF == 4 {repository[$1] = $2; next}
        $3 == "release" || $3 == "branch" {listed[$1] = 1}
        $3 == "failed" {failed[$1] = 1}
        $3 == "more" && $4 == "-" {more[$1] = 1}
        END {
            for (name in failed) {
                if (listed[name]) print "warning\tCould not refresh the versions of " repository[name] ". The list can be out of date."
                else print "warning\tCould not load the versions of " repository[name] ". Open Update MZD Installer again to retry."
            }
            for (name in more) print "warning\tNot all versions of " repository[name] " fit in the list."
        }
    '
}
