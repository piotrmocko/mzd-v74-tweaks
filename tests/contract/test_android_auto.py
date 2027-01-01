"""Android Auto Mod real package on synthetic CMU files; release libraries are not executed."""
from pathlib import Path
import hashlib
import os
import re
import shlex
import shutil
import subprocess
import tempfile
from shard import shard
from limits import limit

ROOT = Path(__file__).resolve().parents[2]
SHELL = 'C:/Program Files/Git/bin/bash.exe' if os.name == 'nt' else '/bin/sh'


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


assert hashlib.sha256((ROOT / 'usb/tweaks/android-auto/assets/shims/libpatch-aap_service.so').read_bytes()).hexdigest() == '655245c24d80e4e35361d8f653e6ea00ef8cd91596ffbbe20c9734e4cca9acee'
assert hashlib.sha256((ROOT / 'usb/tweaks/android-auto/assets/shims/libpatch-blmjciaapa.so').read_bytes()).hexdigest() == '29fab10741f5bae0d03bb3f896c0659168e36f80e07616f4408321d329336024'
assert hashlib.sha256((ROOT / 'usb/tweaks/android-auto/assets/shims/libpatch-svcjcinavi.so').read_bytes()).hexdigest() == '286596628d0d934f7d27e4d96809cbaac43f562040662d4ce0a867855e165870'
assert hashlib.sha256((ROOT / 'usb/tweaks/android-auto/assets/shims/aa_splimit').read_bytes()).hexdigest() == '4e994f52a892192239c5f13d0d6809f21f63199905bf7efabcfaa8963519c877'

checks = 0
with tempfile.TemporaryDirectory(prefix='cmu-aa-') as temporary:
    base = Path(temporary)
    usb = base / 'usb'
    internal = base / 'internal'
    persist = base / 'persist'
    data = base / 'data'
    bins = base / 'bin'
    mounts = base / 'mounts'
    version = base / 'version'
    gpio = base / 'watchdog'
    nvram = base / 'nvram'
    lock = base / 'packages.lock'
    for d in [usb, internal, persist, data / 'integration', bins, base / 'locks']:
        d.mkdir(parents=True)

    startup = internal / 'scripts/stage_wifi.sh'
    write(startup, '#!/bin/sh\necho original\n')
    recovery = internal / 'scripts/start_normal_mode.sh'
    write(recovery, '#!/bin/sh\n# stock boot\n')
    recovery_block = '# MZD GUI Factory Reset recovery\n(i=0; while [ ! -f /data_persist/mzd-tweaks/gui/runtime/recover.sh ] && [ "$i" -lt 50 ]; do usleep 200000; i=$((i+1)); done; sh /data_persist/mzd-tweaks/gui/runtime/recover.sh) >/dev/null 2>&1\n'

    store = persist / 'mzd-tweaks/installed'
    config = internal / 'sm.conf'
    second = internal / 'sm_WCP.conf'
    stock = (
        '<services>\n'
        '    <service name="jciMMUI" path="/jci/mmui/example.so">\n'
        '        <dependency value="other"/>\n'
        '    </service>\n'
        '    <service name="jciAAPA" path="/jci/aapa/example.so">\n'
        '        <dependency value="other"/>\n'
        '    </service>\n'
        '    <service name="jcinavi" path="/jci/navi/example.so">\n'
        '        <dependency value="other"/>\n'
        '    </service>\n'
        '    <service name="aap_service" path="/jci/aap/example.so">\n'
        '        <dependency value="other"/>\n'
        '    </service>\n'
        '</services>\n'
    )
    write(config, stock)
    write(second, stock)

    xml_std = internal / 'aap_system_attributes.xml'
    xml_ucp = internal / 'aap_system_attributes_UCP.xml'
    aap_patch = (ROOT / 'usb/tweaks/android-auto/assets/patches/aap_system_attributes.patch').read_text()
    orig_std = fixture(aap_patch)
    orig_ucp = orig_std.replace('<gap0/>\n', '<gap0-ucp/>\n', 1)
    write(xml_std, orig_std)
    write(xml_ucp, orig_ucp)
    bds = internal / 'BdsConfiguration.xml'
    orig_bds = fixture((ROOT / 'usb/tweaks/android-auto/assets/patches/BdsConfiguration.patch').read_text())
    write(bds, orig_bds)
    aapa_mod = internal / 'blmjciaapa.so'
    navi_mod = internal / 'svcjcinavi.so'
    aap_svc = internal / 'aap_service'
    adr_navi = b'synthetic adr333 navi module\n'
    write(aapa_mod, 'synthetic aapa module\n')
    write(navi_mod, 'synthetic navi module\n')
    write(aap_svc, 'synthetic aap service\n')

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
        for name in ['awk', 'patch', 'diff', 'cp', 'cmp', 'md5sum', 'cut', 'readlink', 'dirname',
                     'mktemp', 'mkdir', 'rm', 'cat', 'grep', 'od', 'dd']:
            os.symlink(busybox, bins / name)

    write(bins / 'sync', '#!/bin/sh\nexit 0\n')
    write(bins / 'df', '#!/bin/sh\nprintf "Filesystem 1024-blocks Used Available Capacity Mounted\\nfixture 1000000 1 900000 1%% internal\\n"\n')
    write(bins / 'mount', '#!/bin/sh\nexit 0\n')
    real_mv = (shlex.quote(bp(shutil.which('busybox'))) + ' mv') if os.environ.get('CMU_TEST_BUSYBOX') else shlex.quote(bp(shutil.which('mv') or '/bin/mv'))
    # Fails the publish of the UCP target (or MZD_TEST_FAIL_MV_NAME) while the flag file exists: once, or
    # always (including rollback) when MZD_TEST_FAIL_MV_KEEP is set.
    write(bins / 'mv', '''#!/bin/sh
if [ -n "${MZD_TEST_FAIL_MV:-}" ] && [ -f "$MZD_TEST_FAIL_MV" ]; then
    case "$*" in *"${MZD_TEST_FAIL_MV_NAME:-aap_system_attributes_UCP.xml}")
        [ -n "${MZD_TEST_FAIL_MV_KEEP:-}" ] || rm -f "$MZD_TEST_FAIL_MV"; exit 1 ;;
    esac
fi
exec ''' + real_mv + ''' "$@"
''')
    for name in ['lua', 'setsid']:
        write(bins / name, '#!/bin/sh\nexit 0\n')
    with (usb / 'lib/gui-services.sh').open('a', encoding='utf-8') as f:
        f.write('\nmzd_gui_services_stop() { :; }\n')
        f.write('mzd_gui_services_start() { :; }\n')
    write(bins / 'dbus-send', '''#!/bin/sh
case "$*" in
    *com.jci.settings.Get_Settings_S16*LanguageDisplay*uint32:3867137*)
        case "${TEST_LANG:-unknown}" in
            ''|unknown|*[!0-9]*) exit 1 ;;
            *) printf '   int16 %s\\n   uint32 0\\n   uint32 %s\\n' "$TEST_LANG" "${TEST_LANG_STATUS:-100}"; exit 0 ;;
        esac
        ;;
esac
case "${TEST_HUD:-whud}:$*" in
    none:*byte:13*) printf '   byte 0\\n' ;;
    unknown:*) exit 1 ;;
    mono:*byte:13*) printf '   byte 1\\n' ;;
    mono:*byte:26*) printf '   byte 0\\n' ;;
    combiner:*byte:13*) printf '   byte 1\\n' ;;
    combiner:*byte:26*) printf '   byte 1\\n' ;;
    whud:*byte:13*) printf '   byte 1\\n' ;;
    whud:*byte:26*) printf '   byte 2\\n' ;;
    *) exit 1 ;;
esac
''')

    env = dict(os.environ, PATH=bp(bins) + ':/usr/bin:/bin')

    cluster_entry = store / 'cluster-language'

    def clear_cluster_package():
        if cluster_entry.is_symlink():
            cluster_entry.unlink()
        elif cluster_entry.exists():
            shutil.rmtree(cluster_entry)

    def set_cluster_package(state, settings, symlink=False):
        clear_cluster_package()
        package = cluster_entry / 'package'
        write(cluster_entry / 'state.conf', f'format=1\nstate={state}\n')
        if symlink:
            target = base / 'cluster-settings-target.conf'
            write(target, settings)
            package.mkdir(parents=True)
            (package / 'settings.conf').symlink_to(target)
        else:
            write(package / 'settings.conf', settings)

    folder = usb / 'tweaks/android-auto'
    shutil.copytree(ROOT / 'usb/tweaks/android-auto', folder)
    payload_dir = persist / 'mzd-tweaks/shims/android-auto'

    run_sh = (folder / 'run.sh').read_text()
    assert '/sys/class/nvram/nv-config' in run_sh
    write(folder / 'run.sh', run_sh.replace('/sys/class/nvram/nv-config', shlex.quote(bp(nvram))))

    m = (folder / 'manifest.conf').read_text().replace('/jci/sm/sm.conf', bp(config)).replace('74d9fc389b74fb01d0cfc2615a82c782', md5(stock.encode()))
    m = m.replace('/tmp/mnt/data_persist', bp(persist))
    write(folder / 'manifest.conf', m)

    table = (folder / 'components.tsv').read_text()
    replacements = {
        '/jci/sm/sm.conf': bp(config),
        '/jci/sm/sm_WCP.conf': bp(second),
        '74d9fc389b74fb01d0cfc2615a82c782': md5(stock.encode()),
        '030e918f5d6edcd62d196ee37b86fe99': md5(stock.encode()),
        '/tmp/mnt/data_persist': bp(persist),
        '/etc/aap_system_attributes.xml': bp(xml_std),
        '58e287b8fb677d41307178f3b425d09a': md5(xml_std.read_bytes()),
        '/etc/aap_system_attributes_UCP.xml': bp(xml_ucp),
        '357c4fe93baf5a948cf3a70157a4607e': md5(xml_ucp.read_bytes()),
        '/jci/bds/BdsConfiguration.xml': bp(bds),
        '71bfe3f3c22e5857ceb4226d01f8800d': md5(bds.read_bytes()),
        '/jci/aapa/blmjciaapa.so': bp(aapa_mod),
        '486628ae7b5be7c80527968a0b85ae38': md5(aapa_mod.read_bytes()),
        '/jci/navi/svcjcinavi.so': bp(navi_mod),
        '100adcd8b110d4d79afe2dc5e3e769b1': md5(navi_mod.read_bytes()),
        'e6a6c0e9b82372cfaac0cab164468352': md5(adr_navi),
        '/usr/bin/aap_service': bp(aap_svc),
        '964e9af092d8ef2d0eddcd881b26c0e2': md5(aap_svc.read_bytes()),
    }
    for old, new in replacements.items():
        table = table.replace(old, new)
    write(folder / 'components.tsv', table)

    def call(args, code=0):
        global checks
        command = 'exec /bin/sh ' + ' '.join(shlex.quote(a) for a in [bp(usb / 'installer.sh'), *args])
        r = subprocess.run([SHELL, '-c', command], env=env, capture_output=True, text=True, timeout=limit(150))
        assert r.returncode == code, (args, r.returncode, r.stdout, r.stderr)
        checks += 1
        return r

    def deep(worker, settings, state):
        global checks
        cfg = dict(env, MZD_WORKER_DIRECT='1', MZD_SETTINGS_FILE=bp(settings))
        before = {p.relative_to(usb).as_posix(): hashlib.md5(p.read_bytes()).hexdigest() for p in usb.rglob('*') if p.is_file()}
        r = subprocess.run([SHELL, '-c', 'exec /bin/sh ' + shlex.quote(bp(worker)) + ' status'], env=cfg, capture_output=True, text=True, timeout=limit(90))
        assert r.returncode == 0 and r.stdout == state + '\n', (r.returncode, r.stdout, r.stderr)
        assert before == {p.relative_to(usb).as_posix(): hashlib.md5(p.read_bytes()).hexdigest() for p in usb.rglob('*') if p.is_file()}, 'Status wrote to USB'
        checks += 1
        return r

    # Each section starts and ends without an installation, so any of them can run alone (shard.py). The list is in
    # the order they run; with n=4 the first and the last share a run.
    ALL_SECTIONS = ['preflight', 'saved-install', 'reinstall', 'settings-matrix', 'diagnostics']
    SECTIONS = shard(ALL_SECTIONS)
    asked = set()

    def section(name):
        """Whether this run has the section. A name that is not in the list is an error, not a skipped section."""
        assert name in ALL_SECTIONS, 'Unknown section: ' + name
        asked.add(name)
        return name in SECTIONS

    user_dir = usb / 'user/android-auto'
    log_dir = persist / 'log'
    saved = store / 'android-auto/package'
    gui_module = persist / 'mzd-tweaks/gui/modules/android-auto'
    orig_bytes = (folder / 'assets/shims/libpatch-blmjciaapa.so').read_bytes()
    custom_asset_content = 'use_protocol_v1_6 = false\naa_audio_low_latency = true\n'

    def user_defaults(libpatch=None):
        """The user's files on the USB: their own resolution, and a libpatch.conf only when given."""
        if user_dir.exists():
            shutil.rmtree(user_dir)
        write(user_dir / 'settings.conf', '# Custom user defaults\nresolution_dpi=153\nresolution_par=15880\n')
        if libpatch is not None:
            write(user_dir / 'libpatch.conf', libpatch)

    if section('preflight'):
        # Status before installation
        r = call(['statuses', 'android-auto'])
        assert 'android-auto\tuninstalled\t\n' in r.stdout

        settings_file = base / 'settings.conf'
        write(settings_file, 'resolution_dpi=141\nresolution_par=10670\n')
        deep(folder / 'run.sh', settings_file, 'uninstalled')

        # Target missing -> unavailable
        config.unlink()
        r = deep(folder / 'run.sh', settings_file, 'unavailable')
        assert 'Missing target' in r.stderr
        write(config, stock)

        # Unsupported checked native modules refuse safely without changes
        for mod, label in [(aapa_mod, 'aapa'), (navi_mod, 'navi'), (aap_svc, 'aap_service')]:
            orig_mod = mod.read_bytes()
            mod.write_bytes(f'unsupported {label}'.encode())
            r = call(['action', 'android-auto', 'install'], 1)
            assert 'Unsupported native module' in r.stderr, (label, r.stderr)
            assert config.read_text() == stock and second.read_text() == stock
            assert xml_std.read_text() == orig_std and xml_ucp.read_text() == orig_ucp and bds.read_text() == orig_bds
            assert not payload_dir.exists()
            mod.write_bytes(orig_mod)

        # Manifest and preflight checks
        call(['manifest', 'android-auto'])
        env['TEST_HUD'] = 'whud'
        r = call(['preflight-info', 'android-auto'])
        assert 'info\tDetected supported Windshield HUD' in r.stdout

        env['TEST_HUD'] = 'mono'
        r = call(['preflight-info', 'android-auto'])
        assert 'warning\tDetected Combiner HUD (monochrome)' in r.stdout

        env['TEST_HUD'] = 'combiner'
        r = call(['preflight-info', 'android-auto'])
        assert 'warning\tDetected Combiner HUD (color)' in r.stdout

        env['TEST_HUD'] = 'none'
        r = call(['preflight-info', 'android-auto'])
        assert 'warning\tThis vehicle has no HUD' in r.stdout

        env['TEST_HUD'] = 'unknown'
        r = call(['preflight-info', 'android-auto'])
        assert 'warning\tUnknown HUD type' in r.stdout

        # Affected CMU languages warn only for a color windshield HUD without an
        # installed English cluster-language configuration.
        env['TEST_HUD'] = 'whud'
        env['TEST_LANG'] = '24'
        clear_cluster_package()
        language_warning = (
            'warning\tDetected Windshield HUD with Hungarian CMU language. '
        'Install Instrument Cluster and HUD Language tweak with English language '
        'for street names to appear on HUD.\n'
        )
        hud_info = 'info\tDetected supported Windshield HUD. Displaying street names should work.\n'
        r = call(['preflight-info', 'android-auto'])
        assert language_warning in r.stdout and hud_info not in r.stdout

        # Non-100 com.jci.settings status is treated as unknown.
        env['TEST_LANG_STATUS'] = '200'
        r = call(['preflight-info', 'android-auto'])
        assert hud_info in r.stdout and 'CMU language' not in r.stdout
        env.pop('TEST_LANG_STATUS', None)

        for language in ['4', '26']:
            env['TEST_LANG'] = language
            r = call(['preflight-info', 'android-auto'])
            assert hud_info in r.stdout and 'CMU language' not in r.stdout, (language, r.stdout)

        env.pop('TEST_LANG', None)
        r = call(['preflight-info', 'android-auto'])
        assert hud_info in r.stdout and 'CMU language' not in r.stdout

        env['TEST_LANG'] = '24'
        for hud, message in [
            ('mono', 'Detected Combiner HUD (monochrome)'),
            ('combiner', 'Detected Combiner HUD (color)'),
            ('none', 'This vehicle has no HUD'),
            ('unknown', 'Unknown HUD type'),
        ]:
            env['TEST_HUD'] = hud
            r = call(['preflight-info', 'android-auto'])
            assert f'warning\t{message}' in r.stdout and 'CMU language' not in r.stdout, (hud, r.stdout)
        env['TEST_HUD'] = 'whud'

        english_settings = [
            'hud_display_language=en-uk\n',
            'hud_display_language=en-us\nhud_display_code=0\n',
            'hud_display_language=en-au\nhud_display_code=0\n',
            'hud_display_language=hu\nhud_display_code=2\n',
            'hud_display_language=hu\nhud_display_code=4\n',
            'hud_display_language=hu\nhud_display_code=7\n',
        ]
        for settings in english_settings:
            set_cluster_package('installed', settings)
            r = call(['preflight-info', 'android-auto'])
            assert hud_info in r.stdout and 'CMU language' not in r.stdout, (settings, r.stdout)

        warning_settings = [
            'hud_display_language=off\nhud_display_code=0\n',
            'hud_display_language=hu\nhud_display_code=0\n',
            'hud_display_language=de\nhud_display_code=0\n',
            'hud_display_language=en-uk\nhud_display_code=21\n',
        ]
        for settings in warning_settings:
            set_cluster_package('installed', settings)
            r = call(['preflight-info', 'android-auto'])
            assert language_warning in r.stdout and hud_info not in r.stdout, (settings, r.stdout)

        for state in ['failed', 'uninstalling']:
            set_cluster_package(state, 'hud_display_language=en-uk\nhud_display_code=0\n')
            r = call(['preflight-info', 'android-auto'])
            assert language_warning in r.stdout and hud_info not in r.stdout, (state, r.stdout)

        set_cluster_package('installed', 'hud_display_language=en-uk\nhud_display_code=0\n', symlink=True)
        r = call(['preflight-info', 'android-auto'])
        assert language_warning in r.stdout and hud_info not in r.stdout

        # The warning is advisory and does not prevent installing Android Auto Mod.
        clear_cluster_package()
        env['TEST_LANG'] = '24'
        call(['action', 'android-auto', 'install'])
        r = call(['statuses', 'android-auto'])
        assert 'android-auto\tinstalled\t' in r.stdout
        call(['action', 'android-auto', 'uninstall'])
        r = call(['statuses', 'android-auto'])
        assert 'android-auto\tuninstalled\t' in r.stdout
        clear_cluster_package()
        env.pop('TEST_LANG', None)

        # Touchscreen while driving NVRAM restriction preflight warning checks
        touch_warning = 'warning\tTouchscreen while moving is disabled. Install Touchscreen While Driving tweak to disable speed restriction.\n'

        def set_nvram_keys(lvds=None, bus=None):
            keys_dir = nvram / 'keys'
            if keys_dir.is_symlink():
                keys_dir.unlink()
            elif keys_dir.exists():
                shutil.rmtree(keys_dir)
            keys_dir.mkdir(parents=True, exist_ok=True)
            for name, val in [('lvds_speed_restriction', lvds), ('bus_bcm_speed_restriction', bus)]:
                if val is None:
                    continue
                p = keys_dir / name
                if isinstance(val, bytes):
                    p.write_bytes(val)
                else:
                    write(p, val)

        # 1. Missing nvram/keys directory: no warning, preflight succeeds
        r = call(['preflight-info', 'android-auto'])
        assert 'info\tDetected supported Windshield HUD' in r.stdout
        assert touch_warning not in r.stdout

        # 2. OEM default (both keys absent): warning displayed and keys stay absent
        set_nvram_keys(None, None)
        r = call(['preflight-info', 'android-auto'])
        assert touch_warning in r.stdout
        assert not (nvram / 'keys/lvds_speed_restriction').exists()
        assert not (nvram / 'keys/bus_bcm_speed_restriction').exists()

        # 3-4. Both restrictions enabled (explicit or OEM absent default, newline or NUL-terminated): warning displayed
        for lvds, bus in [
            ('enable\n', 'enable\n'),
            (b'enable\x00', b'enable\x00'),
            (None, 'enable\n'),
            ('enable\n', None),
        ]:
            set_nvram_keys(lvds, bus)
            r = call(['preflight-info', 'android-auto'])
            assert touch_warning in r.stdout, (lvds, bus, r.stdout)

        # 5. Warning must NOT display unless both restrictions are enabled
        for lvds, bus in [
            ('disable\n', 'enable\n'),
            ('enable\n', 'disable\n'),
            ('disable\n', 'disable\n'),
            (b'disable\x00', b'enable\x00'),
            (b'enable\x00', b'disable\x00'),
            (None, 'disable\n'),
            ('disable\n', None),
        ]:
            set_nvram_keys(lvds, bus)
            r = call(['preflight-info', 'android-auto'])
            assert touch_warning not in r.stdout, (lvds, bus, r.stdout)

        # 6. Invalid key contents: warning not displayed, preflight still exits 0
        for lvds, bus in [
            ('invalid\n', 'enable\n'),
            ('enable\n', 'invalid\n'),
            ('\n', 'enable\n'),
        ]:
            set_nvram_keys(lvds, bus)
            r = call(['preflight-info', 'android-auto'])
            assert touch_warning not in r.stdout, (lvds, bus, r.stdout)

        # 7. Symlinked keys and broken symlink: warning not displayed, preflight still exits 0
        real_enable = base / 'real-enable'
        write(real_enable, 'enable\n')

        set_nvram_keys(None, 'enable\n')
        (nvram / 'keys/lvds_speed_restriction').symlink_to(real_enable)
        r = call(['preflight-info', 'android-auto'])
        assert touch_warning not in r.stdout

        set_nvram_keys('enable\n', None)
        (nvram / 'keys/bus_bcm_speed_restriction').symlink_to(real_enable)
        r = call(['preflight-info', 'android-auto'])
        assert touch_warning not in r.stdout

        set_nvram_keys(None, 'enable\n')
        (nvram / 'keys/lvds_speed_restriction').symlink_to(base / 'nonexistent')
        r = call(['preflight-info', 'android-auto'])
        assert touch_warning not in r.stdout

        # 8. Non-regular key (directory instead of regular file): warning not displayed
        set_nvram_keys(None, 'enable\n')
        (nvram / 'keys/lvds_speed_restriction').mkdir()
        r = call(['preflight-info', 'android-auto'])
        assert touch_warning not in r.stdout

        # 9. Symlinked keys directory: warning not displayed
        real_keys = nvram / 'real-keys'
        write(real_keys / 'lvds_speed_restriction', 'enable\n')
        write(real_keys / 'bus_bcm_speed_restriction', 'enable\n')
        shutil.rmtree(nvram / 'keys')
        (nvram / 'keys').symlink_to(real_keys)
        r = call(['preflight-info', 'android-auto'])
        assert touch_warning not in r.stdout

        # 10. Coexistence with HUD warning
        set_nvram_keys('enable\n', 'enable\n')
        env['TEST_HUD'] = 'none'
        r = call(['preflight-info', 'android-auto'])
        assert 'warning\tThis vehicle has no HUD' in r.stdout
        assert touch_warning in r.stdout
        env['TEST_HUD'] = 'whud'

        # Foreign AA Mod shim in primary loader (sm.conf) must block installation
        foreign = stock.replace('<dependency value="other"/>', '<environ_var env_name="LD_PRELOAD" env_value="/data_persist/oem-aa-mod/libpatch-blmjciaapa.so"/>', 1)
        write(config, foreign)
        r = call(['preflight-info', 'android-auto'], 1)
        assert 'already referenced' in r.stdout and 'Tools > Restore System and "Everything, including other mods"' in r.stdout, r.stdout
        assert touch_warning not in r.stdout
        call(['action', 'android-auto', 'install'], 1)
        assert config.read_text() == foreign and not payload_dir.exists()
        write(config, stock)

        # Foreign AA Mod shim in secondary loader (sm_WCP.conf) must also block installation
        foreign_wcp = stock.replace('<dependency value="other"/>', '<environ_var env_name="LD_PRELOAD" env_value="/data_persist/oem-aa-mod/libpatch-svcjcinavi.so"/>', 1)
        write(second, foreign_wcp)
        r = call(['preflight-info', 'android-auto'], 1)
        assert 'already referenced' in r.stdout and 'Tools > Restore System and "Everything, including other mods"' in r.stdout, r.stdout
        call(['action', 'android-auto', 'install'], 1)
        assert second.read_text() == foreign_wcp and not payload_dir.exists()
        write(second, stock)

        # Cluster-language and CarPlay HUD shims must not block android-auto
        cluster_shim = stock.replace('<dependency value="other"/>', '<environ_var env_name="LD_PRELOAD" env_value="/data_persist/cluster-language/libpatch-svcjciblmsettings.so"/>', 1)
        write(config, cluster_shim)
        r = call(['preflight-info', 'android-auto'])
        assert 'info\tDetected supported Windshield HUD' in r.stdout and 'already referenced' not in r.stdout
        carplay_shim = stock.replace('<dependency value="other"/>', '<environ_var env_name="LD_PRELOAD" env_value="' + bp(persist) + '/mzd-tweaks/shims/carplay-hud/libpatch-blmjcicarplay.so"/>', 1)
        write(config, carplay_shim)
        write(second, carplay_shim)
        r = call(['preflight-info', 'android-auto'])
        assert 'info\tDetected supported Windshield HUD' in r.stdout and 'already referenced' not in r.stdout
        # Non-oem-aa-mod libpatch-svcjcinavi.so (e.g. cp-hud-mod) must not block android-auto
        cp_navi_shim = stock.replace(
            '<service name="jcinavi" path="/jci/navi/example.so">\n        <dependency value="other"/>',
            '<service name="jcinavi" path="/jci/navi/example.so">\n        <environ_var env_name="LD_PRELOAD" env_value="/data_persist/cp-hud-mod/libpatch-svcjcinavi.so"/>\n        <dependency value="other"/>',
            1,
        )
        write(config, cp_navi_shim)
        write(second, cp_navi_shim)
        r = call(['preflight-info', 'android-auto'])
        assert 'info\tDetected supported Windshield HUD' in r.stdout and 'already referenced' not in r.stdout
        write(config, stock)
        write(second, stock)

        # Manifest settings defaults
        info = call(['settings-info', 'android-auto']).stdout
        assert 'value.resolution_dpi=141' in info and 'value.resolution_par=10670' in info

        # Partial invalid user settings: invalid key skipped with warning, valid key preserved
        write(user_dir / 'settings.conf', 'resolution_dpi=153\nresolution_par=1234\n')
        r = call(['settings-info', 'android-auto'])
        assert 'value.resolution_dpi=153' in r.stdout and 'value.resolution_par=10670' in r.stdout
        assert 'warning.1=Invalid default for resolution_par: 1234' in r.stdout
        assert 'Invalid default for resolution_par: 1234' in r.stderr
        # Install with partial invalid user settings: preserves valid key and uses default for invalid key
        call(['action', 'android-auto', 'install'])
        saved = store / 'android-auto/package'
        saved_settings = (saved / 'settings.conf').read_text()
        assert 'resolution_dpi=153\n' in saved_settings and 'resolution_par=10670\n' in saved_settings
        # Clean up settings file and uninstall
        (user_dir / 'settings.conf').unlink()
        call(['action', 'android-auto', 'uninstall'])

        # Corrupted user settings: all invalid keys skipped, loads defaults with warning
        write(user_dir / 'settings.conf', 'resolution_dpi=invalid\nresolution_par=invalid\n')
        r = call(['settings-info', 'android-auto'])
        assert 'value.resolution_dpi=141' in r.stdout and 'value.resolution_par=10670' in r.stdout
        assert 'Invalid default for resolution_dpi: invalid' in r.stderr
        assert 'Invalid default for resolution_par: invalid' in r.stderr
        (user_dir / 'settings.conf').unlink()

    if section('saved-install'):
        # User settings defaults override via USB user/<id>/settings.conf
        write(user_dir / 'settings.conf', '# Custom user defaults\nresolution_dpi=153\nresolution_par=15880\n')
        info = call(['settings-info', 'android-auto']).stdout
        assert 'value.resolution_dpi=153' in info and 'value.resolution_par=15880' in info

        # User asset override via USB user/<id>/libpatch.conf
        # The override replaces bundled assets/libpatch.conf entirely (not merged)
        write(user_dir / 'libpatch.conf', custom_asset_content)

        # libpatch.conf exceeding 64 KB size limit is rejected before mutation
        write(user_dir / 'libpatch.conf', 'x' * 65537)
        r = call(['action', 'android-auto', 'install'], 1)
        assert 'exceeds size limit of 64 KB: libpatch.conf' in r.stderr
        write(user_dir / 'libpatch.conf', custom_asset_content)

        # Invalid setting argument rejected before mutation
        call(['action', 'android-auto', 'install', 'resolution_dpi=99'], 1)
        assert not payload_dir.exists() and config.read_text() == stock and xml_std.read_text() == orig_std

        # Install using user defaults and asset overrides
        call(['action', 'android-auto', 'install'])

        # Verify payloads: libpatch.conf is replaced entirely, not merged with bundled keys
        assert (payload_dir / 'libpatch-blmjciaapa.so').read_bytes() == (folder / 'assets/shims/libpatch-blmjciaapa.so').read_bytes()
        assert (payload_dir / 'libpatch-svcjcinavi.so').read_bytes() == (folder / 'assets/shims/libpatch-svcjcinavi.so').read_bytes()
        assert (payload_dir / 'libpatch-aap_service.so').read_bytes() == (folder / 'assets/shims/libpatch-aap_service.so').read_bytes()
        assert (payload_dir / 'libpatch.conf').read_text() == custom_asset_content
        assert 'touch_enable' not in (payload_dir / 'libpatch.conf').read_text()
        assert 'hu_headunit_communication' not in (payload_dir / 'libpatch.conf').read_text()

        # Wireless AA: helpers and AP script next to the shims (libpatch-aap_service
        # starts the script found there), the Bluetooth record added to the BDS config.
        for name in ['aaw_listend', 'aaw_handler', 'start-aa-ap.sh', 'aa_splimit']:
            assert (payload_dir / name).read_bytes() == (folder / 'assets/shims' / name).read_bytes(), name
        # The helpers are installed runnable (executable kind); the script is started with sh.
        for name in ['aaw_listend', 'aaw_handler']:
            assert (payload_dir / name).stat().st_mode & 0o777 == 0o755, name
        assert (payload_dir / 'start-aa-ap.sh').stat().st_mode & 0o777 == 0o644
        assert not (payload_dir / 'wireless.conf').exists()
        # This libpatch.conf has no wireless key, so wireless is off: the patch adds
        # only its comment, without the RFCOMM record, so the CMU Bluetooth does not
        # offer wireless Android Auto (an external dongle can win the phone).
        bds_text = bds.read_text()
        assert 'Android Auto Wireless RFCOMM service' in bds_text and bds_text != orig_bds
        assert '<serialPort id="15"' not in bds_text and '4de17a0052cb11e6bdf40800200c9a66"' not in bds_text
        # A user libpatch.conf without the template passphrase is installed as given.
        assert 'aa_psk' not in (payload_dir / 'libpatch.conf').read_text()

        # Verify loader entries in SM configs
        for path in [config, second]:
            text = path.read_text()
            aapa = text.split('<service name="jciAAPA"')[1].split('</service>')[0]
            navi = text.split('<service name="jcinavi"')[1].split('</service>')[0]
            aaps = text.split('<service name="aap_service"')[1].split('</service>')[0]
            mmui = text.split('<service name="jciMMUI"')[1].split('</service>')[0]
            assert 'libpatch-blmjciaapa.so' in aapa
            assert 'libpatch-svcjcinavi.so' in navi
            assert 'libpatch-aap_service.so' in aaps
            assert 'libpatch-' not in mmui
            assert 'name="aa_splimit"' in text and '<!-- mzd-service:aa_splimit -->' in text
        assert (payload_dir / 'aa_splimit').exists() and os.access(payload_dir / 'aa_splimit', os.X_OK)
        assert (payload_dir / 'speed_limit/countries.bin').is_file()
        assert (payload_dir / 'speed_limit/google_maps/flavor.conf').is_file()
        assert (payload_dir / 'speed_limit/waze/flavor.conf').is_file()

        # Own installed shims must not be flagged as a foreign upstream installer
        r = call(['preflight-info', 'android-auto'])
        assert 'already referenced' not in r.stdout, r.stdout

        # Verify bundled libpatch.conf defaults including aa_speed_limit and aa_speed_limit_flavors
        bundled_conf = (ROOT / 'usb/tweaks/android-auto/assets/libpatch.conf').read_text()
        for expected_line in [
            'force_street_name = true',
            'compass_always_on = true',
            'roundabout_prepend_exit_number = true',
            'aa_hub_override = true',
            'aa_speed_limit = false',
            'aa_speed_limit_flavors =',
            'aa_iface = wlan0',
            'aa_channel = 6',
        ]:
            assert expected_line in bundled_conf, expected_line

        # Verify dynamic patch applied DPI=153 and PAR=15880 into XML targets
        std_patched = xml_std.read_text()
        ucp_patched = xml_ucp.read_text()
        for text in [std_patched, ucp_patched]:
            assert '<density>153</density>' in text
            assert '<real_density>153</real_density>' in text
            assert '<par>15880</par>' in text
            assert '<subscribe>TRUE</subscribe>' in text
        config_patched = config.read_text()
        second_patched = second.read_text()

        # Verify GUI module and shared integration
        assert (gui_module / 'manifest.conf').exists()
        assert (gui_module / 'assets/view.html').exists()
        assert (gui_module / 'assets/view.js').exists()
        assert (gui_module / 'assets/resident.js').exists()
        assert (gui_module / 'assets/service/entry.lua').exists()
        assert (gui_module / 'assets/i18n.js').exists()
        assert (data / 'integration/developer_mode_GuiConfig.js').exists()
        assert (persist / 'mzd-tweaks/gui/runtime').exists()
        assert (persist / 'mzd-tweaks/gui/registry.js').exists()
        assert (persist / 'mzd-tweaks/gui/services.tsv').read_text().strip() == 'android-auto\tassets/service/entry.lua'
        assert '# MZD shared GUI services' in startup.read_text()
        assert recovery.read_text() == '#!/bin/sh\n' + recovery_block + '# stock boot\n'
        assert (persist / 'mzd-tweaks/gui-data/android-auto/owner').read_text() == 'MZD_GUI_DATA_V1\nandroid-auto\n'

        # Verify persistent package and settings
        saved = store / 'android-auto/package'
        saved_settings = (saved / 'settings.conf').read_text()
        assert 'resolution_dpi=153\n' in saved_settings and 'resolution_par=15880\n' in saved_settings
        assert (saved / 'tweaks/android-auto/assets/libpatch.conf').read_text() == custom_asset_content

        # Fast and deep status installed
        r = call(['statuses', 'android-auto'])
        assert 'android-auto\tinstalled\t\n' in r.stdout
        deep(saved / 'tweaks/android-auto/run.sh', saved / 'settings.conf', 'installed')

        # In-car Resolution DPI change: the saved apply-settings.sh, without the USB
        entry = store / 'android-auto'
        apply = saved / 'tweaks/android-auto/apply-settings.sh'
        sm_lock = base / 'locks/sm-config.lock'

        def apply_settings(*args, code=0, extra=None):
            global checks
            command = 'exec /bin/sh ' + ' '.join(shlex.quote(a) for a in [bp(apply), *args])
            r = subprocess.run([SHELL, '-c', command], env=dict(env, **(extra or {})), capture_output=True, text=True, timeout=limit(90))
            assert r.returncode == code, (args, r.returncode, r.stdout, r.stderr)
            assert not lock.exists() and not sm_lock.exists(), 'Locks released'
            assert not list(internal.glob('*.mzd-restore-*')) and not list(saved.glob('*.mzd-restore-*')) and not list(entry.glob('*.mzd-restore-*')), 'No temporary files left'
            checks += 1
            return r

        def snapshot():
            return [p.read_bytes() for p in [saved / 'settings.conf', entry / 'package.files', entry / 'state.conf', xml_std, xml_ucp]]

        usb_before = {p.relative_to(usb).as_posix(): md5(p.read_bytes()) for p in usb.rglob('*') if p.is_file()}
        inventory_before = (entry / 'package.files').read_text()
        r = apply_settings('resolution_dpi=113')
        assert 'resolution_dpi is now 113. Restart the CMU' in r.stdout, r.stdout
        assert (saved / 'settings.conf').read_text() == 'resolution_dpi=113\nresolution_par=15880\n'
        for text in [xml_std.read_text(), xml_ucp.read_text()]:
            assert '<density>113</density>' in text and '<real_density>113</real_density>' in text and '<par>15880</par>' in text
        inventory_after = (entry / 'package.files').read_text()
        changed = [(a, b) for a, b in zip(inventory_before.splitlines(), inventory_after.splitlines()) if a != b]
        assert len(changed) == 1 and changed[0][1].endswith('\tpackage/settings.conf'), changed
        assert len(inventory_before.splitlines()) == len(inventory_after.splitlines())
        assert (entry / 'state.conf').read_text() == 'format=1\nstate=installed\n' and not (entry / 'failure.log').exists()
        assert usb_before == {p.relative_to(usb).as_posix(): md5(p.read_bytes()) for p in usb.rglob('*') if p.is_file()}, 'In-car change wrote to USB'
        assert 'android-auto\tinstalled\t\n' in call(['statuses', 'android-auto']).stdout
        assert call(['uninstall-check', 'android-auto']).stdout.startswith('available\t')
        assert 'value.resolution_dpi=113' in call(['settings-info', 'android-auto']).stdout
        deep(saved / 'tweaks/android-auto/run.sh', saved / 'settings.conf', 'installed')

        # Same value: nothing to do
        before = snapshot()
        assert 'unchanged' in apply_settings('resolution_dpi=113').stdout
        assert snapshot() == before

        # Invalid requests are refused before any write
        for args in [['resolution_dpi=99'], ['resolution_dpi=abc'], ['resolution_dpi=241'], [], ['resolution_par=10670'], ['resolution_dpi=120', 'extra']]:
            apply_settings(*args, code=1)
            assert snapshot() == before, args

        # The USB copy cannot change the saved installation
        r = subprocess.run([SHELL, '-c', 'exec /bin/sh ' + shlex.quote(bp(folder / 'apply-settings.sh')) + ' resolution_dpi=120'], env=env, capture_output=True, text=True, timeout=limit(90))
        assert r.returncode == 1 and 'saved package copy' in r.stderr, (r.returncode, r.stderr)
        assert snapshot() == before

        # Another package operation holds the lock: refused, foreign lock kept
        lock.mkdir()
        r = subprocess.run([SHELL, '-c', 'exec /bin/sh ' + shlex.quote(bp(apply)) + ' resolution_dpi=120'], env=env, capture_output=True, text=True, timeout=limit(90))
        assert r.returncode == 1 and 'Another package operation' in r.stderr, (r.returncode, r.stderr)
        assert lock.is_dir() and snapshot() == before
        lock.rmdir()

        # An incomplete receipt is refused
        (entry / 'state.conf').write_text('format=1\nstate=failed\n')
        r = apply_settings('resolution_dpi=120', code=1)
        assert 'incomplete' in r.stderr
        (entry / 'state.conf').write_text('format=1\nstate=installed\n')
        assert snapshot() == before

        # A target that does not match the saved settings is refused unchanged
        tampered = xml_std.read_text().replace('<real_density>113</real_density>', '<real_density>999</real_density>')
        write(xml_std, tampered)
        r = apply_settings('resolution_dpi=120', code=1)
        assert 'does not match the saved settings' in r.stderr, r.stderr
        assert xml_std.read_text() == tampered and (saved / 'settings.conf').read_text() == 'resolution_dpi=113\nresolution_par=15880\n'
        write(xml_std, tampered.replace('<real_density>999</real_density>', '<real_density>113</real_density>'))
        before = snapshot()

        # Unrelated edits outside this tweak's hunks are preserved
        write(xml_std, xml_std.read_text() + '<!-- local edit -->\n')
        apply_settings('resolution_dpi=120')
        assert xml_std.read_text().endswith('<!-- local edit -->\n') and '<density>120</density>' in xml_std.read_text()
        apply_settings('resolution_dpi=113')
        write(xml_std, xml_std.read_text().replace('<!-- local edit -->\n', ''))
        assert snapshot() == before

        # A failed target write rolls back the targets, settings.conf and package.files
        flag = base / 'fail-mv'
        flag.write_text('')
        r = apply_settings('resolution_dpi=122', code=1, extra={'MZD_TEST_FAIL_MV': bp(flag)})
        assert 'Previous settings restored' in r.stderr, r.stderr
        assert snapshot() == before and not (entry / 'failure.log').exists()
        deep(saved / 'tweaks/android-auto/run.sh', saved / 'settings.conf', 'installed')

        # A failed rollback is critical: broken receipt with a recorded reason
        flag.write_text('')
        r = apply_settings('resolution_dpi=122', code=2, extra={'MZD_TEST_FAIL_MV': bp(flag), 'MZD_TEST_FAIL_MV_KEEP': '1'})
        assert 'Do NOT reboot' in r.stderr, r.stderr
        assert (entry / 'state.conf').read_text() == 'format=1\nstate=failed\n'
        status = call(['statuses', 'android-auto']).stdout
        assert 'android-auto\tbroken\t' in status and 'in-car resolution_dpi change did not finish' in status, status
        flag.unlink()
        assert snapshot()[:2] == before[:2] and snapshot()[3:] == before[3:], 'Unwritten target and restored settings agree'
        (entry / 'state.conf').write_text('format=1\nstate=installed\n')
        (entry / 'failure.log').unlink()

        # Leave an in-car value applied: later saved uninstalls must reverse it
        apply_settings('resolution_dpi=122')
        deep(saved / 'tweaks/android-auto/run.sh', saved / 'settings.conf', 'installed')
        std_patched = xml_std.read_text()
        ucp_patched = xml_ucp.read_text()

        # DPI changes never rewrite the Bluetooth record
        assert bds.read_text() == bds_text

        # In-car wireless change: libpatch.conf and the Bluetooth record are written
        # together, so a disabled wireless AA no longer advertises over Bluetooth.
        libpatch = payload_dir / 'libpatch.conf'
        conf_off = libpatch.read_text()

        def wsnap():
            return [p.read_bytes() for p in [libpatch, bds, saved / 'settings.conf', entry / 'package.files', entry / 'state.conf', xml_std, xml_ucp]]

        before_w = wsnap()
        for args in [('wireless=true',), ('wireless=maybe', 'aa_iface=wlan0', 'aa_channel=6'),
                     ('wireless=true', 'aa_iface=wlan0', 'aa_channel=36'), ('wireless=true', 'aa_iface=wlan0', 'aa_channel=14'),
                     ('wireless=true', 'aa_iface=wlan1', 'aa_channel=52'), ('wireless=true', 'aa_iface=wlan2', 'aa_channel=6'),
                     ('aa_iface=wlan0', 'wireless=true', 'aa_channel=6'), ('wireless=true', 'aa_iface=wlan0', 'aa_channel=6', 'extra'),
                     ('wireless=true', 'aa_iface=wlan0', "aa_channel=6;touch /tmp/x")]:
            r_wireless = apply_settings(*args, code=1)
            assert 'ERROR:' in r_wireless.stderr, (args, r_wireless.stderr)
            assert wsnap() == before_w, args

        r = apply_settings('wireless=true', 'aa_iface=wlan0', 'aa_channel=6')
        assert 'wireless is now true (wlan0, channel 6). Restart the CMU' in r.stdout, r.stdout
        assert libpatch.read_text() == conf_off + 'wireless = true\naa_iface = wlan0\naa_channel = 6\n', libpatch.read_text()
        bds_on = bds.read_text()
        assert bds_on.count('<serialPort id="15" name="Android Auto Wireless"') == 1 and 'uuidServer="4de17a0052cb11e6bdf40800200c9a66"' in bds_on
        assert bds_on.replace(next(l for l in bds_on.splitlines(keepends=True) if '<serialPort id="15"' in l), '') == bds_text
        assert [xml_std.read_text(), xml_ucp.read_text()] == [std_patched, ucp_patched]
        assert wsnap()[2:5] == before_w[2:5], 'settings.conf, package.files and state.conf stay'
        assert not (entry / 'failure.log').exists()
        deep(saved / 'tweaks/android-auto/run.sh', saved / 'settings.conf', 'installed')
        assert 'android-auto\tinstalled\t\n' in call(['statuses', 'android-auto']).stdout

        # Same values: nothing to do
        before_w = wsnap()
        assert 'unchanged' in apply_settings('wireless=true', 'aa_iface=wlan0', 'aa_channel=6').stdout
        assert wsnap() == before_w

        # Only the channel: libpatch.conf line replaced in place, record kept
        apply_settings('wireless=true', 'aa_iface=wlan0', 'aa_channel=11')
        assert libpatch.read_text() == conf_off + 'wireless = true\naa_iface = wlan0\naa_channel = 11\n'
        assert bds.read_text() == bds_on

        # DPI changes keep the wireless record
        apply_settings('resolution_dpi=113')
        assert bds.read_text() == bds_on
        apply_settings('resolution_dpi=122')
        assert [xml_std.read_text(), xml_ucp.read_text()] == [std_patched, ucp_patched]

        # Off: the record is removed again, the keys are kept in their lines
        r = apply_settings('wireless=false', 'aa_iface=wlan0', 'aa_channel=11')
        assert 'wireless is now false' in r.stdout, r.stdout
        assert libpatch.read_text() == conf_off + 'wireless = false\naa_iface = wlan0\naa_channel = 11\n'
        assert bds.read_text() == bds_text
        deep(saved / 'tweaks/android-auto/run.sh', saved / 'settings.conf', 'installed')

        # Key lines are matched like the GUI service: case and spacing, comments kept
        write(libpatch, libpatch.read_text().replace('wireless = false', '  Wireless=off   # set by hand'))
        apply_settings('wireless=true', 'aa_iface=wlan0', 'aa_channel=11')
        assert libpatch.read_text() == conf_off + 'wireless = true\naa_iface = wlan0\naa_channel = 11\n'
        assert bds.read_text() == bds_on

        # A Bluetooth record that does not match libpatch.conf is refused unchanged
        write(bds, bds_text)
        before_w = wsnap()
        r = apply_settings('wireless=false', 'aa_iface=wlan0', 'aa_channel=11', code=1)
        assert 'does not match' in r.stderr, r.stderr
        assert wsnap() == before_w
        write(bds, bds_on)

        # A failed Bluetooth write restores libpatch.conf too
        before_w = wsnap()
        flag = base / 'fail-mv'
        flag.write_text('')
        r = apply_settings('wireless=false', 'aa_iface=wlan0', 'aa_channel=11', code=1,
                           extra={'MZD_TEST_FAIL_MV': bp(flag), 'MZD_TEST_FAIL_MV_NAME': 'BdsConfiguration.xml'})
        assert 'Previous settings restored' in r.stderr, r.stderr
        assert wsnap() == before_w and not (entry / 'failure.log').exists()
        deep(saved / 'tweaks/android-auto/run.sh', saved / 'settings.conf', 'installed')

        # Leave wireless on: the later saved uninstalls must remove the record
        bds_text = bds_on
        conf_on = libpatch.read_text()

        # Tamper detection
        (payload_dir / 'libpatch-blmjciaapa.so').write_bytes(b'tampered binary payload')
        r = deep(saved / 'tweaks/android-auto/run.sh', saved / 'settings.conf', 'broken')
        assert 'payload differs' in r.stderr
        (payload_dir / 'libpatch-blmjciaapa.so').write_bytes(orig_bytes)

        # Status aggregation: native installed but GUI uninstalled -> broken
        temp_gui = base / 'temp-gui-module'
        state_conf = store / 'android-auto/state.conf'
        orig_state = state_conf.read_text()
        gui_module.rename(temp_gui)
        state_conf.unlink()
        r = deep(saved / 'tweaks/android-auto/run.sh', saved / 'settings.conf', 'broken')
        assert 'partially installed: native installed, GUI uninstalled' in r.stderr
        write(state_conf, orig_state)
        temp_gui.rename(gui_module)
        deep(saved / 'tweaks/android-auto/run.sh', saved / 'settings.conf', 'installed')

        # Status aggregation: native uninstalled but GUI installed -> broken
        temp_payload = base / 'temp-payload'
        payload_dir.rename(temp_payload)
        config.write_text(stock)
        second.write_text(stock)
        xml_std.write_text(orig_std)
        xml_ucp.write_text(orig_ucp)
        bds.write_text(orig_bds)
        r = deep(saved / 'tweaks/android-auto/run.sh', saved / 'settings.conf', 'broken')
        assert 'partially installed: native uninstalled, GUI installed' in r.stderr
        temp_payload.rename(payload_dir)
        config.write_text(config_patched)
        second.write_text(second_patched)
        xml_std.write_text(std_patched)
        xml_ucp.write_text(ucp_patched)
        bds.write_text(bds_text)
        deep(saved / 'tweaks/android-auto/run.sh', saved / 'settings.conf', 'installed')

        # Ignored *.tmp staging files in payload_dir must not fail status check
        (payload_dir / 'staging.tmp').write_text('temporary staging payload')
        deep(saved / 'tweaks/android-auto/run.sh', saved / 'settings.conf', 'installed')
        (payload_dir / 'staging.tmp').unlink()

        # Failed loader replacement during uninstall must roll back both native and GUI components
        real_mv = (shlex.quote(bp(shutil.which('busybox'))) + ' mv') if os.environ.get('CMU_TEST_BUSYBOX') else shlex.quote(bp(shutil.which('mv') or '/bin/mv'))
        write(bins / 'mv', f'''#!/bin/sh
for value do case "$value" in {shlex.quote(bp(config))}.mzd-restore-*) exit 1 ;; esac; done
exec {real_mv} "$@"
''')
        call(['action', 'android-auto', 'uninstall'], 1)
        (bins / 'mv').unlink()

        # Native installation remains intact
        assert (payload_dir / 'libpatch-blmjciaapa.so').read_bytes() == (folder / 'assets/shims/libpatch-blmjciaapa.so').read_bytes()
        assert (payload_dir / 'libpatch-svcjcinavi.so').read_bytes() == (folder / 'assets/shims/libpatch-svcjcinavi.so').read_bytes()
        assert (payload_dir / 'libpatch-aap_service.so').read_bytes() == (folder / 'assets/shims/libpatch-aap_service.so').read_bytes()
        assert (payload_dir / 'libpatch.conf').read_text() == conf_on
        assert bds.read_text() == bds_on, 'Bluetooth record kept by the failed uninstall'
        for path in [config, second]:
            text = path.read_text()
            assert 'libpatch-blmjciaapa.so' in text
            assert 'libpatch-svcjcinavi.so' in text
            assert 'libpatch-aap_service.so' in text
        # The in-car value applied earlier remains (saved settings.conf drives uninstall)
        for text in [xml_std.read_text(), xml_ucp.read_text()]:
            assert '<density>122</density>' in text
            assert '<par>15880</par>' in text

        # GUI installation remains intact
        assert (gui_module / 'manifest.conf').exists()
        assert (gui_module / 'assets/view.html').exists()
        assert (data / 'integration/developer_mode_GuiConfig.js').exists()
        assert (persist / 'mzd-tweaks/gui/runtime').exists()
        assert (persist / 'mzd-tweaks/gui/registry.js').exists()
        assert 'android-auto' in (persist / 'mzd-tweaks/gui/registry.js').read_text()
        assert (persist / 'mzd-tweaks/gui/services.tsv').read_text().strip() == 'android-auto\tassets/service/entry.lua'
        assert '# MZD shared GUI services' in startup.read_text()

        # Deep status confirms installed state after rollback
        deep(saved / 'tweaks/android-auto/run.sh', saved / 'settings.conf', 'installed')
        assert not lock.exists() and gpio.read_text() == '0\n'
        assert not list(internal.glob('*.mzd-restore-*'))

        # A failed native rollback followed by a successful GUI rollback must report exit code 2 and critical cleanup warning
        failed = base / 'write-failed'
        write(bins / 'mv', f'''#!/bin/sh
for value do
    case "$value" in
        {shlex.quote(bp(second))}.mzd-restore-*)
            touch {shlex.quote(bp(failed))}
            exit 1
            ;;
        {shlex.quote(bp(config))}.mzd-restore-*)
            [ ! -f {shlex.quote(bp(failed))} ] || exit 1
            ;;
    esac
done
exec {real_mv} "$@"
''')
        r = call(['action', 'android-auto', 'uninstall'], 2)
        assert 'Cleanup failed; system state could not be fully restored. Do NOT reboot.' in r.stderr
        (bins / 'mv').unlink()
        failed.unlink()

        # The installation remained incomplete, but GUI rollback succeeded
        assert 'libpatch-blmjciaapa.so' not in config.read_text()
        assert 'libpatch-blmjciaapa.so' in second.read_text()
        assert (gui_module / 'manifest.conf').exists()
        assert (gui_module / 'assets/view.html').exists()
        assert (data / 'integration/developer_mode_GuiConfig.js').exists()
        assert (persist / 'mzd-tweaks/gui/runtime').exists()
        assert (persist / 'mzd-tweaks/gui/registry.js').exists()
        assert 'android-auto' in (persist / 'mzd-tweaks/gui/registry.js').read_text()
        assert (persist / 'mzd-tweaks/gui/services.tsv').read_text().strip() == 'android-auto\tassets/service/entry.lua'
        assert '# MZD shared GUI services' in startup.read_text()

        # Restore first loader so saved uninstall can restore baseline
        write(config, second.read_text())

        # Saved uninstall restores baseline
        call(['action', 'android-auto', 'uninstall'])
        assert config.read_text() == stock and second.read_text() == stock
        assert xml_std.read_text() == orig_std and xml_ucp.read_text() == orig_ucp
        assert not payload_dir.exists()
        assert not gui_module.exists()
        assert not (data / 'integration/developer_mode_GuiConfig.js').exists()
        assert not (persist / 'mzd-tweaks/gui/runtime').exists()
        assert startup.read_text() == '#!/bin/sh\necho original\n'
        assert recovery.read_text() == '#!/bin/sh\n# stock boot\n'
        assert not lock.exists() and gpio.read_text() == '0\n'

        r = call(['statuses', 'android-auto'])
        assert 'android-auto\tuninstalled\t\n' in r.stdout

    if section('reinstall'):
        user_defaults(custom_asset_content)
        # Power loss while deleting the last payload directory keeps the receipt:
        # a rerun must remove the renamed leftover although every component is gone
        call(['action', 'android-auto', 'install'])
        receipt = base / 'interrupted-receipt'
        shutil.copytree(store / 'android-auto', receipt, symlinks=True)
        call(['action', 'android-auto', 'uninstall'])
        shutil.copytree(receipt, store / 'android-auto', symlinks=True)
        shutil.rmtree(receipt)
        receipt_state = store / 'android-auto/state.conf'
        write(receipt_state, receipt_state.read_text().replace('state=installed', 'state=uninstalling'))
        leftover = payload_dir / 'speed_limit.mzd-restore-123'
        leftover.mkdir(parents=True)
        (leftover / 'countries.bin').write_text('partially removed')
        call(['action', 'android-auto', 'uninstall'])
        assert not payload_dir.exists()

        # A failed directory removal rolls back to the complete original directory
        call(['action', 'android-auto', 'install'])
        real_rm = (shlex.quote(bp(shutil.which('busybox'))) + ' rm') if os.environ.get('CMU_TEST_BUSYBOX') else shlex.quote(bp(shutil.which('rm') or '/bin/rm'))
        rm_failed = base / 'rm-failed'
        write(bins / 'rm', f'''#!/bin/sh
for value do case "$value" in {shlex.quote(bp(payload_dir / 'speed_limit'))}.mzd-restore-*)
    [ -f {shlex.quote(bp(rm_failed))} ] || {{ touch {shlex.quote(bp(rm_failed))}; exit 1; }} ;;
esac; done
exec {real_rm} "$@"
''')
        call(['action', 'android-auto', 'uninstall'], 1)
        (bins / 'rm').unlink()
        assert rm_failed.exists()
        rm_failed.unlink()
        assert (payload_dir / 'speed_limit/countries.bin').is_file()
        assert not list(payload_dir.glob('speed_limit*/speed_limit*')) and not list(payload_dir.glob('*.mzd-restore-*'))
        deep(saved / 'tweaks/android-auto/run.sh', saved / 'settings.conf', 'installed')
        call(['action', 'android-auto', 'uninstall'])
        assert not payload_dir.exists()

        # A missing shared GUI boot hook must not block native or GUI cleanup
        call(['action', 'android-auto', 'install'])
        (data / 'integration/developer_mode_GuiConfig.js').unlink()
        call(['action', 'android-auto', 'uninstall'])
        assert config.read_text() == stock and second.read_text() == stock
        assert xml_std.read_text() == orig_std and xml_ucp.read_text() == orig_ucp
        assert not payload_dir.exists()
        assert not gui_module.exists()
        assert not (data / 'integration/developer_mode_GuiConfig.js').exists()
        assert not (persist / 'mzd-tweaks/gui/runtime').exists()
        assert startup.read_text() == '#!/bin/sh\necho original\n'
        assert recovery.read_text() == '#!/bin/sh\n# stock boot\n'

        # Reinstall to test reset hook lifecycle
        call(['action', 'android-auto', 'install'])
        write(log_dir / 'aaw-boot.log', 'boot-1\n')
        write(log_dir / 'aaw-boot-12345678.dmesg', 'dmesg-1\n')
        write(log_dir / 'other.log', 'keep-other\n')
        saved_tweak = saved / 'tweaks/android-auto'
        archive = base / 'reset-archive'
        if archive.exists():
            shutil.rmtree(archive)
        archive.mkdir()
        system = base / 'reset-system'
        if not system.exists():
            system.mkdir()
        write(system / 'mounts', '')
        write(system / 'locks', '')
        reset_env = dict(
            env,
            MZD_SETTINGS_FILE=bp(saved / 'settings.conf'),
            ACTION='run',
            MZD_RESET_DIR=bp(archive),
            MZD_SYSTEM=bp(system),
        )
        def run_reset(phase, expected=0):
            global checks
            r = subprocess.run([SHELL, bp(saved_tweak / 'reset.sh'), phase], env=reset_env, capture_output=True, text=True, timeout=limit(20))
            assert r.returncode == expected, (phase, r.returncode, r.stdout, r.stderr)
            checks += 1
            return r

        # Restore preflight and preparation tolerate a missing shared GUI boot hook
        (data / 'integration/developer_mode_GuiConfig.js').unlink()
        # Restore preflight must fail when a native payload is modified
        (payload_dir / 'libpatch-blmjciaapa.so').write_bytes(b'modified shim payload')
        r = run_reset('check', 1)
        assert 'Unknown payload; reset refused' in r.stderr
        (payload_dir / 'libpatch-blmjciaapa.so').write_bytes(orig_bytes)

        # Ignored *.tmp in payload_dir must not fail reset check
        (payload_dir / 'staging.tmp').write_text('temporary staging payload')
        run_reset('check')
        (payload_dir / 'staging.tmp').unlink()

        run_reset('check')
        run_reset('prepare')
        # 3 shims + aaw_listend, aaw_handler, aa_splimit, speed_limit, start-aa-ap.sh
        assert len(list(archive.glob('payload-*'))) == 8
        assert (archive / 'aaw-boot.log').read_text() == 'boot-1\n'
        assert (archive / 'aaw-boot-12345678.dmesg').read_text() == 'dmesg-1\n'
        # During prepare phase, GUI module is uninstalled and archived
        assert not gui_module.exists()
        assert not (data / 'integration/developer_mode_GuiConfig.js').exists()
        # Finish refuses until targets are restored to OEM hash
        run_reset('finish', 1)

        # Restoring OEM backups allows finish to succeed
        for path in [config, second]:
            shutil.copyfile(path.with_name(path.name + '.org'), path)
        for path in [xml_std, xml_ucp, bds]:
            shutil.copyfile(path.with_name(path.name + '.org'), path)
        run_reset('finish')
        assert not (payload_dir / 'libpatch-blmjciaapa.so').exists()
        assert not (payload_dir / 'aa_splimit').exists()
        assert not (payload_dir / 'speed_limit').exists()
        assert (payload_dir / 'libpatch.conf').exists()
        assert not gui_module.exists()
        assert not (log_dir / 'aaw-boot.log').exists()
        assert not (log_dir / 'aaw-boot-12345678.dmesg').exists()
        assert (log_dir / 'other.log').read_text() == 'keep-other\n'
        shutil.rmtree(store / 'android-auto')
        (payload_dir / 'libpatch.conf').unlink()
        payload_dir.rmdir()
        for lock_file in (base / 'locks').glob('*.lock'):
            if lock_file.is_dir():
                shutil.rmtree(lock_file)
            else:
                lock_file.unlink()

        # Test installation with explicit command-line settings overriding user defaults
        call(['action', 'android-auto', 'install', 'resolution_dpi=103', 'resolution_par=10670'])
        std_103 = xml_std.read_text()
        assert '<density>103</density>' in std_103 and '<par>10670</par>' in std_103
        call(['action', 'android-auto', 'uninstall'])
        assert xml_std.read_text() == orig_std

        # Default DPI 141 keeps the stock density line as context (no reversed hunk)
        call(['action', 'android-auto', 'install', 'resolution_dpi=141', 'resolution_par=10670'])
        for path in [xml_std, xml_ucp]:
            text = path.read_text()
            assert text.count('<density>141</density>') == 1, text
            assert '<real_density>141</real_density>' in text and '<par>10670</par>' in text
        r = call(['statuses', 'android-auto'])
        assert 'android-auto\tinstalled\t\n' in r.stdout
        call(['action', 'android-auto', 'uninstall'])
        assert xml_std.read_text() == orig_std and xml_ucp.read_text() == orig_ucp
        assert config.read_text() == stock and second.read_text() == stock and not payload_dir.exists()
        assert bds.read_text() == orig_bds, 'Bluetooth record removed on uninstall'

        # A libpatch.conf created from the template gets its own random wireless AP
        # passphrase; everything else stays as in the template.
        if (user_dir / 'libpatch.conf').exists():
            (user_dir / 'libpatch.conf').unlink()
        template = (folder / 'assets/libpatch.conf').read_text()
        assert template.count('\naa_psk = MazdaAndroidAuto\n') == 1
        psks = set()
        for _ in range(2):
            call(['action', 'android-auto', 'install'])
            conf = (payload_dir / 'libpatch.conf').read_text()
            lines = [line for line in conf.splitlines() if line.startswith('aa_psk')]
            assert len(lines) == 1 and re.fullmatch(r'aa_psk = [0-9a-f]{20}', lines[0]), lines
            assert conf.replace(lines[0], 'aa_psk = MazdaAndroidAuto') == template
            assert not list(payload_dir.glob('*.tmp'))
            psks.add(lines[0])
            call(['action', 'android-auto', 'uninstall'])
            assert not payload_dir.exists()
        assert len(psks) == 2, 'Each fresh libpatch.conf must get its own passphrase'

        # An existing libpatch.conf keeps the passphrase the user chose
        own = template.replace('aa_psk = MazdaAndroidAuto', 'aa_psk = my own secret')
        write(payload_dir / 'libpatch.conf', own)
        call(['action', 'android-auto', 'install'])
        assert (payload_dir / 'libpatch.conf').read_text() == own
        call(['action', 'android-auto', 'uninstall'])
        assert not payload_dir.exists() and bds.read_text() == orig_bds

        # When no HUD is detected (TEST_HUD=none), install forces hud = false and use_protocol_v1_6 = false
        env['TEST_HUD'] = 'none'
        call(['action', 'android-auto', 'install'])
        no_hud_conf = (payload_dir / 'libpatch.conf').read_text()
        assert '\nhud = false\n' in no_hud_conf
        assert '\nuse_protocol_v1_6 = false\n' in no_hud_conf
        assert '\nhud_fold_latin = false\n' in no_hud_conf
        assert '\nforce_street_name = false\n' in no_hud_conf
        assert '\nroundabout_prepend_exit_number = false\n' in no_hud_conf
        call(['action', 'android-auto', 'uninstall'])
        env['TEST_HUD'] = 'whud'
        assert not payload_dir.exists() and bds.read_text() == orig_bds

    if section('settings-matrix'):
        user_defaults()
        # Prune earlier synthetic USB action reports so repeated install/uninstall cycles stay well within the 128 MB BusyBox /tmp tmpfs.
        if (usb / 'reports').exists():
            shutil.rmtree(usb / 'reports')
        # Test each resolution via explicit arguments
        resolutions = [
            ('141', '10670'),
            ('153', '15880'),
            ('113', '15880'),
        ]
        for dpi, par in resolutions:
            call(['action', 'android-auto', 'install', f'resolution_dpi={dpi}', f'resolution_par={par}'])
            saved = store / 'android-auto/package'
            saved_settings = (saved / 'settings.conf').read_text()
            assert f'resolution_dpi={dpi}\n' in saved_settings
            assert f'resolution_par={par}\n' in saved_settings
            # Verify XML patches reflect the new resolution
            for txt in [xml_std.read_text(), xml_ucp.read_text()]:
                assert f'<density>{dpi}</density>' in txt
                assert f'<par>{par}</par>' in txt
            call(['action', 'android-auto', 'uninstall'])

        # Installing when assets/shims/speed_limit has no valid flavor folders forces aa_speed_limit = false even if user libpatch.conf enables it.
        user_aa = usb / 'user/android-auto'
        if user_aa.exists():
            shutil.rmtree(user_aa)
        write(user_aa / 'libpatch.conf', 'aa_speed_limit = true\naa_speed_limit_flavors = google_maps\n')
        orig_speed_limit = base / 'orig_speed_limit'
        shutil.copytree(folder / 'assets/shims/speed_limit', orig_speed_limit)
        for sub in list((folder / 'assets/shims/speed_limit').iterdir()):
            if sub.is_dir():
                shutil.rmtree(sub)
        call(['action', 'android-auto', 'install'])
        installed_lp = (payload_dir / 'libpatch.conf').read_text()
        assert 'aa_speed_limit = false' in installed_lp, installed_lp
        assert 'aa_speed_limit_flavors =' in installed_lp and 'google_maps' not in installed_lp, installed_lp
        call(['action', 'android-auto', 'uninstall'])
        shutil.rmtree(folder / 'assets/shims/speed_limit')
        shutil.copytree(orig_speed_limit, folder / 'assets/shims/speed_limit')
        shutil.rmtree(user_aa)

        # Installing with no HUD or monochrome CHUD forces aa_speed_limit = false even if user libpatch.conf enables it,
        # whereas CHUD_color (color combiner HUD) preserves aa_speed_limit = true.
        for hud_mode, expect_splimit, expect_hud in [
            ('none', 'aa_speed_limit = false', 'hud = false'),
            ('mono', 'aa_speed_limit = false', 'hud = true'),
            ('combiner', 'aa_speed_limit = true', 'hud = true'),
        ]:
            write(user_aa / 'libpatch.conf', 'hud = true\naa_speed_limit = true\naa_speed_limit_flavors = google_maps\n')
            env['TEST_HUD'] = hud_mode
            call(['action', 'android-auto', 'install'])
            installed_lp = (payload_dir / 'libpatch.conf').read_text()
            assert expect_splimit in installed_lp, (hud_mode, installed_lp)
            assert expect_hud in installed_lp, (hud_mode, installed_lp)
            call(['action', 'android-auto', 'uninstall'])
        env['TEST_HUD'] = 'whud'
        shutil.rmtree(user_aa)

        # Direct CLI run.sh install without MZD_WORKER_DIRECT=1 must not mutate existing libpatch.conf on early failure.
        orig_version_text = version.read_text()
        write(payload_dir / 'libpatch.conf', 'aa_psk = MazdaAndroidAuto\n')
        write(version, 'JCI_SW_VER="MAZ_CMU-150_70.00.100"\n')
        direct = subprocess.run([SHELL, bp(folder / 'run.sh'), 'install'], env=env, capture_output=True, text=True, timeout=limit(30))
        assert direct.returncode != 0, (direct.returncode, direct.stdout, direct.stderr)
        assert (payload_dir / 'libpatch.conf').read_text() == 'aa_psk = MazdaAndroidAuto\n'
        write(version, orig_version_text)
        shutil.rmtree(payload_dir)

    if section('diagnostics'):
        user_defaults()
        write(log_dir / 'other.log', 'keep-other\n')
        # Uninstall cleans aaw-boot diagnostics while preserving unrelated logs, and
        # reverse-probes BdsConfiguration.xml when libpatch.conf wireless was edited by hand.
        call(['action', 'android-auto', 'install'])
        write(log_dir / 'aaw-boot.log', 'boot-2\n')
        write(log_dir / 'aaw-boot-abcdef01.dmesg', 'dmesg-2\n')
        write(payload_dir / 'libpatch.conf', (payload_dir / 'libpatch.conf').read_text() + '\nwireless = true\n')
        call(['action', 'android-auto', 'uninstall'])
        assert bds.read_text() == orig_bds and not payload_dir.exists()
        assert not (log_dir / 'aaw-boot.log').exists() and not (log_dir / 'aaw-boot-abcdef01.dmesg').exists()
        assert (log_dir / 'other.log').read_text() == 'keep-other\n'

        call(['action', 'android-auto', 'install'])
        saved = store / 'android-auto/package'
        r = subprocess.run([SHELL, bp(saved / 'tweaks/android-auto/apply-settings.sh'), 'wireless=true', 'aa_iface=wlan0', 'aa_channel=6'], env=env, capture_output=True, text=True, timeout=limit(90))
        assert r.returncode == 0, (r.stdout, r.stderr)
        assert '<serialPort id="15" name="Android Auto Wireless"' in bds.read_text()
        write(payload_dir / 'libpatch.conf', (payload_dir / 'libpatch.conf').read_text().replace('wireless = true', 'wireless = false'))
        call(['action', 'android-auto', 'uninstall'])
        assert bds.read_text() == orig_bds and not payload_dir.exists()
        checks += 2

        # Diagnostic cleanup failure after successful uninstall emits a warning without failing uninstall.
        call(['action', 'android-auto', 'install'])
        (log_dir / 'aaw-boot.log').symlink_to(log_dir / 'other.log')
        r = call(['action', 'android-auto', 'uninstall'])
        assert 'Warning:' in r.stderr, r.stderr
        assert bds.read_text() == orig_bds and not payload_dir.exists() and not (store / 'android-auto').exists()
        assert (log_dir / 'aaw-boot.log').is_symlink() and (log_dir / 'other.log').read_text() == 'keep-other\n'
        (log_dir / 'aaw-boot.log').unlink()
        checks += 1

        # Multi-firmware 74.00.333 support with ADR 333 svcjcinavi.so check hash
        write(version, 'JCI_SW_VER="MAZ_CMU-150_74.00.333"\n')
        orig_navi = navi_mod.read_bytes()
        navi_mod.write_bytes(adr_navi)
        call(['action', 'android-auto', 'install'])
        assert 'android-auto\tinstalled\t\n' in call(['statuses', 'android-auto']).stdout
        call(['action', 'android-auto', 'uninstall'])
        assert bds.read_text() == orig_bds and config.read_text() == stock and not payload_dir.exists()
        navi_mod.write_bytes(orig_navi)
        write(version, 'JCI_SW_VER="MAZ_CMU-150_74.00.324"\n')

        # Verify Lua config serializer line matching, staging directory and error cleanup
        lua = shutil.which('lua5.1') or shutil.which('lua')
        if lua:
            pkg = base / 'test-pkg'
            write(pkg / 'tweaks/android-auto/manifest.conf', (ROOT / 'usb/tweaks/android-auto/manifest.conf').read_text())
            write(pkg / 'settings.conf', 'resolution_dpi=122\n')
            apply_args = bp(pkg / 'tweaks/android-auto/args')
            write(pkg / 'tweaks/android-auto/apply-settings.sh', f'''#!/bin/sh
here=$(dirname "$0")
printf '%s\\n' "$@" > "$here/args"
if [ -f "$here/fail" ]; then printf 'Checking\\nERROR: Another package operation or Restore is active; nothing changed.\\n' >&2; exit 1; fi
printf 'resolution_dpi=%s\\nresolution_par=10670\\n' "${{1#resolution_dpi=}}" > "$here/../../settings.conf"
''')
            source = (ROOT / 'usb/tweaks/android-auto/assets/service/entry.lua').read_text()
            assert source.count('/tmp/mnt/data_persist/mzd-tweaks/installed/android-auto/package') == 1
            write(base / 'entry_test.lua', source.replace('/tmp/mnt/data_persist/mzd-tweaks/installed/android-auto/package', bp(pkg)))
            entry_path = bp(base / 'entry_test.lua')
            pkg_path = bp(pkg)
            conf_path = bp(base / "test_libpatch.conf")
            gui_data = base / "test_gui_data"
            gui_data.mkdir(exist_ok=True)
            gui_data_dir = bp(gui_data)
            lua_code = f'''
package.preload["lfs"] = function() return {{ mkdir = function() end }} end
local factory = assert(loadfile("{entry_path}"))()
local conf = "{conf_path}"
local staging = "{gui_data_dir}"
local pkg = "{pkg_path}"
local apply_args = "{apply_args}"
local content = "touch = true\\nhud = true\\n"
local written_paths = {{}}
local removed_paths = {{}}
local real_execute = os.execute
local files = {{
    exists = function(p)
        if p == staging then return true end
        local f = io.open(p, "r"); if f then f:close(); return true end; return false
    end,
    directory = function(p)
        local ok = real_execute("test -d '" .. p .. "'")
        if ok ~= 0 and ok ~= true then error("Not a directory: " .. p) end
        return true
    end,
    regular = function(p)
        local ok = real_execute("test -f '" .. p .. "'")
        if ok ~= 0 and ok ~= true then error("Not a file: " .. p) end
        return true
    end,
    list = function(p)
        local ok = real_execute("test -d '" .. p .. "'")
        if ok ~= 0 and ok ~= true then error("Not a directory: " .. p) end
        local h = assert(io.popen("ls -A '" .. p .. "'"))
        local rows = {{}}
        for line in h:lines() do rows[#rows + 1] = line end
        h:close()
        return rows
    end,
    read = function(p) local f = io.open(p, "r"); if not f then return nil end; local s = f:read("*a"); f:close(); return s end,
    write_new = function(p, c)
        table.insert(written_paths, p)
        local f = assert(io.open(p, "w")); f:write(c); f:close()
    end,
    rename = function(src, dst) assert(os.rename(src, dst)) end,
    remove_if_exists = function(p)
        table.insert(removed_paths, p)
        os.remove(p)
    end,
    random = function() return "123" end,
    sync_directory = function() end
}}
files.write_atomic = function(target, data, staging_dir)
    local tmp = (staging_dir and files.exists(staging_dir) and (staging_dir .. "/libpatch.conf." .. files.random() .. ".tmp"))
        or (target .. "." .. files.random() .. ".tmp")
    local ok, err = pcall(function()
        files.write_new(tmp, data)
        files.rename(tmp, target)
    end)
    if not ok then
        files.remove_if_exists(tmp)
        error(err)
    end
    local dir = target:match("^(.*)/")
    if dir then files.sync_directory(dir) end
end
files.write_new(conf, content)

-- 1. Test repeated set operations do not cause newline bloat
local service = factory({{ files = files, data = staging, config = {{ libpatch = conf }} }})
for i = 1, 5 do
    service.request("set", {{ key = "touch", value = (i % 2 == 0) }})
end
local res = files.read(conf)
local _, newlines = res:gsub("\\n", "\\n")
assert(newlines == 2, "Unexpected newline count after sets: " .. tostring(newlines) .. " in: " .. res)

-- Verify staging writes were directed to staging directory outside payload
local used_staging = false
for _, p in ipairs(written_paths) do
    if p:find(staging, 1, true) then used_staging = true end
end
assert(used_staging, "Expected temporary writes in staging directory")

-- 2. Test save operation with multiple keys does not cause newline bloat
service.request("save", {{ settings = {{ touch = true, hud = false, force_street_name = true }} }})
local res_save = files.read(conf)
local _, newlines_save = res_save:gsub("\\n", "\\n")
assert(newlines_save == 3, "Unexpected newline count after save: " .. tostring(newlines_save) .. " in: " .. res_save)

-- 3. Test failure during write/rename cleans up temporary file
files.rename = function(src, dst) error("Simulated disk error during rename") end
local ok, err = pcall(function()
    service.request("set", {{ key = "touch", value = false }})
end)
assert(not ok, "Expected operation to fail on rename error")
assert(#removed_paths > 0, "Temporary staging file should be cleaned up on failure")

-- 4. Nothing is read at startup; a reboot covers only changes made through the service
files.rename = function(src, dst) assert(os.rename(src, dst)) end
files.write_new(conf, "touch = true\\nhud = true\\n")
local reads = 0
local plain_read, plain_exists = files.read, files.exists
files.read = function(p) reads = reads + 1; return plain_read(p) end
files.exists = function(p) reads = reads + 1; return plain_exists(p) end
local plain_execute = os.execute
local booted = factory({{ files = files, data = staging, config = {{ libpatch = conf }} }})
assert(reads == 0, "The service reads nothing when it starts")
local executed = {{}}
os.execute = function(cmd) table.insert(executed, cmd); return 0 end
assert(booted.request("get").rebootRequired == false, "Unchanged settings need no reboot")
assert(reads > 0, "Settings are read on request")
assert(not pcall(booted.request, "reboot", {{}}) and #executed == 0, "Reboot refused without saved changes")
files.write_new(conf, "touch = true\\nhud = true\\ncompass_always_on = true\\n")
local edited = booted.request("get")
assert(edited.settings.compass_always_on == true, "Every get reads the current file")
assert(edited.rebootRequired == false, "An outside edit does not ask for a reboot")
assert(booted.request("set", {{ key = "touch", value = false }}).rebootRequired == true, "A changed setting needs a reboot")
assert(booted.request("set", {{ key = "touch", value = true }}).rebootRequired == false, "Restoring the previous value needs no reboot")
assert(booted.request("save", {{ settings = {{ hud = false }} }}).rebootRequired == true, "Save reports a pending reboot")
assert(booted.request("reboot", {{}}).success == true and executed[1] == "reboot", "Reboot runs after a saved change")
os.execute = function() return 1 end
local reboot_ok, reboot_err = pcall(booted.request, "reboot", {{}})
assert(not reboot_ok and tostring(reboot_err):find("status 1", 1, true), "Reboot failure reports its status: " .. tostring(reboot_err))
os.execute = plain_execute
files.read, files.exists = plain_read, plain_exists

-- 5. DPI service tests
local dpi_service = factory({{ files = files, data = staging, config = {{ libpatch = conf }} }})
local writes_before = #written_paths
local res = dpi_service.request("get")
assert(res.settings.resolution_dpi == 122, "Expected saved DPI 122, got: " .. tostring(res.settings.resolution_dpi))
assert(res.limits.resolution_dpi.min == 100 and res.limits.resolution_dpi.max == 240 and res.limits.resolution_dpi.step == 1, "Expected manifest bounds")
assert(res.restart_required == false and next(res.unavailable) == nil)
assert(#written_paths == writes_before, "get must not write")

-- A resolution_dpi line in libpatch.conf is not a libpatch setting
files.write_new(conf .. ".new", "touch = true\\nresolution_dpi = 99\\n"); os.rename(conf .. ".new", conf)
assert(dpi_service.request("get").settings.resolution_dpi == 122, "libpatch.conf must not override the saved DPI")

-- Invalid values never run the apply script
for _, bad in ipairs({{ 99, 241, 120.5, "130", true }}) do
    local ok = pcall(dpi_service.request, "set", {{ key = "resolution_dpi", value = bad }})
    assert(not ok, "Expected invalid DPI to fail: " .. tostring(bad))
end
assert(not io.open(apply_args, "r"), "Apply script must not run for invalid values")

-- The saved value needs no change and no restart
local same = dpi_service.request("set", {{ key = "resolution_dpi", value = 122 }})
assert(same.restart_required == false and not io.open(apply_args, "r"))

-- A change runs the saved apply script with one validated argument
local changed = dpi_service.request("set", {{ key = "resolution_dpi", value = 130 }})
assert(changed.restart_required == true and changed.settings.resolution_dpi == 130, "Expected applied DPI 130")
assert(changed.settings.touch == nil, "DPI set does not read libpatch.conf")
assert(files.read(apply_args) == "resolution_dpi=130\\n", "Unexpected apply arguments: " .. files.read(apply_args))
local libpatch_set = dpi_service.request("set", {{ key = "touch", value = false }})
assert(libpatch_set.restart_required == true and libpatch_set.settings.touch == false)
assert(libpatch_set.settings.resolution_dpi == nil, "libpatch set does not read manifest or settings.conf")
local saved_view = dpi_service.request("save", {{ settings = {{ resolution_dpi = 131, touch = false }} }})
assert(saved_view.restart_required == true and saved_view.settings.resolution_dpi == 131 and saved_view.settings.touch == false)

-- A refused change reports the script's reason and keeps the saved value
local fail_flag = pkg .. "/tweaks/android-auto/fail"
local flag = assert(io.open(fail_flag, "w")); flag:close()
local ok_fail, reason = pcall(dpi_service.request, "set", {{ key = "resolution_dpi", value = 140 }})
assert(not ok_fail and reason == "Another package operation or Restore is active; nothing changed.", "Unexpected failure reason: " .. tostring(reason))
os.remove(fail_flag)
assert(dpi_service.request("get").settings.resolution_dpi == 131)

-- An unreadable saved package disables only DPI; a change is an error, never a success
os.remove(pkg .. "/settings.conf")
local missing = dpi_service.request("get")
assert(missing.settings.resolution_dpi == nil and missing.settings.touch == false, "Other settings still load")
assert(missing.unavailable.resolution_dpi ~= nil, "Expected an unavailable reason")
assert(not pcall(dpi_service.request, "set", {{ key = "resolution_dpi", value = 125 }}), "Missing package must not report success")

-- 6. Wireless defaults, post-parse normalization, validation, and batch save
local w_conf = conf .. ".wireless"
local w_svc = factory({{ files = files, data = staging, config = {{ libpatch = w_conf }} }})
local w_def = w_svc.request("get")
assert(w_def.settings.wireless == false and w_def.settings.aa_iface == "wlan0" and w_def.settings.aa_channel == 6, "Expected wireless defaults")
assert(w_def.settings.force_street_name == true and w_def.settings.roundabout_prepend_exit_number == true and w_def.settings.compass_always_on == true, "Expected HUD/compass defaults")
assert(w_def.settings.aa_hub_override == true and w_def.settings.aa_speed_limit == false, "Expected aa_hub_override and aa_speed_limit defaults")

-- aa_hub_override, aa_speed_limit, and aa_speed_limit_flavors can be read and updated in libpatch.conf
local sp_dir = w_conf:match("^(.*)/") .. "/speed_limit"
os.execute("rm -rf '" .. sp_dir .. "' && mkdir -p '" .. sp_dir .. "/waze' '" .. sp_dir .. "/google_maps' '" .. sp_dir .. "/z_first' '" .. sp_dir .. "/b_default' '" .. sp_dir .. "/a_default' '" .. sp_dir .. "/no_conf_dir'")
local f1 = assert(io.open(sp_dir .. "/google_maps/flavor.conf", "w")); f1:write("priority = 10 # comment\\n"); f1:close()
local f2 = assert(io.open(sp_dir .. "/waze/flavor.conf", "w")); f2:write("priority = 20\\n"); f2:close()
local f3 = assert(io.open(sp_dir .. "/z_first/flavor.conf", "w")); f3:write("priority = 5\\n"); f3:close()
local f4 = assert(io.open(sp_dir .. "/b_default/flavor.conf", "w")); f4:write("[eu]\\nstyle = eu_ring\\n"); f4:close()
local f5 = assert(io.open(sp_dir .. "/a_default/flavor.conf", "w")); f5:write("[eu]\\npriority = 1\\n"); f5:close()
local w_with_fl = w_svc.request("get")
assert(w_with_fl.settings.aa_speed_limit_flavors == "", "Expected empty default aa_speed_limit_flavors")
assert(type(w_with_fl.limits.aa_speed_limit_flavors) == "table" and #w_with_fl.limits.aa_speed_limit_flavors == 5, "Expected 5 valid flavor folders")
assert(table.concat(w_with_fl.limits.aa_speed_limit_flavors, ",") == "z_first,google_maps,waze,a_default,b_default",
    "Expected flavors sorted by priority asc then name asc, got: " .. table.concat(w_with_fl.limits.aa_speed_limit_flavors, ","))
local fl_set = w_svc.request("set", {{ key = "aa_speed_limit_flavors", value = "waze,google_maps" }})
assert(fl_set.settings.aa_speed_limit_flavors == "waze,google_maps" and files.read(w_conf):find("aa_speed_limit_flavors = waze,google_maps", 1, true), "Expected saved flavor order")
assert(fl_set.limits.aa_speed_limit_flavors[1] == "z_first", "set must retain priority-sorted flavor list in limits")
local fl_auto = w_svc.request("set", {{ key = "aa_speed_limit_flavors", value = "" }})
assert(fl_auto.settings.aa_speed_limit_flavors == "" and files.read(w_conf):find("aa_speed_limit_flavors =", 1, true), "Expected empty aa_speed_limit_flavors for Auto")
assert(not pcall(w_svc.request, "set", {{ key = "aa_speed_limit_flavors", value = "unknown_app" }}), "Unknown flavor must fail validation")
assert(not pcall(w_svc.request, "set", {{ key = "aa_speed_limit_flavors", value = "waze,waze" }}), "Duplicate flavor must fail validation")
assert(not pcall(w_svc.request, "set", {{ key = "aa_speed_limit_flavors", value = "waze," }}), "Trailing comma must fail validation")
os.execute("rm -rf '" .. sp_dir .. "'")

local hub_off = w_svc.request("set", {{ key = "aa_hub_override", value = false }})
assert(hub_off.settings.aa_hub_override == false and files.read(w_conf):find("aa_hub_override = false", 1, true), "Expected aa_hub_override = false")
local tsr_on = w_svc.request("set", {{ key = "aa_speed_limit", value = true }})
assert(tsr_on.settings.aa_speed_limit == true and files.read(w_conf):find("aa_speed_limit = true", 1, true), "Expected aa_speed_limit = true")
assert(w_svc.request("get").settings.aa_speed_limit == true, "Expected aa_speed_limit read back as true")
w_svc.request("set", {{ key = "aa_hub_override", value = true }})
w_svc.request("set", {{ key = "aa_speed_limit", value = false }})
os.remove(w_conf)

-- Mismatched or removed channel/iface in libpatch.conf normalizes on read regardless of key order without writing disk
files.write_new(w_conf, "aa_channel = 36\\naa_iface = wlan0\\nwireless = true\\n")
local writes_before_norm = #written_paths
local w_norm = w_svc.request("get")
assert(w_norm.settings.aa_iface == "wlan0" and w_norm.settings.aa_channel == 6, "Expected normalized channel 6 for wlan0, got: " .. tostring(w_norm.settings.aa_channel))
assert(#written_paths == writes_before_norm, "get must not write during normalization")
files.write_new(w_conf, "aa_channel = 52\\naa_iface = wlan1\\nwireless = true\\n")
local w_norm5 = w_svc.request("get")
assert(w_norm5.settings.aa_iface == "wlan1" and w_norm5.settings.aa_channel == 36, "Expected normalized channel 36 for wlan1, got: " .. tostring(w_norm5.settings.aa_channel))

-- Mismatched or disallowed channels are rejected on save
assert(not pcall(w_svc.request, "save", {{ settings = {{ wireless = true, aa_iface = "wlan0", aa_channel = 36 }} }}), "Mismatched channel must fail on save")
assert(not pcall(w_svc.request, "save", {{ settings = {{ wireless = true, aa_iface = "wlan0", aa_channel = 14 }} }}), "Channel 14 must fail on wlan0")
assert(not pcall(w_svc.request, "save", {{ settings = {{ wireless = true, aa_iface = "wlan1", aa_channel = 52 }} }}), "DFS channel 52 must fail on wlan1")
assert(not pcall(w_svc.request, "save", {{ settings = {{ wireless = true, aa_iface = "wlan1", aa_channel = 169 }} }}), "Channel 169 must fail on wlan1")

-- A valid wireless save runs the saved apply script (libpatch.conf and the
-- Bluetooth record together) with the three validated keys; reboot required
local apply_script = pkg .. "/tweaks/android-auto/apply-settings.sh"
local sf = assert(io.open(apply_script, "w"))
sf:write("#!/bin/sh\\nprintf '%s\\n' \\"$*\\" > '" .. apply_args .. "'\\n" ..
    "printf 'wireless = %s\\\\naa_iface = %s\\\\naa_channel = %s\\\\n' \\"${{1#wireless=}}\\" \\"${{2#aa_iface=}}\\" \\"${{3#aa_channel=}}\\" > '" .. w_conf .. "'\\n")
sf:close()
os.execute("chmod +x '" .. apply_script .. "'")
os.remove(apply_args)
local w_saved = w_svc.request("save", {{ settings = {{ wireless = true, aa_iface = "wlan0", aa_channel = 11 }} }})
assert(w_saved.rebootRequired == true and w_saved.restart_required == true, "Wireless save must require reboot")
assert(w_saved.settings.wireless == true and w_saved.settings.aa_iface == "wlan0" and w_saved.settings.aa_channel == 11)
assert(files.read(apply_args) == "wireless=true aa_iface=wlan0 aa_channel=11\\n", "Unexpected apply arguments: " .. tostring(files.read(apply_args)))
local w_disk = files.read(w_conf)
assert(w_disk:find("wireless = true", 1, true) and w_disk:find("aa_iface = wlan0", 1, true) and w_disk:find("aa_channel = 11", 1, true))

-- Unchecking wireless over a saved true is saved as false, with or without the other two keys
local w_off = w_svc.request("save", {{ settings = {{ wireless = false, aa_iface = "wlan0", aa_channel = 11 }} }})
assert(w_off.settings.wireless == false, "Wireless off must be saved, got: " .. tostring(w_off.settings.wireless))
assert(files.read(w_conf):find("wireless = false", 1, true), "Expected wireless = false in libpatch.conf")
w_svc.request("save", {{ settings = {{ wireless = true }} }})
assert(files.read(w_conf):find("wireless = true", 1, true), "Expected wireless = true again")
local w_off_only = w_svc.request("save", {{ settings = {{ wireless = false }} }})
assert(w_off_only.settings.wireless == false and w_off_only.settings.aa_iface == "wlan0" and w_off_only.settings.aa_channel == 11, "Wireless-only save keeps iface and channel")
assert(files.read(w_conf):find("wireless = false", 1, true), "Expected wireless = false after a wireless-only save")
assert(files.read(apply_args) == "wireless=false aa_iface=wlan0 aa_channel=11\\n", "Wireless off runs the apply script: " .. tostring(files.read(apply_args)))
-- A single wireless key set keeps the other two
local w_set = w_svc.request("set", {{ key = "aa_channel", value = 6 }})
assert(w_set.settings.aa_channel == 6 and files.read(apply_args) == "wireless=false aa_iface=wlan0 aa_channel=6\\n", "Unexpected apply arguments: " .. tostring(files.read(apply_args)))
-- A refused wireless change reports the script's reason and changes nothing
local rf = assert(io.open(apply_script, "w"))
rf:write("#!/bin/sh\\nprintf 'ERROR: Target does not match the saved settings.\\\\n' >&2\\nexit 1\\n")
rf:close()
local ok_w, reason_w = pcall(w_svc.request, "save", {{ settings = {{ wireless = true }} }})
assert(not ok_w and reason_w == "Target does not match the saved settings.", "Unexpected failure: " .. tostring(reason_w))
assert(files.read(w_conf):find("wireless = false", 1, true), "Refused change keeps libpatch.conf")
'''
            r = subprocess.run([lua, '-e', lua_code], capture_output=True, text=True)
            assert r.returncode == 0, (r.returncode, r.stdout, r.stderr)
            checks += 1

        # Regional EU/JP zero-fuzz regression: ensure all three XML patches apply and
        # reverse cleanly with 0 fuzz on both EU and JP surrounding contexts, so
        # restoring 3-line default diff context (which breaks CMU BusyBox 1.19.2 on
        # JP) is caught immediately in both Ubuntu (GNU patch -F 0) and BusyBox.
        patch_ver = subprocess.run([SHELL, '-c', 'patch --version 2>&1 || true'], env=env, capture_output=True, text=True, timeout=limit(15)).stdout
        patch_fuzz_flag = '-F 0' if 'GNU' in patch_ver else ''

        def assert_regional_patch_roundtrip(patch_asset, variants, dpi='141', par='10670', wireless='false'):
            global checks
            probe_dir = base / ('regional-probe-' + str(checks))
            probe_dir.mkdir(parents=True)
            settings_f = probe_dir / 'settings.conf'
            libpatch_f = probe_dir / 'libpatch.conf'
            prepared_f = probe_dir / 'prepared.patch'
            write(settings_f, f'resolution_dpi={dpi}\nresolution_par={par}\n')
            write(libpatch_f, f'wireless = {wireless}\n')
            prep_cmd = (
                f'ROOT={shlex.quote(bp(usb))} HERE={shlex.quote(bp(folder))} '
            f'MZD_SETTINGS_FILE={shlex.quote(bp(settings_f))} MZD_AA_LIBPATCH={shlex.quote(bp(libpatch_f))} '
            f'. {shlex.quote(bp(usb / "lib/settings.sh"))} && '
            f'. {shlex.quote(bp(folder / "settings-patch.sh"))} && '
            f'mzd_bundle_patch {shlex.quote(bp(patch_asset))} {shlex.quote(bp(prepared_f))}'
            )
            r = subprocess.run([SHELL, '-c', prep_cmd], env=env, capture_output=True, text=True, timeout=limit(30))
            assert r.returncode == 0, (patch_asset.name, r.returncode, r.stdout, r.stderr)
            for region, content in variants.items():
                work = probe_dir / region
                work.mkdir()
                target_f = work / 'target.data'
                write(target_f, content)
                fwd = subprocess.run(
                    [SHELL, '-c', f'cd {shlex.quote(bp(work))} && patch -N {patch_fuzz_flag} -p0 -i {shlex.quote(bp(prepared_f))} < /dev/null'],
                    env=env, capture_output=True, text=True, timeout=limit(30),
                )
                assert fwd.returncode == 0, (patch_asset.name, region, dpi, par, wireless, fwd.stdout, fwd.stderr)
                patched = target_f.read_text(encoding='utf-8')
                assert patched != content, (patch_asset.name, region, 'patch made no change')
                rev = subprocess.run(
                    [SHELL, '-c', f'cd {shlex.quote(bp(work))} && patch -N -R {patch_fuzz_flag} -p0 -i {shlex.quote(bp(prepared_f))} < /dev/null'],
                    env=env, capture_output=True, text=True, timeout=limit(30),
                )
                assert rev.returncode == 0, (patch_asset.name, region, 'reverse failed', rev.stdout, rev.stderr)
                assert target_f.read_text(encoding='utf-8') == content, (patch_asset.name, region, 'roundtrip mismatch')
                checks += 1

        for aap_asset in [folder / 'assets/patches/aap_system_attributes.patch', folder / 'assets/patches/aap_system_attributes_UCP.patch']:
            aap_lines = fixture(aap_asset.read_text(encoding='utf-8')).splitlines(keepends=True)
            mp_end = aap_lines.index('            </media_playback>\n')
            assert mp_end >= 2
            aap_variants = {
                'EU': ''.join(aap_lines[:mp_end - 2] + ['            <media_playback>\n', '                <subscribe>FALSE</subscribe>\n'] + aap_lines[mp_end:]),
                'JP': ''.join(aap_lines[:mp_end - 2] + ['            <media_playback>\n', '                <subscribe>TRUE</subscribe>\n'] + aap_lines[mp_end:]),
            }
            for dpi, par in [('141', '10670'), ('122', '10871')]:
                assert_regional_patch_roundtrip(aap_asset, aap_variants, dpi=dpi, par=par)

        bds_asset = folder / 'assets/patches/BdsConfiguration.patch'
        bds_lines = fixture(bds_asset.read_text(encoding='utf-8')).splitlines(keepends=True)
        vdt_idx = next(i for i, line in enumerate(bds_lines) if 'serialPort id="14"' in line)
        assert vdt_idx >= 2
        bds_id11 = '       <serialPort id="11" name="Stitcher" noOfInstances="1" critical="false" enabled="true" uuidServer="B3093027F77A4C37860A6502360DDA76" uuidClient="B3093027F77A4C37860A6502360DDA76" writeDelay="3"/>\n'
        bds_id12 = '       <serialPort id="12" name="AHA Radio" noOfInstances="1" critical="false" enabled="true" uuidServer="143DD5D09C4811E090579CDF03414841" uuidClient="143DD5D09C4811E090579CDF03414841" writeDelay="3"/>\n'
        bds_id13_jp = '       <serialPort id="13" name="NaviBridge" noOfInstances="3" critical="false" enabled="true" uuidServer="DAE3E1931DE645CC96F40BA1070B55F8" uuidClient="DAE3E1931DE645CC96F40BA1070B55F8" writeDelay="3"/>\n'
        bds_variants = {
            'EU': ''.join(bds_lines[:vdt_idx - 2] + [bds_id11, bds_id12] + bds_lines[vdt_idx:]),
            'JP': ''.join(bds_lines[:vdt_idx - 2] + [bds_id11, bds_id12, bds_id13_jp] + bds_lines[vdt_idx:]),
        }
        for wireless in ['false', 'true']:
            assert_regional_patch_roundtrip(bds_asset, bds_variants, wireless=wireless)

        # start-aa-ap.sh bounds its persistent boot log once per start. The real script
        # runs up to its "no hostapd conf" exit; sleep is stubbed, so that is immediate.
        boot_dir = base / 'bootlog'
        boot_log = boot_dir / 'aaw-boot.log'
        boot_tmp = boot_dir / 'aaw-boot.log.tmp'
        stubs = base / 'bootlog-stubs'
        for name in ['sleep', 'pidof', 'sync', 'dmesg']:
            write(stubs / name, '#!/bin/sh\nexit %d\n' % (name == 'pidof'))

        def start_ap(content):
            global checks
            write(boot_log, content)
            r = subprocess.run([SHELL, '-c', 'PATH=%s:$PATH; export PATH; BOOTLOG=%s sh %s' % tuple(
                shlex.quote(bp(p)) for p in [stubs, boot_log, folder / 'assets/shims/start-aa-ap.sh'])],
                capture_output=True, text=True, encoding='utf-8')
            # The start goes on to its normal end whatever happened to the log.
            assert r.returncode == 0 and 'not present after 30s' in r.stdout, r.stdout + r.stderr
            text = boot_log.read_text(encoding='utf-8')
            assert text.endswith('result=no-ap-conf\n'), text[-300:]
            checks += 1
            return text

        def boot_lines(count):
            return ''.join('id=%08d stage=ap %s\n' % (i, 'x' * 77) for i in range(count))

        small = boot_lines(600)                        # 60 KB: under the limit
        write(boot_tmp, 'left by a power cut\n')
        assert start_ap(small).startswith(small) and not boot_tmp.exists()
        big = boot_lines(700)                          # 70 KB: only the newest part stays
        kept = start_ap(big)
        assert kept.startswith(big[-32768:]) and len(kept) < 34000 and not boot_tmp.exists()
        # A failed or short write (full disk) or a failed rename keeps the whole old log.
        for name, body in [('tail', 'printf short'), ('tail', 'exit 1'), ('mv', 'exit 1')]:
            write(stubs / name, '#!/bin/sh\n' + body + '\n')
            assert start_ap(big).startswith(big) and not boot_tmp.exists(), (name, body)
            (stubs / name).unlink()

    assert asked == set(ALL_SECTIONS), 'Listed sections without code: %s' % sorted(set(ALL_SECTIONS) - asked)
    print('ANDROID_AUTO_PASSED:', checks, 'real package checks (' + ', '.join(SECTIONS) + '); shims, XML patch hook, user settings defaults and asset overrides, saved uninstall.')
