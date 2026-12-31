"""Scripts Runner entrypoint: manifest/settings discovery, USB scripts/*.sh execution, exit codes and last output line."""

from contextlib import contextmanager
from pathlib import Path
import hashlib
import os
import shlex
import shutil
import signal
import subprocess
import tempfile
import time

from cases import CASES
from limits import limit, tries

ROOT = Path(__file__).resolve().parents[2]
SHELL = "C:/Program Files/Git/bin/bash.exe" if os.name == "nt" else "/bin/sh"
assert {name for name, runner in CASES.items() if runner == "scripts-runner-command"} == {"scripts-runner"}


def shell_path(path):
    text = Path(path).resolve().as_posix()
    return "/" + text[0].lower() + text[2:] if len(text) > 1 and text[1] == ":" else text


def script_token(name):
    return "s_" + hashlib.md5(name.encode("utf-8")).hexdigest()[:16]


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
        rpt = self.usb / "lib/report.sh"
        write(rpt, rpt.read_text(encoding="utf-8").replace("/jci/version.ini", shell_path(self.version)), 0o755)

        self.scripts_dir = self.usb / "scripts"
        self.env = dict(os.environ, INSTALLER_STATE=shell_path(self.session))

    def run_worker(self, args, expected_code, expected_stdout=None):
        result = subprocess.run(
            [SHELL, shell_path(self.worker)] + args,
            capture_output=True,
            text=True,
            timeout=limit(30),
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
            timeout=limit(30),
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
    tok = script_token("ok.sh")
    assert fx.run_worker(["status"], 0, "uninstalled\n").stderr == ""

    # firmware=any: unsupported or unreadable firmware never blocks status or run.
    with replaced(fx.version, 'JCI_SW_VER="MAZ_CMU-150_99.00.000"\n'):
        assert fx.run_worker(["status"], 0, "uninstalled\n").stderr == ""
        r = fx.run_worker(["run", f"script={tok}"], 0)
        assert r.stdout == "Script: ok.sh\nExit code: 0\nLast output: ok\n", r.stdout

    with moved_away(fx.version):
        assert fx.run_worker(["status"], 0, "uninstalled\n").stderr == ""
        r = fx.run_worker(["run", f"script={tok}"], 0)
        assert r.stdout == "Script: ok.sh\nExit code: 0\nLast output: ok\n", r.stdout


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

    t1 = script_token("01-hello.sh")
    t2 = script_token("My Script.sh")
    t3 = script_token("silent.sh")
    t4 = script_token("z-fail42.sh")

    # settings-info returns deterministic LC_ALL=C sorted filename-hash options and exact filenames as labels
    info = fx.run_installer(["settings-info", "scripts-runner"]).stdout
    assert "settings_saved=false\n" in info
    assert f"setting.script.options={t1} {t2} {t3} {t4}\n" in info
    assert "setting.script.labels=01-hello.sh|My Script.sh|silent.sh|z-fail42.sh\n" in info
    assert f"setting.script.default={t1}\n" in info
    assert f"value.script={t1}\n" in info
    assert "setting.timeout.options=30 60 300 0\n" in info
    assert "value.timeout=60\n" in info

    # Run via installer.sh action (s1: exit 0 with multi-line output and trailing blank line)
    r = fx.run_installer(["action", "scripts-runner", "run", f"script={t1}"], 0)
    assert r.stdout == "Script: 01-hello.sh\nExit code: 0\nLast output: second and last line\n", r.stdout

    # Run via installer.sh action (s2: filename with space, script exits 2 -> worker exits 1, NEVER 2!)
    r = fx.run_installer(["action", "scripts-runner", "run", f"script={t2}"], 1)
    assert r.stdout == "Script: My Script.sh\nExit code: 2\nLast output: stderr failure detail\n", r.stdout

    # Silent script omits Last output line
    r = fx.run_installer(["action", "scripts-runner", "run", f"script={t3}"], 0)
    assert r.stdout == "Script: silent.sh\nExit code: 0\n", r.stdout

    # Direct CLI invocation of run.sh with exit 42 and CRLF output
    r = fx.run_worker(["run", f"script={t4}"], 1)
    assert r.stdout == "Script: z-fail42.sh\nExit code: 42\nLast output: line-b\n", r.stdout

    # Invalid or legacy positional token is rejected by settings validation
    for bad_token in ("s_0000000000000000", "s1"):
        r = fx.run_installer(["action", "scripts-runner", "run", f"script={bad_token}"], 1)
        assert not r.stdout and "Settings:" in r.stderr


def test_background_job_start_run(fx):
    write(fx.scripts_dir / "a.sh", "#!/bin/sh\necho from-a\n")
    write(fx.scripts_dir / "b.sh", "#!/bin/sh\necho from-b\n")

    token = fx.run_installer(["start-run", "scripts-runner", f"script={script_token('b.sh')}"], 0).stdout.strip()
    assert token.startswith("job."), token

    status = ""
    for _ in range(tries(100, 0.05)):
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


def test_swapped_and_modified_scripts_dir(fx):
    write(fx.scripts_dir / "a.sh", "#!/bin/sh\necho ran-a\n")
    write(fx.scripts_dir / "b.sh", "#!/bin/sh\necho ran-b\n")

    tok_b = script_token("b.sh")
    info = fx.run_installer(["settings-info", "scripts-runner"]).stdout
    assert tok_b in info

    # Adding a script that sorts earlier does not shift tok_b away from b.sh
    write(fx.scripts_dir / "00-first.sh", "#!/bin/sh\necho ran-00-first\n")
    r = fx.run_installer(["action", "scripts-runner", "run", f"script={tok_b}"], 0)
    assert r.stdout == "Script: b.sh\nExit code: 0\nLast output: ran-b\n", r.stdout

    # Removing b.sh and adding a replacement rejects the stale token instead of running another script
    (fx.scripts_dir / "b.sh").unlink()
    write(fx.scripts_dir / "c.sh", "#!/bin/sh\necho ran-c\n")
    r = fx.run_installer(["action", "scripts-runner", "run", f"script={tok_b}"], 1)
    assert not r.stdout and "Settings:" in r.stderr
    r = fx.run_installer(["start-run", "scripts-runner", f"script={tok_b}"], 1)
    assert not r.stdout and "Settings:" in r.stderr
    assert not (fx.session / "active-job").exists()


def test_pipe_and_cap_64_scripts(fx):
    write(fx.scripts_dir / "pipe|test.sh", "#!/bin/sh\necho from-pipe\n")
    for i in range(1, 71):
        write(fx.scripts_dir / f"script_{i:02d}.sh", f"#!/bin/sh\necho s{i:02d}\n")

    info = fx.run_installer(["settings-info", "scripts-runner"]).stdout
    options_line = next(line for line in info.splitlines() if line.startswith("setting.script.options="))
    labels_line = next(line for line in info.splitlines() if line.startswith("setting.script.labels="))
    options = options_line.split("=", 1)[1].split(" ")
    labels = labels_line.split("=", 1)[1].split("|")
    assert len(options) == 64 and len(labels) == 64
    assert labels[0] == "pipe_test.sh"
    assert labels[-1] == "script_63.sh"
    assert "script_64.sh" not in labels

    r = fx.run_installer(["action", "scripts-runner", "run", f"script={script_token('pipe|test.sh')}"], 0)
    assert r.stdout == "Script: pipe|test.sh\nExit code: 0\nLast output: from-pipe\n", r.stdout

    r = fx.run_installer(["action", "scripts-runner", "run", f"script={script_token('script_63.sh')}"], 0)
    assert r.stdout == "Script: script_63.sh\nExit code: 0\nLast output: s63\n", r.stdout

    r = fx.run_installer(["action", "scripts-runner", "run", f"script={script_token('script_64.sh')}"], 1)
    assert not r.stdout and "Settings:" in r.stderr


def test_stdin_redirect_and_clean_env(fx):
    write(
        fx.scripts_dir / "envcheck.sh",
        "#!/bin/sh\n"
        "if IFS= read -r line; then echo unexpected:$line; exit 1; fi\n"
        'echo "vars=${MZD_SETTINGS_FILE:-}.${MZD_SETTINGS_LIVE:-}.${MZD_PROGRESS_FILE:-}.${INSTALLER_STATE:-}.${INSTALLER_LOG:-}"\n',
    )
    tok = script_token("envcheck.sh")
    r = fx.run_installer(["action", "scripts-runner", "run", f"script={tok}"], 0)
    assert r.stdout == "Script: envcheck.sh\nExit code: 0\nLast output: vars=....\n", r.stdout


def test_timeout_enforcement(fx):
    write(fx.scripts_dir / "hang.sh", "#!/bin/sh\necho before-sleep\nsleep 30\necho after-sleep\n")
    write(fx.scripts_dir / "fast.sh", "#!/bin/sh\necho fast-done\n")

    manifest_path = fx.usb / "tweaks/scripts-runner/manifest.conf"
    manifest_orig = manifest_path.read_text(encoding="utf-8")
    manifest_fast_timeout = manifest_orig.replace(
        "setting.timeout.options=30 60 300 0\n",
        "setting.timeout.options=1 30 60 300 0\n",
    ).replace(
        "setting.timeout.labels=30 seconds|1 minute|5 minutes|No limit\n",
        "setting.timeout.labels=1 second|30 seconds|1 minute|5 minutes|No limit\n",
    )

    with replaced(manifest_path, manifest_fast_timeout):
        token = fx.run_installer(
            ["start-run", "scripts-runner", f"script={script_token('hang.sh')}", "timeout=1"],
            0,
        ).stdout.strip()
        status = ""
        for _ in range(tries(100, 0.1)):
            status = fx.run_installer(["job-status", token], 0).stdout
            if status.startswith("done\n"):
                break
            time.sleep(0.1)
        assert status == "done\n1\n", status

        out = fx.run_installer(["job-output", token, "stdout"], 0).stdout
        err = fx.run_installer(["job-output", token, "stderr"], 0).stdout
        assert out == "Script: hang.sh\nTimed out after 1s\nLast output: before-sleep\n", out
        assert "Script timed out after 1 seconds." in err, err
        assert not (fx.session / "active-job").exists()

    # timeout=0 ("No limit") runs normally
    r = fx.run_installer(["action", "scripts-runner", "run", f"script={script_token('fast.sh')}", "timeout=0"], 0)
    assert r.stdout == "Script: fast.sh\nExit code: 0\nLast output: fast-done\n", r.stdout


def process_running(pid):
    try:
        state = Path(f"/proc/{pid}/stat").read_text(encoding="utf-8").rsplit(")", 1)[1].split()[0]
    except (FileNotFoundError, ProcessLookupError):
        return False
    return state != "Z"


def test_watchdog_stops_with_script(fx):
    """A TERM sent while the watchdog starts can get lost, so stopping it must not depend on TERM."""
    real_sleep = shlex.quote(shutil.which("sleep"))
    pid_file = fx.base / "sleep.pid"
    bins = fx.base / "bin"
    write(bins / "sleep", f"#!/bin/sh\ntrap '' TERM INT\necho $$ > {shlex.quote(shell_path(pid_file))}\nexec {real_sleep} \"$@\"\n", 0o755)
    write(fx.scripts_dir / "wait.sh", f"#!/bin/sh\nwhile [ ! -s {shlex.quote(shell_path(pid_file))} ]; do {real_sleep} 1; done\necho ready\n")
    fx.env["PATH"] = shell_path(bins) + ":" + fx.env["PATH"]

    r = fx.run_worker(["run", f"script={script_token('wait.sh')}", "timeout=300"], 0)
    assert r.stdout == "Script: wait.sh\nExit code: 0\nLast output: ready\n", r.stdout
    assert r.stderr == "", r.stderr
    pid = int(pid_file.read_text(encoding="utf-8"))
    for _ in range(tries(20, 0.1)):
        if not process_running(pid):
            break
        time.sleep(0.1)
    if process_running(pid):
        os.kill(pid, signal.SIGKILL)
        raise AssertionError("The time limit's sleep outlived the script.")


TESTS = [
    test_usage_and_arguments,
    test_empty_and_missing_scripts_dir,
    test_firmware_checks,
    test_discovery_execution_and_exit_codes,
    test_background_job_start_run,
    test_swapped_and_modified_scripts_dir,
    test_pipe_and_cap_64_scripts,
    test_stdin_redirect_and_clean_env,
    test_timeout_enforcement,
    test_watchdog_stops_with_script,
]

for test in TESTS:
    with tempfile.TemporaryDirectory(prefix="cmu-scripts-runner-") as directory:
        test(FakeUsb(Path(directory)))

print(
    "SCRIPTS_RUNNER_CONTRACT_PASSED: %d groups: usage, empty scripts, firmware, discovery/execution/exit codes, background job, time limit."
    % len(TESTS)
)
