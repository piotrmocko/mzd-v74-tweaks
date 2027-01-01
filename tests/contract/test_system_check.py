"""installer.sh system-check: read-only startup findings and the install block, on synthetic CMU files."""
from pathlib import Path
import hashlib
import os
import shlex
import shutil
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[2]
SHELL = 'C:/Program Files/Git/bin/bash.exe' if os.name == 'nt' else '/bin/sh'


def bp(p):
    s = Path(p).resolve().as_posix()
    return '/' + s[0].lower() + s[2:] if len(s) > 1 and s[1] == ':' else s


def write(p, s):
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(s, encoding='utf-8', newline='\n')


def md5(s):
    return hashlib.md5(s.encode('utf-8')).hexdigest()


checks = 0
with tempfile.TemporaryDirectory(prefix='cmu-system-check-') as temporary:
    base = Path(temporary)
    usb, internal, persist, data, resources = (base / n for n in ['usb', 'internal', 'persist', 'data', 'resources'])
    version = base / 'version.ini'
    for d in [usb, internal, persist, data / 'integration', resources]:
        d.mkdir(parents=True, exist_ok=True)
    write(version, 'JCI_SW_VER="MAZ_CMU-150_74.00.324"\nJCI_SW_VER_PATCH="A"\nJCI_SW_FLAVOR="cmu150_EU_N"\n')
    jci = internal / 'jci'
    sm_conf, sm_wcp = jci / 'sm/sm.conf', jci / 'sm/sm_WCP.conf'
    main_menu = jci / 'gui/apps/system/controls/MainMenu/js/MainMenuCtrl.js'
    stage_wifi = jci / 'scripts/stage_wifi.sh'
    stock = {
        sm_conf: '<services>\n<service name="jciAAPA">\n<dependency value="other"/>\n</service>\n</services>\n',
        sm_wcp: '<services>\n<service name="jciAAPA">\n</service>\n</services>\n',
        main_menu: '// OEM MainMenuCtrl\n',
        stage_wifi: '#!/bin/sh\n# OEM stage_wifi\n',
    }

    shutil.copytree(ROOT / 'usb/lib', usb / 'lib')
    shutil.copytree(ROOT / 'usb/tweaks/ssh', usb / 'tweaks/ssh')
    shutil.copy(ROOT / 'usb/installer.sh', usb / 'installer.sh')
    # Only the fixture files are catalogued, with the fixtures' own OEM hashes (plus a regional 4-column entry).
    write(usb / 'tweaks/restore-system/assets/oem-catalog.tsv',
          '# firmware\ttarget\toem-md5\t[region]\n'
          + ''.join('74.00.324\t%s\t%s\n' % (bp(p), md5(t)) for p, t in stock.items())
          + '74.00.324\t%s\t%s\tJP\n' % (bp(sm_conf), md5('<services>\n<!-- JP OEM -->\n</services>\n')))
    replacements = {
        '/tmp/mnt/data_persist': bp(persist),
        '/tmp/mnt/data': bp(data),
        '/tmp/mnt/resources': bp(resources),
        '/jci/version.ini': bp(version),
        "'/jci/": "'" + bp(internal) + '/jci/',
        ' /jci/': ' ' + bp(internal) + '/jci/',
        '=/jci/': '=' + bp(internal) + '/jci/',
        ' /usr/bin/autostart': ' ' + bp(internal) + '/usr/bin/autostart',
    }
    for script in list((usb / 'lib').glob('*.sh')):
        text = script.read_text()
        for old, new in replacements.items():
            text = text.replace(old, new)
        write(script, text)
    # The AIO startup pattern stays literal; it matches text, not a path.
    assert "'websocketd\\|/jci/gui/apps/_'" in (usb / 'lib/system-check.sh').read_text()

    def reset():
        for d in [persist, data, resources, internal]:
            shutil.rmtree(d)
            d.mkdir()
        (data / 'integration').mkdir()
        for p, t in stock.items():
            write(p, t)

    def check(expect_rc=0):
        r = subprocess.run([SHELL, bp(usb / 'installer.sh'), 'system-check'], capture_output=True, text=True)
        assert r.returncode == expect_rc, (r.returncode, r.stdout, r.stderr)
        lines = r.stdout.split('\n')
        assert lines[-1] == '', r.stdout
        rows = [line.split('\t') for line in lines[:-1]]
        assert rows[0][0] == 'mode' and rows[1][0] == 'block_installs' and rows[2][0] == 'action', r.stdout
        assert len(rows[0]) == 2 and len(rows[1]) == 2 and len(rows[2]) == 3, r.stdout
        rest = rows[3:]
        if rest and rest[0][0] == 'firmware':
            assert len(rest[0]) == 2 and rest[0][1], r.stdout
            rest = rest[1:]
        findings = rest
        assert all(len(f) == 3 and f[0] == 'finding' for f in findings), r.stdout
        assert len(findings) <= 16
        return rows[0][1], rows[1][1], rows[2][1], rows[2][2], [(f[1], f[2]) for f in findings]

    def install(action='install'):
        args = [SHELL, bp(usb / 'installer.sh'), 'action', 'ssh', action] + (['9.9.9'] if action == 'update' else [])
        return subprocess.run(args, capture_output=True, text=True)

    def allows():
        # The guard alone, so a check that does not block never starts a real install.
        script = 'cd "$1" && . lib/defines.sh && . lib/manifest.sh && . lib/packages.sh && . lib/report.sh && . lib/system-check.sh && mzd_system_check_allows_install "$1"'
        return subprocess.run([SHELL, '-c', script, 'guard', bp(usb)], capture_output=True, text=True)

    def package(pid, state, rows):
        entry = persist / 'mzd-tweaks/installed' / pid
        write(entry / 'state.conf', 'format=1\nstate=%s\n' % state)
        write(entry / 'package/originals/records.tsv', ''.join('%d\t%s\t%s\t644:0:0:1\t1\n' % (i + 1, bp(t), h) for i, (t, h) in enumerate(rows)))
        return entry

    def old_resources():
        write(resources / 'mzd-tweaks/ssh/service.sh', '#!/bin/sh\n')

    # 1. Stock CMU, nothing installed (including a catalogued 4-column regional variant).
    reset()
    raw = subprocess.run([SHELL, bp(usb / 'installer.sh'), 'system-check'], capture_output=True, text=True)
    assert 'firmware\t74.00.324A EU N\n' in raw.stdout, raw.stdout
    assert check() == ('clean', 'false', 'none', '', []), check()
    write(sm_conf, '<services>\n<!-- JP OEM -->\n</services>\n')
    assert check() == ('clean', 'false', 'none', '', []), check()
    reset()
    r = subprocess.run([SHELL, bp(usb / 'installer.sh'), 'system-check', 'extra'], capture_output=True, text=True)
    assert r.returncode == 1 and 'no arguments' in r.stderr, r
    checks += 1

    # 2. Layout of an older MZD Tweaks version blocks installs and updates.
    for legacy in [resources / 'mzd-tweaks', data / 'integration/mzd-gui-runtime', data / 'integration/mzd-gui-registry.js']:
        reset()
        if legacy.suffix:
            write(legacy, '// old\n')
        elif legacy.parent == resources:
            old_resources()
        else:
            legacy.mkdir(parents=True)
        mode, block, action, guide, findings = check()
        assert (mode, block, action) == ('legacy_mzd', 'true', 'restore-system:tweaks'), (mode, block, action)
        assert 'Restore System with "All MZD Tweaks"' in guide, guide
        assert findings == [('legacy', 'Files of an older MZD Tweaks version: ' + bp(legacy))], findings
        for action_name in ['install', 'update']:
            r = install(action_name)
            assert r.returncode == 1 and r.stderr.startswith('Installing is blocked: Files of an older MZD Tweaks version'), (action_name, r.stdout, r.stderr)
        assert allows().returncode == 1
        checks += 1

    # 2b. Restore System removes legacy files only while the SM configs and boot scripts are
    # stock. Without a catalogued backup a rerun cannot help, so no Restore is suggested.
    legacy_finding = ('legacy', 'Files of an older MZD Tweaks version: ' + bp(resources / 'mzd-tweaks'))
    unmatched_finding = ('legacy', bp(sm_conf) + ' differs from catalogued stock and has no matching backup (possibly modified by another mod or an unrecognized regional variant).')
    reset()
    old_resources()
    write(sm_conf, '<services>\n<!-- unrecognized regional sm.conf -->\n</services>\n')
    mode, block, action, guide, findings = check()
    assert (mode, block, action) == ('legacy_mzd', 'true', 'none'), (mode, block, action, guide)
    assert 'Restore System cannot remove them' in guide and 'flash the stock firmware' in guide, guide
    assert findings[:2] == [legacy_finding, unmatched_finding], findings
    r = install()
    assert r.returncode == 1 and 'Installing is blocked: Files of an older MZD Tweaks version' in r.stderr, r.stderr
    # A non-catalogued or non-matching backup does not help either.
    write(Path(str(sm_conf) + '.orig'), '<services>\n<!-- not OEM -->\n</services>\n')
    assert check()[2:3] == ('none',), check()
    # Another installer's catalogued backup: only "Everything" restores it.
    write(Path(str(sm_conf) + '.orig'), stock[sm_conf])
    mode, block, action, guide, findings = check()
    assert (mode, block, action) == ('legacy_mzd', 'true', 'restore-system:all'), (mode, block, action)
    assert 'Everything, including other mods' in guide, guide
    assert legacy_finding in findings and unmatched_finding not in findings, findings
    # A catalogued .org backup helps "All MZD Tweaks" only where that scope looks for one:
    # here sm.conf loads no MZD Tweaks library and no saved installation patches it.
    write(Path(str(sm_conf) + '.org'), stock[sm_conf])
    assert check()[:3] == ('legacy_mzd', 'true', 'restore-system:all'), check()
    Path(str(sm_conf) + '.orig').unlink()
    assert check()[:3] == ('legacy_mzd', 'true', 'restore-system:all'), check()
    # With an MZD Tweaks library in sm.conf (or a saved installation patching it, or a
    # pending restore journal row) "All MZD Tweaks" restores the .org.
    mzd_shim = '<environ_var env_name="LD_PRELOAD" env_value="/data_persist/mzd-tweaks/shims/demo/libpatch-demo.so"/>'
    write(sm_conf, '<services>\n<!-- unrecognized regional sm.conf -->\n%s\n</services>\n' % mzd_shim)
    mode, block, action, guide, findings = check()
    assert (mode, block, action) == ('legacy_mzd', 'true', 'restore-system:tweaks'), (mode, block, action)
    assert 'Restore System with "All MZD Tweaks"' in guide and unmatched_finding not in findings, (guide, findings)
    write(sm_conf, '<services>\n<!-- unrecognized regional sm.conf -->\n</services>\n')
    write(persist / 'mzd-tweaks/restore-pending.tsv', 'target\t%s\n' % bp(sm_conf))
    assert check()[:3] == ('legacy_mzd', 'true', 'restore-system:tweaks'), check()
    (persist / 'mzd-tweaks/restore-pending.tsv').unlink()
    write(persist / 'mzd-tweaks/installed/demo/paths.tsv', 'patch\t%s\n' % bp(sm_conf))
    assert check()[:3] == ('legacy_mzd', 'true', 'restore-system:tweaks'), check()
    # A missing gate file is not stock: without a backup nothing can restore it.
    reset()
    old_resources()
    sm_wcp.unlink()
    mode, block, action, guide, findings = check()
    assert (mode, block, action) == ('legacy_mzd', 'true', 'none'), (mode, block, action)
    assert ('legacy', bp(sm_wcp) + ' is missing and has no matching backup.') in findings, findings
    write(Path(str(sm_wcp) + '.org'), stock[sm_wcp])
    assert check()[:3] == ('legacy_mzd', 'true', 'restore-system:all'), check()
    reset()
    old_resources()
    write(sm_conf, '<services>\n<!-- JP OEM -->\n</services>\n')
    assert check()[:3] == ('legacy_mzd', 'true', 'restore-system:tweaks'), check()
    # .bak backups count only for the SM configs, as in Restore System.
    write(stage_wifi, stock[stage_wifi] + '# changed\n')
    write(Path(str(stage_wifi) + '.bak'), stock[stage_wifi])
    mode, block, action, guide, findings = check()
    assert action == 'none' and ('legacy', bp(stage_wifi) + unmatched_finding[1][len(bp(sm_conf)):]) in findings, (action, findings)
    checks += 1

    # 3. A saved GUI runtime below the level the USB needs (at least 6) suggests "Apps and menus only"
    # without blocking: other tweaks still install and a GUI install names what to uninstall.
    reset()
    provider_api = persist / 'mzd-tweaks/gui-provider/package/lib/gui-runtime/api.conf'
    write(provider_api, 'api=5\n')
    mode, block, action, guide, findings = check()
    assert (mode, block, action) == ('gui_update', 'false', 'restore-system:gui'), (mode, block, action)
    assert 'Installed MZD tweaks with an in-car app or menu are from an older version.' in guide, guide
    assert findings == [('gui_update', 'Installed MZD Tweaks use GUI API level 5; tweaks on this USB need level 6.')], findings
    write(provider_api, 'api=6\n')
    assert check()[:3] == ('clean', 'false', 'none'), check()
    write(usb / 'tweaks/future-gui/manifest.conf', 'id=future-gui\ntype=gui-extension\ngui_api=7\n')
    gui_entry = persist / 'mzd-tweaks/installed/old-game'
    write(gui_entry / 'package/tweaks/old-game/manifest.conf', 'id=old-game\nname=Old Game\ntype=gui-extension\ngui_api=6\n')
    write(gui_entry / 'package/lib/gui-runtime/api.conf', 'api=6\n')
    mode, block, action, guide, findings = check()
    assert (mode, block, action) == ('gui_update', 'false', 'restore-system:gui'), (mode, block, action)
    assert 'Restore System with "Apps and menus only"' in guide, guide
    assert findings == [('gui_update', 'Installed MZD Tweaks use GUI API level 6; tweaks on this USB need level 7.'),
                        ('gui_update', '- Old Game')], findings
    r = allows()
    assert r.returncode == 0 and not r.stderr, r
    shutil.rmtree(usb / 'tweaks/future-gui')
    checks += 1

    # 3b. A 2.0.0 GUI installation (GUI API 5): its provider owns the runtime and registry in
    # /data/integration and its saved uninstaller removes them, so "Apps and menus only" is
    # enough. Anything a saved API 5 installation does not own still needs "All MZD Tweaks".
    def api5_installation():
        reset()
        write(persist / 'mzd-tweaks/gui-provider/package/lib/gui-runtime/api.conf', 'api=5\n')
        receipt = persist / 'mzd-tweaks/installed/mzd-tweaks'
        write(receipt / 'package/tweaks/mzd-tweaks/manifest.conf', 'id=mzd-tweaks\nname=MZD Tweaks\ntype=gui-extension\n')
        write(receipt / 'package/lib/gui-runtime/api.conf', 'api=5\n')
        (data / 'integration/mzd-gui-modules/mzd-tweaks').mkdir(parents=True)
        (data / 'integration/mzd-gui-runtime').mkdir()
        write(data / 'integration/mzd-gui-registry.js', '// API 5 registry\n')
        return receipt
    receipt = api5_installation()
    mode, block, action, guide, findings = check()
    assert (mode, block, action) == ('gui_update', 'false', 'restore-system:gui'), (mode, block, action, findings)
    assert 'Restore System with "Apps and menus only"' in guide, guide
    assert findings == [('legacy', 'Files of an older MZD Tweaks version: ' + bp(data / 'integration' / name))
                        for name in ['mzd-gui-modules', 'mzd-gui-runtime', 'mzd-gui-registry.js']] + [
                        ('gui_update', 'Installed MZD Tweaks use GUI API level 5; tweaks on this USB need level 6.'),
                        ('gui_update', '- MZD Tweaks')], findings
    r = allows()
    assert r.returncode == 0 and not r.stderr, r
    # The old SSH/Touch folder, a module folder without a saved owner, no saved GUI
    # installation (orphaned provider), or a provider of the current layout: legacy.
    for leftover in ['resources', 'module', 'orphan', 'provider6']:
        receipt = api5_installation()
        if leftover == 'resources':
            old_resources()
        elif leftover == 'module':
            (data / 'integration/mzd-gui-modules/old-game').mkdir()
        elif leftover == 'orphan':
            shutil.rmtree(receipt)
        else:
            write(persist / 'mzd-tweaks/gui-provider/package/lib/gui-runtime/api.conf', 'api=6\n')
        mode, block, action, guide, findings = check()
        assert (mode, block, action) == ('legacy_mzd', 'true', 'restore-system:tweaks'), (leftover, mode, block, action)
        assert 'Restore System with "All MZD Tweaks"' in guide, guide
    checks += 1

    # 3c. SSH and Touch 1.0.0 (MZD Tweaks 2.0.0) keep their files in /tmp/mnt/resources/mzd-tweaks.
    # Files that intact saved installations registered are removed by Update, so they do not block.
    old = resources / 'mzd-tweaks'
    def saved_in_resources(pid, *names):
        entry = package(pid, 'installed', [])
        for file in ['tweaks/%s/run.sh' % pid, 'tweaks/%s/manifest.conf' % pid] + ['lib/%s.sh' % lib for lib in ['manifest', 'report', 'system', 'patch', 'status']]:
            write(entry / 'package' / file, 'id=%s\n' % pid)
        write(entry / 'package.files', '%s\tpackage/tweaks/%s/run.sh\n' % ('0' * 32, pid))
        for name in names:
            write(old / pid / name, name + '\n')
        write(entry / 'paths.tsv', ''.join('create\t%s\n' % bp(p) for p in [old / pid] + [old / pid / name for name in names]))
        return entry
    def both():
        reset()
        return saved_in_resources('ssh', 'service.sh', 'enabled'), saved_in_resources('touch-while-driving', 'original.txt')
    both()
    assert check() == ('clean', 'false', 'none', '', []), check()
    assert allows().returncode == 0
    # An empty folder left behind does not block either.
    for pid in ['ssh', 'touch-while-driving']:
        shutil.rmtree(old / pid)
        shutil.rmtree(persist / 'mzd-tweaks/installed' / pid)
        assert check() == ('clean', 'false', 'none', '', []), (pid, check())
    assert old.is_dir() and not list(old.iterdir())
    for damage in ['foreign file', 'foreign folder', 'hidden file', 'link', 'no owner', 'incomplete', 'missing file']:
        ssh, touch = both()
        if damage == 'foreign file':
            write(old / 'ssh/extra.sh', '#!/bin/sh\n')
        elif damage == 'foreign folder':
            (old / 'other').mkdir()
        elif damage == 'hidden file':
            write(old / '.hidden', '')
        elif damage == 'link':
            (old / 'ssh/enabled').unlink()
            (old / 'ssh/enabled').symlink_to('service.sh')
        elif damage == 'no owner':
            shutil.rmtree(touch)
        elif damage == 'incomplete':
            write(ssh / 'state.conf', 'format=1\nstate=failed\n')
        else:
            (old / 'ssh/enabled').unlink()
        assert check()[:3] == ('legacy_mzd', 'true', 'restore-system:tweaks'), (damage, check())
        assert ('legacy', 'Files of an older MZD Tweaks version: ' + bp(old)) in check()[4], (damage, check())
    # A reflash is still recognized.
    ssh, _touch = both()
    write(ssh / 'package/originals/records.tsv', '1\t%s\t%s\t644:0:0:1\t1\n' % (bp(stage_wifi), md5(stock[stage_wifi])))
    assert check()[:3] == ('post_reflash', 'true', 'restore-system:tweaks'), check()
    # Together with a 2.0.0 GUI installation only the GUI update is reported.
    api5_installation()
    saved_in_resources('ssh', 'service.sh')
    mode, block, action, guide, findings = check()
    assert (mode, block, action) == ('gui_update', 'false', 'restore-system:gui'), (mode, block, action, findings)
    assert not [f for f in findings if bp(old) in f[1]], findings
    write(old / 'other.txt', 'unknown\n')
    assert check()[:3] == ('legacy_mzd', 'true', 'restore-system:tweaks'), check()
    checks += 1

    # 4. Firmware flashed over an installed package: its patch target is the saved original again.
    reset()
    patched = stock[sm_conf].replace('<dependency value="other"/>', '<environ_var env_name="LD_PRELOAD" env_value="/data_persist/mzd-tweaks/shims/demo/libpatch-demo.so"/>')
    created = jci / 'demo/created.js'
    write(sm_conf, patched)
    write(created, '// created by demo\n')
    entry = package('demo', 'installed', [(sm_conf, md5(stock[sm_conf])), (created, '-')])
    assert check()[:3] == ('clean', 'false', 'none'), check()
    write(sm_conf, stock[sm_conf])
    mode, block, action, guide, findings = check()
    assert (mode, block, action) == ('post_reflash', 'true', 'restore-system:tweaks'), (mode, block, action)
    assert 'firmware was flashed over installed MZD Tweaks' in guide, guide
    assert findings == [('post_reflash', 'demo: %s is back to its state before installation.' % bp(sm_conf))], findings
    r = install()
    assert r.returncode == 1 and 'Installing is blocked: The Mazda firmware' in r.stderr, r.stderr
    # A created file that disappeared again counts too.
    write(sm_conf, patched)
    created.unlink()
    assert check()[4] == [('post_reflash', 'demo: %s is back to its state before installation.' % bp(created))], check()
    # Only an installed package is judged; an interrupted one is left to its own status.
    write(entry / 'state.conf', 'format=1\nstate=failed\n')
    assert check()[:3] == ('clean', 'false', 'none'), check()
    checks += 1

    # 5. MZD-AIO before the first MZD Tweak.
    reset()
    (jci / 'gui/apps/custom').mkdir(parents=True)
    write(stage_wifi, stock[stage_wifi] + '/jci/gui/apps/_androidauto/start.sh &\n')
    mode, block, action, guide, findings = check()
    assert (mode, block, action) == ('aio_installed', 'false', 'none'), (mode, block, action)
    assert 'Full Restore of the MZD-AIO desktop app, then run MZD Tweaks - Tools > Restore System with "Everything, including other mods", and then flash the stock firmware (recommended), before installing MZD Tweaks.' in guide, guide
    assert ('aio', 'MZD-AIO file: ' + bp(jci / 'gui/apps/custom')) in findings, findings
    assert ('aio', 'MZD-AIO starts from %s.' % bp(stage_wifi)) in findings, findings
    assert ('modified', bp(stage_wifi) + ' differs from catalogued stock (possibly modified or an unrecognized regional variant).') in findings, findings
    # Once an MZD Tweak is installed, its own checks handle other mods.
    package('demo', 'installed', [])
    assert check()[:3] == ('clean', 'false', 'none'), check()
    checks += 1

    # 6. Another mod's shim with a backup points to "Everything"; without a backup to its own uninstaller.
    reset()
    foreign = stock[sm_conf].replace('<dependency value="other"/>', '<environ_var env_name="LD_PRELOAD" env_value="/data_persist/oem-aa-mod/libpatch-blmjciaapa.so"/>')
    write(sm_conf, foreign)
    write(Path(str(sm_conf) + '.orig'), stock[sm_conf])
    mode, block, action, guide, findings = check()
    assert (mode, block, action) == ('upstream_or_modified', 'false', 'restore-system:all'), (mode, block, action)
    assert 'Other mods changed system files.' in guide and 'Everything, including other mods' in guide, guide
    assert findings == [('shim', 'sm.conf loads a library of another mod: /data_persist/oem-aa-mod/libpatch-blmjciaapa.so'),
                        ('modified', bp(sm_conf) + ' differs from catalogued stock (possibly modified or an unrecognized regional variant).')], findings
    r = allows()
    assert r.returncode == 0 and not r.stderr, r
    reset()
    write(main_menu, '// MainMenuCtrl changed by another mod\n')
    mode, block, action, guide, findings = check()
    assert (mode, block, action) == ('upstream_or_modified', 'false', 'none'), (mode, block, action)
    assert 'unrecognized regional variant' in guide and 'without a backup' in guide, guide
    assert findings == [('modified', bp(main_menu) + ' differs from catalogued stock (possibly modified or an unrecognized regional variant).')], findings
    # Without a readable firmware version the stock comparison is skipped, never guessed.
    version.unlink()
    raw = subprocess.run([SHELL, bp(usb / 'installer.sh'), 'system-check'], capture_output=True, text=True)
    assert 'firmware\t' not in raw.stdout, raw.stdout
    assert check()[:3] == ('clean', 'false', 'none'), check()
    write(version, 'JCI_SW_VER="MAZ_CMU-150_74.00.324"\nJCI_SW_VER_PATCH="A"\nJCI_SW_FLAVOR="cmu150_EU_N"\n')
    checks += 1

    # 6b. Updates of installed tweaks: only complete installations, a newer version and a supported firmware.
    reset()
    def versions(pid, have, new, firmware='any', state='installed'):
        entry = package(pid, state, [])
        write(entry / 'package/tweaks' / pid / 'manifest.conf', 'id=%s\nversion=%s\n' % (pid, have))
        write(usb / 'tweaks' / pid / 'manifest.conf', 'id=%s\nname=The %s\nversion=%s\nfirmware=%s\n' % (pid, pid, new, firmware))
    versions('same', '1.0.0', '1.0.0')
    versions('older', '1.10.0', '1.9.0')
    versions('other-firmware', '1.0.0', '1.1.0', '74.00.331 74.00.332')
    versions('incomplete', '1.0.0', '1.1.0', state='failed')
    package('not-on-usb', 'installed', [])
    assert check() == ('clean', 'false', 'none', '', []), check()
    versions('newer', '1.9.0', '1.10.0', '74.00.324 74.00.331')
    mode, block, action, guide, findings = check()
    assert (mode, block, action) == ('tweak_updates', 'false', 'update-all'), (mode, block, action)
    assert 'Tools > Update All Tweaks' in guide and 'Restore System' not in guide, guide
    assert findings == [('tweak_updates', '- The newer: 1.9.0 -> 1.10.0')], findings
    assert allows().returncode == 0
    # The list is cut at the 16 lines the launcher accepts, and says so.
    for n in range(10, 26):
        versions('many-%d' % n, '1.0.0', '1.1.0')
    findings = check()[4]
    assert len(findings) == 16 and findings[-1] == ('tweak_updates', '- and 2 more'), findings
    # What blocks installs comes first: Update All would be refused.
    write(data / 'integration/mzd-gui-registry.js', '// old\n')
    assert check()[:3] == ('legacy_mzd', 'true', 'restore-system:tweaks'), check()
    checks += 1

    # 7. The check never writes: the CMU trees are unchanged.
    reset()
    old_resources()
    write(sm_conf, foreign)
    def snapshot():
        return sorted((str(p), p.stat().st_mtime_ns, p.read_bytes() if p.is_file() else b'') for root in [internal, persist, data, resources] for p in root.rglob('*'))
    before = snapshot()
    check()
    assert snapshot() == before
    checks += 1

print('SYSTEM_CHECK_PASSED: %d isolated scenarios; clean, legacy layout, GUI API, tweak updates, post-reflash, MZD-AIO, other mods, install block and read-only.' % checks)
