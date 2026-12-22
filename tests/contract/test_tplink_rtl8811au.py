"""TP-Link Archer T2U RTL8811AU Driver real package on synthetic CMU files; the driver is never loaded."""
from pathlib import Path
import hashlib
import os
import re
import shlex
import shutil
import subprocess
import tempfile
import sys

ROOT = Path(__file__).resolve().parents[2]
SHELL = 'C:/Program Files/Git/bin/bash.exe' if os.name == 'nt' else '/bin/sh'
TWEAK = ROOT / 'usb/tweaks/tplink-rtl8811au'


def bp(p):
    s = Path(p).resolve().as_posix()
    return '/' + s[0].lower() + s[2:] if len(s) > 1 and s[1] == ':' else s


def write(p, s):
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(s, encoding='utf-8', newline='\n')
    p.chmod(0o755)


def md5(b):
    return hashlib.md5(b).hexdigest()


def fixture(patch, installed=False):
    # Only the checked-in hunk context, with unique harmless gaps before it.
    lines = []
    position = 0
    for line in patch.splitlines(keepends=True):
        if line.startswith('@@ '):
            match = re.match(r'@@ -(\d+)', line)
            while len(lines) < int(match.group(1)) - 1:
                lines.append('<gap%d/>\n' % len(lines))
            position += 1
        elif position and line[:1] in [' ', '+', '-']:
            if line[:1] == ' ' or line[:1] == ('+' if installed else '-'):
                lines.append(line[1:])
    return ''.join(lines)


# Pinned release assets, plus the loader with the reproducible persistent logging and payload path adaptation.
for name, digest in {
    'assets/rtl8812au.ko': '24bb1c986eb36c83d0fd590aea84ee87a7efeb64114fc38a9b328c503934d55c',
    'assets/load-wlan1.sh': 'a5d7070239d741ff936dc54d1d12f9e40ffaa42efbcc6fb23b3dead571973e40',
    'assets/dongle.conf': 'b5c884b4bb2fdc8c5b941dcbe5b3294bb0a375d1a8256442ae5d9ff4ac7cfba6',
    'LICENSE': '6d66dec8f6c253a1af2ffd858167c722b1ce3218215446172c81355d0a49e7fc',
    # PingusPepan/oem-aa-mod 2.0.0 resources/wl/reset-aa-dongle.sh (sha256
    # 2baa237a2650885967e6a100ad6bc51ba07aad20110e70ce07a2331310b1d0d9) with the
    # LIBPATCH_CONF and AP_START defaults set to the MZD Tweaks paths.
    'assets/reset-aa-dongle.sh': 'a1aa9016f23e2732483f86b22dadefecb984359bb52ab92c4f4a11cf7fd7db1a',
}.items():
    assert hashlib.sha256((TWEAK / name).read_bytes()).hexdigest() == digest, name

checks = 0
with tempfile.TemporaryDirectory(prefix='cmu-tplink-rtl8811au-') as temporary:
    base = Path(temporary)
    usb = base / 'usb'; internal = base / 'internal'; persist = base / 'persist'
    bins = base / 'bin'; mounts = base / 'mounts'; version = base / 'version'
    gpio = base / 'watchdog'; lock = base / 'packages.lock'; devices = base / 'usb-devices'
    for d in [usb, internal, persist, bins, devices, base / 'locks']:
        d.mkdir()
    store = persist / 'mzd-tweaks/installed'
    config = internal / 'sm.conf'; second = internal / 'sm_WCP.conf'
    patch_std = (TWEAK / 'assets/sm.conf.patch').read_text(encoding='utf-8')
    patch_wcp = (TWEAK / 'assets/sm_WCP.conf.patch').read_text(encoding='utf-8')
    stock_std = fixture(patch_std); stock_wcp = fixture(patch_wcp)
    installed_std = fixture(patch_std, True); installed_wcp = fixture(patch_wcp, True)
    assert stock_std != stock_wcp, 'The two manifests need distinct fingerprints.'
    write(config, stock_std); write(second, stock_wcp)
    cfg80211 = internal / 'cfg80211.ko'
    write(cfg80211, 'synthetic cfg80211 module\n')

    shutil.copytree(ROOT / 'usb/lib', usb / 'lib')
    write(usb / 'installer.sh', (ROOT / 'usb/installer.sh').read_text().replace('#!/bin/sh\n', '#!/bin/sh\nPATH=' + shlex.quote(bp(bins) + ':/usr/bin:/bin') + '\nexport PATH\n', 1))
    for p in (usb / 'lib').glob('*.sh'):
        s = p.read_text().replace('/tmp/mnt/data_persist', bp(persist)).replace('/proc/mounts', bp(mounts)).replace('/jci/version.ini', bp(version))
        s = s.replace('MZD_SHIM_ROOT=/', 'MZD_SHIM_ROOT=' + shlex.quote(bp(internal)))
        s = s.replace('/tmp/mzd-packages.lock', bp(lock))
        s = s.replace('/sys/class/gpio/Watchdog\\ Disable/value', shlex.quote(bp(gpio)))
        s = s.replace('LOCK="/tmp/mzd-$LOCK_GROUP-tweak.lock"', 'LOCK="' + bp(base / 'locks') + '/$LOCK_GROUP.lock"')
        write(p, s)
    write(version, 'JCI_SW_VER="MAZ_CMU-150_74.00.324"\n'); write(gpio, '0\n')
    write(mounts, f'/dev/root {bp(internal)} relfs ro 0 0\n/dev/data {bp(persist)} relfs rw 0 0\n/dev/usb {bp(usb)} vfat rw 0 0\n')
    if os.environ.get('CMU_TEST_BUSYBOX'):
        busybox = shutil.which('busybox')
        assert busybox, 'BusyBox requested but missing.'
        for name in ['awk', 'patch', 'diff', 'cp', 'cmp', 'md5sum', 'cut', 'readlink', 'dirname',
                     'mktemp', 'mkdir', 'rm', 'cat', 'grep', 'od', 'dd']:
            os.symlink(busybox, bins / name)
    write(bins / 'sync', '#!/bin/sh\nexit 0\n')
    write(bins / 'df', '#!/bin/sh\nprintf "Filesystem 1024-blocks Used Available Capacity Mounted\\nfixture 1000000 1 900000 1%% internal\\n"\n')
    write(bins / 'mount', '#!/bin/sh\nexit 0\n')
    # Loading the driver is the boot service's job, never the installer's.
    for name in ['insmod', 'rmmod', 'modprobe', 'reboot']:
        write(bins / name, '#!/bin/sh\nexit 90\n')
    # FAT reports can expose 0777 regardless of chmod on staged files.
    real_chmod=shlex.quote(shutil.which('busybox'))+' chmod' if os.environ.get('CMU_TEST_BUSYBOX') else shlex.quote(subprocess.run([SHELL,'-c','command -v chmod'],capture_output=True,text=True,check=True).stdout.strip())
    write(bins/'chmod','#!/bin/sh\nfor arg do destination=$arg;done\ncase "$destination" in '+shlex.quote(bp(usb/'reports'))+'/*/plan/*/after.data) exec '+real_chmod+' 777 "$destination";;esac\nexec '+real_chmod+' "$@"\n')
    env = dict(os.environ, PATH=bp(bins) + ':/usr/bin:/bin')

    # start-aa-wlan1.sh starts Android Auto Mod's AP script only for wireless on wlan1.
    wl = base / 'wl-wrapper'; aa = base / 'aa-shims'; started = base / 'ap-started'
    write(wl / 'start-aa-wlan1.sh', (TWEAK / 'assets/start-aa-wlan1.sh').read_text())
    def wrapper(conf, ap_script=True):
        global checks
        shutil.rmtree(aa, ignore_errors=True)
        if started.exists(): started.unlink()
        if conf is not None:
            write(aa / 'libpatch.conf', conf)
        if ap_script:
            write(aa / 'start-aa-ap.sh', '#!/bin/sh\nprintf "%s|%s|%s|%s\\n" "$0" "$LIBPATCH_CONF" "$AP_START" "$AAW_RESET" > ' + shlex.quote(bp(started)) + '\n')
        r = subprocess.run([SHELL, '-c', 'exec /bin/sh ' + shlex.quote(bp(wl / 'start-aa-wlan1.sh'))], env=dict(env, AA_DIR=bp(aa)), capture_output=True, text=True, timeout=30)
        assert r.returncode == 0, (conf, r.returncode, r.stdout, r.stderr)
        checks += 1
        return r.stdout, (started.read_text() if started.exists() else None)
    out, ran = wrapper(None, ap_script=False); assert 'not installed' in out and ran is None
    out, ran = wrapper('wireless = true\n', ap_script=False); assert 'not installed' in out and ran is None
    out, ran = wrapper('wireless = false\naa_iface = wlan1\n'); assert 'is off' in out and ran is None
    out, ran = wrapper('aa_iface = wlan1\n'); assert 'is off' in out and ran is None
    out, ran = wrapper('wireless = true\nwireless = off\n'); assert 'is off' in out and ran is None
    out, ran = wrapper('wireless = true\naa_iface = wlan0\n'); assert 'not wlan1' in out and ran is None
    expected = '|'.join([bp(aa / 'start-aa-ap.sh'), bp(aa / 'libpatch.conf'), bp(wl / 'start-aa-wlan1.sh'), bp(wl / 'reset-aa-dongle.sh')]) + '\n'
    out, ran = wrapper(' Wireless = Yes \r\n  AA_IFACE =  wlan1 \r\n'); assert ran == expected, (out, ran)
    out, ran = wrapper('# aa_iface = wlan0\nwireless = true\n'); assert ran == expected, (out, ran)  # aa_iface defaults to wlan1
    out, ran = wrapper('wireless = 1\naa_iface = wlan0\naa_iface = wlan1\n'); assert ran == expected, (out, ran)

    folder = usb / 'tweaks/tplink-rtl8811au'
    shutil.copytree(TWEAK, folder)
    payload_dir = persist / 'mzd-tweaks/wl'; manual_dir = persist / 'wl'
    diagnostic_prefix=bp(base/'mzd-tplink-rtl8811au')
    for diagnostic_source in [folder/'diagnostics.sh',folder/'assets/load-wlan1.sh']:
        write(diagnostic_source,diagnostic_source.read_text().replace('/data_persist/log/mzd-tplink-rtl8811au',diagnostic_prefix).replace('/data_persist/log',bp(base)))
    m = (folder / 'manifest.conf').read_text()
    m = m.replace('/jci/sm/sm.conf', bp(config)).replace('74d9fc389b74fb01d0cfc2615a82c782', md5(stock_std.encode()))
    m = m.replace('/tmp/mnt/data_persist/mzd-tweaks/wl', bp(payload_dir))
    write(folder / 'manifest.conf', m)
    table = (folder / 'components.tsv').read_text()
    for old, new in {
        '/jci/sm/sm_WCP.conf': bp(second), '/jci/sm/sm.conf': bp(config),
        '74d9fc389b74fb01d0cfc2615a82c782': md5(stock_std.encode()),
        '030e918f5d6edcd62d196ee37b86fe99': md5(stock_wcp.encode()),
        '/tmp/mnt/data_persist': bp(persist),
        '/lib/modules/3.0.35/kernel/net/wireless/cfg80211.ko': bp(cfg80211),
        '7fc7fe6f63774b82465318ee86fd6542': md5(cfg80211.read_bytes()),
    }.items():
        table = table.replace(old, new)
    write(folder / 'components.tsv', table)
    worker = (folder / 'run.sh').read_text()
    assert 'USB_DEVICES=/sys/bus/usb/devices\n' in worker and 'MANUAL_DIR=/tmp/mnt/data_persist/wl\n' in worker
    worker = worker.replace('MANUAL_DIR=/tmp/mnt/data_persist/wl\n', 'MANUAL_DIR=' + shlex.quote(bp(manual_dir)) + '\n')
    write(folder / 'run.sh', worker.replace('USB_DEVICES=/sys/bus/usb/devices\n', 'USB_DEVICES=' + shlex.quote(bp(devices)) + '\n'))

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

    def unchanged():
        global checks
        assert config.read_text() == stock_std and second.read_text() == stock_wcp
        assert not payload_dir.exists() and not (internal / 'sm.conf.org').exists()
        checks += 1

    settings = base / 'settings.conf'; write(settings, '')
    r = call(['statuses', 'tplink-rtl8811au'])
    assert 'tplink-rtl8811au\tuninstalled\t\n' in r.stdout
    deep(folder / 'run.sh', settings, 'uninstalled')
    config.unlink(); r = deep(folder / 'run.sh', settings, 'unavailable'); assert 'Missing target' in r.stderr
    write(config, stock_std)
    call(['manifest', 'tplink-rtl8811au'])

    # The adapter is reported, never required.
    r = call(['preflight-info', 'tplink-rtl8811au']); assert r.stdout.startswith('info\tNo supported adapter')
    write(devices / '1-1.3/idVendor', '2357\n'); write(devices / '1-1.3/idProduct', '011f\n')
    r = call(['preflight-info', 'tplink-rtl8811au']); assert r.stdout == 'info\tA supported TP-Link Archer T2U adapter is connected.\n'

    # A boot entry added by hand from the driver's install guide blocks installation,
    # even when it is the very block this package adds: it is not registered as ours.
    block = ''.join(line[1:] + '\n' for line in patch_wcp.splitlines() if line.startswith('+') and not line.startswith('+++'))
    manual = stock_wcp.replace('<gap3/>\n', block, 1)
    write(second, manual)
    r = call(['preflight-info', 'tplink-rtl8811au'], 1); assert 'already in ' + bp(second) in r.stdout
    call(['action', 'tplink-rtl8811au', 'install'], 1)
    assert second.read_text() == manual and config.read_text() == stock_std and not payload_dir.exists()
    # So does upstream oem-aa-mod's start_aa_ap entry (its sm.conf.snippet) on its own.
    ap_block = block[block.index('        <service type="process" name="start_aa_ap"'):]
    assert ap_block.count('<service ') == 1 and 'name="load_wlan1"' not in ap_block
    manual = stock_std.replace('<gap3/>\n', ap_block.replace('/data_persist/mzd-tweaks/wl/start-aa-wlan1.sh', '/data_persist/wl/start-aa-ap.sh'), 1)
    write(second, stock_wcp); write(config, manual)
    r = call(['preflight-info', 'tplink-rtl8811au'], 1); assert 'start_aa_ap boot entry is already in ' + bp(config) in r.stdout
    call(['action', 'tplink-rtl8811au', 'install'], 1)
    assert config.read_text() == manual and second.read_text() == stock_wcp and not payload_dir.exists()
    write(config, stock_std); write(second, stock_wcp)
    # So do driver files installed by hand.
    write(payload_dir / 'rtl8812au.ko', 'manual copy\n'); write(payload_dir / 'dongle.conf.new', 'manual copy\n')
    r = call(['preflight-info', 'tplink-rtl8811au'], 1); assert bp(payload_dir) + ' already exists' in r.stdout
    call(['action', 'tplink-rtl8811au', 'install'], 1)
    assert (payload_dir / 'rtl8812au.ko').read_text() == 'manual copy\n'
    shutil.rmtree(payload_dir); unchanged()
    # So does the install guide's own folder, which this package never uses.
    write(manual_dir / 'rtl8812au.ko', 'manual copy\n')
    r = call(['preflight-info', 'tplink-rtl8811au'], 1); assert bp(manual_dir) + ' already exists' in r.stdout
    call(['action', 'tplink-rtl8811au', 'install'], 1)
    assert (manual_dir / 'rtl8812au.ko').read_text() == 'manual copy\n' and not payload_dir.exists()
    shutil.rmtree(manual_dir); unchanged()
    # A cfg80211 other than the one the driver was built against.
    original_module = cfg80211.read_bytes(); cfg80211.write_bytes(b'other cfg80211 build\n')
    r = call(['action', 'tplink-rtl8811au', 'install'], 1); assert 'Unsupported native module' in r.stdout + r.stderr
    unchanged(); cfg80211.write_bytes(original_module)

    # Install with an unrelated edit already in sm.conf (another tweak's change).
    edited = stock_std.replace('<gap5/>\n', '<unrelated-edit/>\n', 1)
    write(internal / 'sm.conf.org', stock_std); write(config, edited)
    call(['action', 'tplink-rtl8811au', 'install'])
    assert config.read_text() == installed_std.replace('<gap5/>\n', '<unrelated-edit/>\n', 1)
    assert second.read_text() == installed_wcp and (internal / 'sm_WCP.conf.org').read_text() == stock_wcp
    for text in [config.read_text(), second.read_text()]:
        assert text.count('name="load_wlan1"') == 1 and 'path="/data_persist/mzd-tweaks/wl/load-wlan1.sh"' in text
        # The AP service runs after the driver and after aap_service, which writes the AP config.
        assert text.count('name="start_aa_ap"') == 1 and 'path="/data_persist/mzd-tweaks/wl/start-aa-wlan1.sh"' in text
        ap = text.split('name="start_aa_ap"')[1].split('</service>')[0]
        assert text.index('name="load_wlan1"') < text.index('name="start_aa_ap"') and 'reset_board="no"' in ap
        assert ap.count('<dependency ') == 2 and 'value="load_wlan1"' in ap and 'value="aap_service"' in ap
    payload_names = ['dongle.conf', 'load-wlan1.sh', 'reset-aa-dongle.sh', 'rtl8812au.ko', 'start-aa-wlan1.sh']
    assert sorted(p.name for p in payload_dir.iterdir()) == payload_names
    for name in payload_names:
        assert (payload_dir / name).read_bytes() == (folder / 'assets' / name).read_bytes()
    # Boot services and aaw_listend run the scripts directly, so they must be executable; the rest is not.
    modes = {name: (payload_dir / name).stat().st_mode & 0o777 for name in payload_names}
    assert modes == {'rtl8812au.ko': 0o644, 'load-wlan1.sh': 0o755, 'dongle.conf': 0o644,
                     'reset-aa-dongle.sh': 0o755, 'start-aa-wlan1.sh': 0o755}, modes
    call(['action', 'tplink-rtl8811au', 'install'])  # already installed: no change
    assert config.read_text().count('name="load_wlan1"') == 1
    r = call(['statuses', 'tplink-rtl8811au']); assert 'tplink-rtl8811au\tinstalled\t\n' in r.stdout
    saved = store / 'tplink-rtl8811au/package'
    saved_settings = saved / 'settings.conf'
    if not saved_settings.exists():
        saved_settings = settings
    deep(saved / 'tweaks/tplink-rtl8811au/run.sh', saved_settings, 'installed')
    # An upgrade validates the new USB version while this one is installed: own entry, no block.
    r = call(['preflight-info', 'tplink-rtl8811au']); assert 'block' not in r.stdout
    # An older installed version (1.0.x) did not add start_aa_ap: one in sm.conf then was added
    # by hand, and an upgrade must not add a second one.
    saved_patch = saved / 'tweaks/tplink-rtl8811au/assets/sm.conf.patch'; saved_text = saved_patch.read_text()
    saved_patch.write_text(saved_text.replace('name="start_aa_ap"', 'name="other_service"'))
    r = call(['preflight-info', 'tplink-rtl8811au'], 1); assert 'start_aa_ap boot entry is already in ' + bp(config) in r.stdout
    saved_patch.write_text(saved_text)
    module = payload_dir / 'rtl8812au.ko'; original_ko = module.read_bytes(); module.write_bytes(b'corrupted payload')
    r = deep(saved / 'tweaks/tplink-rtl8811au/run.sh', saved_settings, 'broken'); assert 'payload differs' in r.stderr
    module.write_bytes(original_ko)
    loader = payload_dir / 'load-wlan1.sh'; loader.chmod(0o644)
    r = deep(saved / 'tweaks/tplink-rtl8811au/run.sh', saved_settings, 'broken'); assert 'not executable' in r.stderr
    loader.chmod(0o755)

    # FAT-like report metadata must not lose executable mode during rollback.
    real_cp=shlex.quote(shutil.which('busybox'))+' cp' if os.environ.get('CMU_TEST_BUSYBOX') else shlex.quote(subprocess.run([SHELL,'-c','command -v cp'],capture_output=True,text=True,check=True).stdout.strip())
    real_rm=shlex.quote(shutil.which('busybox'))+' rm' if os.environ.get('CMU_TEST_BUSYBOX') else shlex.quote(subprocess.run([SHELL,'-c','command -v rm'],capture_output=True,text=True,check=True).stdout.strip())
    for command in ['cp','rm']:
        if (bins/command).is_symlink():(bins/command).unlink()
    write(bins/'cp','#!/bin/sh\nfor arg do destination=$arg;done\n'+real_cp+' "$@" || exit $?\ncase "$destination" in */before.data) chmod 644 "$destination";;esac\n')
    fail_remove=base/'fail-remove';write(fail_remove,'1\n')
    write(bins/'rm','#!/bin/sh\nfor arg do destination=$arg;done\nif [ -f '+shlex.quote(bp(fail_remove))+' ] && [ "$destination" = '+shlex.quote(bp(payload_dir/'dongle.conf'))+' ];then exit 1;fi\nexec '+real_rm+' "$@"\n')
    critical='--critical-mode-rollback' in sys.argv
    if critical:
        real_chmod=shlex.quote(subprocess.run([SHELL,'-c','command -v chmod'],capture_output=True,text=True,check=True).stdout.strip())
        write(bins/'chmod','#!/bin/sh\nfor arg do destination=$arg;done\n[ "$destination" != '+shlex.quote(bp(loader))+' ] || exit 1\nexec '+real_chmod+' "$@"\n')
    call(['action','tplink-rtl8811au','uninstall'],2 if critical else 1)
    if critical:
        assert loader.exists() and not (loader.stat().st_mode & 0o111)
        assert 'name="load_wlan1"' not in config.read_text() and 'name="load_wlan1"' not in second.read_text()
        assert (store/'tplink-rtl8811au').exists(),'Critical failure discarded recovery package'
        print('TPLINK_CRITICAL_PASSED: failed chmod blocks boot-reference rollback and retains recovery package.')
        raise SystemExit(0)
    assert loader.exists() and (loader.stat().st_mode & 0o777)==0o755
    for name in ['start-aa-wlan1.sh', 'reset-aa-dongle.sh']:
        assert ((payload_dir / name).stat().st_mode & 0o777) == 0o755, name
    assert config.read_text().count('name="load_wlan1"')==1 and second.read_text().count('name="load_wlan1"')==1
    assert config.read_text().count('name="start_aa_ap"')==1 and second.read_text().count('name="start_aa_ap"')==1
    fail_remove.unlink()
    # Keep the failed receipt: the real saved uninstaller must recover it.
    state_file=store/'tplink-rtl8811au/state.conf'
    assert 'state=failed' in state_file.read_text()
    for suffix in ['-boot.log','-boot.log.1','-dmesg.log']:write(Path(diagnostic_prefix+suffix),'owned diagnostic\n')
    reset_log = base / 'aaw-dongle-reset.log'; write(reset_log, 'owned reset diagnostic\n')

    # Saved removal works with a changed cfg80211 and a broken newer USB copy.
    cfg80211.write_bytes(b'changed after install\n')
    (folder / 'assets/rtl8812au.ko').write_bytes(b'new invalid USB version')
    call(['action', 'tplink-rtl8811au', 'uninstall'])
    assert config.read_text() == edited and second.read_text() == stock_wcp and not payload_dir.exists()
    assert not lock.exists() and gpio.read_text() == '0\n'
    assert all(not Path(diagnostic_prefix+suffix).exists() for suffix in ['-boot.log','-boot.log.1','-dmesg.log'])
    assert not reset_log.exists()
    # A legacy install (boot services before NMS_svc, the pre-JP anchor) is
    # reported installed by the current worker, so an upgrade adds no second
    # load_wlan1 entry and uninstall removes the legacy block exactly.
    def legacy(stock, patch):
        block = ''.join(line[1:] + '\n' for line in patch.splitlines() if line.startswith('+') and not line.startswith('+++'))
        return (stock + '            <dependency type="service" value="start_network"/>\n        </service>\n         \n'
                + block
                + '        <service type="jci_service" name="NMS_svc" path="/jci/nms/nms.so" autorun="yes" retry_count="6" reset_board="yes" args="" save_at_shutdown="yes" save_blocking="no" save_timeout="3500" >\n'
                + '            <dependency type="service" value="stage_wifi"/>\n'
                + '            <dependency type="service" value="start_wifi"/>\n')
    legacy_std = legacy(edited, patch_std); legacy_wcp = legacy(stock_wcp, patch_wcp)
    def without_block(text, patch):
        block = ''.join(line[1:] + '\n' for line in patch.splitlines() if line.startswith('+') and not line.startswith('+++'))
        assert text.count(block) == 1
        return text.replace(block, '')
    # Register an install, then swap in legacy-anchor configs: this is the
    # state an old release leaves behind before upgrading to this one.
    write(config, edited); write(second, stock_wcp)
    write(internal / 'sm.conf.org', stock_std); write(internal / 'sm_WCP.conf.org', stock_wcp)
    cfg80211.write_bytes(original_module)
    call(['action', 'tplink-rtl8811au', 'install'])
    write(config, legacy_std); write(second, legacy_wcp)
    deep(folder / 'run.sh', settings, 'installed')
    # Real upgrade through the installer: no second load_wlan1/start_aa_ap,
    # and the legacy block stays exactly where the old release put it.
    call(['action', 'tplink-rtl8811au', 'install'])
    for text in [config.read_text(), second.read_text()]:
        assert text.count('name="load_wlan1"') == 1 and text.count('name="start_aa_ap"') == 1
    assert config.read_text() == legacy_std and second.read_text() == legacy_wcp
    checks += 2
    # Uninstall removes the legacy block and restores both configs exactly.
    call(['action', 'tplink-rtl8811au', 'uninstall'])
    assert config.read_bytes() == without_block(legacy_std, patch_std).encode()
    assert second.read_bytes() == without_block(legacy_wcp, patch_wcp).encode()
    assert not payload_dir.exists()
    checks += 2
    print('TPLINK_RTL8811AU_PASSED:', checks, 'real package checks; release asset pins, adapter info, hand-installed driver and cfg80211 refusal, unrelated sm.conf edits preserved, executable loader mode, wireless Android Auto service on wlan1 only, manual start_aa_ap refusal, exact saved uninstall, legacy pre-JP anchor status, upgrade and exact uninstall.')
