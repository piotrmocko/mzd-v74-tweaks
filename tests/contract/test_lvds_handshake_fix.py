"""LVDS Handshake Fix real package on synthetic CMU files; the shim is not executed."""
from pathlib import Path
import hashlib
import os
import shlex
import shutil
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[2]
SHELL = 'C:/Program Files/Git/bin/bash.exe' if os.name == 'nt' else '/bin/sh'
ID = 'lvds-handshake-fix'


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


shim_asset = ROOT / 'usb/tweaks' / ID / 'assets/lvds_handshake_fix.so'
assert shim_asset.read_bytes()[:4] == b'\x7fELF', 'The shim asset must be the built ARM library.'
checks = 0
with tempfile.TemporaryDirectory(prefix='cmu-lvds-handshake-fix-') as temporary:
    base = Path(temporary)
    usb = base / 'usb'
    internal = base / 'internal'
    persist = base / 'persist'
    bins = base / 'bin'
    mounts = base / 'mounts'
    version = base / 'version'
    gpio = base / 'watchdog'
    lock = base / 'packages.lock'
    for d in [usb, internal, persist, bins, base / 'locks']:
        d.mkdir()
    store = persist / 'mzd-tweaks/installed'
    config = internal / 'sm.conf'
    second = internal / 'sm_WCP.conf'
    stock = (
        '<services>\n'
        '    <service type="jci_service" name="system_mazda_my14" path="/jci/system/svcjciblmsystem.so">\n'
        '        <!-- dependency type="service" value="vim_app"/ -->\n'
        '    </service>\n'
        '    <service type="jci_service" name="jciBLMSettings" path="/jci/settings/svcjciblmsettings.so">\n'
        '        <dependency type="service" value="system_mazda_my14"/>\n'
        '    </service>\n'
        '</services>\n'
    )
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
    write(mounts, f'/dev/root {bp(internal)} relfs ro 0 0\n/dev/data {bp(persist)} relfs rw 0 0\n/dev/usb {bp(usb)} vfat rw 0 0\n')
    if os.environ.get('CMU_TEST_BUSYBOX'):
        busybox = shutil.which('busybox')
        assert busybox, 'BusyBox requested but missing.'
        for name in [
            'awk', 'patch', 'diff', 'cp', 'cmp', 'md5sum', 'cut', 'readlink',
            'dirname', 'mktemp', 'mkdir', 'rm', 'cat', 'grep', 'od', 'dd',
        ]:
            os.symlink(busybox, bins / name)
    write(bins / 'sync', '#!/bin/sh\nexit 0\n')
    write(bins / 'df', '#!/bin/sh\nprintf "Filesystem 1024-blocks Used Available Capacity Mounted\\nfixture 1000000 1 900000 1%% internal\\n"\n')
    write(bins / 'mount', '#!/bin/sh\nexit 0\n')
    write(config, stock)
    write(second, stock)
    env = dict(os.environ, PATH=bp(bins) + ':/usr/bin:/bin')

    folder = usb / 'tweaks' / ID
    shutil.copytree(ROOT / 'usb/tweaks' / ID, folder)
    payload_dir = persist / 'mzd-tweaks/shims' / ID
    system_mod = internal / 'svcjciblmsystem.so'
    client_mod = internal / 'libjcilvds_client.so'
    write(system_mod, 'synthetic system service\n')
    write(client_mod, 'synthetic lvds client\n')

    m = (
        (folder / 'manifest.conf')
        .read_text()
        .replace('/jci/sm/sm.conf', bp(config))
        .replace('74d9fc389b74fb01d0cfc2615a82c782', md5(stock.encode()))
    )
    write(folder / 'manifest.conf', m)
    table = (folder / 'components.tsv').read_text()
    for old, new in {
        '/jci/sm/sm.conf': bp(config),
        '/jci/sm/sm_WCP.conf': bp(second),
        '74d9fc389b74fb01d0cfc2615a82c782': md5(stock.encode()),
        '030e918f5d6edcd62d196ee37b86fe99': md5(stock.encode()),
        '/tmp/mnt/data_persist': bp(persist),
        '/jci/system/svcjciblmsystem.so': bp(system_mod),
        '99e69bc2ce43e73be2f6001d9eec6a83': md5(system_mod.read_bytes()),
        '/jci/lib/libjcilvds_client.so': bp(client_mod),
        '3e8fbfa2870ce3f54ff26cb2934ba0b6': md5(client_mod.read_bytes()),
    }.items():
        assert old in table, old
        table = table.replace(old, new)
    write(folder / 'components.tsv', table)

    def call(args, code=0):
        global checks
        command = 'exec /bin/sh ' + ' '.join(shlex.quote(a) for a in [bp(usb / 'installer.sh'), *args])
        r = subprocess.run([SHELL, '-c', command], env=env, capture_output=True, text=True, timeout=150)
        assert r.returncode == code, (args, r.returncode, r.stdout, r.stderr)
        checks += 1
        return r

    def deep(worker, settings, state):
        global checks
        cfg = dict(env, MZD_WORKER_DIRECT='1', MZD_SETTINGS_FILE=bp(settings))
        before = {p.relative_to(usb).as_posix(): md5(p.read_bytes()) for p in usb.rglob('*') if p.is_file()}
        r = subprocess.run([SHELL, '-c', 'exec /bin/sh ' + shlex.quote(bp(worker)) + ' status'], env=cfg, capture_output=True, text=True, timeout=90)
        assert r.returncode == 0 and r.stdout == state + '\n', (r.returncode, r.stdout, r.stderr)
        assert before == {p.relative_to(usb).as_posix(): md5(p.read_bytes()) for p in usb.rglob('*') if p.is_file()}, 'Status wrote to USB'
        checks += 1
        return r

    def system_block(text):
        return text.split('<service type="jci_service" name="system_mazda_my14"')[1].split('</service>')[0]

    settings = base / 'settings.conf'
    write(settings, '')
    deep(folder / 'run.sh', settings, 'uninstalled')
    config.unlink()
    r = deep(folder / 'run.sh', settings, 'unavailable')
    assert 'Missing target' in r.stderr
    write(config, stock)
    call(['manifest', ID])
    r = call(['preflight-info', ID])
    assert not r.stdout

    # Unsupported native modules are refused without changing loaders or payload.
    orig_system = system_mod.read_bytes()
    system_mod.write_bytes(b'unsupported system module')
    call(['action', ID, 'install'], 1)
    assert config.read_text() == stock and second.read_text() == stock and not payload_dir.exists()
    system_mod.write_bytes(orig_system)

    orig_client = client_mod.read_bytes()
    client_mod.write_bytes(b'unsupported client module')
    call(['action', ID, 'install'], 1)
    assert config.read_text() == stock and second.read_text() == stock and not payload_dir.exists()
    client_mod.write_bytes(orig_client)

    # Fresh install writes shim and updates only system_mazda_my14 in both loaders.
    call(['action', ID, 'install'])
    library = payload_dir / 'lvds_handshake_fix.so'
    assert library.read_bytes() == shim_asset.read_bytes()
    for path in [config, second]:
        text = path.read_text()
        assert 'lvds_handshake_fix.so' in system_block(text)
        assert 'lvds_handshake_fix.so' not in text.split('<service type="jci_service" name="jciBLMSettings"')[1]
    call(['action', ID, 'status'])
    saved = store / ID / 'package'
    deep(saved / 'tweaks' / ID / 'run.sh', saved / 'settings.conf', 'installed')

    # Corrupted deployed shim maps status -> broken.
    original_library = library.read_bytes()
    library.write_bytes(b'corrupted payload')
    r = deep(saved / 'tweaks' / ID / 'run.sh', saved / 'settings.conf', 'broken')
    assert 'payload differs' in r.stderr
    library.write_bytes(original_library)

    # Repeated install keeps one loader entry; saved uninstall works after USB/native changes.
    call(['action', ID, 'install'])
    assert system_block(config.read_text()).count('lvds_handshake_fix.so') == 1
    (folder / 'assets/lvds_handshake_fix.so').write_bytes(b'new invalid USB version')
    system_mod.write_bytes(b'changed after install')
    client_mod.write_bytes(b'changed after install')
    call(['action', ID, 'uninstall'])
    assert config.read_text() == stock and second.read_text() == stock
    assert not payload_dir.exists()
    assert not lock.exists() and gpio.read_text() == '0\n'
    print('LVDS_HANDSHAKE_FIX_PASSED:', checks, 'real package checks; native-module refusal, shim in both loaders, broken payload detection, and saved uninstall.')
