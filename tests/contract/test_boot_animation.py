"""Boot Animation real package on synthetic CMU files."""
from pathlib import Path
import hashlib
import os
import shlex
import shutil
import subprocess
import tempfile
from limits import limit

ROOT = Path(__file__).resolve().parents[2]
SHELL = 'C:/Program Files/Git/bin/bash.exe' if os.name == 'nt' else '/bin/sh'
ID = 'boot-animation'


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


checks = 0
with tempfile.TemporaryDirectory(prefix='cmu-boot-animation-') as temporary:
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

    resources_dir = internal / 'jci/resources'
    resources_dir.mkdir(parents=True)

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
    fail_mv_pattern = base / 'fail-mv-pattern'
    write(
        bins / 'mv',
        '#!/bin/sh\n'
        'if [ -e ' + shlex.quote(bp(fail_originals_mv)) + ' ]; then\n'
        '  case "$*" in *mzd-uninstall-boot-animation*) exit 1 ;; esac\n'
        'fi\n'
        'if [ -s ' + shlex.quote(bp(fail_mv_pattern)) + ' ]; then\n'
        '  pattern=$(cat ' + shlex.quote(bp(fail_mv_pattern)) + ')\n'
        '  case "$*" in *"$pattern"*) exit 1 ;; esac\n'
        'fi\n'
        'exec ' + real_mv + ' "$@"\n',
    )
    env = dict(os.environ, PATH=bp(bins) + ':/usr/bin:/bin')

    folder = usb / 'tweaks' / ID
    shutil.copytree(ROOT / 'usb/tweaks' / ID, folder)

    # Stub for the declared conflict: reports peer_state and logs the probe flag.
    peer_state = base / 'peer-state'
    peer_probe_log = base / 'peer-probe.log'
    peer = usb / 'tweaks/widescreen'
    peer.mkdir(parents=True)
    write(
        peer / 'manifest.conf',
        (ROOT / 'usb/tweaks/widescreen/manifest.conf').read_text(encoding='utf-8').replace('reset_entrypoint=reset.sh', 'reset_entrypoint='),
    )
    write(
        peer / 'run.sh',
        '#!/bin/sh\n[ "$1" = status ] || exit 1\n'
        'printf "probe=%s\\n" "${MZD_STATUS_CONFLICT_PROBE:-}" >> ' + shlex.quote(bp(peer_probe_log)) + '\n'
        'cat ' + shlex.quote(bp(peer_state)) + '\n',
    )
    write(peer_state, 'uninstalled\n')
    peer_payload = {
        name: (ROOT / 'usb/tweaks/widescreen/assets/animations' / name).read_bytes()
        for name in ['TranLogo.ivf', 'TranLogoEnd.ivf']
    }

    anim_names = ['TranLogo.ivf', 'TranLogoEnd.ivf']
    stock_anims = {
        name: f'synthetic stock {name} payload\n'.encode('utf-8')
        for name in anim_names
    }
    for name, data in stock_anims.items():
        (resources_dir / name).write_bytes(data)
    other_stock = {name: f'synthetic stock {name} payload\n'.encode('utf-8') for name in ['LoopLogo.ivf', 'ExitLogo.ivf', 'Mazda.png']}
    for name, data in other_stock.items():
        (resources_dir / name).write_bytes(data)

    manifest_text = (
        (folder / 'manifest.conf')
        .read_text(encoding='utf-8')
        .replace('/jci/resources/TranLogo.ivf', bp(resources_dir / 'TranLogo.ivf'))
        .replace('f65c203f3ca52d8fcc03ad14aa040051', md5(stock_anims['TranLogo.ivf']))
    )
    # Fixture collections next to the shipped one: one animation, and a different subset.
    extra_collections = {'exit-only': ['ExitLogo.ivf'], 'mixed': ['LoopLogo.ivf', 'Mazda.png', 'TranLogo.ivf'], 'logo-only': ['Mazda.png']}
    for line, extra in [('options=fading-logo', ' exit-only mixed logo-only'), ('labels=Fading Mazda logo', '|Exit only|Mixed|Logo only')]:
        assert manifest_text.count(line + '\n') == 1, line
        manifest_text = manifest_text.replace(line + '\n', line + extra + '\n')
    write(folder / 'manifest.conf', manifest_text)
    for collection, names in extra_collections.items():
        for name in names:
            write(folder / 'assets/collections' / collection / name, f'{collection} {name}\n')

    managed_text = (
        (folder / 'managed-paths.tsv')
        .read_text(encoding='utf-8')
        .replace('/jci/resources', bp(resources_dir))
    )
    managed_text += ''.join(
        f'patch\t{bp(resources_dir / name)}\tcollection={collection}\n' for collection, names in extra_collections.items() for name in names
    )
    write(folder / 'managed-paths.tsv', managed_text)

    write(
        folder / 'assets/animations.tsv',
        ''.join(f'{name}\t{md5(data)}\n' for name, data in {**stock_anims, **other_stock}.items()),
    )

    for script_name, pairs in [
        ('collections.sh', [('RESOURCES_DIR=/jci/resources', 'RESOURCES_DIR=' + shlex.quote(bp(resources_dir)))]),
    ]:
        script = folder / script_name
        text = script.read_text(encoding='utf-8')
        for old, new in pairs:
            # A silent no-op would point the test at real /jci paths.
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
        before = {p.relative_to(usb).as_posix(): md5(p.read_bytes()) for p in usb.rglob('*') if p.is_file()}
        r = direct(['status'], code=0, extra_env=extra_env)
        assert r.stdout == state + '\n', (r.returncode, r.stdout, r.stderr)
        assert before == {p.relative_to(usb).as_posix(): md5(p.read_bytes()) for p in usb.rglob('*') if p.is_file()}, 'Status wrote to USB'
        checks += 1
        return r

    def run_reset(phase, code=0, extra_env=None):
        global checks
        cfg = dict(env, **(extra_env or {}))
        r = subprocess.run(
            [SHELL, '-c', 'exec /bin/sh ' + shlex.quote(bp(folder / 'reset.sh')) + ' ' + phase],
            env=cfg,
            capture_output=True,
            text=True,
            timeout=limit(90),
        )
        assert r.returncode == code, (phase, r.returncode, r.stdout, r.stderr)
        checks += 1
        return r

    anim_targets = {name: resources_dir / name for name in anim_names}
    anim_backups = {name: resources_dir / f'{name}.org' for name in anim_names}
    anim_assets = {name: folder / 'assets/collections/fading-logo' / name for name in anim_names}

    # 0. Usage and invalid CLI invocations.
    for args in [[], ['--help'], ['-h']]:
        r = direct(args, code=0)
        assert 'Usage:' in r.stdout
    direct(['bogus'], code=1)
    direct(['status', 'extra'], code=1)

    # 1. Uninstalled status, firmware checks, busy lock, and missing/foreign resource refusal.
    deep('uninstalled')

    write(version, 'JCI_SW_VER="MAZ_CMU-150_70.00.100"\n')
    r = deep('unavailable')
    assert 'Requires firmware 74.00.324' in r.stderr
    version.unlink()
    r = direct(['status'], code=1)
    assert r.stdout == '' and 'firmware version' in r.stderr
    write(version, 'JCI_SW_VER="MAZ_CMU-150_74.00.324"\n')

    target_lock = base / 'locks/jci-resources.lock'
    target_lock.mkdir()
    r = direct(['status'], code=1)
    assert r.stdout == '' and 'Target is busy' in r.stderr
    target_lock.rmdir()

    anim_targets['TranLogoEnd.ivf'].unlink()
    r = deep('unavailable')
    assert 'Missing or unsupported boot animation resource' in r.stderr
    anim_targets['TranLogoEnd.ivf'].write_bytes(stock_anims['TranLogoEnd.ivf'])

    anim_targets['TranLogo.ivf'].write_bytes(b'foreign transition animation')
    r = deep('unavailable')
    assert 'Unknown or altered resource' in r.stderr
    call(['action', ID, 'install'], 1)
    assert anim_targets['TranLogo.ivf'].read_bytes() == b'foreign transition animation'
    anim_targets['TranLogo.ivf'].write_bytes(stock_anims['TranLogo.ivf'])

    # 1b. Declared conflict: any present widescreen blocks boot-animation at runtime, even without a saved package.
    peer_probe_log.unlink(missing_ok=True)
    for peer_result in ['installed', 'broken', 'unavailable']:
        write(peer_state, peer_result + '\n')
        r = deep('unavailable')
        assert 'Conflicting or unresolved tweak: widescreen.' in r.stderr, r.stderr
        r = direct(['install'], 1)
        assert 'Conflicting or unresolved tweak: widescreen.' in r.stderr, r.stderr
        for name in anim_names:
            assert anim_targets[name].read_bytes() == stock_anims[name]
            assert not anim_backups[name].exists()
    write(peer_state, 'uninstalled\n')
    deep('uninstalled')
    # The peer is asked only about its own payload, so symmetric conflicts do not recurse.
    assert set(peer_probe_log.read_text(encoding='utf-8').split()) == {'probe=1'}

    # 1c. A conflict probe of boot-animation reports only whether its own payload is present.
    probe = {'MZD_STATUS_CONFLICT_PROBE': '1'}
    for name in anim_names:
        anim_backups[name].write_bytes(stock_anims[name])
        anim_targets[name].write_bytes(peer_payload[name])
    deep('uninstalled', probe)
    r = deep('unavailable')
    assert 'Unknown or altered resource' in r.stderr
    anim_backups['TranLogo.ivf'].write_bytes(b'foreign backup')
    deep('unavailable', probe)
    for name in anim_names:
        anim_targets[name].write_bytes(stock_anims[name])
        anim_backups[name].unlink()
    deep('uninstalled')

    # 1d. Wrong firmware refuses install and uninstall without changes.
    write(version, 'JCI_SW_VER="MAZ_CMU-150_70.00.100"\n')
    for action in ['install', 'uninstall']:
        r = direct([action], 1)
        assert 'Requires firmware 74.00.324' in r.stderr, r.stderr
    for name in anim_names:
        assert anim_targets[name].read_bytes() == stock_anims[name]
    write(version, 'JCI_SW_VER="MAZ_CMU-150_74.00.324"\n')

    # 2. Conflict refusal when widescreen is registered as installed.
    conflict_entry = persist / 'mzd-tweaks/installed/widescreen'
    conflict_entry.mkdir(parents=True)
    r = call(['action', ID, 'install'], 1)
    assert 'Conflicting saved installation: widescreen' in r.stderr
    assert anim_targets['TranLogo.ivf'].read_bytes() == stock_anims['TranLogo.ivf']
    shutil.rmtree(conflict_entry)

    # 3. Install creates .org backups (preserving pre-existing valid .org), replaces animations, and is idempotent.
    anim_backups['TranLogoEnd.ivf'].write_bytes(stock_anims['TranLogoEnd.ivf'])
    os.chmod(anim_targets['TranLogo.ivf'], 0o640)
    call(['manifest', ID])
    call(['action', ID, 'install'])
    deep('installed')
    for name in anim_names:
        assert anim_targets[name].read_bytes() == anim_assets[name].read_bytes()
        assert anim_backups[name].read_bytes() == stock_anims[name]
    assert (anim_targets['TranLogo.ivf'].stat().st_mode & 0o777) == 0o640

    call(['action', ID, 'install'])
    deep('installed')
    r = direct(['install'])
    assert 'already installed; nothing changed' in r.stdout and 'Restart' not in r.stdout, r.stdout

    # 3b. A conflicting tweak appearing next to an installed boot-animation reports broken.
    write(peer_state, 'installed\n')
    r = deep('broken')
    assert 'Conflicting or unresolved tweak: widescreen.' in r.stderr
    write(peer_state, 'uninstalled\n')
    deep('installed')

    # 4. Partial state or missing backup reports broken and blocks uninstall.
    anim_targets['TranLogoEnd.ivf'].write_bytes(stock_anims['TranLogoEnd.ivf'])
    r = deep('broken')
    assert 'only partly replaced' in r.stderr
    call(['action', ID, 'uninstall'], 1)
    anim_targets['TranLogoEnd.ivf'].write_bytes(anim_assets['TranLogoEnd.ivf'].read_bytes())
    deep('installed')

    anim_backups['TranLogo.ivf'].unlink()
    r = deep('broken')
    assert 'no verified original backup' in r.stderr
    call(['action', ID, 'uninstall'], 1)
    anim_backups['TranLogo.ivf'].write_bytes(stock_anims['TranLogo.ivf'])
    deep('installed')

    anim_backups['TranLogoEnd.ivf'].write_bytes(b'foreign backup')
    r = deep('broken')
    assert 'Invalid boot animation OEM backup' in r.stderr
    anim_backups['TranLogoEnd.ivf'].unlink()
    anim_backups['TranLogoEnd.ivf'].symlink_to(anim_targets['TranLogoEnd.ivf'])
    r = deep('broken')
    assert 'Invalid boot animation OEM backup' in r.stderr
    anim_backups['TranLogoEnd.ivf'].unlink()
    anim_backups['TranLogoEnd.ivf'].write_bytes(stock_anims['TranLogoEnd.ivf'])
    anim_targets['TranLogoEnd.ivf'].write_bytes(b'foreign transition end')
    r = deep('broken')
    assert 'Unknown or altered resource' in r.stderr
    anim_targets['TranLogoEnd.ivf'].write_bytes(anim_assets['TranLogoEnd.ivf'].read_bytes())
    deep('installed')

    # 5. Reset hook check & prepare verify animations, finish requires restored resources.
    run_reset('check', 0)
    reset_dir = base / 'reset_dir'
    reset_dir.mkdir()
    sys_dir = base / 'sys_dir'
    sys_dir.mkdir()
    reset_env = {'ACTION': 'run', 'MZD_RESET_DIR': bp(reset_dir), 'MZD_SYSTEM': bp(sys_dir)}

    # 5a. Reset hook refusals: arguments, environment, OEM backup and table validation.
    for args in [[], ['bogus']]:
        r = subprocess.run([SHELL, bp(folder / 'reset.sh'), *args], env=env, capture_output=True, text=True, timeout=limit(60))
        assert r.returncode == 1 and r.stderr.strip(), (args, r.stderr)
    for missing, reason in [('ACTION', 'ACTION=run'), ('MZD_RESET_DIR', 'MZD_RESET_DIR'), ('MZD_SYSTEM', 'MZD_SYSTEM')]:
        r = run_reset('prepare', 1, dict(reset_env, **{missing: ''}))
        assert reason in r.stderr, r.stderr
    # Current content is irrelevant while a verified OEM backup exists: Restore System
    # archives it and restores the backup. No peer payload hashes are hard-coded.
    for name in anim_names:
        anim_targets[name].write_bytes(peer_payload[name])
    run_reset('check', 0)
    anim_targets['TranLogo.ivf'].write_bytes(b'foreign transition animation')
    run_reset('check', 0)
    r = run_reset('finish', 1, reset_env)
    assert 'Unknown or unrestored boot animation resource' in r.stderr
    for name in anim_names:
        anim_targets[name].write_bytes(anim_assets[name].read_bytes())
    anim_backups['TranLogo.ivf'].write_bytes(b'foreign backup')
    r = run_reset('check', 1)
    assert 'does not match the OEM hash' in r.stderr
    anim_backups['TranLogo.ivf'].unlink()
    r = run_reset('check', 1)
    assert 'no verified OEM backup' in r.stderr
    anim_backups['TranLogo.ivf'].write_bytes(stock_anims['TranLogo.ivf'])
    anim_targets['TranLogoEnd.ivf'].unlink()
    r = run_reset('check', 1)
    assert 'Missing or unsupported boot animation resource' in r.stderr
    anim_targets['TranLogoEnd.ivf'].write_bytes(anim_assets['TranLogoEnd.ivf'].read_bytes())
    table = folder / 'assets/animations.tsv'
    table_text = table.read_text(encoding='utf-8')
    for broken_table in [
        '',
        table_text.replace('\n', '\tanimations/x\n', 1),
        ''.join(table_text.splitlines(keepends=True)[1:]),
        table_text + table_text.splitlines(keepends=True)[0],
    ]:
        write(table, broken_table)
        r = run_reset('check', 1)
        assert 'Boot animation table' in r.stderr and 'selected collection' in r.stderr, r.stderr
        r = direct(['status'], 1)
        assert r.stdout == '' and 'Boot animation table' in r.stderr, r.stderr
    write(table, table_text)
    # A collection file that is not a stock animation is refused, for example a misspelled name.
    for name in ['Tranlogo2.ivf', 'Mazda2.png']:
        unknown_file = folder / 'assets/collections/fading-logo' / name
        write(unknown_file, 'unknown')
        for r in [run_reset('check', 1), direct(['status'], 1)]:
            assert r.stdout == '' and 'unknown file' in r.stderr and name in r.stderr, r.stderr
        unknown_file.unlink()
    shipped = folder / 'assets/collections/fading-logo'
    shipped.rename(base / 'shipped')
    shipped.mkdir()
    for r in [run_reset('check', 1), direct(['status'], 1)]:
        assert r.stdout == '' and 'collection is empty' in r.stderr, r.stderr
    shipped.rmdir()
    (base / 'shipped').rename(shipped)
    run_reset('check', 0)
    run_reset('prepare', 0, reset_env)
    assert (reset_dir / 'animations.tsv').read_text(encoding='utf-8') == (folder / 'assets/animations.tsv').read_text(encoding='utf-8')
    r = run_reset('finish', 1, {'ACTION': 'run', 'MZD_RESET_DIR': bp(reset_dir), 'MZD_SYSTEM': bp(sys_dir)})
    assert 'Unknown or unrestored boot animation resource' in r.stderr
    for name in anim_names:
        anim_targets[name].write_bytes(stock_anims[name])
    run_reset('finish', 0, {'ACTION': 'run', 'MZD_RESET_DIR': bp(reset_dir), 'MZD_SYSTEM': bp(sys_dir)})

    # Restore installed bytes and test full uninstall (pre-existing TranLogoEnd.ivf.org preserved, owned .org removed).
    for name in anim_names:
        anim_targets[name].write_bytes(anim_assets[name].read_bytes())
    deep('installed')

    # 6. Uninstall restores stock animations and cleans owned .org files.
    call(['action', ID, 'uninstall'])
    deep('uninstalled')
    for name in anim_names:
        assert anim_targets[name].read_bytes() == stock_anims[name]
        if name == 'TranLogoEnd.ivf':
            assert anim_backups[name].read_bytes() == stock_anims[name]
        else:
            assert not anim_backups[name].exists()
    assert (anim_targets['TranLogo.ivf'].stat().st_mode & 0o777) == 0o640
    anim_backups['TranLogoEnd.ivf'].unlink()

    call(['action', ID, 'uninstall'])
    deep('uninstalled')

    # 7. Busy root remount handling on committed uninstall vs uncommitted/non-busy failures.
    call(['action', ID, 'install'])
    deep('installed')
    existing_reports = {p.name for p in (usb / 'reports' / ID).iterdir()}
    write(busy_marker, '1\n')
    call(['action', ID, 'uninstall'])
    deep('uninstalled')
    for name in anim_names:
        assert anim_targets[name].read_bytes() == stock_anims[name]
        assert not anim_backups[name].exists()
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
    for name in anim_names:
        assert anim_targets[name].read_bytes() == stock_anims[name]
        assert not anim_backups[name].exists()

    # Non-busy remount failure on committed uninstall fails strictly (exit 2).
    call(['action', ID, 'install'])
    deep('installed')
    write(io_err_marker, '1\n')
    r = call(['action', ID, 'uninstall'], code=2)
    assert 'Do NOT reboot' in r.stderr, r.stderr
    io_err_marker.unlink()
    call(['action', ID, 'uninstall'])
    deep('uninstalled')
    for name in anim_names:
        assert anim_targets[name].read_bytes() == stock_anims[name]
        assert not anim_backups[name].exists()

    # 8. Worker rollback on failed writes: entry state returns, owned temporaries and new .org backups go away.
    def no_temps():
        assert not list(internal.rglob('*.mzd-restore-*')), list(internal.rglob('*.mzd-restore-*'))

    # 8a. Install fails replacing the second file: the first is rolled back and both new backups are removed.
    write(fail_mv_pattern, 'TranLogoEnd.ivf.mzd-restore-')
    r = direct(['install'], 1)
    assert 'Cannot write boot animation file' in r.stderr and 'TranLogoEnd.ivf' in r.stderr, r.stderr
    for name in anim_names:
        assert anim_targets[name].read_bytes() == stock_anims[name]
        assert not anim_backups[name].exists(), name
    no_temps()
    fail_mv_pattern.unlink()
    deep('uninstalled')

    # 8b. The same failure keeps an OEM backup that existed before the run.
    anim_backups['TranLogoEnd.ivf'].write_bytes(stock_anims['TranLogoEnd.ivf'])
    write(fail_mv_pattern, 'TranLogoEnd.ivf.mzd-restore-')
    direct(['install'], 1)
    assert anim_backups['TranLogoEnd.ivf'].read_bytes() == stock_anims['TranLogoEnd.ivf']
    assert not anim_backups['TranLogo.ivf'].exists()
    no_temps()
    fail_mv_pattern.unlink()
    anim_backups['TranLogoEnd.ivf'].unlink()

    # 8c. Install fails creating the second backup: the first new backup is removed, targets stay stock.
    write(fail_mv_pattern, 'TranLogoEnd.ivf.org.mzd-restore-')
    direct(['install'], 1)
    for name in anim_names:
        assert anim_targets[name].read_bytes() == stock_anims[name]
        assert not anim_backups[name].exists(), name
    no_temps()
    fail_mv_pattern.unlink()
    deep('uninstalled')

    # 8d. Uninstall fails restoring the second file: the first returns to the installed payload.
    direct(['install'])
    deep('installed')
    write(fail_mv_pattern, 'TranLogoEnd.ivf.mzd-restore-')
    r = direct(['uninstall'], 1)
    assert 'Cannot write boot animation file' in r.stderr, r.stderr
    for name in anim_names:
        assert anim_targets[name].read_bytes() == anim_assets[name].read_bytes()
        assert anim_backups[name].read_bytes() == stock_anims[name]
    no_temps()
    fail_mv_pattern.unlink()
    deep('installed')
    direct(['uninstall'])
    deep('uninstalled')
    r = direct(['uninstall'])
    assert 'already uninstalled; nothing changed' in r.stdout, r.stdout

    # 9. The selected collection decides which animations are replaced, owned and saved.
    all_stock = {**stock_anims, **other_stock}
    for name in anim_names:
        anim_backups[name].unlink()  # Direct worker runs above leave them to the package controller.
    saved = persist / 'mzd-tweaks/installed' / ID
    for collection, names in extra_collections.items():
        call(['action', ID, 'install', 'collection=' + collection])
        for name, data in all_stock.items():
            target = resources_dir / name
            if name in names:
                assert target.read_bytes() == (folder / 'assets/collections' / collection / name).read_bytes(), (collection, name)
                assert (resources_dir / f'{name}.org').read_bytes() == data
            else:
                assert target.read_bytes() == data, (collection, name)
                assert not (resources_dir / f'{name}.org').exists(), (collection, name)
        saved_collections = saved / f'package/tweaks/{ID}/assets/collections'
        assert [p.name for p in saved_collections.iterdir()] == [collection]
        assert sorted(p.name for p in (saved_collections / collection).iterdir()) == names
        assert sorted((saved / 'paths.tsv').read_text(encoding='utf-8').splitlines()) == sorted(f'patch\t{bp(resources_dir / name)}' for name in names)
        assert call(['statuses', ID]).stdout.split('\t')[1] == 'installed'
        # Another collection needs an uninstall first; the same one is a no-op.
        r = call(['action', ID, 'install'], 1)
        assert 'Settings differ' in r.stderr, r.stderr
        call(['action', ID, 'install', 'collection=' + collection])
        # The saved reset hook checks the saved collection, not the default one.
        first = resources_dir / f'{names[0]}.org'
        backup = first.read_bytes()
        first.unlink()
        r = subprocess.run(
            [SHELL, bp(saved / f'package/tweaks/{ID}/reset.sh'), 'check'],
            env=dict(env, MZD_SETTINGS_FILE=bp(saved / 'package/settings.conf')),
            capture_output=True, text=True, timeout=limit(90),
        )
        assert r.returncode == 1 and f'{names[0]}' in r.stderr and 'no verified OEM backup' in r.stderr, r.stderr
        first.write_bytes(backup)
        call(['action', ID, 'uninstall'])
        for name, data in all_stock.items():
            assert (resources_dir / name).read_bytes() == data
            assert not (resources_dir / f'{name}.org').exists()
        assert not saved.exists()
    r = call(['action', ID, 'install', 'collection=unknown'], 1)
    assert 'Invalid value for collection' in r.stderr, r.stderr
    deep('uninstalled')

print('Boot Animation checks:', checks)
