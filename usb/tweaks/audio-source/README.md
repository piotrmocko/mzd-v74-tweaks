# Audio source at startup

Chooses what plays after the car starts. The setting is in the car under **Settings > Sound**, at the end of the list, and is saved to `/tmp/mnt/data_persist/mzd-tweaks/data/audio-source/settings.js`. No stock Mazda file is changed.

## Choices

- **Default**: The factory behaviour. The last source continues, and the radio plays when that source does not come back.
- **AUX**: Selects the AUX input once after each start, when it is available within half a minute and no other source was selected in the Entertainment menu, for example for an aftermarket unit that sends its audio through AUX.
- **Mute FM/AM radio**: Keeps the radio silent, also when the system starts it because the last source did not reconnect. FM and AM can still be selected, but stay silent until another choice is made. Other sources, calls and spoken directions play as usual.

The choices can be selected as soon as the tweak's service runs, up to a minute after a cold start. *AUX* applies from the next start, *Mute FM/AM radio* at once.

## Known limits

- After a call, a message read out by CarPlay or a failed reconnect the radio can be heard for a moment, because the system removes the mute when it goes on with the radio.
- If the Sound tab of a firmware is not the expected one, the setting is under **Applications > Audio source at startup** instead.

## Installer logs

Installer logs and action reports are saved on the USB drive under `reports/audio-source/`.

## Credits and license

- Author: `@MarkGreene`
- License: [CC BY-NC-SA 4.0](../../../LICENSE) (non-commercial use only).
