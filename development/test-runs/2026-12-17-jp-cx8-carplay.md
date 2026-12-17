# Test run

- Date: 2026-12-17
- Commit: installer release 2.0.0 (091068c) with local modifications (loader token-position fix, JP OEM hashes substituted locally); development + this PR not yet retested on vehicle
- Tester: GodStorm91
- Type: physical CMU
- Firmware / region / hardware: 74.00.324 JP M, Japanese market, 2021 Mazda CX-8, legacy CMU150, 8-inch display, windshield HUD
- Tweaks and actions: CarPlay Wireless install; CarPlay HUD Mod install
- Preconditions: TouchTune previously installed and removed; full JCI backup taken before installing; DriveDash and HUD Hidden Street Name Menu installed earlier the same day

| Step | Expected | Actual | Pass/fail |
| --- | --- | --- | --- |
| status before installation | not installed | OEM hash check rejected JP files ("Modified target has no verified OEM backup") before local hash changes | fail (expected, issue #98) |
| install | Wireless + HUD install | both installed after local JP hash substitution and loader fix | pass |
| feature behavior | wireless CarPlay connects; HUD shows turn arrows and street names | wireless CarPlay working; HUD turn arrows working; Japanese street names render as ???? (normalize_vn replaces non-Vietnamese 3-byte UTF-8) | partial |
| status after installation | installed | not separately recorded | - |
| uninstall | byte-exact restore | offline install/uninstall round-trip verified for loader fix; on-vehicle uninstall not performed | - |
| original behavior restored | stock behavior | not tested on vehicle | - |

## Limits and unresolved observations

- Observed pre-installation JP hashes, from one vehicle only: sm_WCP.conf 85ba50402228c52f44d43ab5baa15738, sm.conf 86b431c01dd9adb797f11d76286dd82a, devmgr_config_master.xml ea7ccb8e6a0145160464f45fa2c1eaab. Independent JP confirmation still wanted.
- Japanese HUD street names show ????; candidate fix built, in-car test pending, handled separately.
- Android Auto Mod hits the same JP sm.conf hash mismatch; Android Auto itself untested (iPhone user).
- Reboot persistence of wireless auto-connect not separately recorded.
