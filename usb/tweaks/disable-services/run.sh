#!/bin/sh
if [ "${1:-}" = uninstall ] && [ "${2:-}" = --preserve-config ];then . "$(dirname "$(readlink -f "$0")")/../../lib/config-args.sh" || exit 1;fi
set -u
SELF=$(readlink -f "$0") || exit 1
HERE=$(dirname "$SELF")
ROOT=$(CDPATH= cd "$HERE/../.." && pwd) || exit 1
. "$ROOT/lib/bundle.sh" || exit 1

# Disable Services: stops the chosen services from starting.
#
# Reading guide:
#   assets/sm*.conf.patch       the tagged hunks of every unit for the two service lists
#   assets/systemApp.js.patch   the Entertainment filter line listing the rows of every unit
#   Units                       the unit table (hunk tag, setting, Entertainment row) and the chosen units
#   Prerequisites               hook of lib/bundle.sh: target files, selection, new waits
#   Patch                       hook of lib/bundle.sh: reduce an asset to the chosen units, then validate
#   Service list validation     refuse an sm.conf / sm_WCP.conf image that is not provably consistent
#   systemApp.js validation     refuse a systemApp.js image that is not provably consistent

# ---------------------------------------------------------------------------- Units

# A unit is one hunk tag of assets/sm*.conf.patch. Per unit: the setting that chooses it and the
# Entertainment row it hides (listed in the filter line of assets/systemApp.js.patch); "-" = none.
# offboard has no setting: offboard_service serves Aha and Stitcher, so it stops when both do.
disable_services_units() {
    printf '%s\n' \
        'aha       disable_aha       aharadio' \
        'pandora   disable_pandora   pandora' \
        'stitcher  disable_stitcher  stitcher' \
        'offboard  -                 -' \
        'dvd       disable_dvd       dvd' \
        'tv        disable_tv        tv' \
        'dab       disable_dab       dab'
}

# The chosen units as ",tag,tag,".
disable_services_chosen() (
    units=$(disable_services_units)
    chosen=,
    while read -r tag setting _; do
        [ "$setting" != - ] || continue
        value=$(mzd_setting "$setting") || {
            printf 'Unknown setting in the unit table: %s.\n' "$setting" >&2; exit 1;
        }
        [ "$value" != true ] || chosen="$chosen$tag,"
    done <<EOF
$units
EOF
    case "$chosen" in *,aha,*) case "$chosen" in *,stitcher,*) chosen="${chosen}offboard," ;; esac ;; esac
    printf '%s\n' "$chosen"
)

# Column 1 (tags) or 3 (Entertainment rows) of the units in $2 (",tag,"; "all" = every unit), joined by "|".
disable_services_column() {
    disable_services_units | awk -v col="$1" -v chosen="$2" '
        $col == "-" || (chosen != "all" && !index(chosen, "," $1 ",")) { next }
        { if (r != "") r = r "|"; r = r $col }
        END { print r }'
}

# ---------------------------------------------------------------------------- Prerequisites

# Each check prints the reason that blocks the installation, or nothing.

# A missing target is reported before a changed one. A target with an OEM backup (.org)
# is checked later by the validation.
disable_services_block_targets() (
    tab=$(printf '\t')
    records=$(mzd_components records) || exit 1
    while IFS="$tab" read -r kind target _ _ _; do
        [ "$kind" = patch ] || continue
        [ -f "$target" ] && [ ! -L "$target" ] && continue
        printf 'A required system file is missing: %s.\n' "$target"; exit 0
    done <<EOF
$records
EOF
    while IFS="$tab" read -r kind target _ _ original; do
        [ "$kind" = patch ] || continue
        [ ! -e "$target.org" ] && [ ! -L "$target.org" ] || continue
        mzd_hash_matches "$(mzd_hash "$target")" "$original" && continue
        printf '%s %s %s\n' "$target" \
            'is not a stock file. Another tool changed it, or this firmware region (such as JP) is not supported.' \
            'Uninstall that tool or run Tools > Restore System with "Everything, including other mods".'
        exit 0
    done <<EOF
$records
EOF
)

# The details view has no settings yet; then the selection is checked at installation.
disable_services_block_selection() (
    [ -n "${MZD_SETTINGS_FILE:-}" ] || exit 0
    chosen=$(disable_services_chosen) || exit 1
    [ "$chosen" != , ] || printf 'Select at least one service to disable.\n'
)

# An install must not make a service wait for one that does not start (see disable_services_sm_scan),
# for example after another tool stopped stage_ir. Checked here, before anything is saved; service
# lists in another state are handled by the installation plan.
disable_services_block_waits() (
    [ -n "${MZD_SETTINGS_FILE:-}" ] || exit 0
    chosen=$(disable_services_chosen) || exit 1
    [ "$chosen" != , ] || exit 0
    tab=$(printf '\t')
    records=$(mzd_components records) || exit 1
    while IFS="$tab" read -r kind target source _ _; do
        [ "$kind" = patch ] && [ "$(disable_services_kind "$source")" = sm ] || continue
        asset=$(mzd_tweak_asset "$source") || exit 1
        wait=$(disable_services_sm_install_wait "$asset" "$chosen" "$target") || exit 1
        [ -z "$wait" ] || { printf '%s. Nothing was changed.\n' "$wait"; exit 0; }
    done <<EOF
$records
EOF
)

mzd_bundle_prerequisites() (
    for check in disable_services_block_targets disable_services_block_selection \
        disable_services_block_waits; do
        reason=$("$check") || exit 1
        [ -z "$reason" ] || { printf 'block\t%s\n' "$reason"; exit 0; }
    done
    printf 'info\t%s %s\n' 'Your choice is fixed after installation; to change it, uninstall and install again.' \
        'Restart the CMU afterwards.'
)

# ---------------------------------------------------------------------------- Patch

disable_services_kind() {
    case "${1##*/}" in
        sm.conf.patch|sm_WCP.conf.patch) printf 'sm\n' ;;
        systemApp.js.patch) printf 'js\n' ;;
        *) printf 'Unknown asset: %s.\n' "$1" >&2; return 1 ;;
    esac
}

# Keep the hunks whose tag (after the second @@) is a chosen unit; every tag must be a unit.
disable_services_filter_sm() {
    awk -v chosen="$2" -v tags="|$(disable_services_column 1 all)|" '
        /^(---|\+\+\+) / { print; next }
        /^@@ / { tag = $0; sub(/^@@ -[0-9,]+ \+[0-9,]+ @@ ?/, "", tag)
                 if (tag == "" || !index(tags, "|" tag "|")) bad = 1
                 on = index(chosen, "," tag ",") > 0 }
        on { print }
        END { exit bad }' "$1"
}

# The asset filters the rows of every unit; keep only the rows of the chosen units.
disable_services_filter_js() (
    rows=$(disable_services_column 3 "$2") && [ -n "$rows" ] || exit 1
    awk -v all="/^($(disable_services_column 3 all))\$/" -v rows="/^($rows)\$/" '
        /^\+/ && index($0, ".test(this._masterEntertainmentDataList") {
            n = index($0, all)
            if (!n) bad = 1; else $0 = substr($0, 1, n - 1) rows substr($0, n + length(all))
        }
        { print }
        END { exit bad }' "$1"
)

# Hook of lib/bundle.sh: write to $2 the asset $1 reduced to the chosen units. $3 (the requested
# action) and $4 (the current target image) are empty when the installer only checks the assets;
# when it plans a change they are set and the result is validated against $4.
mzd_bundle_patch() (
    asset=$1; out=$2; requested=${3:-}; before=${4:-}
    chosen=$(disable_services_chosen) || exit 1
    if [ "$chosen" = , ]; then
        # Asset check without a selection: a header-only patch; the prerequisites hook prints the block.
        [ -z "$requested" ] || { printf 'No service is selected.\n' >&2; exit 1; }
        printf -- '--- target.data\n+++ target.data\n' > "$out"; exit 0
    fi
    kind=$(disable_services_kind "$asset") || exit 1
    "disable_services_filter_$kind" "$asset" "$chosen" > "$out" || {
        printf 'The unit table does not match %s.\n' "${asset##*/}" >&2; exit 1;
    }
    [ -z "$before" ] || "disable_services_validate_$kind" "$asset" "$out" "$before" "$chosen" "$requested"
)

# ---------------------------------------------------------------------------- Shared validation helpers

# Copy image $2 to $1/edit/target.data, where disable_services_apply edits it.
disable_services_workspace() {
    mkdir "$1/edit" && cp "$2" "$1/edit/target.data"
}

# Apply patch $2 (an absolute path: the patch tool runs in the copy's folder) to the copy in
# workspace $1, forward for install and reverse for uninstall ($3). $4 names the file in messages.
disable_services_apply() {
    case "$3" in install) flag= ;; *) flag=-R ;; esac
    mzd_patch_tool "$1" "$1/edit" "$flag" "$2" "$1/patch.log" || {
        printf 'The prepared patch does not apply to %s.\n' "$4" >&2; return 1;
    }
}

disable_services_absolute() {
    case "$1" in /*) printf '%s\n' "$1" ;; *) printf '%s/%s\n' "$PWD" "$1" ;; esac
}

# True only when the last byte of $1 is a newline: an empty, missing or unreadable file fails.
disable_services_ends_with_newline() {
    case $(tail -c 1 "$1" 2> /dev/null | od -An -tx1) in *' 0a') return 0 ;; esac
    return 1
}

# ---------------------------------------------------------------------------- Service list validation

# Facts about the SM image $2, outside comments, for the tagged anchors of the master asset $1
# (its "-" and "+" lines; the unit tag follows the second @@). One record per line:
#   unit TAG oem|ours|bad      the unit's old lines are present once (oem), its new lines once (ours)
#   count LINES SERVICES ENDS DEPENDENCIES OPEN CLOSE   structure counts; an edit keeps them
#   error TEXT                 the image cannot be handled:
#                              - a service the asset names (start lines, dependencies it adds) is missing or duplicated
#                              - a comment is not well-formed, or the file does not end with </sm_config>
#                              - an autorun or reset_board value is not yes/no/true/false/on/off
#                              - two service or dependency elements share a line, or one has no name
#                              - a service is defined twice, or a dependency names a missing service
#   wait SERVICE DEPENDENCY    SERVICE starts but DEPENDENCY does not; the Service Manager never starts
#                              a dependency on its own, so SERVICE would wait forever
# Names are compared in lower case, as the Service Manager does.
disable_services_sm_scan() (
    awk '
    function need(name) { if (!(name in needed)) { needed[name] = 1; needed_list[++needed_count] = name } }
    function starts(value) { value = tolower(value); return value == "yes" || value == "true" || value == "on" }
    BEGIN { default_start = 1 }
    FNR == NR {
        if ($0 ~ /^@@ /) {
            unit = $0; sub(/^@@ -[0-9,]+ \+[0-9,]+ @@ ?/, "", unit); service = ""
            if (!(unit in unit_seen)) { unit_seen[unit] = 1; unit_list[++unit_count] = unit }
            next
        }
        if (unit == "") next
        kind = substr($0, 1, 1); body = substr($0, 2)
        if ((kind == " " || kind == "-") && match(body, /<service[ \t][^>]*name="[^"]*"/)) {
            v = substr(body, RSTART, RLENGTH); sub(/.*name="/, "", v); sub(/"$/, "", v); service = tolower(v)
            need(service)
        }
        if (kind == "+" && match(body, /<dependency[ \t][^>]*value="[^"]*"/)) {
            v = substr(body, RSTART, RLENGTH); sub(/.*value="/, "", v); sub(/"$/, "", v); need(tolower(v))
        }
        if (kind == "-") { anchors++; old_line[anchors] = body; anchor_unit[anchors] = unit; anchor_service[anchors] = service }
        else if (kind == "+") new_line[anchors] = body
        next
    }
    {
        raw = $0; last = $0; rest = $0; code = ""
        while (rest != "") {
            if (!in_comment) {
                i = index(rest, "<!--"); if (!i) { code = code rest; break }
                code = code substr(rest, 1, i - 1); rest = substr(rest, i + 4); in_comment = 1
            } else {
                i = index(rest, "-->")
                if (!i) { if (index(rest, "--")) bad_comment = 1; break }
                text = substr(rest, 1, i - 1); if (index(text, "--") || text ~ /-$/) bad_comment = 1
                rest = substr(rest, i + 3); in_comment = 0
            }
        }
        t = raw; service_tags += gsub(/<service /, "", t)
        t = raw; service_ends += gsub(/<\/service>/, "", t)
        t = raw; dependency_tags += gsub(/<dependency /, "", t)
        t = raw; comment_opens += gsub(/<!--/, "", t)
        t = raw; comment_closes += gsub(/-->/, "", t)
        if (code !~ /[^ \t]/) next
        t = code; if (gsub(/<service[ \t]/, "", t) > 1) bad_layout = 1
        t = code; if (gsub(/<dependency[ \t]/, "", t) > 1) bad_layout = 1
        t = code; names_seen = gsub(/[ \t](autorun|reset_board)[ \t]*=/, "", t); s = code; values_seen = 0
        while (match(s, /[ \t](autorun|reset_board)="[^"]*"/)) {
            v = substr(s, RSTART, RLENGTH); sub(/^[ \ta-z_]*="/, "", v); sub(/"$/, "", v); values_seen++
            if (tolower(v) !~ /^(yes|no|true|false|on|off)$/) bad_value = 1
            s = substr(s, RSTART + RLENGTH)
        }
        if (names_seen != values_seen) bad_value = 1
        # <services autorun="..."> sets the default of the services that do not set their own.
        if (match(code, /<services([ \t>]|$)/) && match(code, /[ \t]autorun="[^"]*"/))
            default_start = starts(substr(code, RSTART + 10, RLENGTH - 11))
        if (match(code, /<service[ \t]/)) {
            current = ""
            if (match(code, /[ \t]name="[^"]*"/)) current = tolower(substr(code, RSTART + 7, RLENGTH - 8))
            if (current == "") unnamed = 1
            if (!(current in defined)) service_list[++service_count] = current
            defined[current]++
            start[current] = default_start
            if (match(code, /[ \t]autorun="[^"]*"/)) start[current] = starts(substr(code, RSTART + 10, RLENGTH - 11))
            closed = (code ~ /\/>[ \t]*$/)
        } else closed = 0
        if (match(code, /<dependency[ \t]/)) {
            if (match(code, /[ \t]value="[^"]*"/)) {
                deps++; dep_owner[deps] = current; dep_name[deps] = tolower(substr(code, RSTART + 8, RLENGTH - 9))
            }
            else unnamed = 1
        }
        for (k = 1; k <= anchors; k++) if (anchor_service[k] == current) {
            if (raw == old_line[k]) old_hits[k]++
            if (raw == new_line[k]) new_hits[k]++
        }
        if (closed || index(code, "</service>")) current = ""
    }
    END {
        for (u = 1; u <= unit_count; u++) {
            state = ""
            for (k = 1; k <= anchors; k++) if (anchor_unit[k] == unit_list[u]) {
                if (old_hits[k] == 1 && new_hits[k] == 0) one = "oem"
                else if (old_hits[k] == 0 && new_hits[k] == 1) one = "ours"
                else one = "bad"
                if (state == "") state = one; else if (state != one) state = "bad"
            }
            print "unit", unit_list[u], state
        }
        print "count", FNR, service_tags, service_ends, dependency_tags, comment_opens, comment_closes
        for (i = 1; i <= needed_count; i++) if (!(needed_list[i] in defined) || defined[needed_list[i]] != 1)
            print "error Missing or duplicate service " needed_list[i]
        if (bad_comment || in_comment || last != "</sm_config>") print "error Invalid comment or file ending"
        if (bad_value) print "error Invalid autorun or reset_board value"
        if (unnamed || bad_layout) print "error Unsupported service or dependency line"
        for (i = 1; i <= service_count; i++) if (defined[service_list[i]] > 1) print "error Duplicate service " service_list[i]
        for (k = 1; k <= deps; k++) {
            if (!(dep_name[k] in defined)) print "error Dependency on a missing service " dep_name[k]
            else if (dep_owner[k] != "" && start[dep_owner[k]] && !start[dep_name[k]]) print "wait", dep_owner[k], dep_name[k]
        }
    }' "$1" "$2"
)

# The first waiting service of scan $1 that the scan $2 does not have, as a sentence without the full stop.
disable_services_sm_new_wait() {
    awk '
        FNR == NR { if ($1 == "wait") known[$0] = 1; next }
        $1 == "wait" && !($0 in known) { print "Service " $2 " would wait for " $3 ", which does not start"; exit }
    ' "$2" "$1"
}

# Fail with the first error of scan $1, else its first new wait against scan $2 ($2 = $1 checks
# errors only). $3 names the file.
disable_services_sm_problem() (
    problem=$(awk '$1 == "error" { sub(/^error /, ""); print; exit }' "$1") || exit 1
    [ -n "$problem" ] || problem=$(disable_services_sm_new_wait "$1" "$2") || exit 1
    [ -z "$problem" ] || { printf 'Service configuration check failed (%s): %s.\n' "$3" "$problem" >&2; exit 1; }
)

# The new wait an install of the units $2 would make in the service list $3 (master asset $1), or
# nothing. Prints nothing when the list is not in the OEM state for these units or the edit does not
# apply: the installation plan refuses those with its own message.
disable_services_sm_install_wait() (
    master=$1; chosen=$2; image=$3
    work=$(mktemp -d /tmp/mzd-disable-services.XXXXXX) || exit 1
    trap 'rm -rf "$work"' 0
    trap 'exit 130' INT
    trap 'exit 143' TERM
    disable_services_filter_sm "$master" "$chosen" > "$work/prepared.patch" || exit 1
    disable_services_workspace "$work" "$image" || exit 1
    disable_services_sm_scan "$master" "$image" > "$work/before.scan" || exit 1
    [ "$(disable_services_sm_direction "$work/before.scan" "$chosen")" = install ] || exit 0
    disable_services_apply "$work" "$work/prepared.patch" install "${master##*/}" 2> /dev/null || exit 0
    disable_services_sm_scan "$master" "$work/edit/target.data" > "$work/after.scan" || exit 1
    disable_services_sm_new_wait "$work/after.scan" "$work/before.scan"
)

# install when every chosen unit is in the OEM state, uninstall when every chosen unit is ours;
# units that are not chosen must be in the OEM state; otherwise bad.
disable_services_sm_direction() {
    awk -v chosen="$2" '
        $1 == "unit" && index(chosen, "," $2 ",") { if (state == "") state = $3; else if (state != $3) state = "bad"; next }
        $1 == "unit" && $3 != "oem" { state = "bad" }
        END { if (state == "oem") print "install"; else if (state == "ours") print "uninstall"; else print "bad" }' "$1"
}

# The units of scan $1 that make the direction bad for the chosen units $2, comma-separated: an unknown
# state, a unit that is not chosen but edited, and, when the chosen units are partly edited, the smaller
# group of them (the edited ones on a tie).
disable_services_sm_odd_units() {
    awk -v chosen="$2" '
        $1 != "unit" { next }
        { n++; name[n] = $2; state[n] = $3; mine[n] = index(chosen, "," $2 ",") > 0; if (mine[n]) seen[$3]++ }
        END {
            odd = (seen["oem"] && seen["ours"]) ? (seen["ours"] <= seen["oem"] ? "ours" : "oem") : ""
            for (i = 1; i <= n; i++)
                if (state[i] == "bad" || (!mine[i] && state[i] != "oem") || (mine[i] && state[i] == odd))
                    { list = list sep name[i]; sep = ", " }
            print list
        }' "$1"
}

# After the edit, the chosen units are in the opposite state, the other units stay in the OEM
# state, and the structure counts are unchanged.
disable_services_sm_consistent() {
    awk -v chosen="$3" -v direction="$4" '
        FNR == NR { if ($1 == "count") count = $0; next }
        $1 == "unit" {
            want = "oem"; if (index(chosen, "," $2 ",") && direction == "install") want = "ours"
            if ($3 != want) bad = 1
        }
        $1 == "count" && $0 != count { bad = 1 }
        END { exit bad }' "$1" "$2"
}

# Both images end with a newline and are well-formed XML (the firmware's xmllint).
disable_services_sm_xml() {
    xmllint=$(command -v xmllint) || { printf 'Cannot verify the service configuration XML.\n' >&2; return 1; }
    for image in "$2" "$3"; do
        disable_services_ends_with_newline "$image" || {
            printf 'Service configuration check failed (%s): Invalid file ending.\n' "$1" >&2; return 1;
        }
        "$xmllint" --noout "$image" > /dev/null 2>&1 || {
            printf 'Service configuration is not well-formed XML: %s.\n' "$1" >&2; return 1;
        }
    done
}

# Validate the prepared patch $2 of the master asset $1 against the image $3 for the units $4;
# $5 is the action the installer plans (install, uninstall, status or verify).
disable_services_validate_sm() (
    master=$1; prepared=$(disable_services_absolute "$2"); before=$3; chosen=$4; requested=$5
    file=${master##*/}; file=${file%.patch}
    work=$(mktemp -d /tmp/mzd-disable-services.XXXXXX) || exit 1
    trap 'rm -rf "$work"' 0
    trap 'exit 130' INT
    trap 'exit 143' TERM
    disable_services_workspace "$work" "$before" || exit 1
    disable_services_sm_scan "$master" "$before" > "$work/before.scan" || exit 1
    disable_services_sm_problem "$work/before.scan" "$work/before.scan" "$file" || exit 1
    direction=$(disable_services_sm_direction "$work/before.scan" "$chosen") || exit 1
    [ "$direction" != bad ] || {
        odd=$(disable_services_sm_odd_units "$work/before.scan" "$chosen")
        printf 'Unknown or partial edit of the service lines: %s (%s).%s\n' "$file" "${odd:-unknown}" ' Another tool may have changed it. Uninstall that tool or run Tools > Restore System.' >&2; exit 1;
    }
    disable_services_apply "$work" "$prepared" "$direction" "$file" || exit 1
    disable_services_sm_scan "$master" "$work/edit/target.data" > "$work/after.scan" || exit 1
    # An install must not make a service wait (also a prerequisite, checked before anything is saved).
    # The status and the checks after an action report the state; an uninstall puts the OEM lines
    # back, so any wait it leaves was there before the install, and refusing it would keep the
    # services disabled.
    baseline="$work/after.scan"
    [ "$direction:$requested" != install:install ] || baseline="$work/before.scan"
    disable_services_sm_problem "$work/after.scan" "$baseline" "$file" || exit 1
    disable_services_sm_consistent "$work/before.scan" "$work/after.scan" "$chosen" "$direction" || {
        printf 'The prepared %s is not consistent.\n' "$file" >&2; exit 1;
    }
    disable_services_sm_xml "$file" "$before" "$work/edit/target.data"
)

# ---------------------------------------------------------------------------- systemApp.js validation

# Facts about systemApp.js image $2 for patch $1, as "OLD NEW MISSING LINES": how often the
# patch's old and new filter lines occur, how many unit rows do not occur exactly once, line count.
disable_services_js_scan() {
    awk -v q="'" -v rows="$(disable_services_column 3 all)" '
        FNR == NR {
            if ($0 ~ /^-/ && $0 !~ /^--- /) old = substr($0, 2)
            if ($0 ~ /^\+/ && $0 !~ /^\+\+\+ /) new = substr($0, 2)
            next
        }
        FNR == 1 { count = split(rows, row, "|") }
        {
            if ($0 == old) old_hits++
            if ($0 == new) new_hits++
            for (i = 1; i <= count; i++) {
                s = $0; name = "appName : " q row[i] q ","
                while ((j = index(s, name)) > 0) { row_hits[i]++; s = substr(s, j + 1) }
            }
        }
        END {
            for (i = 1; i <= count; i++) if (row_hits[i] != 1) missing++
            print old_hits + 0, new_hits + 0, missing + 0, FNR
        }' "$1" "$2"
}

# Number of lines that differ between $1 and $2 (-1 when the line counts differ).
disable_services_changed_lines() {
    awk 'FNR == NR { line[FNR] = $0; lines = FNR; next }
         { if (!(FNR in line) || line[FNR] != $0) changed++ }
         END { if (FNR != lines) changed = -1; print changed + 0 }' "$1" "$2"
}

# Validate the prepared patch $2 against the image $3: exactly the filter line changes.
disable_services_validate_js() (
    prepared=$(disable_services_absolute "$2"); before=$3
    work=$(mktemp -d /tmp/mzd-disable-services.XXXXXX) || exit 1
    trap 'rm -rf "$work"' 0
    trap 'exit 130' INT
    trap 'exit 143' TERM
    disable_services_workspace "$work" "$before" || exit 1
    state=$(disable_services_js_scan "$prepared" "$before") || exit 1
    case "$state" in
        '1 0 0 '*) direction=install ;;
        '0 1 0 '*) direction=uninstall ;;
        *) printf 'Unknown edit of the Entertainment list in systemApp.js.%s\n' ' Another tool may have changed it. Uninstall that tool or run Tools > Restore System.' >&2; exit 1 ;;
    esac
    disable_services_apply "$work" "$prepared" "$direction" systemApp.js || exit 1
    after=$(disable_services_js_scan "$prepared" "$work/edit/target.data") || exit 1
    lines=${state##* }
    case "$direction:$after" in
        install:"0 1 0 $lines"|uninstall:"1 0 0 $lines") ;;
        *) printf 'The prepared systemApp.js is not consistent.\n' >&2; exit 1 ;;
    esac
    [ "$(disable_services_changed_lines "$before" "$work/edit/target.data")" = 1 ] || {
        printf 'The prepared systemApp.js changes more than one line.\n' >&2; exit 1;
    }
    disable_services_ends_with_newline "$work/edit/target.data" || {
        printf 'The prepared systemApp.js does not end with a newline.\n' >&2; exit 1;
    }
)

mzd_bundle_main "$@"
