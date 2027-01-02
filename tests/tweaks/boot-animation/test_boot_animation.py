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
assert manifest_fields['firmware'] == '74.00.324 74.00.331 74.00.332 74.00.333'
assert manifest_fields['target'] == '/jci/resources/TranLogo.ivf'
assert manifest_fields['oem_backup_md5'] == 'f65c203f3ca52d8fcc03ad14aa040051'
assert manifest_fields['lock_group'] == 'jci-resources'
assert manifest_fields['reboot_required'] == 'true'
assert manifest_fields['conflicts'] == ''
assert manifest_fields['reset_entrypoint'] == 'reset.sh'

expected_oem_hashes = {
    'newLoopLogo.ivf': 'e584358d54d53058c40c4044556f3a21',
    'LoopLogo.ivf': '8980b1c0c412bc4cf03ba57cc3b81829',
    'ExitLogo.ivf': 'ee557b5522d524ef97c722adc3dbd0b0',
    'TranLogo.ivf': 'f65c203f3ca52d8fcc03ad14aa040051',
    'TranLogoEnd.ivf': '3b316356e4722f6900ba4398ed706a02',
    'Mazda.png': '20988255e08f2f5ccfee29a50367eed3',
}
anim_rows = [row.split('\t') for row in (SOURCE / 'assets/animations.tsv').read_text(encoding='utf-8').splitlines()]
assert anim_rows == [[name, oem_hash] for name, oem_hash in expected_oem_hashes.items()], anim_rows

# Every collection: known animation names, valid IVF and PNG payloads and matching ownership rows.
assert manifest_fields['setting.collection.asset_dir'] == 'collections'
assert manifest_fields['setting.collection.default'] == 'fading-logo'
collections = {}
for collection in manifest_fields['setting.collection.options'].split():
    collections[collection] = {}
    # The worker reads *.ivf and *.png only, so a file such as TranLogo.IVF would be skipped silently.
    for path in sorted(p for p in (SOURCE / 'assets/collections' / collection).iterdir() if not p.name.startswith('.')):
        raw = path.read_bytes()
        assert path.name in expected_oem_hashes, path
        assert len(raw) > 32
        assert md5(raw) != expected_oem_hashes[path.name], f'{path} must differ from the stock file'
        if path.suffix == '.png':
            assert raw[:8] == b'\x89PNG\r\n\x1a\n' and struct.unpack('>II', raw[16:24]) == (800, 480), path
            collections[collection][path.name] = raw
            continue
        magic, _ver, _hdr, codec, width, height = struct.unpack('<4sHH4sHH', raw[:16])
        assert magic == b'DKIF' and codec == b'VP80' and (width, height) == (800, 480), (path, magic, codec, width, height)
        collections[collection][path.name] = raw
    assert collections[collection], 'Empty collection: ' + collection
managed_lines = (SOURCE / 'managed-paths.tsv').read_text(encoding='utf-8').splitlines()
assert sorted(managed_lines) == sorted(
    f'patch\t/jci/resources/{name}\tcollection={collection}' for collection, files in collections.items() for name in files
), managed_lines
seen_anims = collections['fading-logo']
assert set(seen_anims) == {'TranLogo.ivf', 'TranLogoEnd.ivf'}

assert set(collections['widescreen']) == set(expected_oem_hashes), 'The widescreen collection must scale every animation and the logo'

# Widescreen leaves the animations to this tweak, so both can be installed.
ws_manifest = dict(
    line.split('=', 1) for line in (WIDESCREEN_SOURCE / 'manifest.conf').read_text(encoding='utf-8').splitlines() if '=' in line
)
assert ws_manifest['conflicts'] == ''
assert '/jci/resources' not in (WIDESCREEN_SOURCE / 'managed-paths.tsv').read_text(encoding='utf-8')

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
    shutil.copytree(ROOT / 'usb/tweaks/restore-system', usb / 'tweaks/restore-system')

    gui_css_dir = internal / 'jci/gui/common/css'
    font_base_dir = internal / 'jci/fonts'
    font_dir = internal / 'jci/fonts/CHN'
    resources_dir = internal / 'jci/resources'
    gui_css_dir.mkdir(parents=True)
    font_dir.mkdir(parents=True)
    resources_dir.mkdir(parents=True)
    index_target = internal / 'jci/gui/index.html'

    all_anims = ['newLoopLogo.ivf', 'LoopLogo.ivf', 'ExitLogo.ivf', 'TranLogo.ivf', 'TranLogoEnd.ivf', 'Mazda.png']
    stock_anims = {
        name: f'synthetic stock {name} resource\n'.encode('utf-8')
        for name in all_anims
    }
    for name, raw in stock_anims.items():
        (resources_dir / name).write_bytes(raw)

    write(
        worker / 'assets/animations.tsv',
        ''.join(f'{name}\t{md5(stock_anims[name])}\n' for name in expected_oem_hashes),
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
    )
    write(ws_worker / 'managed-paths.tsv', ws_managed)
    write(
        ws_worker / 'manifest.conf',
        (ws_worker / 'manifest.conf')
        .read_text(encoding='utf-8')
        .replace('/jci/gui/index.html', bp(index_target))
        .replace('0ad187b787e242953a9a7612f55bfcfb', md5(stock_index.encode('utf-8'))),
    )

    rp = usb / 'tweaks/restore-system/manifest.conf'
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
        '/tmp/mzd-restore-system.lock': bp(b / 'restore.lock'),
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

    def call(tweak_id, action, code=0, direct=False, settings=()):
        target_worker = usb / 'tweaks' / tweak_id / 'run.sh'
        args = [bp(target_worker), action] if direct else [bp(usb / 'installer.sh'), 'action', tweak_id, action, *settings]
        env = dict(os.environ)
        if direct:
            env['MZD_WORKER_DIRECT'] = '1'
        res = subprocess.run([SHELL, *args], capture_output=True, text=True, env=env)
        assert res.returncode == code, f'{tweak_id} {action} exited {res.returncode}: {res.stderr}'
        return res

    def resources_snapshot():
        return {p.name: p.read_bytes() for p in resources_dir.iterdir() if p.is_file()}

    # 0. A busy /jci/resources lock blocks this tweak, but not Widescreen.
    shared_lock = locks / 'jci-resources.lock'
    shared_lock.mkdir()
    before = resources_snapshot()
    res = call('boot-animation', 'status', code=1, direct=True)
    assert res.stdout == '' and 'busy' in res.stderr, res.stderr
    call('boot-animation', 'install', code=1, direct=True)
    assert call('widescreen', 'status', direct=True).stdout == 'uninstalled\n'
    assert resources_snapshot() == before
    shared_lock.rmdir()

    # 1. Install and uninstall boot-animation cleanly, touching ONLY TranLogo.ivf and TranLogoEnd.ivf.
    assert call('boot-animation', 'status', direct=True).stdout.strip() == 'uninstalled'
    (resources_dir / 'TranLogo.ivf').chmod(0o640)
    call('boot-animation', 'install')
    assert call('boot-animation', 'status', direct=True).stdout.strip() == 'installed'
    for name in seen_anims:
        assert (resources_dir / name).read_bytes() == seen_anims[name]
        assert (resources_dir / f'{name}.org').read_bytes() == stock_anims[name]
    for untouched in ('newLoopLogo.ivf', 'LoopLogo.ivf', 'ExitLogo.ivf', 'Mazda.png'):
        assert (resources_dir / untouched).read_bytes() == stock_anims[untouched]
        assert not (resources_dir / f'{untouched}.org').exists()
    assert index_target.read_text(encoding='utf-8') == stock_index
    assert ((resources_dir / 'TranLogo.ivf').stat().st_mode & 0o777) == 0o640

    # 3. Restore System succeeds with boot-animation installed and widescreen uninstalled on the same USB.
    call('restore-system', 'run')
    assert call('boot-animation', 'status', direct=True).stdout.strip() == 'uninstalled'
    assert call('widescreen', 'status', direct=True).stdout.strip() == 'uninstalled'
    for name in all_anims:
        assert (resources_dir / name).read_bytes() == stock_anims[name]
        assert not (resources_dir / f'{name}.org').exists()

    # 3b. Restore System with another collection than the default: the saved package decides which files it
    #     owns, and a changed file is restored from its verified backup.
    other = worker / 'assets/collections/other'
    other.mkdir()
    for name in ['ExitLogo.ivf', 'LoopLogo.ivf', 'Mazda.png']:
        (other / name).write_bytes(b'other ' + name.encode())
    shipped_manifest = (worker / 'manifest.conf').read_text(encoding='utf-8')
    shipped_paths = (worker / 'managed-paths.tsv').read_text(encoding='utf-8')
    write(
        worker / 'manifest.conf',
        shipped_manifest.replace('options=fading-logo widescreen\n', 'options=fading-logo widescreen other\n').replace('labels=Fading Mazda logo|Widescreen displays\n', 'labels=Fading Mazda logo|Widescreen displays|Other\n'),
    )
    write(worker / 'managed-paths.tsv', shipped_paths + ''.join(f'patch\t{bp(resources_dir / p.name)}\tcollection=other\n' for p in other.iterdir()))
    call('boot-animation', 'install', settings=['collection=other'])
    assert (resources_dir / 'ExitLogo.ivf').read_bytes() == b'other ExitLogo.ivf'
    assert (resources_dir / 'TranLogo.ivf').read_bytes() == stock_anims['TranLogo.ivf']
    for name in ['LoopLogo.ivf', 'Mazda.png']:
        (resources_dir / name).write_bytes(b'changed after the installation')
    call('restore-system', 'run')
    for name in all_anims:
        assert (resources_dir / name).read_bytes() == stock_anims[name], name
        assert not (resources_dir / f'{name}.org').exists(), name
    assert not list(persist.rglob('boot-animation'))
    shutil.rmtree(other)
    write(worker / 'manifest.conf', shipped_manifest)
    write(worker / 'managed-paths.tsv', shipped_paths)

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
    for name in seen_anims:
        assert (resources_dir / name).read_bytes() == stock_anims[name]
    assert not list(internal.rglob('*.mzd-restore-*'))
    for name in seen_anims:
        assert not (resources_dir / f'{name}.org').exists(), 'Rollback must remove OEM backups created by the failed run'

    # 5. Widescreen and the widescreen collection work together, in both install and removal orders.
    def state(tweak_id):
        return call(tweak_id, 'status', direct=True).stdout.strip()

    def assert_scaled():
        for name in all_anims:
            assert (resources_dir / name).read_bytes() == collections['widescreen'][name], name
            assert (resources_dir / f'{name}.org').read_bytes() == stock_anims[name], name

    def assert_stock_animations():
        assert resources_snapshot() == stock_anims

    # A worker started from the USB drive reads the default collection; the saved package knows the selected one.
    def saved_state(tweak_id):
        entry = persist / 'mzd-tweaks/installed' / tweak_id / 'package'
        env = dict(os.environ, MZD_WORKER_DIRECT='1', MZD_SETTINGS_FILE=bp(entry / 'settings.conf'))
        if tweak_id == 'widescreen':
            del env['MZD_SETTINGS_FILE']
        res = subprocess.run([SHELL, bp(entry / 'tweaks' / tweak_id / 'run.sh'), 'status'], capture_output=True, text=True, env=env)
        assert res.returncode == 0, res.stderr
        return res.stdout.strip()

    scaled = ['collection=widescreen']
    for first, second in [('widescreen', 'boot-animation'), ('boot-animation', 'widescreen')]:
        for tweak_id in [first, second]:
            call(tweak_id, 'install', settings=scaled if tweak_id == 'boot-animation' else ())
        assert saved_state('widescreen') == saved_state('boot-animation') == 'installed'
        assert_scaled()
        call(first, 'uninstall')
        assert saved_state(second) == 'installed'
        call(second, 'uninstall')
        assert_stock_animations()
        assert index_target.read_text(encoding='utf-8') == stock_index

    # 5b. Restore System removes both.
    call('widescreen', 'install')
    call('boot-animation', 'install', settings=scaled)
    call('restore-system', 'run')
    assert state('widescreen') == state('boot-animation') == 'uninstalled'
    assert_stock_animations()
    assert index_target.read_text(encoding='utf-8') == stock_index

    # 6. An installed older version still declares the conflict. The other tweak is refused until it is updated.
    for old_id, new_id in [('boot-animation', 'widescreen'), ('widescreen', 'boot-animation')]:
        manifest_file = usb / 'tweaks' / old_id / 'manifest.conf'
        current = manifest_file.read_text(encoding='utf-8')
        older = re.sub(r'^version=.*$', 'version=1.0.0', current, flags=re.M).replace('conflicts=\n', f'conflicts={new_id}\n')
        assert older.count(f'conflicts={new_id}\n') == 1
        write(manifest_file, older)
        call(old_id, 'install')
        write(manifest_file, current)
        before = resources_snapshot(), index_target.read_bytes()
        res = call(new_id, 'install', code=1)
        assert re.search(r'Installed [A-Za-z ]+ 1\.0\.0 conflicts with this tweak\. Update or uninstall', res.stderr), res.stderr
        assert (resources_snapshot(), index_target.read_bytes()) == before
        assert not (persist / 'mzd-tweaks/installed' / new_id).exists()
        call(old_id, 'update')
        call(new_id, 'install')
        call(old_id, 'uninstall')
        call(new_id, 'uninstall')
        assert_stock_animations()

    # 7. Restore System finishes when neither tweak is installed and another mod changed or deleted their files.
    foreign_css = gui_css_dir / 'widescreen.css'
    foreign_css.write_bytes(b'css of another mod')
    (resources_dir / 'TranLogo.ivf').write_bytes(b'animation of another mod')
    (resources_dir / 'TranLogoEnd.ivf').unlink()
    call('restore-system', 'run')
    assert foreign_css.read_bytes() == b'css of another mod'
    assert (resources_dir / 'TranLogo.ivf').read_bytes() == b'animation of another mod'
    assert not (resources_dir / 'TranLogoEnd.ivf').exists()
    foreign_css.unlink()
    for name in ['TranLogo.ivf', 'TranLogoEnd.ivf']:
        (resources_dir / name).write_bytes(stock_anims[name])

    # 7b. An installed animation that was deleted comes back from its verified backup.
    call('boot-animation', 'install', settings=scaled)
    (resources_dir / 'ExitLogo.ivf').unlink()
    call('restore-system', 'run')
    assert_stock_animations()

print('BOOT_ANIMATION_PASSED')
