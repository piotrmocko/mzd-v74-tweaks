# `sysinfo.sh` — Standalone CMU Hardware & Health Collector

`sysinfo.sh` is a standalone, read-only diagnostic script for the Mazda Connect CMU. It collects hardware identity, eMMC wear metrics, kernel/dmesg logs, runtime health, vehicle telemetry from SMDB, and D-Bus diagnostic state, then writes the results to a USB drive.

## What it is for

Use `sysinfo.sh` when you need a single snapshot of a physical CMU for:

- **Hardware and firmware identification**: checking part numbers, `/jci/version.ini`, kernel version/cmdline, WCP vs. legacy board strapping GPIOs, and Wi-Fi/Bluetooth (`wl12xx`) or USB hardware.
- **CMU health triage**: inspecting eMMC `life_time` and `pre_eol_info`, thermal zones, CPU frequency scaling, memory usage, filesystem space/inodes, watchdog GPIO state, top processes, and `dmesg` errors/warnings.
- **Vehicle & SMDB telemetry inspection**: dumping SMDB vehicle namespaces and decoding key metrics (battery SOC, speed, RPM, engine load, temperatures, fuel gauge, gear/lever, trip distance, and fuel economy).
- **Fault / state diagnostics**: querying JCI D-Bus system/ACC state and `com.jci.vbs.diag` introspection, and scanning `dmesg` and `/var/log/running_log` for DTC-like fault codes.

## Safety & side effects

- **Read-only on the CMU**: the script does not modify CMU system files, configuration, installed tweaks, or running services.
- **USB remounting**: only if the stick is mounted read-only, the script remounts it read-write to create `sysinfo/`, and it restores read-only (after `sync`) when finished or interrupted. A stick that was already writable (for example under a running launcher) is left writable.
- The script exits with status `1` and a message on `stderr` if the stick is not mounted, the read-write remount or `mkdir` fails, output cannot be written completely, or the final read-only remount fails (in that case do not remove the stick).

## Prerequisites

- Shell access to the CMU (for example via SSH or serial console) with permission to remount `/tmp/mnt/sdb1` and read `/proc`, `/sys`, `/jci`, and D-Bus sockets.
- A USB drive mounted at `/tmp/mnt/sdb1` (the default `USB_MOUNT`).
  - If your stick is mounted elsewhere (check with `mount`), set `USB_MOUNT`, for example `USB_MOUNT=/tmp/mnt/sda1 sh sysinfo.sh`.

## Usage

1. Copy `development/tools/sysinfo.sh` to the USB drive (for example to `/scripts/sysinfo.sh` on the stick).
2. Insert the USB drive and confirm its mount point (default `/tmp/mnt/sdb1`).
3. Run the script on the CMU:

   ```sh
   sh /tmp/mnt/sdb1/scripts/sysinfo.sh
   ```

4. Wait for completion. When finished, the script prints:

   ```text
   Saved to /tmp/mnt/sdb1/sysinfo
   ```

   The script then syncs and restores the stick's original mount mode. If it prints `Finished with errors` or a `WARNING` instead, the output may be incomplete or the stick may still be writable; do not remove it yet.

## Output files

All output is written to `/tmp/mnt/sdb1/sysinfo/`:

| File | Contents |
| --- | --- |
| `sysinfo.txt` | Structured report with `=== <SECTION> ===` headings summarizing all checks and decoded SMDB values. |
| `smdb-dump.txt` | Full raw dump (`smdb-read -v`) of SMDB namespaces `vdm_vdt_current_data`, `vdm`, `vdm_vdt_history_data`, and `vdm_history_data` (collected first so `sysinfo.txt` can grep highlights from it; holds a one-line reason if `smdb-read` is missing or not executable). |
| `dmesg-full.log` | Complete, unfiltered `dmesg` ring buffer, captured once before the report; the report's dmesg sections filter this copy. |

> [!NOTE]
> `smdb-dump.txt` and `dmesg-full.log` are raw vehicle/CMU dumps. `sysinfo.txt` masks MAC addresses and only counts (never copies) `/var/log/running_log` matches, but still carries device and vehicle data. Do not commit or publish any of them.

## What `sysinfo.txt` collects

1. **Baseline & CMU Identity**
   - `CPUINFO`, `PART_NUMBER`, and `DMESG WL12XX`
   - `VERSION.INI` (`/jci/version.ini`), `KERNEL & CMDLINE` (`uname -a`, `/proc/cmdline`)
   - `BOARD STRAPPING (raw GPIO values)` (the WCP/legacy meaning is not interpreted; `/sys/class/gpio/DI_TP1056/value`, `/sys/class/gpio/DI_TP1029/value`)
   - `RTC CLOCK` (`/sys/class/rtc/rtc0/{date,time,since_epoch}`)

2. **Hardware & Peripherals**
   - `USB DEVICES` (`lsusb` if present, plus `/sys/bus/usb/devices/*` vendor/product IDs and strings)
   - `PARTITIONS & MTD` (`/proc/partitions`, `/proc/mtd`)
   - `EMMC / MMC HARDWARE & HEALTH` (`/sys/block/mmcblk*/device/{name,manfid,oemid,hwrev,fwrev,date,life_time,pre_eol_info}`)
   - `DISPLAY / FRAMEBUFFER` (`fbset -i` if present, `/sys/class/graphics/fb0/{modes,virtual_size,bits_per_pixel}`)
   - `NETWORK, WIRELESS & KERNEL MODULES` (`ifconfig -a`, `/proc/net/wireless`, `lsmod`)
   - `DMESG HARDWARE (WIFI / BT / MMC / USB)` (`dmesg` filtered for `wl12xx|wlan|wifi|bt|blue|mmc|usb|hub`)

3. **Device Health & Runtime Status**
   - `THERMAL SENSORS` (`/sys/class/thermal/thermal_zone*`)
   - `CPU FREQUENCY & GOVERNOR` (`/sys/devices/system/cpu/cpu[0-9]*/cpufreq/*`)
   - `DATE, UPTIME & LOAD` (`date`, `uptime`, `/proc/uptime`, `/proc/loadavg`)
   - `MEMORY` (`free -m`, `/proc/meminfo`)
   - `FILESYSTEMS & MOUNTS` (`df -h`, `df -i`, `/proc/mounts`)
   - `WATCHDOG STATE` (`/sys/class/gpio/Watchdog Disable/value`)
   - `TOP PROCESSES` (`top -b -n 1`)
   - `DMESG HEALTH TRIAGE` (`dmesg` filtered for `error`, `fail`, `warn`, `mmc`, `ext2/3/4`, `i/o`, `oom`, `killed`, `panic`, `oops`, `watchdog`, `thermal`, `throttl`)

4. **Vehicle, Battery & Engine Stats (SMDB)**
   - Queries `/jci/smdb/smdb-read` (with `LD_LIBRARY_PATH=/jci/lib:/usr/lib:/lib` and a 2-second timeout per value and 3 seconds per namespace dump, when BusyBox `timeout -t` works) and decodes. Failures print the reason; raw values above the valid maximum (SOC > 200, temperatures > 254, engine load > 100, speed/RPM 65535, fuel gauge > 255) and fuel economy of 0 are reported unavailable:
     - `Battery_StateOfCharge` (`raw / 2` %)
     - `VehicleSpeed` (`raw / 100` km/h)
     - `EngineSpeed` (`raw * 2` RPM) and `EngineLoad` (raw %, valid 0..100)
     - `EngClnt_Te_Actl`, `DR_IntakeAirTemp`, and `Out-CarTemperature` (`raw - 40` °C for `1..254`)
     - `FuelGaugePosition` (`raw * 100 / 184` %, capped at `100%`)
     - `TransmChangeLeverPosition` (`1=P`, `2=R`, `3=N`, `4=D`) and `TransmissionGearPosition`
     - `PID_Drv1Dstnc_curr` (`raw * 0.02` km)
     - `Drv1AvlFuelE` and `TotAvlFuelE` (`1000 / raw` L/100km), and `HVD_CumAvgFuelEff_curr` (`10000 / raw` L/100km)
   - Appends filtered highlights from `smdb-dump.txt` (the regex is printed in the report heading; it is broad, so expect many lines).
   - `SMDB FILES / NAMESPACES`: lists `/jci/smdb` and `/dev/shm`.

5. **System State & DTC Diagnostics**
   - `DBUS SYSTEM STATE & DIAG INTROSPECTION`: queries `/tmp/dbus_service_socket` (or `/tmp/dbus_hmi_socket` fallback) via `dbus-send` for:
     - `com.jci.blm.system` -> `GetCurrentSystemState`
     - `com.jci.blm.system` -> `GetCurrentAccStatus`
     - `com.jci.vbs.diag` -> `org.freedesktop.DBus.Introspectable.Introspect`
   - `DTC / FAULT LOG SCAN (DMESG & RUNNING LOGS)`: heuristically searches `dmesg` (last 100 matches) and counts matches in `/var/log/running_log` for `dtc` and bounded OBD-II-shaped codes (`[BCPU][0-3]xxx`); matches can still be noise. Full module DTCs (PCM/BCM/IC) and raw battery voltage/odometer may still require an OBD-II tool (such as FORScan) if not exposed in CMU SMDB.

## Notes & limitations

- Optional tools (`lsusb`, `fbset`, `dbus-send`), `/jci/smdb/smdb-read`, and sysfs nodes are checked before use; a missing tool, missing node or failed read is reported inline with its reason and never aborts the collection.
- The script assumes BusyBox `timeout -t`. If it is unavailable or incompatible, the report says so and probes run without time limits, so a hung `smdb-read` or `dbus-send` can stall the run.
- Empty `dmesg` sections print `(no matches)`; a failed `dmesg` prints its reason.
- `sysinfo.sh` is a developer diagnostic tool in `development/tools/`, not part of the `usb/` installer package.
