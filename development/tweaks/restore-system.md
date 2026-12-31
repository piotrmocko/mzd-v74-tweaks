# Restore System

System command for firmware 74.00.324, 74.00.331, 74.00.332 and 74.00.333 (formerly Restore originals).
It is an explicit reset of file backups, `LD_PRELOAD` shim directories referenced
by restored service-manager configs, registered managed payloads and verified
leftovers, not a factory reset or a migration engine. It replaces a separate
"uninstall all tweaks" tool and the developer cleanup script for firmware reflashes.
The launcher requires a second confirmation before Run; it repeats the selected
scope. Direct shell invocation `sh run.sh run [scope=gui|tweaks|all]` is the
explicit request; `status` is read-only and reports readiness.

The startup [system check](../System-check.md) opens this tool with a suggested scope:
`gui` after a GUI API change, `tweaks` for an old layout or a firmware reflash, and
`all` for other mods.

## Scopes

The `scope` choice setting selects what is removed. The default is `tweaks`.

| Value | Label | Behavior |
| --- | --- | --- |
| `gui` | Apps and menus only | Runs the saved uninstaller (`installer.sh action ID uninstall`) of every saved package with `type=gui-extension` or `gui_api`, dependents first (`mzd_package_removal_order`). A normal uninstall keeps other tweaks' changes in shared files such as `sm.conf` and `stage_wifi.sh`, which a whole-file restore cannot. Packages declaring `config.*` are uninstalled with `--preserve-config`, so their declared data and settings stay for a reinstall. A GUI service package without declared config has its `gui-data/<id>` archived first (USB space checked, verified, synced) under `gui-data/<id>/` of the report. It stops at the first failure and names the packages already removed. Afterwards, a GUI provider that no saved package uses any more (an orphaned older provider) is removed by the archive-first, transactional `mzd_restore_cleanup_orphan_gui`. A provider below GUI API 6 (the MZD Tweaks 2.0.0 layout) is handled with its own paths: `mzd-gui-modules`, `mzd-gui-runtime`, `mzd-gui-registry.js` and `mzd-gui-services.tsv` in `/tmp/mnt/data/integration`, and the `stage_wifi.sh` line that starts `/data/integration/mzd-gui-runtime/service/supervisor.sh`. This also works after a Factory Reset has wiped those files while `stage_wifi.sh` kept the line; `/data/integration` itself stays. A corrupt provider or an unregistered module entry fails with exit 1 and nothing of it is deleted. The GUI API level message and the `gui_update` system check (`Tools > Restore System with "Apps and menus only"`) point to this scope. |
| `tweaks` | All MZD Tweaks | The reset below, limited to MZD Tweaks: only reset hooks of saved packages run, and only the `.org` backups of files listed as `patch` in saved packages' `paths.tsv` are restored. Other installers' backups (`.orig`, `.bak`, `.fuelend-orig`, `.bak_precphud`, uncatalogued `.org`) and upstream folders are left alone. If a restored `sm.conf` / `sm_WCP.conf` loads an `LD_PRELOAD` library outside `mzd-tweaks`, it refuses before any change and points to scope `all`. |
| `all` | Everything, including other mods | The full reset below, including reset hooks of tweaks that are only on the USB, every discovered backup and known upstream folders after a reflash. |

Scopes `tweaks` and `all` restore whole files, so other edits to a restored file are reset too.

## Reset order (scopes `tweaks` and `all`)

1. Acquire the restore lock and all registered target locks. Check reset hooks.
2. Load the OEM catalog from tweak manifests (`manifest.conf`, `components.tsv`,
   `assets/animations.tsv`, `assets/camera-images.tsv`) and
   `usb/tweaks/restore-system/assets/oem-catalog.tsv` (for verified 74.00.324,
   74.00.331, 74.00.332 and 74.00.333 stock targets not owned by a dedicated tweak, excluding
   region-specific NNG files).
3. Discover backups on root and internally mounted Linux block filesystems (never USB,
   navigation FAT filesystems, RAM or pseudo filesystems). Scope `tweaks` probes only
   `<target>.org` of files saved packages patch. Scope `all` scans:
   - `.org` and `.orig`: scanned on internal mounts; uncatalogued targets are restored
     as saved with a warning.
   - `.bak`: catalog-only and scoped to CarPlay Wireless upstream targets
     (`/jci/scripts/get_board_type.sh`, `/usr/bin/autostart`, `/jci/sm/sm.conf`,
     `/jci/sm/sm_WCP.conf`).
   - `.fuelend-orig`: catalog-only and scoped to `/jci/gui/apps/ecoenergy/controls/FuelConsumption/js/FuelConsumptionCtrl.js`,
     `/jci/gui/apps/ecoenergy/js/ecoenergyApp.js`, `/jci/sm/sm.conf`, `/jci/sm/sm_WCP.conf`.
   - `.bak_precphud`: catalog-only and scoped to `/jci/sm/sm.conf`, `/jci/sm/sm_WCP.conf`,
     and `/etc/devmgr_config_master.xml` (lowest priority).
   Priority when multiple backups exist for the same canonical target is:
   `.org` > `.orig` > `.bak` > `.fuelend-orig` > `.bak_precphud`.
   Both scopes also probe `<target>.org` for every `target` row of the pending-cleanup
   journal (below).
   For catalogued targets, the highest-priority backup matching the OEM hash is chosen.
4. Reject links/non-files, mismatched OEM backups, or differing uncatalogued backups
   before making any internal changes.
5. Before restoring `sm.conf` / `sm_WCP.conf`, extract active (non-comment) `LD_PRELOAD`
   entries via `usb/lib/restore-preload.awk` and resolve canonical parent directories
   subject to safety guardrails (internal mount, non-mount-point, non-protected OS/CMU/
   `mzd-tweaks` shared directories). Scope `tweaks` refuses here on a foreign library.
6. List leftover candidates (see below), check USB space for files, backups, shim
   directories and leftovers, then archive current contents, primary and sibling
   backups under `reports/restore-system/run-<timestamp>-<unique>/files/<index>/`, and
   safe shim directories under `reports/restore-system/run-<timestamp>-<unique>/shims/<n>/`.
7. Run each selected reset hook's prepare phase to archive and stop managed
   services. No arbitrary uninstaller or on-device unknown code is executed.
8. Restore whole files by verified same-directory rename, preserving current
   metadata (or backup metadata when the target was missing). Verify the entire
   batch. Until this point, failures roll file changes back where verifiable.
9. Run reset hooks' finish phase. Scope `tweaks` then writes the pending-cleanup journal
   (below), and restored package receipts are forgotten.
10. Re-check all `sm.conf` / `sm_WCP.conf` files in restored SM directories; for each
    safe shim directory no longer referenced by any SM config, delete the directory
    with all its files (and prune orphaned `config-owners/*.tsv` records whose paths
    resided wholly inside it). For an upstream installer this is its whole folder,
    for example `/data_persist/oem-aa-mod`.
11. Remove verified leftovers (below), each archived under `leftovers/<n>/` first.
    The archive is verified and flushed (`sync`) before the original is deleted: a
    `tar` archive (links or names with `:`) is listed, extracted to a private `/tmp`
    directory and compared entry by entry (names, link targets including broken links,
    directory types and file bytes, `mzd_restore_verify_tree`); a copy is compared with
    `diff -qr` or `cmp`. Any failure keeps the original.
12. Only after successful restoration, hook cleanup, shim and leftover cleanup, delete
    internal primary and sibling backup files whose contents still match the archive.
13. Settle the pending-cleanup journal (below). If a legacy item (`/tmp/mnt/resources/mzd-tweaks`
    or a GUI API 5 item in `/tmp/mnt/data/integration`) was kept, end with exit 1 and
    "Restore finished with incomplete legacy cleanup", naming the gate files that do not
    match the catalog. Restored files stay restored; their backups are already deleted.
14. Restore watchdog/mount state, present the report, and refresh every tweak's
    status after OK. Restart the CMU manually after closing the launcher.

## Pending-cleanup journal

Scope `tweaks` finds backups through the `paths.tsv` of saved packages, which are
forgotten before shim, leftover and backup cleanup finish. Right before forgetting them,
when backups or shim directories were selected, it writes
`/tmp/mnt/data_persist/mzd-tweaks/restore-pending.tsv` (`${MZD_PACKAGE_STORE%/*}`) by
`restore-pending.tsv.next`, `mv` and `sync`. If its folder is not on a scanned internal
mount, nothing could be written there, so the run fails before forgetting anything
("the pending restore journal could not be saved"). Rows are
`target<TAB>path` (restored from `path.org`) and `shim<TAB>dir`, merged with an existing
journal. Every run validates it first (regular file, only these kinds, absolute paths
without `..`) and refuses before any change when it is corrupt; its `target` rows are
probed in discovery and its existing, safe `shim` rows are added to the shim directories.
A resumed `shim` row also adds the folders of `sm.conf` and `sm_WCP.conf` to the
still-referenced check, even when this run restores no SM config.
It is never a leftover. It is settled only after the verified backups are deleted, so a
failure or power loss in between leaves it for a rerun. Settling keeps every row whose
cleanup is still pending: a `target` whose `.org` remains, or a `shim` folder that still
exists (protected, skipped, or still loaded by an SM config). If no rows are left, the
journal is deleted. Otherwise the success message says that some cleanup stays recorded for
the next run.

## Leftovers

Leftovers are removed only when no saved package remains, and each only if it is a
real file or folder on a scanned internal mount and not a mount point:

- **Upstream folders** (scope `all`): `oem-aa-mod`, `cp-hud-mod` and `fuel-ending` in
  `/tmp/mnt/data_persist`, found by name because a reflashed `sm.conf` references
  nothing. Only while `sm.conf` and `sm_WCP.conf` match their OEM hash, the folder is
  not referenced, and it holds a `libpatch-*.so` or `fuel_ending_mmui.so` file.
- **MZD Tweaks items** (scopes `tweaks` and `all`): orphaned entries of
  `/tmp/mnt/data_persist/mzd-tweaks` and of its `shims/` folder, the GUI API 5 items
  `mzd-gui-modules`, `mzd-gui-runtime`, `mzd-gui-registry.js`, `mzd-gui-services.tsv`
  in `/tmp/mnt/data/integration`, and the old `/tmp/mnt/resources/mzd-tweaks`. Only
  while `sm.conf`, `sm_WCP.conf`, `stage_wifi.sh` and `start_normal_mode.sh` match their
  OEM hash, so no boot file can still load or start them. The package store, `data/`,
  `gui-data/`, `config-owners/`, `restore-pending.tsv` and every path a config-owners
  record retains stay. A kept legacy item makes the run end as incomplete (step 13);
  the system check then recommends no rerun when a gate file has no catalogued backup.
- **Opera developer hook** `/tmp/mnt/data/integration/developer_mode_GuiConfig.js`:
  only when identical to `lib/gui-runtime/boot.js` or to the `boot.js` of an older GUI
  runtime (`MZD_RESTORE_GUI_HOOK_MD5`).

Running upstream processes (for example `aaw_listend`) are not stopped: Restore
requires a restart, and deleting a running program's file is harmless on Linux.

## Persistent extras and failures

Tweaks owning extra files declare `reset_entrypoint=reset.sh`. Restore discovers
these declarations from the manifests; there is no list of tweak IDs or
service-specific cleanup in the installer or restore engine.

Each hook validates ownership, archives its own payload, stops its own runtime
changes, and removes its own verified extras. Unknown symlinks and altered
executable supervisor scripts are refused; stray or altered non-symlink regular
files inside an owned tweak folder are archived verbatim to USB with a warning
before removal so they cannot block restoration of the rest of the CMU. Adding
another tweak requires its manifest and hook, without changing the installer. See
the reset-hook contract in `development/Worker-contract.md` and the individual
tweak's README for its specific cleanup behavior.

A filesystem rollback does not automatically restart stopped services. If a reset
fails, read the report; backups remain until the deletion phase. If cleanup
or deletion fails after file restoration has committed, restored files remain in
place and remaining backups allow another run. If rollback/system cleanup cannot
be verified, exit 2 blocks further launcher actions and says not to reboot.

Additional files created by unregistered third-party/old installers cannot be
inferred from backup names alone unless referenced via `LD_PRELOAD` in restored
`sm.conf` / `sm_WCP.conf` files or listed as a known upstream folder; other extras
require a reviewed reset hook.

## Evidence

See `tests/contract/test_restore.py` (scopes `tweaks` and `all`, upstream folders and
leftovers), `tests/contract/test_gui_extensions.py` (scope `gui`, including SSH
coexistence, kept app data and orphaned providers), `tests/contract/test_restore_locks.py`
(saved GUI API 5 startup hook) and `development/test-runs/2026-10-25-restore-originals.md`.
Tests use synthetic files and fake system commands. Vehicle confirmation is pending.
