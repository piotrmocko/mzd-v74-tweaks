# Open doors popover

Shows open doors and the open trunk on a car picture in the middle of the screen, over every screen, also over Android Auto and CarPlay. No stock Mazda file is changed.

> **Not finished: the door signal is not connected yet.** Until `assets/service/doors.lua` can read it, the popover appears only in the test. The tweak has not been tried in a car.

## How it works

- The popover appears while a door is open and goes away when all doors are closed.
- **X** closes it. It then stays away until the ignition (ACC) comes on again or another door opens. Opening the same door again does not bring it back. When another door opens, all open doors are shown.
- **Applications > Open doors popover** tells whether the door signal is available and has a test, which shows the popover for one minute. Open Android Auto or CarPlay meanwhile to see it there. X ends the test.

## Connecting the door signal

Only `read_frame()` in [`assets/service/doors.lua`](assets/service/doors.lua) is missing. It returns the 8 bytes of CAN frame `0x43E`, or `nil` and a reason. The rest is ready: `decode()` checks the frame and reads the fifth byte:

| Bit | Door |
| --- | --- |
| `0x20` | Front left |
| `0x10` | Front right |
| `0x08` | Rear left |
| `0x04` | Rear right |
| `0x01` | Trunk |

| What | Evidence |
| --- | --- |
| Meaning of the bits | Community file [`mazda_2017.dbc`](https://github.com/commaai/opendbc/blob/master/opendbc/dbc/mazda_2017.dbc). Not confirmed in a car; check left and right on a right-hand drive car. |
| The frame is on the CAN bus at the CMU plug | Logs from one Mazda 6: about every 0.5 s, second byte a counter, third byte its complement. All door bits were 0, and no door is known to have been opened. |
| The CMU passes the frame on to Linux | Unknown. `0x43E` was not found among the frames that the CMU's CAN controller firmware is set to receive (74.00.324A, and 74.00.333A ADR; read from the files, not from a running unit). |

If the door state comes from somewhere else than this frame, change `M.read()` instead. It returns a table with `true` or `false` for every name in `M.NAMES`.

## Preview in mzd-emu

```sh
sh tools/preview-menu.sh --tweak door-popover --emu /path/to/mzd-emu
```

Buttons under the screen open doors, switch the ignition and the signal, and put a map or a white page behind the popover in place of Android Auto or CarPlay. Add `--widescreen` for the Widescreen tweak.

`tools/draw-door-popover.js` draws the images.

## Check in the car

- The popover is seen over Android Auto and CarPlay. This follows from how the factory screens are built and was not tried.
- A tap on X may also reach the phone's screen below it, because the phone receives touches separately.
- X needs the touchscreen, which the factory system turns off while driving. Check what happens when a door is open then.
- The popover should not cover the reverse camera picture.

## Installer logs

Installer logs and action reports are saved on the USB drive under `reports/door-popover/`.

## Credits and license

- Author: `@piotrmocko`
- License: [CC BY-NC-SA 4.0](../../../LICENSE) (non-commercial use only).
