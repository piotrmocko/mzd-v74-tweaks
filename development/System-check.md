# Startup system check

`installer.sh system-check` (`usb/lib/system-check.sh`) is a read-only check run by the
launcher after every status scan. It tells the user, before anything is installed, when
the CMU needs **Restore System** first, and offers **Update All Tweaks** when installed
tweaks have a newer version on the USB drive. It never writes, mounts,
starts workers or calls D-Bus; the cost is one `md5sum` batch, one `awk` pass over the
SM configs and plain path tests. The Lua transport treats it as a read-only request.

## Output

Tab-separated data lines, never sourced or evaluated:

```text
mode<TAB>clean|legacy_mzd|post_reflash|reinstall_unfinished|tweak_updates|gui_update|aio_installed|upstream_or_modified
block_installs<TAB>true|false
action<TAB>update-all|restore-system:gui|restore-system:tweaks|restore-system:all|none<TAB>guidance
firmware<TAB>full-version          (optional, when readable from /jci/version.ini)
finding<TAB>tag<TAB>message        (0 to 16 lines)
```

## Modes (first match wins)

| Mode | Found | Blocks installs | Action |
| --- | --- | --- | --- |
| `legacy_mzd` | Files of an older MZD Tweaks version in old locations: `/tmp/mnt/resources/mzd-tweaks`, or `mzd-gui-modules`, `mzd-gui-runtime`, `mzd-gui-registry.js`, `mzd-gui-services.tsv` in `/tmp/mnt/data/integration`, unless saved installations own them (see [Files of saved installations](#files-of-saved-installations) and `gui_update`) | yes | `restore-system:tweaks`, `restore-system:all` or `none` (below) |
| `post_reflash` | An `installed` package whose `patch` target matches the original saved in `package/originals/records.tsv` again, or whose created file is gone | yes | `restore-system:tweaks` |
| `reinstall_unfinished` | The mark `update-all.id` of this car matches a list in `exports/update-all/pending/` on the USB drive: Update All Tweaks was interrupted during a [reinstall](../usb/tweaks/update-all/README.md). The findings name the tweaks that are not installed at the moment | no | `update-all` |
| `tweak_updates` | A complete installation has a newer version on the USB drive that supports the detected firmware. The findings list the versions. Update All also reinstalls tweaks for a newer GUI API, so this wins over `gui_update`; the guidance then names Restore System as the fallback for tweaks it skips | no | `update-all` |
| `gui_update` | Update All has nothing to update, and the GUI provider or a saved GUI tweak has a lower `api=` than the highest `gui_api` on the USB (at least 6). Also covers the 2.0.0 layout (GUI API 5) when the only legacy items left are in `/tmp/mnt/data/integration`, the provider is below level 6, at least one saved GUI tweak is below level 6, and every `mzd-gui-modules/<id>` folder belongs to such a saved tweak: their saved uninstallers remove exactly these files | no | `restore-system:gui` |
| `aio_installed` | No saved package or provider, and MZD-AIO apps, userjs files, `/tmp/mnt/resources/aio`, CASDK or AIO lines in `stage_wifi.sh` | no | `none` |
| `upstream_or_modified` | No saved package or provider, and a foreign `LD_PRELOAD` library in `sm.conf` / `sm_WCP.conf` or a key stock file that differs from `oem-catalog.tsv` for the detected firmware (wording distinguishes confirmed foreign shims from catalog hash mismatches that may come from an unrecognized regional variant) | no | `restore-system:all` when a backup (`.org`, `.orig`, `.bak`, `.fuelend-orig`, `.bak_precphud`) exists, otherwise `none` |
| `clean` | Nothing of the above | no | `none` |

Other mods are inspected only before the first MZD Tweak is installed; afterwards each
tweak's own preflight reports its conflicts. A GUI API difference does not block: other
tweaks still install, and a GUI install already names what to uninstall
(`usb/lib/gui-services.sh`). The stock-file comparison is skipped when the firmware
version or the Restore System catalog is not available.

### Files of saved installations

SSH Access and Touchscreen While Driving 1.0.0 (MZD Tweaks 2.0.0) keep their files in
`/tmp/mnt/resources/mzd-tweaks`. The folder is not a legacy finding when every file and
folder in it is a `create` path in `paths.tsv` of an installation whose quick status is
`installed`. **Update** (also from Update All Tweaks) then removes it with the saved
uninstaller and installs the new version with the saved settings. Anything else in the
folder, a link, or an incomplete installation still blocks.

The last of these uninstallers normally removes the empty folder too. If an empty folder
is left anyway, it is ignored: nothing can start from it.

Restore System removes legacy files only while `sm.conf`, `sm_WCP.conf`, `stage_wifi.sh`
and `start_normal_mode.sh` match the catalog. For `legacy_mzd` the check compares each
existing catalogued gate file and its backups (`.org`, `.orig`, and for the SM configs
also `.bak`, `.fuelend-orig`, `.bak_precphud`) with `oem-catalog.tsv` in one `md5sum`
batch. A missing gate file counts as changed. The result is:

- `restore-system:tweaks` when the file matches, or its `.org` matches and scope `tweaks`
  looks for that `.org` (`mzd_check_tweaks_finds`, following `mzd_restore_run`): a saved
  package patches the file, the pending restore journal lists it, an SM config still loads an
  MZD Tweaks library, or a boot script has an MZD Tweaks block and no MZD-AIO line.
- `restore-system:all` when only another backup matches, or a `.org` that scope `tweaks`
  would not find.
- `none` with a `legacy` finding per file when nothing matches, because a rerun could not
  remove the legacy files.

Installs stay blocked. `tests/contract/test_restore.py` follows the recommended action end to
end for these cases.

## Enforcement and UI

- `installer.sh action ID install|update` of a non-command tweak runs
  `mzd_system_check_allows_install` first and refuses with the guidance while
  `block_installs` is true, so direct CLI calls follow the same rule as the launcher.
- The launcher shows a **System check** dialog after the Welcome screen, once per mode
  per session. For `tweak_updates` its title is **Updates available**. **Go to Update All**
  or **Go to Restore** opens the tool on the Tools tab, Restore System with the suggested
  `scope` preselected; nothing starts by itself. **Continue** closes the dialog. A
  tool missing from the USB leaves only **Continue**.
- While installs are blocked, a detail view shows `Cannot install: <guidance>` and keeps
  Install and Update disabled. Refresh, or the status refresh after a `refresh_all`
  tool such as Restore System, runs the check again and lifts the block once clean.
- An invalid or failed response is ignored: no dialog and no block.

## Evidence

`tests/contract/test_update_all.py` (`prompt`: the offered action really clears the finding),
`tests/contract/test_system_check.py` (every mode, the install guard and a read-only
snapshot, also under the CMU-like BusyBox) and `tests/installer/test-ui.cjs` (dialog
order, Back, shortcut scope, block and invalid responses). Isolated tests only; vehicle
confirmation is pending.
