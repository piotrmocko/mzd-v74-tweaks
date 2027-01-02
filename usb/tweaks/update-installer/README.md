# Update MZD Installer

Checks GitHub for a newer version of MZD Installer and its tweaks over the car's own Wi-Fi and downloads it to this USB drive.

## Usage

1. Join a Wi-Fi network or phone hotspot in the car settings. The built-in radio is 2.4 GHz only.
2. Open **Tools -> Update MZD Installer** and select **Run**. **Only check** reports the version without downloading.
   **Download even if same or older** always downloads, for example to repair the USB drive or go back to another repository.
3. When the update is ready, select **OK**. MZD Installer closes, applies it and opens again, unless a restart of the CMU is pending; then the CMU restarts. **Cancel** deletes the download, and so does the action **Delete the download** later.

## Other repositories

**Repository** lists **Official** (`piotrmocko/mzd-v74-tweaks`) and, by file name, every source on the USB drive in `user/update-installer/sources/`.
A source is two files with the same name (lowercase letters, digits, `-` and `_`):

- `<name>.conf` with one line: `repository=<owner>/<repository>`
- `<name>.pem`: the public key that signs its releases

> **Warning**: Releases run with full access to the car. Add only a repository you trust, with a key from its owner.

Without a key only **Only check** works. Updates keep these files.

For a repository that does not sign its releases, add the line `unsigned=true` to its `.conf`. The car then only
checks that the release comes from GitHub. The official repository is always checked for its signature, so a source that points to it is ignored.

## Notes

- Only MZD Installer on the USB drive is updated. Installed tweaks stay as they are until you update them.
- `installer.conf`, `user/`, `scripts/`, `reports/`, `exports/` and `installer-logs/` are kept.
- `tweaks/`, `lib/` and `ui/` are replaced. The previous version stays in `update/old/` until the next download.
- Your own folders in `tweaks/` are kept, unless the new release has a tweak with the same folder name. Tweaks that a release
  drops are removed. Changes to an official tweak, and files you added to `lib/` or `ui/`, are not kept.
- You can copy MZD Installer to the USB drive on a computer at any time, also after an interrupted update.
- Does not start while an interrupted **Update All** still needs tweaks from this USB drive.
- The download must carry a valid release signature, unless its repository is marked `unsigned=true`. Without one nothing is changed.
- An update interrupted by a power loss continues the next time the USB drive is plugged in, if its file system survived.
- If an update cannot be applied, the previous version is restored and MZD Installer opens again with a message.
- Needs a valid date in the car (from GPS sync), about 64 MB of free space and internet access. Wireless Android Auto or CarPlay can keep the built-in Wi-Fi busy.

## The included curl

The car's own curl has no HTTPS, so this tweak brings one in `assets/`, with the CA certificates it trusts. It runs from
a temporary copy in RAM. Nothing is installed, and the car's own curl, OpenSSL and certificates are not changed.

It takes the date from the car's real-time clock (RTC), because the Linux clock starts at 1970 on every start (see
[CMU time](../../../development/CMU-time.md)). No clock is ever set. Without a valid date every connection is refused.
Never work around that with `-k`.

| Part | Version | Source | SHA-256 of the source | License |
| --- | --- | --- | --- | --- |
| [curl](https://curl.se/) | 8.24.0 | `https://curl.se/download/curl-8.24.0.tar.xz` | `fc2186817a3966cc99567da5d7284bcd5ed0538d654a634f666ebeeeebe4b174` | curl license |
| [Mbed TLS](https://github.com/Mbed-TLS/mbedtls) | 4.1.2 | `mbedtls-4.1.2.tar.bz2` from its GitHub release | `392215e5e4846df04e2f4c4516079303bd73edde837d8f3e68fb4d4d7ddf0126` | Apache-2.0 or GPL-2.0-or-later, used under Apache-2.0 |
| [Mozilla CA certificates](https://curl.se/docs/caextract.html) | 2026-12-03 | `https://curl.se/ca/cacert-2026-12-03.pem` | `e356a5219f234da64b8589947e3a6f1ed9fc0906358c8d354d804bf3c0ff2f12` | MPL-2.0 |

The license texts of curl and Mbed TLS are in `licenses/`. `cacert.pem` names its own license,
[MPL-2.0](https://www.mozilla.org/MPL/2.0/), and links to it. Both programs are built unmodified.
`src/mazda/curl/` adds the code that reads the RTC, and a setting that makes Mbed TLS use `/dev/urandom`
(`/dev/random` can block on the CMU's old kernel). Mbed TLS is linked into the program; it only needs the CMU's own C library.

### Building and updating curl

`build/curl.sh` downloads the pinned sources, checks their SHA-256, builds with the pinned `m3-toolchain` and writes
`assets/`. It needs Linux x86_64, so on other machines use Docker, with the toolchain submodule checked out:

```sh
docker run --rm --platform linux/amd64 -v "$PWD:/repo" ubuntu:24.04 sh -c '
  apt-get update -qq && apt-get install -y -qq make cmake python3 xz-utils bzip2 file perl curl ca-certificates &&
  sh /repo/build/curl.sh'
```

The `Build curl` workflow repeats the build on pull requests and fails if the shipped files differ. It then runs the
shipped program under `qemu-arm` against test servers (`tests/tweaks/update-installer/tls.sh`).

To update the CA certificates, or curl and Mbed TLS for a security fix:

1. Take the new version and its SHA-256 from the project's page: <https://curl.se/docs/caextract.html>,
   <https://curl.se/download.html> or <https://github.com/Mbed-TLS/mbedtls/releases>.
2. Change both in `build/curl.sh` and in the table above.
3. Raise `version` in `manifest.conf` and in the wiki page, run the build and commit `assets/`.

Check for new CA certificates before each release. If GitHub moves to a CA that is newer than the file, the update is
refused, and a CA that Mozilla has removed stays trusted until the update.
