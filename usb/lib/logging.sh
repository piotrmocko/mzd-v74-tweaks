#!/bin/sh
# Literal configuration only: never source/eval data from USB.
mzd_logging_config() {
    MZD_LOG_LEVEL=debug
    MZD_AUTO_START=on
    if [ -e "$HERE/installer.conf" ] || [ -L "$HERE/installer.conf" ]; then
        [ -f "$HERE/installer.conf" ] && [ ! -L "$HERE/installer.conf" ] || return 1
        installer_config=$(awk '
          {sub(/\r$/, "")}
          /^[[:space:]]*($|#)/ {next}
          /^logging=(normal|debug|off)$/ {if (++seen>1) bad=1; value=substr($0,9); next}
          /^auto_start=(on|off)$/ {if (++starts>1) bad=1; start=substr($0,12); next}
          {bad=1}
          END {if (bad) exit 1; print (seen ? value : "debug") " " (starts ? start : "on")}
        ' "$HERE/installer.conf") || return 1
        MZD_LOG_LEVEL=${installer_config% *}
        MZD_AUTO_START=${installer_config#* }
    fi
    export MZD_LOG_LEVEL
}
