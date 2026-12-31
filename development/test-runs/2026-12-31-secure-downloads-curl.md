# Test run

- Date: 2026-12-31
- Commit: `curl` and `cacert.pem` from 80e5dcac (SHA-256 of `curl`: `a5d8ba46d5fde348ea5a6f4e8d2b1fc175474c08d7cc997b43d5f197e2103b5d`), added to the 2.0.0 release with that branch's `bundle.sh`, `components.awk` and `manifest.sh` changes ported to it
- Tester: JoelBrenstrum
- Type: physical CMU
- Firmware / region / hardware: 74.00.324
- Tweaks and actions: Secure Downloads (curl), then named "curl with SSL": install, then the commands below over SSH
- Preconditions: car on Wi-Fi with internet access, valid date in the RTC (`since_epoch` 1798683641)

| Step | Expected | Actual | Pass/fail |
| --- | --- | --- | --- |
| status before installation | | not recorded | |
| install | the installed `curl` runs | it ran over SSH | pass |
| feature behavior | `https://github.com/` answers | HTTP 200 | pass |
| feature behavior | `https://expired.badssl.com/` is refused | exit 60, "The certificate validity has expired" | pass |
| feature behavior | `https://wrong.host.badssl.com/` is refused | exit 60, "does not match with the expected CN" | pass |
| feature behavior | the 2.1.2 release ZIP downloads from GitHub, through its redirect | HTTP 200, 4683533 bytes in 3.8 s | pass |
| status after installation | | not recorded | |
| uninstall | | not tried | |
| original behavior restored | | not tried | |

## Limits and unresolved observations

Not tried in a car: uninstall, Restore System, a missing or invalid RTC date, and firmware 74.00.331, 74.00.332 and
74.00.333. Installation on the current installer version was not tried either, only on 2.0.0 as described above.
