"""Check the actual shell and developer readers, including literal shell syntax."""
from pathlib import Path
import os
import shlex
import shutil
import subprocess
import sys
import tempfile
from limits import limit

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools'))
from manifest import parse

SHELL = 'C:/Program Files/Git/bin/bash.exe' if os.name == 'nt' else '/bin/sh'
def bp(path):
    s = Path(path).resolve().as_posix()
    return '/' + s[0].lower() + s[2:] if len(s) > 1 and s[1] == ':' else s

original = (ROOT / 'development/examples/patch/manifest.conf').read_text(encoding='utf-8')
# Attribution cases below supply their own field, independent of real credits.
original = ''.join(line for line in original.splitlines(keepends=True) if not line.startswith('contributors='))
checks = 0
with tempfile.TemporaryDirectory(prefix='cmu-manifest-') as temporary:
    base = Path(temporary); file = base / 'manifest.conf'; driver = base / 'read.sh'
    file = base / 'fixture/tweaks/patch-example/manifest.conf'
    file.parent.mkdir(parents=True)
    (base / 'fixture/lib').mkdir()
    shutil.copyfile(ROOT / 'usb/lib/configs.awk', base / 'fixture/lib/configs.awk')
    # Component bundle cases read the shared component reader and a component table.
    for name in ['components.sh', 'components.awk', 'config-map.awk']:
        shutil.copyfile(ROOT / 'usb/lib' / name, base / 'fixture/lib' / name)
    shutil.copyfile(ROOT / 'development/examples/bundle/components.tsv', file.parent / 'components.tsv')
    marker = base / 'must-not-exist'
    driver.write_text('. ' + shlex.quote(bp(ROOT / 'usb/lib/manifest.sh')) + '\n'
                      'mzd_manifest_load "$1" || exit 1\nprintf \'%s\\n\' "$NAME" "$DESCRIPTION" "$APP" "$ORIGINAL" "$LOCK"\n',
                      encoding='utf-8', newline='\n')
    literal = 'Literal = # "quote" \\path $(touch ' + shlex.quote(bp(marker)) + ') `touch ' + shlex.quote(bp(marker)) + '`'
    cases = [
        ('ordinary', original, True),
        ('contributors literal', original+'contributors=Original author; '+literal+'\n', True),
        ('contributors empty', original+'contributors=\n', True),
        ('contributors duplicate', original+'contributors=A\ncontributors=B\n', False),
        ('reset options', original+'confirmation=Reset all?\nrefresh_all=true\nreset_entrypoint=reset.sh\n', True),
        ('invalid refresh', original+'refresh_all=yes\n', False),
        ('invalid reset path', original+'reset_entrypoint=../run.sh\n', False),
        ('CRLF', original.replace('\n', '\r\n'), True),
        ('no final newline', original.rstrip('\n'), True),
        ('comments and blank lines', '# comment\n\n   \n' + original, True),
        ('literal values', original.replace('name=Patch Example', 'name=' + literal), True),
        ('duplicate', original + 'id=patch-example\n', False),
        ('duplicate dependency', original.replace('requires=\n', 'requires=ssh ssh\n'), False),
        ('unknown', original + 'PATH=/bad\n', False),
        ('missing', original.replace('id=patch-example\n', ''), False),
        ('no equals', original + 'invalid line\n', False),
        ('bad contract', original.replace('contract_version=1', 'contract_version=2'), False),
        ('bad ID', original.replace('id=patch-example', 'id=../escape'), False),
        ('bad firmware', original.replace('firmware=74.00.324', 'firmware=unknown'), False),
        ('any firmware', original.replace('firmware=74.00.324', 'firmware=any'), True),
        ('any with version firmware', original.replace('firmware=74.00.324', 'firmware=any 74.00.324'), False),
        ('multi firmware', original.replace('firmware=74.00.324', 'firmware=74.00.324 74.00.333'), True),
        ('duplicate firmware', original.replace('firmware=74.00.324', 'firmware=74.00.324 74.00.324'), False),
        ('empty firmware', original.replace('firmware=74.00.324', 'firmware='), False),
        ('leading space firmware', original.replace('firmware=74.00.324', 'firmware= 74.00.324'), False),
        ('trailing space firmware', original.replace('firmware=74.00.324', 'firmware=74.00.324 '), False),
        ('double space firmware', original.replace('firmware=74.00.324', 'firmware=74.00.324  74.00.333'), False),
        ('bad second firmware', original.replace('firmware=74.00.324', 'firmware=74.00.324 bad'), False),
        ('too many firmware versions', original.replace('firmware=74.00.324', 'firmware=' + ' '.join(f'74.00.{i}' for i in range(17))), False),
        ('bad actions', original.replace('actions=install uninstall status', 'actions=reboot'), False),
        ('bad boolean', original.replace('reboot_required=true', 'reboot_required=yes'), False),
        ('bad OEM hash', original.replace('oem_backup_md5=', 'oem_backup_md5=bad'), False),
        ('multi OEM hash', original.replace(
            'oem_backup_md5=e111883b9dcbeb6bb154521826fcacac',
            'oem_backup_md5=e111883b9dcbeb6bb154521826fcacac,057ed26c9aff007d2e3279ca4d8431e4',
        ), True),
        ('duplicate OEM hash', original.replace(
            'oem_backup_md5=e111883b9dcbeb6bb154521826fcacac',
            'oem_backup_md5=e111883b9dcbeb6bb154521826fcacac,e111883b9dcbeb6bb154521826fcacac',
        ), False),
        ('leading comma OEM hash', original.replace('oem_backup_md5=', 'oem_backup_md5=,'), False),
        ('trailing comma OEM hash', original.replace(
            'oem_backup_md5=e111883b9dcbeb6bb154521826fcacac',
            'oem_backup_md5=e111883b9dcbeb6bb154521826fcacac,',
        ), False),
        ('double comma OEM hash', original.replace(
            'oem_backup_md5=e111883b9dcbeb6bb154521826fcacac',
            'oem_backup_md5=e111883b9dcbeb6bb154521826fcacac,,057ed26c9aff007d2e3279ca4d8431e4',
        ), False),
        ('bad second OEM hash', original.replace(
            'oem_backup_md5=e111883b9dcbeb6bb154521826fcacac',
            'oem_backup_md5=e111883b9dcbeb6bb154521826fcacac,bad',
        ), False),
        ('too many OEM hashes', original.replace(
            'oem_backup_md5=e111883b9dcbeb6bb154521826fcacac',
            'oem_backup_md5=' + ','.join(f'{i:032x}' for i in range(17)),
        ), False),
        ('control character', original + '# tab\t\n', False),
        ('preflight true', original + 'preflight=true\n', True),
        ('preflight false', original + 'preflight=false\n', True),
        ('preflight invalid', original + 'preflight=yes\n', False),
    ]
    shim=(ROOT/'development/examples/shim/manifest.conf').read_text()
    cases += [('shim metadata',shim,True),
              ('partial shim',original+'shim_asset=assets/a.so\n',False),
              ('shim path traversal',shim.replace('shim_asset=assets/shim-example.so','shim_asset=assets/../bad.so'),False),
              ('wrong shim owner',shim.replace('/shims/shim-example/','/shims/other/'),False),
              ('bad shim service',shim.replace('shim_service=jciMMUI','shim_service=jciMMUI;reboot'),False),
              ('bad extra hash',shim.replace(':030e918f5d6edcd62d196ee37b86fe99',':bad'),False),
              ('duplicate shim target',shim.replace('shim_extra_targets=', 'shim_extra_targets=/jci/sm/sm.conf:74d9fc389b74fb01d0cfc2615a82c782 '),False)]
    bundle=''.join(line for line in (ROOT/'development/examples/bundle/manifest.conf').read_text().splitlines(keepends=True)
                   if not line.startswith(('settings=','setting.')))
    cases += [('components with sm-config lock',bundle,True),
              ('components with jci-gui lock',bundle.replace('lock_group=sm-config','lock_group=jci-gui'),True),
              ('components with another lock',bundle.replace('lock_group=sm-config','lock_group=List2Ctrl'),False),
              ('components without lock',bundle.replace('lock_group=sm-config\n',''),False),
              ('components with a target but no restart',bundle.replace('reboot_required=true','reboot_required=false'),False)]
    no_target=''.join(line for line in bundle.splitlines(keepends=True) if not line.startswith(('target=','oem_backup_md5=')))
    no_restart=no_target.replace('reboot_required=true','reboot_required=false')
    cases += [('components without a target',no_restart.replace('lock_group=sm-config','lock_group=jci-gui'),False),
              ('target without a fingerprint',no_target+'target=/jci/sm/sm.conf\n',False),
              ('fingerprint without a target',no_target+'oem_backup_md5=74d9fc389b74fb01d0cfc2615a82c782\n',False),
              ('no target and no components',no_target.replace('components=components.tsv\n',''),False)]
    gui=(ROOT/'development/examples/gui-extension/manifest.conf').read_text()
    cases += [('GUI extension',gui,True),
              ('GUI game container',gui.replace('gui_menu_path=','gui_menu_path=Games'),True),
              ('GUI API level 2',gui.replace('gui_api=6','gui_api=2'),True),
              ('GUI API level 12',gui.replace('gui_api=6','gui_api=12'),True),
              ('GUI API zero',gui.replace('gui_api=6','gui_api=0'),False),
              ('GUI API leading zero',gui.replace('gui_api=6','gui_api=01'),False),
              ('GUI API negative',gui.replace('gui_api=6','gui_api=-1'),False),
              ('GUI API decimal',gui.replace('gui_api=6','gui_api=1.0'),False),
              ('GUI API prefixed',gui.replace('gui_api=6','gui_api=v1'),False),
              ('GUI API empty',gui.replace('gui_api=6','gui_api='),False),
              ('nested menu path',gui.replace('gui_menu_path=','gui_menu_path=Tools/Examples'),True),
              ('empty path segment',gui.replace('gui_menu_path=','gui_menu_path=Tools//Examples'),False),
              ('path traversal',gui.replace('gui_menu_path=','gui_menu_path=Tools/../Examples'),False),
              ('leading path slash',gui.replace('gui_menu_path=','gui_menu_path=/Tools'),False),
              ('deep menu path',gui.replace('gui_menu_path=','gui_menu_path='+ '/'.join(['a']*9)),False),
              ('GUI traversal',gui.replace('assets/view.html','assets/../view.html'),False),
              ('reserved GUI ID',gui.replace('id=gui-example','id=games'),False),
              ('GUI missing reset',gui.replace('reset_entrypoint=reset.sh\n',''),False),
              ('GUI metadata on patch',original+'gui_api=1\n',False)]
    cases += [('translations',gui+'gui_translations=assets/i18n.js\n',True),
              ('empty translations',gui+'gui_translations=\n',False),
              ('translation traversal',gui+'gui_translations=assets/../i18n.js\n',False),
              ('translation wrong type',gui+'gui_translations=assets/i18n.lua\n',False),
              ('empty translations on patch',original+'gui_translations=\n',False),
              ('translations on patch',original+'gui_translations=assets/i18n.js\n',False),
              ('empty resident capability',gui+'gui_resident=\n',False),
              ('empty service capability',gui+'gui_resident=assets/resident.js\ngui_service=\n',False),
              ('resident capability',gui+'gui_resident=assets/resident.js\n',True),
              ('resident service',gui+'gui_resident=assets/resident.js\ngui_service=assets/service/entry.lua\n',True),
              ('service requires resident',gui+'gui_service=assets/service.lua\n',False),
              ('resident traversal',gui+'gui_resident=assets/../resident.js\n',False),
              ('resident wrong extension',gui+'gui_resident=assets/resident.lua\n',False),
              ('service wrong extension',gui+'gui_resident=assets/resident.js\ngui_service=assets/service.js\n',False),
              ('capability on patch',original+'gui_resident=assets/resident.js\n',False)]
    for config_path, valid in [
        ('/tmp/mnt/data_persist/log/', False),
        ('/tmp/mnt/data_persist/', False),
        ('/tmp/mnt/data_persist/mzd-tweaks/data/patch-example/', True),
        ('/tmp/mnt/data_persist/mzd-tweaks/gui-data/patch-example/nested/', True),
        ('/tmp/mnt/data_persist/mzd-tweaks/data/patch-example-other/', False),
    ]:
        cases.append(('config directory scope '+config_path, original+'config.state.path='+config_path+'\n', valid))
    for label, data, valid in cases:
        file.write_bytes(data.encode('utf-8'))
        try:
            parsed = parse(data); python_ok = True
        except ValueError:
            python_ok = False
        r = subprocess.run([SHELL, bp(driver), bp(file)], capture_output=True, text=True, timeout=limit(15))
        assert python_ok == valid and (r.returncode == 0) == valid, (label, python_ok, r.stdout, r.stderr)
        if valid:
            assert r.stdout.splitlines()[0] == parsed['name'], (label, r.stdout)
        else:
            assert not r.stdout and r.stderr.strip(), (label, r.stdout, r.stderr)
        assert not marker.exists(), 'Manifest content was executed.'
        checks += 1
    # Sequential manifest loading resets optional payload directory.
    manifest_a = base / 'custom.conf'; manifest_b = base / 'default.conf'
    manifest_a.write_text(original + 'payload_dir=/tmp/mnt/data_persist/custom-dir\n', encoding='utf-8')
    manifest_b.write_text(original, encoding='utf-8')
    seq_driver = base / 'seq.sh'
    seq_driver.write_text('. ' + shlex.quote(bp(ROOT / 'usb/lib/manifest.sh')) + '\n'
                          'mzd_manifest_load "$1" || exit 1\n[ "$PAYLOAD_DIR" = /tmp/mnt/data_persist/custom-dir ] || exit 1\n'
                          'mzd_manifest_load "$2" || exit 1\n[ -z "$PAYLOAD_DIR" ] || exit 1\n',
                          encoding='utf-8', newline='\n')
    r = subprocess.run([SHELL, bp(seq_driver), bp(manifest_a), bp(manifest_b)], capture_output=True, text=True, timeout=limit(15))
    assert r.returncode == 0, (r.stdout, r.stderr)
    checks += 1
    # Direct mzd_firmware_contains checks for any and explicit version lists.
    fw_driver = base / 'fw.sh'
    fw_driver.write_text(
        '. ' + shlex.quote(bp(ROOT / 'usb/lib/manifest.sh')) + '\n'
        'mzd_firmware_contains any 74.00.324 || exit 1\n'
        'mzd_firmware_contains any 59.00.502 || exit 1\n'
        '! mzd_firmware_contains any "" || exit 1\n'
        '! mzd_firmware_contains any "74.00.324 74.00.333" || exit 1\n'
        'mzd_firmware_contains "74.00.324 74.00.333" 74.00.333 || exit 1\n'
        '! mzd_firmware_contains "74.00.324 74.00.333" 74.00.999 || exit 1\n',
        encoding='utf-8', newline='\n',
    )
    r = subprocess.run([SHELL, bp(fw_driver)], capture_output=True, text=True, timeout=limit(15))
    assert r.returncode == 0, (r.stdout, r.stderr)
    checks += 1
    # Test the real installer adapter; it validates and forwards the same raw data.
    usb = base / 'usb'; (usb / 'lib').mkdir(parents=True)
    shutil.copyfile(ROOT / 'usb/installer.sh', usb / 'installer.sh')
    for name in ['defines.sh', 'manifest.sh', 'version.sh']:
        shutil.copyfile(ROOT / 'usb/lib' / name, usb / 'lib' / name)
    shutil.copyfile(ROOT / 'usb/VERSION', usb / 'VERSION')
    folder = usb / 'tweaks/patch-example'; folder.mkdir(parents=True)
    (folder / 'manifest.conf').write_text(original, encoding='utf-8', newline='\n')
    for args, expected in [(['list'], 'patch-example\n'), (['manifest', 'patch-example'], original)]:
        r = subprocess.run([SHELL, bp(usb / 'installer.sh')] + args, capture_output=True, text=True, timeout=limit(15))
        assert r.returncode == 0 and r.stdout == expected, (args, r.stdout, r.stderr)
        checks += 1
print('MANIFEST_DATA_PASSED:', checks, 'shell/developer/adapter checks; no evaluation or sidecars.')
