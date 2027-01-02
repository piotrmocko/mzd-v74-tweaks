# CarPlay HUD: roundabout exits in left-hand traffic

- Date: 2026-12-30
- Commit: `e6ac4ad`
- Tester: the author of the pull request, in their own car
- Type: physical CMU
- Firmware / region / hardware: 74.00.324A ADR, Mazda CX-5 2021, windshield HUD, CarPlay, left-hand traffic
- Tweaks and actions: CarPlay HUD Mod 1.0.2, install and drive with navigation
- Preconditions: version 1.0.1 drew these exits mirrored in the same car. The USB drive also held the unmerged
  Audio source at startup 1.0.0, which has no files in common with this tweak

| Step | Expected | Actual | Pass/fail |
| --- | --- | --- | --- |
| Apple Maps: roundabout, left exit | Icon points left | As expected | Pass |
| Apple Maps: roundabout, straight on | Icon points up | As expected | Pass |
| Apple Maps: roundabout, right exit | Icon points right | As expected | Pass |
| Google Maps: roundabout, left exit | Icon points left | As expected | Pass |
| Google Maps: roundabout, straight on | Icon points up | As expected | Pass |
| Google Maps: roundabout, right exit | Icon points right | As expected | Pass |

The results are the tester's report; no logs or photos were collected.

## Limits and unresolved observations

- One car and one firmware region. Right-hand traffic was not driven; its icons are unchanged in the isolated test
  of the icon function.
- Uninstall was not reported for this version; the worker is unchanged.
