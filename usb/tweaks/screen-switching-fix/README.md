# Screen Switching Fix

Prevents rare stuck, late or outdated screens on firmware 74.00.324. **Experimental**: tested with replayed messages, not yet in a car, so it may make no visible difference.

## Features

- **No lost screen messages**: The stock interface can hold back or drop messages about screen and app changes when they arrive in an unusual order. This tweak shows each change as soon as it arrives.
- **Fewer errors in the log**: Removes the repeated `this._isStack is not a function` error.

## Compatibility

- Firmware 74.00.324 only. Mazda changed this part of the interface in 74.00.331, so later firmware does not need the tweak.
- It does not fix a black or flickering aftermarket display. See **LVDS Handshake Fix** for those.

## Installer logs

Installer logs and action reports are saved on the USB drive under `reports/screen-switching-fix/`.

## Credits and license

- Author: `@piotrmocko`
- License: [CC BY-NC-SA 4.0](../../../LICENSE) (non-commercial use only).
