#!/bin/sh
# Factory Reset recovery for the shared GUI runtime. The stock
# /jci/scripts/start_normal_mode.sh runs this on every boot before Opera starts.
# A Factory Reset wipes /data but keeps data_persist: recreate only a missing
# Opera developer hook from this runtime. An existing file is never replaced,
# nothing else is changed and the boot script never sees a failure.
PATH=/usr/sbin:/usr/bin:/sbin:/bin
export PATH
HERE=$(CDPATH= cd "$(dirname "$0")" 2>/dev/null && pwd -P) || exit 0
INTEGRATION=${MZD_GUI_RECOVER_INTEGRATION:-/tmp/mnt/data/integration}
HOOK="$INTEGRATION/developer_mode_GuiConfig.js"
SOURCE="$HERE/boot.js"
[ -f "$SOURCE" ] && [ ! -L "$SOURCE" ] || exit 0
[ ! -e "$HOOK" ] && [ ! -L "$HOOK" ] || exit 0
[ ! -L "$INTEGRATION" ] || exit 0
mkdir -p "$INTEGRATION" 2>/dev/null && [ -d "$INTEGRATION" ] || exit 0
temp="$INTEGRATION/.developer_mode_GuiConfig.js.mzd-recover-$$"
rm -f "$temp" 2>/dev/null
if cp "$SOURCE" "$temp" 2>/dev/null && cmp -s "$SOURCE" "$temp" && chmod 644 "$temp" &&
    [ ! -e "$HOOK" ] && [ ! -L "$HOOK" ] && mv "$temp" "$HOOK" 2>/dev/null; then
    sync
    exit 0
fi
rm -f "$temp" 2>/dev/null
exit 0
