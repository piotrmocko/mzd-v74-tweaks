# ⛽ Fuel Consumption Trip

*Part of [All Tweaks](Tweaks) (Interface)* · Version **0.1.0** · Firmware **74.00.324**

Shows the **fuel used**, **distance** and **average since the engine start** on a redesigned Fuel Consumption screen, also when it is the ending screen.

## Features

- **Exact trip**: litres (US: gallons) and distance come from the car's own fuel and distance counters on the internal bus, from the engine start to the stop. i-stop does not start a new trip.
- **Readable graphs**: six 10-minute bars for the current trip and six bars between resets, with a value on every bar. Each 10-minute bar is total fuel divided by total distance, so idling counts too.
- **Languages and units**: 41 languages; L/100 km, km/L, mpg (US) and mpg (UK) follow the Mazda settings.
- **Native integration**: no stock Mazda file is patched. Without counter signals the screen shows the stock values and no litres.

| Stock | Tweak |
| --- | --- |
| ![Stock Fuel Consumption screen](images/fuel-consumption/fuel-bar-values-stock.png) | ![Redesigned Fuel Consumption screen](images/fuel-consumption/fuel-trip-tweak.png) |

*Tweak picture: emulator with sample data and a substitute font.*

## In-car settings

Open **Applications > Fuel Screen Settings**:

- **Bar animation**: the bars rise when the screen opens.
- **Trip data position**: the data column on the left or on the right.

Settings are saved to `/tmp/mnt/data_persist/mzd-tweaks/data/fuel-consumption-trip/settings.conf`.

## Notes

- The calibration (0.2 ml per fuel step, 5020 steps per km) was measured on a 2019 Mazda 6 2.5 petrol. Other engines may need another factor.
- The trip is kept in memory only: a restart of the CMU while driving starts it again.
- [Fuel Consumption Values](Tweak-Fuel-Consumption-Values) is not needed: this screen covers it and has its own value on every bar. Both can stay installed. [Fuel Consumption Ending Screen](Tweak-Fuel-Consumption-Ending) is needed to see it at ignition off on cars with i-stop.
- Hybrid cars keep their stock screen.

## Installer logs

Installer logs and action reports are saved on the USB drive under `reports/fuel-consumption-trip/`.

## Credits and license

- Author: [@patrikguth](https://github.com/patrikguth)
- License: CC BY-NC-SA 4.0 (non-commercial use only).
