# 💿 Using the Installer

When you plug in the prepared USB drive, the **MZD Tweaks** installer opens automatically on your Mazda screen. The installer UI is in **English only** (supported in-car tweaks use Mazda Connect's 41 languages once installed).

![MZD Tweaks Welcome Notice](images/installer/installer-welcome.png)

Tap **OK** to load the tweak menu, or **Exit** to return to Mazda Connect without changing anything. Firmware-specific tweaks automatically verify `/jci/version.ini` for supported firmware (**`74.00.324`** / `74.00.324A`, **`74.00.331`** / `74.00.331A`, **`74.00.332`** / `74.00.332A` or **`74.00.333`** / `74.00.333A`) and show **Unavailable** if your firmware does not match; firmware-independent tools (**Backup System** and **Scripts Runner**) remain available on any firmware.

## 🗂️ Browsing Tabs & Tweaks

Tweaks are organized into four tabs matching their purpose: 🎨 **Interface**, ⚙️ **System**, 🛠️ **Tools**, and 🎮 **Traffic Jam**.

![MZD Tweaks Interface Tab](images/installer/installer-tab-interface.png)

![MZD Tweaks System Tab](images/installer/installer-tab-system.png)

![MZD Tweaks Tools Tab](images/installer/installer-tab-tools.png)

![MZD Tweaks Traffic Jam Tab](images/installer/installer-tab-games.png)

### 🎛️ Controls
- 👆 **Touchscreen:** Tap any tab, tweak row, or button.
- 🔘 **Commander knob:** Rotate or tilt to move between items, and press to select. Inside a tweak's details screen, tilt **Up/Down** to scroll the description and **Rotate** to move between buttons. Press **Back** to return to the list (or exit from the list).

### 🚦 Status Colors
| Color / State | Meaning |
| --- | --- |
| 🟢 **Green — Installed** | This tweak is installed and verified on your car. |
| ⚪ **Grey — Not installed / Ready** | Ready to install (or ready to run for tools). |
| 🟡 **Amber — Unavailable** | A requirement is not met (for example, your car has no HUD). Open the tweak to read why. |
| 🔴 **Red — Broken installation / Error** | A saved installation is incomplete or a check failed. Open the tweak to read details. |

For example, on an unsupported firmware such as `74.00.300A EU N`, firmware-specific tweaks show **Unavailable** (while **Backup System** and **Scripts Runner** stay available under **Tools**). Open a tweak to read the required firmware:

![MZD Tweaks showing every tweak as Unavailable on unsupported firmware](images/installer/installer-unsupported-firmware.png)

![Tweak details showing Requires firmware 74.00.324, 74.00.331, 74.00.333](images/installer/installer-unsupported-firmware-details.png)

## ⚙️ Installing, Updating, and Uninstalling

![MZD Tweaks Tweak Details](images/installer/installer-tweak.png)

1. Select any tweak to read its description, version, and whether a restart is required.
2. If the tweak has options (such as display size or language), choose them before tapping **Install**.
3. Wait for the action to finish while keeping vehicle power on and the USB drive plugged in.
4. Always tap **OK** on the result message to return to the list.
5. **Updating a tweak:** When the installer opens, it tells you about updates for installed tweaks; **Go to Update All** updates them in one run. To update a single tweak: if your USB drive has a newer version than what is installed, open the tweak and tap **Update**. Your settings are kept; options that are new or no longer valid get their defaults. You can also tap **Uninstall** and then **Install**, and you have to when there is no **Update** button, for example because the newer version changed the tweak's type: choose the options again, and answer **Yes, keep** if you are asked to keep the tweak's configuration and data.
6. **Restarting & Exiting:** When leaving the installer after changes that need a reboot, tap **Restart** (or **Exit** to reboot later by holding **NAV + MUTE**).

![Restart recommended dialog with Exit and Restart buttons](images/installer/installer-restart-on-exit.png)

> [!WARNING]
> **Always tap Exit (or Restart) BEFORE unplugging the USB drive!**
> The **Exit** button runs a cleanup script from the USB drive (`installer.sh`). If you unplug the USB drive while the installer menu is still open, the **Exit** button stops working (`Exit failed; retry Exit`).
> - **How to recover:** Plug the same USB drive back in, wait a few seconds for it to reconnect, and tap **Exit** — or hold **NAV + MUTE** for ~10 seconds to manually reboot the CMU (only if no install/uninstall/backup action is running).

## 🔌 Stop the Installer Opening on Every Plug-in

To leave the USB drive plugged in without the installer opening each time, delete the `jci-autoupdate` file from the root of the drive. Keep all the other files.

To open the installer when you need it, go to Mazda **Settings > System > Music Database Update** and select **Search**.

To turn automatic opening back on, create an empty file named `jci-autoupdate` (no extension) in the root of the drive. Copying a new release onto the drive also brings it back.

> [!NOTE]
> Without `jci-autoupdate`, an open installer does not notice when you unplug the drive and plug it back in. If **Exit** stops working, hold **NAV + MUTE** for ~10 seconds to reboot instead (only if no install/uninstall/backup action is running).

You can also switch this from the car with the [example script for Scripts Runner](Tweak-Scripts-Runner#-example-turn-automatic-opening-on-or-off).

## 📱 After Installation: Applications Menu

Tweaks with in-car menus (**MZD Tweaks**, **Android Auto Settings**, **Wallpaper Manager**, **DriveDash**, and **Traffic Jam** games) appear under Mazda's **Applications** menu after restarting:

![Mazda Applications Menu with installed tweaks](images/installer/mzd-applications-menu.png)
