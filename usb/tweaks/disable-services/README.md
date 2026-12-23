# Disable Services

Stops the selected services from starting. Further services will be added in future versions of this tweak.

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| **Disable Aha** | Off | Stops the Aha service and hides Aha Radio. The Wi-Fi, voice and vehicle-data start steps that waited for Aha now wait for the internet radio stage instead. |
| **Disable Pandora** | Off | Stops the Pandora services and hides Pandora. |
| **Disable Stitcher** | On | Stops the Stitcher services and hides Stitcher. |

Choose at least one service to disable; otherwise installation is refused with a message and nothing is written.

When both Aha and Stitcher are disabled, their shared offboard service (`offboard_service`) is stopped too.

The choice is fixed after installation (**INSTALLED SETTINGS** are read-only). To change it, uninstall and install
again. Restart the CMU afterwards.

## What it changes

One transaction on these factory files:

- `/jci/sm/sm.conf` and `/jci/sm/sm_WCP.conf` (the service start lists; the second one is used on boards with
  wireless CarPlay hardware): `autorun="yes"` becomes `autorun="no"` on the start line of each chosen service.
  With Aha, the start steps `stage_wifi`, `stage_vr` and `stage_gap2` depend on `stage_ir` instead of the
  Aha service, in the same write.
- `/jci/gui/apps/system/js/systemApp.js`: one line of the Entertainment list filter skips the chosen rows.

Before anything is written, the installer checks the prepared edit:

- service start lists: each chosen service is in a known edit state, no service that starts is left waiting for one
  that does not, every service the edit names exists exactly once, autorun values and comments are valid, and both
  files are well-formed XML (the firmware's `xmllint`);
- `systemApp.js`: exactly the filter line changes, and the result has the chosen rows.

## Supported firmware and installation blockers

- **Supported**: 74.00.324 EU, 74.00.324 NA, 74.00.331 ADR and 74.00.333 ADR. Other versions and flavours are
  refused before anything is written.
- **Region**: Not supported on **JP** region firmware: its service lists differ (no Pandora services; a different `stage_vr`
  line). More research is required; contributions are welcome.
- **Refused if** one of these files is missing, or was changed by another tool without the installer's own
  backup. Uninstall that tool with its original installer, or run **Restore System** with **Everything,
  including other mods**, first.
- **Refused if** the chosen edit would leave a service waiting for one that does not start (for example when
  another tool already stopped `stage_ir`); the message names both services.
- Other tweaks that edit the service start lists can be installed before or after this one.

## Uninstall and recovery

- **Uninstall** restores these files exactly as they were before this tweak; edits of other tweaks are kept.
  Restart the CMU afterwards.
- **Restore System** with **All MZD Tweaks** or **Everything, including other mods** restores these files from the verified
  backups.
- After a firmware reinstall, the startup system check asks you to run Restore System with **All MZD Tweaks**.
- Never unplug the USB drive or switch the car off while the installer writes. If an interrupted write left a
  truncated backup (`<file>.org`), the installer refuses until that backup is removed by hand.
- If functions are missing after a restart (for example no Wi-Fi or voice control) but the screen and USB work,
  uninstall the tweak or run Restore System.

Status: checked on test copies of the firmware files; vehicle test pending.

## Installer logs

Installer logs and action reports are saved on the USB drive under `reports/disable-services/`.

## Credits and license

- Author: `@ScorpAL`
- License: [CC BY-NC-SA 4.0](../../../LICENSE) (non-commercial use only).
