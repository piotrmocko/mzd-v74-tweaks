"""MZD Tweaks GUI extension contract verification on synthetic CMU files."""
from pathlib import Path
import hashlib
import os
import shlex
import shutil
import subprocess
import sys
import tempfile
from limits import limit

ROOT = Path(__file__).resolve().parents[2]
SHELL = 'C:/Program Files/Git/bin/bash.exe' if os.name == 'nt' else '/bin/sh'
sys.path.insert(0, str(ROOT / 'tools'))
from manifest import read as read_manifest

def bp(p):
    s = Path(p).resolve().as_posix()
    return '/' + s[0].lower() + s[2:] if len(s) > 1 and s[1] == ':' else s

def write(p, s):
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(s, encoding='utf-8', newline='\n')
    p.chmod(0o755)

checks = 0

# 1. Manifest schema verification
m = read_manifest(ROOT / 'usb/tweaks/mzd-tweaks/manifest.conf')
assert m['id'] == 'mzd-tweaks'
assert m['type'] == 'gui-extension'
assert m['preflight'] == 'true'
assert m['reboot_required'] is True
assert 'lock_group' not in m
assert 'components' not in m
assert 'target' not in m
assert m['config.settings.path'] == '/tmp/mnt/data_persist/mzd-tweaks/data/mzd-tweaks/settings.js'
assert m['config.settings.source'] == 'assets/settings.js'
assert m['gui_api'] == '7'
assert m['gui_resident'] == 'assets/resident.js'
assert m['gui_service'] == 'assets/service/entry.lua'
checks += 1

with tempfile.TemporaryDirectory(prefix='cmu-mzd-tweaks-') as temporary:
    base = Path(temporary)
    usb = base / 'usb'
    internal = base / 'internal'
    persist = base / 'persist'
    data = base / 'data'
    data_dir = persist / 'mzd-tweaks/data/mzd-tweaks'
    bins = base / 'bin'
    mounts = base / 'mounts'
    version = base / 'version'
    gpio = base / 'watchdog'
    lock = base / 'packages.lock'
    for d in [usb, internal, persist, data / 'integration', bins, base / 'locks']:
        d.mkdir(parents=True, exist_ok=True)

    startup = internal / 'scripts/stage_wifi.sh'
    write(startup, '#!/bin/sh\necho original\n')
    recovery = internal / 'scripts/start_normal_mode.sh'
    write(recovery, '#!/bin/sh\n# stock boot\n')
    recovery_block = '# MZD GUI Factory Reset recovery\n(i=0; while [ ! -f /data_persist/mzd-tweaks/gui/runtime/recover.sh ] && [ "$i" -lt 50 ]; do usleep 200000; i=$((i+1)); done; sh /data_persist/mzd-tweaks/gui/runtime/recover.sh) >/dev/null 2>&1\n'

    main_menu = internal / 'jci/gui/apps/system/controls/MainMenu/js/MainMenuCtrl.js'
    list_menu = internal / 'jci/gui/common/controls/List2/js/List2Ctrl.js'
    status_bar = internal / 'jci/gui/common/controls/StatusBar/js/StatusBarCtrl.js'
    main_menu_stock = '// oem MainMenuCtrl.js\n'
    list_menu_stock = '// oem List2Ctrl.js\n'
    status_bar_stock = '// oem StatusBarCtrl.js\n'
    write(main_menu, main_menu_stock)
    write(list_menu, list_menu_stock)
    write(status_bar, status_bar_stock)
    main_menu_md5 = hashlib.md5(main_menu_stock.encode('utf-8')).hexdigest()
    list_menu_md5 = hashlib.md5(list_menu_stock.encode('utf-8')).hexdigest()
    status_bar_md5 = hashlib.md5(status_bar_stock.encode('utf-8')).hexdigest()

    store = persist / 'mzd-tweaks/installed'
    shutil.copytree(ROOT / 'usb/lib', usb / 'lib')
    write(usb / 'installer.sh', (ROOT / 'usb/installer.sh').read_text().replace('#!/bin/sh\n', '#!/bin/sh\nPATH=' + shlex.quote(bp(bins) + ':/usr/bin:/bin') + '\nexport PATH\n', 1))

    for p in (usb / 'lib').glob('*.sh'):
        s = p.read_text().replace('/tmp/mnt/data_persist', bp(persist)).replace('/proc/mounts', bp(mounts)).replace('/jci/version.ini', bp(version))
        s = s.replace('MZD_SHIM_ROOT=/', 'MZD_SHIM_ROOT=' + shlex.quote(bp(internal)))
        s = s.replace('MZD_GUI_STARTUP_MOUNT=/', 'MZD_GUI_STARTUP_MOUNT=' + shlex.quote(bp(internal)))
        s = s.replace('/tmp/mnt/data', bp(data))
        s = s.replace('/jci/scripts/stage_wifi.sh', bp(startup))
        s = s.replace('/jci/scripts/start_normal_mode.sh', bp(recovery))
        s = s.replace('/tmp/mzd-stage_wifi-tweak.lock', bp(base / 'locks/stage_wifi.lock'))
        s = s.replace('/tmp/mzd-gui-extension.lock', bp(base / 'locks/gui.lock'))
        s = s.replace('/tmp/mzd-packages.lock', bp(lock))
        s = s.replace('/sys/class/gpio/Watchdog\\ Disable/value', shlex.quote(bp(gpio)))
        s = s.replace('LOCK="/tmp/mzd-$LOCK_GROUP-tweak.lock"', 'LOCK="' + bp(base / 'locks') + '/$LOCK_GROUP.lock"')
        write(p, s)

    write(version, 'JCI_SW_VER="MAZ_CMU-150_74.00.324"\n')
    write(gpio, '0\n')
    write(mounts, f'/dev/root {bp(internal)} relfs ro 0 0\n/dev/data {bp(persist)} relfs rw 0 0\n/dev/usb {bp(usb)} vfat rw 0 0\n/dev/data2 {bp(data)} relfs rw 0 0\n')

    if os.environ.get('CMU_TEST_BUSYBOX'):
        busybox = shutil.which('busybox')
        assert busybox, 'BusyBox requested but missing.'
        for name in ['awk', 'patch', 'diff', 'cp', 'cmp', 'md5sum', 'cut', 'readlink', 'dirname', 'mktemp', 'mkdir', 'rm', 'cat', 'grep', 'od', 'dd']:
            os.symlink(busybox, bins / name)

    write(bins / 'sync', '#!/bin/sh\nexit 0\n')
    write(bins / 'df', '#!/bin/sh\nprintf "Filesystem 1024-blocks Used Available Capacity Mounted\\nfixture 1000000 1 900000 1%% internal\\n"\n')
    write(bins / 'mount', '#!/bin/sh\nexit 0\n')
    for name in ['lua', 'setsid']:
        write(bins / name, '#!/bin/sh\nexit 0\n')
    with (usb / 'lib/gui-services.sh').open('a', encoding='utf-8') as f:
        f.write('\nmzd_gui_services_stop() { :; }\n')
        f.write('mzd_gui_services_start() { :; }\n')

    env = dict(os.environ, PATH=bp(bins) + ':/usr/bin:/bin')

    folder = usb / 'tweaks/mzd-tweaks'
    shutil.copytree(ROOT / 'usb/tweaks/mzd-tweaks', folder)

    # Adapt paths in manifest.conf for synthetic sandbox
    manifest_text = (folder / 'manifest.conf').read_text()
    manifest_text = manifest_text.replace('/tmp/mnt/data_persist', bp(persist))
    write(folder / 'manifest.conf', manifest_text)

    # Adapt OEM stock file paths and MD5s in run.sh for synthetic sandbox
    raw_run = (folder / 'run.sh').read_text()
    assert '40ccb293b8c6f80960f0b953dd2e173e' in raw_run
    assert 'e111883b9dcbeb6bb154521826fcacac' in raw_run
    assert 'e72cec4e0be72866de5437ab3f7c9cd4' in raw_run
    run_text = raw_run.replace('/jci/gui/apps/system/controls/MainMenu/js/MainMenuCtrl.js', bp(main_menu))
    run_text = run_text.replace('40ccb293b8c6f80960f0b953dd2e173e', main_menu_md5)
    run_text = run_text.replace('/jci/gui/common/controls/List2/js/List2Ctrl.js', bp(list_menu))
    run_text = run_text.replace('e111883b9dcbeb6bb154521826fcacac', list_menu_md5)
    run_text = run_text.replace('/jci/gui/common/controls/StatusBar/js/StatusBarCtrl.js', bp(status_bar))
    run_text = run_text.replace('e72cec4e0be72866de5437ab3f7c9cd4', status_bar_md5)
    write(folder / 'run.sh', run_text)

    def call(args, code=0):
        global checks
        command = 'exec /bin/sh ' + ' '.join(shlex.quote(a) for a in [bp(usb / 'installer.sh'), *args])
        r = subprocess.run([SHELL, '-c', command], env=env, capture_output=True, text=True, timeout=limit(150))
        assert r.returncode == code, (args, r.returncode, r.stdout, r.stderr)
        checks += 1
        return r

    def deep(worker, state):
        global checks
        cfg = dict(env, MZD_WORKER_DIRECT='1')
        r = subprocess.run([SHELL, '-c', 'exec /bin/sh ' + shlex.quote(bp(worker)) + ' status'], env=cfg, capture_output=True, text=True, timeout=limit(90))
        assert r.returncode == 0 and r.stdout == state + '\n', (r.returncode, r.stdout, r.stderr)
        checks += 1
        return r

    # Initial preflight and status check with stock OEM files: uninstalled
    r = call(['preflight-info', 'mzd-tweaks'])
    assert r.stdout == '', r.stdout
    deep(folder / 'run.sh', 'uninstalled')
    call(['manifest', 'mzd-tweaks'])

    # Modified OEM files block preflight, report status as unavailable, and block install.
    write(main_menu, '// modified main menu\n')
    write(list_menu, '// modified list menu\n')
    write(status_bar, '// modified status bar\n')
    r = call(['preflight-info', 'mzd-tweaks'], code=1)
    assert r.stdout == "block\tModified files: Main Menu, List Menu, Status Bar. Uninstall the mod that changed them, or restore them with Tools > Restore System and \"Everything, including other mods\", before installing.\n", r.stdout
    r = deep(folder / 'run.sh', 'unavailable')
    assert 'Modified files: Main Menu, List Menu, Status Bar.' in r.stderr, r.stderr
    r = call(['action', 'mzd-tweaks', 'install'], code=1)
    assert 'Modified files: Main Menu, List Menu, Status Bar.' in r.stderr, r.stderr
    assert not (store / 'mzd-tweaks').exists()
    r = subprocess.run([SHELL, '-c', 'exec /bin/sh ' + shlex.quote(bp(folder / 'run.sh')) + ' install'], env=dict(env, MZD_WORKER_DIRECT='1'), capture_output=True, text=True, timeout=limit(90))
    assert r.returncode == 1 and 'Modified files: Main Menu, List Menu, Status Bar.' in r.stderr, (r.returncode, r.stdout, r.stderr)
    assert not (store / 'mzd-tweaks').exists()
    checks += 1

    # Subset (2 modified files), single modified file, and missing file messages.
    write(list_menu, list_menu_stock)
    r = call(['preflight-info', 'mzd-tweaks'], code=1)
    assert r.stdout == "block\tModified files: Main Menu, Status Bar. Uninstall the mod that changed them, or restore them with Tools > Restore System and \"Everything, including other mods\", before installing.\n", r.stdout
    write(main_menu, main_menu_stock)
    write(status_bar, status_bar_stock)
    write(list_menu, '// modified list menu\n')
    r = call(['preflight-info', 'mzd-tweaks'], code=1)
    assert r.stdout == "block\tModified files: List Menu. Uninstall the mod that changed them, or restore them with Tools > Restore System and \"Everything, including other mods\", before installing.\n", r.stdout
    write(list_menu, list_menu_stock)
    status_bar.unlink()
    r = call(['preflight-info', 'mzd-tweaks'], code=1)
    assert r.stdout == "block\tModified files: Status Bar. Uninstall the mod that changed them, or restore them with Tools > Restore System and \"Everything, including other mods\", before installing.\n", r.stdout

    # Restore stock OEM files before installing.
    write(status_bar, status_bar_stock)
    r = call(['preflight-info', 'mzd-tweaks'])
    assert r.stdout == '', r.stdout
    deep(folder / 'run.sh', 'uninstalled')

    # Install action (as gui-extension)
    call(['action', 'mzd-tweaks', 'install'])
    assert (store / 'mzd-tweaks').is_dir()
    assert (data_dir / 'settings.js').is_file()
    assert (data / 'integration/developer_mode_GuiConfig.js').exists()
    assert (persist / 'mzd-tweaks/gui/registry.js').exists()
    assert 'mzd-tweaks' in (persist / 'mzd-tweaks/gui/registry.js').read_text()
    assert recovery.read_text() == '#!/bin/sh\n' + recovery_block + '# stock boot\n'
    assert (persist / 'mzd-tweaks/gui/services.tsv').read_text().strip() == 'mzd-tweaks\tassets/service/entry.lua'

    # Installed status
    deep(folder / 'run.sh', 'installed')

    # Preserved config uninstall
    call(['action', 'mzd-tweaks', 'uninstall', '--preserve-config'])
    assert not (store / 'mzd-tweaks').exists()
    assert (data_dir / 'settings.js').is_file(), 'Preserved config was deleted'

    # Status after uninstall: uninstalled
    deep(folder / 'run.sh', 'uninstalled')

    # Reinstall and test full uninstall (cleans config)
    call(['action', 'mzd-tweaks', 'install'])
    assert (store / 'mzd-tweaks').is_dir()
    call(['action', 'mzd-tweaks', 'uninstall'])
    assert not (store / 'mzd-tweaks').exists()

    registry = persist / 'mzd-tweaks/gui/registry.js'
    services = persist / 'mzd-tweaks/gui/services.tsv'

    def not_registered():
        assert not registry.exists() or 'mzd-tweaks' not in registry.read_text()
        assert not services.exists() or 'mzd-tweaks' not in services.read_text()

    # Full uninstall removed the saved settings and the GUI registration.
    assert not (data_dir / 'settings.js').exists(), 'full uninstall removes the settings'
    not_registered()
    assert not (data / 'integration/developer_mode_GuiConfig.js').exists(), 'the last GUI consumer removes the boot hook'
    assert startup.read_text() == '#!/bin/sh\necho original\n'
    assert recovery.read_text() == '#!/bin/sh\n# stock boot\n', 'the last GUI consumer removes the recovery hook'
    assert not (persist / 'mzd-tweaks/gui').exists()

    # Changed settings survive an uninstall that keeps the configuration.
    call(['action', 'mzd-tweaks', 'install'])
    # Modified stock file must not mask installed state or block uninstall.
    write(main_menu, '// modified after install\n')
    deep(folder / 'run.sh', 'installed')
    custom_js = 'window.mzdTweaks = {\n    "main_menu_loop": true,\n    "list_loop": true,\n    "list_beep": false,\n    "short_delay": true\n};\n'
    (data_dir / 'settings.js').write_text(custom_js)
    call(['action', 'mzd-tweaks', 'uninstall', '--preserve-config'])
    write(main_menu, main_menu_stock)
    call(['action', 'mzd-tweaks', 'install'])
    assert (data_dir / 'settings.js').read_text() == custom_js, 'install keeps saved settings.js'
    call(['action', 'mzd-tweaks', 'uninstall'])

    # Restore hook: check, prepare, then finish.
    call(['action', 'mzd-tweaks', 'install'])
    saved = store / 'mzd-tweaks/package'
    archive = base / 'reset-archive'
    archive.mkdir()
    system = base / 'reset-system'
    system.mkdir()
    write(system / 'mounts', '')
    write(system / 'locks', '')
    reset_script = base / 'reset-hook.sh'
    write(reset_script, f'''ROOT={shlex.quote(bp(saved))}
HERE={shlex.quote(bp(saved / 'tweaks/mzd-tweaks'))}
MZD_SETTINGS_FILE={shlex.quote(bp(saved / 'settings.conf'))}
ACTION=run
MZD_RESET_DIR={shlex.quote(bp(archive))}
MZD_SYSTEM={shlex.quote(bp(system))}
. "$ROOT/lib/gui-extension.sh"
mzd_gui_reset "$1"
''')

    def run_reset(phase, expected=0):
        global checks
        r = subprocess.run([SHELL, bp(reset_script), phase], env=env, capture_output=True, text=True, timeout=limit(20))
        assert r.returncode == expected, (phase, r.returncode, r.stdout, r.stderr)
        checks += 1
        return r

    run_reset('check')
    run_reset('prepare')
    run_reset('finish')

print('MZD_TWEAKS_CONTRACT_PASSED:', checks, 'checks passed.')
