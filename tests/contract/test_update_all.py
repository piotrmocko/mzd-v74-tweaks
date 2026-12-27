"""Update All entrypoint: list mode, plain updates through installer.sh, progress and refusals.

installer.sh is a stub here; replacing GUI tweaks as a group needs the real workers.
"""

from pathlib import Path
import os
import shlex
import shutil
import subprocess
import tempfile

from cases import CASES

ROOT = Path(__file__).resolve().parents[2]
assert {name for name, runner in CASES.items() if runner == "update-all-command"} == {"update-all"}
STORE = "MZD_PACKAGE_STORE=/tmp/mnt/data_persist/mzd-tweaks/installed"

# Updates like the real installer: the saved package gets the USB manifest.
STUB = """#!/bin/sh
root=$(dirname "$0"); printf '%s\\n' "$*" >> "$root/calls"
[ "$1" = action ] && [ "$3" = update ] || exit 1
[ ! -e "$root/fail" ] || { echo failed > "$STORE/$2/state.conf"; echo 'Broken on purpose.'; exit 1; }
cat "$MZD_PROGRESS_SEEN" >> "$root/progress"
cp "$root/tweaks/$2/manifest.conf" "$STORE/$2/package/tweaks/$2/manifest.conf"
"""


def write(path, text, mode=0o644):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8", newline="\n")
    path.chmod(mode)


def replace(path, old, new):
    text = path.read_text(encoding="utf-8")
    assert old in text, (path, old)
    write(path, text.replace(old, new), 0o755)


def manifest(id_, version):
    text = (ROOT / "development/examples/hello/manifest.conf").read_text(encoding="utf-8")
    lines = [f"id={id_}" if l.startswith("id=") else f"version={version}" if l.startswith("version=") else l
             for l in text.splitlines()]
    return "\n".join(lines) + "\n"


class Car:
    def __init__(self, base):
        self.usb, self.store, self.progress = base / "usb", base / "installed", base / "progress"
        self.store.mkdir()
        shutil.copytree(ROOT / "usb/lib", self.usb / "lib")
        shutil.copytree(ROOT / "usb/tweaks/update-all", self.usb / "tweaks/update-all")
        version = base / "version.ini"
        write(version, 'JCI_SW_VER="MAZ_CMU-150_74.00.324"\n')
        replace(self.usb / "lib/packages.sh", STORE, "MZD_PACKAGE_STORE=" + shlex.quote(str(self.store)))
        replace(self.usb / "lib/report.sh", "/jci/version.ini", str(version))
        write(self.usb / "installer.sh", STUB, 0o755)
        write(self.progress, "0\n0\nStarting command\n")

    def tweak(self, id_, installed, usb):
        write(self.store / id_ / "state.conf", "format=1\nstate=installed\n")
        write(self.store / id_ / f"package/tweaks/{id_}/manifest.conf", manifest(id_, installed))
        if usb:
            write(self.usb / f"tweaks/{id_}/manifest.conf", manifest(id_, usb))

    def run(self, *args, code=0):
        env = dict(os.environ, STORE=str(self.store), MZD_PROGRESS_FILE=str(self.progress),
                   MZD_PROGRESS_SEEN=str(self.progress))
        result = subprocess.run(["/bin/sh", str(self.usb / "tweaks/update-all/run.sh"), *args],
                                capture_output=True, text=True, timeout=60, env=env)
        assert result.returncode == code, (args, result.returncode, result.stdout, result.stderr)
        return result.stdout + result.stderr

    def calls(self):
        path = self.usb / "calls"
        return path.read_text().splitlines() if path.exists() else []


def check(name, scenario):
    with tempfile.TemporaryDirectory(prefix="cmu-update-all-") as directory:
        car = Car(Path(directory))
        car.tweak("first", "1.0.0", "1.1.0")
        car.tweak("second", "2.0.0", "2.0.1")
        car.tweak("current", "1.0.0", "1.0.0")
        car.tweak("newer", "3.0.0", "2.0.0")
        car.tweak("absent", "1.0.0", None)
        scenario(car)
    print("ok", name)


def list_only(car):
    out = car.run("run", "mode=list")
    assert "Newer on USB: first 1.0.0 -> 1.1.0" in out and "Newer on USB: second 2.0.0 -> 2.0.1" in out, out
    assert "Not on this USB, stays: absent 1.0.0" in out and "current" not in out and "newer 3" not in out, out
    assert car.calls() == [] and not (car.usb / "exports").exists()


def update(car):
    assert car.run("status") == "uninstalled\n"
    out = car.run("run")
    assert car.calls() == ["action first update 1.1.0", "action second update 2.0.1"], car.calls()
    assert "All done" in out, out
    # The screen has to follow the run instead of staying on "Starting command".
    assert (car.usb / "progress").read_text() == "0\n3\nUpdating first\n1\n3\nUpdating second\n"
    assert car.progress.read_text() == "2\n3\nDone\n", car.progress.read_text()
    assert "Everything is up to date." in car.run("run") and len(car.calls()) == 2


def stops_on_failure(car):
    write(car.usb / "fail", "")
    out = car.run("run", code=1)
    assert "STOPPED: first failed during its update. Do NOT restart" in out, out
    assert car.calls() == ["action first update 1.1.0"], car.calls()
    assert "Broken on purpose." in (car.usb / "exports/update-all/last-run.log").read_text()


def incomplete_tweak(car):
    write(car.store / "second/state.conf", "format=1\nstate=failed\n")
    assert "second is in an incomplete state" in car.run("run", code=1) and car.calls() == []


for case in [list_only, update, stops_on_failure, incomplete_tweak]:
    check(case.__name__, case)
print("UPDATE_ALL_CONTRACT_PASSED")
