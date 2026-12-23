# TPMS UDS Polling Verification (`0x720` → `0x728`)

- Date: 2026-12-12
- Type: physical vehicle CAN/UDS polling (`0x720` → `0x728`, instrument cluster)
- Hardware / Software: ESP32-S3 CAN interface (`ESP32RET` firmware) connected to vehicle CAN bus (`Bus 0`), controlled via SavvyCAN with Listen-Only mode disabled
- Captured logs: `tpms-logs.csv` (Session 1) and `tpms-logs2.csv` (Session 2) — local vehicle logs, not committed

## Test Setup & Methodology

- **UDS Requests Sent (`0x720`, 11-bit standard ID):**
  - Pressures (`ReadDataByIdentifier` `0x22`): `03 22 2A 05` through `03 22 2A 08` (Wheel Units 1–4)
  - Temperatures (`ReadDataByIdentifier` `0x22`): `03 22 2A 0A` through `03 22 2A 0D` (Wheel Units 1–4)
- **Conversion Formulas Verified (`0x728` response, 5th byte `D5`):**
  - **Pressure (bar):** `dec(D5) * 0.01373`
  - **Temperature (°C):** `dec(D5) - 50`
- **Polling Patterns:** Two separate test sessions recorded (`tpms-logs.csv` and `tpms-logs2.csv`) covering both rapid burst polling (~5 ms intervals) and paced sequential polling (~500 ms intervals).

## Decoded Readings Summary

| Wheel Unit | Session 1 (`tpms-logs.csv`) Pressure | Session 1 (`tpms-logs.csv`) Temp | Session 2 (`tpms-logs2.csv`) Pressure | Session 2 (`tpms-logs2.csv`) Temp |
| :--- | :--- | :--- | :--- | :--- |
| **Wheel 1** (`2A05` / `2A0A`) | **2.11 bar** (`0x9A` = 154) | **10 °C** (`0x3C` = 60) | **2.06 bar** (`0x96` = 150) | **7 °C** (`0x39` = 57) |
| **Wheel 2** (`2A06` / `2A0B`) | **2.31 bar** (`0xA8` = 168) | **14 °C** (`0x40` = 64) | **2.21 bar** (`0xA1` = 161) | **8 °C** (`0x3A` = 58) |
| **Wheel 3** (`2A07` / `2A0C`) | **2.16 bar** (`0x9D` = 157) | **10 °C** (`0x3C` = 60) | **2.10 bar** (`0x99` = 153) | **7 °C** (`0x39` = 57) |
| **Wheel 4** (`2A08` / `2A0D`) | **2.29 bar** (`0xA7` = 167) | **14 °C** (`0x40` = 64) | **2.22 bar** (`0xA2` = 162) | **8 °C** (`0x3A` = 58) |

## Key Findings & Timing Observations

1. **Both Pressure and Temperature DIDs Work Without Extended Session:**
   The instrument cluster responds directly to standard `0x22` (`ReadDataByIdentifier`) queries on `0x720` with positive `0x62` responses on `0x728` (`04 62 2A <DID> <VAL> 00 00 00`). No prior `0x10 03` diagnostic session control frame was required while ignition was active.
2. **Physical Consistency Across Sessions:**
   Between Session 1 and Session 2, tire temperatures dropped by **3–6 °C** across all four corners, accompanied by a consistent, physically expected pressure drop of **0.05–0.10 bar** per tire—confirming both the scaling factors (`0.01373` bar/bit and `-50 °C` offset) and live sensor reporting.
3. **Minimum Polling Interval Requirement (~150–500 ms):**
   - When all 8 requests were fired in a rapid burst at **~5 ms intervals** (`t ≈ 51.1 s` in `tpms-logs.csv` and `t ≈ 164.0 s` in `tpms-logs2.csv`), the cluster dropped incoming frames and replied to only **3–4 out of 8** requests.
   - When requests were spaced at **~500 ms intervals** (`t ≈ 95.7–99.2 s` in `tpms-logs.csv`; `t ≈ 134.5–138.0 s` and `170.7–174.2 s` in `tpms-logs2.csv`), the cluster achieved a **100% response rate**.
   - Typical turnaround latency from `0x720` Tx to `0x728` Rx was **15–30 ms** (with an occasional spike up to **~109 ms**), so firmware/client implementations should wait for the `0x728` response or enforce at least a **150–200 ms** delay between consecutive DID queries.
4. **Ignition / Sleep Behavior:**
   In `tpms-logs.csv` after `t ≈ 377.6 s`, subsequent polling cycles received zero `0x728` responses, indicating the cluster stops answering UDS TPMS requests once ignition is turned off / the module enters sleep mode.

## Limits and unresolved observations

- Raw CAN capture CSVs (`tpms-logs.csv` and `tpms-logs2.csv`) are kept out of Git per `development/test-runs/README.md`.
- This record covers direct external CAN bus UDS polling only; integration with any CMU-side tweak or collector is not covered here.
