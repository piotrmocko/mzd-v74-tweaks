#!/bin/sh
# Check GitHub for a newer release and stage it on the USB drive.
set -u
SELF=$(readlink -f "$0") || exit 1
HERE=$(dirname "$SELF")
ROOT=$(CDPATH= cd "$HERE/../.." && pwd) || exit 1
USER_SOURCES="$ROOT/user/update-installer/sources"
TAB=$(printf '\t')
UPDATE="$ROOT/update"
UPDATE_REPOSITORY=piotrmocko/mzd-v74-tweaks
UPDATE_MIN_KB=65536
UPDATE_BRANCH_MIN_KB=163840

case "${1:-}" in
    ''|-h|--help) printf 'Usage: sh run.sh <run|status|settings|preflight> [source=<id>] [kind=release|branch] [version=<option>] [branch=<option>] [mode=download|check|replace|discard]\n'; exit 0 ;;
    status|settings|preflight) [ "$#" = 1 ] || { printf 'Unexpected arguments for %s.\n' "$1" >&2; exit 1; } ;;
    run) ;;
    *) printf 'Unsupported action. Use run, status, settings or preflight.\n' >&2; exit 1 ;;
esac
ACTION=$1; shift

. "$ROOT/lib/manifest.sh" || exit 1
. "$ROOT/lib/report.sh" || exit 1
. "$ROOT/lib/version.sh" || exit 1
. "$ROOT/lib/status.sh" || exit 1
. "$ROOT/lib/export.sh" || exit 1
. "$HERE/fetch.sh" || exit 1
. "$HERE/versions.sh" || exit 1
mzd_manifest_load "$HERE/manifest.conf" || exit 1

# GitHub ignores case and a trailing .git.
update_is_official() {
    awk -v name="$1" -v official="$UPDATE_REPOSITORY" 'BEGIN {
        name = tolower(name); sub(/[.]git$/, "", name)
        exit name "" != tolower(official)
    }'
}
# Prints the repository, followed by " unsigned" and " branches" when the file says so. Branches are never signed.
update_repository() {
    awk '
        {sub(/\r$/, "")}
        /^repository=[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/ {if (++seen == 1) value = substr($0, 12); next}
        /^unsigned=(true|false)$/ {if (++flags > 1) bad = 1; unsigned = $0 == "unsigned=true"; next}
        /^branches=(true|false)$/ {if (++choices > 1) bad = 1; branches = $0 == "branches=true"; next}
        {bad = 1}
        END {
            if (bad || seen != 1) exit 1
            if (unsigned) value = value " unsigned" (branches ? " branches" : "")
            print value
        }
    ' "$1"
}
# One line per source: ID, repository, public key file or "unsigned", whether to list branches.
update_sources() {
    printf 'official\t%s\t%s\tfalse\n' "$UPDATE_REPOSITORY" "$HERE/assets/release-key.pem"
    for source_file in "$USER_SOURCES"/*.conf; do
        [ -f "$source_file" ] && [ ! -L "$source_file" ] || continue
        source_id=${source_file##*/}; source_id=${source_id%.conf}
        case "$source_id" in official|[!a-z0-9]*|*[!a-z0-9_-]*) continue ;; esac
        [ "${#source_id}" -le 32 ] && repository=$(update_repository "$source_file") || continue
        ! update_is_official "${repository%% *}" || continue
        source_key="$USER_SOURCES/$source_id.pem"; source_branches=false
        case "$repository" in *' unsigned'*) source_key=unsigned ;; esac
        case "$repository" in *' branches') source_branches=true ;; esac
        printf '%s\t%s\t%s\t%s\n' "$source_id" "${repository%% *}" "$source_key" "$source_branches"
    done | head -n 8
}
update_can_install() { [ "$1" = unsigned ] || mzd_asset_readable "$1"; }
# The default is the first source that can install. A single source leaves nothing to choose, so it is not shown.
update_source_settings() {
    update_sources | while IFS="$TAB" read -r source_id repository key branches; do
        usable=0; ! update_can_install "$key" || usable=1
        label=$source_id
        [ "$source_id" != official ] || label=Official
        [ "$key" != unsigned ] || label="$label (unsigned)"
        printf '%s\t%s\t%s\n' "$source_id" "$label" "$usable"
    done | awk -F"$TAB" '
        NR == 1 {options = $1; labels = $2}
        NR > 1 {options = options " " $1; labels = labels "|" $2}
        NR == 1 || ($3 == 1 && !usable) {first = $1}
        $3 == 1 {usable = 1}
        END {
            if (!NR) exit 1
            print "setting.source.options=" options
            print "setting.source.labels=" labels
            print "setting.source.default=" first
            if (NR == 1) print "setting.source.when=mode:"
        }
    '
}
update_any_key() {
    update_sources | {
        while IFS="$TAB" read -r source_id repository key branches; do ! update_can_install "$key" || exit 0; done
        exit 1
    }
}
# Folders in tweaks/ that are neither in the new package nor part of the running release.
# Without the release's list nothing can be recognized as dropped, so everything is kept.
update_own_tweaks() {
    for own_path in "$ROOT/tweaks"/*; do
        own_id=${own_path##*/}
        [ -d "$own_path" ] && [ ! -e "$UPDATE/new/tweaks/$own_id" ] || continue
        ! awk -v id="$own_id" '$0 == id "" {found=1} END {exit !found}' "$ROOT/lib/release-tweaks.txt" 2>/dev/null || continue
        printf '%s\n' "$own_id"
    done
}
update_space() {
    free_kb=$(df -Pk "$ROOT" | awk 'NR == 2 {print $4}')
    case "$free_kb" in ''|*[!0-9]*) mzd_fail 'Cannot determine USB free space.' ;; esac
    [ "$free_kb" -ge "$1" ] || mzd_fail "Not enough free space on the USB drive (need $((($1 + 1023) / 1024)) MB)."
}
update_curl_check() {
    mzd_status_dependencies 2>/dev/null || {
        printf 'Install System > Secure Downloads (curl) first. If it is already installed, install it again.\n'
        return 1
    }
}
update_ready_check() {
    mzd_export_mount || return 1
    for tool in openssl unzip route stat df awk; do
        command -v "$tool" >/dev/null 2>&1 || { printf 'Required tool is missing: %s\n' "$tool" >&2; return 1; }
    done
    update_curl_check >&2
}

update_online() {
    route -n | awk '$1 == "0.0.0.0" {found=1} END {exit !found}' || {
        printf 'The car has no internet connection. Join a Wi-Fi network or phone hotspot in the car settings. Wireless Android Auto and CarPlay can keep the Wi-Fi radio busy.\n'
        return 1
    }
}

if [ "$ACTION" = preflight ]; then
    reason=$(update_curl_check) || printf 'warning\t%s\n' "$reason"
    reason=$(update_online 2>/dev/null) || printf 'warning\t%s\n' "${reason:-Cannot check the internet connection.}"
    ! update_sources | grep -q "${TAB}unsigned${TAB}" ||
        printf 'warning\tReleases and branches of repositories marked (unsigned) are not checked for a signature. Whoever controls such a repository gets full access to your car.\n'
    update_version_warnings
    exit 0
fi
if [ "$ACTION" = settings ]; then
    update_load_versions >/dev/null 2>&1
    update_source_settings && update_version_settings
    exit $?
fi
if [ "$ACTION" = status ]; then
    if reason=$(update_ready_check 2>&1) && { update_any_key || { reason='No update source has a signing key, so updates cannot be verified.'; false; }; }; then
        printf 'uninstalled\n'
    else printf 'unavailable\n'; printf '%s\n' "$reason" >&2; fi
    exit 0
fi

UPDATE_TMP=$(mktemp -d /tmp/mzd-update-installer.XXXXXX) || exit 1
UPDATE_CHILD=''
UPDATE_TICKER=''
update_cleanup() {
    for child in $UPDATE_CHILD $UPDATE_TICKER; do kill "$child" 2>/dev/null || :; done
    rm -rf "$UPDATE_TMP" "$UPDATE/download" || :
}
trap update_cleanup 0
trap 'exit 130' INT
trap 'exit 143' TERM

. "$ROOT/lib/settings.sh" || exit 1
{ update_source_settings && update_version_settings; } > "$UPDATE_TMP/live" || { printf 'Invalid update source configuration.\n' >&2; exit 1; }
MZD_SETTINGS_LIVE="$UPDATE_TMP/live"; export MZD_SETTINGS_LIVE
if [ -z "${MZD_SETTINGS_FILE:-}" ]; then
    mzd_settings_normalize "$HERE/manifest.conf" "$@" > "$UPDATE_TMP/settings" || exit 1
    MZD_SETTINGS_FILE="$UPDATE_TMP/settings"; export MZD_SETTINGS_FILE
else
    [ "$#" = 0 ] || { printf 'Values already supplied by the controller.\n' >&2; exit 1; }
fi
mzd_settings_check "$HERE/manifest.conf" "$MZD_SETTINGS_FILE" || exit 1
MODE=$(mzd_setting mode) || exit 1
SOURCE=$(mzd_setting source) || exit 1
KIND=$(mzd_setting kind) || exit 1
if [ "$KIND" = branch ]; then VERSION=$(mzd_setting branch); else VERSION=$(mzd_setting version); fi || exit 1
update_sources | awk -F"$TAB" -v want="$SOURCE" '$1 == want {print $2; print $3}' > "$UPDATE_TMP/source" || exit 1
REPOSITORY=$(sed -n '1p' "$UPDATE_TMP/source"); KEY=$(sed -n '2p' "$UPDATE_TMP/source")
[ -n "$REPOSITORY" ] || { printf 'The selected update source no longer exists.\n' >&2; exit 1; }
if [ "$MODE" = discard ] || [ "$VERSION" = latest ]; then KIND=latest
elif [ "$VERSION" = none ]; then printf 'Choose a branch first. If none is listed, open Update MZD Installer again.\n' >&2; exit 1
else
    update_cached_versions | awk -F"$TAB" -v source="$SOURCE" -v option="$VERSION" \
        '$1 == source && $2 == option {print $3; print $4; print $5}' > "$UPDATE_TMP/version"
    KIND=$(sed -n '1p' "$UPDATE_TMP/version"); NAME=$(sed -n '2p' "$UPDATE_TMP/version"); COMMIT=$(sed -n '3p' "$UPDATE_TMP/version")
    case "$KIND" in release|branch) ;; *) printf 'The selected version is no longer listed. Open Update MZD Installer again.\n' >&2; exit 1 ;; esac
fi
[ "$MODE" = discard ] || update_ready_check || exit 1

mzd_begin "$SELF" "$ID" update_cleanup
mzd_report_start
[ "$MODE" = discard ] || printf 'Repository: %s\n' "$REPOSITORY"

# Runs a step with its stderr captured, so that the reason reaches the result dialog.
update_step() {
    "$@" 2> "$UPDATE_TMP/reason"
    step_code=$?
    [ "$step_code" = 0 ] || [ "$step_code" = 4 ] || mzd_fail "$(cat "$UPDATE_TMP/reason")"
    return "$step_code"
}

! mzd_update_unfinished "$ROOT" ||
    mzd_fail 'The last update is not finished. Select Exit, then unplug the USB drive and plug it in again. If this message comes back, copy MZD Installer to the USB drive on a computer.'
if [ "$MODE" = discard ]; then
    [ -e "$UPDATE/ready" ] || { MZD_SUCCESS='There is no download to delete.'; exit 0; }
    rm -f "$UPDATE/ready" && sync && rm -rf "$UPDATE/new" "$UPDATE/apply.sh" || mzd_fail 'Cannot write to the USB drive.'
    MZD_SUCCESS='The download was deleted. MZD Installer on this USB drive was not changed.'; exit 0
fi
CURRENT=$(mzd_installer_version "$ROOT")
[ "$CURRENT" != unknown ] || mzd_fail 'The VERSION file on this USB drive is missing or invalid.'
[ "$MODE" = check ] || ! mzd_update_all_pending "$ROOT" ||
    mzd_fail 'Update All was interrupted and still has tweaks to put back from this USB drive. Run Update All in that car first. If no car needs it any more, delete the folders in exports/update-all/pending/.'
reason=$(update_online) || mzd_fail "$reason"

ORIGIN=$REPOSITORY
case "$KIND" in
    latest)
        mzd_export_progress 0 0 'Checking for updates'
        update_step update_latest_tag "$REPOSITORY" 'Checking for updates' ;;
    release) UPDATE_TAG=$NAME ;;
    branch)
        [ "$KEY" = unsigned ] || mzd_fail 'Branches are not signed, so they need a repository with unsigned=true.'
        ORIGIN="$REPOSITORY $NAME $COMMIT"; UPDATE_TAG='' ;;
esac
if [ "$KIND" = branch ]; then
    LABEL="Branch $NAME ($(printf '%.7s' "$COMMIT"))"
    [ "$MODE" = replace ] || [ "$(cat "$ROOT/lib/update-source.txt" 2>/dev/null)" != "$ORIGIN" ] || {
        MZD_SUCCESS="Nothing newer: this USB drive already has $LABEL. Choose Download even if same or older to download it again."; exit 0
    }
else
    LABEL="Version $UPDATE_TAG"
    printf 'Current: %s, selected: %s\n' "$CURRENT" "$UPDATE_TAG"
    if [ "$MODE" != replace ] && ! update_is_newer "$UPDATE_TAG" "$CURRENT"; then
        if [ -s "$ROOT/lib/update-source.txt" ]; then
            read -r branch_repository branch_name branch_commit < "$ROOT/lib/update-source.txt"
            MZD_SUCCESS="This USB drive has branch $branch_name ($(printf '%.7s' "$branch_commit")) of $branch_repository, version $CURRENT. Choose Download even if same or older to replace it with version $UPDATE_TAG of $REPOSITORY."
        elif [ "$KIND" = latest ]; then MZD_SUCCESS="Nothing newer in $REPOSITORY: it has $UPDATE_TAG and this USB drive has $CURRENT."
        else MZD_SUCCESS="$LABEL is not newer than this USB drive ($CURRENT). Choose Download even if same or older to install it."; fi
        exit 0
    fi
fi
if [ "$MODE" != replace ] && [ "$(sed -n '3p' "$UPDATE/ready" 2>/dev/null)" = "$ORIGIN" ] && [ -d "$UPDATE/new" ] &&
    { [ "$KIND" = branch ] || [ "$(sed -n '1p' "$UPDATE/ready")" = "$UPDATE_TAG" ]; }; then
    if [ "$MODE" = check ]; then
        MZD_SUCCESS="$LABEL is already downloaded. It is applied when MZD Installer closes."; exit 0
    fi
    MZD_STATUS='MZD_EXIT_REQUIRED mode=discard'
    MZD_SUCCESS="$LABEL is already downloaded. Select OK to close MZD Installer and apply it."; exit 0
fi
if [ "$MODE" = check ]; then
    MZD_SUCCESS="$LABEL is available in $REPOSITORY (this USB drive has $CURRENT). Choose Download if newer to get it."; exit 0
fi

[ "$KEY" = unsigned ] || mzd_asset_readable "$KEY" || mzd_fail "There is no signing key for $REPOSITORY, so its releases cannot be verified. Nothing was changed."
if [ "$KIND" = branch ]; then
    url="https://codeload.github.com/$REPOSITORY/zip/$COMMIT"; max_kb=$UPDATE_BRANCH_MAX_KB; min_kb=$UPDATE_BRANCH_MIN_KB
    message="Downloading branch $NAME"; missing="$LABEL no longer exists in $REPOSITORY."
else
    url="https://github.com/$REPOSITORY/releases/download/$UPDATE_TAG/mzd-v74-tweaks-$UPDATE_TAG.zip"
    max_kb=$UPDATE_ARCHIVE_MAX_KB; min_kb=$UPDATE_MIN_KB
    message="Downloading version $UPDATE_TAG"; missing="Version $UPDATE_TAG has no installer package."
fi
signature="$UPDATE_TMP/release.sig"
[ "$KEY" = unsigned ] ||
    update_step update_fetch "$url.sig" "$signature" 'Downloading the signature' "$UPDATE_SIGNATURE_MAX_KB" ||
    mzd_fail "Version $UPDATE_TAG has no signature, so it cannot be installed from the car. Download it on a computer."
update_step update_fetch "$url" "$UPDATE_TMP/package" 'Checking the download' "$max_kb" -I || mzd_fail "$missing"
rm -f "$UPDATE/ready" && rm -rf "$UPDATE/download" "$UPDATE/new" "$UPDATE/old" "$UPDATE/failed" || mzd_fail 'Cannot write to the USB drive.'
update_space "$min_kb"
mkdir -p "$UPDATE/download" "$UPDATE/new" || mzd_fail 'Cannot write to the USB drive.'
archive="$UPDATE/download/release.zip"
update_step update_fetch "$url" "$archive" "$message" "$max_kb" || mzd_fail "$missing"

mzd_export_progress 0 0 'Verifying the download'
[ "$KEY" = unsigned ] || openssl dgst -sha256 -verify "$KEY" -signature "$signature" "$archive" ||
    mzd_fail "The download is not signed with the key for $REPOSITORY. Nothing was changed."
mzd_export_progress 0 0 'Unpacking the update'
if [ "$KIND" = branch ]; then
    # GitHub packs the whole repository into one folder.
    unzip -q -o "$archive" '*/usb/*' -d "$UPDATE/download/tree" || mzd_fail 'Could not unpack the update. Nothing was changed.'
    for path in "$UPDATE/download/tree"/*/usb; do
        [ -d "$path" ] && rmdir "$UPDATE/new" && mv "$path" "$UPDATE/new" || mzd_fail 'The branch has no usb folder. Nothing was changed.'
    done
    UPDATE_TAG=$(mzd_installer_version "$UPDATE/new")
    [ "$UPDATE_TAG" != unknown ] || mzd_fail 'The branch has no valid VERSION file. Nothing was changed.'
else
    unzip -q -o "$archive" -d "$UPDATE/new" || mzd_fail 'Could not unpack the update. Nothing was changed.'
    [ "$(mzd_installer_version "$UPDATE/new")" = "$UPDATE_TAG" ] ||
        mzd_fail 'The package does not contain the announced version. Nothing was changed.'
fi
for name in autorun.sh installer.sh; do
    [ -f "$UPDATE/new/$name" ] || mzd_fail "The package is missing $name. Nothing was changed."
done
for name in lib tweaks ui; do
    [ -d "$UPDATE/new/$name" ] || mzd_fail "The package is missing $name. Nothing was changed."
done
if [ "$KIND" = branch ]; then
    for path in "$UPDATE/new/tweaks"/*/; do path=${path%/}; printf '%s\n' "${path##*/}"; done > "$UPDATE/new/lib/release-tweaks.txt" &&
        printf '%s\n' "$ORIGIN" > "$UPDATE/new/lib/update-source.txt" || mzd_fail 'Cannot write to the USB drive.'
fi
rm -rf "$UPDATE/download"
update_own_tweaks > "$UPDATE_TMP/own" || mzd_fail 'Could not list the tweaks on the USB drive.'
kept=''
while IFS= read -r own_id; do
    own_kb=$(du -sk "$ROOT/tweaks/$own_id" | awk '{print $1}')
    update_space "$((${own_kb:-0} + 1024))"
    cp -R "$ROOT/tweaks/$own_id" "$UPDATE/new/tweaks/$own_id" || mzd_fail "Could not copy your own tweak $own_id. Nothing was changed."
    kept="$kept $own_id"
done < "$UPDATE_TMP/own"
one_way=''
[ -d "$UPDATE/new/tweaks/$ID" ] || one_way='
It does not contain Update MZD Installer, so you need a computer to change the version again.'
mkdir -p "$UPDATE/old" && cp "$ROOT/lib/update-apply.sh" "$UPDATE/apply.sh" && sync ||
    mzd_fail 'Could not prepare the update on the USB drive.'
printf '%s\n%s\n%s\n' "$UPDATE_TAG" "$CURRENT" "$ORIGIN" > "$UPDATE/ready.next" && mv "$UPDATE/ready.next" "$UPDATE/ready" && sync ||
    mzd_fail 'Could not prepare the update on the USB drive.'
mzd_export_progress 1 1 'Update ready'
MZD_STATUS='MZD_EXIT_REQUIRED mode=discard'
MZD_SUCCESS="$LABEL is ready. Select OK to apply it; MZD Installer closes and opens again. Do not unplug the USB drive until it does.${kept:+
Your own tweaks are kept:$kept.}$one_way"
