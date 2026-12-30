# Test run

- Date: 2026-12-22
- Commit: ce330eb, battery and signal rows with the following commit
- Tester: JoelBrenstrum
- Type: emulation
- Firmware / region / hardware: 74.00.324 GUI from a private `/jci` backup in
  `piotrmocko/mzd-emu@mzd-tweaks`, viewed in Chrome and in the Opera 12.16 container from that
  repository's `opera/` folder
- Tweaks and actions: `sh tools/preview-menu.sh --emu <emu> --tweak mzd`, with and without
  `--widescreen`; settings changed through the preview service
- Preconditions: none

| Step | Expected | Actual | Pass/fail |
| --- | --- | --- | --- |
| status before installation | | not applicable in the preview | |
| install | | not applicable in the preview | |
| feature behavior | Chrome: Line, Solid, Tile and Minimal draw the five coins in the arc and flat layouts and the focused coin takes the theme color | as expected for red, pink, blue, green, orange, cyan and gold | pass |
| feature behavior | Chrome, `--widescreen`: the styles keep the shape of the factory coins | Default, Line, Solid, Tile and Minimal match the factory coin proportions | pass |
| feature behavior | Opera 12.16: Line, Solid, Tile and Minimal draw the normal and the focused coin | as expected with PNG glyphs for pink, green, blue and gold | pass |
| feature behavior | Opera 12.16: an SVG glyph is painted on every coin | painted on normal coins, missing on the focused coin | fail |
| feature behavior | Chrome: Icons package Modern replaces the status bar Home button and the section icon, Default restores them | as expected in Applications, Entertainment and Settings, with and without `--widescreen` | pass |
| feature behavior | Opera 12.16: Icons package Modern loads its stylesheet and replaces the Home button image | stylesheet loaded and the Home button's computed background is the package image; the status bar itself was not visible on the captured home screen | partial |
| feature behavior | Chrome: Icons package Modern replaces the battery and phone signal indicators | set through the mzd-emu control panel: battery levels 0 to 4 and charging, and signal levels 0 to 5, each show the matching package image; Default restores the factory ones | pass |
| feature behavior | Opera 12.16: a rule matching the file name in an inline `style` follows script changes of that style | a test page outside the GUI re-matched after the image was set, changed and replaced | pass |
| status after installation | | not applicable in the preview | |
| uninstall | | not applicable in the preview | |
| original behavior restored | | not applicable in the preview | |

## Limits and unresolved observations

The glyphs ship as PNG because of the SVG result above. Nothing in this run was repeated on a
vehicle: the CSS-drawn coins, the Icons package and reboot persistence are untested on a physical
CMU. Section, battery and signal icons of the Icons package were not captured in Opera 12.16. Both
Bluetooth icons were checked as image files only; the emulator did not show them. The gauge glyph for a
future Vehicle coin is shipped but not referenced by any rule, so it was not exercised. The Opera
container logs `this._isStack is not a function` from the GUI framework's `Websockets.js`, which
is not one of the tweak's scripts.
