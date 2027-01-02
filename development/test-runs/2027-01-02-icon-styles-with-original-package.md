# Test run

- Date: 2027-01-02
- Commit: the commit that adds this record
- Tester: piotrmocko, with Claude Code
- Type: emulation
- Firmware / region / hardware: 74.00.324 GUI in a copy of `mzd-emu`, viewed in Chromium
- Tweaks and actions: `sh tools/preview-menu.sh --tweak mzd-tweaks --emu <emu>`; settings set in the preview storage before loading the home screen
- Preconditions: **Icons package** set to **Original**, glow on

| Step | Expected | Actual | Pass/fail |
| --- | --- | --- | --- |
| status before installation | | not applicable in the preview | |
| install | | not applicable in the preview | |
| feature behavior | Line, Solid, Tile and Minimal show the factory section icons; the status bar stays original | as expected | pass |
| feature behavior | Flat and vertical layouts, Stock Red and Blue | as expected in the combinations tried | pass |
| feature behavior | The gear is centered in its circle | it was up and to the left at first; centered after the fix | pass |
| feature behavior | The gauge replaces the gear (its class was set by hand) | as expected | pass |
| feature behavior | Original style with the original package, and Solid with Modern solid, look as before | as expected | pass |
| feature behavior | `--widescreen`: Line in the curved and vertical layouts | as expected; the right part of the curved menu was outside the screenshot | pass |
| status after installation | | not applicable in the preview | |
| uninstall | | not applicable in the preview | |
| original behavior restored | | not applicable in the preview | |

## Limits and unresolved observations

Not run on a vehicle or in Opera 12.16. The factory icons are 37 px images shown larger, so they look a little soft,
most of all in Minimal.
