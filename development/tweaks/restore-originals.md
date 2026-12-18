# Restore originals

System command for firmware 74.00.324. This is an explicit reset of file backups,
`LD_PRELOAD` shim directories referenced by restored service-manager configs, and
registered managed payloads, not a factory reset or a migration engine.
The launcher requires a second confirmation before Run. Direct shell invocation
`sh run.sh run` is the explicit request; `status` is read-only and reports readiness.

## Scope, precedence, and ordering

1. Acquire the restore lock and all registered target locks. Check reset hooks.
2. Load the OEM catalog from tweak manifests (`manifest.conf`, `components.tsv`,
   `assets/animations.tsv`, `assets/camera-images.tsv`) and
   `usb/tweaks/restore-originals/assets/oem-catalog.tsv` (for verified 74.00.324
   stock targets not owned by a dedicated tweak, excluding region-specific NNG files).
3. Discover backups on root and internally mounted Linux block filesystems (never USB,
   navigation FAT filesystems, RAM or pseudo filesystems):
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
   For catalogued targets, the highest-priority backup matching the OEM hash is chosen.
4. Reject links/non-files, mismatched OEM backups, or differing uncatalogued backups
   before making any internal changes.
5. Before restoring `sm.conf` / `sm_WCP.conf`, extract active (non-comment) `LD_PRELOAD`
   entries via `usb/lib/restore-preload.awk` and resolve canonical parent directories
   subject to safety guardrails (internal mount, non-mount-point, non-protected OS/CMU/
   `mzd-tweaks` shared directories).
6. Check USB space, then archive current contents, primary and sibling backups under
   `reports/restore-originals/run-<timestamp>-<unique>/files/<index>/`, and safe shim
   directories under `reports/restore-originals/run-<timestamp>-<unique>/shims/<n>/`.
7. Run each registered reset hook's prepare phase to archive and stop managed
   services. No arbitrary uninstaller or on-device unknown code is executed.
8. Restore whole files by verified same-directory rename, preserving current
   metadata (or backup metadata when the target was missing). Verify the entire
   batch. Until this point, failures roll file changes back where verifiable.
9. Run reset hooks' finish phase and forget restored package receipts.
10. Re-check all `sm.conf` / `sm_WCP.conf` files in restored SM directories; for each
    safe shim directory no longer referenced by any SM config, delete the directory
    (and prune orphaned `config-owners/*.tsv` records whose paths resided wholly inside it).
11. Only after successful restoration, hook cleanup, and shim cleanup, delete internal
    primary and sibling backup files whose contents still match the archive.
12. Restore watchdog/mount state, present the report, and refresh every tweak's
    status after OK. Restart the CMU manually after closing the launcher.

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
`sm.conf` / `sm_WCP.conf` files; other extras require a reviewed reset hook.

## Evidence

See `tests/contract/test_restore.py` and `development/test-runs/2026-10-25-restore-originals.md`.
Tests use synthetic files and fake system commands. Vehicle confirmation is pending.
