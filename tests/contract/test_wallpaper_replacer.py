"""Wallpaper Replacer: real worker, package controller and Restore System on synthetic CMU files."""
from pathlib import Path
import hashlib
import os
import shlex
import shutil
import struct
import subprocess
import tempfile
import zlib
from limits import limit

ROOT = Path(__file__).resolve().parents[2]
SHELL = '/bin/sh'
ID = 'wallpaper-replacer'
SOURCE = ROOT / 'usb/tweaks' / ID
TARGET = '/jci/gui/common/images/background.png'
OEM_MD5 = 'e834943dc65dd691ed4f24d70df53bc9'


def write(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding='utf-8', newline='\n')
    path.chmod(0o755)


def md5(data):
    return hashlib.md5(data).hexdigest()


def png(width=800, height=480, shade=0):
    def chunk(kind, data):
        return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data))
    rows = (b'\0' + bytes([shade]) * width) * height
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', width, height, 8, 0, 0, 0, 0))
            + chunk(b'IDAT', zlib.compress(rows)) + chunk(b'IEND', b''))


# The manifest agrees with the OEM catalog for every supported firmware.
manifest = dict(line.split('=', 1) for line in (SOURCE / 'manifest.conf').read_text().splitlines() if line[:1] != '#')
assert (manifest['target'], manifest['oem_backup_md5']) == (TARGET, OEM_MD5)
catalog = [line.split('\t') for line in (ROOT / 'usb/tweaks/restore-system/assets/oem-catalog.tsv').read_text().splitlines() if line[:1] != '#']
assert {row[0]: row[2] for row in catalog if row[1] == TARGET} == {fw: OEM_MD5 for fw in manifest['firmware'].split()}

checks = 0
with tempfile.TemporaryDirectory(prefix='cmu-wallpaper-replacer-') as temporary:
    base = Path(temporary).resolve()
    usb, internal, persist, bins = (base / name for name in ('usb', 'internal', 'persist', 'bin'))
    for folder in (usb, internal, persist, bins):
        folder.mkdir()
    shutil.copytree(ROOT / 'usb/lib', usb / 'lib')
    for name in ('installer.sh', 'VERSION'):
        shutil.copyfile(ROOT / 'usb' / name, usb / name)
    for name in (ID, 'restore-system'):
        shutil.copytree(ROOT / 'usb/tweaks' / name, usb / 'tweaks' / name)
    worker = usb / 'tweaks' / ID
    target = internal / 'jci/gui/common/images/background.png'
    backup = Path(str(target) + '.org')
    target.parent.mkdir(parents=True)
    stock, picture, second = png(shade=10), png(shade=90), png(shade=200)
    target.write_bytes(stock)
    target.chmod(0o640)
    os.utime(target, (1234567800, 1234567890))
    stock_meta = (0o640, 1234567890)
    source = usb / 'wallpapers/wallpaper.png'

    version, mounts, gpio = base / 'version', base / 'mounts', base / 'watchdog'
    target_lock = base / 'target.lock'
    write(version, 'JCI_SW_VER="MAZ_CMU-150_74.00.324"\n')
    write(gpio, '0\n')
    write(mounts, f'mock {usb} vfat rw 0 0\n/dev/root {internal} relfs ro 0 0\n/dev/data {persist} relfs rw 0 0\n')
    write(worker / 'manifest.conf', (worker / 'manifest.conf').read_text().replace(TARGET, str(target)).replace(OEM_MD5, md5(stock)))
    restore_manifest = usb / 'tweaks/restore-system/manifest.conf'
    write(restore_manifest, restore_manifest.read_text().replace('target=/jci', 'target=' + str(internal / 'jci')))
    replacements = {
        '/tmp/mnt/data_persist': str(persist), '/proc/mounts': str(mounts), '/jci/version.ini': str(version),
        '/tmp/mzd-packages.lock': str(base / 'packages.lock'), '/tmp/mzd-restore-system.lock': str(base / 'restore.lock'),
        '/tmp/mzd-$LOCK_GROUP-tweak.lock': str(target_lock), '/sys/class/gpio/Watchdog\\ Disable/value': str(gpio),
        'MZD_SHIM_ROOT=/': 'MZD_SHIM_ROOT=' + str(internal), "EXPORT_SOURCE='/jci'": 'EXPORT_SOURCE=' + str(internal / 'jci'),
        '/tmp/mnt/sd[a-z][0-9]*|/mnt/sd[a-z][0-9]*': str(usb),
    }
    for script in usb.rglob('*.sh'):
        text = script.read_text()
        for old, new in replacements.items():
            text = text.replace(old, new)
        write(script, text.replace('#!/bin/sh\n', f'#!/bin/sh\nPATH={bins}:/usr/bin:/bin\nexport PATH\n', 1))

    # Restore System scans every listed mount, so the fixture must not list the real root.
    text = (worker / 'run.sh').read_text()
    assert text.count('mzd_system_remount_rw / ||') == 1
    write(worker / 'run.sh', text.replace('mzd_system_remount_rw / ||', f'mzd_system_remount_rw {internal} ||'))

    if os.environ.get('CMU_TEST_BUSYBOX'):
        busybox = shutil.which('busybox')
        assert busybox, 'BusyBox requested but missing.'
        for name in ['awk', 'basename', 'cat', 'chmod', 'cmp', 'cp', 'cut', 'date', 'dd', 'diff', 'dirname', 'du', 'find', 'grep',
                     'head', 'md5sum', 'mkdir', 'mktemp', 'od', 'patch', 'readlink', 'rm', 'sed', 'sort', 'stat', 'tail', 'tr', 'wc']:
            os.symlink(busybox, bins / name)
        real_mv = busybox + ' mv'
    else:
        real_mv = shutil.which('mv')
    events, fail_mv, free = base / 'events', base / 'fail-mv', base / 'free'
    for name in ('sync', 'mount', 'reboot', 'jci-dialog'):
        write(bins / name, f'#!/bin/sh\necho "{name} $*" >> {events}\nexit 0\n')
    write(free, '900000')
    write(bins / 'df', f'#!/bin/sh\nprintf "Filesystem 1024-blocks Used Available Capacity Mounted\\nmock 1000000 1 %s 1%% mock\\n" "$(cat {free})"\n')
    # Each line of fail-mv is a destination whose next mv fails; a trailing + keeps failing.
    # TERM:destination replaces the file and then interrupts the worker.
    write(bins / 'mv', f'''#!/bin/sh
for arg do destination=$arg; done
if [ -f {fail_mv} ]; then
    while IFS= read -r rule; do
        case "$rule" in
            "$destination+") exit 1 ;;
            "$destination") rm -f {fail_mv}; exit 1 ;;
            "TERM:$destination") rm -f {fail_mv}; {real_mv} "$@"; kill -TERM "$(cat {base / 'worker-pid'})"; exit 0 ;;
        esac
    done < {fail_mv}
fi
exec {real_mv} "$@"
''')

    def call(args, code=0, **extra):
        global checks
        env = dict(os.environ, PATH=f'{bins}:/usr/bin:/bin', **extra)
        result = subprocess.run([SHELL, *map(str, args)], env=env, capture_output=True, text=True, timeout=limit(300))
        logs = [log.read_text()[-3000:] for log in usb.glob('reports/*/*/run.log')][-1:]
        assert result.returncode == code, (args, result.returncode, result.stdout, result.stderr, logs)
        checks += 1
        return result

    def action(name, code=0):
        return call([usb / 'installer.sh', 'action', ID, name], code)

    def direct(name, code=0, **extra):
        return call([worker / 'run.sh', name], code, MZD_WORKER_DIRECT='1', **extra)

    def snapshot():
        return {path: path.read_bytes() for path in base.rglob('*') if path.is_file()}

    def status(expected, reason='', **extra):
        before = snapshot()
        result = direct('status', **extra)
        assert result.stdout == expected + '\n' and reason in result.stderr, (result.stdout, result.stderr)
        assert bool(result.stderr) == (expected in ('broken', 'unavailable')), result.stderr
        assert snapshot() == before, 'Status must not write anything.'

    def clean(content=stock):
        """The system is as before the action: content, no backup or temporary file, no lock, watchdog on."""
        assert target.read_bytes() == content
        assert [path.name for path in target.parent.iterdir()] == ['background.png'], list(target.parent.iterdir())
        assert gpio.read_text() == '0\n' and not target_lock.exists() and not (base / 'packages.lock').exists()

    installed = persist / 'mzd-tweaks/installed' / ID

    # Usage and arguments change nothing.
    for args in ([], ['--help'], ['-h']):
        assert 'Usage:' in call([worker / 'run.sh', *args]).stdout
    for args in (['bogus'], ['status', 'extra']):
        result = call([worker / 'run.sh', *args], 1)
        assert not result.stdout and result.stderr
    assert not events.exists()

    # Without a suitable picture Install is blocked, and every refusal says why.
    source.parent.mkdir(parents=True)
    wrong, large = 'is not a PNG of 800 x 480 pixels', picture[:-12] + b'\0' * 1048576 + picture[-12:]
    for content, reason in ((None, 'No picture found'), (b'', wrong), (b'\xff\xd8\xff\xe0 a JPEG with the wrong name', wrong),
                            (png(1280, 480), wrong), (picture[:-20], 'is incomplete'), (large, 'is larger than 1 MiB'),
                            (stock, 'is the stock background')):
        if content is not None:
            source.write_bytes(content)
        result = call([usb / 'installer.sh', 'preflight-info', ID], 1)
        assert result.stdout.startswith('block\t') and result.stdout.count('\n') == 1 and reason in result.stdout, result.stdout
        status('uninstalled')
        for run in (action, direct):
            result = run('install', 1)
            assert reason in result.stdout + result.stderr, (result.stdout, result.stderr)
        clean()
        assert not installed.exists() and not list((persist / 'mzd-tweaks/installed').glob('.stage-*'))
    # Only the exact file is used.
    source.unlink()
    (source.parent / 'other.png').write_bytes(picture)
    assert 'No picture found' in action('install', 1).stderr
    (source.parent / 'other.png').unlink()
    source.write_bytes(picture)
    assert call([usb / 'installer.sh', 'preflight-info', ID]).stdout == ''
    status('uninstalled')

    # Inspection errors, unsupported firmware and a busy target.
    write(version, 'JCI_SW_VER="MAZ_CMU-150_70.00.100"\n')
    status('unavailable', 'Requires firmware')
    direct('install', 1)
    version.unlink()
    assert direct('status', 1).stdout == ''
    write(version, 'JCI_SW_VER="MAZ_CMU-150_74.00.324"\n')
    target_lock.mkdir()
    result = direct('status', 1)
    assert not result.stdout and 'Target is busy' in result.stderr
    target_lock.rmdir()

    # The OEM MD5 guards the target and an existing backup.
    target.write_bytes(b'background of another mod')
    status('unavailable', 'neither the stock one')
    for run in (action, direct):
        assert 'neither the stock one' in run('install', 1).stderr
    assert target.read_bytes() == b'background of another mod' and not backup.exists()
    # A picture of the right size without a backup is no evidence of this tweak.
    target.write_bytes(second)
    status('unavailable', 'backup of the stock background is missing')
    action('install', 1)
    assert target.read_bytes() == second and not backup.exists()
    target.write_bytes(stock)
    backup.write_bytes(b'foreign backup')
    status('unavailable', 'not the known stock background')
    action('install', 1)
    assert target.read_bytes() == stock and backup.read_bytes() == b'foreign backup'
    backup.unlink()
    target.unlink()
    status('unavailable', 'missing or is a symbolic link')
    action('install', 1)
    target.write_bytes(stock)
    clean()

    # A failed write leaves the stock image in place and removes the backup made by that run.
    write(fail_mv, f'{target}+\n')
    assert 'the previous file was left unchanged' in direct('install', 1).stderr
    clean()
    write(fail_mv, f'{backup}\n')
    assert 'Original backup failed' in direct('install', 1).stderr
    clean()
    fail_mv.unlink(missing_ok=True)
    write(free, '7')
    assert 'Not enough free space' in direct('install', 1).stderr
    clean()
    write(free, '900000')
    # An interruption after the write is reported, and the saved uninstaller can undo it.
    write(fail_mv, f'TERM:{target}\n')
    wrapper = base / 'interrupt.sh'
    write(wrapper, f'#!/bin/sh\necho $$ > {base / "worker-pid"}\nexec {SHELL} {worker / "run.sh"} install\n')
    assert 'Do NOT reboot' in call([wrapper], 2, MZD_WORKER_DIRECT='1').stderr
    assert target.read_bytes() == picture and backup.read_bytes() == stock
    assert gpio.read_text() == '0\n' and not target_lock.exists()
    direct('uninstall', MZD_PACKAGE_STATE='uninstalling')
    backup.unlink()
    clean()
    # A valid backup that existed before the run is kept.
    backup.write_bytes(stock)
    write(fail_mv, f'{target}+\n')
    direct('install', 1)
    fail_mv.unlink()
    assert target.read_bytes() == stock and backup.read_bytes() == stock
    backup.unlink()

    # Managed install, through the real package controller.
    target.chmod(stock_meta[0])
    os.utime(target, (1234567800, stock_meta[1]))
    action('install')
    assert target.read_bytes() == picture and backup.read_bytes() == stock
    assert target.stat().st_mode & 0o777 == stock_meta[0]
    assert gpio.read_text() == '0\n' and not target_lock.exists()
    saved = installed / 'package/tweaks' / ID
    status('installed')
    assert 'nothing changed' in direct('install').stdout
    backup.unlink()
    status('broken', 'backup of the stock background is missing', MZD_PACKAGE_STATE='installed')
    backup.write_bytes(b'foreign backup')
    status('broken', 'not the known stock background', MZD_PACKAGE_STATE='installed')
    backup.write_bytes(stock)

    def saved_status(expected):
        result = call([saved / 'run.sh', 'status'], MZD_WORKER_DIRECT='1', MZD_PACKAGE_STATE='installed', MZD_ORIGIN_USB=str(usb))
        assert result.stdout == expected + '\n', (result.stdout, result.stderr)

    # The saved package no longer needs the USB copy; content changed by something else is broken and kept.
    source.write_bytes(second)
    saved_status('installed')
    source.unlink()
    saved_status('installed')
    target.write_bytes(b'changed by another mod')
    saved_status('broken')
    action('uninstall', 1)
    assert target.read_bytes() == b'changed by another mod' and backup.read_bytes() == stock
    target.write_bytes(picture)
    # A failed Uninstall keeps the picture and the backup; the next one finishes.
    write(fail_mv, f'{target}+\n')
    action('uninstall', 1)
    fail_mv.unlink()
    assert target.read_bytes() == picture and backup.read_bytes() == stock
    action('uninstall')
    clean()
    assert (target.stat().st_mode & 0o777, int(target.stat().st_mtime)) == stock_meta
    assert not installed.exists()

    # Another picture needs Uninstall and Install.
    source.write_bytes(second)
    action('install')
    assert target.read_bytes() == second

    # Restore System puts the verified backup back: with the picture, a changed and a deleted target.
    def restore():
        call([usb / 'installer.sh', 'action', 'restore-system', 'run', 'scope=all'])
        clean()
        assert not installed.exists()

    restore()
    for damage in (lambda: target.write_bytes(b'changed by another mod'), target.unlink):
        action('install')
        damage()
        restore()

    log = events.read_text()
    assert 'reboot' not in log and 'jci-dialog' not in log

print('WALLPAPER_REPLACER_PASSED:', checks, 'real entrypoint checks.')
