# Original MZD Speedometer analysis

## Sources inspected

- [Standalone MZD Speedometer](https://github.com/Trevelopment/MZD_Speedometer),
  commit `1ec071a9f1f07e17c078a36dff0481d8ee49140f`.
- [MZD-AIO](https://github.com/Trevelopment/MZD-AIO), commit
  `409c724ed860497b2a34f9367cb4a019287846ea`:
  `app/files/tweaks/config/speedometer/` plus the essential generated configuration
  in `app/assets/js/spdValues.js` and `build-tweaks.js`.
- The private `Speedometer_74.00.324_UA_Sid_Meyer.zip` v74 package.
- The private CPU-fix archive, specifically `speedometer.js` and `speedometer.sh`.

The standalone repository is not a complete description of a configured AIO
installation. AIO generates `classicSpeedoTmplt`, `spdTbl`, controller mappings
and bar themes. The Sid package contains that generated configuration. Its
analog CSS, bar CSS, main speedometer JS and shell collector are byte-identical
to the inspected AIO versions. Its update JS additionally contains Ukrainian
localization. The v74 installer changes are separate from the visual templates.

## Display families

| Family | Original appearance | Variants |
| --- | --- | --- |
| Basic analog | Large left speed dial, rotating inner compass, numeric speed, lower RPM fan, right statistics table | Same instruments as modded analog; basic mode disables most toggles |
| Modded analog | Same dial and table | Eight colors, regular/large table text, table rotation, background toggle |
| Modded digital | Huge Crystal digits in place of the left analog dial, speed unit, fuel bar, same right table | Same color and table options |
| Digital bar | Crystal speed digits, curved stack of 31 colored bar segments on the left, four right-hand values, five bottom fields | Six themes including default, speed/RPM bar, hide bar, configurable bottom rows and field positions |

The eight analog colors are Red, Green, Blue, Orange, Silver, Yellow, Purple and
Pink. These are artwork variants, not eight independently arranged dashboards.
The bar has theme 0 and five customizable themes. It can show vehicle speed or
engine speed. Its layout supports swapping any two fields by touch, including
the large main value; the default is speed. Each bottom row contains five fields.
The supplied configuration selects four bottom rows and hides engine load.

The original analog table is compact: label and value share a row, with a bottom
separator. AIO's default ordered list contains 17 fields, some beyond the visible
viewport; a controller action moves the first field to the end. Large text
changes row height and font sizes. DriveDash uses compact rows and controller scrolling rather than the early
draft's four invented data pages.

Default classic table order: top speed, trip distance, moving average speed,
altitude, altitude min/max, latitude, longitude, total time, stopped time,
engine-idle time, drive fuel economy, outside/intake/coolant temperature,
gear, lever position, battery SOC. The template permits an installer-selected
subset/order. Alternate and historical configurations therefore look different.

## Complete data inventory

| Original key | DriveDash field |
| --- | --- |
| vehSpeed | speedKph |
| topSpeed | topSpeedKph |
| avgSpeed | movingAvgKph |
| gpsSpeed | gpsSpeedKph |
| engSpeed | rpm |
| trpTime | elapsedSeconds |
| trpIdle | idleSeconds, idlePercent |
| trpDist | tripKm |
| fuelLvl | fuelPercent |
| outTemp | outsideC |
| gpsHead | gpsHeadingDeg |
| gpsAlt | gpsAltitudeM |
| gpsAltMM | gpsMinAltitudeM, gpsMaxAltitudeM |
| trpFuel | driveAvgL100 |
| inTemp | intakeC |
| gearPos | gearNumber |
| gearLvr | leverPosition |
| engTop | maxRpm |
| avgFuel | avgL100 |
| coolTemp | coolantC |
| engLoad | engineLoadPercent |
| gpsLat | gpsLatitudeDeg |
| gpsLon | gpsLongitudeDeg |
| totFuel | cumulativeAvgL100 |
| trpEngIdle | engineIdleSeconds, engineIdlePercent |
| batSOC | batteryPercent |

These are 26 selectable original field definitions; altitude min/max is one
combined field. The model has corresponding fields, but that does not prove a
particular vehicle supplies all of them. Missing manual-transmission gear,
engine-load and SOC readings must remain unavailable rather than become zero.

The original also has status-bar speed, alternating auxiliary values, an optional
status-bar fuel bar, configurable fuel-capacity multiplication, km/L/MPG options,
and trip-reset controls. These are behaviors beyond a skin. Trip statistics also
have different lifetimes: the old app collects in the background; current
DriveDash statistics are view-local. Do not claim identical trip totals merely
because field names map. Original compass heading handling depends on navigation
SD state; DriveDash deliberately preserves OEM heading separately from movement
course.

## Runtime and CPU considerations

Original UI code uses global jQuery selectors, per-reading DOM updates,
websocketd and shell polling loops. Vehicle speed, RPM/distance and GPS are
separate half-second streams; environment values use three-second polling.
The private CPU fix groups GPS parsing into one awk pass and closes foreground
streams when hidden, replacing them with a two-second background-statistics
stream. It checks foreground state/reconnects once a second. It still polls in
the background; it does not eliminate the old infrastructure.

DriveDash should reuse appearance only, keep its existing Lua bridge and
animation lifecycle, and avoid importing the old installer, watchdog changes,
Opera configuration edits, global websocket management or background pollers.
The old source also includes independent CASDK and status-bar applications;
those are separate integrations, not extra full-screen skins.

## Reference preview and implementation status

A private local reference gallery renders the actual AIO template constructors,
original CSS, images and Crystal font with fixed sample values. It exposes analog,
digital, digital-bar, colors, table text size, bottom-row selection and bar themes.
It does not run the original collectors, update loops or installer. The harness
supplies the generated AIO configuration and minimal framework stubs. It is a
browser reference, not a CMU compatibility result.

Local URL: `http://localhost:8080/emulator/original-speedometer-reference/index.html`

DriveDash now registers Original Analog, Original Digital and Original Bar.
Each has a separate persisted layout. Native settings cover colors/themes,
classic text size and field order, bar mode, main/right/bottom field assignment,
one to five bottom rows, active row selection and an active-design reset.
The shared collector and animation lifecycle remain unchanged. The digital fuel
bar is fitted into the available 416-pixel content area; the original fixed
410-pixel top position would clip it below that area. Local checks and emulator
inspection are separate from outstanding CMU visual/vehicle confirmation.
Source artwork remains GPL-3.0 with its license/provenance.

### Stock Opera correction

The CMU's factory `opera.ini` has `Enable Webfonts=0`; the PC emulator did not
model that restriction. The release uses a generated Crystal PNG glyph atlas
instead of shipping/loading the TTF. Digit forms and advances come from the
original font; the atlas covers numeric punctuation and transmission letters.
The original PNGs are optimized without changing their dimensions. No Opera
configuration changes are introduced.
