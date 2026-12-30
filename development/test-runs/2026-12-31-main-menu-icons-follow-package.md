# Test run

- Date: 2026-12-31
- Commit: the commit that adds this record
- Tester: JoelBrenstrum
- Type: emulation
- Firmware / region / hardware: 74.00.324 GUI from a private `/jci` backup in `mzd-emu`, viewed in Chrome
- Tweaks and actions: `sh tools/preview-menu.sh --emu <emu>`; settings set in the preview storage before loading the home screen
- Preconditions: Stock Red, curved layout, glow on

| Step | Expected | Actual | Pass/fail |
| --- | --- | --- | --- |
| status before installation | | not applicable in the preview | |
| install | | not applicable in the preview | |
| feature behavior | Modern solid with Line, Solid, Tile and Minimal: filled main menu icons in the shape of the style | as expected on the home screen | pass |
| feature behavior | Modern light with Line, Solid, Tile and Minimal: outlined main menu icons in the shape of the style | as expected on the home screen | pass |
| feature behavior | Original with Tile saved: no modern icon class on the page | as expected | pass |
| status after installation | | not applicable in the preview | |
| uninstall | | not applicable in the preview | |
| original behavior restored | | not applicable in the preview | |

## Limits and unresolved observations

Nothing in this run was repeated on a vehicle, in Opera 12.16 or with `--widescreen`.
