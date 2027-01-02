"""Update All against the real installer, package controller and GUI workers in a sandbox.

installer.sh only gets a wrapper that logs the calls and can interrupt the run after one of them.
Usage: test_update_all.py [scenario ...]
"""

from pathlib import Path
import os
import re
import shlex
import shutil
import subprocess
import sys
import tempfile

from cases import CASES
from shard import shard

ROOT = Path(__file__).resolve().parents[2]
SHELL = "C:/Program Files/Git/bin/bash.exe" if os.name == "nt" else "/bin/sh"
TIMEOUT = 1800 if os.environ.get("CMU_TEST_BUSYBOX") else 180
assert {name for name, runner in CASES.items() if runner == "update-all-command"} == {"update-all"}

WRAPPER = """#!/bin/sh
PATH=@BIN@:/usr/bin:/bin; export PATH
printf '%s\\n' "$*" >> @BASE@/calls
[ ! -f @BASE@/progress ] || tr '\\n' '|' < @BASE@/progress >> @BASE@/seen
echo >> @BASE@/seen
sh "$(dirname "$0")/installer-real.sh" "$@"; code=$?
[ ! -f @BASE@/hook ] || . @BASE@/hook
exit "$code"
"""

# A patch tweak: its only file on the head unit is @BASE@/<id>.target.
WORKER = """#!/bin/sh
HERE=$(CDPATH= cd "$(dirname "$0")" && pwd)
target=@BASE@/@ID@.target
case "$1" in
    status) if [ ! -e "$target" ]; then echo uninstalled
        elif cmp -s "$HERE/manifest.conf" "$target"; then echo installed; else echo broken; fi ;;
    preflight) [ ! -f @BASE@/refuse-@ID@ ] || { printf 'block\\tWrong display.\\n'; exit 1; } ;;
    install) cp "$HERE/manifest.conf" "$target" ;;
    uninstall) [ ! -f @BASE@/break-@ID@ ] || { echo 'Broken on purpose.' >&2; exit "$(cat @BASE@/break-@ID@)"; }
        rm -f "$target" ;;
    *) exit 1 ;;
esac
"""


def write(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8", newline="\n")
    path.chmod(0o755)


def fields(text, **values):
    for key, value in values.items():
        text, found = re.subn(f"^{key}=.*$", f"{key}={value}", text, flags=re.M)
        if not found:
            text = text.rstrip("\n") + f"\n{key}={value}\n"
    return text


class Car:
    def __init__(self, base):
        self.base, self.usb, self.persist = base, base / "usb", base / "persist"
        self.store = self.persist / "mzd-tweaks/installed"
        self.pending = self.usb / "exports/update-all/pending"
        self.mark = self.persist / "mzd-tweaks/update-all.id"
        self.modules = self.persist / "mzd-tweaks/gui/modules"
        for folder in ["bin", "persist", "data/integration", "tmp"]:
            (base / folder).mkdir(parents=True)
        shutil.copytree(ROOT / "usb/lib", self.usb / "lib")
        shutil.copytree(ROOT / "usb/tweaks/update-all", self.usb / "tweaks/update-all")
        write(self.usb / "installer-real.sh", (ROOT / "usb/installer.sh").read_text(encoding="utf-8"))
        write(base / "version.ini", 'JCI_SW_VER="MAZ_CMU-150_74.00.324"\n')
        write(base / "watchdog", "0\n")
        write(base / "start_normal_mode.sh", "#!/bin/sh\n# stock boot script\n")
        write(base / "mounts", "".join(f"mock {path} relfs rw 0 0\n" for path in [base, self.usb, self.persist, base / "data"]))
        self.space(900000)
        for name in ["mount", "sync"]:
            write(base / "bin" / name, "#!/bin/sh\nexit 0\n")
        for path in self.usb.rglob("*.sh"):
            text = path.read_text(encoding="utf-8")
            for old, new in {
                "/jci/scripts/start_normal_mode.sh": base / "start_normal_mode.sh", "/jci/version.ini": base / "version.ini",
                "/jci/scripts/stage_wifi.sh": base / "stage_wifi.sh", "/tmp/mnt/data_persist": self.persist,
                "/tmp/mnt/data": base / "data", "/tmp/mzd-": base / "tmp/mzd-", "/proc/mounts": base / "mounts",
                "/sys/class/gpio/Watchdog\\ Disable/value": base / "watchdog",
            }.items():
                text = text.replace(old, str(new))
            for name in ["MZD_GUI_STARTUP_MOUNT", "MZD_SHIM_ROOT"]:
                text = text.replace(f"{name}=/\n", f"{name}={base}\n")
            write(path, text.replace("/tmp/mnt/sd[a-z][0-9]*|/mnt/sd[a-z][0-9]*", str(self.usb)))
        write(self.usb / "installer.sh", self.fill(WRAPPER))

    def fill(self, text, id_=""):
        return text.replace("@BASE@", str(self.base)).replace("@BIN@", str(self.base / "bin")).replace("@ID@", id_)

    def space(self, free):
        write(self.base / "bin/df", "#!/bin/sh\nprintf 'Filesystem 1024-blocks Used Available Capacity Mounted\\n"
              f"mock 1000000 1000 {free} 1%% persist\\n'\n")

    # What the USB offers from now on. Names differ from the IDs: the screen has to show names.
    def patch(self, id_, version, paths=(), **extra):
        folder = self.usb / "tweaks" / id_
        text = (ROOT / "development/examples/patch/manifest.conf").read_text(encoding="utf-8")
        target = self.base / f"{id_}.target"
        write(folder / "manifest.conf", fields(text, id=id_, name=f"The {id_}", version=version, target=target, **extra))
        write(folder / "run.sh", self.fill(WORKER, id_))
        if paths:
            write(folder / "managed-paths.tsv", "".join(f"{kind}\t{path}\n" for kind, path in [("patch", target), *paths]))

    def menu(self, id_, version, api=6, **extra):
        folder = self.usb / "tweaks" / id_
        shutil.rmtree(folder, ignore_errors=True)
        shutil.copytree(ROOT / "development/examples/gui-extension", folder)
        text = (folder / "manifest.conf").read_text(encoding="utf-8")
        write(folder / "manifest.conf", fields(text, id=id_, name=f"The {id_}", version=version, gui_api=api, gui_label=id_, **extra))
        write(self.usb / "lib/gui-runtime/api.conf", f"api={api}\n")

    def install(self, *ids):
        for id_ in ids:
            result = self.shell(self.usb / "installer-real.sh", "action", id_, "install")
            assert result.returncode == 0, (id_, result.stdout, result.stderr)

    def shell(self, *args, **extra):
        env = dict(os.environ, PATH=f"{self.base / 'bin'}:{os.environ['PATH']}", MZD_PROGRESS_FILE=str(self.base / "progress"), **extra)
        return subprocess.run([SHELL, *map(str, args)], capture_output=True, text=True, timeout=TIMEOUT, env=env)

    def run(self, *args, code=0):
        for name in ["calls", "seen"]:
            write(self.base / name, "")
        write(self.base / "progress", "0\n0\nStarting command\n")
        result = self.shell(self.usb / "tweaks/update-all/run.sh", "run", *args)
        out = result.stdout + result.stderr
        assert result.returncode == code, (args, result.returncode, out, self.log())
        return out

    def list(self):
        return self.pending / self.mark.read_text().strip()

    def uninstall(self, id_):
        result = self.shell(self.usb / "installer-real.sh", "action", id_, "uninstall")
        assert result.returncode == 0, (id_, result.stdout, result.stderr)

    def log(self):
        path = self.usb / "exports/update-all/last-run.log"
        return path.read_text(encoding="utf-8", errors="replace") if path.exists() else ""

    def calls(self):
        return [line.removeprefix("action ") for line in (self.base / "calls").read_text().splitlines()]

    def seen(self):
        return (self.base / "seen").read_text().splitlines()

    def version(self, id_):
        path = self.store / id_ / f"package/tweaks/{id_}/manifest.conf"
        return re.search("^version=(.*)$", path.read_text(encoding="utf-8"), re.M)[1] if path.exists() else None

    def versions(self, **expected):
        for id_, version in expected.items():
            assert self.version(id_) == version, (id_, self.version(id_), version, self.log())
            if version:
                state = (self.store / id_ / "state.conf").read_text()
                assert "state=installed" in state, (id_, state)

    def intact(self, *ids):
        """The saved workers agree that nothing is damaged."""
        for id_ in ids:
            run = self.store / id_ / f"package/tweaks/{id_}/run.sh"
            result = subprocess.run([SHELL, str(run), "status"], capture_output=True, text=True, timeout=TIMEOUT,
                                    env=dict(os.environ, MZD_WORKER_DIRECT="1", MZD_PACKAGE_STATE="installed"))
            assert result.stdout == "installed\n", (id_, result.stdout, result.stderr)

    def tree(self):
        return {str(p.relative_to(self.persist)): p.read_bytes() for p in self.persist.rglob("*") if p.is_file()}


def three(car):
    for id_ in ["first", "second", "third"]:
        car.patch(id_, "1.0.0")
    car.install("first", "second", "third")
    for id_ in ["first", "second", "third"]:
        car.patch(id_, "1.1.0")


def two_menus(car, **extra):
    """Two menu tweaks and a patch; the USB has a new GUI API, which a plain update always refuses."""
    car.menu("alpha", "1.0.0"); car.menu("beta", "1.0.0"); car.patch("first", "1.0.0")
    car.install("alpha", "beta", "first")
    car.menu("alpha", "2.0.0", api=7); car.menu("beta", "1.0.0", api=7, **extra); car.patch("first", "1.1.0")


# --- Manifest, list and plain updates -------------------------------------------------------
def manifest(car):
    lines = (ROOT / "usb/tweaks/update-all/manifest.conf").read_text(encoding="utf-8").splitlines()
    assert "firmware=any" in lines and "refresh_all=true" in lines and "progress=true" in lines
    script = (ROOT / "usb/tweaks/update-all/run.sh").read_text(encoding="utf-8")
    assert not re.search(r"\beval\b", script)
    write(car.base / "version.ini", 'JCI_SW_VER="MAZ_CMU-150_74.00.331"\n')
    assert "Everything is up to date." in car.run()


def command_line(car):
    """Worker contract: help on stdout with 0, everything unexpected on stderr with 1, no side effects."""
    three(car)
    before = car.tree()
    worker = car.usb / "tweaks/update-all/run.sh"
    for args in [[], ["-h"], ["--help"]]:
        result = car.shell(worker, *args)
        assert (result.returncode, result.stderr) == (0, "") and result.stdout.startswith("Usage: "), (args, result)
    result = car.shell(worker, "status")
    assert (result.returncode, result.stdout, result.stderr) == (0, "uninstalled\n", ""), result
    for args in [["--help", "extra"], ["", "extra"], ["status", "extra"], ["install"], ["run", "mode=wrong"], ["run", "mode=list", "extra"]]:
        result = car.shell(worker, *args)
        assert (result.returncode, result.stdout) == (1, "") and result.stderr, (args, result)
    # The launcher's settings file and arguments exclude each other.
    settings = car.base / "launcher.settings"; write(settings, "mode=list\n")
    result = car.shell(worker, "run", "mode=update", MZD_SETTINGS_FILE=str(settings))
    assert (result.returncode, result.stdout) == (1, "") and "not both" in result.stderr, result
    result = car.shell(worker, "run", MZD_SETTINGS_FILE=str(settings))
    assert result.returncode == 0 and "Newer on USB: The first" in result.stdout, result
    assert car.tree() == before and not (car.usb / "exports").exists()


def list_only(car):
    three(car)
    car.patch("absent", "1.0.0"); car.patch("newer", "3.0.0"); car.install("absent", "newer")
    shutil.rmtree(car.usb / "tweaks/absent"); car.patch("newer", "2.0.0")
    before = car.tree()
    out = car.run("mode=list")
    assert "Newer on USB: The first 1.0.0 -> 1.1.0" in out and "Not on this USB, stays: absent 1.0.0" not in out, out
    assert "stays: The absent 1.0.0" in out and "The newer" not in out, out
    assert car.calls() == [] and car.tree() == before and not (car.usb / "exports").exists()


def list_unreadable(car):
    """List only names a USB package that cannot be read, as Update does."""
    three(car)
    write(car.usb / "tweaks/first/manifest.conf", "broken\n")
    for mode in ["mode=list", "mode=update"]:
        out = car.run(mode)
        assert "Skipped, not changed (1):\n- The first: its USB package cannot be read." in out, (mode, out)
    car.versions(first="1.0.0", second="1.1.0", third="1.1.0")


def restart_marker(car):
    """The launcher offers a restart only after a run that changed something."""
    manifest = (ROOT / "usb/tweaks/update-all/manifest.conf").read_text(encoding="utf-8")
    assert "\nreboot_required=false\n" in manifest
    three(car)
    marker = "MZD_REBOOT_REQUIRED\n"
    assert marker not in car.run("mode=list")
    assert car.run().count(marker) == 1
    assert marker not in car.run()
    car.patch("first", "1.2.0", requires="nowhere")
    out = car.run()
    assert "Nothing was updated." in out and marker not in out, out


def update(car):
    three(car)
    car.patch("current", "1.0.0"); car.install("current")
    out = car.run()
    assert car.calls() == ["first update 1.1.0", "second update 1.1.0", "third update 1.1.0"], car.calls()
    assert "All done" in out and "Skipped" not in out, out
    # The step being worked on, out of the real number of steps, with the name of the tweak.
    assert car.seen() == ["1|3|Updating The first|", "2|3|Updating The second|", "3|3|Updating The third|"], car.seen()
    assert (car.base / "progress").read_text() == "3\n3\nFinished\n"
    assert "Everything is up to date." in car.run() and car.calls() == []


# --- What fails a pre-check is skipped, the rest is updated -------------------------------------
def skip_conflict(car):
    three(car)
    car.patch("first", "1.1.0", conflicts="second")
    out = car.run()
    car.versions(first="1.0.0", second="1.1.0", third="1.1.0")
    assert "Skipped, not changed (1):\n- The first: " in out and "Conflicting saved installation: second" in out, out
    assert not [call for call in car.calls() if "uninstall" in call], car.calls()


def skip_refusals(car):
    three(car)
    car.patch("first", "1.1.0", firmware="74.00.999")
    car.patch("second", "1.1.0", requires="nowhere")
    car.patch("third", "1.1.0", preflight="true"); write(car.base / "refuse-third", "")
    car.patch("last", "1.0.0"); car.install("last"); car.patch("last", "1.0.1")
    out = car.run()
    car.versions(first="1.0.0", second="1.0.0", third="1.0.0", last="1.0.1")
    assert "Skipped, not changed (3):" in out and "does not support the current firmware" in out, out
    assert "Requires a complete managed installation: nowhere" in out and "Wrong display." in out, out
    assert not [call for call in car.calls() if "uninstall" in call], car.calls()


def linked_store_entry(car):
    """A link in the store blocks every install, also as a conflict: nothing may be removed."""
    two_menus(car, conflicts="ghost")
    (car.store / "ghost").symlink_to(car.base / "nowhere")
    before = car.tree()
    out = car.run(code=1)
    assert "ghost" in out and "Nothing was changed." in out and car.calls() == [] and car.tree() == before, out


# --- Damaged tweaks ----------------------------------------------------------------------------
def incomplete_tweak(car):
    three(car)
    write(car.store / "second/state.conf", "format=1\nstate=failed\n")
    before = car.tree()
    out = car.run(code=1)
    assert "The second: it is in an incomplete state" in out and "keep its configuration" in out and "Nothing was changed." in out, out
    assert car.calls() == [] and car.tree() == before


def damaged_patch(car):
    three(car)
    write(car.base / "second.target", "changed")
    out = car.run()
    car.versions(first="1.1.0", second="1.0.0", third="1.1.0")
    assert "- The second: it is damaged" in out and not [call for call in car.calls() if call.startswith("second")], out


def damaged_menu(car):
    """The healthy menu tweak has a plain update; removing it would trip over the damaged one."""
    car.menu("alpha", "1.0.0"); car.menu("beta", "1.0.0"); car.patch("first", "1.0.0")
    car.install("alpha", "beta", "first")
    car.menu("alpha", "1.1.0"); car.patch("first", "1.1.0")
    write(car.modules / "beta/assets/view.html", "changed")
    out = car.run()
    assert "The alpha: the menu tweak The beta is damaged" in out, out
    car.versions(alpha="1.0.0", beta="1.0.0", first="1.1.0")
    car.intact("alpha")


def damaged_menu_support(car):
    two_menus(car)
    write(car.persist / "mzd-tweaks/gui/runtime/boot.js", "changed")
    out = car.run()
    car.versions(alpha="1.0.0", beta="1.0.0", first="1.1.0")
    assert "is damaged" in out and car.calls() == ["first update 1.1.0"], (out, car.calls())


def damaged_menu_dependent(car):
    """A menu tweak that becomes a patch is pulled into a group: it still shares files with the damaged one."""
    car.patch("base", "1.0.0"); car.menu("alpha", "1.0.0", requires="base"); car.menu("beta", "1.0.0")
    car.install("base", "alpha", "beta")
    shutil.rmtree(car.usb / "tweaks/alpha"); car.patch("alpha", "1.0.0", requires="base"); car.patch("base", "1.1.0")
    write(car.modules / "beta/assets/view.html", "changed")
    out = car.run()
    assert "- The base: The alpha would have to be reinstalled with it, but the menu tweak The beta is damaged." in out, out
    assert car.calls() == [], car.calls()
    car.versions(base="1.0.0", alpha="1.0.0", beta="1.0.0"); car.intact("base", "alpha")


# --- Exit code 2 ---------------------------------------------------------------------------------
def critical_code(car):
    three(car)
    write(car.base / "break-first", "2")
    out = car.run(code=2)
    assert "Do NOT restart" in out and "Broken on purpose." in out and car.calls() == ["first update 1.1.0"], out


def half_changed_is_critical(car):
    """The worker reports 1, but the tweak is left in state=failed."""
    three(car)
    write(car.base / "break-second", "1")
    out = car.run(code=2)
    assert "The second failed during its update" in out and "Do NOT restart" in out, out
    car.versions(first="1.1.0", third="1.0.0")


def signal_is_critical(car):
    three(car)
    write(car.base / "hook", 'kill -TERM "$PPID"\n')
    car.run(code=2)


# --- Reinstalling as a group ------------------------------------------------------------------------
def group(car):
    two_menus(car)
    out = car.run()
    car.versions(alpha="2.0.0", beta="1.0.0", first="1.1.0"); car.intact("alpha", "beta", "first")
    assert not car.pending.exists() and "All done" in out, out
    seen = car.seen()
    assert [line.split("|")[:2] for line in seen] == [[str(n), "5"] for n in range(1, 6)], seen
    assert {line.split("|")[2] for line in seen} == {"Removing The alpha", "Removing The beta", "Installing The alpha",
                                                     "Installing The beta", "Updating The first"}, seen


def group_blocked(car, reason):
    before = {path: data for path, data in car.tree().items() if not path.startswith("mzd-tweaks/installed/first")}
    out = car.run()
    assert reason in out and "- The alpha: " in out, out
    car.versions(alpha="1.0.0", beta="1.0.0", first="1.1.0"); car.intact("alpha", "beta")
    assert car.calls() == ["first update 1.1.0"] and not car.pending.exists(), car.calls()
    after = {path: data for path, data in car.tree().items() if not path.startswith("mzd-tweaks/installed/first")}
    assert before == after


def group_conflict(car):
    two_menus(car, conflicts="first")
    group_blocked(car, "Conflicting saved installation: first")


def group_requires(car):
    two_menus(car, requires="nowhere")
    group_blocked(car, "Requires a complete managed installation: nowhere")


def group_not_on_usb(car):
    two_menus(car)
    shutil.rmtree(car.usb / "tweaks/beta")
    out = car.run()
    assert "The beta would have to be reinstalled with it, but it is not on this USB." in out, out
    car.versions(alpha="1.0.0", beta="1.0.0", first="1.1.0")


def group_preflight(car):
    two_menus(car, preflight="true")
    run = car.usb / "tweaks/beta/run.sh"
    write(run, run.read_text().replace("SELF=", 'if [ "$1" = preflight ]; then printf "block\\tWrong display.\\n"; exit 1; fi\nSELF=', 1))
    group_blocked(car, "Wrong display.")


def group_validate_install(car):
    """validate-install fails for a reason that a reinstall does not solve."""
    two_menus(car)
    run = car.usb / "tweaks/beta/run.sh"
    write(run, run.read_text().replace("mzd_gui_main ", 'mzd_check_prerequisites() { echo "No such vehicle." >&2; return 1; }\nmzd_gui_main '))
    group_blocked(car, "No such vehicle.")


def group_system_check(car):
    """Files of an older MZD Tweaks version block every install."""
    two_menus(car)
    write(car.base / "data/integration/mzd-gui-registry.js", "old")
    before = car.tree()
    out = car.run(code=1)
    assert "Installing is blocked" in out and car.calls() == [] and car.tree() == before, out


def unfinished_installer_update(car):
    """The USB has files of two installer versions: the group must not be removed."""
    two_menus(car)
    write(car.usb / "update/ready", "9.9.9\n"); write(car.usb / "VERSION", "updating\n")
    before = car.tree()
    out = car.run(code=1)
    assert "The MZD Installer update to 9.9.9 is not finished" in out and car.calls() == [] and car.tree() == before, out


def group_space(car):
    two_menus(car)
    car.space(101000)
    out = car.run()
    car.versions(alpha="1.0.0", beta="1.0.0", first="1.0.0")
    assert "space" in out and "Nothing was updated." in out and not [c for c in car.calls() if "uninstall" in c], out


def dependent_tweak(car, **extra):
    """A tweak that others require cannot be updated in place."""
    car.patch("base", "1.0.0"); car.patch("user", "1.0.0", requires="base"); car.patch("other", "1.0.0", paths=[("create", car.base / "shared")])
    write(car.base / "shared", "")
    car.install("base", "user", "other")
    car.patch("base", "1.1.0", **extra)


def group_dependent(car):
    dependent_tweak(car)
    car.run()
    car.versions(base="1.1.0", user="1.0.0", other="1.0.0"); car.intact("base", "user")
    assert car.calls() == ["user uninstall", "base uninstall", "base install", "user install"], car.calls()


def group_path_clash(car):
    dependent_tweak(car, paths=[("create", car.base / "shared")])
    out = car.run()
    assert "A managed file is already used by installed tweak: other" in out and car.calls() == [], (out, car.calls())
    car.versions(base="1.0.0", user="1.0.0", other="1.0.0")


def group_installed_conflict(car):
    """An installed tweak outside the group names a member in its conflicts: the installer would refuse it."""
    car.patch("other", "1.0.0", conflicts="base"); car.patch("user", "1.0.0", requires="base"); car.patch("base", "1.0.0")
    # An older installer did not look at the conflicts of installed tweaks.
    library = car.usb / "lib/packages.sh"; current = library.read_text(encoding="utf-8")
    write(library, current.replace('case " $CONFLICTS " in *" $incoming_id "*)', 'case "" in "$incoming_id")')); assert library.read_text() != current
    car.install("other", "base", "user")
    write(library, current); car.patch("base", "1.1.0")
    out = car.run()
    assert "Installed The other 1.0.0 conflicts with this tweak." in out and car.calls() == [], (out, car.calls())
    car.versions(base="1.0.0", user="1.0.0", other="1.0.0")


def group_settings_paths(car):
    """Which files a tweak owns depends on a saved setting, as in Boot Animation."""
    settings = {"settings": "kind", "setting.kind.type": "choice", "setting.kind.label": "Kind", "setting.kind.default": "one",
                "setting.kind.options": "one two", "setting.kind.labels": "One|Two"}
    def offer(version):
        car.patch("base", version, **settings)
        write(car.usb / "tweaks/base/managed-paths.tsv", f"patch\t{car.base / 'base.target'}\ncreate\t{car.base / 'shared'}\tkind=one\n")
    offer("1.0.0"); car.patch("user", "1.0.0", requires="base"); car.patch("other", "1.0.0", paths=[("create", car.base / "shared")])
    write(car.base / "shared", "")
    result = car.shell(car.usb / "installer-real.sh", "action", "base", "install", "kind=two")
    assert result.returncode == 0, (result.stdout, result.stderr)
    car.install("user", "other"); offer("1.1.0")
    car.run()
    car.versions(base="1.1.0", user="1.0.0", other="1.0.0"); car.intact("base", "user", "other")
    assert "kind=two" in (car.store / "base/package/settings.conf").read_text()


def type_change(car):
    """Like Vehicle Monitor: the same ID turns from a patch into a menu tweak."""
    car.patch("values", "1.0.0"); car.menu("alpha", "1.0.0"); car.install("values", "alpha")
    shutil.rmtree(car.usb / "tweaks/values"); car.menu("values", "2.0.0")
    car.run()
    car.versions(values="2.0.0", alpha="1.0.0"); car.intact("values", "alpha")
    assert car.calls() == ["values uninstall", "values install"], car.calls()


def type_change_conflict(car):
    """Only the tweak with the conflict is left out of the group."""
    two_menus(car)
    car.patch("values", "1.0.0"); shutil.rmtree(car.usb / "tweaks/alpha"); shutil.rmtree(car.usb / "tweaks/beta")
    shutil.rmtree(car.store.parent); (car.base / "first.target").unlink()
    (car.base / "data/integration/developer_mode_GuiConfig.js").unlink(); write(car.base / "start_normal_mode.sh", "#!/bin/sh\n")
    car.menu("alpha", "1.0.0"); car.patch("first", "1.0.0"); car.install("values", "alpha", "first")
    shutil.rmtree(car.usb / "tweaks/values")
    car.menu("alpha", "2.0.0", api=7); car.menu("values", "2.0.0", api=7, conflicts="first")
    out = car.run()
    car.versions(alpha="2.0.0", values="1.0.0", first="1.0.0"); car.intact("alpha", "values", "first")
    assert "- The values: " in out and "Conflicting saved installation: first" in out, out


def old_menu_reader(car):
    """The saved menu tweak does not know a field of the newer manifest, so it is renewed first."""
    library = car.usb / "lib/manifest.sh"
    current = library.read_text(encoding="utf-8")
    car.menu("alpha", "1.0.0"); car.patch("first", "1.0.0")
    write(library, current.replace("|preflight|config.*)", "|config.*)")); assert library.read_text() != current
    car.install("alpha", "first")
    write(library, current); car.patch("first", "1.1.0", preflight="true")
    car.run()
    assert car.calls() == ["alpha uninstall", "alpha install", "first update 1.1.0"], car.calls()
    car.versions(alpha="1.0.0", first="1.1.0"); car.intact("alpha", "first")


# --- Interruptions --------------------------------------------------------------------------------------
def kill_after(car, action):
    write(car.base / "hook", f'case "$*" in *" {action}") rm -f {shlex.quote(str(car.base / "hook"))}; kill -9 "$PPID" ;; esac\n')
    car.run(code=-9)
    write(car.usb / "exports/update-all/kept", "")


def interrupted_removal(car):
    """The power fails after the first of two removals: the second old one must still go."""
    two_menus(car)
    kill_after(car, "uninstall")
    assert sorted(id_ for id_ in ["alpha", "beta"] if car.version(id_)) in (["alpha"], ["beta"])
    assert "Unfinished earlier run: The " in car.run("mode=list")
    out = car.run()
    car.versions(alpha="2.0.0", beta="1.0.0", first="1.1.0"); car.intact("alpha", "beta", "first")
    assert (car.persist / "mzd-tweaks/gui/runtime/api.conf").read_text() == "api=7\n"
    assert not car.pending.exists() and "All done" in out, out
    # One removal, two installs, one update are left.
    assert [line.split("|")[:2] for line in car.seen()] == [["1", "4"], ["2", "4"], ["3", "4"], ["4", "4"]], car.seen()


def interrupted_install(car):
    two_menus(car)
    kill_after(car, "install")
    car.run()
    car.versions(alpha="2.0.0", beta="1.0.0", first="1.1.0"); car.intact("alpha", "beta", "first")
    assert len(car.calls()) == 2 and not [c for c in car.calls() if "uninstall" in c], car.calls()
    assert [line.split("|")[:2] for line in car.seen()] == [["1", "2"], ["2", "2"]], car.seen()


def interrupted_half_change(car):
    """A tweak of the unfinished group is itself half changed: exit code 2 with the way out."""
    two_menus(car)
    kill_after(car, "uninstall")
    left = next(id_ for id_ in ["alpha", "beta"] if car.version(id_))
    write(car.store / left / "state.conf", "format=1\nstate=uninstalling\n")
    out = car.run(code=2)
    assert "keep its configuration if it asks, then Run this again" in out and "Do NOT restart" in out and car.calls() == [], out


def lost_order(car):
    two_menus(car)
    # Interrupted while the group was being saved: nothing had been removed.
    write(car.mark, "0123456789abcdef0123\n")
    write(car.pending / "0123456789abcdef0123/alpha.settings", "")
    assert "Newer on USB: The alpha" in car.run("mode=list")
    kill_after(car, "uninstall")
    (car.list() / "order").unlink()
    assert "Unfinished earlier run: The alpha, The beta" in car.run("mode=list")
    car.run()
    car.versions(alpha="2.0.0", beta="1.0.0", first="1.1.0"); car.intact("alpha", "beta", "first")


def removed_by_hand(car):
    """Interrupted after the first removal, then the user uninstalls the other one: it stays away."""
    two_menus(car)
    kill_after(car, "uninstall")
    left = next(id_ for id_ in ["alpha", "beta"] if car.version(id_))
    ours = "beta" if left == "alpha" else "alpha"
    car.uninstall(left)
    listed = car.run("mode=list")
    assert f"stays uninstalled: The {left}" in listed and f"Unfinished earlier run: The {ours}\n" in listed, listed
    car.run()
    car.versions(**{left: None, ours: {"alpha": "2.0.0", "beta": "1.0.0"}[ours], "first": "1.1.0"}); car.intact(ours, "first")
    assert not car.pending.exists() and not car.mark.exists()
    assert car.calls() == [f"{ours} install", "first update 1.1.0"], car.calls()


def reinstalled_then_removed_by_hand(car):
    """The first one was back already and the user uninstalls it; the second one still has to return."""
    two_menus(car)
    write(car.base / "hook", f'case "$*" in *" install") [ ! -f @/once ] || {{ rm -f @/hook; kill -9 "$PPID"; }}; : > @/once ;; esac\n'
          .replace("@", shlex.quote(str(car.base))))
    car.run(code=-9)
    first = next(call.split()[0] for call in car.calls() if call.endswith(" install"))
    second = "beta" if first == "alpha" else "alpha"
    car.uninstall(second); car.uninstall(first)
    out = car.run()
    assert f"stays uninstalled: The {first}" in out, out
    assert car.version(first) is None and not car.pending.exists() and not car.mark.exists()


def requirement_removed_by_hand(car):
    """A removed tweak cannot return without the one it requires; that must not block every later run."""
    dependent_tweak(car)
    kill_after(car, "uninstall")
    car.uninstall("base")
    out = car.run()
    assert "Not installed again: The user requires The base" in out and car.calls() == [], (out, car.calls())
    car.versions(base=None, user=None, other="1.0.0")
    assert not car.pending.exists() and not car.mark.exists()


def all_removed_by_hand(car):
    """No tweak of the list is noted as removed by the run (all gone by hand): the list is dropped."""
    two_menus(car)
    kill_after(car, "uninstall")
    for path in car.list().glob("*.removing"):
        path.unlink()
    car.uninstall(next(id_ for id_ in ["alpha", "beta"] if car.version(id_)))
    car.run()
    car.versions(alpha=None, beta=None, first="1.1.0")
    assert car.calls() == ["first update 1.1.0"] and not car.pending.exists() and not car.mark.exists(), car.calls()


def other_car(car):
    """The same USB in a car without tweaks installs nothing, and the first car can still finish."""
    two_menus(car)
    kill_after(car, "uninstall")
    saved = {path.name: path.read_bytes() for path in car.list().iterdir()}
    mine, stock = car.base / "first-car", ["persist", "data", "start_normal_mode.sh", "stage_wifi.sh", "first.target"]
    mine.mkdir()
    for name in stock:
        if (car.base / name).exists():
            shutil.move(car.base / name, mine / name)
    (car.base / "persist").mkdir(); (car.base / "data/integration").mkdir(parents=True)
    write(car.base / "start_normal_mode.sh", "#!/bin/sh\n# stock boot script\n")
    for mode in ["mode=list", "mode=update"]:
        out = car.run(mode)
        assert "Ignored, not a list of this car" in out and "The alpha" in out and "The beta" in out and car.calls() == [], (out, car.calls())
    assert not car.tree()
    # An unfinished group of the second car has its own list.
    car.patch("base", "1.0.0"); car.patch("user", "1.0.0", requires="base"); car.install("base", "user"); car.patch("base", "1.1.0")
    kill_after(car, "uninstall")
    car.run()
    car.versions(base="1.1.0", user="1.0.0", alpha=None, beta=None)
    for name in stock:
        path = car.base / name
        if path.is_dir():
            shutil.rmtree(path)
        elif path.exists():
            path.unlink()
        if (mine / name).exists():
            shutil.move(mine / name, path)
    assert {path.name: path.read_bytes() for path in car.list().iterdir()} == saved
    car.run()
    car.versions(alpha="2.0.0", beta="1.0.0", first="1.1.0"); car.intact("alpha", "beta", "first")
    assert not car.pending.exists() and not car.mark.exists()


def restored_system(car):
    """Restore System took everything away, the mark included: nothing comes back."""
    two_menus(car)
    kill_after(car, "uninstall")
    for id_ in ["alpha", "beta", "first"]:
        if car.version(id_):
            car.uninstall(id_)
    # Its own leftover search has to find the mark.
    probe = car.shell("-c", f'ROOT={shlex.quote(str(car.usb))}; RESTORE_SCOPE=tweaks; . "$ROOT/lib/defines.sh"; . "$ROOT/lib/manifest.sh"; '
                      '. "$ROOT/lib/packages.sh"; . "$ROOT/lib/restore.sh"; mzd_restore_leftover_candidates')
    assert f"mzd\t{car.mark}" in probe.stdout.splitlines(), (probe.stdout, probe.stderr)
    car.mark.unlink()
    out = car.run()
    assert "Ignored, not a list of this car" in out and car.calls() == [], (out, car.calls())


SCENARIOS = [manifest, command_line, list_only, list_unreadable, restart_marker, update, skip_conflict, skip_refusals, linked_store_entry, incomplete_tweak, damaged_patch,
             damaged_menu, damaged_menu_support, damaged_menu_dependent, critical_code, half_changed_is_critical, signal_is_critical, group,
             group_conflict, group_requires, group_not_on_usb, group_preflight, group_validate_install, group_system_check,
             unfinished_installer_update, group_installed_conflict, group_settings_paths,
             group_space, group_dependent, group_path_clash, type_change, type_change_conflict, old_menu_reader,
             interrupted_removal, interrupted_install, interrupted_half_change, lost_order,
             removed_by_hand, reinstalled_then_removed_by_hand, requirement_removed_by_hand, all_removed_by_hand,
             other_car, restored_system]

for scenario in shard(SCENARIOS):
    if sys.argv[1:] and scenario.__name__ not in sys.argv[1:]:
        continue
    with tempfile.TemporaryDirectory(prefix="cmu-update-all-") as directory:
        car = Car(Path(directory).resolve())
        scenario(car)
        assert not list((car.base / "tmp").glob("mzd-packages.lock")), "package lock left behind"
        assert not list(car.store.glob(".stage-*")), "staged copy left behind"
    print("ok", scenario.__name__, flush=True)
print("UPDATE_ALL_CONTRACT_PASSED")
