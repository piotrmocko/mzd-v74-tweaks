# Scripts Runner

Runs custom POSIX shell (`.sh`) scripts placed in the `scripts/` folder on your USB drive directly from the installer menu.

## Features

- **USB script picker**: Automatically lists `.sh` files from `scripts/` at the root of the USB drive (up to 64 scripts, sorted alphabetically).
- **Configurable timeout**: Stops scripts that run longer than the selected limit (`30 seconds`, `1 minute` default, `5 minutes`, or `No limit`).
- **Result summary**: Executes the selected script with `/bin/sh` (with stdin redirected from `/dev/null`) and displays the script filename, its exit code, and the last non-empty line of output (stdout/stderr).

## Usage

1. Create a `scripts/` folder at the root of your USB drive (next to `autorun.sh` and `tweaks/`).
2. Copy one or more `.sh` files into `scripts/` (use Unix LF line endings and BusyBox-compatible POSIX `sh`).
3. In the installer, open **Tools -> Scripts Runner**, pick a file under **Script**, choose a **Timeout** if needed, and select **Run**.

> **Warning**: Scripts run with full CMU permissions. Review any script carefully before running it in your car.

## Notes

- Symbolic links, hidden dotfiles, and non-`.sh` files in `scripts/` are ignored.
- Scripts run non-interactively with stdin redirected from `/dev/null`.
- Choosing **No limit** for **Timeout** disables the timeout; a script that waits indefinitely will keep running and block other command tweaks until reboot.
- A non-zero script exit code is reported as a failed run with the exact `Exit code: <N>` value without locking the installer.
