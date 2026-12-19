#!/bin/sh
# Factory Reset recovery for the shared GUI runtime. The stock
# /jci/scripts/start_normal_mode.sh runs this on every boot before Opera starts.
# A Factory Reset wipes /data but keeps data_persist: recreate only a missing
# Opera developer hook from this runtime. An existing file is never replaced,
# nothing else is changed and the boot script never sees a failure.
# The stock init does not order the boot script after the /data mount or the
# Factory Reset wipe (rm -rf /data/* while /data/perform_factory_reset exists):
# wait up to 10 seconds for both, otherwise change nothing. The hook line in the
# boot script likewise waits for data_persist before it starts this file.
PATH=/usr/sbin:/usr/bin:/sbin:/bin
export PATH
HERE=$(CDPATH= cd "$(dirname "$0")" 2>/dev/null && pwd -P) || exit 0
DATA=${MZD_GUI_RECOVER_DATA:-/tmp/mnt/data}
MOUNT=${MZD_GUI_RECOVER_MOUNT:-$DATA}
INTEGRATION=${MZD_GUI_RECOVER_INTEGRATION:-$DATA/integration}
HOOK="$INTEGRATION/developer_mode_GuiConfig.js"
SOURCE="$HERE/boot.js"
[ -f "$SOURCE" ] && [ ! -L "$SOURCE" ] || exit 0
tries=0
until mountpoint -q "$MOUNT" 2>/dev/null && [ ! -e "$DATA/perform_factory_reset" ]; do
    [ "$tries" -lt "${MZD_GUI_RECOVER_TRIES:-50}" ] || exit 0
    usleep 200000 2>/dev/null || sleep 1
    tries=$((tries+1))
done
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
