# Aftermarket Screen Flicker Fix

For cars with an **aftermarket (non-Mazda) screen only**. Do not install it with the original screen.

The CMU expects the screen to answer when it is switched on, dimmed or put to sleep. Many aftermarket screens answer wrongly or not at all. The CMU then keeps retrying, which causes:

- picture flicker after leaving an aftermarket 360 camera view
- a startup animation that stays for about 2 minutes
- a shutdown that takes about 15 seconds longer, without the Ending Screen
- a delay of about 10 seconds before standby

The tweak id is still `lvds-handshake-fix`; before version 1.2.0 the tweak was called LVDS Handshake Fix.

## How it works

A small library is loaded into the CMU's system service. The stock files `svcjciblmsystem.so` and `lvds_service` are not changed.

- **Failed answers count as success from the first one.** `NormalModeResp`, `ExtendModeResp` and `SleepModeResp` with status `0` are passed on as `1`. `lvds_service` has already tried 3 times by then. Any other status passes through unchanged.
- **HDCP on the screen link is off from startup.** HDCP is copy protection that these screens do not support. The stock software turns it on when the 360 camera gives the screen back, fails, and restarts the video link, which is the flicker. The tweak sets `lvds_hdcp_mode` to `disable` when the service starts, checks it before every `LVDS_SetNormalMode` request and after every failed `NormalModeResp`, and sends `LVDS_SetHdcpMode(0)`. It does not wait for an answer from the screen. The setting is changed in RAM only, so it is gone after uninstalling and restarting.
- **The line diagnostics pin is released.** GPIO 130 is set back to `0` if `lvds_service` left it high after an interruption of 5 seconds or more.

Up to version 1.1.0 the tweak turned HDCP off only after 4 failed answers. If the camera was used right after starting the car, the screen could flicker before that.

## Diagnostics

- **CMU running logs**: messages start with `lvds-handshake-fix:` in `/var/log/running_log/`. Export them with Log Collector.
- **Installer logs**: saved on the USB drive under `reports/lvds-handshake-fix/`.

## Credits and license

- Author: `@piotrmocko`
- License: [CC BY-NC-SA 4.0](../../../LICENSE) (non-commercial use only).
