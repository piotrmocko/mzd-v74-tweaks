#!/bin/sh
# --- Local patch helpers ---
# Every operation takes explicit paths/context; no APP/PATCH_FILE/STATE globals.
# The worker owns locks, writable mounts and multi-file orchestration.


# Distinguish an ordinary rejected hunk from an unavailable/crashed patch tool.
mzd_patch_tool() (
  context=$1; work=$2; flag=$3; patch_file=$4; log=$5
  (cd "$work" && patch -N $flag -p0 -i "$patch_file" < /dev/null) > "$log" 2>&1
  result=$?
  if [ "$result" -gt 1 ] || awk '/applet not found|not found|invalid option|unrecognized option|Permission denied|No space left|Read-only file system|out of memory/ {found=1} END {exit !found}' "$log"
  then
    : > "$context/probe-error"
  fi
  exit "$result"
)

# Native BusyBox has no dry-run. Probe a copy and require an exact inverse.
mzd_patch_probe() (
  context=$1
  direction=$2
  patch_file=$3
  work="$context/$direction"
  mkdir -p "$work/inverse" || exit 1
  cp "$context/before.data" "$work/target.data" || exit 1
  if [ "$direction" = install ]
  then
    mzd_patch_tool "$context" "$work" '' "$patch_file" "$work/patch.log" || exit 1
    inverse=-R
  else
    mzd_patch_tool "$context" "$work" -R "$patch_file" "$work/patch.log" || exit 1
    inverse=
  fi
  cmp -s "$context/before.data" "$work/target.data" && exit 1
  cp "$work/target.data" "$work/inverse/target.data" || exit 1
  # inverse is either the fixed -R flag or empty; never caller-provided code.
  mzd_patch_tool "$context" "$work/inverse" "$inverse" "$patch_file" "$work/inverse.log" || exit 1
  cmp -s "$context/before.data" "$work/inverse/target.data"
)

# Prepare a unique USB context: target, patch, known OEM hash, context directory.
# No target writes or mount changes happen here. Call while holding its lock.
mzd_patch_prepare() (
  target=$1
  patch_file=$2
  original=$3
  context=$4
  mode=${5:-normal}
  mzd_require_tools patch diff cp cmp md5sum mv rm || exit 1
  mzd_require_assets "$patch_file" || exit 1
  # Probe copies must never redirect a patch to another runtime path.
  awk '
    /^--- / {old++; if ($0 != "--- target.data") invalid=1}
    /^\+\+\+ / {new++; if ($0 != "+++ target.data") invalid=1}
    END {exit (invalid || old!=1 || new!=1)}
  ' "$patch_file" || mzd_fail 'A patch must change only the relative file target.data.'
  if [ ! -f "$target" ] || [ -L "$target" ]
  then
    mzd_fail 'Target is missing or is a symbolic link.'
  fi
  case "$target:$patch_file:$context" in
    *'
'*) mzd_fail 'Multiline patch paths are unsupported.' ;;
  esac
  case "$target:$patch_file:$context" in
    /*:/*:/*) ;;
    *) mzd_fail 'Absolute patch paths are required.' ;;
  esac
  case "$original" in
    ''|,*,|,*|*,|*[!0-9a-f,]*|*,,*) mzd_fail 'Invalid OEM checksum.' ;;
  esac
  old_ifs=$IFS; IFS=,
  seen_hashes=','; count=0
  for h in $original; do
    [ "${#h}" = 32 ] || { IFS=$old_ifs; mzd_fail 'Invalid OEM checksum.'; }
    case "$seen_hashes" in *",$h,"*) IFS=$old_ifs; mzd_fail 'Invalid OEM checksum.' ;; esac
    seen_hashes="$seen_hashes$h,"
    count=$((count+1))
    [ "$count" -le 16 ] || { IFS=$old_ifs; mzd_fail 'Invalid OEM checksum.'; }
  done
  IFS=$old_ifs
  # CMU readlink -f requires the path to exist. Resolve the existing parent
  # first, then validate the new leaf before creating the unique context.
  parent=$(readlink -f "$(dirname "$context")") || mzd_fail 'Cannot resolve patch context parent.'
  case "$parent" in
    "$MZD_REPORT"|"$MZD_REPORT"/*) ;;
    *) mzd_fail 'Patch contexts must stay in the startup USB report.' ;;
  esac
  leaf=${context##*/}
  case "$leaf" in ''|.|..) mzd_fail 'Invalid patch context leaf.' ;; esac
  context="$parent/$leaf"
  mkdir "$context" || mzd_fail 'Cannot create a unique patch context.'
  printf '%s\n' "$target" > "$context/target.path" || exit 1
  printf '%s\n' "$original" > "$context/original.md5" || exit 1
  cp "$target" "$context/before.data" || mzd_fail 'Cannot save the USB rollback copy.'
  before=$(mzd_hash "$target")
  [ "$(mzd_hash "$context/before.data")" = "$before" ] || mzd_fail 'USB rollback copy mismatch.'
  printf '%s\n' "$before" > "$context/before.md5" || exit 1
  forward=0
  reverse=0
  mzd_patch_probe "$context" install "$patch_file" && forward=1
  mzd_patch_probe "$context" uninstall "$patch_file" && reverse=1
  [ ! -e "$context/probe-error" ] || mzd_fail 'Patch tool failed; the target state could not be inspected.'
  case "$forward:$reverse" in
    1:0) state=uninstalled; direction=install ;;
    0:1) state=installed; direction=uninstall ;;
    1:1)
      # Pure insertion patches can be inserted again by some patch versions.
      # Only opt in for a worker that separately validates unique ownership.
      [ "$mode" = additive ] &&
        awk '/^-/ && !/^---/ {removed=1} END {exit removed}' "$patch_file" ||
        mzd_fail 'Patch state is unknown, partial or ambiguous. No system file changed.'
      state=installed; direction=uninstall ;;
    *) mzd_fail 'Patch state is unknown, partial or ambiguous. No system file changed.' ;;
  esac
  mzd_hash "$context/$direction/target.data" > "$context/desired.md5" || exit 1
  printf '%s\n' "$state" > "$context/state" || exit 1
)

mzd_patch_state() (
  cat "$1/state"
)

mzd_patch_validate_backup() (
  context=$1
  target=$(cat "$context/target.path") || exit 1
  original=$(cat "$context/original.md5") || exit 1
  before=$(cat "$context/before.md5") || exit 1
  backup="$target.org"
  if [ -e "$backup" ] || [ -L "$backup" ]
  then
    if [ ! -f "$backup" ] || [ -L "$backup" ] || ! mzd_hash_matches "$(mzd_hash "$backup")" "$original"
    then
      mzd_fail 'The .org backup is not the known OEM original.'
    fi
  elif ! mzd_hash_matches "$before" "$original"
  then
    # A worker may reconstruct a known shared target in this private context.
    # Only the declared OEM bytes qualify; inspection never creates .org.
    command -v mzd_worker_original >/dev/null 2>&1 &&
      mzd_worker_original "$context/before.data" "$context/original.data" &&
      [ -f "$context/original.data" ] && [ ! -L "$context/original.data" ] &&
      mzd_hash_matches "$(mzd_hash "$context/original.data")" "$original" ||
        mzd_fail 'The shared OEM .org backup is missing. Nothing changed.'
  fi
)

# Publish a file atomically via same-directory temp file, preserving target mode/owner.
mzd_patch_write_atomic() (
  target=$1; data=$2; temp="$target.mzd-restore-$$"
  [ ! -e "$temp" ] && [ ! -L "$temp" ] || exit 1
  if cp -a "$target" "$temp" &&
    cat "$data" > "$temp" &&
    cmp -s "$temp" "$data" &&
    sync &&
    mv -f "$temp" "$target" &&
    sync; then
    exit 0
  fi
  rm -f "$temp" 2>/dev/null || :
  exit 1
)

# Round a file's byte size up to 4 KiB blocks (reported in 1 KiB units for df -Pk).
mzd_patch_size_kb() (
  size=$(stat -c %s "$1") || exit 1
  case "$size" in ''|*[!0-9]*) exit 1 ;; esac
  printf '%s\n' "$(( (size + 4095) / 4096 * 4 ))"
)

# Write one prepared target. Worker must make the appropriate mount writable.
# A failure restores that target's complete previous contents, including other tweaks.
mzd_patch_apply() (
  context=$1
  action=$2
  state=$(mzd_patch_state "$context") || exit 1
  case "$action:$state" in
    install:installed|uninstall:uninstalled) exit 0 ;;
    install:uninstalled|uninstall:installed) ;;
    *) mzd_fail 'Invalid patch action or context state.' ;;
  esac
  mzd_patch_validate_backup "$context" || exit 1
  target=$(cat "$context/target.path") || exit 1
  original=$(cat "$context/original.md5") || exit 1
  before=$(cat "$context/before.md5") || exit 1
  desired=$(cat "$context/desired.md5") || exit 1
  [ "$(mzd_hash "$context/before.data")" = "$before" ] || mzd_fail 'Rollback copy changed.'
  prepared="$context/$action/target.data"
  [ "$(mzd_hash "$prepared")" = "$desired" ] || mzd_fail 'Prepared patch copy changed.'
  [ "$(mzd_hash "$target")" = "$before" ] || mzd_fail 'Target changed while preparing the tweak.'
  diff -U 3 "$context/before.data" "$prepared" > "$context/changes.diff"
  [ "$?" = 1 ] || mzd_fail 'Cannot record the prepared change.'
  mzd_require_tools df stat || exit 1
  target_kb=$(mzd_patch_size_kb "$target") || mzd_fail 'Cannot determine target file size.'
  prepared_kb=$(mzd_patch_size_kb "$prepared") || mzd_fail 'Cannot determine prepared file size.'
  temp_kb=$target_kb
  [ "$prepared_kb" -le "$temp_kb" ] || temp_kb=$prepared_kb
  needed_kb=$temp_kb
  backup="$target.org"
  backup_created=0
  if [ ! -e "$backup" ]
  then
    if mzd_hash_matches "$before" "$original"; then
      backup_kb=$target_kb
    else
      backup_kb=$(mzd_patch_size_kb "$context/original.data") || mzd_fail 'Cannot determine original backup size.'
    fi
    needed_kb=$((backup_kb + temp_kb))
  fi
  available=$(df -Pk "$(dirname "$target")" | awk 'NR==2 {print $4}')
  case "$available" in ''|*[!0-9]*) mzd_fail 'Cannot determine target filesystem space.' ;; esac
  [ "$available" -ge "$needed_kb" ] || mzd_fail 'Not enough free space on target filesystem.'
  if [ ! -e "$backup" ]
  then
    backup_tmp="$backup.mzd-restore-$$"
    [ ! -e "$backup_tmp" ] && [ ! -L "$backup_tmp" ] || mzd_fail 'Temporary OEM backup path already exists.'
    if ! cp -a "$target" "$backup_tmp"; then
      rm -f "$backup_tmp" 2>/dev/null || :
      mzd_fail 'Cannot create the original backup.'
    fi
    if ! mzd_hash_matches "$before" "$original"; then
      # validate_backup has verified this reconstructed copy. Preserve target mode.
      cat "$context/original.data" > "$backup_tmp" || {
        rm -f "$backup_tmp" 2>/dev/null || :
        mzd_fail 'Cannot write the reconstructed original backup.'
      }
    fi
    sync
    if ! mzd_hash_matches "$(mzd_hash "$backup_tmp")" "$original" || ! mv -f "$backup_tmp" "$backup"
    then
      rm -f "$backup_tmp" "$backup" 2>/dev/null || :
      mzd_fail 'Original backup failed.'
    fi
    sync
    if ! mzd_hash_matches "$(mzd_hash "$backup")" "$original"
    then
      rm -f "$backup" 2>/dev/null || :
      mzd_fail 'Original backup failed.'
    fi
    backup_created=1
  fi
  mzd_patch_write_atomic "$target" "$prepared" || mzd_patch_write_atomic "$target" "$prepared"
  current=$(mzd_hash "$target")
  if [ "$current" != "$desired" ]
  then
    if [ "$current" = "$before" ]
    then
      if [ "$backup_created" = 1 ]; then
        rm -f "$backup" 2>/dev/null || :
        sync
      fi
      mzd_fail 'Write failed; the previous file was left unchanged.'
    fi
    if ! mzd_patch_write_atomic "$target" "$context/before.data" || [ "$(mzd_hash "$target")" != "$before" ]
    then
      mzd_fatal 'Write AND rollback failed. Do NOT reboot the CMU.'
    fi
    if [ "$backup_created" = 1 ]; then
      rm -f "$backup" 2>/dev/null || :
      sync
    fi
    mzd_fail 'Write failed; the complete previous file was restored.'
  fi
)

# Explicit rollback for a later worker-specific failure, e.g. SSH activation.
# Refuse to overwrite an intervening change or an unrelated prepared target.
mzd_patch_rollback() (
  context=$1
  target=$(cat "$context/target.path") || mzd_fatal 'Cannot read rollback target path. Do NOT reboot.'
  before=$(cat "$context/before.md5") || mzd_fatal 'Cannot read rollback original checksum. Do NOT reboot.'
  desired=$(cat "$context/desired.md5") || mzd_fatal 'Cannot read rollback prepared checksum. Do NOT reboot.'
  current=$(mzd_hash "$target")
  [ "$current" = "$before" ] && exit 0
  [ "$current" = "$desired" ] || mzd_fatal 'Rollback target changed. Do NOT reboot.'
  [ "$(mzd_hash "$context/before.data")" = "$before" ] || mzd_fatal 'Rollback copy changed. Do NOT reboot.'
  mzd_patch_write_atomic "$target" "$context/before.data" || mzd_fatal 'Rollback failed. Do NOT reboot.'
  [ "$(mzd_hash "$target")" = "$before" ] || mzd_fatal 'Rollback failed. Do NOT reboot.'
)
