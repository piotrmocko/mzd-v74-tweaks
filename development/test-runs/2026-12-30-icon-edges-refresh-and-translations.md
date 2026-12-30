# Test run

- Date: 2026-12-30
- Commit: the commit that adds this record
- Tester: piotrmocko, with Claude Code
- Type: emulation
- Firmware / region / hardware: GUI from a private `/jci` backup in `mzd-emu`, viewed in its Opera 12.16
  container (desktop Presto 2.12, no hardware acceleration)
- Tweaks and actions: `sh tools/preview-menu.sh --emu <emu> --tweak mzd-tweaks`; settings changed through the
  native list, home screen styles set through the body classes
- Preconditions: for the refresh steps the emulator's web server delayed the icon files by 700 ms

| Step | Expected | Actual | Pass/fail |
| --- | --- | --- | --- |
| status before installation | | not applicable in the preview | |
| install | | not applicable in the preview | |
| feature behavior | Line, Solid, Tile and Minimal draw the normal and the focused coin from images, with the glyph on top | as expected in Cobalt Blue, and in Stock Red with Tile, flat layout and Mini size | pass |
| feature behavior | `--widescreen`: Line, Solid and Minimal keep the shape of the factory coins; Applications, Entertainment and Communication were in view | as expected | pass |
| feature behavior | the sharpened theme coins look like the previous ones | as expected in Cobalt Blue | pass |
| feature behavior | before the change: the status bar icons stay old after a new icons package is saved, as reported from the car | not reproduced: over `http` and `file`, the icons changed on the same page. With delayed files they were blank until the images arrived | not reproduced |
| feature behavior | after the change: Modern solid, Modern light and Original replace each other without a blank gap | as expected 0.2 s after saving, with delayed files; the first change waits for the stylesheet with the old icons on screen | pass |
| feature behavior | Polish: package and style names are translated, the row details are not cut off | as expected | pass |
| status after installation | | not applicable in the preview | |
| uninstall | | not applicable in the preview | |
| original behavior restored | | not applicable in the preview | |

## Limits and unresolved observations

Nothing in this run was repeated on a vehicle. Two of the reported problems were seen only there: the status bar
icons that stay old until another page opens, and the stair-steps on the coin edges, which desktop Opera smooths. The
forced redraw and the image coins have to be confirmed in a car. The translations other than Polish were not reviewed
by native speakers.
