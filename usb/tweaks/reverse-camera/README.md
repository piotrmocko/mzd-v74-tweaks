# Reverse Camera

Cleans up the reversing camera screen by replacing stock images and, for one option, patching the camera page. Native programs, camera guidelines and sensor warnings and sounds are not changed.

## Options

Choose at least one option before installing. To change them later, uninstall the tweak and install it again.

- **Hide warning text** (on by default): Replaces the 46 safety warning images, one per language, with transparent ones.
- **Semi-transparent parking sensors** (off by default): Shows the small car graphic at 40% and the colored distance bars at 70% opacity, so you can see the camera picture behind them. Only the small sensor view next to the camera picture changes, not the full-screen sensor view.
- **Hide buttons until touched** (off by default): Hides the Settings button and the button that opens or closes the small sensor view. Touch the screen or press, turn or tilt the commander knob to show them. That first touch or knob move only shows the buttons. They fade out again after 5 seconds without input.

## 360 view cameras

This tweak does not change the 360 view. On those cars the camera module draws the black bar and the safety warning into the video itself, so the CMU cannot remove them. The installer blocks the installation when the car reports a 360 view camera.

## Installation blockers

- The car must have a reversing camera that is not a 360 view camera. If the installer cannot detect the camera, it shows a warning and lets you continue. The check never blocks **Uninstall**.
- The files of each selected option must be stock. Undo other mods that replaced them first, for example the MZD-AIO transparent parking sensors.
- **Remove Safety Warnings** (the older tweak that combined this with the startup disclaimer) must be uninstalled first. It stays in the installer menu while it is installed.

## Installer logs

Installer logs and action reports are saved on the USB drive under `reports/reverse-camera/`.

## Credits and license

- Authors: `@piotrmocko`, `@softwarecrash`; based on MZD-AIO
- License: [CC BY-NC-SA 4.0](../../../LICENSE) (non-commercial use only).
