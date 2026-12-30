# Test run

- Date: 2026-12-29
- Commit: the commit that adds this record
- Tester: JoelBrenstrum
- Type: emulation
- Firmware / region / hardware: 74.00.324 GUI from a private `/jci` backup in `mzd-emu`, viewed in Chrome
- Tweaks and actions: `sh tools/preview-menu.sh --emu <emu>`; settings changed through the preview service
- Preconditions: none

| Step | Expected | Actual | Pass/fail |
| --- | --- | --- | --- |
| status before installation | | not applicable in the preview | |
| install | | not applicable in the preview | |
| feature behavior | Icons package Modern solid and Modern light with the style Original: modern status bar icons, factory main menu icons | as expected on the home screen and in Entertainment | pass |
| feature behavior | Modern solid with the style Tile | filled Home button and section icon match the main menu icons | pass |
| feature behavior | Original with Tile saved | factory main menu and status bar icons; the style row is disabled and still shows Tile | pass |
| feature behavior | Main menu section order and the second line of the style row | flat layout, glow, style, size, order, loop; "Requires modern icons package" is shown | pass |
| status after installation | | not applicable in the preview | |
| uninstall | | not applicable in the preview | |
| original behavior restored | | not applicable in the preview | |

## Limits and unresolved observations

Nothing in this run was repeated on a vehicle, in Opera 12.16 or with `--widescreen`. The second line
of the style row was viewed in English only.
