"""Synthetic transactions, asset checks, rollback, and widescreen coexistence for boot-animation."""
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
SOURCE = ROOT / 'usb/tweaks/boot-animation'
WIDESCREEN_SOURCE = ROOT / 'usb/tweaks/widescreen'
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


# Static checks on manifest.conf, managed-paths.tsv, assets/animations.tsv, and IVF payloads
manifest_raw = (SOURCE / 'manifest.conf').read_text(encoding='utf-8')
manifest_fields = dict(line.split('=', 1) for line in manifest_raw.splitlines() if '=' in line and not line.startswith('#'))
assert manifest_fields['id'] == 'boot-animation'
assert manifest_fields['type'] == 'files'
assert manifest_fields['group'] == 'interface'
assert manifest_fields['firmware'] == '74.00.324 74.00.333'
assert manifest_fields['target'] == '/jci/resources/TranLogo.ivf'
assert manifest_fields['oem_backup_md5'] == 'f65c203f3ca52d8fcc03ad14aa040051'
assert manifest_fields['lock_group'] == 'jci-resources'
assert manifest_fields['reboot_required'] == 'true'
assert manifest_fields['conflicts'] == 'widescreen'
assert manifest_fields['reset_entrypoint'] == 'reset.sh'

managed_lines = (SOURCE / 'managed-paths.tsv').read_text(encoding='utf-8').splitlines()
assert managed_lines == [
    'patch\t/jci/resources/TranLogo.ivf',
    'patch\t/jci/resources/TranLogoEnd.ivf',
], managed_lines

expected_oem_hashes = {
    'TranLogo.ivf': 'f65c203f3ca52d8fcc03ad14aa040051',
    'TranLogoEnd.ivf': '3b316356e4722f6900ba4398ed706a02',
}
anim_table_lines = (SOURCE / 'assets/animations.tsv').read_text(encoding='utf-8').splitlines()
assert len(anim_table_lines) == 2, anim_table_lines
seen_anims = {}
for row in anim_table_lines:
    name, oem_hash, rel_asset = row.split('\t')
    assert name in expected_oem_hashes
    assert oem_hash == expected_oem_hashes[name]
    assert rel_asset == f'animations/{name}'
    raw = (SOURCE / 'assets' / rel_asset).read_bytes()
    assert len(raw) > 32
    assert md5(raw) != oem_hash, f'{name} asset must differ from stock OEM file'
    magic, _ver, _hdr, codec, width, height = struct.unpack('<4sHH4sHH', raw[:16])
    assert magic == b'DKIF' and codec == b'VP80' and (width, height) == (800, 480), (
        name,
        magic,
        codec,
        width,
        height,
    )
    seen_anims[name] = raw
assert set(seen_anims) == set(expected_oem_hashes)

# Widescreen's resources lock must be the lock the shared reader derives from
# boot-animation's lock_group, computed from the unmodified library source.
ws_run_text = (WIDESCREEN_SOURCE / 'run.sh').read_text(encoding='utf-8')
lock_template = re.search(r'^\s*LOCK="(/tmp/[^"$]*\$LOCK_GROUP[^"]*)"', (ROOT / 'usb/lib/manifest.sh').read_text(encoding='utf-8'), re.M)
assert lock_template, 'Shared lock path template not found in usb/lib/manifest.sh'
derived_lock = lock_template[1].replace('$LOCK_GROUP', manifest_fields['lock_group'])
ws_lock = re.search(r'^RESOURCES_LOCK=(\S+)$', ws_run_text, re.M)
assert ws_lock and ws_lock[1] == derived_lock, (ws_lock and ws_lock[1], derived_lock)

# Symmetric conflict.
ws_manifest = dict(
    line.split('=', 1) for line in (WIDESCREEN_SOURCE / 'manifest.conf').read_text(encoding='utf-8').splitlines() if '=' in line
)
assert ws_manifest['conflicts'] == 'boot-animation'

with tempfile.TemporaryDirectory(prefix='cmu-boot-animation-') as directory:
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
    worker = usb / 'tweaks/boot-animation'
    ws_worker = usb / 'tweaks/widescreen'
    shutil.copytree(SOURCE, worker)
    shutil.copytree(WIDESCREEN_SOURCE, ws_worker)
    shutil.copytree(ROOT / 'usb/tweaks/restore-originals', usb / 'tweaks/restore-originals')

    gui_css_dir = internal / 'jci/gui/common/css'
    font_base_dir = internal / 'jci/fonts'
    font_dir = internal / 'jci/fonts/CHN'
    resources_dir = internal / 'jci/resources'
    gui_css_dir.mkdir(parents=True)
    font_dir.mkdir(parents=True)
    resources_dir.mkdir(parents=True)
    index_target = internal / 'jci/gui/index.html'

    all_ws_anims = ['newLoopLogo.ivf', 'LoopLogo.ivf', 'ExitLogo.ivf', 'TranLogo.ivf', 'TranLogoEnd.ivf', 'Mazda.png']
    stock_anims = {
        name: f'synthetic stock {name} resource\n'.encode('utf-8')
        for name in all_ws_anims
    }
    for name, raw in stock_anims.items():
        (resources_dir / name).write_bytes(raw)

    write(
        worker / 'assets/animations.tsv',
        ''.join(f'{name}\t{md5(stock_anims[name])}\tanimations/{name}\n' for name in expected_oem_hashes),
    )
    write(
        ws_worker / 'assets/animations.tsv',
        ''.join(f'{name}\t{md5(stock_anims[name])}\tanimations/{name}\n' for name in all_ws_anims),
    )

    # Reconstruct stock index.html matching widescreen gui-index.patch hunks
    patch_text = (WIDESCREEN_SOURCE / 'assets/gui-index.patch').read_text(encoding='utf-8')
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
    stock_index = ''.join(lines)
    write(index_target, stock_index)

    write(
        worker / 'managed-paths.tsv',
        (SOURCE / 'managed-paths.tsv').read_text(encoding='utf-8').replace('/jci/resources', bp(resources_dir)),
    )
    write(
        worker / 'manifest.conf',
        (worker / 'manifest.conf')
        .read_text(encoding='utf-8')
        .replace('/jci/resources/TranLogo.ivf', bp(resources_dir / 'TranLogo.ivf'))
        .replace('f65c203f3ca52d8fcc03ad14aa040051', md5(stock_anims['TranLogo.ivf'])),
    )

    ws_managed = (
        (WIDESCREEN_SOURCE / 'managed-paths.tsv')
        .read_text(encoding='utf-8')
        .replace('/jci/gui/index.html', bp(index_target))
        .replace('/jci/gui/common/css', bp(gui_css_dir))
        .replace('/jci/fonts/CHN', bp(font_dir))
        .replace('/jci/fonts', bp(font_base_dir))
        .replace('/jci/resources', bp(resources_dir))
    )
    write(ws_worker / 'managed-paths.tsv', ws_managed)
    write(
        ws_worker / 'manifest.conf',
        (ws_worker / 'manifest.conf')
        .read_text(encoding='utf-8')
        .replace('/jci/gui/index.html', bp(index_target))
        .replace('0ad187b787e242953a9a7612f55bfcfb', md5(stock_index.encode('utf-8'))),
    )

    rp = usb / 'tweaks/restore-originals/manifest.conf'
    write(rp, rp.read_text(encoding='utf-8').replace('target=/jci', 'target=' + bp(internal / 'jci')))

    version = b / 'version'
    mounts = b / 'mounts'
    gpio = b / 'gpio'
    locks = b / 'locks'
    locks.mkdir()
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
        '/tmp/mzd-jci-resources-tweak.lock': bp(locks / 'jci-resources.lock'),
        '/tmp/mnt/data_persist': bp(persist),
        '/proc/mounts': bp(mounts),
        '/jci/version.ini': bp(version),
        '/tmp/mzd-packages.lock': bp(b / 'packages.lock'),
        '/tmp/mzd-restore-originals.lock': bp(b / 'restore.lock'),
        '/tmp/mzd-$LOCK_GROUP-tweak.lock': bp(locks) + '/$LOCK_GROUP.lock',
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

    def call(tweak_id, action, code=0, direct=False):
        target_worker = usb / 'tweaks' / tweak_id / 'run.sh'
        args = [bp(target_worker), action] if direct else [bp(usb / 'installer.sh'), 'action', tweak_id, action]
        env = dict(os.environ)
        if direct:
            env['MZD_WORKER_DIRECT'] = '1'
        res = subprocess.run([SHELL, *args], capture_output=True, text=True, env=env)
        assert res.returncode == code, f'{tweak_id} {action} exited {res.returncode}: {res.stderr}'
        return res

    def resources_snapshot():
        return {p.name: p.read_bytes() for p in resources_dir.iterdir() if p.is_file()}

    # 0. Both workers honor the one shared /jci/resources lock (path derived by the real fixture rewrite).
    shared_lock = locks / 'jci-resources.lock'
    shared_lock.mkdir()
    before = resources_snapshot()
    for tweak_id in ['boot-animation', 'widescreen']:
        res = call(tweak_id, 'status', code=1, direct=True)
        assert res.stdout == '' and 'busy' in res.stderr, (tweak_id, res.stderr)
        call(tweak_id, 'install', code=1, direct=True)
    assert resources_snapshot() == before
    assert index_target.read_text(encoding='utf-8') == stock_index
    shared_lock.rmdir()

    # 1. Install and uninstall boot-animation cleanly, touching ONLY TranLogo.ivf and TranLogoEnd.ivf.
    assert call('boot-animation', 'status', direct=True).stdout.strip() == 'uninstalled'
    (resources_dir / 'TranLogo.ivf').chmod(0o640)
    call('boot-animation', 'install')
    assert call('boot-animation', 'status', direct=True).stdout.strip() == 'installed'
    for name in expected_oem_hashes:
        assert (resources_dir / name).read_bytes() == seen_anims[name]
        assert (resources_dir / f'{name}.org').read_bytes() == stock_anims[name]
    for untouched in ('newLoopLogo.ivf', 'LoopLogo.ivf', 'ExitLogo.ivf', 'Mazda.png'):
        assert (resources_dir / untouched).read_bytes() == stock_anims[untouched]
        assert not (resources_dir / f'{untouched}.org').exists()
    assert index_target.read_text(encoding='utf-8') == stock_index
    assert ((resources_dir / 'TranLogo.ivf').stat().st_mode & 0o777) == 0o640

    # 1b. The fresh install stays installed next to widescreen, which reports the conflict.
    ws_status = call('widescreen', 'status', direct=True)
    assert ws_status.stdout == 'unavailable\n', ws_status
    assert 'Conflicting or unresolved tweak: boot-animation.' in ws_status.stderr, ws_status.stderr
    assert call('boot-animation', 'status', direct=True).stdout == 'installed\n'

    # 2. While boot-animation is installed, installing widescreen is refused cleanly (managed and direct).
    res = call('widescreen', 'install', code=1)
    assert 'Conflicting saved installation: boot-animation' in res.stderr, res.stderr
    res = call('widescreen', 'install', code=1, direct=True)
    assert 'Conflicting or unresolved tweak: boot-animation.' in res.stderr, res.stderr
    assert index_target.read_text(encoding='utf-8') == stock_index
    assert not (gui_css_dir / 'widescreen.css').exists()
    for name in expected_oem_hashes:
        assert (resources_dir / name).read_bytes() == seen_anims[name]

    # 3. Restore Originals succeeds with boot-animation installed and widescreen uninstalled on the same USB.
    call('restore-originals', 'run')
    assert call('boot-animation', 'status', direct=True).stdout.strip() == 'uninstalled'
    assert call('widescreen', 'status', direct=True).stdout.strip() == 'uninstalled'
    for name in all_ws_anims:
        assert (resources_dir / name).read_bytes() == stock_anims[name]
        assert not (resources_dir / f'{name}.org').exists()

    # 4. Failure-injection rollback: fail before replacing the 2nd animation file; 1st must roll back.
    orig_run_sh = (worker / 'run.sh').read_text(encoding='utf-8')
    anim_record_line = 'printf \'%s\\n\' "${folder##*/}" >> "$MZD_REPORT/anim-changed" || return 1'
    assert anim_record_line in orig_run_sh
    injected = orig_run_sh.replace(
        anim_record_line,
        'if [ "${folder##*/}" -ge 2 ]; then false; else printf \'%s\\n\' "${folder##*/}" >> "$MZD_REPORT/anim-changed"; fi || return 1',
        1,
    )
    write(worker / 'run.sh', injected)
    call('boot-animation', 'install', code=1, direct=True)
    write(worker / 'run.sh', orig_run_sh)
    assert call('boot-animation', 'status', direct=True).stdout.strip() == 'uninstalled'
    for name in expected_oem_hashes:
        assert (resources_dir / name).read_bytes() == stock_anims[name]
    assert not list(internal.rglob('*.mzd-restore-*'))
    for name in expected_oem_hashes:
        assert not (resources_dir / f'{name}.org').exists(), 'Rollback must remove OEM backups created by the failed run'

    # 5. While widescreen is installed, installing boot-animation is refused via conflicts=widescreen,
    #    and Restore Originals still succeeds with boot-animation uninstalled on the same USB.
    call('widescreen', 'install')
    assert call('widescreen', 'status', direct=True).stdout.strip() == 'installed'
    ba_status = call('boot-animation', 'status', direct=True)
    assert ba_status.stdout == 'unavailable\n', ba_status
    assert 'Conflicting or unresolved tweak: widescreen.' in ba_status.stderr, ba_status.stderr
    res_conflict = call('boot-animation', 'install', code=1)
    assert 'Conflicting saved installation: widescreen' in res_conflict.stderr
    res_conflict = call('boot-animation', 'install', code=1, direct=True)
    assert 'Conflicting or unresolved tweak: widescreen.' in res_conflict.stderr
    for name in expected_oem_hashes:
        assert (resources_dir / name).read_bytes() == (WIDESCREEN_SOURCE / 'assets/animations' / name).read_bytes()
    call('restore-originals', 'run')
    assert call('widescreen', 'status', direct=True).stdout.strip() == 'uninstalled'
    assert call('boot-animation', 'status', direct=True).stdout.strip() == 'uninstalled'
    assert index_target.read_text(encoding='utf-8') == stock_index
    for name in all_ws_anims:
        assert (resources_dir / name).read_bytes() == stock_anims[name]
        assert not (resources_dir / f'{name}.org').exists()

print('BOOT_ANIMATION_PASSED')
