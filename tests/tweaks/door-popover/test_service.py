"""Runs the Open doors popover service test under Lua 5.1."""
from pathlib import Path
import shutil, subprocess

ROOT = Path(__file__).resolve().parents[3]


def main():
    lua = shutil.which('lua5.1') or shutil.which('lua')
    if not lua:
        raise SystemExit('Lua 5.1 is required for the door-popover service test.')
    entry = ROOT / 'usb/tweaks/door-popover/assets/service/entry.lua'
    subprocess.run([lua, str(Path(__file__).with_name('service.lua')), str(entry)], check=True, timeout=60)


if __name__ == '__main__':
    main()
