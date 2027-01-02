# Contributing

All commands and paths below are relative to the repository root.

Target branch: `development`. The `usb/` directory contains the runnable USB package. Copy its contents to the USB root.
Keep changes scoped to a tweak or a separately explained infrastructure change.
Do not introduce a second legacy launcher or generated runtime tree.

1. Read [the worker contract](Worker-contract.md) and the [lessons from reviews](Review-lessons.md).
2. Copy `development/examples/patch/` or `development/examples/hello/` into `usb/tweaks/<id>/`.
   For a lazy-loaded GUI view, use [the Hello World GUI example](examples/gui-hello-world/)
   and read [Shared GUI extensions](Gui-extensions.md). Menu paths, including nested paths,
   use the same shared lifecycle for all views.
3. Supply an English manifest, README, entrypoint and assets. For mutable app data,
   use [the config example](examples/config-data/README.md) and declare
   `config.<name>.path` directly in the manifest. Compress and quantize image assets
   (PNGs) to conserve CMU storage and texture memory (e.g. using [Reduce PNG File Size Online](https://compresspng.com/)
   or `pngquant` in the terminal; see [Asset optimization](Gui-extensions.md#asset-optimization-and-image-compression)
   and [Menu styling](Gui-extensions.md#styling-custom-native-menus-mzd-custom-menu)).
4. Declare firmware, dependencies, conflicts, lock group and reboot needs.
   Put these settings only in manifest.conf; the shared reader configures run.sh.
5. Implement and test any hardware or component checks. With the shared runtime,
   define `mzd_check_prerequisites()` and emit a reason on stderr before returning
   failure. The status helper maps unmet prerequisites to unavailable/broken.
6. Register fixture cases for the new tweak in `tests/contract/test_workers.py`.
   Include installed, uninstalled, unavailable, broken, inspection failure,
   dependency/conflict handling and preservation of unrelated edits where applicable.
   For a tweak with `reset.sh`, also run Restore System with the tweak installed and
   not installed, each with a changed and a deleted target, with and without a
   verified backup (see [When a hook may refuse](Worker-contract.md#when-a-hook-may-refuse)).
   For a change to the manifest format, the saved package format or the shared GUI code, also write an
   [upgrade test](Testing.md#upgrade-tests).
   Declare additional touched/created paths in managed-paths.tsv for package
   ownership checks. List created containers if uninstall removes them. Use the
   shared package controller; do not bypass it with MZD_WORKER_DIRECT in normal use.
7. Run `python tools/validate.py` and `python tests/contract/test_workers.py`.
   Also run `python tests/contract/test_packages.py` for lifecycle/helper changes.
   Run `python tests/contract/test_recovery.py` for single-file recovery changes.
   Run `node tests/installer/test-ui.cjs` and the transport test for UI changes.
   CI additionally runs ShellCheck, and the worker tests on a CMU-like BusyBox 1.19.2
   (see [Testing](Testing.md#tests-in-ci)).
8. Record real vehicle results under `development/test-runs/` using its template. Include
   firmware, commit, actions, expected/actual results and limits. Never commit
   keys, raw dumps or personal logs.

Runtime shell is POSIX sh and must work with the [CMU BusyBox 1.19.2](CMU-BusyBox.md)
and [CMU BusyBox applet reference](CMU-BusyBox-reference.md).
`grep` has no `-x` and `patch` has no `--dry-run`. 
There are no checksum sidecars for project files. Keep `oem_backup_md5` in the
manifest: it identifies the original vehicle backup, not the current patched file.
Read [the manifest format](Manifest-format.md) before adding settings.

PR checks validate metadata and the contract, exercise sandboxed real entrypoints,
and test UI processing. A green check does not prove arbitrary shell code safe
or replace code review and a vehicle test. New behavior needs relevant tests,
not merely a manifest that advertises it. Configure `Validate tweaks / contract`
and `Validate tweaks / workers` (which needs `Validate tweaks / busybox`) as required
checks in repository branch protection if merges must be blocked.

The installer release version is maintained in `usb/VERSION` as `major.minor.patch`.
It is independent of tweak versions and appears in the footer, launcher logs and
action reports. Update this file when preparing an installer release; no build is needed.

## Releases

Before a release, check for new CA certificates and update them if needed (see
[Update MZD Installer](../usb/tweaks/update-installer/README.md#building-and-updating-curl)). After a release that changed
`usb/lib/manifest.sh`, add its copy to the [upgrade tests](Testing.md#upgrade-tests).

1. Bump `usb/VERSION` to `X.Y.Z` through `development`, merge it into `main` and
   tag the resulting `main` commit `<tag>`: `X.Y.Z`, or `X.Y.Z-suffix` for a
   prerelease (only the `X.Y.Z` part is compared with `usb/VERSION`). Commits
   from before this process cannot be released: the tagged commit supplies
   `release.yml`, the checks, the prompt and the build scripts, and `main`
   supplies `publish-release.yml` and the scripts that run with a write token.
2. Pushing the tag runs the Prepare release workflow (`release.yml`). It validates
   the tag, runs the `Validate tweaks` checks on that commit, drafts Copilot-refined
   release notes with contributor groups and opens a pull request that adds them as
   `releases/<tag>.md`. Nothing is published yet.
3. Review and edit that file in the pull request. Keep its first line, a hidden
   `<!-- release: <tag> <commit> -->` marker that ties the notes to the tagged
   commit; publishing fails without it, and it is not part of the published notes.
4. Merge the pull request to publish the GitHub release with the ZIP of `usb/`
   (`publish-release.yml`), or close it to cancel the release.

To prepare a release again (after closing its pull request, which deletes the
branch, or after a failed Prepare release run), run Prepare release from the tag:
choose the tag under "Use workflow from", or run
`gh workflow run release.yml --ref <tag>`. Pushing a tag that GitHub already has
at the same commit starts nothing. If publishing fails after the merge, fix the
cause (notes through a pull request to `main`) and run
`gh workflow run publish-release.yml --ref main -f tag=<tag>`. Do not move a tag
after its notes were prepared: publishing would refuse the new, unchecked commit.
The workflow errors say what blocks a new attempt and how to clear it.

The workflows need "Allow GitHub Actions to create and approve pull requests" and,
when a release has new commits, the `COPILOT_GITHUB_TOKEN` Actions secret (a token
with Copilot access). No workflow checks the release pull request (pull requests
opened by Actions start no workflows, and `Validate tweaks` runs on pull requests
to `development` only), so required checks on `main` would block it; Prepare
release already checked the tagged commit.

Prepare release and Publish release run only in `piotrmocko/mzd-v74-tweaks`; in
forks their jobs are skipped, so a fork never prepares or publishes a release or
receives the Copilot token. The other workflows also run in forks.
In-car updates need signed releases; see
[Installer updates](Installer-updates.md#signing-key).
`releases/1.0.0.md` and `releases/1.0.1.md` are copies of releases published
before this process, in their original format.
