# Settings icon opens Fuel Economy or DriveDash

## Emulator

- Date: 2026-12-31
- Commit: the commit that adds this record
- Tester: piotrmocko
- Type: emulation
- Firmware / region / hardware: 74.00.324 GUI from a private `/jci` backup in `mzd-emu`, viewed in Opera 12.16
- Tweaks and actions: MZD Tweaks with and without DriveDash, normal and `--widescreen`; `main_menu_set_opens` set in the settings page and from a script
- Preconditions: a private copy of the emulator, changed to accept `SelectEcoEnergy` only in `Applications` as MMUI does, and to report the menu state on the main menu

| Step | Expected | Actual | Pass/fail |
| --- | --- | --- | --- |
| status before installation | | not applicable in the emulator | |
| install | | not applicable in the emulator | |
| feature behavior | Vehicle: the icon is a gauge named Vehicle and opens Fuel Economy without showing the Applications list | as expected | pass |
| feature behavior | BACK from Fuel Economy shows the Applications list, with Settings as the last row | as expected | pass |
| feature behavior | DriveDash (widescreen): the icon opens DriveDash, and BACK shows the Applications list | as expected | pass |
| feature behavior | The Settings row opens Settings, and BACK returns to Applications | as expected | pass |
| feature behavior | DriveDash not installed: its option is disabled and says what it needs; with DriveDash saved, the icon keeps the factory gear and name | as expected | pass |
| feature behavior | The gauge with the factory look, color themes, both modern packages in all four styles, flat layout, custom order and 80% size | as expected | pass |
| feature behavior | The gauge in widescreen | as expected with the factory look | pass |
| feature behavior | Sharpened icons that are not selected: stock red, blue, flat layout and widescreen | as expected; with the modern styles the page keeps their own images | pass |
| feature behavior | The selected gauge with the stock theme: red painted with CSS, like the factory gear | as expected, without the slight orange tint at the lower right of the factory icons | pass |
| status after installation | | not applicable in the emulator | |
| uninstall | | not applicable in the emulator | |
| original behavior restored | | not applicable in the emulator | |

The second lines of the setting were changed after this run (no line for the default, and a reason while the chosen screen
is not available), **Vehicle Monitor** is now named **Vehicle Monitor (Fuel Economy)**, and the sharpened icons are no longer loaded with a modern icon style. Only the isolated tests cover that.

## Vehicle

- Date: 2027-01-01
- Commit: not recorded
- Tester: piotrmocko
- Type: physical CMU
- Firmware / region / hardware: firmware and region not recorded; widescreen display
- Tweaks and actions: MZD Tweaks with **Settings opens** set to **Vehicle Monitor** and a modern icon style, Polish

| Step | Expected | Actual | Pass/fail |
| --- | --- | --- | --- |
| feature behavior | Vehicle: the icon is a gauge with the translated name | as expected, seen in a photo of the main menu | pass |
| feature behavior | The feature as a whole | the tester reported that it works, without listing the steps | pass |

## Limits and unresolved observations

- The vehicle report does not say which of these were checked: a visible flash of the Applications list, BACK from Fuel
  Economy, how long after startup the gear changes to the gauge, DriveDash from the icon, and how the sharpened factory
  icons look (the photo shows a modern icon style, which does not use them).
- Whether North American cars offer Fuel Economy at all is not known.
