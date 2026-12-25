# Test run

- Date: 2026-12-24
- Commit: the commit that adds this record
- Tester: JoelBrenstrum
- Type: emulation
- Firmware / region / hardware: 74.00.324 GUI from a private `/jci` backup in `piotrmocko/mzd-emu@mzd-tweaks`,
  viewed in Chrome and in its Opera 12.16 container
- Tweaks and actions: `sh tools/preview-menu.sh --emu <emu> --tweak mzd`; settings changed through
  the preview service
- Preconditions: none

| Step | Expected | Actual | Pass/fail |
| --- | --- | --- | --- |
| status before installation | | not applicable in the preview | |
| install | | not applicable in the preview | |
| feature behavior | Chrome, Line style: the focused coin has the color of the selected theme | computed color as expected for all ten themes | pass |
| feature behavior | Chrome: Amethyst Purple with Line, Solid, Tile and Minimal | the focused coin uses `#7100c7` and stays readable on the dark background | pass |
| feature behavior | Opera 12.16: Amethyst Purple with Line | ring and glow as expected | pass |
| status after installation | | not applicable in the preview | |
| uninstall | | not applicable in the preview | |
| original behavior restored | | not applicable in the preview | |

## Limits and unresolved observations

Nothing in this run was repeated on a vehicle. Only Amethyst Purple was viewed in Opera 12.16.
