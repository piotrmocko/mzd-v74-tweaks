"""CarPlay HUD Mod real package on synthetic CMU files; the release library is not executed."""
from pathlib import Path
import hashlib
import os
import re
import shlex
import shutil
import subprocess
import tempfile
from limits import limit

ROOT=Path(__file__).resolve().parents[2]
SHELL='C:/Program Files/Git/bin/bash.exe' if os.name=='nt' else '/bin/sh'

def bp(p):
    s=Path(p).resolve().as_posix()
    return '/'+s[0].lower()+s[2:] if len(s)>1 and s[1]==':' else s

def write(p,s):
    p.parent.mkdir(parents=True,exist_ok=True)
    p.write_text(s,encoding='utf-8',newline='\n');p.chmod(0o755)

def md5(b): return hashlib.md5(b).hexdigest()

def fixture(patch, installed=False):
    lines=[];position=0
    for line in patch.splitlines(keepends=True):
        if line.startswith('@@ '):
            match=re.match(r'@@ -(\d+)',line)
            while len(lines)<int(match.group(1))-1:
                lines.append('<gap%d/>\n'%len(lines))
            position+=1
        elif position and line[:1] in [' ','+','-']:
            if line[:1]==' ' or line[:1]==('+' if installed else '-'):
                lines.append(line[1:])
    return ''.join(lines)

assert hashlib.sha256((ROOT/'usb/tweaks/carplay-hud/assets/libpatch-blmjcicarplay.so').read_bytes()).hexdigest() == '90cac3c0ff226916960e479d8fe09d881e10d2fb3b5e84bbcb1752bb8c5cfa13'
assert hashlib.sha256((ROOT/'usb/tweaks/carplay-hud/source/mazda-carplay-hud-source.zip').read_bytes()).hexdigest() == '2d6955d2dd13e804b5258901e381467d9d323a9828d2836548b18c94d53db1cb'

checks=0
with tempfile.TemporaryDirectory(prefix='cmu-carplay-hud-') as temporary:
    base=Path(temporary);usb=base/'usb';internal=base/'internal';persist=base/'persist'
    bins=base/'bin';mounts=base/'mounts';version=base/'version';gpio=base/'watchdog';lock=base/'packages.lock'
    for d in [usb,internal,persist,bins,base/'locks']:d.mkdir()
    store=persist/'mzd-tweaks/installed'
    config=internal/'sm.conf';second=internal/'sm_WCP.conf'
    stock='<services>\n    <service name="jciMMUI" path="/jci/mmui/example.so">\n        <dependency value="other"/>\n    </service>\n    <service name="jciCARPLAY" path="/jci/carplay/example.so" reset_board="yes">\n        <dependency value="other"/>\n    </service>\n</services>\n'
    devmgr_patch=(ROOT/'usb/tweaks/carplay-hud/assets/devmgr_config_master.patch').read_text()
    devmgr_stock=fixture(devmgr_patch)
    devmgr_na_stock=devmgr_stock+'<config><name>EAPProtocols</name><value>com.pandora.link.v1</value></config>\n'
    devmgr=internal/'devmgr_config_master.xml'
    shutil.copytree(ROOT/'usb/lib',usb/'lib')
    write(usb/'installer.sh',(ROOT/'usb/installer.sh').read_text().replace('#!/bin/sh\n','#!/bin/sh\nPATH='+shlex.quote(bp(bins)+':/usr/bin:/bin')+'\nexport PATH\n',1))
    for p in (usb/'lib').glob('*.sh'):
        s=p.read_text().replace('/tmp/mnt/data_persist',bp(persist)).replace('/proc/mounts',bp(mounts)).replace('/jci/version.ini',bp(version))
        s=s.replace('MZD_SHIM_ROOT=/','MZD_SHIM_ROOT='+shlex.quote(bp(internal)))
        s=s.replace('/tmp/mzd-packages.lock',bp(lock))
        s=s.replace('/sys/class/gpio/Watchdog\\ Disable/value',shlex.quote(bp(gpio)))
        s=s.replace('LOCK="/tmp/mzd-$LOCK_GROUP-tweak.lock"','LOCK="'+bp(base/'locks')+'/$LOCK_GROUP.lock"')
        write(p,s)
    write(version,'JCI_SW_VER="MAZ_CMU-150_74.00.324"\n');write(gpio,'0\n')
    write(mounts,f'/dev/root {bp(internal)} relfs ro 0 0\n/dev/data {bp(persist)} relfs rw 0 0\n/dev/usb {bp(usb)} vfat rw 0 0\n')
    if os.environ.get('CMU_TEST_BUSYBOX'):
        busybox=shutil.which('busybox')
        assert busybox, 'BusyBox requested but missing.'
        for name in ['awk','patch','diff','cp','cmp','md5sum','cut','readlink','dirname',
                     'mktemp','mkdir','rm','cat','grep','od','dd']:
            os.symlink(busybox,bins/name)
    write(bins/'sync','#!/bin/sh\nexit 0\n')
    write(bins/'df','#!/bin/sh\nprintf "Filesystem 1024-blocks Used Available Capacity Mounted\\nfixture 1000000 1 900000 1%% internal\\n"\n')
    write(bins/'mount','#!/bin/sh\nexit 0\n')
    write(config,stock);write(second,stock);write(devmgr,devmgr_stock)
    carplay_mod=internal/'blmjcicarplay.so'
    write(carplay_mod,'synthetic carplay module\n')
    env=dict(os.environ,PATH=bp(bins)+':/usr/bin:/bin')

    folder=usb/'tweaks/carplay-hud'
    shutil.copytree(ROOT/'usb/tweaks/carplay-hud',folder)
    payload_dir=persist/'mzd-tweaks/shims/carplay-hud'
    m=(folder/'manifest.conf').read_text().replace('/jci/sm/sm.conf',bp(config)).replace('74d9fc389b74fb01d0cfc2615a82c782',md5(stock.encode()))
    write(folder/'manifest.conf',m)
    table=(folder/'components.tsv').read_text()
    for old,new in {
        '/jci/sm/sm.conf':bp(config),
        '/jci/sm/sm_WCP.conf':bp(second),
        '74d9fc389b74fb01d0cfc2615a82c782':md5(stock.encode()),
        '030e918f5d6edcd62d196ee37b86fe99':md5(stock.encode()),
        '/tmp/mnt/data_persist':bp(persist),
        '/etc/devmgr_config_master.xml':bp(devmgr),
        'ee189da9e09388adb7cec4f49563cdbb':md5(devmgr_stock.encode()),
        '81eaa784acdfd8ece5b0022b58692b7a':md5(devmgr_na_stock.encode()),
        '/jci/carplay/blmjcicarplay.so':bp(carplay_mod),
        '0a4e3a67de3d6499a4d537c66bf30ff9':md5(carplay_mod.read_bytes()),
    }.items():
        table=table.replace(old,new)
    write(folder/'components.tsv',table)
    write(bins/'dbus-send', '''#!/bin/sh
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
    chud_mono:*byte:26*) printf '   byte 0\\n' ;;
    chud_color:*byte:26*) printf '   byte 1\\n' ;;
    *byte:13*) printf '   byte 1\\n' ;;
    *byte:26*) printf '   byte 2\\n' ;;
    *) exit 1 ;;
esac
''')

    cluster_entry=store/'cluster-language'
    def clear_cluster_package():
        if cluster_entry.is_symlink():
            cluster_entry.unlink()
        elif cluster_entry.exists():
            shutil.rmtree(cluster_entry)

    def set_cluster_package(state, settings, symlink=False):
        clear_cluster_package()
        package=cluster_entry/'package'
        write(cluster_entry/'state.conf', f'format=1\nstate={state}\n')
        if symlink:
            target=base/'cluster-settings-target.conf'
            write(target, settings)
            package.mkdir(parents=True)
            (package/'settings.conf').symlink_to(target)
        else:
            write(package/'settings.conf', settings)

    def call(args,code=0):
        global checks
        command='exec /bin/sh '+' '.join(shlex.quote(a) for a in [bp(usb/'installer.sh'),*args])
        r=subprocess.run([SHELL,'-c',command],env=env,capture_output=True,text=True,timeout=limit(150))
        assert r.returncode==code,(args,r.returncode,r.stdout,r.stderr)
        checks+=1;return r

    def deep(worker, state):
        global checks
        cfg=dict(env,MZD_WORKER_DIRECT='1')
        before={p.relative_to(usb).as_posix():hashlib.md5(p.read_bytes()).hexdigest() for p in usb.rglob('*') if p.is_file()}
        r=subprocess.run([SHELL,'-c','exec /bin/sh '+shlex.quote(bp(worker))+' status'],env=cfg,capture_output=True,text=True,timeout=limit(90))
        assert r.returncode==0 and r.stdout==state+'\n',(r.returncode,r.stdout,r.stderr)
        assert before=={p.relative_to(usb).as_posix():hashlib.md5(p.read_bytes()).hexdigest() for p in usb.rglob('*') if p.is_file()},'Status wrote to USB'
        checks+=1;return r

    deep(folder/'run.sh','uninstalled')
    call(['manifest','carplay-hud'])

    # Prerequisites tests:
    r=call(['preflight-info','carplay-hud']);assert 'info\tDetected supported Windshield HUD' in r.stdout
    env['TEST_HUD']='chud_mono';r=call(['preflight-info','carplay-hud'],0);assert 'warning\tDetected Combiner HUD (monochrome). Displaying street names will not work.' in r.stdout
    env['TEST_HUD']='chud_color';r=call(['preflight-info','carplay-hud'],0);assert 'warning\tDetected Combiner HUD (color). Displaying street names will not work.' in r.stdout
    env['TEST_HUD']='none';r=call(['preflight-info','carplay-hud'],1);assert 'This vehicle has no HUD' in r.stdout
    env['TEST_HUD']='unknown';r=call(['preflight-info','carplay-hud'],1);assert 'cannot determine HUD compatibility' in r.stdout

    # Affected CMU languages warn only for a color windshield HUD without an
    # installed English cluster-language configuration.
    env['TEST_HUD']='whud'
    env['TEST_LANG']='24'
    clear_cluster_package()
    language_warning=(
        'warning\tDetected Windshield HUD with Hungarian CMU language. '
        'Install Instrument Cluster and HUD Language tweak with English language '
        'for street names to appear on HUD.\n'
    )
    hud_info='info\tDetected supported Windshield HUD. Displaying street names should work.\n'
    r=call(['preflight-info','carplay-hud'],0)
    assert language_warning in r.stdout and hud_info not in r.stdout

    # Non-100 com.jci.settings status is treated as unknown.
    env['TEST_LANG_STATUS']='200'
    r=call(['preflight-info','carplay-hud'],0)
    assert hud_info in r.stdout and 'CMU language' not in r.stdout
    env.pop('TEST_LANG_STATUS', None)

    for language in ['4', '26']:
        env['TEST_LANG']=language
        r=call(['preflight-info','carplay-hud'],0)
        assert hud_info in r.stdout and 'CMU language' not in r.stdout, (language, r.stdout)

    env.pop('TEST_LANG', None)
    r=call(['preflight-info','carplay-hud'],0)
    assert hud_info in r.stdout and 'CMU language' not in r.stdout

    env['TEST_LANG']='24'
    for hud, code, message in [
        ('chud_mono', 0, 'Detected Combiner HUD (monochrome)'),
        ('chud_color', 0, 'Detected Combiner HUD (color)'),
        ('none', 1, 'This vehicle has no HUD'),
        ('unknown', 1, 'Unknown HUD type'),
    ]:
        env['TEST_HUD']=hud
        r=call(['preflight-info','carplay-hud'],code)
        assert message in r.stdout and 'CMU language' not in r.stdout, (hud, r.stdout)
    env['TEST_HUD']='whud'

    english_settings=[
        'hud_display_language=en-uk\n',
        'hud_display_language=en-us\nhud_display_code=0\n',
        'hud_display_language=en-au\nhud_display_code=0\n',
        'hud_display_language=hu\nhud_display_code=2\n',
        'hud_display_language=hu\nhud_display_code=4\n',
        'hud_display_language=hu\nhud_display_code=7\n',
    ]
    for settings in english_settings:
        set_cluster_package('installed', settings)
        r=call(['preflight-info','carplay-hud'],0)
        assert hud_info in r.stdout and 'CMU language' not in r.stdout, (settings, r.stdout)

    warning_settings=[
        'hud_display_language=off\nhud_display_code=0\n',
        'hud_display_language=hu\nhud_display_code=0\n',
        'hud_display_language=de\nhud_display_code=0\n',
        'hud_display_language=en-uk\nhud_display_code=21\n',
    ]
    for settings in warning_settings:
        set_cluster_package('installed', settings)
        r=call(['preflight-info','carplay-hud'],0)
        assert language_warning in r.stdout and hud_info not in r.stdout, (settings, r.stdout)

    for state in ['failed', 'uninstalling']:
        set_cluster_package(state, 'hud_display_language=en-uk\nhud_display_code=0\n')
        r=call(['preflight-info','carplay-hud'],0)
        assert language_warning in r.stdout and hud_info not in r.stdout, (state, r.stdout)

    set_cluster_package('installed', 'hud_display_language=en-uk\nhud_display_code=0\n', symlink=True)
    r=call(['preflight-info','carplay-hud'],0)
    assert language_warning in r.stdout and hud_info not in r.stdout

    # The warning is advisory and does not prevent installing CarPlay HUD Mod.
    clear_cluster_package()
    env['TEST_LANG']='24'
    call(['action','carplay-hud','install'])
    r=call(['statuses','carplay-hud'])
    assert 'carplay-hud\tinstalled\t' in r.stdout
    call(['action','carplay-hud','uninstall'])
    r=call(['statuses','carplay-hud'])
    assert 'carplay-hud\tuninstalled\t' in r.stdout
    assert config.read_text()==stock and second.read_text()==stock and devmgr.read_text()==devmgr_stock and not payload_dir.exists()
    clear_cluster_package()
    env.pop('TEST_LANG', None)

    # Standalone HUD mod already owning the hook is refused.
    foreign=stock.replace('<dependency value="other"/>','<environ_var env_name="LD_PRELOAD" env_value="/tmp/mnt/data_persist/cp-hud-mod/libpatch-blmjcicarplay.so"/>',1)
    write(config,foreign);r=call(['preflight-info','carplay-hud'],1);assert 'already referenced' in r.stdout and 'Tools > Restore System and "Everything, including other mods"' in r.stdout,r.stdout
    call(['action','carplay-hud','install'],1);assert config.read_text()==foreign and not payload_dir.exists()
    write(config,stock)

    # Android Auto Mod shims must not block carplay-hud
    aa_shim=stock.replace('<dependency value="other"/>','<environ_var env_name="LD_PRELOAD" env_value="'+bp(persist)+'/mzd-tweaks/shims/android-auto/libpatch-blmjciaapa.so"/>',1)
    write(config,aa_shim);write(second,aa_shim)
    r=call(['preflight-info','carplay-hud'])
    assert 'already referenced' not in r.stdout,r.stdout
    write(config,stock);write(second,stock)

    # Unsupported checked native module refuses safely without changes
    orig_carplay=carplay_mod.read_bytes()
    carplay_mod.write_bytes(b'unsupported carplay module')
    r=call(['action','carplay-hud','install'],1)
    assert 'Unsupported native module' in r.stderr
    assert config.read_text()==stock and second.read_text()==stock and devmgr.read_text()==devmgr_stock and not payload_dir.exists()
    carplay_mod.write_bytes(orig_carplay)

    # Clean install
    call(['action','carplay-hud','install'])
    library=payload_dir/'libpatch-blmjcicarplay.so'
    assert library.read_bytes()==(folder/'assets/libpatch-blmjcicarplay.so').read_bytes()
    for path in [config,second]:
        text=path.read_text()
        carplay_block=text.split('<service name="jciCARPLAY"')[1].split('</service>')[0]
        assert 'libpatch-blmjcicarplay.so' in carplay_block
        assert 'reset_board="no"' in text
        assert '<!-- mzd-attr-reset_board:yes -->' in text
        assert 'env_name="LD_LIBRARY_PATH" env_value="/jci/lib:/usr/lib"' in carplay_block
        assert 'libpatch-blmjcicarplay.so' not in text.split('<service name="jciMMUI"')[1].split('</service>')[0]
    assert '<config><name>NaviSupported</name><value>TRUE</value></config>' in devmgr.read_text()

    # Status check
    call(['action','carplay-hud','status'])
    # Own installed shim must not be flagged as a foreign upstream installer
    r=call(['preflight-info','carplay-hud'])
    assert 'already referenced' not in r.stdout,r.stdout
    saved=store/'carplay-hud/package'
    deep(saved/'tweaks/carplay-hud/run.sh','installed')

    # Status requires reset_board="no"
    tampered=config.read_text().replace('reset_board="no"', 'reset_board="yes"')
    write(config,tampered)
    r=deep(saved/'tweaks/carplay-hud/run.sh','broken')
    assert 'Partial loader configuration' in r.stderr
    write(config,tampered.replace('reset_board="yes"', 'reset_board="no"'))

    # Uninstall restores exact stock files
    call(['action','carplay-hud','uninstall'])
    assert config.read_text()==stock and second.read_text()==stock
    assert devmgr.read_text()==devmgr_stock
    assert not payload_dir.exists()
    assert not lock.exists() and gpio.read_text()=='0\n'

    # Second regional variant (74.00.324 NA) install/status/uninstall lifecycle
    write(devmgr, devmgr_na_stock)
    deep(folder/'run.sh','uninstalled')
    call(['action','carplay-hud','install'])
    assert '<config><name>NaviSupported</name><value>TRUE</value></config>' in devmgr.read_text()
    assert '<config><name>EAPProtocols</name><value>com.pandora.link.v1</value></config>' in devmgr.read_text()
    assert Path(str(devmgr)+'.org').read_text()==devmgr_na_stock
    saved=store/'carplay-hud/package'
    deep(saved/'tweaks/carplay-hud/run.sh','installed')
    call(['action','carplay-hud','uninstall'])
    assert config.read_text()==stock and second.read_text()==stock
    assert devmgr.read_text()==devmgr_na_stock
    assert not Path(str(devmgr)+'.org').exists()
    assert not payload_dir.exists()

    # Unknown regional variant is refused safely without changes
    unknown_devmgr=devmgr_na_stock + '<!-- unknown region -->\n'
    write(devmgr, unknown_devmgr)
    r=deep(folder/'run.sh','unavailable')
    assert 'no verified OEM backup' in r.stderr
    call(['action','carplay-hud','install'],1)
    assert devmgr.read_text()==unknown_devmgr and not payload_dir.exists()
    write(devmgr, devmgr_stock)

    # Direct multi-tweak sharing and exact reversibility test
    runner=base/'transform-runner.sh'
    write(runner, (
        f'. {shlex.quote(bp(usb/"lib/shim.sh"))}\n'
        f'. {shlex.quote(bp(usb/"lib/bundle.sh"))}\n'
        'ROOT=' + shlex.quote(bp(usb)) + '\n'
        'ID=carplay-hud\n'
        'MZD_PACKAGE_STORE=' + shlex.quote(bp(store)) + '\n'
        'action=$1; in=$2; out=$3; tab=$4; target=$5\n'
        'mzd_bundle_transform "$in" "$action" "$out" "$tab" "$target"\n'
    ))

    shared_stock=stock.replace(
        '<service name="jciCARPLAY" path="/jci/carplay/example.so" reset_board="yes">',
        '<service name="jciCARPLAY" path="/jci/carplay/example.so" reset_board="yes">\n'
        '        <environ_var env_name="LD_PRELOAD" env_value="/tmp/mnt/data_persist/mzd-tweaks/shims/other/other.so"/> <!-- mzd-v74-shims -->\n'
        '        <environ_var env_name="LD_LIBRARY_PATH" env_value="/jci/lib:/tmp/other/lib"/> <!-- mzd-v74-shims -->'
    )
    in_file=base/'shared-in.xml';write(in_file,shared_stock)
    # Set OEM backup to have /jci/lib so it is preserved on uninstall
    oem_backup=base/'shared-target.xml.org';write(oem_backup,shared_stock)
    target_file=base/'shared-target.xml';write(target_file,shared_stock)
    tab_file=folder/'components.tsv'
    added_file=base/'shared-added.xml'
    inverse_file=base/'shared-inverse.xml'

    r=subprocess.run([SHELL,bp(runner),'install',bp(in_file),bp(added_file),bp(tab_file),bp(target_file)],capture_output=True,text=True)
    assert r.returncode==0, (r.stdout,r.stderr)
    added_text=added_file.read_text()
    assert 'other.so' in added_text and 'libpatch-blmjcicarplay.so' in added_text
    assert '/tmp/other/lib' in added_text and '/usr/lib' in added_text
    assert 'reset_board="no"' in added_text
    assert '<!-- mzd-attr-reset_board:yes -->' in added_text

    # Test loader_attr reset_board reference tracking: when another package requires reset_board=no on jciCARPLAY,
    # uninstallation keeps reset_board="no" and preserves the comment.
    other_pkg = store/'other-pkg/package/tweaks/other-pkg'
    other_tsv = 'loader\t/jci/sm/sm.conf\t-\t-\t74d9fc389b74fb01d0cfc2615a82c782\nloader_attr\treset_board=no\t-\tjciCARPLAY\tset\nshim\t/tmp/mnt/data_persist/mzd-tweaks/shims/other-pkg/other.so\tassets/other.so\tjciCARPLAY\t-\n'
    write(other_pkg/'components.tsv', other_tsv)
    r=subprocess.run([SHELL,bp(runner),'uninstall',bp(added_file),bp(inverse_file),bp(tab_file),bp(target_file)],capture_output=True,text=True)
    assert r.returncode==0, (r.stdout,r.stderr)
    kept_text = inverse_file.read_text()
    assert 'libpatch-blmjcicarplay.so' not in kept_text
    assert 'reset_board="no"' in kept_text
    assert '<!-- mzd-attr-reset_board:yes -->' in kept_text
    checks+=1

    # When another package requires reset_board=no on a DIFFERENT service (jciMMUI),
    # uninstallation restores reset_board="yes" on jciCARPLAY.
    other_diff_tsv = 'loader\t/jci/sm/sm.conf\t-\t-\t74d9fc389b74fb01d0cfc2615a82c782\nloader_attr\treset_board=no\t-\tjciMMUI\tset\nshim\t/tmp/mnt/data_persist/mzd-tweaks/shims/other-pkg/other.so\tassets/other.so\tjciMMUI\t-\n'
    write(other_pkg/'components.tsv', other_diff_tsv)
    r=subprocess.run([SHELL,bp(runner),'uninstall',bp(added_file),bp(inverse_file),bp(tab_file),bp(target_file)],capture_output=True,text=True)
    assert r.returncode==0, (r.stdout,r.stderr)
    assert inverse_file.read_text()==shared_stock, (inverse_file.read_text(), shared_stock)
    checks+=1

    # When another package has a shim on the same service WITHOUT reset_board loader_attr,
    # uninstallation restores reset_board="yes".
    other_noopt_tsv = 'loader\t/jci/sm/sm.conf\t-\t-\t74d9fc389b74fb01d0cfc2615a82c782\nshim\t/tmp/mnt/data_persist/mzd-tweaks/shims/other-pkg/other.so\tassets/other.so\tjciCARPLAY\t-\n'
    write(other_pkg/'components.tsv', other_noopt_tsv)
    r=subprocess.run([SHELL,bp(runner),'uninstall',bp(added_file),bp(inverse_file),bp(tab_file),bp(target_file)],capture_output=True,text=True)
    assert r.returncode==0, (r.stdout,r.stderr)
    assert inverse_file.read_text()==shared_stock, (inverse_file.read_text(), shared_stock)
    checks+=1

    # When another package has flat components.tsv with reset_board=no on jciCARPLAY,
    # reference tracking preserves reset_board="no".
    shutil.rmtree(store/'other-pkg')
    write(store/'other-pkg/components.tsv', other_tsv)
    r=subprocess.run([SHELL,bp(runner),'uninstall',bp(added_file),bp(inverse_file),bp(tab_file),bp(target_file)],capture_output=True,text=True)
    assert r.returncode==0, (r.stdout,r.stderr)
    kept_text = inverse_file.read_text()
    assert 'reset_board="no"' in kept_text
    assert '<!-- mzd-attr-reset_board:yes -->' in kept_text
    checks+=1

    # When the other package is removed from MZD_PACKAGE_STORE, uninstallation restores reset_board="yes".
    shutil.rmtree(store/'other-pkg')
    r=subprocess.run([SHELL,bp(runner),'uninstall',bp(added_file),bp(inverse_file),bp(tab_file),bp(target_file)],capture_output=True,text=True)
    assert r.returncode==0, (r.stdout,r.stderr)
    assert inverse_file.read_text()==shared_stock, (inverse_file.read_text(), shared_stock)
    checks+=2

    # Direct loader-env.awk normalization test for !entry with duplicates and empty delimiters
    norm_in = base/'norm-in.xml'; write(norm_in, stock)
    norm_out = base/'norm-out.xml'
    norm_args = ['awk', '-v', 'service=jciCARPLAY', '-v', 'env_name=LD_LIBRARY_PATH',
                 '-v', 'env_value=::/jci/lib::/usr/lib::/jci/lib::', '-v', 'mode=install',
                 '-f', bp(usb/'lib/loader-env.awk'), bp(norm_in)]
    r = subprocess.run([SHELL, '-c', ' '.join(shlex.quote(a) for a in norm_args)], capture_output=True, text=True)
    assert r.returncode == 0, (r.stdout, r.stderr)
    norm_text = r.stdout
    assert '<environ_var env_name="LD_LIBRARY_PATH" env_value="/jci/lib:/usr/lib"/> <!-- mzd-v74-shims -->' in norm_text
    checks+=1
    write(norm_out, norm_text)
    status_args = ['awk', '-v', 'service=jciCARPLAY', '-v', 'env_name=LD_LIBRARY_PATH',
                   '-v', 'env_value=/jci/lib:/usr/lib', '-v', 'mode=status',
                   '-f', bp(usb/'lib/loader-env.awk'), bp(norm_out)]
    r = subprocess.run([SHELL, '-c', ' '.join(shlex.quote(a) for a in status_args)], capture_output=True, text=True)
    assert r.returncode == 0 and r.stdout.strip() == 'installed', (r.stdout, r.stderr)
    checks+=1
    uninst_args = ['awk', '-v', 'service=jciCARPLAY', '-v', 'env_name=LD_LIBRARY_PATH',
                   '-v', 'env_value=/jci/lib:/usr/lib', '-v', 'mode=uninstall',
                   '-f', bp(usb/'lib/loader-env.awk'), bp(norm_out)]
    r = subprocess.run([SHELL, '-c', ' '.join(shlex.quote(a) for a in uninst_args)], capture_output=True, text=True)
    assert r.returncode == 0 and r.stdout == stock, (r.stdout, stock)
    checks+=1

    print('CARPLAY_HUD_PASSED:',checks,'real package checks; dual SM loaders, reset_board restoration, loader_env merging, patch application and exact uninstallation.')
