# Test run

The separate tweak was removed before a release. The same program and certificates are now in Update MZD Installer.

- Date: 2026-12-31, uninstall on 2027-01-01
- Commit: `curl` and `cacert.pem` from 80e5dcac (SHA-256 of `curl`: `a5d8ba46d5fde348ea5a6f4e8d2b1fc175474c08d7cc997b43d5f197e2103b5d`), added to the 2.0.0 release with that branch's `bundle.sh`, `components.awk` and `manifest.sh` changes ported to it
- Tester: JoelBrenstrum
- Type: physical CMU
- Firmware / region / hardware: 74.00.324
- Tweaks and actions: Secure Downloads (curl), then named "curl with SSL": install, the commands below over SSH, then uninstall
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
| uninstall | the tweak's folder and its saved package are removed | `mzd-tweaks/curl-ssl` and `mzd-tweaks/installed/curl-ssl` are gone | pass |
| original behavior restored | `curl` is the factory program, without HTTPS | `/usr/bin/curl` 7.23.1; `https://github.com/` gives exit 1, "Protocol https not supported or disabled in libcurl" | pass |

## Limits and unresolved observations

Not tried in a car: Restore System, a missing or invalid RTC date, and firmware 74.00.331, 74.00.332 and
74.00.333. Installation on the current installer version was not tried either, only on 2.0.0 as described above.
