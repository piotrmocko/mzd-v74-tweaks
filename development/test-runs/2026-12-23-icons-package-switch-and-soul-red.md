# Test run

- Date: 2026-12-23
- Commit: the commit that adds this record
- Tester: JoelBrenstrum
- Type: emulation
- Firmware / region / hardware: 74.00.324 GUI from a private `/jci` backup in `mzd-emu`, viewed in
  Chrome and in the Opera 12.16 container from `piotrmocko/mzd-emu@mzd-tweaks`
- Tweaks and actions: `sh tools/preview-menu.sh --emu <emu>`, with and without `--widescreen`;
  settings changed through the preview service
- Preconditions: none

| Step | Expected | Actual | Pass/fail |
| --- | --- | --- | --- |
| status before installation | | not applicable in the preview | |
| install | | not applicable in the preview | |
| feature behavior | Chrome: Icons package Original shows the factory coins and status bar icons and disables the style row, also with a style saved | as expected with Tile saved | pass |
| feature behavior | Chrome: Icons package Modern shows the modern icons, starts on Line and enables the style row | as expected; a saved `stock` style also shows Line | pass |
| feature behavior | Chrome: Soul Red themes the coins, list rows, segmented buttons and slider knob | as expected on the home screen, Applications, Settings and the Theme page | pass |
| feature behavior | Chrome: Soul Red keeps the factory back button and scrollbars | the computed images of the back, folder up, list and message scrollbar elements are the factory files | pass |
| feature behavior | Chrome, `--widescreen`: Soul Red with the Modern package | home screen and Settings as expected | pass |
| feature behavior | Opera 12.16: Soul Red with the Modern package | coins, glow and status bar icons as expected; row and button gradients checked on elements injected into the home screen | pass |
| status after installation | | not applicable in the preview | |
| uninstall | | not applicable in the preview | |
| original behavior restored | | not applicable in the preview | |

## Limits and unresolved observations

Nothing in this run was repeated on a vehicle. The dialogs, dialer, keyboard, media bar and message
screens were not opened with Soul Red; their rules are the ones of the other colors with red values.
