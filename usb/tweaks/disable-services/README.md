# Disable Services

Stops the selected services from starting.

## Why disable services

The CMU starts every service at boot, whether you use it or not. Some serve features you may never use, and some
keep running even when the car has no hardware for them. Each one takes memory. Disabling the ones you do not
need frees it and removes dead entries from the Entertainment menu.

- **Aha**: internet radio played through a phone app. The online service is no longer available, so Aha cannot
  play anything.
- **Pandora**: internet radio played through a phone app, available only in some countries. Outside them the menu
  entry is hidden, but the services still start.
- **Stitcher**: podcasts played through a phone app. The online service is no longer available, but its menu entry
  is still shown. That is why this setting is on by default.
- **DVD**: DVD playback through a separate DVD player unit. Most cars have no such unit, but the service starts on
  every car.
- **TV**: TV playback through a separate TV tuner unit. Most cars have no such unit, but the service starts on every
  car.
- **DAB**: digital radio (DAB and DAB+) through a DAB tuner in the radio tuner unit. Without that tuner the DAB entry
  is never shown in Entertainment, but the service starts on every car. With the tuner, disabling it removes DAB
  radio, its station list, DAB favourites, DAB traffic announcements and the DAB settings.

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| **Disable Aha** | Off | Stops the Aha service and hides Aha Radio. |
| **Disable Pandora** | Off | Stops the Pandora services and hides Pandora. |
| **Disable Stitcher** | On | Stops the Stitcher services and hides Stitcher. |
| **Disable DVD** | Off | Stops the DVD player service and hides it in Entertainment. With a DVD player unit fitted, DVD playback stops. |
| **Disable TV** | Off | Stops the TV tuner service and hides it in Entertainment. With a TV tuner unit fitted, TV playback stops. |
| **Disable DAB** | Off | Stops the DAB radio service and hides it in Entertainment. With a DAB tuner fitted, DAB radio stops. |

Choose at least one service to disable; otherwise installation is refused with a message and nothing is written.

When both Aha and Stitcher are disabled, the helper service they share is stopped too.

The change takes effect after the CMU restarts. The choice is fixed after installation (the installed settings
cannot be edited). To change it, uninstall and install again, then restart the CMU.

## Updating

When a newer version of this tweak is on the USB drive, **Update** removes the installed version with its saved
settings, then installs the new one. Your choices are kept; a setting that is new in that version takes its
default from the table above. To choose it yourself, uninstall and install instead of updating.

If the new version cannot be installed (for example, another tool changed a service line it needs), the update
stops after the removal: the tweak is uninstalled and the services start again after the CMU restarts. Fix the
reason shown in the message, then install again.

## What it changes

The tweak edits these factory files in one step:

- `/jci/sm/sm.conf` and `/jci/sm/sm_WCP.conf` (the service start lists; the second one is used on boards with
  wireless CarPlay hardware): `autorun="yes"` becomes `autorun="no"` on the start line of each chosen service.
  With Aha, the start steps `stage_wifi`, `stage_vr` and `stage_gap2` depend on `stage_ir` instead of the
  Aha service. With Aha and Stitcher, `offboard_service` is stopped too.
- `/jci/gui/apps/system/js/systemApp.js`: one line of the Entertainment list filter skips the chosen rows.

Before anything is written, the installer checks the edited files. In the service start lists, each service in the table above
must be found once in its factory state, no service that starts may be left waiting for one that does not, and each
file must be valid XML before and after the edit. In `systemApp.js`, only the filter line may change. If a check fails, nothing is written.

## Supported firmware and installation blockers

- **Supported**: 74.00.324 EU, 74.00.324 NA, 74.00.324 ADR, 74.00.331 ADR, 74.00.332 ADR and 74.00.333 ADR. Other firmware
  versions are not offered.
- **Region**: not supported on **JP** region firmware: its service lists differ (no Pandora and DAB services; a different
  `stage_vr` line). On JP firmware the installation is refused; Restore System does not change that. More research is required; contributions are welcome.
- **Refused if** one of these files is missing or is not a stock file (another tool changed it, or the
  firmware is JP). If another tool changed it, uninstall that tool with its original installer, or run
  **Tools > Restore System** with **Everything, including other mods** first.
- **Refused if** the chosen edit would leave a service waiting for one that does not start (for example when
  another tool already stopped `stage_ir`); the message names both services.
- Other tweaks that edit the service start lists can be installed before or after this one.

## Uninstall and recovery

- **Uninstall** restores these files exactly as they were before this tweak; edits of other tweaks are kept.
  Restart the CMU afterwards.
- **Tools > Restore System** with **All MZD Tweaks** or **Everything, including other mods** restores these files
  from the verified backups.
- After a firmware reinstall, the startup system check asks you to run Restore System with **All MZD Tweaks**.
- Never unplug the USB drive or switch the car off while the installer writes. If an interrupted write left a
  truncated backup (`<file>.org`), the installer refuses until that backup is removed by hand (for example
  over SSH).
- If functions are missing after a restart (for example no Wi-Fi or voice control) but the screen and USB work,
  uninstall the tweak or run Restore System.

Status: checked on test copies of the firmware files.

## Installer logs

Installer logs and action reports are saved on the USB drive under `reports/disable-services/`.

## Credits and license

- Author: `@ScorpAL`
- License: [CC BY-NC-SA 4.0](../../../LICENSE) (non-commercial use only).
