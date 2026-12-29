"""Component schema agreement; fixtures are data only, no native code is loaded."""
from pathlib import Path
import os
import shlex
import shutil
import subprocess
import sys
import tempfile
from limits import limit

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT/'tools'))
from manifest import read
SHELL = 'C:/Program Files/Git/bin/bash.exe' if os.name == 'nt' else '/bin/sh'

def bp(p):
    s=Path(p).resolve().as_posix()
    return '/'+s[0].lower()+s[2:] if len(s)>1 and s[1]==':' else s

checks=0
with tempfile.TemporaryDirectory(prefix='cmu-component-schema-') as temporary:
    folder=Path(temporary)/'bundle-example'
    shutil.copytree(ROOT/'development/examples/bundle', folder)
    original=(folder/'components.tsv').read_text()
    manifest=folder/'manifest.conf'
    def check(text, expected):
        global checks
        (folder/'components.tsv').write_text(text,encoding='utf-8',newline='')
        valid=True
        try: read(manifest)
        except ValueError: valid=False
        assert valid==expected,(text,valid)
        args=['awk','-v','id=bundle-example','-v','storage=/tmp/mnt/data_persist','-v','primary=/jci/sm/sm.conf','-v','original=74d9fc389b74fb01d0cfc2615a82c782','-v','mode=validate','-f',bp(ROOT/'usb/lib/components.awk'),bp(folder/'components.tsv')]
        r=subprocess.run([SHELL,'-c',' '.join(shlex.quote(a) for a in args)],capture_output=True,text=True,timeout=limit(15))
        assert (r.returncode==0)==expected,(r.stdout,r.stderr,text)
        checks+=1
    check(original,True)
    for text in [original+original, original.replace('assets/alpha.so','assets/../alpha.so'),original.replace('/alpha.so','/nested/alpha.so'),original.replace('jciMMUI','bad service'),original.replace('shim\t','unknown\t',1),original.replace('74d9fc389b74fb01d0cfc2615a82c782','bad'),original.replace('/shims/bundle-example/','/shims/foreign/'),original.replace('loader\t/jci/sm/sm.conf','loader\t/jci//sm/sm.conf'),original.replace('assets/alpha.so\tjciMMUI\t-','assets/alpha.so\tjciMMUI\t-\textra'),original.replace('assets/alpha.so\tjciMMUI\t-','assets/alpha.so\tjciMMUI\tbad_option')]:
        check(text,False)
    for bad_char in ['"', '\\', '<', '>', '&']:
        check(original + f'loader_env\tLD_LIBRARY_PATH=/jci/lib{bad_char}foo\t-\tjciMMUI\t-\n', False)
    check(original + 'loader_env\tLD_LIBRARY_PATH=/jci/lib:/usr/lib\t-\tjciMMUI\t-\n', True)
    check(original + 'loader_env\tFOO=bar\t-\tjciMMUI\t-\nloader_env\tFOO=baz\t-\tjciMMUI\t-\n', False)
    check(original + 'loader_env\tFOO=bar\t-\tjciMMUI\t-\nloader_env\tFOO=baz\t-\tjciCARPLAY\t-\n', True)
    for bad_name in ['', '1VAR', 'VAR-NAME', 'VAR.NAME', 'VAR NAME', '@VAR']:
        check(original + f'loader_env\t{bad_name}=val\t-\tjciMMUI\t-\n', False)
    check(original + 'loader_env\tNO_EQUALS\t-\tjciMMUI\t-\n', False)
    check(original + 'loader_env\tEMPTY=\t-\tjciMMUI\t-\n', False)
    check(original + 'loader_env\tVALID=1\tassets/foo\tjciMMUI\t-\n', False)
    check(original + 'loader_env\tVALID=1\t-\tjciMMUI\tno_reset\n', False)
    check(original + 'loader_env\tVALID=1\t-\tjciMMUI\t74d9fc389b74fb01d0cfc2615a82c782\n', False)
    check(original + 'loader_env\tVALID=1\t-\t-\t-\n', False)
    check(original + 'loader_env\tVALID=1\t-\tbad service\t-\n', False)
    check(original + 'loader_env\tVALID=a\rb\t-\tjciMMUI\t-\n', False)
    check(original + ''.join(f'loader_env\tVAR_{i}=val_{i}\t-\tjciMMUI\t-\n' for i in range(16)), True)
    check(original + ''.join(f'loader_env\tVAR_{i}=val_{i}\t-\tjciMMUI\t-\n' for i in range(17)), False)
    check(original + 'loader_attr\treset_board=no\t-\tjciMMUI\t-\n', False)
    check(original + 'loader_attr\treset_board=no\t-\tjciMMUI\tset\n', True)
    check(original + 'loader_attr\targs=""\t-\tjciMMUI\tset\n', True)
    check(original + 'loader_attr\targs=wcp\t-\tjciMMUI\tremove_val\n', True)
    check(original + 'loader_attr\tGPS=UBLOX\t-\tjciMMUI\tremove_attr\n', True)
    check(original + 'loader_attr\tGPS=UBLOX\t-\tjciMMUI\tbad_option\n', False)
    check(original + 'loader_attr\tINVALID\t-\tjciMMUI\tset\n', False)
    check(original + 'loader_attr\treset_board=no\tassets/foo\tjciMMUI\tset\n', False)
    check(original + 'loader_attr\treset_board=no\t-\t-\tset\n', False)
    check(original + 'loader_attr\targs=val"quote\t-\tjciMMUI\tset\n', False)
    check(original + 'loader_attr\targs=val<tag>\t-\tjciMMUI\tset\n', False)
    check(original + 'loader_attr\targs=val&amp\t-\tjciMMUI\tset\n', False)
    check(original + 'loader_attr\treset_board=no\t-\tjciMMUI\tset\nloader_attr\treset_board=no\t-\tjciMMUI\tset\n', False)
    check(original + 'loader_attr\targs=foo\t-\tjciMMUI\tset\nloader_attr\targs=bar\t-\tjciMMUI\tset\n', False)
    check(original + ''.join(f'loader_attr\tVAR_{i}=val_{i}\t-\tjciMMUI\tset\n' for i in range(16)), True)
    check(original + ''.join(f'loader_attr\tVAR_{i}=val_{i}\t-\tjciMMUI\tset\n' for i in range(17)), False)
    check(original + 'loader_service\t-\tassets/tool.service.xml\tmy_tool\t-\n', True)
    check(original + 'loader_service\t/bad\tassets/tool.service.xml\tmy_tool\t-\n', False)
    check(original + 'loader_service\t-\t-\tmy_tool\t-\n', False)
    check(original + 'loader_service\t-\tassets/../tool.xml\tmy_tool\t-\n', False)
    check(original + 'loader_service\t-\tassets/tool.xml\t-\t-\n', False)
    check(original + 'loader_service\t-\tassets/tool.xml\tbad service\t-\n', False)
    check(original + 'loader_service\t-\tassets/tool.xml\tmy_tool\tset\n', False)
    check(original + 'loader_service\t-\tassets/a.xml\tmy_tool\t-\nloader_service\t-\tassets/b.xml\tmy_tool\t-\n', False)
    check(original + ''.join(f'loader_service\t-\tassets/s{i}.xml\tsvc_{i}\t-\n' for i in range(8)), True)
    check(original + ''.join(f'loader_service\t-\tassets/s{i}.xml\tsvc_{i}\t-\n' for i in range(9)), False)
    check(original + 'dir\t/tmp/mnt/data_persist/mzd-tweaks/shims/bundle-example/data_dir\tassets/data_dir\t-\t-\n', True)
    check(original + 'dir\t/tmp/mnt/data_persist/mzd-tweaks/shims/bundle-example/nested/dir\tassets/data_dir\t-\t-\n', False)
    check(original + 'dir\t/tmp/mnt/data_persist/mzd-tweaks/shims/bundle-example/data_dir\tassets/data_dir\tjciMMUI\t-\n', False)
    check(original + 'dir\t/tmp/mnt/data_persist/mzd-tweaks/shims/bundle-example/data_dir\tassets/data_dir\t-\tset\n', False)
    check(original.replace('assets/alpha.so\tjciMMUI\t-', 'assets/alpha.so\tjciMMUI\tno_reset'), False)
    check(original.replace('\n','\r\n'),True)
    # Multi-hash OEM fingerprint lists for loader, patch, and check
    h1='11111111111111111111111111111111'
    h2='22222222222222222222222222222222'
    h16=','.join(f'{i:032x}' for i in range(1, 17))
    h17=','.join(f'{i:032x}' for i in range(1, 18))
    check(original + f'patch\t/etc/regional.xml\tassets/alpha.patch\t-\t{h1},{h2}\n', True)
    check(original + f'patch\t/etc/regional.xml\tassets/alpha.patch\t-\t{h16}\n', True)
    check(original + f'patch\t/etc/regional.xml\tassets/alpha.patch\t-\t{h17}\n', False)
    check(original + f'check\t/usr/lib/regional.so\t-\t-\t{h1},{h2}\n', True)
    check(original + f'check\t/usr/lib/regional.so\t-\t-\t{h16}\n', True)
    check(original + f'check\t/usr/lib/regional.so\t-\t-\t{h17}\n', False)
    check(original.replace('030e918f5d6edcd62d196ee37b86fe99', f'030e918f5d6edcd62d196ee37b86fe99,{h2}'), True)
    # Primary target must still match manifest oem_backup_md5 exactly
    check(original.replace('74d9fc389b74fb01d0cfc2615a82c782', f'74d9fc389b74fb01d0cfc2615a82c782,{h2}'), False)
    for bad_list in [f',{h1}', f'{h1},', f'{h1},,{h2}', f'{h1},{h1}', f'{h1},bad', f'{h1},{"A"*32}']:
        check(original + f'patch\t/etc/regional.xml\tassets/alpha.patch\t-\t{bad_list}\n', False)
        check(original + f'check\t/usr/lib/regional.so\t-\t-\t{bad_list}\n', False)
    check(original.replace('assets/alpha.so\tjciMMUI\t-', f'assets/alpha.so\tjciMMUI\t{h1},{h2}'), False)
    # Verify mode=catalog expands multi-hash rows into one catalog entry per fingerprint
    (folder/'components.tsv').write_text(original + f'patch\t/etc/regional.xml\tassets/alpha.patch\t-\t{h1},{h2}\n', encoding='utf-8', newline='')
    cat_args=['awk','-v','id=bundle-example','-v','storage=/tmp/mnt/data_persist','-v','primary=/jci/sm/sm.conf','-v','original=74d9fc389b74fb01d0cfc2615a82c782','-v','lock=sm-config','-v','mode=catalog','-f',bp(ROOT/'usb/lib/components.awk'),bp(folder/'components.tsv')]
    cat_r=subprocess.run([SHELL,'-c',' '.join(shlex.quote(a) for a in cat_args)],capture_output=True,text=True,timeout=limit(15))
    assert cat_r.returncode==0, (cat_r.stdout, cat_r.stderr)
    cat_lines=cat_r.stdout.splitlines()
    assert f'/etc/regional.xml\t{h1}\tsm-config' in cat_lines, cat_lines
    assert f'/etc/regional.xml\t{h2}\tsm-config' in cat_lines, cat_lines
    checks+=1
    (folder/'components.tsv').write_text(original, encoding='utf-8', newline='')
    mapping=folder/'assets/libpatch.map'
    mapping.write_text('hud_display_language\tnot_a_setting\n',encoding='utf-8')
    try:read(manifest)
    except ValueError:checks+=1
    else:raise AssertionError('Unknown mapped setting accepted')
print('COMPONENT_SCHEMA_PASSED:',checks,'developer/runtime grammar and unknown configuration-key checks.')
