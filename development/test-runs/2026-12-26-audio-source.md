# Audio source at startup

The feature was first a setting of MZD Tweaks (test versions up to 1.4.12) and is now a
tweak of its own with the same tuner and AUX code. Both were tested in the same car.

The commits `fef7c4f`, `2ffa3e3` and `7af569c` named below are from before a rebase and
are no longer in the branch. They are kept because they are what was tested.

## Vehicle, `audio-source` 1.0.0, row and page in the Sound tab

- Date: 2026-12-31
- Commit: `52b7734`
- Tester: the author of the feature, in their own car
- Type: physical CMU
- Firmware / region / hardware: 74.00.324A ADR, Mazda CX-5 2021, CarPlay
- Tweaks and actions: Audio source at startup 1.0.0, uninstall with the settings kept, install and restart

| Step | Expected | Actual | Pass/fail |
| --- | --- | --- | --- |
| **Settings > Sound** | One row at the end of the list, with the saved choice and a caret | As expected | Pass |
| Select the row with the commander | The page with the three choices; the current one is marked and has the focus | As expected | Pass |
| BACK key, on-screen back button | The Sound tab, focus on the row | As expected | Pass |
| Select a choice, with the commander and by touch | The Sound tab, the row shows the new choice | As expected | Pass |
| Home, reverse camera or a call while the page is open, then the Sound tab again | The Sound tab opens normally | As expected | Pass |
| Factory rows of the Sound tab | Still work | As expected | Pass |
| *Mute FM/AM radio*: select FM, then CarPlay | FM silent, CarPlay audible | As expected | Pass |
| *Mute FM/AM radio* changed to *Default* with FM selected | FM audible again within about 10 seconds | As expected | Pass |
| **Settings > Sound** after the restart | The row shows the choice | As expected | Pass |
| *AUX*: ignition off for a minute, start | AUX plays without touching anything | No AUX device at hand | Not tested |

The tester reported that all steps but *AUX* passed; no logs were collected. The code that
selects AUX is the same as in the test of 2026-12-30 below, where it passed.

## Vehicle, `audio-source` 1.0.0

- Date: 2026-12-30
- Commit: `fef7c4f`
- Tester: the author of the feature, in their own car
- Type: physical CMU
- Firmware / region / hardware: 74.00.324A ADR, Mazda CX-5 2021, CarPlay, AUX socket
- Tweaks and actions: MZD Tweaks 1.3.2 and Audio source at startup 1.0.0, install and restart
- Layout of the setting: the earlier one, a heading and three choices in the Sound tab itself
- Preconditions: the car's own mute off

| Step | Expected | Actual | Pass/fail |
| --- | --- | --- | --- |
| **Settings > Sound** | Heading and three choices at the end of the list | As expected | Pass |
| Factory rows of the Sound tab | Still work | As expected | Pass |
| **Applications** | No entry for this tweak | As expected | Pass |
| *AUX*: play FM or CarPlay, ignition off for a minute, start | AUX plays without touching anything | As expected | Pass |
| *Mute FM/AM radio*: select FM, then CarPlay | FM silent, CarPlay audible | As expected | Pass |
| *Mute FM/AM radio*: call with FM selected | Call audible, at most a moment of radio, then silent | As expected | Pass |
| *Mute FM/AM radio*: FM last, phone in airplane mode, ignition off for at least 10 minutes, start | Silent from the start | As expected | Pass |
| **Settings > Sound** after that start | The choice is still marked | As expected | Pass |
| *Mute FM/AM radio* changed to *Default* with FM selected | FM audible again within about 10 seconds | As expected | Pass |

The tester reported that all steps passed; no logs were collected.

## Vehicle, as a setting of MZD Tweaks

- Date: 2026-12-29; earlier test versions on 2026-12-25 and 2026-12-26
- Commit: `2ffa3e3` (installed as test version 1.4.11); `7af569c` (1.4.12) and the earlier test version 1.4.9 where stated
- Tester: the author of the feature, in their own car
- Type: physical CMU
- Firmware / region / hardware: 74.00.324A ADR, Mazda CX-5 2021, CarPlay, AUX socket
- Tweaks and actions: MZD Tweaks, update over the installed version and restart
- Preconditions: the car's own mute off (another source audible before each mute step)

| Step | Expected | Actual | Pass/fail |
| --- | --- | --- | --- |
| *AUX*: play FM, ignition off, start | AUX plays without touching anything | As expected | Pass |
| *AUX*: play CarPlay, ignition off, start | AUX plays without touching anything | As expected | Pass |
| *AUX*: select another source after the start (earlier test version) | It stays selected until the next start | As expected | Pass |
| *AUX*: start with AUX unplugged, plug it in more than a minute later | The current source stays | As expected | Pass |
| *AUX*: start with AUX unplugged, select another source, then plug AUX in | The selected source stays | As expected | Pass |
| *Mute FM/AM radio*: select FM | Silent; CarPlay and AUX audible | As expected | Pass |
| *Mute FM/AM radio*: call with FM selected | Call audible, then silent again | As expected | Pass |
| *Mute FM/AM radio*: spoken directions with FM selected | Directions audible, then silent again | As expected | Pass |
| *Mute FM/AM radio*: FM last, phone off, ignition off for at least 10 minutes, start | Silent from the start | As expected | Pass |
| *Mute FM/AM radio* changed to *Default* with FM selected | FM audible again within about 10 seconds | As expected | Pass |
| *Mute FM/AM radio*, 1.4.12: CarPlay paused, a text message is read out | Message audible, then silent again after a moment | Radio heard for about 0.1 seconds, then silent | Pass |
| *Mute FM/AM radio*, 1.4.12: CarPlay playing, a text message is read out | Message audible, then the music goes on | As expected, no radio | Pass |
| *Mute FM/AM radio*, 1.4.12: call | Call audible; at most a moment of radio after it | Radio heard for 0.05 to 0.1 seconds, then silent | Pass |
| *Mute FM/AM radio*, 1.4.12: spoken directions; CarPlay music | Audible | As expected | Pass |

The results are the tester's observations, with 1.4.11 unless stated; no logs were
read for it. The log of the 1.4.12 drive has two spoken CarPlay replies or messages with
FM as the source. After each, the audio manager removed the mute and the mute was back
0.8 and 0.9 seconds later, longer than the radio was heard. The call and the directions
in that log had CarPlay as the source, not FM.
The silent start was also logged with the earlier test version 1.4.9,
after stops of about 10 and 45 minutes: the tuner started with no source, the car's
own mute was off and FM was not selected.

## Emulator, 2026-12-31

mzd-emu with the factory screens of 74.00.324A ADR and `audio-source` 1.0.0, preview
service, in Chrome. The steps marked with \* were repeated in the Opera 12.16 container of
mzd-emu:

| Step | Result |
| --- | --- |
| Sound tab, with* and without the Bose amplifier | One row at the end, with the current choice and a caret |
| Select the row, with the commander* and by touch* | The page with the three choices; the current one is marked and has the focus |
| Commander on the page | Moves in the page only |
| BACK key*; left button with the commander; left button by touch* | The Sound tab, focus on the row |
| Select a choice, with the commander* and by touch | Saved, back in the Sound tab, the row shows it |
| The factory fills its list again and reports Bass and Beep while the page is open | The page stays as it is; the Sound tab shows the new values after BACK |
| Another settings tab or Home* while the page is open | The other screen as usual; the Sound tab opens normally after it |
| Screen of an active call or the camera while the page is open, sent to the GUI as a context change | The same, and the focus is on the row after returning |
| Widescreen styles | Row and page fit |

The title of the row fits in every language. The choice gets the room that is left; long
translations of *Mute FM/AM radio* end with an ellipsis on the row and are whole on the
page.

This shows nothing about the tuner, AUX, the real service or the browser of the car.

## Limits and unresolved observations

- Not provoked in the car, only in the isolated tests: repeating a failed undo of a
  mute, a call beginning at the same moment as a mute, and the undo when the service
  stops.
- One car and one firmware region. AM, DAB and Android Auto were not tested.
- After a call, or a message read out by CarPlay, while FM is the muted source, a
  fraction of a second of radio can be heard, because the audio manager removes the
  mute when it goes on with the radio.
- When CarPlay was the last source and the phone does not reconnect, the system
  selects FM after about 90 seconds. About half a second was heard (1.4.8).
- Changing *Mute FM/AM radio* to *Default* during a short stop was not tested.
