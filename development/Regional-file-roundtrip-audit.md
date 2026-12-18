# Regional OEM file round-trip audit

## Scope and method

This audit checks whether tweak component transformations applied to regional
OEM files can be reversed to the exact original bytes. The local sources are
the JP and NA files under `private/cmu`; MD5 values below identify each input.

The checks ran in the project container using temporary copies of the sources.
Patch components were applied and reversed with their shipped patch assets.
Loader components were run through `mzd_bundle_transform` using the tweak's
`components.tsv`, first for install and then for uninstall. The final output
was compared byte-for-byte with the original. Source files were not modified.

This is an isolated component-transformation check, not a full worker lifecycle
test. No emulated-CMU or physical-vehicle test was performed.

## Results

| Tweak / component | Regional input | Result |
| --- | --- | --- |
| Android Auto loader | `sm-JP.conf` (`86b431c01dd9adb797f11d76286dd82a`) and `sm_WCP-JP.conf` (`85ba50402228c52f44d43ab5baa15738`) | Install then uninstall returned the exact original bytes for both files. |
| Android Auto patch | `aap_system_attributes-JP.xml` (`672706e348c4cc87e97bab49c4960643`), `aap_system_attributes_UCP-JP.xml` (`3ed8dfc3f6587a642702edf46f38d4c5`), and `BdsConfiguration-JP.xml` (`3f90a940e578b617eecf98f89056af05`) | Patch then reverse returned the exact original bytes for all three files. |
| CarPlay HUD loader | `sm-JP.conf` (`86b431c01dd9adb797f11d76286dd82a`) and `sm_WCP-JP.conf` (`85ba50402228c52f44d43ab5baa15738`) | Install then uninstall returned the exact original bytes for both files. |
| CarPlay HUD patch | `devmgr_config_master-JP.xml` (`ea7ccb8e6a0145160464f45fa2c1eaab`) and `devmgr_config_master-NA.xml` (`81eaa784acdfd8ece5b0022b58692b7a`) | Patch then reverse returned the exact original bytes for both files. |
| CarPlay Wireless loader | `sm_WCP-JP.conf` (`85ba50402228c52f44d43ab5baa15738`) | **Not byte-equivalent after uninstall.** The original MD5 was `85ba50402228c52f44d43ab5baa15738`; the restored output MD5 was `73847ca70ef3ecf04771e069fef11700`. Both files were 41,978 bytes. |
| TP-Link RTL8811AU patch | `sm-JP.conf` (`86b431c01dd9adb797f11d76286dd82a`) | **Patch did not apply.** Its only hunk failed at line 603, so a reverse operation could not be tested. |
| TP-Link RTL8811AU patch | `sm_WCP-JP.conf` (`85ba50402228c52f44d43ab5baa15738`) | **Patch did not apply.** Its only hunk failed at line 605, so a reverse operation could not be tested. |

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

### EU controls

The non-regional EU `sm.conf` (`74d9fc389b74fb01d0cfc2615a82c782`) and
`sm_WCP.conf` (`030e918f5d6edcd62d196ee37b86fe99`) both round-tripped exactly
through the TP-Link patches. The CarPlay Wireless loader also round-tripped
exactly on the EU `sm_WCP.conf`.

The local regional source set contained one NA file, the CarPlay HUD
`devmgr_config_master-NA.xml`; no NA SM configuration was available for these
checks. The passing and failing results above describe isolated file
transformations only and do not establish vehicle compatibility.

## Related component definitions

- [Android Auto components](../usb/tweaks/android-auto/components.tsv)
- [CarPlay HUD components](../usb/tweaks/carplay-hud/components.tsv)
- [CarPlay Wireless components](../usb/tweaks/carplay-wireless/components.tsv)
- [TP-Link RTL8811AU components](../usb/tweaks/tplink-rtl8811au/components.tsv)
