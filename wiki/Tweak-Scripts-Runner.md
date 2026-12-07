# 📜 Scripts Runner

*Part of [All Tweaks](Tweaks) (Tools)* · Version **1.0.0** · Firmware **74.00.324**

Runs custom POSIX shell (`.sh`) scripts placed in the `scripts/` folder on your USB drive directly from the installer menu and displays the exit code and last line of output.

> [!WARNING]
> Custom scripts run with full (root) access to the car's computer. Only run scripts you wrote or trust, and only while parked.

## ✨ Features

- **USB script picker**: Automatically lists `.sh` files from `scripts/` at the root of your USB drive (up to 64 scripts, sorted alphabetically).
- **Result summary**: Executes the selected script with `/bin/sh` and displays the script filename, its exit code, and the last non-empty line of output (stdout/stderr).

## ⚙️ Settings

Configurable in the MZD Tweaks installer before selecting **Run**:

- **Script**: Lists all readable `.sh` files found in `scripts/` on the USB root (shows **No scripts found** if `scripts/` is missing or has no `.sh` files).

## 🚀 How to Run

1. Create a `scripts/` folder at the root of your USB drive (next to `autorun.sh` and `tweaks/`).
2. Copy one or more `.sh` files into `scripts/` (use Unix LF line endings and BusyBox-compatible POSIX `sh`).
3. In the installer, select **Tools > Scripts Runner**, pick a file under **Script**, and select **Run**.
4. Review the reported **Exit code** and **Last output** line in the result dialog.

## 📂 Notes and Diagnostics

- Symbolic links, hidden dotfiles, and non-`.sh` files in `scripts/` are ignored.
- A non-zero script exit code is reported as a failed run with the exact `Exit code: <N>` value without locking the installer.
- **Action reports**: Saved on the USB drive under `reports/scripts-runner/<action>-<timestamp>-<unique>/`.

## 🙏 Credits and License

- License: CC BY-NC-SA 4.0 (non-commercial use only).
