# Test run

- Date: 2026-12-31
- Commit: local build of this branch before the third review, with a version and branch menu that is not part of it. It used the same curl, but `fetch.sh` was simplified afterwards
- Tester: JoelBrenstrum
- Type: physical CMU
- Firmware / region / hardware: 74.00.324
- Tweaks and actions: Update MZD Installer, then named "Update Installer": **Run** with an unsigned repository, a fork that publishes 2.2.1
- Preconditions: MZD Installer 2.2.0 and one tweak of the user in `tweaks/` on the USB drive, Secure Downloads (curl) installed, car on Wi-Fi

| Step | Expected | Actual | Pass/fail |
| --- | --- | --- | --- |
| download | 2.2.1 is downloaded and prepared | prepared | pass |
| **OK** | MZD Installer closes, applies the update and opens again | applied in about 15 s, opened again by itself | pass |
| files on the USB drive | identical to the published 2.2.1 | identical | pass |
| the user's tweak | unchanged | its 4 files have the same checksums | pass |
| settings and other files | unchanged | unchanged | pass |

## Limits and unresolved observations

Not tried in a car: a signed release, **Cancel**, a power cut during the swap, an interrupted Update All, running the
user's tweak after the update, and other firmware versions.
