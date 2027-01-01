# Vehicle Monitor

Version 2 of `fuel-consumption-values` is a GUI extension (`type=gui-extension`,
GUI API 6). It redraws the screens of the stock Fuel Economy Monitor
(`ecoenergy` app) on firmware 74.00.324 and 74.00.331 - 333. No stock file is
patched: the 1.x patch of `FuelConsumptionCtrl.js` is gone, and 1.x must be
uninstalled first. What the driver sees is described in the
[tweak's README](../../usb/tweaks/fuel-consumption-values/README.md).

## Parts

| File in `assets/` | Task |
| --- | --- |
| `resident.js` | Wraps the stock controls and the `ecoenergy` app; draws the screens, the button column and the settings rows |
| `g-monitor.js` | The G Monitor view, loaded by the resident |
| `css/vehicle-monitor.css` | Look of the screens, one class per rule, so a theme can override it |
| `i18n.js` | Texts in 41 languages |
| `service/entry.lua` | Service of the shared host: requests, settings |
| `service/monitor.lua`, `counter.lua` | Fuel and distance signals, and the trip counted from them |
| `service/engine.lua` | Engine values from the car's data store (SMDB) |
| `service/gforce.lua` | Acceleration samples for the G Monitor |
| `service/obd.lua` | Oil temperatures and tyre values that the Bluetooth OBD tweak leaves in `/tmp/bt-obd/` |
| `view.html`, `view.js` | The module's own page; the settings themselves are in the stock settings list |

## Resident

The framework loads controls and apps later, so the resident hooks
`registerCtrlLoaded` and `registerAppLoaded` and wraps the prototypes of
`FuelConsumptionCtrl`, `EcoStatusCtrl`, `EcoEffectCtrl`, `Dialog3Ctrl` and the
app when they register. Our code in a wrapper is guarded: an error is logged and the
stock function still runs. A screen that fails is removed and the stock one
comes back. Hybrid (`hevstyle`) screens stay stock.

- **Paging:** the MMUI only knows "next" (`SelectSwitchView`). A screen that is
  turned off is held back or hidden and paged past. Going back pages round.
- **Transitions:** between two of our screens the framework's own "Snap"
  transition replaces the 0.6 s cross-fade, because the fade takes the button
  column out and in with the screen. All other changes keep the stock transition.
- **G Monitor:** a second view inside the fuel screen. If it fails, it is left
  out until the GUI restarts and **Next** goes on to the stock screen.
- **Settings:** our rows are added around the two stock rows after the stock
  `_populateSettingList`. A sub-list replaces the data of the same list. The
  stock app also refills the list on its own (`Global.AtSpeed`,
  `Global.NoSpeed`, a changed stock row); an open sub-list is then drawn again.

## Trip counter

`monitor.lua` keeps one `dbus-monitor` child on the service bus, filtered to
`com.jci.vbs.vdt` `FuelPulse`, `OdoCount` and `GlobalRealTime` (sent every
second, which shows that the filter works). Without any filtered signal for
120 seconds it tries an unfiltered monitor, and gives up after 300 seconds
without a counter signal.

`FuelPulse` and `OdoCount` are 8-bit counters that wrap. `counter.lua` adds up
their steps. Both restart with the ignition; only a restart of `OdoCount` starts
a new trip, so i-stop does not. The trip and up to 60 full minutes are kept in
memory: a restart of the CMU starts the trip again, and nothing is written while
driving.

**Calibration:** 0.0002 L per `FuelPulse` step and 1/5019.6 km per `OdoCount`
step (`M.LITRES`, `M.KM`). Measured on one car, a 2019 Mazda 6 2.5 petrol, over
18.3 km against Trip A and the stock average. Other engines may need another
fuel factor.

## Requests

| Request | Asked | Answer |
| --- | --- | --- |
| `trip` | every 10 s on the fuel screen | litres, km, driving time, minutes |
| `engine` | every 0.5 s on the i-stop / i-ELOOP screen | only the values that the screen shows |
| `sample`, `values`, `keep`, `kept` | G Monitor | forces, temperatures, highest forces |
| `refresh` | tyre guide, double tap on the tyres | asks the Bluetooth OBD tweak for an early reading |
| `get`, `set` | settings | the validated settings |

The accelerator pedal and the engine speed are read on every request (at most
every 0.4 s), the other engine values every 2 s. Values that are too old are not
shown: engine values for 5 s, the trip for 15 s (one missed answer) without a
new answer.

## Settings

`/tmp/mnt/data_persist/mzd-tweaks/data/fuel-consumption-values/settings.conf`,
one `key=value` per line. An unknown key or an invalid value is ignored and the
default is used, so files of older versions stay valid.

| Key | Values (default first) |
| --- | --- |
| `button_side` | `auto` (driver's side), `left`, `right` |
| `ending_delay` | `7`, `3`, `5`, `10`, `15` seconds; used by Fuel Consumption Ending Screen |
| `page_control`, `page_effect`, `page_fuel`, `page_g` | `true`, `false` |
| `tyre_data` | `off`, `obd`, `demo` (sample values for screen tests) |
| `gauge_1` - `gauge_6` | `coolant`, `pedal`, `intake`, `rpm`, `oil`, `atf`, `off`; 4 - 6 with the Widescreen tweak |
| `tyre_target` | `23` (bar x 10), 20 - 35 |
| `tyre_map` | `3412`: the sensor on the front left, front right, rear left, rear right wheel |

## Tests

`tests/tweaks/fuel-consumption-values/`: `resident.cjs` and `g-monitor.cjs`
(Node), `service.lua`, `counter.lua` and `g-monitor.lua`. The install, Update and
removal cycle is in `tests/contract/test_gui_extensions.py`. These checks are
separate from a vehicle test; see the
[reviewed evidence](../test-runs/README.md) for the tested scope.
