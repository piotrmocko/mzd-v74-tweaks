# Secure Downloads (curl)

Adds a `curl` that supports HTTPS, with current CA certificates, for other tweaks and your own scripts. The factory
curl has no SSL support.

It has its own folder, `/tmp/mnt/data_persist/mzd-tweaks/curl-ssl/`. The factory curl, OpenSSL and certificates are
not changed, because factory services may use them. Install and uninstall need no restart.

## Usage

```sh
/tmp/mnt/data_persist/mzd-tweaks/curl-ssl/curl -q -fsSL -o page.html https://example.org/
```

No option is needed for the CA certificates or the date. Only HTTP and HTTPS are built in.

- **Certificates** are read from `cacert.pem` next to the program.
- **The date** comes from the car's real-time clock (RTC), because the Linux clock starts at 1970 on every start (see
  [CMU time](../../../development/CMU-time.md)). No clock is ever set.
- **Without a valid date** in the RTC, every HTTPS connection is refused (exit code 60, "validity starts in the
  future"). Never work around it with `-k`. The date comes back with GPS sync;
  "Adjust Time" in the car's settings changes only hours and minutes.

### From another tweak

1. Add `curl-ssl` to `requires=` in the manifest.
2. Installed tweaks need nothing else: the installer refuses to install them without this tweak. Run does **not** check
   `requires=` for a `type=command` tweak, so its worker has to:

   ```sh
   . "$ROOT/lib/status.sh" || exit 1
   mzd_status_dependencies || exit 1    # "Requires installed tweak: curl-ssl."
   ```

3. Start curl with `-q`, so a `.curlrc` cannot change its options, and limit the size of what you download.

## What is included

| Part | Version | Source | SHA-256 of the source | License |
| --- | --- | --- | --- | --- |
| [curl](https://curl.se/) | 8.24.0 | `https://curl.se/download/curl-8.24.0.tar.xz` | `fc2186817a3966cc99567da5d7284bcd5ed0538d654a634f666ebeeeebe4b174` | curl license |
| [Mbed TLS](https://github.com/Mbed-TLS/mbedtls) | 4.1.2 | `mbedtls-4.1.2.tar.bz2` from its GitHub release | `392215e5e4846df04e2f4c4516079303bd73edde837d8f3e68fb4d4d7ddf0126` | Apache-2.0 or GPL-2.0-or-later, used under Apache-2.0 |
| [Mozilla CA certificates](https://curl.se/docs/caextract.html) | 2026-12-03 | `https://curl.se/ca/cacert-2026-12-03.pem` | `e356a5219f234da64b8589947e3a6f1ed9fc0906358c8d354d804bf3c0ff2f12` | MPL-2.0 |

The license texts of curl and Mbed TLS are in `licenses/`. `cacert.pem` names its own license,
[MPL-2.0](https://www.mozilla.org/MPL/2.0/), and links to it. Both programs are built unmodified.
`src/mazda/curl-ssl/` adds the code that reads the RTC, and a setting that makes Mbed TLS use `/dev/urandom`
(`/dev/random` can block on the CMU's old kernel). Mbed TLS is linked into the program; it only needs the CMU's own C library.

## Building and updating

`build/curl-ssl.sh` downloads the pinned sources, checks their SHA-256, builds with the pinned `m3-toolchain` and writes
`assets/`. It needs Linux x86_64, so on other machines use Docker, with the toolchain submodule checked out:

```sh
docker run --rm --platform linux/amd64 -v "$PWD:/repo" ubuntu:24.04 sh -c '
  apt-get update -qq && apt-get install -y -qq make cmake python3 xz-utils bzip2 file perl curl ca-certificates &&
  sh /repo/build/curl-ssl.sh'
```

The `Build curl-ssl` workflow repeats the build on pull requests and fails if the shipped files differ. It then runs the
shipped program under `qemu-arm` against test servers (`tests/tweaks/curl-ssl/tls.sh`).

To update the CA certificates, or curl and Mbed TLS for a security fix:

1. Take the new version and its SHA-256 from the project's page: <https://curl.se/docs/caextract.html>,
   <https://curl.se/download.html> or <https://github.com/Mbed-TLS/mbedtls/releases>.
2. Change both in `build/curl-ssl.sh` and in the table above.
3. Raise `version` in `manifest.conf` and in the wiki page, run the build and commit `assets/`.

Check for new CA certificates before each release. A site whose CA is newer than the file is refused, and a CA that
Mozilla has removed stays trusted until the update.
