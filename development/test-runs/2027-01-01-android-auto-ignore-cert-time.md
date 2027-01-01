# Android Auto: ignore certificate dates

- Date: 2027-01-01
- Commit: the `libpatch-aap_service.so` of this change, SHA-256
  `655245c24d80e4e35361d8f653e6ea00ef8cd91596ffbbe20c9734e4cca9acee`
- Tester: car owner
- Type: physical CMU, library dry run only. The library was **not installed** and did not run inside `aap_service`.
- Firmware / region / hardware: 74.00.324A EU N, CMU150, Mazda 3 BM
- Tweaks and actions: a test program (`cert_time_test_arm` of oem-aa-mod) run from `/tmp` with the new library
  preloaded and the car's own `/usr/lib/libcrypto.so.1.0.0` (OpenSSL 1.0.1u). It repeats the certificate calls of
  `aap_service` on test certificates at the clock dates 1970, 2006, 2020, 2037 and 2049.
- Preconditions: Android Auto Mod 2.1.1 installed, `aap_service` running

| Step | Expected | Actual | Pass/fail |
| --- | --- | --- | --- |
| option off, certificate signed by the CA | accepted only in 2020 | accepted only in 2020 (errors 9, 9, 10, 13 otherwise) | pass |
| option on, certificate signed by the CA | accepted at all five dates | accepted at all five dates | pass |
| option on or off: other CA, self-signed, bad signature | refused at all five dates | refused at all five dates | pass |
| `aap_service` | same process before and after | same PID | pass |
| install, live Android Auto connection, uninstall | | not run | open |

## Limits and unresolved observations

- The service logs of this car show why the option is needed. On 2026-12-26 the time service moved the clock from
  2026-12-26 11:08:59 to 2028-03-10 04:07:56 UTC. After a restart the RTC still held 2028 and the GPS position was in
  Lima, Peru (-12.048, -77.053), while the car was in Europe. All 11 Android Auto connections of that start ended with
  `Verify returned: certificate has expired`.
- At correct dates, 18 of 18 connections with the same TLS cipher suite ended with `Verify returned: ok`. Two
  connections with another cipher suite were refused as expired although the clock was correct. The cause is not known.
