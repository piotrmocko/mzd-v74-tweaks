# Test run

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

## Limits and unresolved observations

Nothing in this run was repeated on a vehicle. Not known until then: how long MMUI takes for the two steps, when a car
reports Fuel Economy as available after startup, and whether North American cars offer it at all.
