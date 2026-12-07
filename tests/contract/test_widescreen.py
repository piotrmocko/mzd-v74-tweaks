"""Widescreen real package on synthetic CMU files."""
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
    resources_dir = internal / 'jci/resources'
    css_dir.mkdir(parents=True)
    font_dir.mkdir(parents=True)
    resources_dir.mkdir(parents=True)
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
            'dirname', 'mktemp', 'mkdir', 'rm', 'cat', 'grep', 'chmod', 'du', 'dd', 'od',
        ]:
            os.symlink(busybox, bins / name)
        real_mv = shlex.quote(bp(busybox)) + ' mv'
    else:
        real_mv = shlex.quote(bp(shutil.which('mv') or '/bin/mv'))
    write(bins / 'sync', '#!/bin/sh\nexit 0\n')
    write(bins / 'df', '#!/bin/sh\nprintf "Filesystem 1024-blocks Used Available Capacity Mounted\\nfixture 1000000 1 900000 1%% persist\\n"\n')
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
        timeout=15,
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

    sm_conf = internal / 'jci/sm/sm.conf'
    sm_wcp_conf = internal / 'jci/sm/sm_WCP.conf'
    system_mod = internal / 'jci/system/svcjciblmsystem.so'
    client_mod = internal / 'jci/lib/libjcilvds_client.so'
    stock_sm = (
        '<services>\n'
        '    <service type="jci_service" name="system_mazda_my14" path="/jci/system/svcjciblmsystem.so">\n'
        '        <!-- dependency type="service" value="vim_app"/ -->\n'
        '    </service>\n'
        '    <service type="jci_service" name="jciBLMSettings" path="/jci/settings/svcjciblmsettings.so">\n'
        '        <dependency type="service" value="system_mazda_my14"/>\n'
        '    </service>\n'
        '</services>\n'
    )
    write(sm_conf, stock_sm)
    write(sm_wcp_conf, stock_sm)
    write(system_mod, 'synthetic system service\n')
    write(client_mod, 'synthetic lvds client\n')
    sm_md5 = md5(stock_sm.encode('utf-8'))
    system_md5 = md5(system_mod.read_bytes())
    client_md5 = md5(client_mod.read_bytes())

    managed_text = (
        (folder / 'managed-paths.tsv')
        .read_text(encoding='utf-8')
        .replace('/jci/gui/index.html', bp(index_file))
        .replace('/jci/gui/common/css', bp(css_dir))
        .replace('/jci/fonts/CHN', bp(font_dir))
        .replace('/jci/fonts', bp(font_base_dir))
        .replace('/jci/resources', bp(resources_dir))
        .replace('/jci/sm/sm.conf', bp(sm_conf))
        .replace('/jci/sm/sm_WCP.conf', bp(sm_wcp_conf))
        .replace('/tmp/mnt/data_persist', bp(persist))
    )
    write(folder / 'managed-paths.tsv', managed_text)

    anim_names = ['newLoopLogo.ivf', 'LoopLogo.ivf', 'ExitLogo.ivf', 'TranLogo.ivf', 'TranLogoEnd.ivf', 'Mazda.png']
    stock_anims = {
        name: f'synthetic stock {name} payload\n'.encode('utf-8')
        for name in anim_names
    }
    for name, data in stock_anims.items():
        (resources_dir / name).write_bytes(data)
    write(
        folder / 'assets/animations.tsv',
        ''.join(f'{name}\t{md5(stock_anims[name])}\tanimations/{name}\n' for name in anim_names),
    )

    for script_name in ['run.sh', 'reset.sh']:
        script = folder / script_name
        text = (
            script.read_text(encoding='utf-8')
            .replace('GUI_CSS_DIR=/jci/gui/common/css', 'GUI_CSS_DIR=' + shlex.quote(bp(css_dir)))
            .replace('FONT_BASE_DIR=/jci/fonts', 'FONT_BASE_DIR=' + shlex.quote(bp(font_base_dir)))
            .replace('RESOURCES_DIR=/jci/resources', 'RESOURCES_DIR=' + shlex.quote(bp(resources_dir)))
            .replace('RESOURCES_LOCK=/tmp/mzd-widescreen-resources.lock', 'RESOURCES_LOCK=' + shlex.quote(bp(base / 'locks/resources.lock')))
            .replace('/tmp/mzd-sm-config-tweak.lock', bp(base / 'locks/sm-config.lock'))
            .replace('/tmp/mnt/data_persist', bp(persist))
            .replace('/jci/sm/sm.conf', bp(sm_conf))
            .replace('/jci/sm/sm_WCP.conf', bp(sm_wcp_conf))
            .replace('74d9fc389b74fb01d0cfc2615a82c782', sm_md5)
            .replace('030e918f5d6edcd62d196ee37b86fe99', sm_md5)
            .replace('/jci/system/svcjciblmsystem.so', bp(system_mod))
            .replace('99e69bc2ce43e73be2f6001d9eec6a83', system_md5)
            .replace('/jci/lib/libjcilvds_client.so', bp(client_mod))
            .replace('3e8fbfa2870ce3f54ff26cb2934ba0b6', client_md5)
        )
        write(script, text)

    def call(args, code=0):
        global checks
        command = 'exec /bin/sh ' + ' '.join(shlex.quote(a) for a in [bp(usb / 'installer.sh'), *args])
        r = subprocess.run([SHELL, '-c', command], env=env, capture_output=True, text=True, timeout=150)
        assert r.returncode == code, (args, r.returncode, r.stdout, r.stderr)
        checks += 1
        return r

    def deep(state):
        global checks
        cfg = dict(env, MZD_WORKER_DIRECT='1')
        before = {p.relative_to(usb).as_posix(): md5(p.read_bytes()) for p in usb.rglob('*') if p.is_file()}
        r = subprocess.run(
            [SHELL, '-c', 'exec /bin/sh ' + shlex.quote(bp(folder / 'run.sh')) + ' status'],
            env=cfg,
            capture_output=True,
            text=True,
            timeout=90,
        )
        assert r.returncode == 0 and r.stdout == state + '\n', (r.returncode, r.stdout, r.stderr)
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
            timeout=90,
        )
        assert r.returncode == code, (phase, r.returncode, r.stdout, r.stderr)
        checks += 1
        return r

    css_target = css_dir / 'widescreen.css'
    font_base_reg_target = font_base_dir / 'SairaExtraCondensed-Regular.ttf'
    font_base_med_target = font_base_dir / 'SairaExtraCondensed-Medium.ttf'
    font_reg_target = font_dir / 'SairaExtraCondensed-Regular.ttf'
    font_med_target = font_dir / 'SairaExtraCondensed-Medium.ttf'
    css_asset = folder / 'assets/widescreen.css'
    font_reg_asset = folder / 'assets/fonts/SairaExtraCondensed-Regular.ttf'
    font_med_asset = folder / 'assets/fonts/SairaExtraCondensed-Medium.ttf'
    anim_targets = {name: resources_dir / name for name in anim_names}
    anim_backups = {name: resources_dir / f'{name}.org' for name in anim_names}
    anim_assets = {name: folder / 'assets/animations' / name for name in anim_names}

    # 1. Uninstalled status & unavailable when target or animation resource is missing/foreign.
    deep('uninstalled')
    index_file.unlink()
    r = deep('unavailable')
    assert r.stderr.strip()
    write(index_file, stock_index)

    anim_targets['Mazda.png'].unlink()
    r = deep('unavailable')
    assert 'Missing or unsupported widescreen animation resource' in r.stderr
    anim_targets['Mazda.png'].write_bytes(stock_anims['Mazda.png'])

    # 2. Unknown file at payload or animation path blocks install and reports unavailable.
    write(css_target, 'foreign css\n')
    r = deep('unavailable')
    assert 'Unknown or altered file' in r.stderr
    call(['action', ID, 'install'], 1)
    assert css_target.read_text(encoding='utf-8') == 'foreign css\n'
    assert index_file.read_text(encoding='utf-8') == stock_index
    css_target.unlink()

    anim_targets['LoopLogo.ivf'].write_bytes(b'foreign loop logo')
    r = deep('unavailable')
    assert 'Unknown or altered resource' in r.stderr
    call(['action', ID, 'install'], 1)
    assert anim_targets['LoopLogo.ivf'].read_bytes() == b'foreign loop logo'
    anim_targets['LoopLogo.ivf'].write_bytes(stock_anims['LoopLogo.ivf'])

    # 3. Install succeeds, creates .org backups (preserving pre-existing valid .org), replaces animations, and is idempotent.
    anim_backups['ExitLogo.ivf'].write_bytes(stock_anims['ExitLogo.ivf'])
    os.chmod(anim_targets['Mazda.png'], 0o640)
    call(['manifest', ID])
    call(['action', ID, 'install'])
    deep('installed')
    assert index_file.read_text(encoding='utf-8') == mod_index
    assert css_target.read_bytes() == css_asset.read_bytes()
    assert font_base_reg_target.read_bytes() == font_reg_asset.read_bytes()
    assert font_base_med_target.read_bytes() == font_med_asset.read_bytes()
    assert font_reg_target.read_bytes() == font_reg_asset.read_bytes()
    assert font_med_target.read_bytes() == font_med_asset.read_bytes()
    for name in anim_names:
        assert anim_targets[name].read_bytes() == anim_assets[name].read_bytes()
        assert anim_backups[name].read_bytes() == stock_anims[name]
    assert (anim_targets['Mazda.png'].stat().st_mode & 0o777) == 0o640

    call(['action', ID, 'install'])
    deep('installed')

    # 4. Partial removal of a payload file or animation backup reports broken and blocks uninstall.
    font_med_target.unlink()
    r = deep('broken')
    assert r.stderr.strip()
    call(['action', ID, 'uninstall'], 1)
    font_med_target.write_bytes(font_med_asset.read_bytes())
    deep('installed')

    anim_backups['newLoopLogo.ivf'].unlink()
    r = deep('broken')
    assert 'no verified original backup' in r.stderr
    call(['action', ID, 'uninstall'], 1)
    anim_backups['newLoopLogo.ivf'].write_bytes(stock_anims['newLoopLogo.ivf'])
    deep('installed')

    # 5. Reset hook check & prepare verify animations, finish requires restored resources before removing CSS/fonts.
    run_reset('check', 0)
    reset_dir = base / 'reset_dir'
    reset_dir.mkdir()
    sys_dir = base / 'sys_dir'
    sys_dir.mkdir()
    run_reset('prepare', 0, {'ACTION': 'run', 'MZD_RESET_DIR': bp(reset_dir), 'MZD_SYSTEM': bp(sys_dir)})
    assert (reset_dir / 'animations.tsv').read_text(encoding='utf-8') == (folder / 'assets/animations.tsv').read_text(encoding='utf-8')
    r = run_reset('finish', 1, {'ACTION': 'run', 'MZD_RESET_DIR': bp(reset_dir), 'MZD_SYSTEM': bp(sys_dir)})
    assert 'Unknown or unrestored widescreen animation resource' in r.stderr
    for name in anim_names:
        anim_targets[name].write_bytes(stock_anims[name])
    run_reset('finish', 0, {'ACTION': 'run', 'MZD_RESET_DIR': bp(reset_dir), 'MZD_SYSTEM': bp(sys_dir)})
    assert (
        not css_target.exists()
        and not font_base_reg_target.exists()
        and not font_base_med_target.exists()
        and not font_reg_target.exists()
        and not font_med_target.exists()
    )
    # Restore payload & animation files + test full uninstall (pre-existing ExitLogo.ivf.org preserved, owned .org removed).
    css_target.write_bytes(css_asset.read_bytes())
    font_base_reg_target.write_bytes(font_reg_asset.read_bytes())
    font_base_med_target.write_bytes(font_med_asset.read_bytes())
    font_reg_target.write_bytes(font_reg_asset.read_bytes())
    font_med_target.write_bytes(font_med_asset.read_bytes())
    for name in anim_names:
        anim_targets[name].write_bytes(anim_assets[name].read_bytes())
    deep('installed')

    # 6. Uninstall removes payload files, restores stock index.html + animations, and cleans owned .org files.
    call(['action', ID, 'uninstall'])
    deep('uninstalled')
    assert index_file.read_text(encoding='utf-8') == stock_index
    for name in anim_names:
        assert anim_targets[name].read_bytes() == stock_anims[name]
        if name == 'ExitLogo.ivf':
            assert anim_backups[name].read_bytes() == stock_anims[name]
        else:
            assert not anim_backups[name].exists()
    anim_backups['ExitLogo.ivf'].unlink()
    assert (
        not css_target.exists()
        and not font_base_reg_target.exists()
        and not font_base_med_target.exists()
        and not font_reg_target.exists()
        and not font_med_target.exists()
    )

    call(['action', ID, 'uninstall'])
    deep('uninstalled')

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
    assert (
        not css_target.exists()
        and not font_base_reg_target.exists()
        and not font_base_med_target.exists()
        and not font_reg_target.exists()
        and not font_med_target.exists()
    )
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

    # Optional LVDS handshake fix: default off leaves sm.conf/sm_WCP.conf untouched.
    shim_asset = folder / 'assets/lvds-handshake-fix.so'
    assert shim_asset.read_bytes()[:4] == b'\x7fELF', 'lvds-handshake-fix.so must be an ARM ELF binary.'
    shim_deploy = persist / 'mzd-tweaks/shims' / ID / 'lvds-handshake-fix.so'
    assert sm_conf.read_text(encoding='utf-8') == stock_sm
    assert sm_wcp_conf.read_text(encoding='utf-8') == stock_sm
    assert not shim_deploy.exists()

    # With lvds_handshake_fix=true, incompatible native modules are refused.
    orig_system = system_mod.read_bytes()
    system_mod.write_bytes(b'unsupported system module')
    call(['action', ID, 'install', 'lvds_handshake_fix=true'], code=1)
    assert sm_conf.read_text(encoding='utf-8') == stock_sm and not shim_deploy.exists()
    system_mod.write_bytes(orig_system)

    orig_client = client_mod.read_bytes()
    client_mod.write_bytes(b'unsupported client module')
    call(['action', ID, 'install', 'lvds_handshake_fix=true'], code=1)
    assert sm_wcp_conf.read_text(encoding='utf-8') == stock_sm and not shim_deploy.exists()
    client_mod.write_bytes(orig_client)

    # Fresh install with lvds_handshake_fix=true deploys shim and updates only system_mazda_my14.
    call(['action', ID, 'install', 'lvds_handshake_fix=true'])
    assert shim_deploy.read_bytes() == shim_asset.read_bytes()
    for path in (sm_conf, sm_wcp_conf):
        text = path.read_text(encoding='utf-8')
        sys_block = text.split('<service type="jci_service" name="system_mazda_my14"')[1].split('</service>')[0]
        assert 'lvds-handshake-fix.so' in sys_block
        assert 'lvds-handshake-fix.so' not in text.split('<service type="jci_service" name="jciBLMSettings"')[1]
    saved_pkg = persist / 'mzd-tweaks/installed' / ID / 'package'
    saved_settings = saved_pkg / 'settings.conf'
    r_saved = subprocess.run(
        [SHELL, '-c', 'exec /bin/sh ' + shlex.quote(bp(saved_pkg / 'tweaks' / ID / 'run.sh')) + ' status'],
        env=dict(env, MZD_WORKER_DIRECT='1', MZD_SETTINGS_FILE=bp(saved_settings)),
        capture_output=True, text=True, timeout=90,
    )
    assert r_saved.returncode == 0 and r_saved.stdout == 'installed\n', (r_saved.returncode, r_saved.stdout, r_saved.stderr)

    # Corrupted deployed shim maps status -> broken.
    orig_deployed = shim_deploy.read_bytes()
    shim_deploy.write_bytes(b'corrupted shim')
    r_broken = subprocess.run(
        [SHELL, '-c', 'exec /bin/sh ' + shlex.quote(bp(saved_pkg / 'tweaks' / ID / 'run.sh')) + ' status'],
        env=dict(env, MZD_WORKER_DIRECT='1', MZD_SETTINGS_FILE=bp(saved_settings)),
        capture_output=True, text=True, timeout=90,
    )
    assert r_broken.returncode == 0 and r_broken.stdout == 'broken\n', (r_broken.returncode, r_broken.stdout, r_broken.stderr)
    shim_deploy.write_bytes(orig_deployed)

    # Saved uninstall works even if native modules or USB shim changed after install.
    shim_asset.write_bytes(b'invalid usb shim')
    system_mod.write_bytes(b'changed after install')
    client_mod.write_bytes(b'changed after install')
    call(['action', ID, 'uninstall'])
    deep('uninstalled')
    assert not shim_deploy.exists()
    assert sm_conf.read_text(encoding='utf-8') == stock_sm
    assert sm_wcp_conf.read_text(encoding='utf-8') == stock_sm
    assert not (internal / 'jci/sm/sm.conf.org').exists()
    assert not (internal / 'jci/sm/sm_WCP.conf.org').exists()

print('Widescreen checks:', checks)
