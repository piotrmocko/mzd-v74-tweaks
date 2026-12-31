# 📜 Scripts Runner

*Part of [All Tweaks](Tweaks) (Tools)* · Version **1.0.1** · Firmware **any**

Runs custom POSIX shell (`.sh`) scripts placed in the `scripts/` folder on your USB drive directly from the installer menu and displays the exit code and last line of output.

> [!WARNING]
> Custom scripts run with full (root) access to the car's computer. Only run scripts you wrote or trust, and only while parked.

## ✨ Features

- **USB script picker**: Automatically lists `.sh` files from `scripts/` at the root of your USB drive (up to 64 scripts, sorted alphabetically).
- **Configurable timeout**: Stops scripts that exceed the selected limit (`30 seconds`, `1 minute` default, `5 minutes`, or `No limit`).
- **Result summary**: Executes the selected script with `/bin/sh` (non-interactively, stdin from `/dev/null`) and displays the script filename, its exit code, and the last non-empty line of output (stdout/stderr).

## ⚙️ Settings

Configurable in the MZD Tweaks installer before selecting **Run**:

- **Script**: Lists all readable `.sh` files found in `scripts/` on the USB root (shows **No scripts found** if `scripts/` is missing or has no `.sh` files).
- **Timeout**: Maximum runtime before the script is terminated (`30 seconds`, `1 minute` default, `5 minutes`, or `No limit`).

## 🚀 How to Run

1. Create a `scripts/` folder at the root of your USB drive (next to `autorun.sh` and `tweaks/`).
2. Copy one or more `.sh` files into `scripts/` (use Unix LF line endings and BusyBox-compatible POSIX `sh`).
3. In the installer, select **Tools > Scripts Runner**, pick a file under **Script**, adjust **Timeout** if needed, and select **Run**.
4. Review the reported **Exit code** and **Last output** line in the result dialog.

![Scripts Runner screen with the Script and Timeout settings](images/troubleshooting/scripts-runner.png)

## 💡 Example: Turn Automatic Opening On or Off

This script adds or removes `jci-autoupdate`, the file that makes the [installer open when you plug in the USB drive](Using-the-installer#-stop-the-installer-opening-on-every-plug-in). Save it as `scripts/toggle-auto-start.sh` and run it again to switch back.

```sh
#!/bin/sh
flag=../jci-autoupdate
if [ -f "$flag" ]; then
    rm "$flag" && sync && echo 'Automatic opening is OFF'
else
    : > "$flag" && sync && echo 'Automatic opening is ON'
fi
```

## 📂 Notes and Diagnostics

- Symbolic links, hidden dotfiles, and non-`.sh` files in `scripts/` are ignored.
- Scripts run non-interactively with stdin redirected from `/dev/null`.
- Choosing **No limit** for **Timeout** disables the timeout; a script that waits indefinitely will keep running and block other command tweaks until reboot.
- A non-zero script exit code is reported as a failed run with the exact `Exit code: <N>` value without locking the installer.

## 🙏 Credits and License

- License: CC BY-NC-SA 4.0 (non-commercial use only).
