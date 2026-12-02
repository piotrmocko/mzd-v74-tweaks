"""LVDS Boot Hang Fix real package on synthetic CMU binaries."""
from pathlib import Path
import hashlib
import os
import re
import shlex
import shutil
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[2]
SHELL = 'C:/Program Files/Git/bin/bash.exe' if os.name == 'nt' else '/bin/sh'
ID = 'lvds-boot-fix'

PATCH_WIN_OFFSET = 793984
PATCH_OFFSET = 793992
PATCH_STOCK = bytes.fromhex('f33092e1010053e30030a0130130a003')
PATCH_PATCHED = bytes.fromhex('f33092e1010053e30130a0130130a003')


def bp(p):
    s = Path(p).resolve().as_posix()
    return '/' + s[0].lower() + s[2:] if len(s) > 1 and s[1] == ':' else s


def write(p, s, mode=0o755):
    p.parent.mkdir(parents=True, exist_ok=True)
    if p.is_symlink():
        p.unlink()
    p.write_text(s, encoding='utf-8', newline='\n')
    p.chmod(mode)


def md5(b):
    return hashlib.md5(b).hexdigest()


def make_fixture(size=800000, window=PATCH_STOCK, custom_byte=None):
    pattern = bytes((i * 17 + 31) % 256 for i in range(256))
    buf = bytearray((pattern * (size // 256 + 1))[:size])
    buf[PATCH_WIN_OFFSET:PATCH_WIN_OFFSET + 16] = window
    if custom_byte is not None:
        buf[100] = custom_byte
    return bytes(buf)


checks = 0
with tempfile.TemporaryDirectory(prefix='cmu-lvds-boot-fix-') as temporary:
    base = Path(temporary)
    usb = base / 'usb'
    internal = base / 'internal'
    persist = base / 'persist'
    bins = base / 'bin'
    mounts = base / 'mounts'
    version = base / 'version'
    gpio = base / 'watchdog'
    lock = base / 'packages.lock'
    busy_marker = base / 'busy-remount'
    for d in [usb, internal, persist, bins, base / 'locks']:
        d.mkdir()

    target = internal / 'jci/system/svcjciblmsystem.so'
    target.parent.mkdir(parents=True)
    backup = Path(str(target) + '.org')

    stock_bytes = make_fixture()
    stock_md5 = md5(stock_bytes)
    patched_bytes = make_fixture(window=PATCH_PATCHED)

    shutil.copytree(ROOT / 'usb/lib', usb / 'lib')
    write(
        usb / 'installer.sh',
        (ROOT / 'usb/installer.sh').read_text().replace(
            '#!/bin/sh\n',
            '#!/bin/sh\nPATH=' + shlex.quote(bp(bins) + ':/usr/bin:/bin') + '\nexport PATH\n',
            1,
        ),
    )
    for p in (usb / 'lib').glob('*.sh'):
        s = (
            p.read_text()
            .replace('/tmp/mnt/data_persist', bp(persist))
            .replace('/proc/mounts', bp(mounts))
            .replace('/jci/version.ini', bp(version))
        )
        s = s.replace('MZD_SHIM_ROOT=/', 'MZD_SHIM_ROOT=' + shlex.quote(bp(internal)))
        s = s.replace('MZD_RECOVERY_ROOT=/', 'MZD_RECOVERY_ROOT=' + shlex.quote(bp(internal)))
        s = s.replace('MZD_RECOVERY_DATA=/tmp/mnt/data_persist', 'MZD_RECOVERY_DATA=' + shlex.quote(bp(persist)))
        s = s.replace('/tmp/mnt/sd[a-z][0-9]*|/mnt/sd[a-z][0-9]*', shlex.quote(bp(usb)))
        s = s.replace('/tmp/mzd-packages.lock', bp(lock))
        s = s.replace('/sys/class/gpio/Watchdog\\ Disable/value', shlex.quote(bp(gpio)))
        s = s.replace('LOCK="/tmp/mzd-$LOCK_GROUP-tweak.lock"', 'LOCK="' + bp(base / 'locks') + '/$LOCK_GROUP.lock"')
        write(p, s)

    write(version, 'JCI_SW_VER="MAZ_CMU-150_74.00.324"\n')
    write(gpio, '0\n')
    write(
        mounts,
        f'/dev/root {bp(internal)} relfs ro 0 0\n'
        f'/dev/data {bp(persist)} relfs rw 0 0\n'
        f'/dev/usb {bp(usb)} vfat rw 0 0\n',
    )
    if os.environ.get('CMU_TEST_BUSYBOX'):
        busybox = shutil.which('busybox')
        assert busybox, 'BusyBox requested but missing.'
        for name in [
            'awk', 'basename', 'cat', 'chmod', 'chown', 'cmp', 'cp', 'cut', 'date',
            'dd', 'df', 'dirname', 'du', 'grep', 'md5sum', 'mkdir', 'mktemp', 'mv',
            'od', 'readlink', 'rm', 'rmdir', 'sort', 'stat', 'touch', 'tr', 'wc',
        ]:
            os.symlink(busybox, bins / name)
    write(bins / 'sync', '#!/bin/sh\nexit 0\n')
    write(
        bins / 'mount',
        '#!/bin/sh\n'
        'if [ "$2" = ro,remount ] && [ "$3" = ' + shlex.quote(bp(internal)) + ' ] && [ -e ' + shlex.quote(bp(busy_marker)) + ' ]; then\n'
        '  printf "mount: mounting /dev/root on %s failed: Device or resource busy\\n" "$3" >&2\n'
        '  exit 255\n'
        'fi\n'
        'exit 0\n',
    )
    env = dict(os.environ, PATH=bp(bins) + ':/usr/bin:/bin')

    folder = usb / 'tweaks' / ID
    shutil.copytree(ROOT / 'usb/tweaks' / ID, folder)

    manifest_text = (
        (folder / 'manifest.conf')
        .read_text(encoding='utf-8')
        .replace('/jci/system/svcjciblmsystem.so', bp(target))
        .replace('99e69bc2ce43e73be2f6001d9eec6a83', stock_md5)
    )
    write(folder / 'manifest.conf', manifest_text, mode=0o644)
    write(
        folder / 'run.sh',
        (folder / 'run.sh').read_text(encoding='utf-8').replace('VERSION_FILE=/jci/version.ini', 'VERSION_FILE=' + shlex.quote(bp(version))),
        mode=0o755,
    )

    def reset_target(data=stock_bytes, with_backup=False):
        if target.is_symlink() or target.exists():
            target.unlink()
        if backup.is_symlink() or backup.exists():
            backup.unlink()
        target.write_bytes(data)
        target.chmod(0o755)
        if with_backup:
            backup.write_bytes(stock_bytes)
            backup.chmod(0o755)

    def call(args, code=0):
        global checks
        command = 'exec /bin/sh ' + ' '.join(shlex.quote(a) for a in [bp(usb / 'installer.sh'), *args])
        r = subprocess.run([SHELL, '-c', command], env=env, capture_output=True, text=True, timeout=150)
        assert r.returncode == code, (args, r.returncode, r.stdout, r.stderr)
        checks += 1
        return r

    def direct(args, code=0):
        global checks
        cfg = dict(env, MZD_WORKER_DIRECT='1')
        command = 'exec /bin/sh ' + ' '.join(shlex.quote(a) for a in [bp(folder / 'run.sh'), *args])
        r = subprocess.run([SHELL, '-c', command], env=cfg, capture_output=True, text=True, timeout=90)
        assert r.returncode == code, (args, r.returncode, r.stdout, r.stderr)
        checks += 1
        return r

    def deep(state):
        before = {p.relative_to(usb).as_posix(): md5(p.read_bytes()) for p in usb.rglob('*') if p.is_file()}
        r = direct(['status'], code=0)
        assert r.stdout == state + '\n', (r.stdout, r.stderr, state)
        assert before == {p.relative_to(usb).as_posix(): md5(p.read_bytes()) for p in usb.rglob('*') if p.is_file()}, 'Status wrote to USB'
        return r

    # 1. Usage and invalid arguments.
    reset_target()
    for help_args in [[], ['--help'], ['-h']]:
        r = direct(help_args, code=0)
        assert 'Usage:' in r.stdout and not r.stderr
    for bad_args in [['bogus'], ['status', 'extra']]:
        r = direct(bad_args, code=1)
        assert not r.stdout and r.stderr.strip()

    # 2. Manifest check and uninstalled deep status.
    call(['manifest', ID])
    deep('uninstalled')

    # 3. Wrong firmware returns unavailable and refuses install.
    write(version, 'JCI_SW_VER="MAZ_CMU-150_70.00.100"\n')
    r = deep('unavailable')
    assert '74.00.324' in r.stderr
    call(['action', ID, 'install'], code=1)
    assert target.read_bytes() == stock_bytes
    write(version, 'JCI_SW_VER="MAZ_CMU-150_74.00.324"\n')

    # 4. Missing or symlinked target returns unavailable.
    target.unlink()
    r = deep('unavailable')
    assert r.stderr.strip()
    target.symlink_to(version)
    r = deep('unavailable')
    assert r.stderr.strip()

    # 5. Unknown binary bytes return unavailable and block install.
    reset_target(data=make_fixture(window=b'\x00' * 16))
    r = deep('unavailable')
    assert r.stderr.strip()
    call(['action', ID, 'install'], code=1)

    # 6. Missing .org backup on a patched target returns broken and blocks install/uninstall.
    reset_target(data=patched_bytes, with_backup=False)
    r = deep('broken')
    assert r.stderr.strip()
    call(['action', ID, 'install'], code=1)
    call(['action', ID, 'uninstall'], code=1)
    assert target.read_bytes() == patched_bytes

    # 7. Install on stock target with busy ro,remount simulated -> only 1 byte flips, permissions & backup preserved.
    reset_target()
    busy_marker.write_text('1', encoding='utf-8')
    call(['action', ID, 'install'])
    deep('installed')
    assert target.read_bytes() == patched_bytes
    assert (target.stat().st_mode & 0o777) == 0o755
    assert backup.read_bytes() == stock_bytes
    assert stock_bytes[PATCH_OFFSET] == 0 and patched_bytes[PATCH_OFFSET] == 1
    diffs = [i for i, (a, b) in enumerate(zip(stock_bytes, target.read_bytes())) if a != b]
    assert diffs == [PATCH_OFFSET], diffs

    # Repeated install is idempotent.
    call(['action', ID, 'install'])
    deep('installed')

    # 8. Corrupt .org backup maps installed -> broken and blocks uninstall.
    backup.write_bytes(b'corrupt backup')
    r = deep('broken')
    assert r.stderr.strip()
    call(['action', ID, 'uninstall'], code=1)
    backup.write_bytes(stock_bytes)
    backup.chmod(0o755)
    deep('installed')

    # 9. Uninstall (still under busy ro,remount) restores exact stock bytes and cleans up .org via originals.sh.
    call(['action', ID, 'uninstall'])
    deep('uninstalled')
    assert target.read_bytes() == stock_bytes
    assert (target.stat().st_mode & 0o777) == 0o755
    assert not backup.exists()
    busy_marker.unlink()

    # Repeated uninstall is idempotent.
    call(['action', ID, 'uninstall'])
    deep('uninstalled')

    # 10. Unrelated binary edit at another offset is preserved across install and uninstall when valid .org exists.
    other_stock = make_fixture(custom_byte=0x77)
    other_patched = make_fixture(window=PATCH_PATCHED, custom_byte=0x77)
    reset_target(data=other_stock, with_backup=True)
    call(['action', ID, 'install'])
    deep('installed')
    assert target.read_bytes() == other_patched
    call(['action', ID, 'uninstall'])
    deep('uninstalled')
    assert target.read_bytes() == other_stock
    assert backup.exists() and backup.read_bytes() == stock_bytes

    # 11. Single-file recovery restores stock bytes from verified .org.
    reset_target(data=make_fixture(custom_byte=0x99), with_backup=True)
    r = call(['restore-check', ID])
    assert r.stdout.startswith('available\t')
    token = r.stdout.split('\t')[1]
    assert re.fullmatch(r'[0-9a-f]{32}', token)
    call(['restore-original', ID, token])
    assert target.read_bytes() == stock_bytes
    assert not backup.exists()

print('LVDS_BOOT_FIX_PASSED:', checks, 'checks')
