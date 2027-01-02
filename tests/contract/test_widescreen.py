"""Widescreen real package on synthetic CMU files."""
from pathlib import Path
import hashlib
import os
import re
import shlex
import shutil
import subprocess
import tempfile
from limits import limit

ROOT = Path(__file__).resolve().parents[2]
SHELL = 'C:/Program Files/Git/bin/bash.exe' if os.name == 'nt' else '/bin/sh'
ID = 'widescreen'


def bp(p):
    s = Path(p).resolve().as_posix()
    return '/' + s[0].lower() + s[2:] if len(s) > 1 and s[1] == ':' else s


def write(p, s):
    p.parent.mkdir(parents=True, exist_ok=True)
    if p.is_symlink():
        p.unlink()
    p.write_text(s, encoding='utf-8', newline='\n')
    p.chmod(0o755)


def md5(b):
    return hashlib.md5(b).hexdigest()


def fixture(patch, installed=False):
    # Reconstruct only the checked-in hunk contexts, with unique harmless gaps.
    lines = []
    position = 0
    for line in patch.splitlines(keepends=True):
        if line.startswith('@@ '):
            match = re.match(r'@@ -(\d+)', line)
            while len(lines) < int(match.group(1)) - 1:
                lines.append('<!-- contract fixture gap %d -->\n' % len(lines))
            position += 1
        elif position and line[:1] in [' ', '+', '-']:
            if line[:1] == ' ' or line[:1] == ('+' if installed else '-'):
                lines.append(line[1:])
    return ''.join(lines)


checks = 0
with tempfile.TemporaryDirectory(prefix='cmu-widescreen-') as temporary:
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
    io_err_marker = base / 'io-err-remount'
    fail_originals_mv = base / 'fail-originals-mv'
    for d in [usb, internal, persist, bins, base / 'locks']:
        d.mkdir()

    css_dir = internal / 'jci/gui/common/css'
    font_base_dir = internal / 'jci/fonts'
    font_dir = internal / 'jci/fonts/CHN'
    css_dir.mkdir(parents=True)
    font_dir.mkdir(parents=True)
    index_file = internal / 'jci/gui/index.html'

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
            'awk', 'patch', 'diff', 'cp', 'cmp', 'md5sum', 'cut', 'readlink',
            'dirname', 'mktemp', 'mkdir', 'rm', 'cat', 'grep', 'chmod',
        ]:
            os.symlink(busybox, bins / name)
        real_mv = shlex.quote(bp(busybox)) + ' mv'
    else:
        real_mv = shlex.quote(bp(shutil.which('mv') or '/bin/mv'))
    write(bins / 'sync', '#!/bin/sh\nexit 0\n')
    write(
        bins / 'mount',
        '#!/bin/sh\n'
        'if [ "$2" = ro,remount ] && [ "$3" = ' + shlex.quote(bp(internal)) + ' ]; then\n'
        '  if [ -e ' + shlex.quote(bp(busy_marker)) + ' ]; then\n'
        '    printf "mount: mounting /dev/root on %s failed: Device or resource busy\\n" "$3" >&2\n'
        '    exit 255\n'
        '  fi\n'
        '  if [ -e ' + shlex.quote(bp(io_err_marker)) + ' ]; then\n'
        '    printf "mount: mounting /dev/root on %s failed: I/O error\\n" "$3" >&2\n'
        '    exit 255\n'
        '  fi\n'
        'fi\n'
        'exit 0\n',
    )
    write(
        bins / 'mv',
        '#!/bin/sh\n'
        'if [ -e ' + shlex.quote(bp(fail_originals_mv)) + ' ]; then\n'
        '  case "$*" in *mzd-uninstall-widescreen*) exit 1 ;; esac\n'
        'fi\n'
        'exec ' + real_mv + ' "$@"\n',
    )
    env = dict(os.environ, PATH=bp(bins) + ':/usr/bin:/bin')

    folder = usb / 'tweaks' / ID
    shutil.copytree(ROOT / 'usb/tweaks' / ID, folder)

    patch_text = (folder / 'assets/gui-index.patch').read_text(encoding='utf-8')
    stock_index = fixture(patch_text, installed=False)
    mod_index = fixture(patch_text, installed=True)
    write(index_file, stock_index)

    # Verify the shipped patch cleanly transforms stock -> mod_index.
    expected = base / 'expected'
    expected.mkdir()
    write(expected / 'target.data', stock_index)
    r = subprocess.run(
        [SHELL, '-c', 'cd "$1" && patch -p0 -i "$2" < /dev/null', '--', bp(expected), bp(folder / 'assets/gui-index.patch')],
        env=env,
        capture_output=True,
        text=True,
        timeout=limit(15),
    )
    assert r.returncode == 0, (r.stdout, r.stderr)
    assert (expected / 'target.data').read_text(encoding='utf-8') == mod_index

    manifest_text = (
        (folder / 'manifest.conf')
        .read_text(encoding='utf-8')
        .replace('/jci/gui/index.html', bp(index_file))
        .replace('0ad187b787e242953a9a7612f55bfcfb', md5(stock_index.encode('utf-8')))
    )
    write(folder / 'manifest.conf', manifest_text)

    managed_text = (
        (folder / 'managed-paths.tsv')
        .read_text(encoding='utf-8')
        .replace('/jci/gui/index.html', bp(index_file))
        .replace('/jci/gui/common/css', bp(css_dir))
        .replace('/jci/fonts/CHN', bp(font_dir))
        .replace('/jci/fonts', bp(font_base_dir))
    )
    write(folder / 'managed-paths.tsv', managed_text)

    for script_name, pairs in [
        ('run.sh', [
            ('GUI_CSS_DIR=/jci/gui/common/css', 'GUI_CSS_DIR=' + shlex.quote(bp(css_dir))),
            ('FONT_BASE_DIR=/jci/fonts', 'FONT_BASE_DIR=' + shlex.quote(bp(font_base_dir))),
        ]),
        ('reset.sh', [
            ('GUI_CSS_DIR=/jci/gui/common/css', 'GUI_CSS_DIR=' + shlex.quote(bp(css_dir))),
            ('FONT_BASE_DIR=/jci/fonts', 'FONT_BASE_DIR=' + shlex.quote(bp(font_base_dir))),
        ]),
    ]:
        script = folder / script_name
        text = script.read_text(encoding='utf-8')
        for old, new in pairs:
            # A silent no-op would point the test at real /jci or /tmp paths.
            assert old in text, (script_name, old)
            text = text.replace(old, new)
        write(script, text)

    def call(args, code=0):
        global checks
        command = 'exec /bin/sh ' + ' '.join(shlex.quote(a) for a in [bp(usb / 'installer.sh'), *args])
        r = subprocess.run([SHELL, '-c', command], env=env, capture_output=True, text=True, timeout=limit(150))
        assert r.returncode == code, (args, r.returncode, r.stdout, r.stderr)
        checks += 1
        return r

    def direct(args, code=0, extra_env=None):
        global checks
        cfg = dict(env, MZD_WORKER_DIRECT='1', **(extra_env or {}))
        command = 'exec /bin/sh ' + ' '.join(shlex.quote(a) for a in [bp(folder / 'run.sh'), *args])
        r = subprocess.run([SHELL, '-c', command], env=cfg, capture_output=True, text=True, timeout=limit(90))
        assert r.returncode == code, (args, r.returncode, r.stdout, r.stderr)
        checks += 1
        return r

    def deep(state, extra_env=None):
        global checks
        cfg = dict(env, MZD_WORKER_DIRECT='1', **(extra_env or {}))
        before = {p.relative_to(usb).as_posix(): md5(p.read_bytes()) for p in usb.rglob('*') if p.is_file()}
        r = subprocess.run(
            [SHELL, '-c', 'exec /bin/sh ' + shlex.quote(bp(folder / 'run.sh')) + ' status'],
            env=cfg,
            capture_output=True,
            text=True,
            timeout=limit(90),
        )
        assert r.returncode == 0 and r.stdout == state + '\n', (r.returncode, r.stdout, r.stderr)
        assert before == {p.relative_to(usb).as_posix(): md5(p.read_bytes()) for p in usb.rglob('*') if p.is_file()}, 'Status wrote to USB'
        checks += 1
        return r

    def run_reset(phase, code=0, extra_env=None, usb_hook=False):
        # Restore System runs the saved hook, or the one on the USB drive when nothing is installed.
        global checks
        hook = folder if usb_hook else persist / 'mzd-tweaks/installed' / ID / 'package/tweaks' / ID
        cfg = dict(env, **(extra_env or {}))
        r = subprocess.run(
            [SHELL, '-c', 'exec /bin/sh ' + shlex.quote(bp(hook / 'reset.sh')) + ' ' + phase],
            env=cfg,
            capture_output=True,
            text=True,
            timeout=limit(90),
        )
        assert r.returncode == code, (phase, r.returncode, r.stdout, r.stderr)
        checks += 1
        return r

    css_target = css_dir / 'widescreen.css'
    font_names = [
        'Tipperary_ExtraCondensed.ttf',
        'Tipperary_ExtraCondensed-Bold.ttf',
        'Tipperary_ExtraCondensed-BoldItalic.ttf',
        'Tipperary_ExtraCondensed-Italic.ttf',
    ]
    font_base_targets = {name: font_base_dir / name for name in font_names}
    font_targets = {name: font_dir / name for name in font_names}
    css_asset = folder / 'assets/widescreen.css'
    font_assets = {name: folder / 'assets/fonts' / name for name in font_names}

    # 1. Uninstalled status & unavailable when the target is missing.
    deep('uninstalled')
    index_file.unlink()
    r = deep('unavailable')
    assert r.stderr.strip()
    write(index_file, stock_index)

    # 2. Unknown file at a payload path blocks install and reports unavailable.
    write(css_target, 'foreign css\n')
    r = deep('unavailable')
    assert 'Unknown or altered file' in r.stderr
    call(['action', ID, 'install'], 1)
    assert css_target.read_text(encoding='utf-8') == 'foreign css\n'
    assert index_file.read_text(encoding='utf-8') == stock_index
    css_target.unlink()

    # 3. Install succeeds and is idempotent.
    call(['manifest', ID])
    call(['action', ID, 'install'])
    deep('installed')
    assert index_file.read_text(encoding='utf-8') == mod_index
    assert css_target.read_bytes() == css_asset.read_bytes()
    for name in font_names:
        assert font_base_targets[name].read_bytes() == font_assets[name].read_bytes()
        assert font_targets[name].read_bytes() == font_assets[name].read_bytes()

    call(['action', ID, 'install'])
    deep('installed')

    # 4. Partial removal of a payload file reports broken and blocks uninstall.
    font_targets['Tipperary_ExtraCondensed-Bold.ttf'].unlink()
    r = deep('broken')
    assert r.stderr.strip()
    call(['action', ID, 'uninstall'], 1)
    font_targets['Tipperary_ExtraCondensed-Bold.ttf'].write_bytes(
        font_assets['Tipperary_ExtraCondensed-Bold.ttf'].read_bytes()
    )
    deep('installed')

    # 5. Reset hook: check and prepare change nothing, finish removes the CSS and fonts.
    run_reset('check', 0)
    reset_dir = base / 'reset_dir'
    reset_dir.mkdir()
    sys_dir = base / 'sys_dir'
    sys_dir.mkdir()
    reset_env = {'ACTION': 'run', 'MZD_RESET_DIR': bp(reset_dir), 'MZD_SYSTEM': bp(sys_dir)}

    for missing in ['ACTION', 'MZD_RESET_DIR', 'MZD_SYSTEM']:
        r = run_reset('prepare', 1, dict(reset_env, **{missing: ''}))
    run_reset('prepare', 0, reset_env)
    assert css_target.read_bytes() == css_asset.read_bytes()
    css_target.write_bytes(b'altered css')
    r = run_reset('finish', 1, reset_env)
    assert 'Unknown or altered widescreen file' in r.stderr and css_target.read_bytes() == b'altered css'
    css_target.write_bytes(css_asset.read_bytes())
    font_dir.rename(base / 'moved-fonts')
    font_dir.symlink_to(base / 'moved-fonts')
    for phase in ['check', 'finish']:
        r = run_reset(phase, 1, reset_env)
        assert 'Symbolic link in the path of a widescreen file' in r.stderr, r.stderr
    font_dir.unlink()
    (base / 'moved-fonts').rename(font_dir)
    # That finish stopped at the fonts below the link; put back what it had already removed.
    css_target.write_bytes(css_asset.read_bytes())
    for name in font_names:
        font_base_targets[name].write_bytes(font_assets[name].read_bytes())
    run_reset('finish', 0, {'ACTION': 'run', 'MZD_RESET_DIR': bp(reset_dir), 'MZD_SYSTEM': bp(sys_dir)})
    assert not css_target.exists()
    for name in font_names:
        assert not font_base_targets[name].exists()
        assert not font_targets[name].exists()
    # Put the payload back to test a full uninstall.
    css_target.write_bytes(css_asset.read_bytes())
    for name in font_names:
        font_base_targets[name].write_bytes(font_assets[name].read_bytes())
        font_targets[name].write_bytes(font_assets[name].read_bytes())
    deep('installed')

    # 6. Uninstall removes payload files, and restores stock index.html.
    call(['action', ID, 'uninstall'])
    deep('uninstalled')
    assert index_file.read_text(encoding='utf-8') == stock_index
    assert not css_target.exists()
    for name in font_names:
        assert not font_base_targets[name].exists()
        assert not font_targets[name].exists()

    call(['action', ID, 'uninstall'])
    deep('uninstalled')

    # 6b. Not installed: the hook on the USB drive reports a file of another mod, leaves it and never blocks.
    css_target.write_bytes(b'css of another mod')
    for phase in ['check', 'prepare', 'finish']:
        r = run_reset(phase, 0, reset_env, usb_hook=True)
        assert 'Left unchanged' in r.stdout and css_target.name in r.stdout, r.stdout
        assert css_target.read_bytes() == b'css of another mod'
    css_target.unlink()
    font_dir.rename(base / 'moved-fonts')
    run_reset('check', 0, usb_hook=True)
    font_dir.symlink_to(base / 'moved-fonts')
    r = run_reset('check', 0, usb_hook=True)
    assert 'Symbolic link in the path, not installed' in r.stdout, r.stdout
    font_dir.unlink()
    (base / 'moved-fonts').rename(font_dir)

    # 7. Busy root remount handling on committed uninstall vs uncommitted/non-busy failures.
    call(['action', ID, 'install'])
    deep('installed')
    index_backup = Path(str(index_file) + '.org')
    assert index_backup.exists()
    existing_reports = {p.name for p in (usb / 'reports' / ID).iterdir()}
    write(busy_marker, '1\n')
    call(['action', ID, 'uninstall'])
    deep('uninstalled')
    assert index_file.read_text(encoding='utf-8') == stock_index
    assert not index_backup.exists()
    assert not css_target.exists()
    for name in font_names:
        assert not font_base_targets[name].exists()
        assert not font_targets[name].exists()
    new_reports = [p for p in (usb / 'reports' / ID).iterdir() if p.name not in existing_reports]
    uninstall_logs = [p / 'run.log' for p in new_reports if p.name.startswith('uninstall-') and not p.name.startswith('uninstall-cleanup-')]
    cleanup_logs = [p / 'run.log' for p in new_reports if p.name.startswith('uninstall-cleanup-')]
    assert len(uninstall_logs) == 1 and len(cleanup_logs) == 1, [p.name for p in new_reports]
    for log_path in uninstall_logs + cleanup_logs:
        assert 'remains writable until restart (open files in use).' in log_path.read_text(encoding='utf-8'), log_path
    busy_marker.unlink()

    # Uncommitted failure in originals.sh keeps busy ro,remount strict (exit 2), then recovers cleanly.
    call(['action', ID, 'install'])
    deep('installed')
    write(busy_marker, '1\n')
    write(fail_originals_mv, '1\n')
    r = call(['action', ID, 'uninstall'], code=2)
    assert 'Do NOT reboot' in r.stderr, r.stderr
    fail_originals_mv.unlink()
    busy_marker.unlink()
    call(['action', ID, 'uninstall'])
    deep('uninstalled')
    assert index_file.read_text(encoding='utf-8') == stock_index
    assert not index_backup.exists()

    # Non-busy remount failure on committed uninstall fails strictly (exit 2).
    call(['action', ID, 'install'])
    deep('installed')
    write(io_err_marker, '1\n')
    r = call(['action', ID, 'uninstall'], code=2)
    assert 'Do NOT reboot' in r.stderr, r.stderr
    io_err_marker.unlink()
    call(['action', ID, 'uninstall'])
    deep('uninstalled')
    assert index_file.read_text(encoding='utf-8') == stock_index
    assert not index_backup.exists()

print('Widescreen checks:', checks)
