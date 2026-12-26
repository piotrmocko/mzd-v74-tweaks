# MZD Tweaks: Audio source at startup

- Date: 2026-12-25 and 2026-12-26
- Commit: `4b3c08a` (installed as test version 1.4.10); the earlier test version 1.4.9 where stated
- Tester: the author of the feature, in their own car
- Type: physical CMU
- Firmware / region / hardware: 74.00.324A ADR, Mazda CX-5 2021, CarPlay, AUX socket
- Tweaks and actions: MZD Tweaks, update over the installed version and restart
- Preconditions: the car's own mute off (another source audible before each mute step)

| Step | Expected | Actual | Pass/fail |
| --- | --- | --- | --- |
| *AUX*: play FM, ignition off, start | AUX plays without touching anything | As expected | Pass |
| *AUX*: play CarPlay, ignition off, start | AUX plays without touching anything | As expected | Pass |
| *AUX*: select another source after the start | It stays selected until the next start | As expected | Pass |
| *Mute FM/AM radio*: select FM | Silent; CarPlay and AUX audible | As expected | Pass |
| *Mute FM/AM radio*: call with FM selected | Call audible, then silent again | As expected | Pass |
| *Mute FM/AM radio*: FM last, phone off, ignition off for at least 10 minutes, start | Silent from the start | As expected | Pass |
| *Default*: select FM | FM audible | As expected | Pass |

The 1.4.10 results are the tester's observations; no logs were collected. With
1.4.9 the silent start was also logged, after stops of about 10 and 45 minutes:
the tuner started with no source, the car's own mute was off and FM was not
selected. The commit above only removed steps that those logs showed to be unused.

## Limits and unresolved observations

- One car and one firmware region. AM, DAB and Android Auto were not tested.
- After a call with FM selected, a fraction of a second of radio can be heard,
  because the audio manager removes the mute when the call ends.
- When CarPlay was the last source and the phone does not reconnect, the system
  selects FM after about 90 seconds. About half a second was heard (1.4.8).
- Changing *Mute FM/AM radio* to *Default* during a short stop was not tested.
