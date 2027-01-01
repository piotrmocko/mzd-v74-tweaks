# Vehicle Monitor

Redesigned **Fuel Consumption** and **i-stop / i-ELOOP** screens: a value on every point of both graphs, the **fuel used**, **distance**, **average** and **driving time since the engine start**, and the buttons on the driver's side.

## Features

- **Exact trip**: litres (US: gallons) and distance come from the car's own fuel and distance counters on the internal bus, from the engine start to the stop. i-stop does not start a new trip.
- **Readable graphs**: six 10-minute points for the current trip and six points between resets, with a value on every point and the average as a dashed line. Each 10-minute value is total fuel divided by total distance, so idling counts too.
- **Buttons on the driver's side**: Applications, Next screen, Reset and Settings in a column (the selected one on a blue tile, a thin line beside the column on every screen, the same as the one under the header); the commander knob moves between them and the home button (round and round with "List menu loop" of MZD Tweaks), tilted right it shows the next screen, tilted left the previous one; the stock pop-up panel is not used. A horizontal swipe shows the next screen.
- **i-stop / i-ELOOP screen** (i-stop and i-ELOOP, i-stop only, i-ELOOP only, and cars with neither): the car in the middle of the free area, the stock i-stop pictures in a row at the bottom (with their stock blue glow when they allow i-stop); the stock "i-stop" title and state text are left out. With cylinder deactivation the stock cylinder picture is a small item on the bottom row (next to the i-stop icons or the i-ELOOP logo). The engine, the battery, the A/C, the cylinder item and the engine oil level stand in equal steps on fixed places. Cars with neither feature nor cylinder deactivation have no Next screen button, as stock.
- **Engine values** on the i-stop / i-ELOOP screen: coolant temperature, accelerator pedal position and intake air temperature as three gauges (stock i-ELOOP blue) beside the buttons, read from the car's own data store (SMDB) while the screen is open (accelerator pedal and engine speed every 0.5 seconds, the others every 2 seconds), no OBD adapter needed. The car and the tyre values move away from the buttons as far as the gauges need room; without values there are no gauges. When the car stops answering, the gauges show dashes after about 5 seconds instead of the last values.
- **Engine oil level** on the i-stop / i-ELOOP screen: a small dipstick with its MIN and MAX lines, from the car's own oil level signal, no OBD adapter needed. Yellow with "low" or "too high" outside the lines. The car sends steps (quarters between MIN and MAX), not millimetres, and often only one in a drive, after several minutes on the move. The dipstick shows the average of the last three, kept between drives; the car's own "low" or "too high" shows at once. Before the first level there is no dipstick.
- **G Monitor** (after the fuel screen): the current acceleration, braking and cornering force as a dot in a circle, the outline and the four numbers of the highest ones since the last reset, brake and accelerator, engine speed and coolant temperature from the car's own signals, no OBD adapter needed (engine and transmission oil: with the Bluetooth OBD tweak). It sets its zero point by itself. **Reset** there clears only the highest forces, not the fuel average; they are kept until the car's system restarts.
- **Widescreen display** (with the Widescreen tweak): a second column of three more gauges (engine speed, engine oil and transmission oil by default, each can be changed or switched off; the oil values need the Bluetooth OBD tweak), and the values of this drive two by two in bigger type. The G Monitor shows the same six gauges there.
- **Themes**: the look of the screens is in `assets/css/vehicle-monitor.css`, one class per rule; a theme overrides a rule with one more class in front.
- **Reset confirmation** in the same look, on the stock reset.
- **Languages and units**: 41 languages; L/100 km, km/L, mpg (US) and mpg (UK) follow the Mazda settings.
- **Native integration**: no stock Mazda file is patched. Without counter signals the screen shows the stock values and no litres. Hybrid cars keep their stock screens.

## In-car settings

In the **Vehicle Monitor** (the stock Fuel Economy Monitor, renamed by this tweak in every language) open **Settings** (the gear button). Around the two stock rows:

- **OBD Adapter** (first row): opens the menu of the Bluetooth OBD tweak; **Back** there returns to these settings. Without that tweak the row is grey and says to install it; it is also grey while driving.
- **Ending screen duration**: 3 to 15 seconds (used by **Fuel Consumption Ending Screen**).
- **Navigation side**: automatic (the driver's side), left or right.
- **Screens to display**: which of the four screens **Next** shows (i-stop / i-ELOOP, effectiveness, fuel consumption, G Monitor).
- **Gauges**: up to three engine gauges on the i-stop / i-ELOOP screen, six in two columns with the Widescreen tweak (then also on the G Monitor; on the normal display it has its own four). Engine oil and transmission oil need the Bluetooth OBD tweak.
- **Tyre pressure sensors**: on or off (off by default). Requires the Bluetooth OBD tweak and a Bluetooth OBD adapter; without the tweak the switch is grey and a hint says so.
- **Tyre pressure settings** (with the sensors on): target pressure, sensor-to-wheel assignment.

> **Coming soon: tyre pressures and oil temperatures.** They need the **Bluetooth OBD tweak**, which is not in this package yet, and a Bluetooth OBD adapter in the car's OBD socket. Until then the **OBD Adapter** row and the **Tyre pressure sensors** switch are grey, with a hint under the list, and the oil gauges show dashes. Everything else works without them.

On cars whose configuration hides the stock Fuel Economy Monitor (North American cars), the tweak keeps its Applications entry visible. The tweak hides its own Applications entry and the one of the Bluetooth OBD tweak, as both open from these settings. The **Vehicle** menu is then not shown either, unless another tweak has an entry in it. The entries come back only if the screens cannot start. The settings are saved to `/tmp/mnt/data_persist/mzd-tweaks/data/fuel-consumption-values/settings.conf`.

The 12 V battery charge comes from the car's data store (`Battery_StateOfCharge`, as DriveDash) and shows next to the battery title ("Battery: 81 %"); without a reading the plain title. Tyre pressures (and temperatures) come from the Bluetooth OBD tweak's sensors 1–4 when Settings > Tyre pressure sensors is on (`tyre_data=obd`; off by default: then nothing of the tyres is shown or read, and an Update keeps the saved choice). Settings > Tyre pressure (only with the sensors on): the target pressure (default 2.3 bar; orange when a tyre is more than 0.3 bar off, below or above), which sensor is on which wheel (by hand, or found by changing each tyre's pressure in turn: front left, rear left, rear right; the front right gets the sensor left over). When the adapter is unplugged its values (tyres, oils) go away as soon as the Bluetooth OBD tweak notices, at the latest 100 seconds after the last reading. A double tap on the tyre values asks for an early reading (dimmed until it comes, at most 15 s). `tyre_data=demo` shows sample values for screen tests only.

## Updating from 1.x

Version 1.x was a patch of a stock file; 2.0 is a GUI extension. Uninstall 1.x (named **Fuel Consumption Values**) and, if installed, **Fuel Consumption Trip** first, then install 2.0.

## Notes

- The calibration (0.2 ml per fuel step, 5020 steps per km) was measured on a 2019 Mazda 6 2.5 petrol. Other engines may need another factor.
- The trip is kept in memory only: a restart of the CMU while driving starts it again.
- **Fuel Consumption Ending Screen** is needed to see the screen at ignition off on cars with i-stop.

## Installer logs

Installer logs and action reports are saved on the USB drive under `reports/fuel-consumption-values/`.

## Credits and license

- Author: `@patrikguth`
- Car picture of the tyre guide (`assets/images/guide-car.png`): generated by the author with Google Gemini.
- License: [CC BY-NC-SA 4.0](../../../LICENSE) (non-commercial use only).
