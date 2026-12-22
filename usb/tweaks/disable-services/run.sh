#!/bin/sh
if [ "${1:-}" = uninstall ] && [ "${2:-}" = --preserve-config ];then . "$(dirname "$(readlink -f "$0")")/../../lib/config-args.sh" || exit 1;fi
set -u
SELF=$(readlink -f "$0") || exit 1
HERE=$(dirname "$SELF")
ROOT=$(CDPATH= cd "$HERE/../.." && pwd) || exit 1
. "$ROOT/lib/bundle.sh" || exit 1

mzd_bundle_prerequisites() (
    firmware=$(mzd_detect_firmware_full 2>/dev/null) || firmware=unknown
    case "$firmware" in
        '74.00.324A EU'|'74.00.324A NA'|'74.00.333A ADR') ;;
        *) printf 'block\tThis firmware (%s) has not been verified for this tweak.' "$firmware"
           printf ' Nothing was changed.\n'; exit 0 ;;
    esac
    tab=$(printf '\t')
    records=$(mzd_components records) || exit 1
    targets=$(printf '%s\n' "$records" | awk -F "$tab" '$1=="patch"{print $2}') || exit 1
    for target in $targets; do
        [ -f "$target" ] && [ ! -L "$target" ] && continue
        printf 'block\tA required system file is missing: %s.\n' "$target"; exit 0
    done
    for target in $targets; do
        [ ! -e "$target.org" ] && [ ! -L "$target.org" ] || continue
        original=$(printf '%s\n' "$records" | awk -F "$tab" -v t="$target" '$1=="patch" && $2==t {print $5}') || exit 1
        mzd_hash_matches "$(mzd_hash "$target")" "$original" && continue
        backup=
        [ ! -e "$target.orig" ] || backup=" Its backup $target.orig was found."
        advice='Remove that change or run Restore System with "Everything" first.'
        printf 'block\t%s was changed by another tool.%s %s\n' "$target" "$backup" "$advice"
        exit 0
    done
    if [ -n "${MZD_SETTINGS_FILE:-}" ]; then
        aha=$(mzd_setting disable_aha) || exit 1
        pandora=$(mzd_setting disable_pandora) || exit 1
        stitcher=$(mzd_setting disable_stitcher) || exit 1
        if [ "$aha:$pandora:$stitcher" = false:false:false ]; then
            printf 'block\tSelect at least one service to disable.\n'; exit 0
        fi
    fi
    info='Your choice is fixed after installation; to change it, uninstall and install again.'
    info="$info Restart the CMU afterwards."
    printf 'info\t%s\n' "$info"
)

# Keep the tagged hunks of the chosen units, read from the saved settings.
mzd_bundle_patch() (
    src=$1; out=$2; requested=${3:-}; before=${4:-}
    a=$(mzd_setting disable_aha) && p=$(mzd_setting disable_pandora) && s=$(mzd_setting disable_stitcher) || exit 1
    keep=,; apps=
    [ "$a" = true ] && { keep="${keep}aha,"; apps=aharadio; }
    [ "$p" = true ] && { keep="${keep}pandora,"; apps="${apps:+$apps|}pandora"; }
    [ "$s" = true ] && { keep="${keep}stitcher,"; apps="${apps:+$apps|}stitcher"; }
    # offboard_service serves Aha and Stitcher.
    [ "$a:$s" = true:true ] && keep="${keep}offboard,"
    if [ "$keep" = , ]; then
        # validate-install: a header-only patch; the prerequisites hook prints the block.
        [ -z "$requested" ] || { printf 'No service is selected.\n' >&2; exit 1; }
        printf -- '--- target.data\n+++ target.data\n' > "$out"; exit 0
    fi
    case "${src##*/}" in
        sm.conf.patch|sm_WCP.conf.patch)
            awk -v keep="$keep" '
                /^(---|\+\+\+) / {print; next}
                /^@@ / {t=$0; sub(/^@@ -[0-9,]+ \+[0-9,]+ @@ ?/,"",t)
                        if(t !~ /^(aha|pandora|stitcher|offboard)$/) bad=1
                        on=index(keep, "," t ",")>0}
                on {print}
                END {exit bad}' "$src" > "$out" || exit 1 ;;
        systemApp.js.patch)
            awk -v apps="$apps" '/^\+/ && index($0,".test(this._masterEntertainmentDataList")>0 {
                    if(!sub(/aharadio\|pandora\|stitcher/,apps)) bad=1} {print} END {exit bad}' "$src" > "$out" || exit 1 ;;
        *) exit 1 ;;
    esac
    [ -z "$before" ] || disable_services_validate "${src##*/}" "$src" "$out" "$before" "$keep"
)

# Facts about one SM image, service-scoped, outside comments. The first file is the
# master asset: its "-"/"+" lines are the anchors of each unit (tag after the second @@).
disable_services_sm_scan() (
    awk '
    FNR == NR {
        if ($0 ~ /^@@ /) { tag = $0; sub(/^@@ -[0-9,]+ \+[0-9,]+ @@ ?/, "", tag); scope = ""
            if (!(tag in seen)) { seen[tag] = 1; units[++nu] = tag }; next }
        if (tag == "") next
        c = substr($0, 1, 1); body = substr($0, 2)
        if ((c == " " || c == "-") && match(body, /<service[ \t][^>]*name="[^"]*"/)) {
            v = substr(body, RSTART, RLENGTH); sub(/.*name="/, "", v); sub(/"$/, "", v); scope = tolower(v)
        }
        if (c == "-") { na++; am[na] = body; at[na] = tag; as[na] = scope }
        else if (c == "+") ap[na] = body
        next
    }
    {
        raw = $0; last = $0; rest = $0; code = ""
        while (rest != "") {
            if (!incomment) {
                i = index(rest, "<!--"); if (!i) { code = code rest; break }
                code = code substr(rest, 1, i - 1); rest = substr(rest, i + 4); incomment = 1
            } else {
                i = index(rest, "-->")
                if (!i) { if (index(rest, "--")) badcomment = 1; break }
                b = substr(rest, 1, i - 1); if (index(b, "--") || b ~ /-$/) badcomment = 1
                rest = substr(rest, i + 3); incomment = 0
            }
        }
        t = raw; n_service += gsub(/<service /, "", t)
        t = raw; n_end += gsub(/<\/service>/, "", t)
        t = raw; n_dep += gsub(/<dependency /, "", t)
        t = raw; n_open += gsub(/<!--/, "", t)
        t = raw; n_close += gsub(/-->/, "", t)
        if (code !~ /[^ \t]/) next
        t = code; if (gsub(/<service[ \t]/, "", t) > 1) bad_layout = 1
        t = code; if (gsub(/<dependency[ \t]/, "", t) > 1) bad_layout = 1
        t = code; names_seen = gsub(/autorun|reset_board/, "", t); s = code; values_seen = 0
        while (match(s, /(autorun|reset_board)="[^"]*"/)) {
            v = substr(s, RSTART, RLENGTH); sub(/^[a-z_]*="/, "", v); sub(/"$/, "", v); values_seen++
            if (tolower(v) !~ /^(yes|no|true|false|on|off)$/) badvalue = 1
            s = substr(s, RSTART + RLENGTH)
        }
        if (names_seen != values_seen) badvalue = 1
        if (match(code, /<service[ \t]/)) {
            current = ""
            if (match(code, /[ \t]name="[^"]*"/)) current = tolower(substr(code, RSTART + 7, RLENGTH - 8))
            if (current == "") unnamed = 1
            if (!(current in count)) list[++nn] = current
            count[current]++
            # Missing autorun counts as running: the safe side for dependency checks.
            run[current] = 1
            if (match(code, /autorun="[^"]*"/)) {
                v = tolower(substr(code, RSTART + 9, RLENGTH - 10))
                run[current] = (v == "yes" || v == "true" || v == "on")
            }
            closed = (code ~ /\/>[ \t]*$/)
        } else closed = 0
        if (match(code, /<dependency[ \t]/)) {
            if (match(code, /[ \t]value="[^"]*"/)) {
                nd++; dep_of[nd] = current; dep[nd] = tolower(substr(code, RSTART + 8, RLENGTH - 9))
            }
            else unnamed = 1
        }
        for (k = 1; k <= na; k++) if (as[k] == current) {
            if (raw == am[k]) m[k]++
            if (raw == ap[k]) p[k]++
        }
        if (closed || index(code, "</service>")) current = ""
    }
    END {
        for (u = 1; u <= nu; u++) {
            state = ""
            for (k = 1; k <= na; k++) if (at[k] == units[u]) {
                if (m[k] == 1 && p[k] == 0) one = "oem"; else if (m[k] == 0 && p[k] == 1) one = "ours"; else one = "bad"
                if (state == "") state = one; else if (state != one) state = "bad"
            }
            print "unit", units[u], state
        }
        print "count", FNR, n_service, n_end, n_dep, n_open, n_close
        split("stage_ir stage_wifi stage_vr stage_gap2 irs_server irsstitcher_server", named, " ")
        split("blm_ira_pandora offboard_service blm_ira_stitcher blm_ira_aha", more, " ")
        for (i = 1; i <= 4; i++) named[6 + i] = more[i]
        for (i = 1; i <= 10; i++) if (!(named[i] in count) || count[named[i]] != 1)
            print "error V2 Missing or duplicate service " named[i]
        if (badcomment || incomment || last != "</sm_config>") print "error V5 Invalid comment or file ending"
        if (badvalue) print "error V6 Invalid autorun or reset_board value"
        if (unnamed || bad_layout) print "error V7 Unsupported service or dependency line"
        for (i = 1; i <= nn; i++) if (count[list[i]] > 1) print "error V7 Duplicate service " list[i]
        split("irs_server irsstitcher_server blm_ira_pandora offboard_service blm_ira_stitcher blm_ira_aha", ir, " ")
        for (i = 1; i <= 6; i++) disabled[ir[i]] = (ir[i] in run) && !run[ir[i]]
        for (k = 1; k <= nd; k++) {
            if (!(dep[k] in count)) print "error V7 Dependency on a missing service " dep[k]
            else if ((dep[k] in disabled) && disabled[dep[k]] && dep_of[k] != "" && run[dep_of[k]])
                print "error V8 Service " dep_of[k] " would wait for the disabled service " dep[k]
        }
    }' "$1" "$2"
)

disable_services_ends_with_newline() {
    [ -s "$1" ] && [ -z "$(tail -c 1 "$1")" ]
}

disable_services_sm_problem() {
    problem=$(awk '$1 == "error" {sub(/^error [A-Z0-9]+ /, ""); print; exit}' "$1") || return 1
    [ -z "$problem" ] || { printf 'Service configuration check failed (%s): %s.\n' "$file" "$problem" >&2; return 1; }
}

# Refuse any image this plan could write unless it is a known, consistent SM or GUI file.
disable_services_validate() (
    kind=$1; master=$2; prepared=$3; before=$4; keep=$5
    file=${kind%.patch}
    case "$kind" in
        sm.conf.patch|sm_WCP.conf.patch|systemApp.js.patch) ;;
        *) printf 'Unknown asset: %s\n' "$kind" >&2; exit 1 ;;
    esac
    [ "$keep" != , ] || { printf 'No service is selected.\n' >&2; exit 1; }
    case "$prepared" in /*) ;; *) prepared="$PWD/$prepared" ;; esac
    work=$(mktemp -d /tmp/mzd-disable-services.XXXXXX) || exit 1
    trap 'rm -rf "$work"' 0
    mkdir "$work/edit" || exit 1
    cp "$before" "$work/edit/target.data" || exit 1
    if [ "$kind" = systemApp.js.patch ]; then
        disable_services_js_scan() {
            awk -v q="'" '
                FNR == NR { if ($0 ~ /^-/ && $0 !~ /^--- /) minus = substr($0, 2)
                            if ($0 ~ /^\+/ && $0 !~ /^\+\+\+ /) plus = substr($0, 2); next }
                FNR == 1 { split("aharadio pandora stitcher", app, " ") }
                { if ($0 == minus) cm++; if ($0 == plus) cp++
                  for (i = 1; i <= 3; i++) { s = $0; name = "appName : " q app[i] q ","
                      while ((j = index(s, name)) > 0) { rows[i]++; s = substr(s, j + 1) } } }
                END { print cm + 0, cp + 0, rows[1] + 0, rows[2] + 0, rows[3] + 0, FNR }' "$prepared" "$1"
        }
        state=$(disable_services_js_scan "$before") || exit 1
        case "$state" in
            '1 0 1 1 1 '*) direction= ;;
            '0 1 1 1 1 '*) direction=-R ;;
            *) printf 'Unknown edit of the Entertainment list in systemApp.js.\n' >&2; exit 1 ;;
        esac
        mzd_patch_tool "$work" "$work/edit" "$direction" "$prepared" "$work/patch.log" || {
            printf 'The prepared patch does not apply to systemApp.js.\n' >&2; exit 1;
        }
        other=$(disable_services_js_scan "$work/edit/target.data") || exit 1
        lines=${state##* }
        case "$direction:$other" in
            :"0 1 1 1 1 $lines"|-R:"1 0 1 1 1 $lines") ;;
            *) printf 'The prepared systemApp.js is not consistent.\n' >&2; exit 1 ;;
        esac
        changed=$(awk '
            FNR == NR {a[FNR] = $0; n = FNR; next}
            {if (!(FNR in a) || a[FNR] != $0) d++}
            END {if (FNR != n) d = -1; print d + 0}' "$before" "$work/edit/target.data") || exit 1
        [ "$changed" = 1 ] && disable_services_ends_with_newline "$work/edit/target.data" || {
            printf 'The prepared systemApp.js changes more than one line.\n' >&2; exit 1;
        }
        exit 0
    fi
    disable_services_sm_scan "$master" "$before" > "$work/before.scan" || exit 1
    disable_services_sm_problem "$work/before.scan" || exit 1
    direction=$(awk -v keep="$keep" '
        $1 == "unit" && index(keep, "," $2 ",") { if (s == "") s = $3; else if (s != $3) s = "bad"; next }
        $1 == "unit" && $3 != "oem" { s = "bad" }
        END { if (s == "oem") s = "install"; else if (s == "ours") s = "uninstall"; else s = "bad"; print s }
    ' "$work/before.scan") || exit 1
    case "$direction" in
        install) flag= ;;
        uninstall) flag=-R ;;
        *) printf 'Unknown or partial edit of the service lines: %s.\n' "$file" >&2; exit 1 ;;
    esac
    mzd_patch_tool "$work" "$work/edit" "$flag" "$prepared" "$work/patch.log" || {
        printf 'The prepared patch does not apply to %s.\n' "$file" >&2; exit 1;
    }
    disable_services_sm_scan "$master" "$work/edit/target.data" > "$work/after.scan" || exit 1
    disable_services_sm_problem "$work/after.scan" || exit 1
    # The other image must hold exactly the chosen units in the opposite state.
    awk -v keep="$keep" -v direction="$direction" '
        FNR == NR { if ($1 == "count") c = $0; next }
        $1 == "unit" {
            want = "oem"; if (index(keep, "," $2 ",") && direction == "install") want = "ours"
            if ($3 != want) bad = 1
        }
        $1 == "count" && $0 != c { bad = 1 }
        END { exit bad }' "$work/before.scan" "$work/after.scan" || {
        printf 'The prepared %s is not consistent.\n' "$file" >&2; exit 1;
    }
    xmllint=$(command -v xmllint) || { printf 'Cannot verify the service configuration XML.\n' >&2; exit 1; }
    for image in "$before" "$work/edit/target.data"; do
        disable_services_ends_with_newline "$image" || {
            printf 'Service configuration check failed (%s): Invalid file ending.\n' "$file" >&2; exit 1;
        }
        "$xmllint" --noout "$image" > /dev/null 2>&1 || {
            printf 'Service configuration is not well-formed XML: %s.\n' "$file" >&2; exit 1;
        }
    done
)

mzd_bundle_main "$@"
