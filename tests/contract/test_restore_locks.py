"""Restore real saved SSH/patch workers while retaining all operation locks."""
from pathlib import Path
import hashlib,os,re,shlex,shutil,subprocess,tempfile

ROOT=Path(__file__).resolve().parents[2]
checks=0

# MZD_TEST_SHARD=k/n runs only every n-th scenario of each list, starting at k (0 <= k < n), so n runs with
# k = 0..n-1 run every scenario exactly once (tools/test-in-container.sh runs them in parallel). Unset: all.
def shard(scenarios):
    spec=os.environ.get('MZD_TEST_SHARD','')
    if not spec:return scenarios
    k,n=(int(v) for v in spec.split('/'))
    assert 0<=k<n,'MZD_TEST_SHARD must be k/n with 0 <= k < n: '+spec
    return scenarios[k::n]

def write(path,text):
    path.parent.mkdir(parents=True,exist_ok=True)
    path.write_text(text,encoding='utf-8',newline='\n');path.chmod(0o755)

def patch_original(text):
    lines=[];in_hunk=False
    for line in text.splitlines(keepends=True):
        if line.startswith('@@ '):
            start=int(re.match(r'@@ -(\d+)',line).group(1))
            while len(lines)<start-1:lines.append('// fixture gap\n')
            in_hunk=True
        elif in_hunk and line[:1] in [' ','-']:lines.append(line[1:])
    return ''.join(lines)

for scenario in shard(['current','saved-old-status','saved-old-status-warning','mixed-gui','mixed-gui-extra-edit','mixed-gui-all','mixed-gui-api5','remaining-payload','changed-target']):
 with tempfile.TemporaryDirectory(prefix='mzd-restore-locks-') as temporary:
    base=Path(temporary);usb=base/'usb';internal=base/'internal';persist=internal/'persist';resources=internal/'resources';bins=base/'bin';locks=base/'locks'
    for folder in [internal,persist,resources,bins,locks]:folder.mkdir(parents=True,exist_ok=True)
    shutil.copytree(ROOT/'usb/lib',usb/'lib')
    for id_ in ['ssh','restore-system']+(['tetris'] if scenario.startswith('mixed-gui') else []):shutil.copytree(ROOT/'usb/tweaks'/id_,usb/'tweaks'/id_)
    shutil.copytree(ROOT/'development/examples/patch',usb/'tweaks/patch-example')
    if scenario=='mixed-gui-all':
        shutil.copytree(ROOT/'usb/tweaks/wallpaper-manager',usb/'tweaks/wallpaper-manager')
        shutil.copytree(ROOT/'development/examples/shim',usb/'tweaks/shim-example')
    write(usb/'installer.sh',(ROOT/'usb/installer.sh').read_text())
    startup=internal/'stage_wifi.sh';list_target=internal/'List2Ctrl.js';version=base/'version';mounts=base/'mounts';watchdog=base/'watchdog';running=internal/'ssh-runtime';events=base/'events'
    originals={startup:'#!/bin/sh\n\n',list_target:patch_original((usb/'tweaks/patch-example/assets/change.patch').read_text())}
    # GUI consumers add their Factory Reset recovery hook here; no .org backup is involved.
    recovery=internal/'start_normal_mode.sh';recovery_original='#!/bin/sh\n# stock boot\n';write(recovery,recovery_original)
    if scenario=='mixed-gui-all':
        stock='<services>\n    <service name="jciMMUI" path="/jci/mmui/example.so">\n        <dependency value="other"/>\n    </service>\n</services>\n'
        originals.update({internal/'sm.conf':stock,internal/'sm_WCP.conf':stock})
        elf=bytearray(52);elf[:7]=b'\x7fELF\x01\x01\x01';elf[16:20]=b'\x03\x00\x28\x00';elf[37]=2;elf[39]=5
        asset=usb/'tweaks/shim-example/assets/shim-example.so';asset.parent.mkdir(exist_ok=True);asset.write_bytes(elf)
    for path,content in originals.items():write(path,content)
    write(version,'JCI_SW_VER="MAZ_CMU-150_74.00.324"\n');write(watchdog,'1\n')
    write(mounts,f'/dev/sdb1 {usb} vfat rw 0 0\n/dev/mmcblk0p1 {internal} ext3 rw 0 0\n/dev/mmcblk0p2 {resources} ext3 rw 0 0\n/dev/mmcblk0p3 {persist} ext3 rw 0 0\n')
    replacements={'MZD_SHIM_ROOT=/':'MZD_SHIM_ROOT='+str(internal),'/jci/version.ini':str(version),'/jci/scripts/stage_wifi.sh':str(startup),'/jci/scripts/start_normal_mode.sh':str(recovery),'/tmp/mnt/resources':str(resources),'/tmp/mnt/data_persist':str(persist),'/tmp/mnt/data':str(internal/'data'),'MZD_GUI_STARTUP_MOUNT=/':'MZD_GUI_STARTUP_MOUNT='+str(internal),'/tmp/mzd-ssh':str(running),'/proc/mounts':str(mounts),'/sys/class/gpio/Watchdog\\ Disable/value':str(watchdog),'/tmp/mzd-restore-system.lock':str(locks/'restore'),'/tmp/mzd-packages.lock':str(locks/'packages'),"EXPORT_SOURCE='/jci'":"EXPORT_SOURCE="+shlex.quote(str(internal))}
    for path in usb.rglob('*.sh'):
        source=path.read_text()
        for old,new in replacements.items():source=source.replace(old,new)
        source=source.replace('LOCK="/tmp/mzd-$LOCK_GROUP-tweak.lock"','LOCK="'+str(locks)+'/$LOCK_GROUP"')
        source=source.replace('mzd_system_remount_rw / ||','mzd_system_remount_rw '+str(internal)+' ||')
        source=source.replace('/tmp/mnt/sd[a-z][0-9]*|/mnt/sd[a-z][0-9]*',shlex.quote(str(usb)))
        write(path,source.replace('#!/bin/sh\n','#!/bin/sh\nPATH='+shlex.quote(str(bins)+':/usr/bin:/bin')+'\nexport PATH\n',1))
    for id_,target in [('ssh',startup),('patch-example',list_target)]:
        path=usb/'tweaks'/id_/'manifest.conf';text=path.read_text()
        text=re.sub(r'^target=.*$','target='+str(target),text,flags=re.M)
        text=re.sub(r'^oem_backup_md5=.*$','oem_backup_md5='+hashlib.md5(originals[target].encode()).hexdigest(),text,flags=re.M)
        write(path,text)
    if scenario=='mixed-gui-all':
        path=usb/'tweaks/shim-example/manifest.conf';text=path.read_text()
        for key,value in {'target':str(internal/'sm.conf'),'oem_backup_md5':hashlib.md5(stock.encode()).hexdigest(),'shim_extra_targets':str(internal/'sm_WCP.conf')+':'+hashlib.md5(stock.encode()).hexdigest()}.items():text=re.sub('^'+key+'=.*$',key+'='+value,text,flags=re.M)
        write(path,text)
    path=usb/'tweaks/ssh/managed-paths.tsv';write(path,path.read_text().replace('/tmp/mnt/data_persist',str(persist)))
    path=usb/'tweaks/restore-system/manifest.conf';write(path,path.read_text().replace('target=/jci','target='+str(internal)))
    write(usb/'tweaks/ssh/assets/service.sh',f'''#!/bin/sh
case "$1" in
 check|check-auth) exit 0;;
 boot) mkdir -p {running};echo $$ > {running}/owned
  # Like the real supervisor, stay alive until stopped: run.sh treats an exited start process as failed.
  while read -r pid 2>/dev/null < {running}/owned && [ "$pid" = $$ ];do sleep 1;done;;
 status) [ -f {running}/owned ];;
 stop) rm -f {running}/owned;rmdir {running};;
 *) exit 1;;
esac
''')
    for name in ['mount','sync','lua','setsid']:write(bins/name,'#!/bin/sh\nexit 0\n')
    write(bins/'df','#!/bin/sh\nprintf "Filesystem 1024-blocks Used Available Capacity Mounted\\nfixture 1000000 1000 999000 1%% fixture\\n"\n')
    for name in ['reboot','sshd','killall','iptables']:write(bins/name,'#!/bin/sh\nexit 91\n')
    gs_path=usb/'lib/gui-services.sh'
    write(gs_path,gs_path.read_text()+'\nmzd_gui_services_stop() { :; }\nmzd_gui_services_start() { :; }\n')
    if scenario.startswith('mixed-gui'):
        (internal/'data/integration').mkdir(parents=True)
        write(mounts,mounts.read_text()+f'/dev/mmcblk0p4 {internal}/data ext3 rw 0 0\n')
        for path in usb.rglob('manifest.conf'):write(path,path.read_text().replace('/tmp/mnt/data_persist',str(persist)))
        path=usb/'lib/gui-services.sh'
        write(path,path.read_text()+'\nmzd_gui_services_stop() { :; }\nmzd_gui_services_start() { :; }\n')
    def call(*args,code=0):
        global checks
        result=subprocess.run(['/bin/sh',str(usb/'installer.sh'),*args],capture_output=True,text=True,timeout=60)
        assert result.returncode==code,(scenario,args,result.returncode,result.stdout,result.stderr,[p.read_text() for p in (usb/'reports').rglob('run.log')])
        checks+=1;return result
    call('action','ssh','install');call('action','patch-example','install')
    if scenario.startswith('mixed-gui'):
        call('action','tetris','install')
        assert recovery.read_text()!=recovery_original and not Path(str(recovery)+'.org').exists()
    if scenario=='mixed-gui-all':
        call('action','wallpaper-manager','install');call('action','shim-example','install')
        assert (persist/'mzd-tweaks/shims/shim-example/shim-example.so').is_file()
        assert 'shim-example.so' in (internal/'sm.conf').read_text()
    store=persist/'mzd-tweaks/installed'
    for path,content in originals.items():assert path.read_text()!=content and Path(str(path)+'.org').read_text()==content
    if scenario=='current':
        # Even a restoring state must reject a foreign, unrecorded lock.
        group=re.search(r'^lock_group=(.+)$',(usb/'tweaks/patch-example/manifest.conf').read_text(),re.M).group(1)
        foreign_lock=locks/group;foreign_lock.mkdir()
        report=base/'foreign-report';write(report/'system/locks','')
        env=dict(os.environ,MZD_WORKER_DIRECT='1',MZD_PACKAGE_STATE='restoring',MZD_REPORT=str(report),MZD_SYSTEM=str(report/'system'))
        refused=subprocess.run(['/bin/sh',str(usb/'tweaks/patch-example/run.sh'),'status'],env=env,capture_output=True,text=True)
        assert refused.returncode==1 and 'Target is busy' in refused.stderr
        assert foreign_lock.is_dir();foreign_lock.rmdir();checks+=1
    if scenario not in ['current','mixed-gui','mixed-gui-extra-edit','mixed-gui-all']:
        # A real saved status implementation with the historical unconditional
        # busy refusal: worker, patch inspection and reset hooks remain real.
        for id_ in ['ssh','patch-example']:
            path=store/id_/'package/lib/status.sh'
            legacy=path.read_text()
            start=legacy.index('# Restore retains its own target locks')
            end=legacy.index('mzd_read_status() (',start)
            legacy=legacy[:start]+legacy[end:]
            legacy=legacy.replace('    status_restore_report=${MZD_REPORT:-}; status_restore_system=${MZD_SYSTEM:-}\n','')
            legacy=legacy.replace('mzd_status_lock_available ||','[ ! -e "$LOCK" ] ||')
            if scenario=='saved-old-status-warning':legacy+='\nprintf "Saved helper diagnostic.\\n" >&2\n'
            write(path,legacy)
        if scenario in ['remaining-payload','changed-target']:
            path=store/'ssh/package/tweaks/ssh/reset.sh'
            mutation=('mkdir -p '+str(persist/'mzd-tweaks/ssh')+';echo leftover > '+str(persist/'mzd-tweaks/ssh/foreign')) if scenario=='remaining-payload' else 'echo changed > '+str(list_target)
            write(path,path.read_text()+'\nif [ "$1" = finish ];then '+mutation+';fi\n')
        # Record these as a legitimately installed old package, not corruption.
        for entry in store.iterdir():
            command='. "$1";mzd_package_inventory "$2" > "$2/package.files"'
            subprocess.run(['/bin/sh','-c',command,'inventory',str(usb/'lib/packages.sh'),str(entry)],check=True)
    if scenario=='mixed-gui-extra-edit':
        path=store/'tetris/package/tweaks/tetris/reset.sh'
        write(path,path.read_text()+'\nif [ "$1" = prepare ];then printf "# foreign edit\\n" >> '+str(startup)+';fi\n')
        entry=store/'tetris'
        subprocess.run(['/bin/sh','-c','. "$1";mzd_package_inventory "$2" > "$2/package.files"','inventory',str(usb/'lib/packages.sh'),str(entry)],check=True)
    if scenario=='mixed-gui-api5':
        # A saved GUI API 5 installation started the shared services from /data/integration; its saved
        # reset hook removes exactly that legacy startup block from stage_wifi.sh beside the SSH hook.
        api6='sh /data_persist/mzd-tweaks/gui/runtime/service/supervisor.sh boot >/dev/null 2>&1 &'
        api5='sh /data/integration/mzd-gui-runtime/service/supervisor.sh boot >/dev/null 2>&1 &'
        assert startup.read_text().count(api6)==1 and '# MZD v74 SSH' in startup.read_text()
        write(startup,startup.read_text().replace(api6,api5))
        entry=store/'tetris'
        saved=entry/'package/lib/gui-services.sh';text=saved.read_text()
        script6='MZD_GUI_STARTUP_SCRIPT=/mzd-tweaks/gui/runtime/service/supervisor.sh\n'
        assert text.count(api6)==1 and text.count(script6)==1
        write(saved,text.replace(api6,api5).replace(script6,'MZD_GUI_STARTUP_SCRIPT=/mzd-gui-runtime/service/supervisor.sh\n'))
        subprocess.run(['/bin/sh','-c','. "$1";mzd_package_inventory "$2" > "$2/package.files"','inventory',str(usb/'lib/packages.sh'),str(entry)],check=True)
    result=call('action','restore-system','run',code=0 if scenario in ['current','saved-old-status','saved-old-status-warning','mixed-gui','mixed-gui-all','mixed-gui-api5'] else 1 if scenario=='mixed-gui-extra-edit' else 2)
    assert not list(locks.iterdir()),(scenario,list(locks.iterdir()))
    if scenario in ['current','saved-old-status','saved-old-status-warning','mixed-gui','mixed-gui-all','mixed-gui-api5']:
        assert (not store.exists() or not list(store.iterdir())) and not running.exists() and not (persist/'mzd-tweaks/ssh').exists()
        if scenario=='mixed-gui-all':
            assert not (persist/'mzd-tweaks/shims/shim-example').exists()
            assert not (persist/'mzd-tweaks/gui').exists()
            assert not (internal/'data/integration/developer_mode_GuiConfig.js').exists()
            assert not (persist/'mzd-tweaks/gui-provider').exists()
        assert recovery.read_text()==recovery_original
        if scenario=='mixed-gui-api5':
            assert '/mzd-gui-runtime/' not in startup.read_text() and not (persist/'mzd-tweaks/gui-provider').exists()
        for path,content in originals.items():assert path.read_text()==content and not Path(str(path)+'.org').exists()
        if scenario in ['saved-old-status','saved-old-status-warning']:assert any('Verified restored paths for saved worker' in p.read_text() for p in (usb/'reports').rglob('run.log'))
    else:
        assert list(store.iterdir()) and all(Path(str(path)+'.org').exists() for path in originals)
        if scenario=='mixed-gui-extra-edit':assert 'A target or backup changed after preflight' in result.stderr
        else:assert 'Do NOT reboot' in result.stderr

for reflash_scenario in shard(['post-reflash-intact','post-reflash-wiped','post-reflash-missing-integration','post-reflash-old-frozen-intact','post-reflash-old-frozen-wiped','post-reflash-api5-wiped','post-reflash-api5-missing-integration','post-reflash-api5-partial-modules','post-reflash-orphan-gui','post-reflash-corrupt-receipt','post-reflash-partial-hook','post-reflash-foreign-hook','post-reflash-modified-module','post-reflash-modified-shim']):
  with tempfile.TemporaryDirectory(prefix='mzd-reflash-restore-') as temporary:
    base=Path(temporary);usb=base/'usb';internal=base/'internal';persist=internal/'persist';resources=internal/'resources';bins=base/'bin';locks=base/'locks'
    for folder in [internal,persist,resources,bins,locks,internal/'data/integration']:folder.mkdir(parents=True,exist_ok=True)
    shutil.copytree(ROOT/'usb/lib',usb/'lib')
    for id_ in ['restore-system','tetris','wallpaper-manager']:shutil.copytree(ROOT/'usb/tweaks'/id_,usb/'tweaks'/id_)
    shutil.copytree(ROOT/'development/examples/patch',usb/'tweaks/patch-example')
    shutil.copytree(ROOT/'development/examples/bundle',usb/'tweaks/hybrid-bundle')
    write(usb/'installer.sh',(ROOT/'usb/installer.sh').read_text())
    startup=internal/'stage_wifi.sh';list_target=internal/'List2Ctrl.js';sm_conf=internal/'sm.conf';sm_wcp=internal/'sm_WCP.conf';bundle_target=internal/'bundle-target.js';recovery=internal/'start_normal_mode.sh'
    version=base/'version';mounts=base/'mounts';watchdog=base/'watchdog'
    stock_sm='<services>\n    <service name="jciMMUI" path="/jci/mmui/example.so">\n        <dependency value="other"/>\n    </service>\n</services>\n'
    originals={
        startup:'#!/bin/sh\n\n',
        list_target:patch_original((usb/'tweaks/patch-example/assets/change.patch').read_text()),
        sm_conf:stock_sm,
        sm_wcp:stock_sm,
        bundle_target:'value = 10;\n',
        recovery:'#!/bin/sh\n# stock boot\n',
    }
    for path,content in originals.items():write(path,content)
    write(version,'JCI_SW_VER="MAZ_CMU-150_74.00.324"\n');write(watchdog,'1\n')
    write(mounts,f'/dev/sdb1 {usb} vfat rw 0 0\n/dev/mmcblk0p1 {internal} ext3 ro 0 0\n/dev/mmcblk0p2 {resources} ext3 ro 0 0\n/dev/mmcblk0p3 {persist} ext3 rw 0 0\n/dev/mmcblk0p4 {internal}/data ext3 rw 0 0\n')
    # Configure hybrid-bundle with components.tsv, config, and gui_api + gui_service.
    hb=usb/'tweaks/hybrid-bundle'
    elf=bytearray(52);elf[:7]=b'\x7fELF\x01\x01\x01';elf[16:20]=b'\x03\x00\x28\x00';elf[37]=2;elf[39]=5
    for name in ['alpha','beta']:(hb/'assets'/(name+'.so')).write_bytes(bytes(elf)+name.encode())
    write(hb/'assets/change.patch','--- target.data\n+++ target.data\n@@ -1 +1 @@\n-value = 10;\n+value = 20;\n')
    write(hb/'assets/libpatch.conf','aa_psk = default\n')
    write(hb/'assets/view.html','<html><body>Hybrid</body></html>\n')
    write(hb/'assets/resident.js','window.MzdHybrid={};\n')
    write(hb/'assets/service.lua','return function() return {request=function() return {} end} end\n')
    hb_table='\n'.join(l for l in (hb/'components.tsv').read_text().splitlines() if not l.startswith('config\t'))+'\n'
    hb_table=hb_table.replace('/jci/sm/sm.conf',str(sm_conf)).replace('/jci/sm/sm_WCP.conf',str(sm_wcp)).replace('74d9fc389b74fb01d0cfc2615a82c782',hashlib.md5(stock_sm.encode()).hexdigest()).replace('030e918f5d6edcd62d196ee37b86fe99',hashlib.md5(stock_sm.encode()).hexdigest()).replace('/tmp/mnt/data_persist',str(persist)).replace('bundle-example','hybrid-bundle')
    hb_table+='patch\t'+str(bundle_target)+'\tassets/change.patch\t-\t'+hashlib.md5(originals[bundle_target].encode()).hexdigest()+'\n'
    write(hb/'components.tsv',hb_table)
    hb_manifest=(hb/'manifest.conf').read_text().replace('id=bundle-example','id=hybrid-bundle').replace('/jci/sm/sm.conf',str(sm_conf)).replace('74d9fc389b74fb01d0cfc2615a82c782',hashlib.md5(stock_sm.encode()).hexdigest())
    hb_manifest+='config.libpatch.path='+str(persist/'mzd-tweaks/shims/hybrid-bundle/libpatch.conf')+'\nconfig.libpatch.source=assets/libpatch.conf\ngui_api=6\ngui_menu_path=\ngui_label=Hybrid\ngui_entrypoint=assets/view.html\ngui_resident=assets/resident.js\ngui_service=assets/service.lua\n'
    write(hb/'manifest.conf',hb_manifest)
    pm=(usb/'tweaks/patch-example/manifest.conf')
    pm_text=re.sub(r'^target=.*$','target='+str(list_target),pm.read_text(),flags=re.M)
    pm_text=re.sub(r'^oem_backup_md5=.*$','oem_backup_md5='+hashlib.md5(originals[list_target].encode()).hexdigest(),pm_text,flags=re.M)
    write(pm,pm_text)
    write(usb/'tweaks/restore-system/manifest.conf',(usb/'tweaks/restore-system/manifest.conf').read_text().replace('target=/jci','target='+str(internal)))
    for mpath in usb.rglob('manifest.conf'):write(mpath,mpath.read_text().replace('/tmp/mnt/data_persist',str(persist)))
    replacements={'MZD_SHIM_ROOT=/':'MZD_SHIM_ROOT='+str(internal),'/jci/version.ini':str(version),'/jci/scripts/stage_wifi.sh':str(startup),'/jci/scripts/start_normal_mode.sh':str(recovery),'/tmp/mnt/resources':str(resources),'/tmp/mnt/data_persist':str(persist),'/tmp/mnt/data':str(internal/'data'),'MZD_GUI_STARTUP_MOUNT=/':'MZD_GUI_STARTUP_MOUNT='+str(internal),'/tmp/mzd-stage_wifi-tweak.lock':str(locks/'stage_wifi'),'/tmp/mzd-gui-extension.lock':str(locks/'gui'),'/proc/mounts':str(mounts),'/sys/class/gpio/Watchdog\\ Disable/value':str(watchdog),'/tmp/mzd-restore-system.lock':str(locks/'restore'),'/tmp/mzd-packages.lock':str(locks/'packages'),"EXPORT_SOURCE='/jci'":"EXPORT_SOURCE="+shlex.quote(str(internal))}
    for path in usb.rglob('*.sh'):
        source=path.read_text()
        for old,new in replacements.items():source=source.replace(old,new)
        source=source.replace('LOCK="/tmp/mzd-$LOCK_GROUP-tweak.lock"','LOCK="'+str(locks)+'/$LOCK_GROUP"')
        source=source.replace('mzd_system_remount_rw / ||','mzd_system_remount_rw '+str(internal)+' ||')
        source=source.replace('/tmp/mnt/sd[a-z][0-9]*|/mnt/sd[a-z][0-9]*',shlex.quote(str(usb)))
        write(path,source.replace('#!/bin/sh\n','#!/bin/sh\nPATH='+shlex.quote(str(bins)+':/usr/bin:/bin')+'\nexport PATH\n',1))
    write(bins/'mount',f'#!/bin/sh\n[ "$1" = -o ] || exit 90\nawk -v p="$3" -v mode="$2" \'{{$4=($2==p?(mode=="rw,remount"?"rw":"ro"):$4);print}}\' {shlex.quote(str(mounts))} > {shlex.quote(str(base/"mounts.next"))}\nmv {shlex.quote(str(base/"mounts.next"))} {shlex.quote(str(mounts))}\n')
    for name in ['sync','lua','setsid']:write(bins/name,'#!/bin/sh\nexit 0\n')
    write(bins/'df','#!/bin/sh\nprintf "Filesystem 1024-blocks Used Available Capacity Mounted\\nfixture 1000000 1000 999000 1%% fixture\\n"\n')
    for name in ['reboot','sshd','killall','iptables']:write(bins/name,'#!/bin/sh\nexit 91\n')
    gs_path=usb/'lib/gui-services.sh'
    write(gs_path,gs_path.read_text()+'\nmzd_gui_services_stop() { :; }\nmzd_gui_services_start() { :; }\n')
    def rcall(*args,code=0):
        global checks
        r=subprocess.run(['/bin/sh',str(usb/'installer.sh'),*args],capture_output=True,text=True,timeout=60)
        assert r.returncode==code,(reflash_scenario,args,r.returncode,r.stdout,r.stderr,[p.read_text() for p in (usb/'reports').rglob('run.log')])
        checks+=1;return r
    rcall('action','tetris','install');rcall('action','wallpaper-manager','install');rcall('action','hybrid-bundle','install');rcall('action','patch-example','install')
    store=persist/'mzd-tweaks/installed'
    retained_wp=persist/'mzd-tweaks/gui-data/wallpaper-manager/user-note.txt';write(retained_wp,'keep-wp\n')
    retained_hb=persist/'mzd-tweaks/shims/hybrid-bundle/libpatch.conf';write(retained_hb,'aa_psk = custom123\n')
    # Simulate firmware reflash: restore all system targets to stock OEM and remove all .org backups.
    for path,content in originals.items():
        write(path,content)
        org=Path(str(path)+'.org')
        if org.exists():org.unlink()
    if reflash_scenario in ['post-reflash-intact','post-reflash-old-frozen-intact','post-reflash-old-frozen-wiped']:
        subprocess.run(['/bin/sh','-c','. '+shlex.quote(str(usb/'lib/manifest.sh'))+'; . '+shlex.quote(str(usb/'lib/packages.sh'))+'; mzd_package_set_state '+shlex.quote(str(store/'tetris'))+' failed'],check=True)
    if reflash_scenario in ['post-reflash-old-frozen-intact','post-reflash-old-frozen-wiped']:
        for id_ in ['tetris','hybrid-bundle']:
            ge=store/id_/'package/lib/gui-extension.sh'
            gs=store/id_/'package/lib/gui-services.sh'
            write(ge,ge.read_text().replace('mzd_gui_locations "$mode"','mzd_gui_locations').replace('mzd_gui_locations remove','mzd_gui_locations').replace('mzd_gui_support "$mode"','mzd_gui_support remove').replace('mzd_gui_collect "$ID" "$mode"','mzd_gui_collect "$ID"').replace('mzd_gui_locations $remove_mode && mzd_gui_support $remove_mode','mzd_gui_locations && mzd_gui_support'))
            write(gs,gs.read_text().replace('mzd_gui_services_preflight() (\n    mode=${1:-install}','mzd_gui_services_preflight() (\n    mode=install'))
            subprocess.run(['/bin/sh','-c','. '+shlex.quote(str(usb/'lib/packages.sh'))+'; mzd_package_inventory '+shlex.quote(str(store/id_))+' > '+shlex.quote(str(store/id_/'package.files'))],check=True)
    integ=internal/'data/integration';gui=persist/'mzd-tweaks/gui'
    if reflash_scenario in ['post-reflash-api5-wiped','post-reflash-api5-missing-integration','post-reflash-api5-partial-modules']:
        # Saved MZD Tweaks 2.0.0 (GUI API 5) packages + provider + API 5 stage_wifi.sh block
        # where /data/integration/mzd-gui-runtime is gone, forcing saved reset hooks to fail
        # and retry via the current verified 2.1.x reset helper.
        api6_cmd='sh /data_persist/mzd-tweaks/gui/runtime/service/supervisor.sh boot >/dev/null 2>&1 &'
        api5_cmd='sh /data/integration/mzd-gui-runtime/service/supervisor.sh boot >/dev/null 2>&1 &'
        write(startup,'#!/bin/sh\n# MZD shared GUI services\n'+api5_cmd+'\n\n')
        write(Path(str(startup)+'.org'),originals[startup])
        provider=persist/'mzd-tweaks/gui-provider'
        write(provider/'package/lib/gui-runtime/api.conf','api=5\n')
        if reflash_scenario=='post-reflash-api5-partial-modules':
            shutil.move(str(gui/'modules'),str(integ/'mzd-gui-modules'))
            shutil.move(str(gui/'registry.js'),str(integ/'mzd-gui-registry.js'))
            shutil.move(str(gui/'services.tsv'),str(integ/'mzd-gui-services.tsv'))
            write(integ/'mzd-gui-modules/tetris/assets/stray.txt','stray\n')
        elif reflash_scenario=='post-reflash-api5-missing-integration':
            shutil.rmtree(integ)
        else:
            for child in list(integ.iterdir()):
                if child.is_dir():shutil.rmtree(child)
                else:child.unlink()
        shutil.rmtree(gui)
        subprocess.run(['/bin/sh','-c','. '+shlex.quote(str(usb/'lib/packages.sh'))+'; mzd_package_inventory '+shlex.quote(str(provider))+' > '+shlex.quote(str(provider/'provider.files'))],check=True)
        for id_ in ['tetris','wallpaper-manager','hybrid-bundle']:
            entry=store/id_
            write(entry/'package/lib/gui-runtime/api.conf','api=5\n')
            ge=entry/'package/lib/gui-extension.sh'
            gs=entry/'package/lib/gui-services.sh'
            # Simulate real 2.0.0 saved hooks: /data/integration paths, no legacy-layout helper,
            # strict mzd_gui_locations (fails when /data/integration is missing), and mzd_gui_support
            # requiring MZD_GUI_RUNTIME whenever MZD_GUI_PROVIDER exists (so once the first retry
            # removes the provider, subsequent saved 2.0.0 hooks run directly when /data/integration exists).
            ge_text=ge.read_text()
            ge_text=ge_text.replace('MZD_GUI_DATA='+str(persist)+'/mzd-tweaks/gui\n','MZD_GUI_DATA=$MZD_GUI_INTEGRATION\n')
            ge_text=ge_text.replace('MZD_GUI_MODULES="$MZD_GUI_DATA/modules"\n','MZD_GUI_MODULES="$MZD_GUI_DATA/mzd-gui-modules"\n')
            ge_text=ge_text.replace('MZD_GUI_RUNTIME="$MZD_GUI_DATA/runtime"\n','MZD_GUI_RUNTIME="$MZD_GUI_DATA/mzd-gui-runtime"\n')
            ge_text=ge_text.replace('MZD_GUI_REGISTRY="$MZD_GUI_DATA/registry.js"\n','MZD_GUI_REGISTRY="$MZD_GUI_DATA/mzd-gui-registry.js"\n')
            ge_text=ge_text.replace('MZD_GUI_URL=/data_persist/mzd-tweaks/gui\n','MZD_GUI_URL=/data/integration\n')
            ge_text=ge_text.replace('MZD_GUI_MODULES_URL="$MZD_GUI_URL/modules"\n','MZD_GUI_MODULES_URL="$MZD_GUI_URL/mzd-gui-modules"\n')
            ge_text=ge_text.replace('    mzd_gui_use_legacy_layout "$HERE/../../lib/gui-runtime/api.conf" || :\n','')
            ge_text=ge_text.replace('mzd_gui_locations "$mode"','mzd_gui_locations').replace('mzd_gui_locations remove','mzd_gui_locations')
            ge_text=ge_text.replace(
                "    mzd_package_tree_ok \"$MZD_GUI_PROVIDER\" || mzd_gui_error 'GUI provider receipt is invalid.'\n",
                "    mzd_package_tree_ok \"$MZD_GUI_PROVIDER\" || exit 1\n    mzd_package_tree_ok \"$MZD_GUI_RUNTIME\" || exit 1\n",
            )
            write(ge,ge_text)
            gs_text=gs.read_text()
            gs_text=gs_text.replace('MZD_GUI_SERVICES="$MZD_GUI_DATA/services.tsv"\n','MZD_GUI_SERVICES="$MZD_GUI_DATA/mzd-gui-services.tsv"\n')
            gs_text=gs_text.replace(api6_cmd,api5_cmd).replace('MZD_GUI_STARTUP_SCRIPT=/mzd-tweaks/gui/runtime/service/supervisor.sh\n','MZD_GUI_STARTUP_SCRIPT=/mzd-gui-runtime/service/supervisor.sh\n')
            write(gs,gs_text)
            subprocess.run(['/bin/sh','-c','. '+shlex.quote(str(entry/'package/lib/manifest.sh'))+'; . '+shlex.quote(str(entry/'package/lib/packages.sh'))+'; mzd_package_paths '+shlex.quote(str(entry/'package/tweaks'/id_))+' > '+shlex.quote(str(entry/'paths.tsv'))+'; mzd_package_inventory '+shlex.quote(str(entry))+' > '+shlex.quote(str(entry/'package.files'))],check=True)
    if reflash_scenario in ['post-reflash-wiped']:
        for child in list(integ.iterdir()):
            if child.is_dir():shutil.rmtree(child)
            else:child.unlink()
    elif reflash_scenario in ['post-reflash-missing-integration','post-reflash-old-frozen-wiped']:
        shutil.rmtree(integ)
    elif reflash_scenario=='post-reflash-orphan-gui':
        for entry in list(store.iterdir()):shutil.rmtree(entry)
        shutil.rmtree(gui/'modules')
        for fn in ['alpha.so','beta.so']:(persist/'mzd-tweaks/shims/hybrid-bundle'/fn).unlink()
    elif reflash_scenario=='post-reflash-corrupt-receipt':
        write(store/'tetris/state.conf','corrupt=1\n')
    elif reflash_scenario=='post-reflash-partial-hook':
        write(startup,'#!/bin/sh\n# MZD shared GUI services\n')
    elif reflash_scenario=='post-reflash-foreign-hook':
        shutil.rmtree(persist/'mzd-tweaks/gui-provider')
        write(integ/'developer_mode_GuiConfig.js','// foreign hook\n')
    elif reflash_scenario=='post-reflash-modified-module':
        write(gui/'modules/tetris/assets/view.html','modified view\n')
    elif reflash_scenario=='post-reflash-modified-shim':
        write(persist/'mzd-tweaks/shims/hybrid-bundle/alpha.so','modified shim\n')
    expect_rc=0 if reflash_scenario in ['post-reflash-intact','post-reflash-wiped','post-reflash-missing-integration','post-reflash-old-frozen-intact','post-reflash-old-frozen-wiped','post-reflash-api5-wiped','post-reflash-api5-missing-integration','post-reflash-api5-partial-modules','post-reflash-orphan-gui','post-reflash-modified-module','post-reflash-modified-shim'] else 1
    scope_args=['scope=all'] if reflash_scenario=='post-reflash-api5-partial-modules' else []
    res=rcall('action','restore-system','run',*scope_args,code=expect_rc)
    assert not list(locks.iterdir()),(reflash_scenario,list(locks.iterdir()))
    assert f'{internal} ext3 ro' in mounts.read_text() and f'{persist} ext3 rw' in mounts.read_text()
    if expect_rc==0:
        assert not store.exists() or not list(store.iterdir()),(reflash_scenario,list(store.iterdir()))
        assert not (persist/'mzd-tweaks/gui-provider').exists()
        assert not (persist/'mzd-tweaks/shims/hybrid-bundle/alpha.so').exists()
        assert retained_wp.read_text()=='keep-wp\n' and retained_hb.read_text()=='aa_psk = custom123\n'
        assert startup.read_text()==originals[startup] and recovery.read_text()==originals[recovery]
        assert not gui.exists(),(reflash_scenario,list(gui.rglob('*')))
        if integ.exists():
            assert not (integ/'developer_mode_GuiConfig.js').exists()
            for legacy_name in ['mzd-gui-modules','mzd-gui-runtime','mzd-gui-registry.js','mzd-gui-services.tsv']:
                assert not (integ/legacy_name).exists(),(reflash_scenario,legacy_name)
        if reflash_scenario in ['post-reflash-api5-wiped','post-reflash-api5-missing-integration','post-reflash-api5-partial-modules']:
            assert not Path(str(startup)+'.org').exists()
            logs='\n'.join(p.read_text() for p in (usb/'reports/restore-system').rglob('run.log'))
            assert 'Retrying saved gui reset hook' in logs and 'Retrying saved bundle reset hook' in logs,logs
            if reflash_scenario=='post-reflash-api5-wiped':
                # First hook retries (removes provider); remaining saved 2.0.0 hooks run directly.
                assert integ.is_dir() and logs.count('reset hook (prepare) with current verified reset helper')==1,logs
            elif reflash_scenario=='post-reflash-api5-missing-integration':
                # Missing /data/integration makes every saved 2.0.0 hook fail in check, prepare and finish.
                assert not integ.exists() and logs.count('reset hook (prepare) with current verified reset helper')==3,logs
                assert logs.count('reset hook (finish) with current verified reset helper')==3,logs
            else:
                assert integ.is_dir()
        if not integ.exists():integ.mkdir(parents=True)
        if reflash_scenario=='post-reflash-modified-module':
            archived=[p.read_text() for p in (usb/'reports/restore-system').rglob('*') if p.is_file() and p.name=='view.html']
            assert 'modified view\n' in archived,archived
        if reflash_scenario=='post-reflash-modified-shim':
            archived=[p.read_text() for p in (usb/'reports/restore-system').rglob('payload-*') if p.is_file() and p.read_text()=='modified shim\n']
            assert len(archived)==1,archived
        # Reinstall cleanly after post-reflash cleanup.
        rcall('action','tetris','install');rcall('action','hybrid-bundle','install')
        assert retained_hb.read_text()=='aa_psk = custom123\n'
        rcall('action','tetris','uninstall');rcall('action','hybrid-bundle','uninstall')
        if reflash_scenario in ['post-reflash-intact','post-reflash-missing-integration']:
            # Also verify individual Uninstall recovers hybrid-bundle + GUI extensions after a reflash.
            rcall('action','tetris','install');rcall('action','hybrid-bundle','install')
            for path,content in originals.items():
                write(path,content)
                org=Path(str(path)+'.org')
                if org.exists():org.unlink()
            if reflash_scenario=='post-reflash-missing-integration':shutil.rmtree(integ)
            rcall('action','hybrid-bundle','uninstall')
            assert not (persist/'mzd-tweaks/shims/hybrid-bundle').exists()
            assert not (store/'hybrid-bundle').exists()
            rcall('action','tetris','uninstall')
            assert not store.exists() or not list(store.iterdir())
            assert not (persist/'mzd-tweaks/gui-provider').exists()
            if not integ.exists():integ.mkdir(parents=True)
    else:
        if reflash_scenario=='post-reflash-corrupt-receipt':assert (store/'tetris/state.conf').read_text()=='corrupt=1\n'
        if reflash_scenario=='post-reflash-foreign-hook':assert (integ/'developer_mode_GuiConfig.js').read_text()=='// foreign hook\n'
print('RESTORE_OWN_LOCKS_PASSED:',checks,'real actions; SSH/List2, current and saved-old status, mixed game/wallpaper/shim cleanup, post-reflash recovery, retained locks and rejection of incomplete cleanup.')
