# Regional OEM file round-trip audit

## Scope and method

This audit checks whether tweak component transformations applied to regional
OEM files can be reversed to the exact original bytes. The local sources are
the JP and NA files under `private/cmu`; MD5 values below identify each input.

The checks ran in both the Ubuntu CI container (GNU `patch`) and the
CMU-like BusyBox 1.19.2 container (`mzd_patch_probe` and
`mzd_bundle_transform`), using temporary copies of the sources. BusyBox 1.19.2
`patch` applies unified hunks with zero fuzz, matching the CMU runtime. Patch
components were applied and reversed with their shipped patch assets (and, for
Android Auto, also after `mzd_bundle_patch`). Loader components were run
through `mzd_bundle_transform` using the tweak's `components.tsv`, first for
install and then for uninstall. The final output was compared byte-for-byte
with the original. Source files were not modified.

This is an isolated component-transformation check, not a full worker lifecycle
test. No emulated-CMU or physical-vehicle test was performed.

## Results

| Tweak / component | Regional input | Result |
| --- | --- | --- |
| Android Auto loader | `sm-JP.conf` (`86b431c01dd9adb797f11d76286dd82a`) and `sm_WCP-JP.conf` (`85ba50402228c52f44d43ab5baa15738`) | Install then uninstall returned the exact original bytes for both files in both containers. |
| Android Auto patch | `aap_system_attributes-JP.xml` (`672706e348c4cc87e97bab49c4960643`), `aap_system_attributes_UCP-JP.xml` (`3ed8dfc3f6587a642702edf46f38d4c5`), and `BdsConfiguration-JP.xml` (`3f90a940e578b617eecf98f89056af05`) | Patch then reverse returned the exact original bytes in both containers (`mzd_patch_probe` `stock=1:0`, `inst=0:1`, GNU `patch -F 0` pass, tested with default and custom DPI/PAR and both `wireless=false` and `wireless=true`) after trimming region-specific leading context lines (previously failed on BusyBox 1.19.2 at hunk 3 line 77 where JP sets `<media_playback><subscribe>TRUE</subscribe>` and at `BdsConfiguration-JP.xml` line 32 where JP inserts `serialPort id="13"` NaviBridge). |
| CarPlay Display patch | `carplay_config_create.xml` (`b420a8a510aa8e3de24c04430dd07638`, identical across EU/NA/JP) | Patch then reverse returned the exact original bytes in both containers. |
| CarPlay HUD loader | `sm-JP.conf` (`86b431c01dd9adb797f11d76286dd82a`) and `sm_WCP-JP.conf` (`85ba50402228c52f44d43ab5baa15738`) | Install then uninstall returned the exact original bytes for both files in both containers. |
| CarPlay HUD patch | `devmgr_config_master-JP.xml` (`ea7ccb8e6a0145160464f45fa2c1eaab`) and `devmgr_config_master-NA.xml` (`81eaa784acdfd8ece5b0022b58692b7a`) | Patch then reverse returned the exact original bytes for both files in both containers. |
| CarPlay Wireless loader | `sm_WCP-JP.conf` (`85ba50402228c52f44d43ab5baa15738`) | Was **not byte-equivalent after uninstall** in either container (restored MD5 `73847ca70ef3ecf04771e069fef11700`, both files 41,978 bytes). Fixed by the indexed removal marker (`removed_args=UBLOX:<index>`): the JP argument layout now round-trips byte-exactly in `tests/contract/test_carplay_wireless.py`, which runs in CI including under BusyBox. This audit's container run has not been repeated since the fix. |
| Cluster Language loader | `sm-JP.conf` (`86b431c01dd9adb797f11d76286dd82a`) and `sm_WCP-JP.conf` (`85ba50402228c52f44d43ab5baa15738`) | Install then uninstall returned the exact original bytes for both files. |
| Fuel Consumption Ending loader | `sm-JP.conf` (`86b431c01dd9adb797f11d76286dd82a`) and `sm_WCP-JP.conf` (`85ba50402228c52f44d43ab5baa15738`) | Install then uninstall returned the exact original bytes for both files. |
| LVDS Handshake Fix loader | `sm-JP.conf` (`86b431c01dd9adb797f11d76286dd82a`) and `sm_WCP-JP.conf` (`85ba50402228c52f44d43ab5baa15738`) | Install then uninstall returned the exact original bytes for both files. |
| TP-Link RTL8811AU patch | `sm-JP.conf` (`86b431c01dd9adb797f11d76286dd82a`) | Patch then reverse returned the exact original bytes in both containers (`mzd_patch_probe` `stock=1:0`, `inst=0:1`) after re-anchoring between `start_network` and `jciUSBMGR` (previously failed at line 603 because JP has no `NMS_svc`). |
| TP-Link RTL8811AU patch | `sm_WCP-JP.conf` (`85ba50402228c52f44d43ab5baa15738`) | Patch then reverse returned the exact original bytes in both containers (`mzd_patch_probe` `stock=1:0`, `inst=0:1`) after re-anchoring between `start_network` and `jciUSBMGR` (previously failed at line 605 because JP has no `NMS_svc`). |

### CarPlay Wireless difference

The JP `jciLDS` service's original `args` value is:

```text
/jci/lds/lds ConfigFile=/jci/lds/lds.xml GPS=UBLOX Region=JP
```

Its command and arguments are:

| Position | Value |
| --- | --- |
| Command (`argv[0]`) | `/jci/lds/lds` |
| Argument (`argv[1]`) | `ConfigFile=/jci/lds/lds.xml` |
| Argument (`argv[2]`) | `GPS=UBLOX` |
| Argument (`argv[3]`) | `Region=JP` |

Install removes `GPS=UBLOX`, leaving:

```text
/jci/lds/lds ConfigFile=/jci/lds/lds.xml Region=JP
```

Uninstall restores that token at the end, producing:

```text
/jci/lds/lds ConfigFile=/jci/lds/lds.xml Region=JP GPS=UBLOX
```

All tokens are present after uninstall, but `GPS=UBLOX` has moved after
`Region=JP`; this order change causes the byte-level mismatch.

This is fixed: install now records the token's 1-based argument index in the
removal marker (`removed_args=UBLOX:3` for the JP layout) and uninstall
restores the token at that index, so the JP layout round-trips byte-exactly.
Older releases do not understand the indexed marker, so uninstall with the
release that installed it (or a newer one) before downgrading.

### EU controls

The non-regional EU `sm.conf` (`74d9fc389b74fb01d0cfc2615a82c782`) and
`sm_WCP.conf` (`030e918f5d6edcd62d196ee37b86fe99`) both round-tripped exactly
through the TP-Link patches. The CarPlay Wireless, Cluster Language, Fuel
Consumption Ending, and LVDS Handshake Fix loaders also round-tripped exactly on
the EU SM configs (`sm.conf` and `sm_WCP.conf` for the last three; `sm_WCP.conf`
for CarPlay Wireless).

All other checked or patched files for Cluster Language, Fuel Consumption
Ending, and LVDS Handshake Fix (`ecoenergyApp.js`, `svcjciblmsettings.so`,
`libjcivbssettingsclient.so`, `libjciuiaecoenergy.so`, `svcjcimmui.so`,
`svcjciblmsystem.so`, `libjcilvds_client.so`, and `lvds_service`) are
byte-for-byte identical between EU, ADR (`74.00.324A`), and JP `74.00.324A` firmware images, so no
separate ADR or JP variants exist for these files. The Fuel Consumption Ending `ecoenergyApp.js` patch
also round-tripped exactly in the container.

`/usr/bin/aap_service` (`964e9af092d8ef2d0eddcd881b26c0e2`) and
`/lib/modules/3.0.35/kernel/net/wireless/cfg80211.ko`
(`7fc7fe6f63774b82465318ee86fd6542`) are identical across EU, NA, JP
`74.00.324A`, ADR `74.00.324A`, ADR `74.00.331A`, ADR `74.00.332A`, and ADR `74.00.333A`. The Android Auto EU XMLs
(`aap_system_attributes.xml`, `aap_system_attributes_UCP.xml`,
`BdsConfiguration.xml`) passed `mzd_patch_probe` on BusyBox 1.19.2 when built
through `mzd_bundle_patch`. `carplay_config_create.xml`
(`b420a8a510aa8e3de24c04430dd07638`), `get_board_type.sh`
(`89e4842bc3911d360d1b89ff3001e5ec`), and `autostart`
(`90dd7122d11f6f2a279c306193a13810`) are identical across EU, NA, JP, and ADR
`74.00.324A` and round-tripped exactly in both containers.

The local regional source set contained one NA file, the CarPlay HUD
`devmgr_config_master-NA.xml`; no NA SM configuration was available for these
checks. The passing and failing results above describe isolated file
transformations only and do not establish vehicle compatibility.

## ADR 74.00.331A backup validation

The local `cmu150_ADR_74.00.331A_backup.zip` archive (`JCI_SW_VER="MAZ_CMU-150_74.00.331"`,
`JCI_SW_FLAVOR="cmu150_ADR"`, `JCI_SW_VER_PATCH="A"`, built `Wed Nov  1 01:43:58 2023 GMT`)
was validated against [oem-catalog.tsv](../usb/tweaks/restore-system/assets/oem-catalog.tsv)
and all 14 `.so` libraries under `private/cmu`.

### Catalog and `.so` comparison summary

- **65 of 69 verified `74.00.331` catalog targets** are byte-for-byte identical
  to both `74.00.324` EU and `74.00.333` ADR, including `/usr/bin/aap_service`
  (`964e9af092d8ef2d0eddcd881b26c0e2`) and 11 of the 14 `.so`
  libraries in `private/cmu` (`blmjciaapa.so`, `blmjcicarplay.so`,
  `libjcieem_client.so`, `libjcilvds_client.so`, `libjcisettings_client.so`,
  `libjcism_service.so`, `libjcivbsbcmclient.so`, `libjcivbsnaviclient.so`,
  `svcjcimmui.so`, `libjciuiaecoenergy.so`, and `svcjciblmsystem.so`).
- **4 verified `74.00.331` catalog targets** differ from `74.00.324` EU
  (matching the exact set of 4 files that also differ in `74.00.333` ADR) and
  were saved under `private/cmu` with the `-74.00.331` suffix:

| Target | `74.00.331A` MD5 | Comparison vs `74.00.324` EU and `74.00.333` ADR |
| --- | --- | --- |
| `/jci/gui/apps/vehsettings/js/vehsettingsApp.js` | `057ed26c9aff007d2e3279ca4d8431e4` | Differs from `74.00.324` EU (`c7efc0822bd22e2566b6cfb06dbabf0a`); byte-for-byte identical to `74.00.333` ADR. |
| `/jci/lib/libjcivbssettingsclient.so` | `35eafd249cbd866b876f1fd9f151e447` | Differs from `74.00.324` EU (`66dc19a8be330a8a50f919dc36f6245e`); byte-for-byte identical to `74.00.333` ADR. |
| `/jci/navi/svcjcinavi.so` | `e6a6c0e9b82372cfaac0cab164468352` | Differs from `74.00.324` EU (`100adcd8b110d4d79afe2dc5e3e769b1`); byte-for-byte identical to `74.00.333` ADR. |
| `/jci/settings/svcjciblmsettings.so` | `195372bff94bfdfaceb857a374245fb8` | Differs from both `74.00.324` EU (`44c28a25cfdf2e26777e497aa6a84f80`) and `74.00.333` ADR (`31d096048414f22413a836e891c3f9a1`). Same length (1,385,013 bytes) as `74.00.333`; only 10 bytes differ, exclusively the embedded build timestamp (`Oct 27 2023\009:00:57` vs `Sep 18 2025\019:04:15`). |

- All **69 of 69** catalog targets are now verified for `74.00.331` in
  `oem-catalog.tsv`.
- `/lib/modules/3.0.35/kernel/net/wireless/cfg80211.ko`
  (`7fc7fe6f63774b82465318ee86fd6542`, 217,130 bytes; not in `oem-catalog.tsv`)
  is also byte-for-byte identical to both `74.00.324` EU and `74.00.333` ADR.

This check is an offline file and hash comparison only; no emulated-CMU or
physical-vehicle test was performed.

## ADR 74.00.332A backup validation

The local `cmu150_ADR_74.00.332A_backup_stock.zip` archive (`JCI_SW_VER="MAZ_CMU-150_74.00.332"`,
`JCI_SW_FLAVOR="cmu150_ADR"`, `JCI_SW_VER_PATCH="A"`, `JCI_SW_PART_NUMBER="SWI10-26479-400R04"`,
`JCI_CUSTOM_VIP_PARTNUM="SWI10-26479-400F00"`, built `Mon Jun 24 01:52:54 2024 GMT`)
was compared file-by-file against `cmu150_ADR_74.00.331A_backup_stock.zip` (6,097 files in each
archive; zero added, zero removed) and validated against
[oem-catalog.tsv](../usb/tweaks/restore-system/assets/oem-catalog.tsv).

### Full archive diff (`74.00.331A` vs `74.00.332A`)

Only **5 of 6,097 files** differ between ADR `74.00.331A` and ADR `74.00.332A`:

| File | `74.00.331A` MD5 (size) | `74.00.332A` MD5 (size) | Difference |
| --- | --- | --- | --- |
| `/jci/gracenote/gracenote_server` | `5e52414b03e86e5a7152587420160cee` (2,493,981 B) | `323d0112837f098cfc3757e2914e031c` (2,493,981 B) | 18 bytes differ; embedded build timestamp only (`Oct 27 2023 08:53:32` → `Jun 20 2024 18:58:41`). |
| `/jci/gui/resources/js/system/systemAppDict_mn_TW.js` | `ea2a9fadf5fd92476c0dc53dd8247c03` (28,406 B) | `95cfbc295b111c231935b1d6d6bde6a0` (28,460 B) | Traditional Chinese `DisclaimerText` adds `本車非自動駕駛，仍應手握方向盤操作。` ("This vehicle is not autonomous; keep your hands on the steering wheel."). |
| `/jci/mmui/uia/libjciuiaemnavi.so` | `65c101c2b0d3fff4f485c44b12006619` (187,864 B) | `037bef81f262bcc59918347d2d77b43d` (187,864 B) | Binary change (99,048 bytes differ, shifted code/symbol offsets). |
| `/jci/settings/svcjciblmsettings.so` | `195372bff94bfdfaceb857a374245fb8` (1,385,013 B) | `66a00e7ff5ee9c69f9029de100e42ba7` (1,385,013 B) | **In `oem-catalog.tsv` (new MD5).** 8 bytes differ; embedded build timestamp only (`Oct 27 2023\009:00:57` → `Jun 20 2024\019:05:27`). |
| `/jci/version.ini` | `784d78aa070135ddc2d8461a30e88826` (14,626 B) | `3280d93f69230246ea3600672e3503d3` (14,626 B) | Version, part numbers (`301R04`/`301F00` → `400R04`/`400F00`), and build timestamp only. |

### Catalog comparison summary

- **68 of 69 verified `74.00.332` catalog targets** are byte-for-byte identical to `74.00.331` ADR.
- **1 of 69 verified `74.00.332` catalog targets** has a new MD5 fingerprint:
  `/jci/settings/svcjciblmsettings.so` (`66a00e7ff5ee9c69f9029de100e42ba7`).
  Compared to `74.00.333A` (`31d096048414f22413a836e891c3f9a1`), only 9 bytes differ,
  exclusively the embedded build timestamp (`Jun 20 2024\019:05:27` → `Sep 18 2025\019:04:15`).
- All **69 of 69** catalog targets are now verified for `74.00.332` in
  `oem-catalog.tsv`.
- `/lib/modules/3.0.35/kernel/net/wireless/cfg80211.ko`
  (`7fc7fe6f63774b82465318ee86fd6542`, 217,130 bytes; not in `oem-catalog.tsv`)
  is byte-for-byte identical to `74.00.324`, `74.00.331`, and `74.00.333`.

### ADR `74.00.324A` / `74.00.331A` / `74.00.332A` / `74.00.333A` catalog summary

Across all 69 `oem-catalog.tsv` targets, **65 targets are byte-for-byte identical** across
every ADR version (and EU `74.00.324`). Only these **4 targets** vary by firmware version:

| Target | `74.00.324A` ADR | `74.00.331A` ADR | `74.00.332A` ADR | `74.00.333A` ADR |
| --- | --- | --- | --- | --- |
| `/jci/gui/apps/vehsettings/js/vehsettingsApp.js` | `c7efc0822bd22e2566b6cfb06dbabf0a` | `057ed26c9aff007d2e3279ca4d8431e4` | `057ed26c9aff007d2e3279ca4d8431e4` | `057ed26c9aff007d2e3279ca4d8431e4` |
| `/jci/lib/libjcivbssettingsclient.so` | `66dc19a8be330a8a50f919dc36f6245e` | `35eafd249cbd866b876f1fd9f151e447` | `35eafd249cbd866b876f1fd9f151e447` | `35eafd249cbd866b876f1fd9f151e447` |
| `/jci/navi/svcjcinavi.so` | `100adcd8b110d4d79afe2dc5e3e769b1` | `e6a6c0e9b82372cfaac0cab164468352` | `e6a6c0e9b82372cfaac0cab164468352` | `e6a6c0e9b82372cfaac0cab164468352` |
| `/jci/settings/svcjciblmsettings.so` | `44c28a25cfdf2e26777e497aa6a84f80` | `195372bff94bfdfaceb857a374245fb8` | `66a00e7ff5ee9c69f9029de100e42ba7` | `31d096048414f22413a836e891c3f9a1` |

This check is an offline file and hash comparison only; no emulated-CMU or
physical-vehicle test was performed.

## ADR 74.00.324A backup validation

The local `cmu150_ADR_74.00.324A_backup_stock.zip` archive (`JCI_SW_VER="MAZ_CMU-150_74.00.324"`,
`JCI_SW_FLAVOR="cmu150_ADR"`, `JCI_SW_VER_PATCH="A"`, built `Tue Aug 30 06:19:03 2022 GMT`)
was validated against [oem-catalog.tsv](../usb/tweaks/restore-system/assets/oem-catalog.tsv)
and all catalog targets.

### Catalog comparison summary

- **All 69 of 69 verified `74.00.324` catalog targets** are byte-for-byte identical
  between `cmu150_ADR_74.00.324A_backup_stock.zip` and the EU `74.00.324` baseline,
  including `/usr/bin/aap_service` (`964e9af092d8ef2d0eddcd881b26c0e2`) and all 14
  `.so` libraries in `private/cmu`. No separate ADR-specific `.so` variants exist for
  `74.00.324A`; the regional differences are limited to configuration files, text
  collections, TTS config, PBX config, legal disclosure, version info, and region-specific
  audio prompts (e.g. `IncomingCall_englishADR.wav`, `uca_mazda_cmu_4a_*` UCA libraries).
- All **69 of 69** catalog targets are now verified for `74.00.324A ADR` in
  `oem-catalog.tsv`.
- `/lib/modules/3.0.35/kernel/net/wireless/cfg80211.ko`
  (`7fc7fe6f63774b82465318ee86fd6542`, 217,130 bytes; not in `oem-catalog.tsv`)
  is also byte-for-byte identical to both EU and ADR `74.00.324A`.

This check is an offline file and hash comparison only; no emulated-CMU or
physical-vehicle test was performed.

## Related component definitions

- [Android Auto components](../usb/tweaks/android-auto/components.tsv)
- [CarPlay Display components](../usb/tweaks/carplay-display/components.tsv)
- [CarPlay HUD components](../usb/tweaks/carplay-hud/components.tsv)
- [CarPlay Wireless components](../usb/tweaks/carplay-wireless/components.tsv)
- [Cluster Language components](../usb/tweaks/cluster-language/components.tsv)
- [Fuel Consumption Ending components](../usb/tweaks/fuel-consumption-ending/components.tsv)
- [LVDS Handshake Fix components](../usb/tweaks/lvds-handshake-fix/components.tsv)
- [TP-Link RTL8811AU components](../usb/tweaks/tplink-rtl8811au/components.tsv)
