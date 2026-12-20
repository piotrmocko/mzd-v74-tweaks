# Fuel Consumption Values

Redesigned **Fuel Consumption** and **i-stop / i-ELOOP** screens: a value on every point of both graphs, the **fuel used**, **distance**, **average** and **driving time since the engine start**, and the buttons on the driver's side.

## Features

- **Exact trip**: litres (US: gallons) and distance come from the car's own fuel and distance counters on the internal bus, from the engine start to the stop. i-stop does not start a new trip.
- **Readable graphs**: six 10-minute points for the current trip and six points between resets, with a value on every point and the average as a dashed line. Each 10-minute value is total fuel divided by total distance, so idling counts too.
- **Buttons on the driver's side**: Applications, Next screen, Reset and Settings in a column; the commander knob moves between them, the stock pop-up panel is not used. A horizontal swipe shows the next screen.
- **i-stop / i-ELOOP screen** (i-stop and i-ELOOP, i-stop only, i-ELOOP only, and cars with neither): the car in the middle of the free area, the stock i-stop pictures in a row centred on the Mazda logo (with their stock blue glow when they allow i-stop) and the average in the bottom corner next to the row; the stock "i-stop" title and state text are left out. With cylinder deactivation the stock cylinder picture is a small item on the bottom row (next to the i-stop icons or the i-ELOOP logo). Cars with neither feature nor cylinder deactivation have no Next screen button, as stock.
- **Engine values** on the i-stop / i-ELOOP screen: coolant temperature, accelerator pedal position and intake air temperature as three gauges (stock i-ELOOP blue) beside the buttons, read from the car's own data store (SMDB) every 2 seconds while the screen is open, no OBD adapter needed. The car and the tyre values move away from the buttons as far as the gauges need room; without values there are no gauges.
- **Reset confirmation** in the same look, on the stock reset.
- **Languages and units**: 41 languages; L/100 km, km/L, mpg (US) and mpg (UK) follow the Mazda settings.
- **Native integration**: no stock Mazda file is patched. Without counter signals the screen shows the stock values and no litres. Hybrid cars keep their stock screens.

## In-car settings

In the **Vehicle Monitor** (the stock Fuel Economy Monitor, renamed by this tweak in every language) open **Settings** (the gear button). Below the two stock rows:

- **Ending screen time**: 3 to 15 seconds (used by **Fuel Consumption Ending Screen**; a time set in **MZD Tweaks** wins when it is not the default 7 seconds).
- **Button side**: automatic (the driver's side), left or right.
- **Opening animation**: the lines are drawn when the screen opens.
- **Screens to page**: which of the three screens **Next** shows.

The tweak hides its own Applications entry; it comes back only if the screens cannot start. The settings are saved to `/tmp/mnt/data_persist/mzd-tweaks/data/fuel-consumption-values/settings.conf`.

The 12 V battery charge comes from the car's data store (`Battery_StateOfCharge`, as DriveDash) and shows next to the battery title ("Battery: 81 %"); without a reading the plain title. Tyre pressures (and temperatures) come from the Bluetooth OBD tweak's sensors 1–4 (`tyre_data=obd`, default; nothing shown without its readings). Settings > Tyre pressure: show or hide them, the target pressure (default 2.3 bar; orange when a tyre is more than 0.3 bar off, below or above), which sensor is on which wheel (by hand, or found by changing each tyre's pressure in turn: front left, rear left, rear right; the front right gets the sensor left over). A double tap on the tyre values asks for an early reading (dimmed until it comes, at most 15 s). `demo` (`tyre_data`, `battery_soc`) shows sample values for screen tests only.

## Updating from 1.x

Version 1.x was a patch of a stock file; 2.0 is a GUI extension. Uninstall **Fuel Consumption Values** 1.x (and **Fuel Consumption Trip**, if installed) first, then install 2.0.

## Notes

- The calibration (0.2 ml per fuel step, 5020 steps per km) was measured on a 2019 Mazda 6 2.5 petrol. Other engines may need another factor.
- The trip is kept in memory only: a restart of the CMU while driving starts it again.
- **Fuel Consumption Ending Screen** is needed to see the screen at ignition off on cars with i-stop.

## Installer logs

Installer logs and action reports are saved on the USB drive under `reports/fuel-consumption-values/`.

## Credits and license

- Author: `@patrikguth`
- License: [CC BY-NC-SA 4.0](../../../LICENSE) (non-commercial use only).
