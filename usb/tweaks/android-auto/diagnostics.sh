#!/bin/sh
# Used only after successful removal or Restore originals, never by status.
aa_diagnostics_dir() (
    . "$ROOT/lib/components.sh" || exit 1
    printf '%s\n' "${MZD_COMPONENT_STORAGE:-/tmp/mnt/data_persist}/log"
)

aa_diagnostics_check() (
    log_dir=$(aa_diagnostics_dir) || exit 1
    [ ! -L "$log_dir" ] || { printf 'Invalid Android Auto diagnostic directory: %s\n' "$log_dir" >&2; exit 1; }
    [ -d "$log_dir" ] || exit 0
    for log in "$log_dir/aaw-boot.log" "$log_dir"/aaw-boot-*.dmesg; do
        [ -e "$log" ] || [ ! -L "$log" ] || { printf 'Linked Android Auto diagnostic: %s\n' "$log" >&2; exit 1; }
        [ -e "$log" ] || continue
        [ -f "$log" ] && [ ! -L "$log" ] && [ "$(stat -c %h "$log")" = 1 ] || {
            printf 'Invalid owned Android Auto diagnostic: %s\n' "$log" >&2
            exit 1
        }
    done
)

aa_diagnostics_archive() (
    dest=$1
    [ -n "$dest" ] && [ -d "$dest" ] && [ ! -L "$dest" ] || exit 1
    aa_diagnostics_check || exit 1
    log_dir=$(aa_diagnostics_dir) || exit 1
    [ -d "$log_dir" ] || exit 0
    for log in "$log_dir/aaw-boot.log" "$log_dir"/aaw-boot-*.dmesg; do
        [ -e "$log" ] || continue
        cp -a "$log" "$dest/${log##*/}" && cmp -s "$log" "$dest/${log##*/}" || {
            printf 'Cannot archive Android Auto diagnostic: %s\n' "$log" >&2
            exit 1
        }
    done
)

aa_diagnostics_remove() (
    aa_diagnostics_check || exit 1
    log_dir=$(aa_diagnostics_dir) || exit 1
    [ -d "$log_dir" ] || exit 0
    for log in "$log_dir/aaw-boot.log" "$log_dir"/aaw-boot-*.dmesg; do
        [ -e "$log" ] || continue
        rm -f "$log" || {
            printf 'Cannot remove owned Android Auto diagnostic: %s\n' "$log" >&2
            exit 1
        }
    done
)
