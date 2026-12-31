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
#   Patch                       hooks of lib/bundle.sh: reduce an asset to the chosen units; check the
#                               result of the patch probe
#   Service list validation     refuse an sm.conf / sm_WCP.conf image that is not provably consistent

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

# A changed target with an OEM backup (.org) is checked later by the installation plan.
disable_services_block_targets() (
    tab=$(printf '\t')
    records=$(mzd_components records) || exit 1
    while IFS="$tab" read -r kind target _ _ original; do
        [ "$kind" = patch ] || continue
        [ -f "$target" ] && [ ! -L "$target" ] || {
            printf 'A required system file is missing or linked: %s.\n' "$target"; exit 0;
        }
        [ ! -e "$target.org" ] && [ ! -L "$target.org" ] || continue
        mzd_hash_matches "$(mzd_hash "$target")" "$original" && continue
        printf '%s %s\n' "$target is not the original file:" \
            'another tool changed it, or this firmware region is not supported.'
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

# Keep the hunks whose tag (after the second @@) is a chosen unit. A damaged asset is refused: every unit of
# the table has a hunk, and every edit is autorun yes -> no or the dependency blm_ira_aha -> stage_ir.
disable_services_filter_sm() {
    awk -v chosen="$2" -v tags="$(disable_services_column 1 all)" '
        BEGIN { count = split(tags, list, "|"); for (i = 1; i <= count; i++) known[list[i]] = 1 }
        /^(---|\+\+\+) / { print; next }
        /^@@ / { if (want != "") bad = 1
                 tag = $0; sub(/^@@ -[0-9,]+ \+[0-9,]+ @@ ?/, "", tag)
                 if (!(tag in known)) bad = 1
                 seen[tag] = 1; on = index(chosen, "," tag ",") > 0 }
        /^-/ { if (want != "") bad = 1
               want = "+" substr($0, 2)
               if (!sub(/ autorun="yes" /, " autorun=\"no\" ", want) &&
                   !sub(/value="blm_ira_aha"/, "value=\"stage_ir\"", want)) bad = 1 }
        /^\+/ { if ($0 != want) bad = 1; want = "" }
        on { print }
        END { for (tag in known) if (!(tag in seen)) bad = 1
              exit bad || want != "" }' "$1"
}

# The asset adds a filter of the rows of every unit to one line; keep only the rows of the chosen units. A damaged
# asset is refused.
disable_services_filter_js() (
    rows=$(disable_services_column 3 "$2") && [ -n "$rows" ] || exit 1
    awk -v all="/^($(disable_services_column 3 all))\$/" -v rows="/^($rows)\$/" '
        /^-/ && !/^--- / {
            removed++; want = "+" substr($0, 2); sub(/\)$/, "", want)
            want = want " && !" all ".test(this._masterEntertainmentDataList.items[i].appData.appName))"
        }
        /^\+/ && !/^\+\+\+ / {
            added++; if ($0 != want) bad = 1
            n = index($0, all); $0 = substr($0, 1, n - 1) rows substr($0, n + length(all))
        }
        { print }
        END { exit bad || removed != 1 || added != 1 }' "$1"
)

# Hook of lib/bundle.sh: write to $2 the asset $1 reduced to the chosen units. $3 (the requested
# action) is empty when the installer only checks the assets.
mzd_bundle_patch() (
    asset=$1; out=$2; requested=${3:-}
    chosen=$(disable_services_chosen) || exit 1
    if [ "$chosen" = , ]; then
        # Asset check without a selection: a header-only patch; the prerequisites hook prints the block.
        [ -z "$requested" ] || { printf 'No service is selected.\n' >&2; exit 1; }
        printf -- '--- target.data\n+++ target.data\n' > "$out"; exit 0
    fi
    kind=$(disable_services_kind "$asset") || exit 1
    "disable_services_filter_$kind" "$asset" "$chosen" > "$out" || {
        printf 'The USB file %s is damaged or does not match this tweak.\n' "${asset##*/}" >&2; exit 1;
    }
)

# Hook of lib/bundle.sh: check the probed result of the patch written above.
mzd_bundle_validate_patch() (
    chosen=$(disable_services_chosen) && kind=$(disable_services_kind "$1") || exit 1
    "disable_services_validate_$kind" "$1" "$2" "$chosen" "$3"
)

# ---------------------------------------------------------------------------- Shared validation helpers

# True only when the last byte of $1 is a newline: an empty, missing or unreadable file fails.
disable_services_ends_with_newline() {
    case $(tail -c 1 "$1" 2> /dev/null | od -An -tx1) in *' 0a') return 0 ;; esac
    return 1
}

# ---------------------------------------------------------------------------- Service list validation

# Facts about the SM image $2, outside comments, for the tagged anchors of the master asset $1
# (its "-" and "+" lines; the unit tag follows the second @@). One record per line:
#   unit TAG oem|ours|bad      the unit's old lines are present once (oem), its new lines once (ours)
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

# Fail with the first error of the scan $1; $2 names the file.
disable_services_sm_no_error() (
    problem=$(awk '$1 == "error" { sub(/^error /, ""); print; exit }' "$1") || exit 1
    [ -z "$problem" ] || { printf 'Service configuration check failed (%s): %s.\n' "$2" "$problem" >&2; exit 1; }
)

# The new wait an install of the units $2 would make in the service list $3 (master asset $1), or
# nothing. Prints nothing when the edit does not apply: the installation plan refuses that itself.
disable_services_sm_install_wait() (
    work=$(mktemp -d /tmp/mzd-disable-services.XXXXXX) || exit 1
    trap 'rm -rf "$work"' 0
    trap 'exit 130' INT
    trap 'exit 143' TERM
    disable_services_filter_sm "$1" "$2" > "$work/prepared.patch" && cp "$3" "$work/before.data" || exit 1
    mzd_patch_probe "$work" install "$work/prepared.patch" || exit 0
    disable_services_sm_scan "$1" "$3" > "$work/before.scan" || exit 1
    disable_services_sm_scan "$1" "$work/install/target.data" > "$work/after.scan" || exit 1
    disable_services_sm_new_wait "$work/after.scan" "$work/before.scan"
)

# The units of scan $1 (after the edit) in an unexpected state: the chosen units ($2) must be in the state
# the edit ($3) makes, the other units in the OEM state.
disable_services_sm_unexpected() {
    awk -v chosen="$2" -v direction="$3" '
        $1 == "unit" {
            want = "oem"; if (index(chosen, "," $2 ",") && direction == "install") want = "ours"
            if ($3 != want) { if (r != "") r = r ", "; r = r $2 }
        }
        END { print r }' "$1"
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

# Check the service list edit planned in folder $2 (master asset $1) for the units $3; $4 is the
# direction of the edit. New waits are a prerequisite, not checked here: status reports the state, and an
# uninstall that puts the OEM lines back must not be refused for a wait that another edit causes.
disable_services_validate_sm() (
    file=${1##*/}; file=${file%.patch}; before=$2/before.scan; after=$2/after.scan
    disable_services_sm_scan "$1" "$2/before.data" > "$before" || exit 1
    disable_services_sm_scan "$1" "$2/after.data" > "$after" || exit 1
    disable_services_sm_no_error "$after" "$file" || exit 1
    # The probe sees only the chosen units. An edited unit that is not chosen is refused here: for
    # example, putting Aha back while offboard_service stays stopped would make Aha wait forever.
    units=$(disable_services_sm_unexpected "$after" "$3" "$4") || exit 1
    if [ -n "$units" ]; then
        wait=$(disable_services_sm_new_wait "$after" "$before") || exit 1
        printf 'Unexpected service settings in %s: %s.%s\n' "$file" "$units" "${wait:+ $wait.}" >&2; exit 1
    fi
    disable_services_sm_xml "$file" "$2/before.data" "$2/after.data"
)

# The patch probe proves the edit of systemApp.js; it must also keep the final newline.
disable_services_validate_js() {
    disable_services_ends_with_newline "$2/after.data" || {
        printf 'The prepared systemApp.js does not end with a newline.\n' >&2; return 1;
    }
}

mzd_bundle_main "$@"
