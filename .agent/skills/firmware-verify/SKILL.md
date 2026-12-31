---
name: firmware-verify
description: Verify, unpack and compare Mazda CMU v74 firmware files against private/cmu extracted filesystem. Use when working with .up update archives, .zip backup stock archives, or extracting rootfs from the firmware. All paths are relative to this repository's private/ directory.
---

# Firmware verification skill

This skill documents how to unpack Mazda CMU v74 firmware updates and verify that tweaks target the exact real-world CMU files. It covers archive formats, extraction steps, regional suffixes, and version-specific file layouts.

> **Security & privacy:** Everything under `private/` is local-only and must never be committed or published. Never commit firmware passwords, raw vehicle dumps, private keys, or personal logs.

## File locations

All firmware-related files live under `private/`:

- `private/firmware/` — Raw update archives and extracted firmware directories
- `private/cmu/` — Extracted CMU filesystem used as the verification baseline for tweaks

See also:
- [development/Regional-file-roundtrip-audit.md](../../../development/Regional-file-roundtrip-audit.md) — Verified byte-exact round-trip audit results for JP/NA/EU files
- `usb/tweaks/restore-system/assets/oem-catalog.tsv` — Catalogued OEM stock fingerprints

## Archive formats

### `.up` update archives (password-protected ZIP)

Mazda ships firmware updates as password-protected ZIP archives with the `.up` extension.

**Naming convention:**
```text
cmu150_<REGION>_<FIRMWARE_VERSION>_update.up
```

**Examples:**
- `cmu150_EU_74.00.324A_update.up` — EU region, base version 74.00.324A
- `cmu150_NA_74.00.324A_update.up` — North America region, base version 74.00.324A
- `cmu150_MIC_JP_74.00.324A_update.up` — Japan region (MIC variant), base version 74.00.324A
- `cmu150_ADR_74.00.333A_mass.up` — ADR region, version 74.00.333A (mass update)

**Extraction procedure:**

1. **Unzip the `.up` archive** (password required):
   ```sh
   unzip -P '<password>' <archive_name>.up
   ```
2. **Gunzip all `.gz` files** produced by extraction:
   ```sh
   find . -name '*.gz' -exec gunzip {} +
   ```
3. **Extract the root filesystem** (double-gzipped):
   ```sh
   gunzip -c rootfs1upd/e0000000001.dat | tar -x --no-same-owner
   ```
4. **Rename `.dat` files to real extensions** using `files.ini`:
   ```sh
   awk -F'"' '/= Copy,/ {print $2, $4}' resources/files.ini | while read src dst; do mkdir -p ".${dst%/*}"; mv "$src" ".$dst"; done
   ```

> **Note:** The password is not stored in this repository. Never commit passwords to version control.

### `.zip` backup stock archives

Pre-extracted OEM filesystem backups used as reference for stock behavior before modifications (for example, `cmu150_ADR_74.00.331A_backup_stock.zip`, `cmu150_ADR_74.00.324A_backup_stock.zip`).

### Extracted firmware directories

```text
private/firmware/cmu150_EU_74.00.324A_update/
├── bootstrap/           — Bootloader components
├── checksumoption/      — Checksum configuration
├── cleandatapersist/    — Data persistence cleanup scripts
├── compactwnn/          — Wnn Japanese input method / dictionary
├── fail-safe/           — Fail-safe recovery logic
├── getnewflavor/        — New flavor detection
├── getoldflavor/        — Old flavor detection
├── gnss/                — GNSS/GPS data
├── ibc1/                — IBC partition 1
├── ibc2/                — IBC partition 2
├── linux1/              — Linux kernel and modules
├── neutralizeid7/       — ID neutralization scripts
├── passwdupdate/        — Password update components
├── preloaddata/         — Preloaded application data
├── resources/           — UI resources, sounds, fonts, configs
│   ├── dev/vip/         — VIP image assets (.mot files)
│   ├── natp/dialog/     — NATP voice prompts (.wav, .otd)
│   └── files.ini        — File mapping instructions
├── rootfs/              — Root filesystem (tarball)
├── rootfs1upd/          — Rootfs partition image (e0000000001.dat)
├── systemupdateid/      — Update ID tracking
├── usersettingsbackup/  — User settings backup logic
├── usersettingscleanup/ — User settings cleanup logic
├── usersettingsrestore/ — User settings restore logic
├── versions.ini         — Firmware version metadata
└── vip/                 — VIP (Vehicle Interface Processor) data
```

## `private/cmu/` — Extracted CMU filesystem baseline

This directory holds the extracted CMU filesystem used as the **verification baseline** for tweaks.

### Regional suffixes (`-NA`, `-JP`)

ADR files have no regional suffix: they carry the version suffix below (`-74.00.331`, `-74.00.333`).

| Suffix | Region | Files affected | Examples |
| --- | --- | --- | --- |
| *(none)* | EU (base) | Default configs | `devmgr_config_master.xml`, `aap_system_attributes.xml` |
| `-NA` | North America | Device manager config | `devmgr_config_master-NA.xml` |
| `-JP` | Japan | System attributes, device manager, state machines | `aap_system_attributes-JP.xml`, `devmgr_config_master-JP.xml`, `sm-JP.conf`, `sm_WCP-JP.conf` |

### Version suffixes (`-74.00.331`, `-74.00.333`)

The base version is **74.00.324 EU**. When a file exists with a version suffix, that variant supersedes the base file for that firmware version.

| Suffix | Firmware version | Examples |
| --- | --- | --- |
| *(none)* | 74.00.324 (base EU) | `libjcivbssettingsclient.so`, `svcjcinavi.so`, `vehsettingsApp.js` |
| `-74.00.331` | 74.00.331 override | `libjcivbssettingsclient-74.00.331.so`, `svcjcinavi-74.00.331.so`, `svcjciblmsettings-74.00.331.so`, `vehsettingsApp-74.00.331.js` |
| `-74.00.333` | 74.00.333 override | `libjcivbssettingsclient-74.00.333.so`, `svcjcinavi-74.00.333.so`, `svcjciblmsettings-74.00.333.so`, `vehsettingsApp-74.00.333.js` |

**Key observations:**
- Version suffixes appear under `/jci/lib/`, `/jci/navi/`, `/jci/settings/`, and `/jci/gui/apps/vehsettings/js/`.
- Tweaks targeting newer versions must handle the versioned variants; base files target 74.00.324 EU.

## Directory paths by component type

| Component | Path in `private/cmu/` | Description |
| --- | --- | --- |
| `/usr/bin/` | `private/cmu/usr/bin/` | Executable binaries (e.g., `autostart`) |
| `/etc/` | `private/cmu/etc/` | Configuration files (`.xml`, `.conf`) |
| `/jci/` | `private/cmu/jci/` | JCI (Johnson Controls, Inc.) application layer |
| `/jci/sm/` | `private/cmu/jci/sm/` | State machine configurations |
| `/jci/system/` | `private/cmu/jci/system/` | System shared objects |
| `/jci/bds/` | `private/cmu/jci/bds/` | BDS configuration (`BdsConfiguration*.xml`) |
| `/jci/carplay/` | `private/cmu/jci/carplay/` | CarPlay integration |
| `/jci/mmui/` | `private/cmu/jci/mmui/` | MMUI shared objects |
| `/jci/gui/apps/` | `private/cmu/jci/gui/apps/` | GUI application JavaScript and resources |
| `/jci/lib/` | `private/cmu/jci/lib/` | Shared libraries (`.so`) with version suffixes |
| `/jci/settings/` | `private/cmu/jci/settings/` | Settings shared objects with version suffixes |
| `/jci/navi/` | `private/cmu/jci/navi/` | Navigation shared objects with version suffixes |
| `/data/log/` | `private/cmu/data/log/` | Logging configuration |

## Verification workflow for tweaks

1. **Identify target files** in `private/cmu/` with the relevant regional (`-NA`, `-JP`) and version (`-74.00.331`, `-74.00.333`) suffixes.
2. **Verify paths match OEM structure** exactly.
3. **Check round-trip reversibility** in both Ubuntu CI and CMU-like BusyBox 1.19.2 containers (zero fuzz). See [development/Regional-file-roundtrip-audit.md](../../../development/Regional-file-roundtrip-audit.md).
4. **Update `usb/tweaks/restore-system/assets/oem-catalog.tsv`** only with verified MD5 fingerprints (never add checksum sidecars for project files).

## Quick reference: file extensions

| Extension | Type | Examples |
| --- | --- | --- |
| `.up` | Password-protected ZIP firmware update archive | `cmu150_EU_74.00.324A_update.up` |
| `.zip` | Pre-extracted stock backup archive | `cmu150_ADR_74.00.331A_backup_stock.zip` |
| `.dat` | Raw data file (often gzipped rootfs partition) | `e0000000001.dat` |
| `.gz` | Gzip-compressed file | Produced after `.up` extraction |
| `.xml` | XML configuration | `devmgr_config_master.xml`, `aap_system_attributes-JP.xml` |
| `.conf` | State machine config | `sm.conf`, `sm_WCP-JP.conf` |
| `.so` | Shared object (compiled C/C++ library) | `svcjcinavi.so`, `libjcivbssettingsclient-74.00.331.so` |
| `.js` | Opera Presto ES5 JavaScript | `vehsettingsApp.js`, `vehsettingsApp-74.00.333.js` |
| `.mot` | Motorola S-record binary (VIP assets) | `image-vip_complete.mot` |
| `.wav` | Audio prompt files | `start.wav`, `error.wav`, `end.wav`, `closed.wav` |
| `.otd` | OTD voice prompt format | `JCI_NLU.otd` |
| `.ini` | INI configuration | `files.ini`, `versions.ini`, `execute.ini` |
