# Test run

- Date: 2026-12-22
- Commit: 5f1b8c8 backported onto release 2.0.0 (MZD Tweaks 1.2.1 with the icon sets, assets under
  `/data/integration/mzd-gui-modules/`); not the `development` build itself
- Tester: JoelBrenstrum
- Type: physical CMU
- Firmware / region / hardware: 74.00.324, factory 8-inch display
- Tweaks and actions: mzd-tweaks reinstalled from USB with installer 2.0.0
- Preconditions: MZD Tweaks 1.2.0 from release 2.0.0 installed

| Step | Expected | Actual | Pass/fail |
| --- | --- | --- | --- |
| status before installation | | not recorded | |
| install | MZD Tweaks installs and the settings page opens | installed, setting available | pass |
| feature behavior | Line and Minimal sets replace the five home icons in the arc and flat layouts, the focused icon uses the theme color | as expected with the Sakura Pink theme and glow on; photos in the pull request | pass |
| feature behavior | icons keep the proportions of the factory icons | rings about 7% wider than tall | fail |
| status after installation | | not recorded | |
| uninstall | | not recorded | |
| original behavior restored | | not recorded | |

## Limits and unresolved observations

The art was drawn square and centered in the coin box, so the 16:9 panel stretched it; the factory
icons are stored about 7% narrower than tall to compensate. The stylesheet now fills the coin box
(`background-size: 100% 100%`), which gives the same proportions as the factory icons. That fix was
checked in mzd-emu only and has not been repeated on the vehicle. Solid and Tile, the other color
themes, icon sizes, custom order, the Default option, uninstall and reboot persistence were not
recorded on the vehicle.
