"""Real aio-restore entrypoint and adapted upstream restore script on synthetic filesystems."""
from contextlib import contextmanager
from pathlib import Path
import hashlib
import os
import re
import shlex
import shutil
import subprocess
import tempfile
import time

from cases import CASES

ROOT = Path(__file__).resolve().parents[2]
SHELL = "C:/Program Files/Git/bin/bash.exe" if os.name == "nt" else "/bin/sh"
assert {name for name, runner in CASES.items() if runner == "aio-restore-command"} == {"aio-restore"}


def bp(path):
    text = Path(path).resolve().as_posix()
    return "/" + text[0].lower() + text[2:] if len(text) > 1 and text[1] == ":" else text


def write(path, text, mode=0o755):
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.is_symlink():
        path.unlink()
    path.write_text(text, encoding="utf-8", newline="\n")
    path.chmod(mode)


def md5_bytes(data):
    return hashlib.md5(data).hexdigest()


@contextmanager
def replaced(path, text, mode=0o755):
    old_text, old_mode = path.read_text(encoding="utf-8"), path.stat().st_mode
    write(path, text, mode)
    try:
        yield
    finally:
        write(path, old_text, old_mode)


class FakeAioEnv:
    """Isolated USB and synthetic CMU filesystem for aio-restore tests."""

    def __init__(self, base):
        self.base = Path(base)
        self.usb = self.base / "usb"
        self.sysroot = self.base / "sysroot"
        self.bins = self.base / "bin"
        self.locks = self.base / "locks"
        self.session = self.base / "session"
        self.events = self.base / "events"
        self.mounts = self.base / "mounts"
        self.watchdog = self.base / "watchdog"
        self.version = self.base / "version"
        for p in [self.usb, self.sysroot, self.bins, self.locks, self.session]:
            p.mkdir(parents=True, exist_ok=True)

        shutil.copytree(ROOT / "usb/lib", self.usb / "lib")
        shutil.copytree(ROOT / "usb/tweaks/aio-restore", self.usb / "tweaks/aio-restore")
        shutil.copy2(ROOT / "usb/installer.sh", self.usb / "installer.sh")
        (self.usb / "installer.sh").chmod(0o755)

        oem_dst = self.usb / "tweaks/restore-originals/assets/oem-catalog.tsv"
        oem_dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(ROOT / "usb/tweaks/restore-originals/assets/oem-catalog.tsv", oem_dst)

        cam_dst = self.usb / "tweaks/remove-safety-warnings/assets/camera-images.tsv"
        cam_dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(ROOT / "usb/tweaks/remove-safety-warnings/assets/camera-images.tsv", cam_dst)

        for d in [
            "jci/scripts",
            "jci/nng/ux",
            "jci/sm",
            "jci/gui/apps/system/js",
            "jci/gui/apps/system/controls/MainMenu/js",
            "jci/gui/apps/system/controls/MainMenu/css",
            "jci/gui/apps/system/controls/OffScreen/images",
            "jci/gui/apps/diag/js",
            "jci/gui/apps/diag/controls/Test/js",
            "jci/gui/apps/diag/controls/Test/css",
            "jci/gui/apps/ecoenergy/controls/FuelConsumption/css",
            "jci/gui/apps/ecoenergy/controls/FuelConsumption/images",
            "jci/gui/apps/ecoenergy/controls/FuelConsumption/js",
            "jci/gui/apps/usbaudio/js",
            "jci/gui/apps/phone/js",
            "jci/gui/common/controls/List2/js",
            "jci/gui/common/controls/List2/css",
            "jci/gui/common/controls/StatusBar/js",
            "jci/gui/common/controls/StatusBar/css",
            "jci/gui/common/controls/StatusBar/images",
            "jci/gui/common/controls/Sbn/css",
            "jci/gui/common/controls/Ump3/css",
            "jci/gui/common/controls/Ump3/images",
            "jci/gui/common/controls/NowPlaying4/css",
            "jci/gui/common/controls/NowPlaying4/js",
            "jci/gui/common/controls/NowPlaying4/images",
            "jci/gui/common/controls/InCall2/images",
            "jci/gui/common/js",
            "jci/gui/common/css",
            "jci/gui/common/images",
            "jci/gui/framework/js",
            "jci/opera/opera_dir/userjs",
            "jci/opera/opera_home/pstorage",
            "jci/settings/configurations",
            "jci/resources",
            "jci/nativegui/images/HorizontalSensors",
            "jci/nativegui/images/VerticalSensors",
            "jci/nativegui/images/MiniView",
            "etc",
            "data",
            "usr/lib/gstreamer-0.10",
            "tmp/mnt/resources/dev/org_files",
            "tmp/mnt/resources/aio",
            "tmp/mnt/data_persist/mzd-tweaks/installed",
            "tmp/mnt/data_persist/dev/bin",
            "tmp/mnt/data",
            "mnt/sd_nav/content/speedcam",
        ]:
            (self.sysroot / d).mkdir(parents=True, exist_ok=True)

        write(self.version, 'JCI_SW_VER="MAZ_CMU-150_74.00.324"\n', 0o644)
        write(self.watchdog, "0\n", 0o644)
        self.reset_mounts()

        self.worker = self.usb / "tweaks/aio-restore/run.sh"
        self.full_restore = self.usb / "tweaks/aio-restore/assets/full-restore.sh"
        self._patch_scripts()
        self._install_fake_bins()
        self.env = dict(
            os.environ,
            INSTALLER_STATE=bp(self.session),
            PATH=bp(self.bins) + ":/usr/bin:/bin:/usr/sbin:/sbin",
        )

    def reset_mounts(self):
        write(
            self.mounts,
            "\n".join(
                [
                    f"/dev/sdb1 {bp(self.usb)} vfat rw 0 0",
                    f"/dev/mmcblk0p1 {bp(self.sysroot)} ext3 ro 0 0",
                    f"/dev/mmcblk0p2 {bp(self.sysroot / 'tmp/mnt/resources')} ext3 ro 0 0",
                    f"/dev/mmcblk0p3 {bp(self.sysroot / 'tmp/mnt/data_persist')} ext3 rw 0 0",
                    f"/dev/mmcblk0p4 {bp(self.sysroot / 'tmp/mnt/data')} ext3 ro 0 0",
                ]
            )
            + "\n",
            0o644,
        )

    def _patch_scripts(self):
        sr = bp(self.sysroot)
        pkg_store = sr + "/tmp/mnt/data_persist/mzd-tweaks/installed"
        pkg_mount = sr + "/tmp/mnt/data_persist"

        for lib in (self.usb / "lib").glob("*.sh"):
            text = lib.read_text(encoding="utf-8")
            text = (
                text.replace("/jci/version.ini", bp(self.version))
                .replace("/proc/mounts", bp(self.mounts))
                .replace("/sys/class/gpio/Watchdog\\ Disable/value", shlex.quote(bp(self.watchdog)))
                .replace("/tmp/mnt/sd[a-z][0-9]*|/mnt/sd[a-z][0-9]*", shlex.quote(bp(self.usb)))
                .replace("MZD_PACKAGE_STORE=/tmp/mnt/data_persist/mzd-tweaks/installed", "MZD_PACKAGE_STORE=" + shlex.quote(pkg_store))
                .replace("MZD_PACKAGE_MOUNT=/tmp/mnt/data_persist", "MZD_PACKAGE_MOUNT=" + shlex.quote(pkg_mount))
                .replace("MZD_PACKAGE_MOUNTS=/proc/mounts", "MZD_PACKAGE_MOUNTS=" + shlex.quote(bp(self.mounts)))
                .replace("MZD_PACKAGE_LOCK=/tmp/mzd-packages.lock", "MZD_PACKAGE_LOCK=" + shlex.quote(bp(self.locks / "packages.lock")))
            )
            write(lib, text, 0o644)

        worker_text = self.worker.read_text(encoding="utf-8")
        worker_text = (
            worker_text.replace(
                "#!/bin/sh\n",
                "#!/bin/sh\nPATH=" + shlex.quote(bp(self.bins) + ":/usr/bin:/bin:/usr/sbin:/sbin") + "\nexport PATH\n",
                1,
            )
            .replace("/jci/version.ini", bp(self.version))
            .replace("/proc/mounts", bp(self.mounts))
            .replace("/tmp/mzd-restore-originals.lock", bp(self.locks / "restore.lock"))
            .replace(
                "for target_dir in / /jci /etc /usr/lib /tmp/mnt/resources /tmp/mnt/data_persist /tmp/mnt/data; do",
                "for target_dir in "
                + " ".join(
                    shlex.quote(x)
                    for x in [
                        sr,
                        sr + "/tmp/mnt/resources",
                        sr + "/tmp/mnt/data_persist",
                        sr + "/tmp/mnt/data",
                    ]
                )
                + "; do",
            )
            .replace("STAGE_WIFI='/jci/scripts/stage_wifi.sh'", "STAGE_WIFI=" + shlex.quote(sr + "/jci/scripts/stage_wifi.sh"))
            .replace("NEW_BKUP_DIR='/tmp/mnt/resources/dev/org_files'", "NEW_BKUP_DIR=" + shlex.quote(sr + "/tmp/mnt/resources/dev/org_files"))
        )
        write(self.worker, worker_text, 0o755)

        fr_text = self.full_restore.read_text(encoding="utf-8")
        fr_text = re.sub(
            r'(^|[\s"\'=])/(jci|etc|data|usr/lib|tmp/mnt|mnt/sd_nav)/',
            lambda m: f"{m.group(1)}{sr}/{m.group(2)}/",
            fr_text,
        )
        # Keep literal AIO stage_wifi pattern unrewritten so real CMU lines match.
        fr_text = fr_text.replace('index($0, "' + sr + '/tmp/mnt/resources/aio/")', 'index($0, "/tmp/mnt/resources/aio/")')
        write(self.full_restore, fr_text, 0o755)

    def _install_fake_bins(self):
        write(
            self.bins / "df",
            f"""#!/bin/sh
if [ -f {shlex.quote(bp(self.base / 'low-space'))} ]; then
  printf 'Filesystem 1024-blocks Used Available Capacity Mounted\\nmock 99999999 99998975 1024 99%% usb\\n'
else
  printf 'Filesystem 1024-blocks Used Available Capacity Mounted\\nmock 99999999 1 99999998 1%% usb\\n'
fi
""",
        )
        write(self.bins / "sync", f"#!/bin/sh\nprintf 'sync\\n' >> {shlex.quote(bp(self.events))}\n")
        write(
            self.bins / "mount",
            f"""#!/bin/sh
[ "$1" = -o ] || exit 90
printf 'mount %s %s\\n' "$2" "$3" >> {shlex.quote(bp(self.events))}
awk -v p="$3" -v mode="$2" '{{$4=($2==p?(mode=="rw,remount"?"rw":"ro"):$4);print}}' {shlex.quote(bp(self.mounts))} > {shlex.quote(bp(self.base / 'mounts.next'))}
mv {shlex.quote(bp(self.base / 'mounts.next'))} {shlex.quote(bp(self.mounts))}
""",
        )
        write(self.bins / "killall", f"#!/bin/sh\nprintf 'killall %s\\n' \"$*\" >> {shlex.quote(bp(self.events))}\nexit 0\n")
        write(self.bins / "pkill", f"#!/bin/sh\nprintf 'pkill %s\\n' \"$*\" >> {shlex.quote(bp(self.events))}\nexit 0\n")
        for forbidden in ["reboot", "jci-dialog"]:
            write(self.bins / forbidden, f"#!/bin/sh\nprintf 'forbidden %s\\n' {shlex.quote(forbidden)} >> {shlex.quote(bp(self.events))}\nexit 90\n")

    def run_worker(self, args, expected_code, expected_stdout=None):
        res = subprocess.run(
            [SHELL, bp(self.worker)] + args,
            capture_output=True,
            text=True,
            timeout=60,
            env=self.env,
        )
        assert res.returncode == expected_code, (args, res.returncode, res.stdout, res.stderr)
        if expected_stdout is not None:
            assert res.stdout == expected_stdout, (args, res.stdout, res.stderr)
        return res

    def run_installer(self, args, expected_code=0):
        res = subprocess.run(
            [SHELL, bp(self.usb / "installer.sh")] + args,
            capture_output=True,
            text=True,
            timeout=60,
            env=self.env,
        )
        assert res.returncode == expected_code, (args, res.returncode, res.stdout, res.stderr)
        return res


def test_usage_and_arguments(fx):
    fx.run_worker([], 0)
    fx.run_worker(["-h"], 0)
    fx.run_worker(["--help"], 0)
    r = fx.run_worker(["--help", "extra"], 1, "")
    assert r.stderr.strip()
    r = fx.run_worker(["status", "extra"], 1, "")
    assert r.stderr.strip()
    r = fx.run_worker(["install"], 1, "")
    assert r.stderr.strip()
    r = fx.run_worker(["uninstall"], 1, "")
    assert r.stderr.strip()


def test_status_checks(fx):
    r = fx.run_worker(["status"], 0, "uninstalled\n")
    assert r.stderr == ""

    with replaced(fx.version, 'JCI_SW_VER="MAZ_CMU-150_70.00.100"\n', 0o644):
        r = fx.run_worker(["status"], 0, "unavailable\n")
        assert "74.00.324" in r.stderr
        r = fx.run_worker(["run"], 1, "")
        assert "74.00.324" in r.stderr

    low_flag = fx.base / "low-space"
    write(low_flag, "1\n", 0o644)
    try:
        r = fx.run_worker(["status"], 0, "unavailable\n")
        assert "free space" in r.stderr.lower()
    finally:
        low_flag.unlink()

    saved_pkg = fx.sysroot / "tmp/mnt/data_persist/mzd-tweaks/installed/ssh"
    saved_pkg.mkdir(parents=True, exist_ok=True)
    try:
        r = fx.run_worker(["status"], 0, "unavailable\n")
        assert "Restore originals" in r.stderr
        r = fx.run_worker(["run"], 1, "")
        assert "Restore originals" in r.stderr
    finally:
        saved_pkg.rmdir()

    hidden_ver = fx.base / "version.hidden"
    fx.version.rename(hidden_ver)
    try:
        r = fx.run_worker(["status"], 1, "")
        assert r.stderr.strip()
    finally:
        hidden_ver.rename(fx.version)

    hidden_script = fx.base / "full-restore.hidden"
    fx.full_restore.rename(hidden_script)
    try:
        r = fx.run_worker(["status"], 1, "")
        assert r.stderr.strip()
    finally:
        hidden_script.rename(fx.full_restore)


def test_full_restore_preserves_and_deletes_backups(fx):
    s = fx.sysroot

    # 1. Inline .org backups and secondary NEW_BKUP_DIR backups
    write(s / "jci/gui/apps/system/js/systemApp.js", "// aio modified\n", 0o644)
    write(s / "jci/gui/apps/system/js/systemApp.js.org", "// stock systemApp\n", 0o644)
    write(s / "jci/gui/apps/system/js/systemApp.js.audio", "1\n", 0o644)
    write(s / "jci/gui/apps/system/js/systemApp.js.disclaimer", "1\n", 0o644)

    write(s / "jci/gui/common/controls/List2/js/List2Ctrl.js", "// aio list2\n", 0o644)
    write(s / "tmp/mnt/resources/dev/org_files/List2Ctrl.js.org", "// stock list2 from resources\n", 0o644)

    write(s / "jci/gui/apps/diag/js/diagApp.js", 'var x = { "settleTime" : 1000, };\n', 0o644)
    write(s / "jci/gui/apps/diag/js/diagApp.js.org2", 'var x = { "settleTime" : 20000, };\n', 0o644)

    write(s / "jci/gui/common/controls/StatusBar/js/StatusBarCtrl.js", "formatDateCustom\nthis.date = 1;\n", 0o644)
    write(s / "jci/gui/common/controls/StatusBar/js/StatusBarCtrl.js.org", "formatDateCustom\nthis.date = 1;\n// stock statusbar\n", 0o644)

    # 2. stage_wifi.sh without .org: AIO lines must be stripped, stock lines kept
    stock_and_aio_stage = "\n".join(
        [
            "#!/bin/sh",
            "# stock line keep me",
            "/usr/sbin/some_stock_daemon &",
            "### Android Auto",
            "/tmp/mnt/data_persist/dev/bin/headunit-wrapper &",
            "check-usb.sh &",
            "### AIO",
            "websocketd --port=55554 sh &",
            "/tmp/mnt/resources/aio/autorun/mzd-casdk.start &",
            "### find swap file",
            "for USB in $USBDRV",
            "do",
            "  swapon $USBPATH/swapfile",
            "done",
            "echo stock_end",
        ]
    ) + "\n"
    write(s / "jci/scripts/stage_wifi.sh", stock_and_aio_stage, 0o755)

    # 3. Bundled config_org fallback assets come from stock 74.00.324A EU (cmu150_EU)
    #    firmware. Non-stock files and common.css with keyframes slide are replaced.
    stock_no_art = ROOT / "usb/tweaks/aio-restore/assets/config_org/blank-album-art-frame/jci/gui/common/images/no_artwork_icon.png"
    assert md5_bytes(stock_no_art.read_bytes()) == "d29ea8602256fa154177f72c26404694"
    write(s / "jci/gui/common/css/common.css", "@keyframes slide { from {opacity:0} }\n", 0o644)
    write(s / "jci/gui/common/images/background.png", "aio-custom-bg\n", 0o644)
    write(s / "jci/nativegui/images/SafetyText_US_English.png", "aio-transparent-img\n", 0o644)
    assert stock_no_art.is_file()

    # 4. Legacy AIO apps, scripts, binaries, sm.conf input_filter, colors, CASDK, speed restriction scripts
    write(s / "jci/gui/apps/_speedometer/app.js", "spd\n", 0o644)
    write(s / "jci/gui/apps/_aiotweaks/app.js", "aio\n", 0o644)
    write(s / "jci/gui/addon-common/websocketd", "bin\n", 0o755)
    write(s / "jci/opera/opera_dir/userjs/aio-startup.js", "js\n", 0o644)
    write(s / "jci/scripts/wait_adb_arm.sh", "adb\n", 0o755)
    write(s / "tmp/mnt/data_persist/dev/bin/websocketd", "bin\n", 0o755)
    write(s / "tmp/mnt/data/enable_input_filter", "1\n", 0o644)
    write(s / "jci/sm/sm.conf", "<services>\ninput_filter\n</services>\n", 0o644)
    write(s / "jci/nng/ux/_skin_jci_bluedemo.zip", "zip\n", 0o644)
    write(s / "jci/gui/common/images/blue.aio", "1\n", 0o644)
    write(s / "tmp/mnt/resources/aio/marker", "1\n", 0o644)
    write(s / "jci/casdk/casdk.aio", "_CASDK_VER=1\n", 0o644)
    write(s / "jci/gui/apps/custom/app.js", "casdk\n", 0o644)
    write(s / "jci/opera/opera_dir/userjs/CustomApplicationsProxy.js", "proxy\n", 0o644)
    write(s / "tmp/mnt/data_persist/storage/db.json", "{}\n", 0o644)
    write(s / "jci/opera/opera_home/pstorage/psindex.dat", "modified\n", 0o644)
    write(s / "jci/opera/opera_home/pstorage/psindex.dat.org", "original-pstorage\n", 0o644)

    for script_name in ["set_lvds_speed_restriction_config.sh", "set_speed_restriction_config.sh"]:
        write(
            s / "jci/scripts" / script_name,
            f"#!/bin/sh\nprintf '%s %s\\n' {shlex.quote(script_name)} \"$1\" >> {shlex.quote(bp(fx.events))}\n",
            0o755,
        )

    # First run with default delete_backups=false via installer.sh action
    r = fx.run_installer(["action", "aio-restore", "run"], 0)
    assert "MZD-AIO Full System Restore completed." in r.stdout

    # Verify restored files and preserved .org backups
    assert (s / "jci/gui/apps/system/js/systemApp.js").read_text() == "// stock systemApp\n"
    assert (s / "jci/gui/apps/system/js/systemApp.js.org").is_file()
    assert not (s / "jci/gui/apps/system/js/systemApp.js.audio").exists()
    assert not (s / "jci/gui/apps/system/js/systemApp.js.disclaimer").exists()
    assert (s / "jci/gui/common/controls/List2/js/List2Ctrl.js").read_text() == "// stock list2 from resources\n"
    assert (s / "tmp/mnt/resources/dev/org_files/List2Ctrl.js.org").is_file()
    assert (s / "jci/gui/apps/diag/js/diagApp.js").read_text() == 'var x = { "settleTime" : 20000, };\n'
    assert "this.date" not in (s / "jci/gui/common/controls/StatusBar/js/StatusBarCtrl.js").read_text()
    assert "// stock statusbar" in (s / "jci/gui/common/controls/StatusBar/js/StatusBarCtrl.js").read_text()

    # Verify stage_wifi preserved stock lines and removed AIO lines
    sw = (s / "jci/scripts/stage_wifi.sh").read_text()
    assert "# stock line keep me" in sw
    assert "/usr/sbin/some_stock_daemon &" in sw
    assert "echo stock_end" in sw
    for removed in ["headunit-wrapper", "check-usb.sh", "websocketd", "mzd-casdk.start", "swapfile", "### AIO"]:
        assert removed not in sw

    # Verify fallback copies & OEM preservation
    assert (s / "jci/gui/common/css/common.css").read_bytes() == (
        ROOT / "usb/tweaks/aio-restore/assets/config_org/BackgroundRotator/jci/gui/common/css/common.css"
    ).read_bytes()
    assert (s / "jci/gui/common/images/background.png").read_bytes() == (
        ROOT / "usb/tweaks/aio-restore/assets/config_org/background.png"
    ).read_bytes()
    assert (s / "jci/nativegui/images/SafetyText_US_English.png").read_bytes() == (
        ROOT / "usb/tweaks/aio-restore/assets/config_org/safety-warning-reverse-camera/jci/nativegui/images/SafetyText_US_English.png"
    ).read_bytes()

    # Verify AIO apps/CASDK/markers removed
    for gone in [
        "jci/gui/apps/_speedometer",
        "jci/gui/apps/_aiotweaks",
        "jci/gui/addon-common",
        "jci/opera/opera_dir/userjs/aio-startup.js",
        "jci/scripts/wait_adb_arm.sh",
        "tmp/mnt/data_persist/dev/bin/websocketd",
        "tmp/mnt/data/enable_input_filter",
        "jci/nng/ux/_skin_jci_bluedemo.zip",
        "jci/gui/common/images/blue.aio",
        "tmp/mnt/resources/aio",
        "jci/casdk",
        "jci/gui/apps/custom",
        "jci/opera/opera_dir/userjs/CustomApplicationsProxy.js",
        "tmp/mnt/data_persist/storage",
    ]:
        assert not (s / gone).exists(), gone
    assert "input_filter" not in (s / "jci/sm/sm.conf").read_text()
    assert (s / "jci/opera/opera_home/pstorage/psindex.dat").read_text() == "original-pstorage\n"
    assert (s / "jci/opera/opera_home/pstorage/psindex.dat.org").is_file()

    # Verify USB archives exist and forbidden commands were never called
    reports = sorted((fx.usb / "reports/aio-restore").glob("run-*"))
    assert len(reports) == 1
    assert (reports[0] / "org_files/systemApp.js.org").is_file()
    assert (reports[0] / "org_files/List2Ctrl.js.org").is_file()
    assert (reports[0] / "status.txt").read_text().strip() == "exit_code=0"
    events_text = fx.events.read_text()
    assert "forbidden" not in events_text
    assert "set_lvds_speed_restriction_config.sh enable" in events_text
    assert "set_speed_restriction_config.sh enable" in events_text

    # Verify mounts and watchdog restored cleanly
    assert fx.watchdog.read_text().strip() == "0"
    mounts_text = fx.mounts.read_text()
    assert f" {bp(fx.sysroot)} ext3 ro " in mounts_text
    assert f" {bp(fx.sysroot / 'tmp/mnt/resources')} ext3 ro " in mounts_text
    assert not (fx.locks / "packages.lock").exists()
    assert not (fx.locks / "restore.lock").exists()

    # Second run with delete_backups=true via start-run job lifecycle
    write(s / "jci/casdk/casdk.aio", "_CASDK_VER=1\n", 0o644)
    token = fx.run_installer(["start-run", "aio-restore", "delete_backups=true"]).stdout.strip()
    assert token.startswith("job."), token
    deadline = time.time() + 30
    state = ""
    code = ""
    while time.time() < deadline:
        st = fx.run_installer(["job-status", token]).stdout.splitlines()
        state = st[0] if st else ""
        code = st[1] if len(st) > 1 else ""
        if state == "done":
            break
        time.sleep(0.1)
    assert state == "done" and code == "0", (state, code, fx.run_installer(["job-output", token, "stderr"]).stdout)
    assert not (s / "jci/gui/apps/system/js/systemApp.js.org").exists()
    assert not (s / "tmp/mnt/resources/dev/org_files/List2Ctrl.js.org").exists()
    assert not (s / "jci/opera/opera_home/pstorage/psindex.dat.org").exists()


def test_preserves_verified_74_stock_files_and_optional_user_colors(fx):
    s = fx.sysroot
    # Write a synthetic file whose content has a verified 74.00.324 OEM MD5 from oem-catalog.tsv?
    # We test with SafetyText_US_English.png or background.png: if target does NOT match 74.00.324
    # OEM MD5 it is updated; and if we add a matching 74.00.324 row in the test's oem-catalog.tsv,
    # full-restore.sh must keep that file untouched!
    custom_stock = b"verified-74-stock-background\n"
    bg_path = s / "jci/gui/common/images/background.png"
    bg_path.write_bytes(custom_stock)
    cat_path = fx.usb / "tweaks/restore-originals/assets/oem-catalog.tsv"
    cat_path.write_text(
        f"74.00.324\t{bp(bg_path)}\t{md5_bytes(custom_stock)}\n",
        encoding="utf-8",
    )
    # Also verify optional user/aio-restore/color-schemes/Red/jci/ is copied when present
    red_marker = fx.usb / "user/aio-restore/color-schemes/Red/jci/gui/common/images/RedMarker.png"
    write(red_marker, "red-theme-png\n", 0o644)

    fx.run_installer(["action", "aio-restore", "run"], 0)
    assert bg_path.read_bytes() == custom_stock
    assert (s / "jci/gui/common/images/RedMarker.png").read_text() == "red-theme-png\n"


def test_lock_refusal_and_child_exit_code_mapping(fx):
    (fx.locks / "restore.lock").mkdir()
    try:
        r = fx.run_installer(["action", "aio-restore", "run"], 1)
        assert "Another tweak for this file is running" in r.stderr
    finally:
        (fx.locks / "restore.lock").rmdir()

    # Child exit code 2 must map to worker exit code 1 (not critical 2)
    with replaced(fx.full_restore, "#!/bin/sh\nexit 2\n", 0o755):
        r = fx.run_installer(["action", "aio-restore", "run"], 1)
        assert "script exit 2" in r.stderr
        assert fx.watchdog.read_text().strip() == "0"
        assert f" {bp(fx.sysroot)} ext3 ro " in fx.mounts.read_text()


def main():
    for fn in [
        test_usage_and_arguments,
        test_status_checks,
        test_full_restore_preserves_and_deletes_backups,
        test_preserves_verified_74_stock_files_and_optional_user_colors,
        test_lock_refusal_and_child_exit_code_mapping,
    ]:
        with tempfile.TemporaryDirectory(prefix="cmu-aio-restore-") as tmpdir:
            fn(FakeAioEnv(tmpdir))
    print("AIO Restore contract tests passed.")


if __name__ == "__main__":
    main()
