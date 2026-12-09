# Boot-Hang Diagnostic Collector (`diagnose-boot-hang.sh`)

[diagnose-boot-hang.sh](diagnose-boot-hang.sh) is a boot-time diagnostic script for Mazda CMU (CMU BusyBox 1.19.2 / POSIX `sh`) designed to capture early boot state when the interface freezes on boot animations (`LoopLogo`, `TranLogo`, or `TranLogoEnd`) before Wi-Fi and SSH become available. Its `install`/`uninstall` commands only add and remove a reversible hook in `/jci/scripts/stage_1.sh`, while the boot-time `collect` run itself is strictly read-only on system configuration.

## What This Tool Does

Because Wi-Fi and SSH only start after `system_mazda_my14` finishes transitioning into `NORMAL` state, logging in manually over SSH after a boot hang is too late to observe the stall while it happens.

When installed, `diagnose-boot-hang.sh`:

1. Copies itself to `/data/mzd-boot-diag/diagnose-boot-hang.sh`.
2. Backs up `/jci/scripts/stage_1.sh` to `/jci/scripts/stage_1.sh.bootdiag.org` (if no backup exists yet; refuses if `stage_1.sh` already contains the hook or differs from the stock OEM MD5 `d740449dea568696660a62fce0fb35bd` unless `--allow-non-oem` is passed to `install`).
3. Appends an idempotent, non-blocking background hook (`sh /data/mzd-boot-diag/diagnose-boot-hang.sh collect`, logging collector stderr to `/data/mzd-boot-diag/collector.err`) to `/jci/scripts/stage_1.sh` (ensuring a trailing newline first if the file does not already end with one).
4. On each boot, records a rolling window of up to 5 boots (`MAX_BOOTS=5`) under `/data/mzd-boot-diag/boot-<seq>-u<uptime>/` over a 120-second window without modifying system settings or blocking startup:
   - `static.txt`: `/jci/version.ini`, `/proc/mounts`, NVRAM `lvds_*` and `region_info` keys, GPIO `ACC_Sense` / `Reverse`, relevant `sm.conf` entries, `lvds-handshake-fix` shim status (`lvds_handshake_fix.so` MD5 and `sm.conf` / `sm_WCP.conf` preload state), startup scripts, and `jci-log.sh status all`.
   - `timeline.log`: periodic snapshots of key CMU processes (`splashplayer`, `opera`, `lvds_service`, `svcjcinativeguictrl`, `sm_svclauncher`, etc.), `/var/run` and `/tmp` ready/PID flags, D-Bus `GetCurrentSystemState` (`1=INIT`, `2=NORMAL`) and `GetCurrentAccStatus`, `/dev/fb0` hashes, loopback TCP sockets, and `wlan0` status.
   - `smctl-t*.txt` and `smctl-final.txt`: Service Manager state checkpoints (`smctl -g`) at ~10 s, ~25 s, ~45 s, ~90 s, and completion.
   - `running_log-t*.txt` / `running_log-final.txt`: filtered `/var/log/running_log/*` entries for `LVDS`, `lvds-handshake-fix`, `SYSTEM`, `DisplayStateManager`, `NormalMode`, `HDCP`, `TranLogo`, `Opera`, `SM`, `wlan`, etc.
   - `dmesg-t*.txt` / `dmesg-final.txt`: kernel ring buffer snapshots.
   - `dbus-service.log` / `dbus-hmi.log`: filtered `dbus-monitor` traces (when `dbus-monitor` is available on the CMU).

## What It Can Be Used For

- Diagnosing boot animation hangs (`TranLogo` / `TranLogoEnd` stuck on screen for 2 minutes) when SSH is unreachable during the freeze.
- Comparing good boots against intermittent stuck boots side by side to identify which service or D-Bus state transition stalled (`INIT` vs `NORMAL`).
- Debugging aftermarket LVDS display UART handshakes (`Invalid NormalMode response`, `Send NormalMode Failed`, UART checksum errors, display type / HDCP configuration).
- Investigating Service Manager startup ordering, Opera GUI launch delays, or late `wlan0`/SSH startup.
- Confirming before/after behavior when testing or validating boot-hang fixes (such as `usb/tweaks/lvds-handshake-fix/`).

---

## Prerequisites

All SSH/SCP commands below use the `cmu` SSH host alias (configured in `~/.ssh/config` for the CMU IP and user) and assume root shell access over SSH. Each command is in its own block so it can be copied individually.

---

## Install the Boot Hook

1. Copy the script to `/tmp` on the CMU:

```sh
scp development/tools/diagnose-boot-hang.sh cmu:/tmp/diagnose-boot-hang.sh
```

2. Install the script into `/data/mzd-boot-diag/` and add the hook to `/jci/scripts/stage_1.sh`:

```sh
ssh cmu 'sh /tmp/diagnose-boot-hang.sh install'
```

3. Verify the hook, backup MD5, and directory status:

```sh
ssh cmu 'sh /data/mzd-boot-diag/diagnose-boot-hang.sh status'
```

4. Remove the temporary copy from `/tmp`:

```sh
ssh cmu 'rm -f /tmp/diagnose-boot-hang.sh'
```

Now reboot the CMU and reproduce normal and/or stuck boots (reconnect over SSH after each boot finishes loading).

---

## Collect and Download Captured Logs

1. Check how many boot directories have been captured:

```sh
ssh cmu 'sh /data/mzd-boot-diag/diagnose-boot-hang.sh status'
```

2. Archive `/data/mzd-boot-diag` on the CMU (when no output path is given, `pack` saves `mzd-boot-diag.tar.gz` to the mounted USB drive the script was run from, or `/tmp/mzd-boot-diag.tar.gz` otherwise):

```sh
ssh cmu 'sh /data/mzd-boot-diag/diagnose-boot-hang.sh pack /tmp/mzd-boot-diag.tar.gz'
```

3. Download the archive to the current directory on your computer:

```sh
scp cmu:/tmp/mzd-boot-diag.tar.gz ./mzd-boot-diag.tar.gz
```

4. Delete the temporary archive from `/tmp` on the CMU:

```sh
ssh cmu 'rm -f /tmp/mzd-boot-diag.tar.gz'
```

> [!WARNING]
> Never commit or publish `mzd-boot-diag.tar.gz` or extracted boot logs — they contain personal vehicle and environment logs.

---

## Uninstall the Boot Hook

Restore `/jci/scripts/stage_1.sh` (from `/jci/scripts/stage_1.sh.bootdiag.org` if `stage_1.sh` is otherwise unchanged, or by stripping only the hook lines if `stage_1.sh` was modified after install) and delete `/data/mzd-boot-diag`:

```sh
ssh cmu 'sh /data/mzd-boot-diag/diagnose-boot-hang.sh uninstall'
```

Or restore `/jci/scripts/stage_1.sh` while keeping captured logs in `/data/mzd-boot-diag`:

```sh
ssh cmu 'sh /data/mzd-boot-diag/diagnose-boot-hang.sh uninstall --keep-logs'
```

---

## Quick Live Checks (Over SSH)

1. Confirm `system_mazda_my14` is in `NORMAL` state (`uint32 2`):

```sh
ssh cmu 'dbus-send --address=unix:path=/tmp/dbus_service_socket --type=method_call --print-reply --dest=com.jci.blm.system /com/jci/blm/system com.jci.blmsystem.Interface.GetCurrentSystemState'
```

2. Confirm `splashplayer` (`TranLogoEnd`) is no longer running (empty output = good):

```sh
ssh cmu 'ps | grep -i splashplayer | grep -v grep'
```

3. Check recent `NormalMode` failure/response log lines in `/var/log/running_log/`:

```sh
ssh cmu 'grep -E "Send NormalMode Failed|Normal Mode Resp|Display request for 0 failed" /var/log/running_log/* 2>/dev/null | tail -n 30'
```

4. Watch `Normal Mode Resp` log count for 5 seconds to verify there is no 10 Hz background retry loop (healthy output stays flat across all 5 lines):

```sh
ssh cmu 'for i in 1 2 3 4 5; do grep -c "Normal Mode Resp" /var/log/running_log/* 2>/dev/null; sleep 1; done'
```

5. Verify the `lvds-handshake-fix` shim is deployed, mapped into `system_mazda_my14`, logging via running logs, and `/jci/lvds/lvds_service` remains stock (`1d3e74362d4a97814a9f0fb316ff583f`):

```sh
ssh cmu 'ls -l /tmp/mnt/data_persist/mzd-tweaks/shims/lvds-handshake-fix/lvds_handshake_fix.so; grep -n "lvds_handshake_fix" /jci/sm/sm.conf /jci/sm/sm_WCP.conf; grep -E "lvds-handshake-fix:" /var/log/running_log/* 2>/dev/null | tail -n 20; md5sum /jci/lvds/lvds_service'
```

---

## Environment Overrides (Isolated Testing)

For isolated container/BusyBox testing without touching a real root filesystem:

| Variable | Default | Purpose |
| --- | --- | --- |
| `BOOT_DIAG_ROOT` | empty (`/`) | Prefix for all target files (`/jci`, `/data`, `/var`, `/tmp`, `/dev`) |
| `BOOT_DIAG_PROC` | `/proc` | Synthetic procfs directory for `mounts`, `uptime`, and `<pid>/cmdline` |
| `BOOT_DIAG_DURATION` | `120` | Sampling duration in seconds during `collect` |
| `BOOT_DIAG_SKIP_REMOUNT` | `0` | Set to `1` to skip `mount -o rw,remount /` and root UID check |
