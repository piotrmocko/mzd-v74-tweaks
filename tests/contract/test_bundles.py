"""Mixed component transactions on synthetic files; no executable fixture is loaded."""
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

def md5(b):return hashlib.md5(b).hexdigest()

checks=0
with tempfile.TemporaryDirectory(prefix='cmu-bundles-') as temporary:
    base=Path(temporary);usb=base/'usb';internal=base/'internal';persist=base/'persist'
    bins=base/'bin';mounts=base/'mounts';version=base/'version';gpio=base/'watchdog';lock=base/'packages.lock'
    for d in [usb,internal,persist,bins,base/'locks']:d.mkdir()
    store=persist/'mzd-tweaks/installed'
    config=internal/'sm.conf';second=internal/'sm_WCP.conf'
    stock='<services>\n    <service name="jciMMUI" path="/jci/mmui/example.so">\n        <dependency value="other"/>\n    </service>\n</services>\n'
    stock=stock.replace('</services>', '<service name="jciBLMSettings" path="/jci/settings/example.so">\n<dependency value="other"/>\n</service>\n</services>')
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
    write(bins/'sync','#!/bin/sh\nexit 0\n')
    write(bins/'df','#!/bin/sh\nprintf "Filesystem 1024-blocks Used Available Capacity Mounted\\nfixture 1000000 1 900000 1%% internal\\n"\n')
    write(bins/'mount','#!/bin/sh\nexit 0\n')
    write(config,stock);write(second,stock)
    env=dict(os.environ,PATH=bp(bins)+':/usr/bin:/bin')
    # Header-only fixtures exercise placement and rollback, not a real ELF loader.
    elf=bytearray(52);elf[:7]=b'\x7fELF\x01\x01\x01';elf[16:20]=b'\x03\x00\x28\x00';elf[37]=2;elf[39]=5

    folder=usb/'tweaks/bundle-example'
    shutil.copytree(ROOT/'development/examples/bundle',folder)
    payload_dir=persist/'mzd-tweaks/shims/bundle-example'
    m=(folder/'manifest.conf').read_text().replace('/jci/sm/sm.conf',bp(config)).replace('74d9fc389b74fb01d0cfc2615a82c782',md5(stock.encode()))
    write(folder/'manifest.conf',m)
    table=(folder/'components.tsv').read_text().replace('/jci/sm/sm.conf',bp(config)).replace('/jci/sm/sm_WCP.conf',bp(second)).replace('74d9fc389b74fb01d0cfc2615a82c782',md5(stock.encode())).replace('030e918f5d6edcd62d196ee37b86fe99',md5(stock.encode())).replace('/tmp/mnt/data_persist',bp(persist))
    target=internal/'target.js';write(target,'value = 10;\n')
    table=table.replace('assets/beta.so\tjciMMUI','assets/beta.so\tjciBLMSettings')
    table+='patch\t'+bp(target)+'\tassets/change.patch\t-\t'+md5(target.read_bytes())+'\n'
    write(folder/'components.tsv',table)
    write(folder/'assets/change.patch','--- target.data\n+++ target.data\n@@ -1 +1 @@\n-value = 10;\n+value = 20;\n')
    for name in ['alpha','beta']:(folder/('assets/'+name+'.so')).write_bytes(bytes(elf)+name.encode())

    def call(args,code=0):
        global checks
        command='exec /bin/sh '+' '.join(shlex.quote(a) for a in [bp(usb/'installer.sh'),*args])
        r=subprocess.run([SHELL,'-c',command],env=env,capture_output=True,text=True,timeout=limit(120))
        assert r.returncode==code,(args,r.returncode,r.stdout,r.stderr)
        checks+=1;return r

    # Invalid component paths and unavailable hardware must stop before writes.
    original_table=table
    write(folder/'components.tsv',table.replace('/alpha.so','/../alpha.so'))
    call(['manifest','bundle-example'],1)
    write(folder/'components.tsv',table)
    worker=(folder/'run.sh').read_text()
    write(folder/'run.sh',worker.replace('mzd_bundle_main',"mzd_bundle_prerequisites() { printf 'block\\tNo supported HUD.\\n'; }\nmzd_bundle_main"))
    r=call(['preflight-info','bundle-example'],1);assert 'No supported HUD' in r.stdout
    call(['action','bundle-example','install'],1)
    assert config.read_text()==stock and target.read_text()=='value = 10;\n' and not payload_dir.exists()
    write(folder/'run.sh',worker.replace('mzd_bundle_main',"mzd_bundle_prerequisites() { printf 'info\\tSupported HUD detected.\\n'; }\nmzd_bundle_main"))
    r=call(['preflight-info','bundle-example']);assert 'info\tSupported HUD detected.' in r.stdout
    write(folder/'run.sh',worker.replace('mzd_bundle_main',"mzd_bundle_prerequisites() { printf 'warning\\tNo additional function in this region.\\n'; }\nmzd_bundle_main"))
    r=call(['preflight-info','bundle-example']);assert 'warning' in r.stdout
    # Combined transaction: two shims, two loaders, one generated config, one JS patch.
    call(['action','bundle-example','install','hud_display_language=english'])
    assert (payload_dir/'libpatch.conf').read_text()=='hud_display_language = english\n'
    assert 'alpha.so' in config.read_text() and 'beta.so' in config.read_text()
    assert target.read_text()=='value = 20;\n'
    saved=store/'bundle-example/package'
    assert (saved/'settings.conf').read_text()=='hud_display_language=english\n'
    # Sequential manifest loading: custom payload_dir followed by default path must reset PAYLOAD_DIR.
    custom_dir=persist/'custom-shims/custom-bundle'
    custom_manifest=m.replace('id=bundle-example','id=custom-bundle').replace('version=0.1.0','version=0.2.0')+'payload_dir='+bp(custom_dir)+'\n'
    custom_table=table.replace(bp(payload_dir),bp(custom_dir))
    custom_folder=usb/'tweaks/custom-bundle'
    write(custom_folder/'manifest.conf',custom_manifest)
    write(custom_folder/'components.tsv',custom_table)
    seq=('. '+shlex.quote(bp(usb/'lib/manifest.sh'))+'\n'
        'mzd_manifest_load '+shlex.quote(bp(custom_folder/'manifest.conf'))+' || exit 1\n'
        '[ "$PAYLOAD_DIR" = '+shlex.quote(bp(custom_dir))+' ] || exit 1\n'
        'mzd_manifest_load '+shlex.quote(bp(folder/'manifest.conf'))+' || exit 1\n'
        '[ -z "$PAYLOAD_DIR" ] || exit 1\n')
    r=subprocess.run([SHELL,'-c',seq],env=env,capture_output=True,text=True,timeout=limit(15))
    assert r.returncode==0,(r.stdout,r.stderr)
    shutil.rmtree(custom_folder)
    checks+=1
    # Upgrade an installed default-path bundle to a custom payload_dir.
    custom_payload_dir=persist/'custom-shims/bundle-example'
    custom_manifest=m.replace('version=0.1.0','version=0.2.0')+'payload_dir='+bp(custom_payload_dir)+'\n'
    custom_table=table.replace(bp(payload_dir),bp(custom_payload_dir))
    write(folder/'manifest.conf',custom_manifest)
    write(folder/'components.tsv',custom_table)
    call(['action','bundle-example','install','hud_display_language=english'])
    assert (custom_payload_dir/'libpatch.conf').read_text()=='hud_display_language = english\n'
    assert (custom_payload_dir/'alpha.so').exists() and (custom_payload_dir/'beta.so').exists()
    assert not payload_dir.exists()
    assert 'version=0.2.0' in (saved/'tweaks/bundle-example/manifest.conf').read_text()
    assert bp(custom_payload_dir) in (saved.parent/'paths.tsv').read_text()
    assert target.read_text()=='value = 20;\n'
    # Upgrade back from custom path to default path.
    write(folder/'manifest.conf',m.replace('version=0.1.0','version=0.3.0'))
    write(folder/'components.tsv',table)
    call(['action','bundle-example','install','hud_display_language=english'])
    assert (payload_dir/'libpatch.conf').read_text()=='hud_display_language = english\n'
    assert (payload_dir/'alpha.so').exists() and (payload_dir/'beta.so').exists()
    assert not custom_payload_dir.exists()
    assert 'version=0.3.0' in (saved/'tweaks/bundle-example/manifest.conf').read_text()
    assert bp(payload_dir) in (saved.parent/'paths.tsv').read_text()
    write(folder/'manifest.conf',m)
    # New USB defaults/assets must not affect saved uninstall.
    (folder/'assets/alpha.so').write_bytes(b'new invalid library')
    r=call(['action','bundle-example','status']);assert r.stdout=='installed\n'
    call(['action','bundle-example','uninstall'])
    assert config.read_text()==stock and second.read_text()==stock
    assert target.read_text()=='value = 10;\n' and not payload_dir.exists()
    (folder/'assets/alpha.so').write_bytes(bytes(elf)+b'alpha')
    # Fail the final JS write, after both loaders and payloads changed.
    write(bins/'mv', '#!/bin/sh\nfor value do case "$value" in '+shlex.quote(bp(target))+'.mzd-restore-*) exit 1 ;; esac; done\nexec /usr/bin/mv "$@"\n')
    call(['action','bundle-example','install'],1)
    assert config.read_text()==stock and second.read_text()==stock
    assert target.read_text()=='value = 10;\n' and not payload_dir.exists()
    assert not list(internal.glob('*.mzd-restore-*')) and not lock.exists() and gpio.read_text()=='0\n'
    (bins/'mv').unlink()
    call(['action','bundle-example','uninstall'])
    # Bad settings are refused before package staging or system changes.
    call(['action','bundle-example','install','hud_display_language=invalid'],1)
    assert config.read_text()==stock and not payload_dir.exists()
    # Critical rollback failure must keep payloads required by retained references.
    failed=base/'write-failed'
    write(bins/'mv', '#!/bin/sh\nfor value do case "$value" in '+shlex.quote(bp(target))+'.mzd-restore-*) touch '+shlex.quote(bp(failed))+'; exit 1 ;; '+shlex.quote(bp(second))+'.mzd-restore-*) [ ! -f '+shlex.quote(bp(failed))+' ] || exit 1 ;; esac; done\nexec /usr/bin/mv "$@"\n')
    call(['action','bundle-example','install'],2)
    assert 'alpha.so' in second.read_text() and (payload_dir/'alpha.so').exists() and (payload_dir/'beta.so').exists()
    assert not lock.exists() and gpio.read_text()=='0\n'
    (bins/'mv').unlink();failed.unlink()
    # Remove only verified isolated fixtures before the independent reset scenario.
    for d in [payload_dir,store/'bundle-example']:
        assert d.resolve().is_relative_to(persist.resolve()) and d != persist
        shutil.rmtree(d)
    write(config,stock);write(second,stock);write(target,'value = 10;\n')
    call(['action','bundle-example','install','hud_display_language=english'])
    saved=store/'bundle-example/package';saved_tweak=saved/'tweaks/bundle-example'
    reset=base/'reset-hook.sh';archive=base/'reset-archive';archive.mkdir()
    system=base/'reset-system';system.mkdir();write(system/'mounts','');write(system/'locks','')
    write(reset,'ROOT='+shlex.quote(bp(saved))+'\nHERE='+shlex.quote(bp(saved_tweak))+'\nMZD_SETTINGS_FILE='+shlex.quote(bp(saved/'settings.conf'))+'\nACTION=run\nMZD_RESET_DIR='+shlex.quote(bp(archive))+'\nMZD_SYSTEM='+shlex.quote(bp(system))+'\n. "$ROOT/lib/bundle.sh"\nmzd_bundle_reset_main "$1"\n')
    def hook(phase,code=0):
        global checks
        r=subprocess.run([SHELL,bp(reset),phase],env=env,capture_output=True,text=True,timeout=limit(45))
        assert r.returncode==code,(phase,r.stdout,r.stderr)
        checks+=1;return r
    write(payload_dir/'foreign.txt','keep me\n');hook('check',1);assert (payload_dir/'foreign.txt').exists();(payload_dir/'foreign.txt').unlink()
    (payload_dir/'alpha.so').write_bytes(b'modified payload\n');hook('check',1);(payload_dir/'alpha.so').write_bytes(bytes(elf)+b'alpha')
    hook('check');hook('prepare');assert len(list(archive.glob('payload-*')))==3
    hook('finish',1);assert (payload_dir/'alpha.so').exists()
    for path in [config,second,target]:shutil.copyfile(path.with_name(path.name+'.org'),path)
    hook('finish');assert not payload_dir.exists()
    # Leftover *.mzd-restore-<pid> temp files are cleaned on Uninstall; during Restore
    # originals stray regular files are archived and cleaned instead of blocking.
    shutil.rmtree(store/'bundle-example')
    call(['action','bundle-example','install'])
    write(payload_dir/'alpha.so.mzd-restore-123','partial temp\n')
    call(['action','bundle-example','uninstall'])
    assert not payload_dir.exists()
    call(['action','bundle-example','install'])
    write(payload_dir/'stray.txt','archive me\n')
    call(['action','bundle-example','uninstall'],1)
    assert (payload_dir/'stray.txt').exists()
    shutil.rmtree(archive);archive.mkdir()
    def hook_restoring(phase,code=0):
        global checks
        r=subprocess.run([SHELL,bp(reset),phase],env=dict(env,MZD_PACKAGE_STATE='restoring'),capture_output=True,text=True,timeout=limit(45))
        assert r.returncode==code,(phase,r.stdout,r.stderr)
        checks+=1;return r
    hook_restoring('check');hook_restoring('prepare')
    assert (archive/'stray-1').read_text()=='archive me\n'
    for path in [config,second,target]:shutil.copyfile(path.with_name(path.name+'.org'),path)
    hook_restoring('finish');assert not payload_dir.exists()
    # A mutable native config may live beside immutable shim libraries.
    entry=store/'bundle-example'
    assert entry.resolve().is_relative_to(persist.resolve()) and entry!=persist
    shutil.rmtree(entry)
    native_config=payload_dir/'preferences.conf'
    write(folder/'manifest.conf',m+'config.preferences.path='+bp(native_config)+'\nconfig.preferences.source=assets/preferences.conf\n')
    write(folder/'run.sh',worker);write(folder/'components.tsv',table);write(folder/'assets/preferences.conf','value=default\n')
    call(['action','bundle-example','install']);assert native_config.read_text()=='value=default\n'
    write(native_config,'value=user\n');call(['action','bundle-example','status'])
    manifest=folder/'manifest.conf';write(manifest,manifest.read_text().replace('version=0.1.0','version=0.1.1'))
    call(['action','bundle-example','update']);assert native_config.read_text()=='value=user\n'
    call(['action','bundle-example','uninstall','--preserve-config']);assert native_config.exists()
    call(['action','bundle-example','install']);assert native_config.read_text()=='value=user\n'
    call(['action','bundle-example','uninstall']);assert not payload_dir.exists()
    # Original-file Restore retains mutable data and does not fingerprint it.
    call(['action','bundle-example','install']);write(native_config,'value=retain-on-restore\n')
    hook('check');hook('prepare')
    for path in [config,second,target]:shutil.copyfile(path.with_name(path.name+'.org'),path)
    hook('finish');assert native_config.read_text()=='value=retain-on-restore\n' and not (payload_dir/'alpha.so').exists()
    # Post-reflash partial bundle uninstall: targets restored to OEM without .org backups, payloads still on persist.
    shutil.rmtree(store/'bundle-example')
    if payload_dir.exists():shutil.rmtree(payload_dir)
    for path in [config,second,target]:
        org=path.with_name(path.name+'.org')
        if org.exists():org.unlink()
    write(config,stock);write(second,stock);write(target,'value = 10;\n')
    call(['action','bundle-example','install']);assert (payload_dir/'alpha.so').exists()
    for path in [config,second,target]:
        org=path.with_name(path.name+'.org')
        if org.exists():org.unlink()
    write(config,stock);write(second,stock);write(target,'value = 10;\n')
    deep=subprocess.run(['/bin/sh',str(store/'bundle-example/package/tweaks/bundle-example/run.sh'),'status'],env=dict(os.environ,MZD_WORKER_DIRECT='1',MZD_SETTINGS_FILE=str(store/'bundle-example/package/settings.conf')),capture_output=True,text=True,timeout=limit(30))
    assert deep.returncode==0 and deep.stdout=='broken\n',(deep.returncode,deep.stdout,deep.stderr)
    call(['action','bundle-example','uninstall'])
    assert not payload_dir.exists() and not (store/'bundle-example').exists()
    assert config.read_text()==stock and second.read_text()==stock and target.read_text()=='value = 10;\n'
    # Generic loader_service and dir components.
    svc_snippet='        <service type="process" name="demo_tool" path="/tmp/demo_tool" autorun="yes" reset_board="no">\n            <dependency type="service" value="jciMMUI"/>\n        </service>\n'
    write(folder/'assets/res_dir/a.txt', 'bundled-a\n')
    write(folder/'assets/res_dir/sub/b.txt', 'bundled-b\n')
    ext_table=(table
        + 'loader_service\t-\tassets/demo_tool.service.xml\tdemo_tool\t-\n'
        + f'dir\t{bp(payload_dir)}/res_dir\tassets/res_dir\t-\t-\n')
    write(folder/'manifest.conf', m)
    write(folder/'components.tsv', ext_table)
    if os.environ.get('CMU_TEST_BUSYBOX'):
        bb_path=shutil.which('busybox');assert bb_path,'BusyBox requested but missing.'
        real_rm=shlex.quote(bp(bb_path))+' rm'
        real_mv=shlex.quote(bp(bb_path))+' mv'
    else:
        rm_path=shutil.which('rm');assert rm_path,'rm missing.'
        mv_path=shutil.which('mv');assert mv_path,'mv missing.'
        real_rm=shlex.quote(bp(rm_path))
        real_mv=shlex.quote(bp(mv_path))
    # Malformed loader_service snippets (leading comment, trailing blank line, empty) are refused before writes.
    for bad_name, bad_snippet in [
        ('leading-comment', '<!-- comment -->\n' + svc_snippet),
        ('trailing-blank', svc_snippet + '\n'),
        ('empty', ''),
    ]:
        write(folder/'assets/demo_tool.service.xml', bad_snippet)
        r_bad=call(['action','bundle-example','install'], 1)
        assert not payload_dir.exists() and config.read_text()==stock and second.read_text()==stock, (bad_name, r_bad.stdout, r_bad.stderr)
    write(folder/'assets/demo_tool.service.xml', svc_snippet)
    # Dir install rollback removes staged res_dir when a later component write fails.
    write(bins/'mv', f'#!/bin/sh\nfor value do case "$value" in {shlex.quote(bp(target))}.mzd-restore-*) exit 1 ;; esac; done\nexec {real_mv} "$@"\n')
    call(['action','bundle-example','install'], 1)
    assert not payload_dir.exists() and config.read_text()==stock and second.read_text()==stock and target.read_text()=='value = 10;\n'
    (bins/'mv').unlink()
    call(['action','bundle-example','uninstall'])
    # An interrupted removal during install rollback never leaves a partial res_dir.
    rm_sentinel=base/'fail-rollback-rm'
    write(rm_sentinel,'1\n')
    write(bins/'mv', f'#!/bin/sh\nfor value do case "$value" in {shlex.quote(bp(target))}.mzd-restore-*) exit 1 ;; esac; done\nexec {real_mv} "$@"\n')
    write(bins/'rm', (
        '#!/bin/sh\n'
        'for value do case "$value" in\n'
        f'{shlex.quote(bp(payload_dir/"res_dir"))}|{shlex.quote(bp(payload_dir/"res_dir"))}.mzd-restore-*)\n'
        f'  if [ -f {shlex.quote(bp(rm_sentinel))} ]; then {real_rm} -f {shlex.quote(bp(rm_sentinel))} "$value/a.txt"; exit 1; fi ;;\n'
        'esac; done\n'
        f'exec {real_rm} "$@"\n'
    ))
    call(['action','bundle-example','install'], 2)
    (bins/'mv').unlink();(bins/'rm').unlink()
    assert not rm_sentinel.exists(),'Injected removal failure must have run'
    assert not (payload_dir/'res_dir').exists()
    call(['action','bundle-example','uninstall'])
    assert not payload_dir.exists() and config.read_text()==stock and second.read_text()==stock
    call(['action','bundle-example','install'])
    assert 'name="demo_tool"' in config.read_text() and '<!-- mzd-service:demo_tool -->' in config.read_text()
    assert 'name="demo_tool"' in second.read_text()
    assert (payload_dir/'res_dir/a.txt').read_text()=='bundled-a\n'
    assert (payload_dir/'res_dir/sub/b.txt').read_text()=='bundled-b\n'
    assert call(['action','bundle-example','status']).stdout.strip()=='installed'
    # Drift in owned dir marks deep status broken.
    write(payload_dir/'res_dir/extra.txt', 'drift\n')
    deep_drift=subprocess.run(['/bin/sh',str(store/'bundle-example/package/tweaks/bundle-example/run.sh'),'status'],env=dict(os.environ,MZD_WORKER_DIRECT='1',MZD_SETTINGS_FILE=str(store/'bundle-example/package/settings.conf')),capture_output=True,text=True,timeout=limit(30))
    assert deep_drift.returncode==0 and deep_drift.stdout=='broken\n',(deep_drift.returncode,deep_drift.stdout,deep_drift.stderr)
    (payload_dir/'res_dir/extra.txt').unlink()
    # Partial dir:uninstall failure rolls back (exit 1, not critical exit 2) and restores res_dir.
    rm_sentinel=base/'fail-dir-rm'
    write(rm_sentinel,'1\n')
    write(bins/'rm', (
        '#!/bin/sh\n'
        'target=""\n'
        'for arg do target="$arg"; done\n'
        f'case "$target" in {shlex.quote(bp(payload_dir/"res_dir"))}.mzd-restore-*) match=1 ;; *) match=0 ;; esac\n'
        f'if [ -f {shlex.quote(bp(rm_sentinel))} ] && [ "$match" = 1 ]; then\n'
        f'  {real_rm} -f {shlex.quote(bp(rm_sentinel))} "$target/a.txt"\n'
        '  exit 1\n'
        'fi\n'
        f'exec {real_rm} "$@"\n'
    ))
    call(['action','bundle-example','uninstall'], 1)
    (bins/'rm').unlink()
    assert not rm_sentinel.exists(),'Injected removal failure must have run'
    assert (payload_dir/'res_dir/a.txt').read_text()=='bundled-a\n'
    assert (payload_dir/'res_dir/sub/b.txt').read_text()=='bundled-b\n'
    deep_rb=subprocess.run(['/bin/sh',str(store/'bundle-example/package/tweaks/bundle-example/run.sh'),'status'],env=dict(os.environ,MZD_WORKER_DIRECT='1',MZD_SETTINGS_FILE=str(store/'bundle-example/package/settings.conf')),capture_output=True,text=True,timeout=limit(30))
    assert deep_rb.returncode==0 and deep_rb.stdout=='installed\n',(deep_rb.returncode,deep_rb.stdout,deep_rb.stderr)
    # Leftover *.mzd-restore-<digits> directory is tolerated by status and removed by uninstall.
    write(payload_dir/'res_dir.mzd-restore-12345/stale.txt', 'stale\n')
    deep_tmp=subprocess.run(['/bin/sh',str(store/'bundle-example/package/tweaks/bundle-example/run.sh'),'status'],env=dict(os.environ,MZD_WORKER_DIRECT='1',MZD_SETTINGS_FILE=str(store/'bundle-example/package/settings.conf')),capture_output=True,text=True,timeout=limit(30))
    assert deep_tmp.returncode==0 and deep_tmp.stdout=='installed\n',(deep_tmp.returncode,deep_tmp.stdout,deep_tmp.stderr)
    call(['action','bundle-example','uninstall'])
    assert not payload_dir.exists() and config.read_text()==stock and second.read_text()==stock
    # Leftover *.mzd-restore-<digits> directory is cleaned cleanly by reset hook.
    call(['action','bundle-example','install'])
    write(payload_dir/'res_dir.mzd-restore-12345/stale.txt', 'stale\n')
    saved_ext=store/'bundle-example/package';saved_ext_tweak=saved_ext/'tweaks/bundle-example'
    shutil.rmtree(archive);archive.mkdir()
    write(reset,'ROOT='+shlex.quote(bp(saved_ext))+'\nHERE='+shlex.quote(bp(saved_ext_tweak))+'\nMZD_SETTINGS_FILE='+shlex.quote(bp(saved_ext/'settings.conf'))+'\nACTION=run\nMZD_RESET_DIR='+shlex.quote(bp(archive))+'\nMZD_SYSTEM='+shlex.quote(bp(system))+'\n. "$ROOT/lib/bundle.sh"\nmzd_bundle_reset_main "$1"\n')
    hook('check');hook('prepare')
    for path in [config,second,target]:shutil.copyfile(path.with_name(path.name+'.org'),path)
    # An interrupted removal never leaves a partial res_dir, so even a strict rerun completes.
    write(rm_sentinel,'1\n')
    write(bins/'rm', (
        '#!/bin/sh\n'
        'for value do case "$value" in\n'
        f'{shlex.quote(bp(payload_dir/"res_dir.mzd-restore-12345"))}*) ;;\n'
        f'{shlex.quote(bp(payload_dir/"res_dir"))}|{shlex.quote(bp(payload_dir/"res_dir"))}.mzd-restore-*)\n'
        f'  if [ -f {shlex.quote(bp(rm_sentinel))} ]; then {real_rm} -f {shlex.quote(bp(rm_sentinel))} "$value/a.txt"; exit 1; fi ;;\n'
        'esac; done\n'
        f'exec {real_rm} "$@"\n'
    ))
    hook('finish',2);(bins/'rm').unlink()
    assert not rm_sentinel.exists(),'Injected removal failure must have run'
    assert not (payload_dir/'res_dir').exists() and list(payload_dir.glob('res_dir.mzd-restore-*'))
    hook('check');hook('prepare');hook('finish');assert not payload_dir.exists()
    # Restoring reset archives and removes an altered dir and a stray directory.
    shutil.rmtree(store/'bundle-example')
    call(['action','bundle-example','install'])
    write(payload_dir/'res_dir/altered.txt', 'drift\n')
    write(payload_dir/'stray_dir/x.txt', 'stray\n')
    saved_ext=store/'bundle-example/package';saved_ext_tweak=saved_ext/'tweaks/bundle-example'
    shutil.rmtree(archive);archive.mkdir()
    write(reset,'ROOT='+shlex.quote(bp(saved_ext))+'\nHERE='+shlex.quote(bp(saved_ext_tweak))+'\nMZD_SETTINGS_FILE='+shlex.quote(bp(saved_ext/'settings.conf'))+'\nACTION=run\nMZD_RESET_DIR='+shlex.quote(bp(archive))+'\nMZD_SYSTEM='+shlex.quote(bp(system))+'\n. "$ROOT/lib/bundle.sh"\nmzd_bundle_reset_main "$1"\n')
    hook_restoring('check');hook_restoring('prepare')
    assert (archive/'stray-1/x.txt').read_text()=='stray\n'
    for path in [config,second,target]:shutil.copyfile(path.with_name(path.name+'.org'),path)
    hook_restoring('finish');assert not payload_dir.exists()
    shutil.rmtree(store/'bundle-example')
    # Foreign service with same name is refused before any write.
    foreign_cfg=stock.replace('</services>', '    <service type="process" name="demo_tool" path="/other/demo_tool"/>\n</services>')
    write(config, foreign_cfg)
    call(['action','bundle-example','install'], 1)
    assert not payload_dir.exists() and config.read_text()==foreign_cfg
    write(config, stock)
    print('COMPONENT_BUNDLES_PASSED:',checks,'controller/reset checks; distinct services, mixed commit/rollback, critical payload retention, custom payload upgrades, settings config, block/warning, saved uninstall, loader_service/dir and owned reset.')
