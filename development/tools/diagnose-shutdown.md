# Shutdown Diagnostic Collector (`diagnose-shutdown.sh`)

[diagnose-shutdown.sh](diagnose-shutdown.sh) is a detached, read-only shutdown diagnostic collector for Mazda CMU (CMU BusyBox 1.19.2 / POSIX `sh`) designed to capture what happens inside the CMU and `lvds_service` when ignition/ACC turns off — even after Wi-Fi and SSH disconnect.

## What This Tool Does

When ignition/ACC turns off, the CMU drops Wi-Fi within ~2 seconds (disconnecting SSH), while the CMU Linux OS remains powered on `B+` during `SYSTEM_DelayState` (the Fuel Consumption / i-stop Ending Screen and Outro animation) before entering `SYSTEM_StandbyState`.

`diagnose-shutdown.sh`:

1. Installs nothing into `/` or `/jci/scripts/stage_1.sh` — it lives only under `/data/mzd-shutdown-diag/`.
2. Detaches into the background (`arm`, writing any collector stderr to `/data/mzd-shutdown-diag/collector.err`) with closed stdin and `SIGHUP` ignored so it keeps running after Wi-Fi/SSH drops.
3. Polls `/sys/class/gpio/ACC_Sense/value` every 200 ms via `usleep` (falling back to 1 s `sleep` if BusyBox `usleep` is unavailable) for up to 120 s by default until ACC state changes. If `--wait` expires without a transition, it logs `TIMEOUT:` in `timeline.log` and still captures a full `--duration` run.
4. Once `ACC_Sense` changes (or `--wait` times out), captures a high-resolution rolling shutdown log under `/data/mzd-shutdown-diag/run-<seq>-u<uptime>/` (up to 5 runs kept, flushed with `sync` at checkpoints so sudden power loss does not lose data):
   - `static.txt`: `version.ini`, `/proc/mounts`, `/jci/lvds/lvds_service` MD5 (`1d3e74362d4a97814a9f0fb316ff583f` stock check), `lvds-handshake-fix` shim status (`lvds_handshake_fix.so` MD5 and `sm.conf` / `sm_WCP.conf` preload state), `fuel-consumption-ending` install status, all GPIO & backlight sysfs values, NVRAM `lvds_*` keys, and `jci-log.sh status all`.
   - `timeline.log`: sampled every 0.5 s for the first 15 s (via `usleep 500000`, falling back to `sleep 1`) and then every 2 s up to 60 s, recording `ACC_Sense` / `Reverse` GPIO values, D-Bus `GetCurrentSystemState` (`2=NORMAL`, `3=IDLE`, `4=DELAY`, `5=STANDBY` — observed from CMU `system_mazda_my14` D-Bus / `running_log` state transitions) & `GetCurrentAccStatus`, `/dev/fb0` 512 KB MD5 hash, and `splashplayer` / `opera` / `lvds_service` / `svcjcinativeguictrl` / `system_mazda_my14` / `jciMMUI` PIDs.
   - `running_log-t2.txt`, `t5.txt`, `t10.txt`, `t20.txt`, `t40.txt`, `final.txt`: filtered entries from both live `/var/log/running_log/log` and the newest rotated `/var/log/running_log/log_*.tar.gz` archives (`LVDS`, `lvds-handshake-fix`, `SYSTEM`, `DisplayStateManager`, `ExtendMode`, `SleepMode`, `ACCOff`, `DispOff`, `brightness`, `HDCP`, `DESERR`, `fault`, `MMUI_SYSTEM`, `ECOENERGY`, `Ending`, `PowerDown`, `Standby`, etc.).
   - `dmesg-t10.txt` / `dmesg-final.txt`: kernel ring buffer snapshots.

## What It Can Be Used For

- Determining whether an aftermarket display turning black immediately at `ACC OFF` is caused by:
  - **Software / LVDS protocol** (for example: `Send ExtendMode Failed`, `Extended Mode Resp = 0`, `DisplayStateManager` jumping straight to `SleepMode` / `brightness 0`, or Ending Screen never starting), which can be fixed in CMU software.
  - **Hardware / display firmware** (for example: `LVDS Video (DESERR)` / `LVDS line fault` errors right when `ACC_Sense` drops while the CMU stays in `SYSTEM_DelayState` and `/dev/fb0` keeps rendering the Ending Screen), which happens because the display cuts its own power directly from its `ACC` wire or HS CAN.
- Verifying `usb/tweaks/fuel-consumption-ending/` delay duration and shutdown outro behavior.

---

## Prerequisites

- SSH access configured with the `cmu` host alias (`~/.ssh/config`).
- To test the Fuel Consumption / i-stop Ending Screen properly:
  - Enable the Ending Screen in Mazda **Fuel Consumption** settings.
  - Start the test from **Ignition ON** (or engine running), **not** just `ACC ON` — Mazda only shows the Ending Screen on `IGN ON → OFF`.

---

## Usage Commands (`cmu` SSH Alias)

Each command is in its own block so it can be copied individually.

### 1. Copy and Arm (with Ignition ON)

1. Copy the script to the CMU (only needed once, or after updating the script):

```sh
scp development/tools/diagnose-shutdown.sh cmu:/tmp/diagnose-shutdown.sh
```

2. Arm the detached shutdown collector on the CMU (returns immediately; waits up to 120 s for `ACC OFF`, then records for 60 s):

```sh
ssh cmu 'sh /tmp/diagnose-shutdown.sh arm'
```

*(Optional)* Check that the collector is running before turning ignition off:

```sh
ssh cmu 'sh /data/mzd-shutdown-diag/diagnose-shutdown.sh status'
```

*(Optional)* Remove the temporary copy in `/tmp`:

```sh
ssh cmu 'rm -f /tmp/diagnose-shutdown.sh'
```

### 2. Reproduce the Shutdown in the Car

1. Turn **Ignition / ACC OFF** within 120 seconds of arming.
2. Watch the screen and note whether it goes dark immediately vs. showing any frame/backlight.
3. Wait at least **30–60 seconds** after turning off before turning ACC back ON so the collector captures the full shutdown window (even if the display went black right away).
4. Turn ACC/Ignition back ON and wait for Wi-Fi/SSH to reconnect.

### 3. Collect and Download Logs

1. Check captured runs (make sure `collector` is `idle` or check the captured `run-*` directory):

```sh
ssh cmu 'sh /data/mzd-shutdown-diag/diagnose-shutdown.sh status'
```

2. Archive `/data/mzd-shutdown-diag` on the CMU (when no output path is given, `pack` saves `mzd-shutdown-diag.tar.gz` to the mounted USB drive the script was run from, or `/tmp/mzd-shutdown-diag.tar.gz` otherwise):

```sh
ssh cmu 'sh /data/mzd-shutdown-diag/diagnose-shutdown.sh pack /tmp/mzd-shutdown-diag.tar.gz'
```

3. Download the archive to the current directory on your computer:

```sh
scp cmu:/tmp/mzd-shutdown-diag.tar.gz ./mzd-shutdown-diag.tar.gz
```

4. Delete the temporary archive from `/tmp` on the CMU:

```sh
ssh cmu 'rm -f /tmp/mzd-shutdown-diag.tar.gz'
```

> [!WARNING]
> Never commit or publish `mzd-shutdown-diag.tar.gz` or extracted vehicle logs.

### 4. Stop or Remove the Tool

Stop an armed/running collector without deleting captured logs:

```sh
ssh cmu 'sh /data/mzd-shutdown-diag/diagnose-shutdown.sh stop'
```

Stop any collector and delete `/data/mzd-shutdown-diag` completely:

```sh
ssh cmu 'sh /data/mzd-shutdown-diag/diagnose-shutdown.sh clean'
```

*(If already cleaned, remove `/tmp/diagnose-shutdown.sh` if present:)*

```sh
ssh cmu 'rm -f /tmp/diagnose-shutdown.sh /tmp/mzd-shutdown-diag.tar.gz'
```

---

## Environment Overrides (Isolated Testing)

| Variable | Default | Purpose |
| --- | --- | --- |
| `SHUTDOWN_DIAG_ROOT` | empty (`/`) | Prefix for all target files (`/data`, `/var`, `/sys`, `/jci`, `/tmp`, `/dev`) |
| `SHUTDOWN_DIAG_PROC` | `/proc` | Synthetic procfs directory for `mounts`, `uptime`, and `<pid>/cmdline` |
| `SHUTDOWN_DIAG_WAIT` | `120` | Default wait timeout in seconds for `ACC_Sense` transition |
| `SHUTDOWN_DIAG_DURATION` | `60` | Default capture duration in seconds after trigger |
| `SHUTDOWN_DIAG_SKIP_REMOUNT` | `0` | Set to `1` to skip USB `ro`->`rw`->`ro` remount during `pack` |
