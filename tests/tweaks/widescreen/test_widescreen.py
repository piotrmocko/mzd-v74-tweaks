"""Synthetic transactions for the widescreen tweak; never reads or modifies a CMU target."""
from pathlib import Path
import hashlib
import os
import re
import shlex
import shutil
import struct
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[3]
SOURCE = ROOT / 'usb/tweaks/widescreen'
SHELL = 'C:/Program Files/Git/bin/bash.exe' if os.name == 'nt' else '/bin/sh'


def bp(p):
    s = Path(p).resolve().as_posix()
    return '/' + s[0].lower() + s[2:] if len(s) > 1 and s[1] == ':' else s


def write(p, s):
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(s, encoding='utf-8', newline='\n')
    p.chmod(0o755)


def md5(data):
    return hashlib.md5(data).hexdigest()


# Static CSS checks on assets/widescreen.css
css_text = (SOURCE / 'assets/widescreen.css').read_text(encoding='utf-8')
assert not re.search(r'var\(--', css_text), 'widescreen.css must not use CSS custom properties'
assert "font-family: 'Saira ExtraCondensed', \"Tipperary\", Arial, Helvetica, sans-serif !important;" in css_text, (
    'widescreen.css references Saira ExtraCondensed with CMU fallback fonts'
)
assert not re.search(r'font-weight:\s*[0-9]+', css_text), 'widescreen.css must not use numeric font-weight'
assert 'body.widescreen .MainMenuCtrl .mzd-coin > div' in css_text
assert '-o-transform: scaleX(0.67);' in css_text
assert '-o-transform: scaleX(0.63);' in css_text

# Verify main-menu scaling rules cover both MZD Tweaks and standalone OEM DOMs
# without targeting both parent coin containers and inner icon layers for scaleX(0.67).
css_no_comments = re.sub(r'/\*.*?\*/', '', css_text, flags=re.S)
scale_match = re.search(r'([^{}]+)\{\s*-o-transform:\s*scaleX\(0\.67\);', css_no_comments)
assert scale_match, 'missing scaleX(0.67) rule'
scale_selectors = [s.strip() for s in scale_match.group(1).split(',')]
for expected_sel in (
    'body.widescreen .MainMenuCtrl .mzd-coin > div',
    'body.widescreen .MainMenuCtrl .mzd-coin-highlight',
    'body.widescreen .MainMenuCtrl .MainMenuCtrlAppDiv > div',
    'body.widescreen .MainMenuCtrl .MainMenuCtrlEntDiv > div',
    'body.widescreen .MainMenuCtrl .MainMenuCtrlComDiv > div',
    'body.widescreen .MainMenuCtrl .MainMenuCtrlNavDiv > div',
    'body.widescreen .MainMenuCtrl .MainMenuCtrlSetDiv > div',
    'body.widescreen .MainMenuCtrl .MainMenuCtrlAppHighlight',
    'body.widescreen .MainMenuCtrl .MainMenuCtrlEntHighlight',
    'body.widescreen .MainMenuCtrl .MainMenuCtrlComHighlight',
    'body.widescreen .MainMenuCtrl .MainMenuCtrlNavHighlight',
    'body.widescreen .MainMenuCtrl .MainMenuCtrlSetHighlight',
):
    assert expected_sel in scale_selectors, f'missing scaleX(0.67) selector: {expected_sel}'
for parent_sel in (
    'body.widescreen .MainMenuCtrl .mzd-coin',
    'body.widescreen .MainMenuCtrl .MainMenuCtrlAppDiv',
    'body.widescreen .MainMenuCtrl .MainMenuCtrlEntDiv',
    'body.widescreen .MainMenuCtrl .MainMenuCtrlComDiv',
    'body.widescreen .MainMenuCtrl .MainMenuCtrlNavDiv',
    'body.widescreen .MainMenuCtrl .MainMenuCtrlSetDiv',
):
    assert parent_sel not in scale_selectors, f'parent coin container must not be scaled: {parent_sel}'

assert (
    'body.widescreen:not(.mzd-layout-flat):not(.mzd-coins-80):not(.mzd-coins-60):not(.mzd-main-menu-custom) '
    '.MainMenuCtrl .MainMenuCtrlAppDiv:not(.MainMenuCtrlCoinFocus)'
) in css_text
assert (
    'body.widescreen:not(.mzd-layout-flat):not(.mzd-coins-80):not(.mzd-coins-60):not(.mzd-main-menu-custom) '
    '.MainMenuCtrl .MainMenuCtrlSetDiv:not(.MainMenuCtrlCoinFocus)'
) in css_text
for cls in (
    'body.widescreen .StatusBarCtrlRemoteUIBtn_En',
    'body.widescreen .WinkStyle5Image1',
    'body.widescreen .List2Ctrl .ListItem .image1',
    'body.widescreen .List2CtrlTitle .image1',
    'body.widescreen .carplayList2Ctrl .ListItem .image1',
    'body.widescreen .carplayList2Ctrl .ListItem .image2',
    'body.widescreen .carplayList2Ctrl .ListItem .image3',
    'body.widescreen .carplayList2CtrlTitle .image1',
    'body.widescreen .carplayList2CtrlActiveArea',
    'body.widescreen .netmgmtList2Ctrl .ListItem .image1',
    'body.widescreen .netmgmtList2Ctrl .ListItem .image2',
    'body.widescreen .netmgmtList2Ctrl .ListItem .image3',
    'body.widescreen .netmgmtList2CtrlTitle .image1',
    'body.widescreen .netmgmtList2CtrlActiveArea',
    'body.widescreen .ClockSettings2CtrlHoursTensDigitFrame',
    'body.widescreen .ClockSettings2CtrlHoursOnesDigitFrame',
    'body.widescreen .ClockSettings2CtrlMinutesTensDigitFrame',
    'body.widescreen .ClockSettings2CtrlMinutesOnesDigitFrame',
):
    assert cls in css_text, f'missing {cls}'
scale63_match = re.search(r'([^{}]+)\{\s*-o-transform:\s*scaleX\(0\.63\);', css_no_comments)
assert scale63_match, 'missing scaleX(0.63) rule'
scale63_selectors = [s.strip() for s in scale63_match.group(1).split(',')]
assert 'body.widescreen .WinkStyle5Image1' in scale63_selectors, (
    'missing scaleX(0.63) selector: body.widescreen .WinkStyle5Image1'
)
assert 'text-align: center !important;' in css_text

unscale_match = re.search(
    r'body\.widescreen \.List2CtrlTitle \.image1\[style\*="apps/syssettings/images/SettingsTestImage\.png"\]\s*\{([^}]*)\}',
    css_no_comments,
)
assert unscale_match, 'missing SettingsTestImage.png unscaled override rule'
assert '-o-transform: none;' in unscale_match.group(1)
assert 'transform: none;' in unscale_match.group(1)

# Static patch checks on assets/gui-index.patch
patch_text = (SOURCE / 'assets/gui-index.patch').read_text(encoding='utf-8')
assert patch_text.startswith('--- target.data\n+++ target.data\n'), 'gui-index.patch must use --- target.data / +++ target.data headers'
assert '<link rel="stylesheet" href="common/css/widescreen.css" /> <!-- MZD Tweaks -->' in patch_text
assert '<body class="widescreen"> <!-- MZD Tweaks -->' in patch_text

# Static checks on managed-paths.tsv, assets/animations.tsv, and pre-scaled binary assets
managed_lines = (SOURCE / 'managed-paths.tsv').read_text(encoding='utf-8').splitlines()
expected_managed = [
    'patch\t/jci/gui/index.html',
    'patch\t/jci/resources/newLoopLogo.ivf',
    'patch\t/jci/resources/LoopLogo.ivf',
    'patch\t/jci/resources/ExitLogo.ivf',
    'patch\t/jci/resources/TranLogo.ivf',
    'patch\t/jci/resources/TranLogoEnd.ivf',
    'patch\t/jci/resources/Mazda.png',
    'create\t/jci/gui/common/css/widescreen.css',
    'create\t/jci/fonts/SairaExtraCondensed-Regular.ttf',
    'create\t/jci/fonts/SairaExtraCondensed-Medium.ttf',
    'create\t/jci/fonts/CHN/SairaExtraCondensed-Regular.ttf',
    'create\t/jci/fonts/CHN/SairaExtraCondensed-Medium.ttf',
    'patch\t/jci/sm/sm.conf',
    'patch\t/jci/sm/sm_WCP.conf',
    'shim\t/tmp/mnt/data_persist/mzd-tweaks/shims/widescreen/lvds-handshake-fix.so',
    'create\t/tmp/mnt/data_persist/mzd-tweaks/shims/widescreen',
]
assert managed_lines == expected_managed, managed_lines

expected_oem_hashes = {
    'newLoopLogo.ivf': 'e584358d54d53058c40c4044556f3a21',
    'LoopLogo.ivf': '8980b1c0c412bc4cf03ba57cc3b81829',
    'ExitLogo.ivf': 'ee557b5522d524ef97c722adc3dbd0b0',
    'TranLogo.ivf': 'f65c203f3ca52d8fcc03ad14aa040051',
    'TranLogoEnd.ivf': '3b316356e4722f6900ba4398ed706a02',
    'Mazda.png': '20988255e08f2f5ccfee29a50367eed3',
}
anim_table_lines = (SOURCE / 'assets/animations.tsv').read_text(encoding='utf-8').splitlines()
assert len(anim_table_lines) == 6, anim_table_lines
seen_anims = {}
for row in anim_table_lines:
    name, oem_hash, rel_asset = row.split('\t')
    assert name in expected_oem_hashes
    assert oem_hash == expected_oem_hashes[name]
    assert rel_asset == f'animations/{name}'
    raw = (SOURCE / 'assets' / rel_asset).read_bytes()
    assert len(raw) > 32
    assert md5(raw) != oem_hash, f'{name} asset must differ from stock OEM file'
    if name.endswith('.ivf'):
        magic, _ver, _hdr, codec, width, height = struct.unpack('<4sHH4sHH', raw[:16])
        assert magic == b'DKIF' and codec == b'VP80' and (width, height) == (800, 480), (
            name,
            magic,
            codec,
            width,
            height,
        )
    else:
        assert raw[:8] == b'\x89PNG\r\n\x1a\n' and raw[12:16] == b'IHDR'
        width, height = struct.unpack('>II', raw[16:24])
        assert (width, height) == (800, 480), (name, width, height)
    seen_anims[name] = raw
assert set(seen_anims) == set(expected_oem_hashes)

with tempfile.TemporaryDirectory(prefix='cmu-widescreen-') as directory:
    b = Path(directory)
    usb = b / 'usb'
    internal = b / 'internal'
    persist = b / 'persist'
    bins = b / 'bin'
    for p in (usb, internal, persist, bins):
        p.mkdir()
    shutil.copytree(ROOT / 'usb/lib', usb / 'lib')
    shutil.copyfile(ROOT / 'usb/installer.sh', usb / 'installer.sh')
    shutil.copyfile(ROOT / 'usb/VERSION', usb / 'VERSION')
    worker = usb / 'tweaks/widescreen'
    shutil.copytree(SOURCE, worker)
    shutil.copytree(ROOT / 'usb/tweaks/restore-originals', usb / 'tweaks/restore-originals')

    gui_css_dir = internal / 'jci/gui/common/css'
    font_base_dir = internal / 'jci/fonts'
    font_dir = internal / 'jci/fonts/CHN'
    resources_dir = internal / 'jci/resources'
    gui_css_dir.mkdir(parents=True)
    font_dir.mkdir(parents=True)
    resources_dir.mkdir(parents=True)
    target = internal / 'jci/gui/index.html'

    stock_anims = {
        name: f'synthetic stock {name} resource\n'.encode('utf-8')
        for name in expected_oem_hashes
    }
    for name, raw in stock_anims.items():
        (resources_dir / name).write_bytes(raw)
    write(
        worker / 'assets/animations.tsv',
        ''.join(f'{name}\t{md5(stock_anims[name])}\tanimations/{name}\n' for name in expected_oem_hashes),
    )

    # Reconstruct stock index.html matching gui-index.patch hunks
    lines = []
    started = False
    for line in patch_text.splitlines(keepends=True):
        if line.startswith('@@ '):
            line_no = int(re.match(r'@@ -(\d+)', line)[1])
            while len(lines) < line_no - 1:
                lines.append(f'<!-- synthetic line {len(lines) + 1} -->\n')
            started = True
        elif started and line[:1] in (' ', '-'):
            lines.append(line[1:])
    stock = ''.join(lines)
    write(target, stock)

    sm_conf = internal / 'jci/sm/sm.conf'
    sm_wcp_conf = internal / 'jci/sm/sm_WCP.conf'
    system_mod = internal / 'jci/system/svcjciblmsystem.so'
    client_mod = internal / 'jci/lib/libjcilvds_client.so'
    stock_sm = (
        '<services>\n'
        '    <service type="jci_service" name="system_mazda_my14" path="/jci/system/svcjciblmsystem.so">\n'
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

    managed = (SOURCE / 'managed-paths.tsv').read_text(encoding='utf-8')
    managed = managed.replace('/jci/gui/index.html', bp(target))
    managed = managed.replace('/jci/gui/common/css', bp(gui_css_dir))
    managed = managed.replace('/jci/fonts/CHN', bp(font_dir))
    managed = managed.replace('/jci/fonts', bp(font_base_dir))
    managed = managed.replace('/jci/resources', bp(resources_dir))
    managed = managed.replace('/jci/sm/sm.conf', bp(sm_conf))
    managed = managed.replace('/jci/sm/sm_WCP.conf', bp(sm_wcp_conf))
    managed = managed.replace('/tmp/mnt/data_persist', bp(persist))
    write(worker / 'managed-paths.tsv', managed)

    manifest = (worker / 'manifest.conf').read_text(encoding='utf-8')
    manifest = manifest.replace('/jci/gui/index.html', bp(target))
    manifest = manifest.replace('0ad187b787e242953a9a7612f55bfcfb', md5(stock.encode('utf-8')))
    write(worker / 'manifest.conf', manifest)

    rp = usb / 'tweaks/restore-originals/manifest.conf'
    write(rp, rp.read_text(encoding='utf-8').replace('target=/jci', 'target=' + bp(internal / 'jci')))

    version = b / 'version'
    mounts = b / 'mounts'
    gpio = b / 'gpio'
    write(version, 'JCI_SW_VER="MAZ_CMU-150_74.00.324"\n')
    write(gpio, '0\n')
    write(
        mounts,
        f'mock {bp(usb)} vfat rw 0 0\n'
        f'/dev/root {bp(internal)} relfs ro 0 0\n'
        f'/dev/mmcblk0p1 {bp(persist)} relfs rw 0 0\n',
    )

    replacements = {
        '/jci/gui/common/css': bp(gui_css_dir),
        '/jci/fonts/CHN': bp(font_dir),
        '/jci/fonts': bp(font_base_dir),
        '/jci/resources': bp(resources_dir),
        '/tmp/mzd-widescreen-resources.lock': bp(b / 'resources.lock'),
        '/tmp/mzd-sm-config-tweak.lock': bp(b / 'sm-config.lock'),
        '/jci/sm/sm.conf': bp(sm_conf),
        '/jci/sm/sm_WCP.conf': bp(sm_wcp_conf),
        '74d9fc389b74fb01d0cfc2615a82c782': sm_md5,
        '030e918f5d6edcd62d196ee37b86fe99': sm_md5,
        '/jci/system/svcjciblmsystem.so': bp(system_mod),
        '99e69bc2ce43e73be2f6001d9eec6a83': system_md5,
        '/jci/lib/libjcilvds_client.so': bp(client_mod),
        '3e8fbfa2870ce3f54ff26cb2934ba0b6': client_md5,
        '/tmp/mnt/data_persist': bp(persist),
        '/proc/mounts': bp(mounts),
        '/jci/version.ini': bp(version),
        '/tmp/mzd-packages.lock': bp(b / 'packages.lock'),
        '/tmp/mzd-restore-originals.lock': bp(b / 'restore.lock'),
        '/tmp/mzd-$LOCK_GROUP-tweak.lock': bp(b / 'target.lock'),
        '/sys/class/gpio/Watchdog\\ Disable/value': shlex.quote(bp(gpio)),
        'MZD_SHIM_ROOT=/': 'MZD_SHIM_ROOT=' + bp(internal),
        "EXPORT_SOURCE='/jci'": 'EXPORT_SOURCE=' + bp(internal / 'jci'),
    }
    for p in usb.rglob('*.sh'):
        s = p.read_text(encoding='utf-8')
        for a, v in replacements.items():
            s = s.replace(a, v)
        s = s.replace('/tmp/mnt/sd[a-z][0-9]*|/mnt/sd[a-z][0-9]*', shlex.quote(bp(usb)))
        s = s.replace('#!/bin/sh\n', '#!/bin/sh\nPATH=' + shlex.quote(bp(bins) + ':/usr/bin:/bin') + '\nexport PATH\n', 1)
        write(p, s)

    write(bins / 'sync', '#!/bin/sh\nexit 0\n')
    write(bins / 'mount', '#!/bin/sh\nexit 0\n')
    write(
        bins / 'df',
        '#!/bin/sh\nprintf "Filesystem 1024-blocks Used Available Capacity Mounted\\nmock 1000000 1 999999 1%% persist\\n"\n',
    )

    def call(action, code=0, direct=False):
        args = [bp(worker / 'run.sh'), action] if direct else [bp(usb / 'installer.sh'), 'action', 'widescreen', action]
        env = dict(os.environ)
        if direct:
            env['MZD_WORKER_DIRECT'] = '1'
        res = subprocess.run([SHELL, *args], capture_output=True, text=True, env=env)
        assert res.returncode == code, f'{action} exited {res.returncode}: {res.stderr}'
        return res

    # 1. Initial status is uninstalled
    assert call('status', direct=True).stdout.strip() == 'uninstalled'

    # 2. Install patches index.html, creates .org backups, installs CSS + fonts, and replaces animations
    (resources_dir / 'Mazda.png').chmod(0o640)
    call('install')
    assert call('status', direct=True).stdout.strip() == 'installed'
    patched = target.read_text(encoding='utf-8')
    assert '<link rel="stylesheet" href="common/css/widescreen.css" /> <!-- MZD Tweaks -->' in patched
    assert '<body class="widescreen"> <!-- MZD Tweaks -->' in patched
    assert (internal / 'jci/gui/index.html.org').read_text(encoding='utf-8') == stock
    assert (gui_css_dir / 'widescreen.css').read_bytes() == (SOURCE / 'assets/widescreen.css').read_bytes()
    assert (font_base_dir / 'SairaExtraCondensed-Regular.ttf').read_bytes() == (
        SOURCE / 'assets/fonts/SairaExtraCondensed-Regular.ttf'
    ).read_bytes()
    assert (font_base_dir / 'SairaExtraCondensed-Medium.ttf').read_bytes() == (
        SOURCE / 'assets/fonts/SairaExtraCondensed-Medium.ttf'
    ).read_bytes()
    assert (font_dir / 'SairaExtraCondensed-Regular.ttf').read_bytes() == (
        SOURCE / 'assets/fonts/SairaExtraCondensed-Regular.ttf'
    ).read_bytes()
    assert (font_dir / 'SairaExtraCondensed-Medium.ttf').read_bytes() == (
        SOURCE / 'assets/fonts/SairaExtraCondensed-Medium.ttf'
    ).read_bytes()
    for name in expected_oem_hashes:
        assert (resources_dir / name).read_bytes() == seen_anims[name]
        assert (resources_dir / f'{name}.org').read_bytes() == stock_anims[name]
    assert ((resources_dir / 'Mazda.png').stat().st_mode & 0o777) == 0o640

    # 3. Uninstall restores index.html + animations and removes CSS + fonts + .org
    call('uninstall')
    assert call('status', direct=True).stdout.strip() == 'uninstalled'
    assert target.read_text(encoding='utf-8') == stock
    assert not (internal / 'jci/gui/index.html.org').exists()
    for name in expected_oem_hashes:
        assert (resources_dir / name).read_bytes() == stock_anims[name]
        assert not (resources_dir / f'{name}.org').exists()
    assert ((resources_dir / 'Mazda.png').stat().st_mode & 0o777) == 0o640
    assert not (gui_css_dir / 'widescreen.css').exists()
    assert not (font_base_dir / 'SairaExtraCondensed-Regular.ttf').exists()
    assert not (font_base_dir / 'SairaExtraCondensed-Medium.ttf').exists()
    assert not (font_dir / 'SairaExtraCondensed-Regular.ttf').exists()
    assert not (font_dir / 'SairaExtraCondensed-Medium.ttf').exists()
    assert not list(internal.rglob('*.mzd-restore-*'))

    # 4. Foreign file at target font path reports unavailable and refuses install
    foreign_font = font_dir / 'SairaExtraCondensed-Regular.ttf'
    foreign_font.write_bytes(b'foreign font bytes')
    res_unavail = call('status', direct=True)
    assert res_unavail.stdout.strip() == 'unavailable'
    assert res_unavail.stderr.strip() != ''
    call('install', code=1)
    assert foreign_font.read_bytes() == b'foreign font bytes'
    foreign_font.unlink()

    # 5. Partial state (CSS installed without index.html patch) reports broken
    (gui_css_dir / 'widescreen.css').write_bytes((SOURCE / 'assets/widescreen.css').read_bytes())
    res_broken = call('status', direct=True)
    assert res_broken.stdout.strip() == 'broken'
    assert res_broken.stderr.strip() != ''
    (gui_css_dir / 'widescreen.css').unlink()

    # 6. Failure-injection checks for rollback bookkeeping (install & uninstall)
    orig_run_sh = (worker / 'run.sh').read_text(encoding='utf-8')

    # 6a. Install: fail recording the 2nd file before creating it; 1st file must be rolled back.
    install_record_line = 'printf \'%s\\n\' "$target" >> "$MZD_REPORT/created" || mzd_fail \'Cannot record created file.\''
    assert install_record_line in orig_run_sh
    injected_install = orig_run_sh.replace(
        install_record_line,
        'if [ "$(wc -l < "$MZD_REPORT/created")" -ge 1 ]; then false; else printf \'%s\\n\' "$target" >> "$MZD_REPORT/created"; fi || mzd_fail \'Cannot record created file.\'',
        1,
    )
    write(worker / 'run.sh', injected_install)
    call('install', code=1, direct=True)
    assert call('status', direct=True).stdout.strip() == 'uninstalled'
    assert target.read_text(encoding='utf-8') == stock
    assert not (gui_css_dir / 'widescreen.css').exists()
    assert not (font_base_dir / 'SairaExtraCondensed-Regular.ttf').exists()
    assert not (font_base_dir / 'SairaExtraCondensed-Medium.ttf').exists()
    assert not (font_dir / 'SairaExtraCondensed-Regular.ttf').exists()
    assert not (font_dir / 'SairaExtraCondensed-Medium.ttf').exists()
    assert not list(internal.rglob('*.mzd-restore-*'))

    # Restore clean run.sh and install normally.
    write(worker / 'run.sh', orig_run_sh)
    call('install')
    assert call('status', direct=True).stdout.strip() == 'installed'

    # 6a-2. Install failure during animation replacement rolls back CSS, fonts, index.html, and earlier animations.
    anim_record_line = 'printf \'%s\\n\' "${folder##*/}" >> "$MZD_REPORT/anim-changed" || return 1'
    assert anim_record_line in orig_run_sh
    call('uninstall')
    injected_anim_install = orig_run_sh.replace(
        anim_record_line,
        'if [ "${folder##*/}" -ge 3 ]; then false; else printf \'%s\\n\' "${folder##*/}" >> "$MZD_REPORT/anim-changed"; fi || return 1',
        1,
    )
    write(worker / 'run.sh', injected_anim_install)
    call('install', code=1, direct=True)
    write(worker / 'run.sh', orig_run_sh)
    assert call('status', direct=True).stdout.strip() == 'uninstalled'
    assert target.read_text(encoding='utf-8') == stock
    for name in expected_oem_hashes:
        assert (resources_dir / name).read_bytes() == stock_anims[name]
    assert not (gui_css_dir / 'widescreen.css').exists()
    assert not list(internal.rglob('*.mzd-restore-*'))

    call('install')
    assert call('status', direct=True).stdout.strip() == 'installed'

    # 6b. Uninstall: fail recording the 2nd file before deleting it; 1st file must be restored and 2nd untouched.
    uninstall_record_line = 'printf \'%s\\t%s\\n\' "$target" "$backup" >> "$MZD_REPORT/removed" || mzd_fail \'Cannot record removed file.\''
    assert uninstall_record_line in orig_run_sh
    injected_uninstall = orig_run_sh.replace(
        uninstall_record_line,
        'if [ "$n" -ge 2 ]; then false; else printf \'%s\\t%s\\n\' "$target" "$backup" >> "$MZD_REPORT/removed"; fi || mzd_fail \'Cannot record removed file.\'',
        1,
    )
    write(worker / 'run.sh', injected_uninstall)
    call('uninstall', code=1, direct=True)
    write(worker / 'run.sh', orig_run_sh)
    assert call('status', direct=True).stdout.strip() == 'installed'
    assert target.read_text(encoding='utf-8') == patched
    assert (gui_css_dir / 'widescreen.css').read_bytes() == (SOURCE / 'assets/widescreen.css').read_bytes()
    assert (font_base_dir / 'SairaExtraCondensed-Regular.ttf').read_bytes() == (
        SOURCE / 'assets/fonts/SairaExtraCondensed-Regular.ttf'
    ).read_bytes()
    assert (font_base_dir / 'SairaExtraCondensed-Medium.ttf').read_bytes() == (
        SOURCE / 'assets/fonts/SairaExtraCondensed-Medium.ttf'
    ).read_bytes()
    assert (font_dir / 'SairaExtraCondensed-Regular.ttf').read_bytes() == (
        SOURCE / 'assets/fonts/SairaExtraCondensed-Regular.ttf'
    ).read_bytes()
    assert (font_dir / 'SairaExtraCondensed-Medium.ttf').read_bytes() == (
        SOURCE / 'assets/fonts/SairaExtraCondensed-Medium.ttf'
    ).read_bytes()
    assert not list(internal.rglob('*.mzd-restore-*'))

    # 7. Test reset.sh hook (check / prepare / finish) and end-to-end restore-originals
    reset_env = dict(os.environ)
    reset_env['ACTION'] = 'run'
    reset_env['MZD_SYSTEM'] = bp(b / 'reset_sys')
    reset_env['MZD_RESET_DIR'] = bp(b / 'reset_dir')
    (b / 'reset_sys').mkdir(exist_ok=True)
    (b / 'reset_dir').mkdir(exist_ok=True)
    for phase in ('check', 'prepare'):
        r = subprocess.run([SHELL, bp(worker / 'reset.sh'), phase], capture_output=True, text=True, env=reset_env)
        assert r.returncode == 0, f'reset.sh {phase} failed: {r.stderr}'
    assert (b / 'reset_dir/animations.tsv').read_text(encoding='utf-8') == (worker / 'assets/animations.tsv').read_text(encoding='utf-8')
    r = subprocess.run([SHELL, bp(worker / 'reset.sh'), 'finish'], capture_output=True, text=True, env=reset_env)
    assert r.returncode == 1, 'reset.sh finish must refuse while animation resources are modified'
    for name in expected_oem_hashes:
        (resources_dir / name).write_bytes(stock_anims[name])
    r = subprocess.run([SHELL, bp(worker / 'reset.sh'), 'finish'], capture_output=True, text=True, env=reset_env)
    assert r.returncode == 0, f'reset.sh finish failed: {r.stderr}'
    assert not (gui_css_dir / 'widescreen.css').exists()
    assert not (font_base_dir / 'SairaExtraCondensed-Regular.ttf').exists()
    assert not (font_base_dir / 'SairaExtraCondensed-Medium.ttf').exists()
    assert not (font_dir / 'SairaExtraCondensed-Regular.ttf').exists()
    assert not (font_dir / 'SairaExtraCondensed-Medium.ttf').exists()

    # Reset synthetic root before restore-originals & remount tests.
    write(target, stock)
    (internal / 'jci/gui/index.html.org').unlink(missing_ok=True)
    for name in expected_oem_hashes:
        (resources_dir / name).write_bytes(stock_anims[name])
        (resources_dir / f'{name}.org').unlink(missing_ok=True)
    shutil.rmtree(persist / 'mzd-tweaks/installed/widescreen', ignore_errors=True)

    call('install')
    assert call('status', direct=True).stdout.strip() == 'installed'
    res_restore = subprocess.run(
        [SHELL, bp(usb / 'installer.sh'), 'action', 'restore-originals', 'run'],
        capture_output=True,
        text=True,
        env=dict(os.environ),
    )
    assert res_restore.returncode == 0, f'restore-originals failed: {res_restore.stderr}'
    assert call('status', direct=True).stdout.strip() == 'uninstalled'
    assert target.read_text(encoding='utf-8') == stock
    assert not (internal / 'jci/gui/index.html.org').exists()
    for name in expected_oem_hashes:
        assert (resources_dir / name).read_bytes() == stock_anims[name]
        assert not (resources_dir / f'{name}.org').exists()
    assert not (gui_css_dir / 'widescreen.css').exists()

    # 7b. Restore originals also cleans up the optional LVDS handshake fix shim.
    res_install_shim = subprocess.run(
        [SHELL, bp(usb / 'installer.sh'), 'action', 'widescreen', 'install', 'lvds_handshake_fix=true'],
        env=dict(os.environ), capture_output=True, text=True, timeout=60,
    )
    assert res_install_shim.returncode == 0, res_install_shim.stderr
    shim_deploy = persist / 'mzd-tweaks/shims/widescreen/lvds-handshake-fix.so'
    assert shim_deploy.is_file()
    assert 'lvds-handshake-fix.so' in sm_conf.read_text(encoding='utf-8')
    res_restore_shim = subprocess.run(
        [SHELL, bp(usb / 'installer.sh'), 'action', 'restore-originals', 'run'],
        env=dict(os.environ), capture_output=True, text=True, timeout=60,
    )
    assert res_restore_shim.returncode == 0, f'restore-originals with shim failed: {res_restore_shim.stderr}'
    assert not shim_deploy.exists()
    assert sm_conf.read_text(encoding='utf-8') == stock_sm
    assert sm_wcp_conf.read_text(encoding='utf-8') == stock_sm
    assert not (internal / 'jci/sm/sm.conf.org').exists()
    assert not (internal / 'jci/sm/sm_WCP.conf.org').exists()

    # 8. Busy ro,remount on internal root after committed uninstall (e.g. Opera holding unlinked fonts)
    # must succeed so package cleanup removes .org backups; other remount errors or
    # busy remount on install must still fail with exit 2.
    write(target, stock)
    (internal / 'jci/gui/index.html.org').unlink(missing_ok=True)
    for name in expected_oem_hashes:
        (resources_dir / name).write_bytes(stock_anims[name])
        (resources_dir / f'{name}.org').unlink(missing_ok=True)
    shutil.rmtree(persist / 'mzd-tweaks/installed/widescreen', ignore_errors=True)
    write(
        bins / 'mount',
        '''#!/bin/sh
if [ "$2" = ro,remount ] && [ "$3" = "''' + bp(internal) + '''" ]; then
    if [ -f "''' + bp(b / 'busy-remount') + '''" ]; then
        echo "mount: mounting /dev/ffx01p1 on / failed: Device or resource busy" >&2
        exit 255
    fi
    if [ -f "''' + bp(b / 'fail-remount') + '''" ]; then
        echo "mount: mounting /dev/ffx01p1 on / failed: I/O error" >&2
        exit 1
    fi
fi
awk -v p="$3" -v mode="$2" '{$4=($2==p?(mode=="rw,remount"?"rw":"ro"):$4);print}' "''' + bp(mounts) + '''" > "''' + bp(mounts) + '''.next" && mv "''' + bp(mounts) + '''.next" "''' + bp(mounts) + '''"
''',
    )
    call('install')
    (b / 'fail-remount').write_text('yes', encoding='utf-8')
    call('uninstall', code=2)
    (b / 'fail-remount').unlink()
    (b / 'busy-remount').write_text('yes', encoding='utf-8')
    call('uninstall')
    assert call('status', direct=True).stdout.strip() == 'uninstalled'
    assert target.read_text(encoding='utf-8') == stock
    assert not (internal / 'jci/gui/index.html.org').exists()
    write(
        mounts,
        f'mock {bp(usb)} vfat rw 0 0\n'
        f'/dev/root {bp(internal)} relfs ro 0 0\n'
        f'/dev/mmcblk0p1 {bp(persist)} relfs rw 0 0\n',
    )
    call('install', code=2)

print('WIDESCREEN_PASSED')
