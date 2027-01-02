# Installer updates over Wi-Fi

**Tools > Update MZD Installer** (`usb/tweaks/update-installer/`) downloads the latest GitHub release, or a selected
release or branch, to the USB drive. The launcher applies it on Exit, which **OK** on the result starts (`MZD_EXIT_REQUIRED`, see the [worker contract](Worker-contract.md#closing-the-launcher-after-a-run)).

## Download

- `fetch.sh` downloads with the curl of the tweak `curl-ssl`, which checks the certificate and the host name. It is declared
  in `requires`; while it is not installed, the detail view shows a warning (`preflight`) and Run refuses. The menu does not
  show it as unavailable, because the launcher does not ask a command tweak for its status. **Delete the download** works without it.
- curl refuses every connection while the car has no valid date, or when GitHub uses a CA that is newer than the installed
  `cacert.pem`. The USB drive then has to be updated on a computer.
- A release must also carry a signature, checked with the factory `openssl`. It protects against a release that somebody
  else published on GitHub. The version inside the package must equal the announced one.
- `/releases/latest` redirects to the newest tag; prereleases are never offered. They are not signed either: `X.Y.Z-rc`
  contains `VERSION` `X.Y.Z`, so its signature would also fit a false final release.
- The official repository is `UPDATE_REPOSITORY` in `run.sh`, its key is `assets/release-key.pem`. Sources in
  `user/update-installer/sources/` add a repository and its own key; each release is checked only against the key
  of the selected repository. Setting values cannot contain `/` or capitals, so the value of `source` is `official` or the file
  name, and the label is **Official** or the file name.
- A source that names the official repository is skipped, also with other capitals or a trailing `.git`. Otherwise
  `unsigned=true` could switch off its signature check.
- `unsigned=true` in such a source skips the signature check.
- With only the official source, the setting `source` is hidden.
- The settings `version` and `branch` list the releases and branches of each source (`versions.sh`); `kind` decides which of them is
  shown. `run.sh settings` loads the lists of all sources at the same time, with a deadline of 8 seconds. They are kept in RAM and
  reused for 60 seconds, because the launcher asks again before Run. A list that does not load keeps its earlier entries, shows
  a warning and is asked for again the next time. Without internet or `curl-ssl` only **Latest release** is offered.
- Releases come from the GitHub API (`/repos/<repository>/releases`), the newest 10 of the last 20. Only a published `X.Y.Z` with the
  installer ZIP is listed, with its date; prereleases and tags without a release are not. **no signature** marks one that has no
  `.sig` file, unless the source is unsigned. Run still checks the signature.
- Branches come from `/<repository>.git/info/refs`, which needs no API request.
- Each list has room for 63 versions. Sources take turns, so each gets a share, and a warning names the ones with more.
- Git does not send dates, so the order of the branches comes from the last 100 pushes in the GitHub API
  (`/repos/<repository>/activity`). Branches without one, or all of them when there is no answer, follow by name. The default
  branch is always first.
- The GitHub API allows 60 requests an hour per address. A source takes one each time its lists load, or two with branches.
  After that the release list does not load, but **Latest release** still works, because it does not use the API.
- Branches are listed only for a source with `branches=true` and `unsigned=true`, because they are never signed. The official
  repository never offers any. They are downloaded from `codeload.github.com` by the commit in the list, and only the `usb/`
  folder is unpacked. `lib/update-source.txt` in the package names the repository, branch and commit, which replaces the version
  comparison. The package ships it empty, so that copying a release over a branch on a computer clears it. The worker writes
  `lib/release-tweaks.txt` itself, because a branch has none.
- GitHub sends a branch without its length, so the progress shows no total. curl still fails when the end is missing.
- **Only check** (`check`) never offers to apply or delete an update that is already downloaded.
- **Download even if same or older** (`replace`) skips the version comparison and the update that is already downloaded, not the signature check.
- Before an update that waits for Exit is deleted, the signature is downloaded to RAM and a request for the headers checks that the
  ZIP exists, so a release or branch without them does not discard it.
- Downloads have fixed size limits (`fetch.sh`), enforced by curl: 64 KB for a signature and 256 KB for a list (512 KB for
  releases), which go to RAM, 24 MB for a release and 64 MB for a branch (the whole repository). A download that stops for 30 seconds is given up.
- Without a default route the detail view shows a warning (`preflight`). Run stays available, because the car can
  join a network while the view is open.

## Tweaks the user added

`build/release-zip.sh` adds `lib/release-tweaks.txt`, the IDs of the tweaks in the release. While staging, the worker
copies into `new/` every folder of `tweaks/` that is neither in the new release nor in the list of the running one. A
folder that is only in the list was dropped or renamed by the release and is not copied. A package without the list
(built from source by hand) keeps every folder. The list belongs to the package, so it also works between repositories.

## Apply

The worker stages files and never replaces the running package:

| Path in `update/` | Content |
| --- | --- |
| `new/` | unpacked release |
| `old/` | previous version, filled while applying |
| `apply.sh` | copy of `lib/update-apply.sh`, usable while `lib/` is missing |
| `ready` | written last: new version, the version it was staged for, and its repository (for a branch also its name and commit) |
| `failed` | `ready`, renamed after a failed update; removed at the next Exit |
| `apply.log` | log of the last apply |

`autorun.sh` runs a RAM copy of `apply.sh` on Exit or Restart, before it releases the session. It also runs it
at startup when `ready` still exists, which finishes an interrupted update. Folders are swapped by renaming
and `autorun.sh` is replaced last, so an interrupted update can resume as long as the FAT file system itself
survived the power cut. A failed step restores the old version.

`VERSION` contains `updating` from the first change until only `autorun.sh` is left. If it has any other content while
`old/` holds files, somebody copied an installer over the unfinished update. The helper then discards the update and
leaves the copy as it is. This does not depend on which version was copied.

The helper does not start while `exports/update-all/pending/*/ready` exists: Update All may still need tweaks of the
running package. The worker refuses a download for the same reason. A downloaded update then waits, and the
[System check](System-check.md) says so at the next start (`update_waiting`).

After a failure that restored the old version MZD Installer opens again and its [System check](System-check.md) shows the reason. If the old version
could not be restored either, `ready` stays and `VERSION` still says `updating` (`mzd_update_unfinished`). Then
Update MZD Installer refuses to run, because `old/` may hold the only copy of some files, and the update is retried only at
startup. If `lib/` is missing after that retry, the installer cannot open to show anything; copy the release to the
USB drive on a computer.

## Signing key

Releases are signed with an RSA key. The public key is in `assets/release-key.pem`; the private key is the
`RELEASE_SIGNING_KEY` Actions secret. To replace the pair, on a computer:

```sh
openssl genrsa -out mzd-release-private.pem 3072
openssl rsa -in mzd-release-private.pem -pubout -out usb/tweaks/update-installer/assets/release-key.pem
```

1. Store the private key as the `RELEASE_SIGNING_KEY` Actions secret (`gh secret set RELEASE_SIGNING_KEY < mzd-release-private.pem`)
   and keep an offline backup. Never commit it.
2. Commit `release-key.pem`.

`publish-release.yml` then uploads `mzd-v74-tweaks-<tag>.zip.sig` next to the ZIP, except for prereleases. A release
that contains the public key fails without the secret. A tag without the public key is published unsigned. A car can only update to
releases signed with the key on its USB drive, so a lost or replaced key means one update on a computer.

## Try it from a fork

The release workflows do not run in forks. Put a build with this tweak on the USB drive
and add the fork as a source with your own public key (see the [tweak README](../usb/tweaks/update-installer/README.md#other-repositories)).
Raise `usb/VERSION`, commit it and publish that version by hand:

```sh
sh build/release-zip.sh dist/mzd-v74-tweaks-X.Y.Z.zip
RELEASE_SIGNING_KEY=$(cat mzd-release-private.pem) sh build/release-sign.sh dist/mzd-v74-tweaks-X.Y.Z.zip <public-key.pem>
gh release create X.Y.Z dist/mzd-v74-tweaks-X.Y.Z.zip dist/mzd-v74-tweaks-X.Y.Z.zip.sig --repo <owner>/mzd-v74-tweaks
```

## Not verified in a vehicle

A signed release, choosing a specific release or a branch, **Cancel**, and a power cut during the swap.

Verified on firmware 74.00.324 (2026-12-31): download from an unsigned repository, apply and relaunch, see the
[test run](test-runs/2026-12-31-update-mzd-installer.md). `fetch.sh` was simplified after it.
