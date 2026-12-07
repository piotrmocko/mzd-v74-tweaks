"""Scripts Runner entrypoint: manifest/settings discovery, USB scripts/*.sh execution, exit codes and last output line."""

from contextlib import contextmanager
from pathlib import Path
import os
import shlex
import shutil
import subprocess
import tempfile
import time

from cases import CASES

ROOT = Path(__file__).resolve().parents[2]
SHELL = "C:/Program Files/Git/bin/bash.exe" if os.name == "nt" else "/bin/sh"
assert {name for name, runner in CASES.items() if runner == "scripts-runner-command"} == {"scripts-runner"}


def shell_path(path):
    text = Path(path).resolve().as_posix()
    return "/" + text[0].lower() + text[2:] if len(text) > 1 and text[1] == ":" else text


def write(path, text, mode=0o644):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8", newline="\n")
    path.chmod(mode)


@contextmanager
def moved_away(path):
    hidden = path.with_name(path.name + ".moved")
    path.rename(hidden)
    try:
        yield
    finally:
        hidden.rename(path)


@contextmanager
def replaced(path, text, mode=0o644):
    old_text, old_mode = path.read_text(encoding="utf-8"), path.stat().st_mode
    write(path, text, mode)
    try:
        yield
    finally:
        write(path, old_text, old_mode)


class FakeUsb:
    """Private USB tree with real installer.sh, lib/, and tweaks/scripts-runner/."""

    def __init__(self, base):
        self.base = base
        self.usb = base / "usb"
        self.session = base / "session"
        self.session.mkdir()
        self.persist = base / "persist"
        self.persist.mkdir()
        self.mounts = base / "mounts"
        self.version = base / "version.ini"

        shutil.copytree(ROOT / "usb/lib", self.usb / "lib")
        shutil.copytree(ROOT / "usb/tweaks/scripts-runner", self.usb / "tweaks/scripts-runner")
        shutil.copy2(ROOT / "usb/installer.sh", self.usb / "installer.sh")
        (self.usb / "installer.sh").chmod(0o755)

        write(self.version, 'JCI_SW_VER="MAZ_CMU-150_74.00.324"\n')
        write(self.mounts, f"/dev/test {shell_path(self.persist)} relfs rw 0 0\n")

        self.worker = self.usb / "tweaks/scripts-runner/run.sh"
        write(
            self.worker,
            self.worker.read_text(encoding="utf-8").replace("/jci/version.ini", shell_path(self.version)),
            0o755,
        )
        pkg = self.usb / "lib/packages.sh"
        write(
            pkg,
            pkg.read_text(encoding="utf-8")
            .replace("MZD_PACKAGE_STORE=/tmp/mnt/data_persist/mzd-tweaks/installed", "MZD_PACKAGE_STORE=" + shlex.quote(shell_path(self.persist / "installed")))
            .replace("MZD_PACKAGE_MOUNT=/tmp/mnt/data_persist", "MZD_PACKAGE_MOUNT=" + shlex.quote(shell_path(self.persist)))
            .replace("MZD_PACKAGE_MOUNTS=/proc/mounts", "MZD_PACKAGE_MOUNTS=" + shlex.quote(shell_path(self.mounts)))
            .replace("MZD_PACKAGE_LOCK=/tmp/mzd-packages.lock", "MZD_PACKAGE_LOCK=" + shlex.quote(shell_path(base / "lock")))
            .replace("/jci/version.ini", shell_path(self.version)),
            0o755,
        )

        self.scripts_dir = self.usb / "scripts"
        self.env = dict(os.environ, INSTALLER_STATE=shell_path(self.session))

    def run_worker(self, args, expected_code, expected_stdout=None):
        result = subprocess.run(
            [SHELL, shell_path(self.worker)] + args,
            capture_output=True,
            text=True,
            timeout=30,
            env=self.env,
        )
        assert result.returncode == expected_code, (args, result.returncode, result.stdout, result.stderr)
        if expected_stdout is not None:
            assert result.stdout == expected_stdout, (args, result.stdout)
        return result

    def run_installer(self, args, expected_code=0):
        command = "exec /bin/sh " + " ".join(shlex.quote(a) for a in [shell_path(self.usb / "installer.sh"), *args])
        result = subprocess.run(
            [SHELL, "-c", command],
            capture_output=True,
            text=True,
            timeout=30,
            env=self.env,
        )
        assert result.returncode == expected_code, (args, result.returncode, result.stdout, result.stderr)
        return result


def test_usage_and_arguments(fx):
    fx.run_worker([], 0)
    fx.run_worker(["--help"], 0)
    fx.run_worker(["-h"], 0)
    fx.run_worker(["status", "extra"], 1, "")
    fx.run_worker(["settings", "extra"], 1, "")
    fx.run_worker(["install"], 1, "")
    fx.run_worker(["uninstall"], 1, "")


def test_empty_and_missing_scripts_dir(fx):
    r = fx.run_worker(["status"], 0, "unavailable\n")
    assert "No .sh scripts found" in r.stderr

    s = fx.run_worker(["settings"], 0)
    assert "setting.script.options=none\n" in s.stdout
    assert "setting.script.labels=No scripts found\n" in s.stdout
    assert "setting.script.default=none\n" in s.stdout
    assert "script=none\n" in s.stdout

    r = fx.run_worker(["run"], 1, "")
    assert "No .sh scripts found" in r.stderr

    # Empty scripts/ directory and non-.sh files / dotfiles / symlinks are ignored
    fx.scripts_dir.mkdir()
    write(fx.scripts_dir / "readme.txt", "not a script\n")
    write(fx.scripts_dir / ".hidden.sh", "#!/bin/sh\necho hidden\n")
    write(fx.base / "outside.sh", "#!/bin/sh\necho outside\n")
    os.symlink(fx.base / "outside.sh", fx.scripts_dir / "linked.sh")

    r = fx.run_worker(["status"], 0, "unavailable\n")
    assert "No .sh scripts found" in r.stderr
    info = fx.run_installer(["settings-info", "scripts-runner"]).stdout
    assert "setting.script.options=none\n" in info
    assert "setting.script.labels=No scripts found\n" in info
    assert "value.script=none\n" in info


def test_firmware_checks(fx):
    write(fx.scripts_dir / "ok.sh", "#!/bin/sh\necho ok\n")
    assert fx.run_worker(["status"], 0, "uninstalled\n").stderr == ""

    with replaced(fx.version, 'JCI_SW_VER="MAZ_CMU-150_99.00.000"\n'):
        r = fx.run_worker(["status"], 0, "unavailable\n")
        assert "Requires firmware" in r.stderr
        r = fx.run_worker(["run"], 1, "")
        assert "Requires firmware" in r.stderr

    with moved_away(fx.version):
        fx.run_worker(["status"], 1, "")
        fx.run_worker(["run"], 1, "")


def test_discovery_execution_and_exit_codes(fx):
    write(
        fx.scripts_dir / "01-hello.sh",
        "#!/bin/sh\necho first line\necho ''\necho 'second and last line'\necho '   '\nexit 0\n",
    )
    write(
        fx.scripts_dir / "My Script.sh",
        "#!/bin/sh\necho starting\necho 'stderr failure detail' >&2\nexit 2\n",
    )
    write(
        fx.scripts_dir / "silent.sh",
        "#!/bin/sh\nexit 0\n",
    )
    write(
        fx.scripts_dir / "z-fail42.sh",
        "#!/bin/sh\nprintf 'line-a\\r\\nline-b\\r\\n'\nexit 42\n",
    )

    assert fx.run_worker(["status"], 0, "uninstalled\n").stderr == ""

    # settings-info returns deterministic LC_ALL=C sorted options and exact filenames as labels
    info = fx.run_installer(["settings-info", "scripts-runner"]).stdout
    assert "settings_saved=false\n" in info
    assert "setting.script.options=s1 s2 s3 s4\n" in info
    assert "setting.script.labels=01-hello.sh|My Script.sh|silent.sh|z-fail42.sh\n" in info
    assert "setting.script.default=s1\n" in info
    assert "value.script=s1\n" in info

    # Run via installer.sh action (s1: exit 0 with multi-line output and trailing blank line)
    r = fx.run_installer(["action", "scripts-runner", "run", "script=s1"], 0)
    assert r.stdout == "Script: 01-hello.sh\nExit code: 0\nLast output: second and last line\n", r.stdout

    # Run via installer.sh action (s2: filename with space, script exits 2 -> worker exits 1, NEVER 2!)
    r = fx.run_installer(["action", "scripts-runner", "run", "script=s2"], 1)
    assert r.stdout == "Script: My Script.sh\nExit code: 2\nLast output: stderr failure detail\n", r.stdout

    # Silent script omits Last output line
    r = fx.run_installer(["action", "scripts-runner", "run", "script=s3"], 0)
    assert r.stdout == "Script: silent.sh\nExit code: 0\n", r.stdout

    # Direct CLI invocation of run.sh with exit 42 and CRLF output
    r = fx.run_worker(["run", "script=s4"], 1)
    assert r.stdout == "Script: z-fail42.sh\nExit code: 42\nLast output: line-b\n", r.stdout

    # Invalid token is rejected by settings validation
    r = fx.run_installer(["action", "scripts-runner", "run", "script=s99"], 1)
    assert not r.stdout and "Settings:" in r.stderr


def test_background_job_start_run(fx):
    write(fx.scripts_dir / "a.sh", "#!/bin/sh\necho from-a\n")
    write(fx.scripts_dir / "b.sh", "#!/bin/sh\necho from-b\n")

    token = fx.run_installer(["start-run", "scripts-runner", "script=s2"], 0).stdout.strip()
    assert token.startswith("job."), token

    status = ""
    for _ in range(100):
        status = fx.run_installer(["job-status", token], 0).stdout
        if status.startswith("done\n"):
            break
        time.sleep(0.05)
    assert status == "done\n0\n", status

    out = fx.run_installer(["job-output", token, "stdout"], 0).stdout
    err = fx.run_installer(["job-output", token, "stderr"], 0).stdout
    assert out == "Script: b.sh\nExit code: 0\nLast output: from-b\n", out
    assert err == "", err
    assert not (fx.session / "active-job").exists()


TESTS = [
    test_usage_and_arguments,
    test_empty_and_missing_scripts_dir,
    test_firmware_checks,
    test_discovery_execution_and_exit_codes,
    test_background_job_start_run,
]

for test in TESTS:
    with tempfile.TemporaryDirectory(prefix="cmu-scripts-runner-") as directory:
        test(FakeUsb(Path(directory)))

print(
    "SCRIPTS_RUNNER_CONTRACT_PASSED: %d groups: usage, empty scripts, firmware, discovery/execution/exit codes, background job."
    % len(TESTS)
)
