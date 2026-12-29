"""Real reset worker/hooks on isolated filesystems; no vehicle writes/services."""
from pathlib import Path
import hashlib
import os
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
    p.parent.mkdir(parents=True,exist_ok=True);p.write_text(s,encoding='utf-8',newline='\n');p.chmod(0o755)
def md5(s):return hashlib.md5(s.encode()).hexdigest()
checks=0
# Every OEM catalog row must be well-formed; malformed rows are skipped by the worker.
catalog_rows=[l.split('\t') for l in (ROOT/'usb/tweaks/restore-system/assets/oem-catalog.tsv').read_text(encoding='utf-8').splitlines() if l and not l.startswith('#')]
assert catalog_rows
for row in catalog_rows:
  assert len(row) in (3,4) and row[0] in ('74.00.324','74.00.331','74.00.332','74.00.333') and row[1].startswith('/') and len(row[2])==32 and all(c in '0123456789abcdef' for c in row[2]),row
  if len(row)==4:
    assert row[3] and all(c in 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/,-' for c in row[3]),row
# One row per fingerprint: a target may list several (regional) fingerprints per firmware, never twice the same.
assert len({tuple(row[:3]) for row in catalog_rows})==len(catalog_rows)
catalog_hashes={}
for row in catalog_rows:catalog_hashes.setdefault((row[0],row[1]),set()).add(row[2])
jp_targets={row[1] for row in catalog_rows if row[0]=='74.00.324' and len(row)==4 and 'JP' in row[3].split(',')}
assert jp_targets=={row[1] for row in catalog_rows if row[0]=='74.00.324'}
# Regional OEM files, verified against EU/NA/JP 74.00.324, ADR 74.00.333 images, and ADR 74.00.331/74.00.332 backups.
assert catalog_hashes[('74.00.324','/etc/devmgr_config_master.xml')]=={'ee189da9e09388adb7cec4f49563cdbb','81eaa784acdfd8ece5b0022b58692b7a','ea7ccb8e6a0145160464f45fa2c1eaab'}
assert catalog_hashes[('74.00.324','/etc/aap_system_attributes.xml')]=={'58e287b8fb677d41307178f3b425d09a','672706e348c4cc87e97bab49c4960643'}
assert catalog_hashes[('74.00.324','/etc/aap_system_attributes_UCP.xml')]=={'357c4fe93baf5a948cf3a70157a4607e','3ed8dfc3f6587a642702edf46f38d4c5'}
assert catalog_hashes[('74.00.324','/jci/bds/BdsConfiguration.xml')]=={'71bfe3f3c22e5857ceb4226d01f8800d','3f90a940e578b617eecf98f89056af05'}
assert catalog_hashes[('74.00.324','/jci/sm/sm.conf')]=={'74d9fc389b74fb01d0cfc2615a82c782','86b431c01dd9adb797f11d76286dd82a'}
assert catalog_hashes[('74.00.324','/jci/sm/sm_WCP.conf')]=={'030e918f5d6edcd62d196ee37b86fe99','85ba50402228c52f44d43ab5baa15738'}
assert catalog_hashes[('74.00.333','/etc/devmgr_config_master.xml')]=={'ee189da9e09388adb7cec4f49563cdbb'}
assert catalog_hashes[('74.00.324','/jci/gui/apps/vehsettings/js/vehsettingsApp.js')]=={'c7efc0822bd22e2566b6cfb06dbabf0a'}
assert catalog_hashes[('74.00.331','/jci/gui/apps/vehsettings/js/vehsettingsApp.js')]=={'057ed26c9aff007d2e3279ca4d8431e4'}
assert catalog_hashes[('74.00.331','/jci/scripts/get_board_type.sh')]=={'89e4842bc3911d360d1b89ff3001e5ec'}
assert catalog_hashes[('74.00.331','/jci/settings/svcjciblmsettings.so')]=={'195372bff94bfdfaceb857a374245fb8'}
assert catalog_hashes[('74.00.331','/jci/sm/sm.conf')]=={'74d9fc389b74fb01d0cfc2615a82c782'}
assert catalog_hashes[('74.00.331','/jci/sm/sm_WCP.conf')]=={'030e918f5d6edcd62d196ee37b86fe99'}
assert catalog_hashes[('74.00.332','/jci/gui/apps/vehsettings/js/vehsettingsApp.js')]=={'057ed26c9aff007d2e3279ca4d8431e4'}
assert catalog_hashes[('74.00.332','/jci/settings/svcjciblmsettings.so')]=={'66a00e7ff5ee9c69f9029de100e42ba7'}
assert catalog_hashes[('74.00.333','/jci/gui/apps/vehsettings/js/vehsettingsApp.js')]=={'057ed26c9aff007d2e3279ca4d8431e4'}
checks+=1
for scenario in ['success','invalid-path','hook-stop-failure','bad-oem','unknown-extra','altered-ssh-config','changed-payload','missing-payload-file','missing-target','write-failure','rollback-failure','delete-failure','archive-failure','no-backups','unsupported','success-managed']:
  managed=scenario=='success-managed'
  if managed:scenario='success'
  with tempfile.TemporaryDirectory(prefix='cmu-restore-') as directory:
    base=Path(directory);usb=base/'usb';internal=base/'internal';resources=base/'resources';nav=base/'nav';bins=base/'bin';locks=base/'locks'
    for p in [internal,resources,nav,bins,locks]:p.mkdir()
    shutil.copytree(ROOT/'usb/lib',usb/'lib')
    shutil.copy(ROOT/'usb/installer.sh',usb/'installer.sh')
    for id_ in ['restore-system','ssh','cluster-language']:shutil.copytree(ROOT/'usb/tweaks'/id_,usb/'tweaks'/id_)
    worker=usb/'tweaks/restore-system/run.sh';hook=usb/'tweaks/ssh/reset.sh';service=resources/'managed/ssh';runtime=base/'runtime'
    version=base/'version';mounts=base/'mounts';gpio=base/'watchdog';events=base/'events'
    write(version,'JCI_SW_VER="MAZ_CMU-150_74.00.324"\n');write(gpio,'0\n')
    write(mounts,f'/dev/sdb1 {bp(usb)} vfat rw 0 0\n/dev/mmcblk0p1 {bp(internal)} ext3 ro 0 0\n/dev/mmcblk0p2 {bp(resources)} ext3 ro 0 0\n/dev/mmcblk1p1 {bp(nav)} vfat rw 0 0\n')
    first=internal/'first.js';second=internal/'stage.sh';unknown=internal/'other file.js'
    values={first:('OEM first\n','changed first\n'),second:('#!/bin/sh\n# OEM boot\n','#!/bin/sh\n# MZD v74 SSH\n'),unknown:('saved old tweak original\n','modified third-party tweak\n')}
    for path,(original,changed) in values.items():
      write(path,changed);write(Path(str(path)+'.org'),original)
      os.utime(Path(str(path)+'.org'),(1700000000,1700000000))
    if scenario=='success':
      Path(str(second)+'.org').chmod(0o775)
      second.chmod(0o644)
    write(nav/'nav.js.org','do not touch navigation\n');write(nav/'nav.js','navigation stays modified\n')
    # Register known OEM targets; the third backup is deliberately uncatalogued.
    fixture_manifest=(ROOT/'development/examples/patch/manifest.conf').read_text()
    for id_,target in [('fixture',first),('ssh',second)]:
      manifest=usb/'tweaks'/id_/'manifest.conf'
      text=fixture_manifest.replace('id=patch-example','id='+id_).replace('target=/jci/gui/common/controls/List2/js/List2Ctrl.js','target='+bp(target))
      import re
      text=re.sub(r'^oem_backup_md5=.*$', 'oem_backup_md5='+md5(values[target][0]),text,flags=re.M)
      text=re.sub(r'^lock_group=.*$', 'lock_group='+id_,text,flags=re.M)
      if id_=='ssh':text+='reset_entrypoint=reset.sh\n'
      write(manifest,text)
    assets=usb/'tweaks/ssh/assets'
    # Service stop is stubbed here; the actual supervisor has its own behavior suite.
    stop='#!/bin/sh\n[ "$1" = stop ] || exit 1\necho service-stop >> '+shlex.quote(bp(events))+'\nrm -f '+shlex.quote(bp(runtime/'owned'))+'\nrmdir '+shlex.quote(bp(runtime))+'\n'
    if scenario=='hook-stop-failure':stop='#!/bin/sh\nexit 1\n'
    write(assets/'service.sh',stop)
    service.mkdir(parents=True)
    for name in ['service.sh','sshd_config','password.hash']:shutil.copyfile(assets/name,service/name)
    write(service/'enabled','enabled\n');write(runtime/'owned','fixture\n')
    shutil.copyfile(assets/'usb-log-marker.txt',usb/'mzd-ssh-log-marker.txt')
    write(hook,hook.read_text().replace('SERVICE=/tmp/mnt/data_persist/mzd-tweaks/ssh','SERVICE='+shlex.quote(bp(service))).replace('RAM=/tmp/mzd-ssh','RAM='+shlex.quote(bp(runtime))).replace('TARGET=/jci/scripts/stage_wifi.sh','TARGET='+shlex.quote(bp(second))).replace('mzd_system_remount_rw /tmp/mnt/data_persist','mzd_system_remount_rw '+shlex.quote(bp(resources))))
    manifest=usb/'tweaks/restore-system/manifest.conf';write(manifest,manifest.read_text().replace('target=/jci','target='+bp(internal)))
    # A real component bundle on the USB that was never installed: its reset hook
    # runs too, without saved settings, and must neither block nor change anything.
    # An older installer may have changed the SM configs and left no .org backup.
    stock_sm='<services>\n<service name="jciBLMSettings" path="/jci/settings/example.so">\n<dependency value="other"/>\n</service>\n</services>\n'
    old_sm=stock_sm.replace('<dependency value="other"/>','<environ_var env_name="LD_PRELOAD" env_value="/data_persist/oem-aa-mod/libpatch-svcjciblmsettings.so"/>')
    for name in ['sm.conf','sm_WCP.conf']:write(internal/name,old_sm)
    old_payload=internal/'mzd-tweaks/shims/cluster-language/libpatch.conf';write(old_payload,'not from this tweak\n')
    for name in ['manifest.conf','components.tsv']:
      path=usb/'tweaks/cluster-language'/name;text=path.read_text()
      for old,new in {'/jci/sm/':bp(internal)+'/','74d9fc389b74fb01d0cfc2615a82c782':md5(stock_sm),'030e918f5d6edcd62d196ee37b86fe99':md5(stock_sm),'/tmp/mnt/data_persist':bp(internal)}.items():text=text.replace(old,new)
      write(path,text)
    for lib in (usb/'lib').glob('*.sh'):
      text=lib.read_text().replace('/jci/version.ini',bp(version)).replace('/proc/mounts',bp(mounts)).replace('/sys/class/gpio/Watchdog\\ Disable/value',shlex.quote(bp(gpio)))
      text=text.replace('/tmp/mnt/sd[a-z][0-9]*|/mnt/sd[a-z][0-9]*',shlex.quote(bp(usb)))
      text=text.replace('LOCK="/tmp/mzd-$LOCK_GROUP-tweak.lock"','LOCK="'+bp(locks)+'/$LOCK_GROUP.lock"')
      text=text.replace('MZD_COMPONENT_STORAGE=/tmp/mnt/data_persist','MZD_COMPONENT_STORAGE='+shlex.quote(bp(internal))).replace('MZD_SHIM_ROOT=/','MZD_SHIM_ROOT='+shlex.quote(bp(internal)))
      write(lib,text)
    source=worker.read_text().replace('#!/bin/sh\n','#!/bin/sh\nPATH='+shlex.quote(bp(bins)+':/usr/bin:/bin')+'\nexport PATH\n',1).replace('/tmp/mzd-restore-system.lock',bp(locks/'restore.lock')).replace("EXPORT_SOURCE='/jci'", "EXPORT_SOURCE=" + shlex.quote(bp(internal)))
    write(worker,source)
    write(bins/'df','#!/bin/sh\nprintf "Filesystem 1024-blocks Used Available Capacity Mounted\nmock 99999999 1 99999998 1%% usb\n"\n')
    write(bins/'sync','#!/bin/sh\necho sync >> '+shlex.quote(bp(events))+'\n')
    write(bins/'mount',f'''#!/bin/sh
[ "$1" = -o ] || exit 90
echo "mount $2 $3" >> {shlex.quote(bp(events))}
awk -v p="$3" -v mode="$2" '{{$4=($2==p?(mode=="rw,remount"?"rw":"ro"):$4);print}}' {shlex.quote(bp(mounts))} > {shlex.quote(bp(base/'mounts.next'))}
/usr/bin/mv {shlex.quote(bp(base/'mounts.next'))} {shlex.quote(bp(mounts))}
''')
    for forbidden in ['reboot','killall','iptables','sshd']:
      write(bins/forbidden,'#!/bin/sh\necho forbidden >> '+shlex.quote(bp(events))+'\nexit 90\n')
    if scenario in ['write-failure','rollback-failure']:
      write(bins/'mv',f'''#!/bin/sh
case "$*" in
*{bp(second)}*) exit 1 ;;
esac
'''+(f'case "$*" in *{bp(first)}*) grep -q "changed first" "$2" && exit 1 ;; esac\n' if scenario=='rollback-failure' else '')+'/usr/bin/mv "$@"\n')
    if scenario=='delete-failure':
      write(bins/'rm','#!/bin/sh\ncase "$*" in *'+bp(second)+'.org*) exit 1 ;; esac\n/usr/bin/rm "$@"\n')
    if scenario=='archive-failure':
      write(bins/'cp','#!/bin/sh\ncase "$*" in *original.data*) exit 1 ;; esac\n/usr/bin/cp "$@"\n')
    if scenario=='invalid-path':
      if os.name=='nt':
        # Windows cannot create newline filenames; exercise the refusal marker.
        write(bins/'find','#!/bin/sh\nprintf "__INVALID_BACKUP_PATH__\\n"\n')
      else:write(internal/'bad\nname.org','unsupported name\n')
    if scenario=='missing-target':first.unlink()
    if scenario=='bad-oem':write(Path(str(first)+'.org'),'not OEM\n')
    if scenario=='unknown-extra':write(service/'foreign.txt','leave me alone\n')
    if scenario=='altered-ssh-config':write(service/'sshd_config','foreign config\n')
    if scenario=='changed-payload':write(service/'service.sh','#!/bin/sh\necho altered supervisor\n')
    if scenario=='missing-payload-file':(service/'password.hash').unlink()
    if scenario=='no-backups':
      for path in values:Path(str(path)+'.org').unlink()
      shutil.rmtree(service);shutil.rmtree(runtime);write(second,'#!/bin/sh\n# no managed hook\n')
    if scenario=='unsupported':write(version,'JCI_SW_VER="MAZ_CMU-150_70.00.100"\n')
    if managed:
      store=internal/'package-records'
      package_lib=usb/'lib/packages.sh'
      write(package_lib,package_lib.read_text().replace('MZD_PACKAGE_STORE=/tmp/mnt/data_persist/mzd-tweaks/installed','MZD_PACKAGE_STORE='+shlex.quote(bp(store))))
      # Represent a completed saved version. The actual SSH worker itself is
      # covered separately; here its reset hook and the real Restore execute.
      write(usb/'tweaks/ssh/run.sh','#!/bin/sh\n[ "$1" = status ] || exit 1\nif grep -qF "# MZD v74 SSH" '+shlex.quote(bp(second))+'; then echo installed; else echo uninstalled; fi\n')
      write(usb/'tweaks/ssh/assets/must-not-restore.org','package asset, not a system backup\n')
      entry=store/'ssh';stage=store/'.stage-ssh';store.mkdir()
      driver=base/'register.sh'
      write(driver,'#!/bin/sh\nPATH='+shlex.quote(bp(bins)+':/usr/bin:/bin')+'\nexport PATH\n. '+shlex.quote(bp(usb/'lib/manifest.sh'))+'\n. '+shlex.quote(bp(package_lib))+'\nmzd_package_stage '+shlex.quote(bp(usb))+' '+shlex.quote(bp(stage))+' ssh || exit 1\nmv '+shlex.quote(bp(stage))+' '+shlex.quote(bp(entry))+' || exit 1\nmzd_package_inventory '+shlex.quote(bp(entry))+' > '+shlex.quote(bp(entry/'package.files'))+' || exit 1\nmzd_package_set_state '+shlex.quote(bp(entry))+' installed\n')
      setup=subprocess.run([SHELL,bp(driver)],capture_output=True,text=True,timeout=limit(25))
      assert setup.returncode==0,(setup.stdout,setup.stderr)
      # The new USB reset payload deliberately no longer matches the installation.
      write(usb/'tweaks/ssh/assets/service.sh','#!/bin/sh\nexit 97\n')
      # Record every progress update; the launcher only ever sees the latest one.
      progress=base/'progress.log'
      write(usb/'lib/export.sh',(usb/'lib/export.sh').read_text()+'\nmzd_export_progress() { printf "%s/%s %s\\n" "$1" "$2" "$3" >> '+shlex.quote(bp(progress))+'; }\n')
    def run(*args):return subprocess.run([SHELL,bp(worker),*args],capture_output=True,text=True,timeout=limit(25))
    assert run('--help').returncode==0
    assert run('invalid').returncode==1
    assert run('status','extra').returncode==1
    # Settings are validated before anything is opened or changed.
    assert run('run','scope=bogus').returncode==1
    assert run('run','unknown=1').returncode==1
    direct=subprocess.run([SHELL,bp(hook),'finish'],capture_output=True,text=True,timeout=limit(10))
    assert direct.returncode!=0
    if scenario!='no-backups':assert (service/'enabled').exists()
    initial={p:p.read_bytes() for p in base.rglob('*') if p.is_file()}
    status=run('status');assert status.returncode==0,(scenario,status.stdout,status.stderr)
    assert status.stdout==('unavailable\n' if scenario=='unsupported' else 'uninstalled\n')
    assert {p:p.read_bytes() for p in base.rglob('*') if p.is_file()}==initial,'Status wrote files'
    result=run('run','scope=all')
    expected=0 if scenario in ['success','unknown-extra','altered-ssh-config','missing-payload-file','missing-target','no-backups'] else 2 if scenario in ['rollback-failure','hook-stop-failure'] else 1
    assert result.returncode==expected,(scenario,result.returncode,result.stdout,result.stderr,[(str(p),p.read_text(errors='replace')) for p in usb.glob('reports/**/run.log')])
    checks+=1
    assert (nav/'nav.js').read_text()=='navigation stays modified\n'
    assert (nav/'nav.js.org').exists()
    assert (internal/'sm.conf').read_text()==old_sm and (internal/'sm_WCP.conf').read_text()==old_sm
    assert old_payload.read_text()=='not from this tweak\n'
    assert gpio.read_text()=='0\n'
    assert not list(locks.iterdir()),(scenario,list(locks.iterdir()))
    assert 'forbidden' not in (events.read_text() if events.exists() else '')
    if scenario in ['success','unknown-extra','altered-ssh-config','missing-payload-file','missing-target','delete-failure']:
      for path,(original,_) in values.items():
        assert path.read_text()==original,(scenario,path)
        assert int(path.stat().st_mtime)==1700000000,(scenario,path,path.stat().st_mtime)
      if scenario=='success':
        assert (second.stat().st_mode & 0o777)==0o775,oct(second.stat().st_mode)
      assert not service.exists() and not runtime.exists()
      assert not (usb/'mzd-ssh-log-marker.txt').exists()
      if scenario!='delete-failure':assert all(not Path(str(p)+'.org').exists() for p in values)
      archives=list(usb.glob('reports/restore-system/run-*/files'))
      assert len(archives)==1
      if scenario=='unknown-extra':
        archived_stray=list(usb.glob('reports/restore-system/run-*/reset-hooks/ssh/payload/foreign.txt'))
        assert len(archived_stray)==1 and archived_stray[0].read_text()=='leave me alone\n'
      if scenario=='altered-ssh-config':
        archived_cfg=list(usb.glob('reports/restore-system/run-*/reset-hooks/ssh/payload/sshd_config'))
        assert len(archived_cfg)==1 and archived_cfg[0].read_text()=='foreign config\n'
      if managed:
        assert not entry.exists()
        assert not list(archives[0].parent.glob('files/*/target.path'))==[]
        updates=progress.read_text().splitlines()
        steps=[int(line.split(' Step ')[1].split('/')[0]) for line in updates[:-1]]
        assert steps==sorted(steps) and set(steps)==set(range(1,9)),updates
        count=len(values)
        assert updates[-1]==f'{count}/{count} Restore complete',updates
        for n in range(1,count+1):
          assert any(line.startswith(f'{n}/{count} Step 3/8: Archiving to USB: ') for line in updates),updates
          assert any(line.startswith(f'{n}/{count} Step 5/8: Restoring /') for line in updates),updates
          assert f'{n}/{count} Step 8/8: Removing verified backups' in updates,updates
        ssh_name=next(l[5:] for l in (usb/'tweaks/ssh/manifest.conf').read_text(encoding='utf-8').splitlines() if l.startswith('name='))
        for step,verb in [(4,'Stopping'),(6,'Resetting')]:
          assert any(f' Step {step}/8: {verb} {ssh_name}' in line for line in updates),updates
        assert f'1/1 Step 7/8: Verifying and archiving {ssh_name}' in updates and f'1/1 Step 7/8: Removing {ssh_name}' in updates,updates
        saved=archives[0].parent/'reset-hooks/package-ssh'
        assert (saved/'package/tweaks/ssh/assets/must-not-restore.org').read_text()=='package asset, not a system backup\n'
      for folder in archives[0].iterdir():
        target=next(p for p in values if bp(p)==(folder/'target.path').read_text().strip())
        if scenario=='missing-target' and target==first:assert (folder/'before.absent').exists()
        else:assert (folder/'before.data').read_text()==values[target][1]
        assert (folder/'original.data').read_text()==values[target][0]
    elif scenario not in ['no-backups','rollback-failure']:
      for path,(_,changed) in values.items():assert path.read_text()==changed,(scenario,path)
      assert all(Path(str(p)+'.org').exists() for p in values)
    if scenario in ['write-failure','rollback-failure']:
      assert all(Path(str(p)+'.org').exists() for p in values)
    if scenario in ['rollback-failure','hook-stop-failure']:assert 'Do NOT reboot' in result.stderr
    if scenario in ['bad-oem','changed-payload','archive-failure','unsupported','invalid-path']:
      assert (service/'enabled').exists() and runtime.exists()
    if scenario!='unsupported':
      modes=mounts.read_text();assert f'{bp(internal)} ext3 ro' in modes and f'{bp(resources)} ext3 ro' in modes,modes

real_tar=shutil.which('tar');real_rm=shutil.which('rm');real_sync=shutil.which('sync')
assert real_tar and real_rm and real_sync
legacy_like=['tweaks-scope-orphaned-legacy','legacy-org-undiscovered','tweaks-scope-legacy-missing-gate','tweaks-scope-legacy-unrecognized-sm','tweaks-scope-leftover-tar','tweaks-scope-leftover-tar-corrupt','tweaks-scope-leftover-tar-mismatch','tweaks-scope-leftover-sync-failure']
for extra_scenario in ['upstream-shims-and-backups','priority-and-scopes','differing-uncatalogued','unrestored-sibling-sm','protected-shim-dir','catalog-and-managed-shim','bad-oem-catalog','multi-hash-secondary-oem','multi-hash-bad-oem','loop-data-mount','adr333-active-firmware','adr333-bad-veh-oem','restore-system-only','restore-system-only-bad-oem','restore-system-only-na-324','restore-system-only-333-regional','restore-system-only-wrong-firmware-oem','restore-system-only-wrong-firmware-veh','restore-system-only-regional-sm-legacy','restore-system-only-uncatalogued-regional-sm','upstream-orphans-after-reflash','upstream-orphans-sm-not-stock','tweaks-scope-owned-only','tweaks-scope-foreign-shim','tweaks-scope-orphaned-legacy','tweaks-scope-legacy-unrecognized-sm','tweaks-scope-leftover-tar','tweaks-scope-leftover-tar-corrupt','tweaks-scope-leftover-tar-mismatch','tweaks-scope-leftover-sync-failure','tweaks-scope-resume','legacy-org-undiscovered','tweaks-scope-legacy-missing-gate','tweaks-scope-journal-unsaved','tweaks-journal-shim-referenced']:
  with tempfile.TemporaryDirectory(prefix='cmu-restore-ext-') as directory:
    base=Path(directory);usb=base/'usb';internal=base/'internal';persist=base/'persist';bins=base/'bin';locks=base/'locks'
    for p in [internal,persist,bins,locks]:p.mkdir()
    shutil.copytree(ROOT/'usb/lib',usb/'lib')
    shutil.copy(ROOT/'usb/installer.sh',usb/'installer.sh')
    for id_ in ['restore-system','android-auto','carplay-hud','carplay-wireless','fuel-consumption-ending','fuel-consumption-values','hud-street-name','remove-safety-warnings','logs-collector']:
      shutil.copytree(ROOT/'usb/tweaks'/id_,usb/'tweaks'/id_)
    # Keep only restore-system and synthetic patch/command manifests needed; disable unrelated hooks on this isolated root.
    for id_ in ['android-auto','carplay-hud','carplay-wireless','fuel-consumption-ending','remove-safety-warnings']:
      hook=usb/'tweaks'/id_/'reset.sh'
      if hook.exists():write(hook,'#!/bin/sh\nexit 0\n')
    worker=usb/'tweaks/restore-system/run.sh'
    version=base/'version';mounts=base/'mounts';gpio=base/'watchdog'
    write(version,'JCI_SW_VER="MAZ_CMU-150_74.00.324"\n');write(gpio,'0\n')
    write(mounts,f'/dev/sdb1 {bp(usb)} vfat rw 0 0\n/dev/mmcblk0p1 {bp(internal)} ext3 ro 0 0\n/dev/mmcblk0p3 {bp(persist)} ext3 ro 0 0\n')

    # Real-like symlink aliases: /data_persist -> persist, /data -> persist/data_real
    data_persist_link=base/'data_persist'
    data_persist_link.symlink_to(persist)
    data_persist_str=bp(base)+'/data_persist'
    data_real=persist/'data_real';data_real.mkdir()
    (data_real/'integration').mkdir()
    resources_real=persist/'resources_real';resources_real.mkdir()
    data_link=base/'data';data_link.symlink_to(data_real)
    syslog_link_str=bp(base)+'/data/log/syslog-ng.conf'

    sm_dir=internal/'jci/sm';sm_dir.mkdir(parents=True)
    sm_conf=sm_dir/'sm.conf';sm_wcp=sm_dir/'sm_WCP.conf'
    etc_dir=internal/'etc';etc_dir.mkdir(parents=True)
    devmgr=etc_dir/'devmgr_config_master.xml'
    aap_std=etc_dir/'aap_system_attributes.xml'
    aap_ucp=etc_dir/'aap_system_attributes_UCP.xml'
    fuel_ctrl=internal/'jci/gui/apps/ecoenergy/controls/FuelConsumption/js/FuelConsumptionCtrl.js'
    eco_app=internal/'jci/gui/apps/ecoenergy/js/ecoenergyApp.js'
    veh_app=internal/'jci/gui/apps/vehsettings/js/vehsettingsApp.js'
    sys_app=internal/'jci/gui/apps/system/js/systemApp.js'
    gbt=internal/'jci/scripts/get_board_type.sh'
    autostart=internal/'usr/bin/autostart'
    opera_ini=internal/'jci/opera/opera_home/opera.ini'
    syslog_conf=data_real/'log/syslog-ng.conf'
    stage_wifi=internal/'jci/scripts/stage_wifi.sh'
    start_normal=internal/'jci/scripts/start_normal_mode.sh'

    stock={
      sm_conf:'<services>\n<service name="jciAAPA" path="/jci/aapa/aapa.so">\n</service>\n<service name="jcinavi" path="/jci/navi/navi.so">\n</service>\n<service name="aap_service" path="/jci/aapa/aap_service">\n</service>\n<service name="jciCARPLAY" path="/jci/carplay/carplay.so">\n</service>\n<service name="jciMMUI" path="/jci/mmui/mmui.so">\n</service>\n</services>\n',
      sm_wcp:'<services>\n<service name="jciAAPA" path="/jci/aapa/aapa.so">\n</service>\n<service name="jciCARPLAY" path="/jci/carplay/carplay.so">\n</service>\n<service name="jciMMUI" path="/jci/mmui/mmui.so">\n</service>\n</services>\n',
      devmgr:'<devmgr>OEM</devmgr>\n',
      aap_std:'<aap>OEM_STD</aap>\n',
      aap_ucp:'<aap>OEM_UCP</aap>\n',
      fuel_ctrl:'// OEM FuelConsumptionCtrl\n',
      eco_app:'// OEM ecoenergyApp\n',
      veh_app:'// OEM vehsettingsApp\n',
      sys_app:'// OEM systemApp\n',
      gbt:'#!/bin/sh\n# OEM board type\n',
      autostart:'#!/bin/sh\n# OEM autostart\n',
      opera_ini:'[User Prefs]\nUser JavaScript=0\n',
      syslog_conf:'# OEM syslog-ng\n',
      stage_wifi:'#!/bin/sh\n# OEM stage_wifi\n',
      start_normal:'#!/bin/sh\n# OEM start_normal_mode\n',
    }
    oem_md5_map={
      '74d9fc389b74fb01d0cfc2615a82c782':md5(stock[sm_conf]),
      '030e918f5d6edcd62d196ee37b86fe99':md5(stock[sm_wcp]),
      'ee189da9e09388adb7cec4f49563cdbb':md5(stock[devmgr]),
      '81eaa784acdfd8ece5b0022b58692b7a':md5('<devmgr>OEM_NA</devmgr>\n'),
      '58e287b8fb677d41307178f3b425d09a':md5(stock[aap_std]),
      '357c4fe93baf5a948cf3a70157a4607e':md5(stock[aap_ucp]),
      '9b0443778acc8ab1ac89ea6561f1b153':md5(stock[fuel_ctrl]),
      '32f3607cbbbb0532f28bb726882e990b':md5(stock[eco_app]),
      'c7efc0822bd22e2566b6cfb06dbabf0a':md5(stock[veh_app]),
      '057ed26c9aff007d2e3279ca4d8431e4':md5('// ADR 333 OEM veh\n'),
      '383d7e688256e09b825ced9e3eb69ee9':md5(stock[sys_app]),
      '89e4842bc3911d360d1b89ff3001e5ec':md5(stock[gbt]),
      '90dd7122d11f6f2a279c306193a13810':md5(stock[autostart]),
      '0b231a90ab646755155b5e49b8a57934':md5(stock[opera_ini]),
      '62b15df0e73fd732774e9c5968041899':md5(stock[syslog_conf]),
      'd740449dea568696660a62fce0fb35bd':md5(stock[stage_wifi]),
      '93fc2677f1d16255a918f5da2e2da513':md5(stock[start_normal]),
    }
    path_replacements={
      '/jci/version.ini':bp(version),
      '/proc/mounts':bp(mounts),
      '/sys/class/gpio/Watchdog\\ Disable/value':shlex.quote(bp(gpio)),
      '/tmp/mnt/sd[a-z][0-9]*|/mnt/sd[a-z][0-9]*':shlex.quote(bp(usb)),
      'LOCK="/tmp/mzd-$LOCK_GROUP-tweak.lock"':'LOCK="'+bp(locks)+'/$LOCK_GROUP.lock"',
      '/tmp/mzd-restore-system.lock':bp(locks/'restore.lock'),
      '/tmp/mzd-packages.lock':bp(locks/'packages.lock'),
      '/tmp/mnt/data_persist':bp(persist),
      '/tmp/mnt/data/integration':bp(data_real/'integration'),
      '/tmp/mnt/resources':bp(resources_real),
      'MZD_SHIM_ROOT=/':'MZD_SHIM_ROOT='+bp(internal),
      "EXPORT_SOURCE='/jci'":"EXPORT_SOURCE="+shlex.quote(bp(internal)),
      '/jci/sm/sm.conf':bp(sm_conf),
      '/jci/sm/sm_WCP.conf':bp(sm_wcp),
      '/etc/devmgr_config_master.xml':bp(devmgr),
      '/etc/aap_system_attributes.xml':bp(aap_std),
      '/etc/aap_system_attributes_UCP.xml':bp(aap_ucp),
      '/jci/gui/apps/ecoenergy/controls/FuelConsumption/js/FuelConsumptionCtrl.js':bp(fuel_ctrl),
      '/jci/gui/apps/ecoenergy/js/ecoenergyApp.js':bp(eco_app),
      '/jci/gui/apps/vehsettings/js/vehsettingsApp.js':bp(veh_app),
      '/jci/gui/apps/system/js/systemApp.js':bp(sys_app),
      '/jci/scripts/get_board_type.sh':bp(gbt),
      '/usr/bin/autostart':bp(autostart),
      '/jci/opera/opera_home/opera.ini':bp(opera_ini),
      '/data/log/syslog-ng.conf':syslog_link_str,
      '/jci/scripts/stage_wifi.sh':bp(stage_wifi),
      '/jci/scripts/start_normal_mode.sh':bp(start_normal),
    }
    for fpath in list(usb.rglob('*.sh'))+list(usb.rglob('*.conf'))+list(usb.rglob('*.tsv')):
      text=fpath.read_text()
      for old,new in path_replacements.items():text=text.replace(old,new)
      for old_md5,new_md5 in oem_md5_map.items():text=text.replace(old_md5,new_md5)
      write(fpath,text)
    manifest=usb/'tweaks/restore-system/manifest.conf'
    write(manifest,manifest.read_text().replace('target=/jci','target='+bp(internal)))
    source=worker.read_text().replace('#!/bin/sh\n','#!/bin/sh\nPATH='+shlex.quote(bp(bins)+':/usr/bin:/bin')+'\nexport PATH\n',1)
    write(worker,source)
    write(bins/'df','#!/bin/sh\nprintf "Filesystem 1024-blocks Used Available Capacity Mounted\nmock 99999999 1 99999998 1%% usb\n"\n')
    write(bins/'sync','#!/bin/sh\nexit 0\n')
    write(bins/'mount',f'''#!/bin/sh
[ "$1" = -o ] || exit 90
awk -v p="$3" -v mode="$2" '{{$4=($2==p?(mode=="rw,remount"?"rw":"ro"):$4);print}}' {shlex.quote(bp(mounts))} > {shlex.quote(bp(base/'mounts.next'))}
/usr/bin/mv {shlex.quote(bp(base/'mounts.next'))} {shlex.quote(bp(mounts))}
''')

    aa_dir=persist/'oem-aa-mod';cp_dir=persist/'cp-hud-mod';fuel_dir=persist/'fuel-ending';commented_dir=persist/'commented-dir'
    # Only Restore System on the USB: its own catalog must authenticate the targets other tweaks change.
    catalog_only=[sm_conf,sm_wcp,aap_std,aap_ucp,fuel_ctrl,eco_app,sys_app,gbt,autostart,syslog_conf]
    if extra_scenario.startswith('restore-system-only'):
      for tweak in usb.glob('tweaks/*'):
        if tweak.name!='restore-system':shutil.rmtree(tweak)
    if extra_scenario=='upstream-shims-and-backups':
      for fn in ['libpatch-blmjciaapa.so','libpatch-svcjcinavi.so','libpatch-aap_service.so','libpatch.conf','aaw_listend','aaw_handler','start-aa-ap.sh']:
        write(aa_dir/fn,'aa payload '+fn+'\n')
      write(aa_dir/'wl/reset-aa-dongle.sh','#!/bin/sh\n');write(aa_dir/'README.txt','upstream notes\n')
      write(cp_dir/'libpatch-blmjcicarplay.so','cp-hud-mod shim\n')
      write(fuel_dir/'fuel_ending_mmui.so','fuel shim\n')
      write(commented_dir/'fake.so','must stay\n')
      sm_mod=(
        '<services>\n'
        f'<!-- <environ_var env_name="LD_PRELOAD" env_value="{data_persist_str}/commented-dir/fake.so"/> -->\n'
        '<service name="jciAAPA" path="/jci/aapa/aapa.so">\n'
        f'<environ_var env_name="LD_PRELOAD" env_value="{data_persist_str}/oem-aa-mod/libpatch-blmjciaapa.so"/>\n'
        '</service>\n'
        '<service name="jcinavi" path="/jci/navi/navi.so">\n'
        f'<environ_var env_name="LD_PRELOAD" env_value="{data_persist_str}/oem-aa-mod/libpatch-svcjcinavi.so"/>\n'
        '</service>\n'
        '<service name="aap_service" path="/jci/aapa/aap_service">\n'
        f'<environ_var env_name="LD_PRELOAD" env_value="{data_persist_str}/oem-aa-mod/libpatch-aap_service.so:{data_persist_str}/oem-aa-mod/libpatch-svcjcinavi.so"/>\n'
        '</service>\n'
        '<service name="jciCARPLAY" path="/jci/carplay/carplay.so">\n'
        f'<environ_var env_name="LD_PRELOAD" env_value="{data_persist_str}/cp-hud-mod/libpatch-blmjcicarplay.so"/>\n'
        '</service>\n'
        '<service name="jciMMUI" path="/jci/mmui/mmui.so">\n'
        f'<environ_var env_name="LD_PRELOAD" env_value="{data_persist_str}/fuel-ending/fuel_ending_mmui.so"/>\n'
        '</service>\n'
        '</services>\n'
      )
      sm_wcp_mod=(
        '<services>\n'
        '<service name="jciAAPA" path="/jci/aapa/aapa.so">\n'
        f'<environ_var env_name="LD_PRELOAD" env_value="{data_persist_str}/oem-aa-mod/libpatch-blmjciaapa.so"/>\n'
        '</service>\n'
        '<service name="jciCARPLAY" path="/jci/carplay/carplay.so">\n'
        f'<environ_var env_name="LD_PRELOAD" env_value="{data_persist_str}/cp-hud-mod/libpatch-blmjcicarplay.so"/>\n'
        '</service>\n'
        '<service name="jciMMUI" path="/jci/mmui/mmui.so">\n'
        f'<environ_var env_name="LD_PRELOAD" env_value="{data_persist_str}/fuel-ending/fuel_ending_mmui.so"/>\n'
        '</service>\n'
        '</services>\n'
      )
      write(sm_conf,sm_mod);write(sm_wcp,sm_wcp_mod)
      write(Path(str(sm_conf)+'.bak_precphud'),stock[sm_conf]);write(Path(str(sm_wcp)+'.bak_precphud'),stock[sm_wcp])
      write(devmgr,'<devmgr>CPHUD</devmgr>\n');write(Path(str(devmgr)+'.bak_precphud'),stock[devmgr])
      write(aap_std,'<aap>AA_STD</aap>\n');write(Path(str(aap_std)+'.orig'),stock[aap_std])
      write(aap_ucp,'<aap>AA_UCP</aap>\n');write(Path(str(aap_ucp)+'.orig'),stock[aap_ucp])
      write(eco_app,'// MOD fuel-ending\n');write(Path(str(eco_app)+'.fuelend-orig'),stock[eco_app])
      write(fuel_ctrl,'// MOD fuel-values\n');write(Path(str(fuel_ctrl)+'.fuelend-orig'),stock[fuel_ctrl])
    elif extra_scenario=='priority-and-scopes':
      write(sm_conf,'modified sm.conf\n')
      write(Path(str(sm_conf)+'.org'),'stale non-oem org\n')
      write(Path(str(sm_conf)+'.orig'),stock[sm_conf])
      write(Path(str(sm_conf)+'.bak'),'stale non-oem bak\n')
      write(Path(str(sm_conf)+'.fuelend-orig'),'stale non-oem fuelend\n')
      write(Path(str(sm_conf)+'.bak_precphud'),'stale non-oem precphud\n')
      write(sm_wcp,'modified sm_WCP.conf\n')
      write(Path(str(sm_wcp)+'.fuelend-orig'),stock[sm_wcp])
      write(Path(str(sm_wcp)+'.bak_precphud'),stock[sm_wcp])
      write(devmgr,'modified devmgr\n')
      write(Path(str(devmgr)+'.org'),'stale non-oem org\n')
      write(Path(str(devmgr)+'.bak_precphud'),stock[devmgr])
      write(gbt,'modified gbt\n');write(Path(str(gbt)+'.bak'),stock[gbt])
      write(autostart,'modified autostart\n');write(Path(str(autostart)+'.bak'),stock[autostart])
      write(internal/'random.db','live db\n');write(internal/'random.db.bak','backup db\n')
      write(internal/'unrelated.js','live js\n');write(internal/'unrelated.js.fuelend-orig','backup js\n')
      write(internal/'unrelated.xml','live xml\n');write(internal/'unrelated.xml.bak_precphud','backup xml\n')
    elif extra_scenario=='differing-uncatalogued':
      u=internal/'uncat.txt'
      write(u,'changed\n');write(Path(str(u)+'.org'),'v1\n');write(Path(str(u)+'.orig'),'v2\n')
    elif extra_scenario=='unrestored-sibling-sm':
      write(aa_dir/'libpatch-aap_service.so','aa shim\n')
      sm_text=f'<services>\n<service name="aap_service" path="/jci/aapa/aap_service">\n<environ_var env_name="LD_PRELOAD" env_value="{data_persist_str}/oem-aa-mod/libpatch-aap_service.so"/>\n</service>\n</services>\n'
      write(sm_conf,sm_text);write(Path(str(sm_conf)+'.org'),stock[sm_conf])
      write(sm_wcp,sm_text) # No backup for sm_WCP.conf!
    elif extra_scenario=='protected-shim-dir':
      jci_lib=internal/'jci/lib';write(jci_lib/'rogue.so','rogue\n')
      write(persist/'rogue.so','root rogue\n')
      sm_text=f'<services>\n<service name="jciAAPA" path="/jci/aapa/aapa.so">\n<environ_var env_name="LD_PRELOAD" env_value="{bp(jci_lib)}/rogue.so:{bp(persist)}/rogue.so"/>\n</service>\n</services>\n'
      write(sm_conf,sm_text);write(Path(str(sm_conf)+'.org'),stock[sm_conf])
    elif extra_scenario=='catalog-and-managed-shim':
      managed_shim=persist/'mzd-tweaks/shims/android-auto'
      write(managed_shim/'libpatch.conf','aa_psk = test\n')
      write(persist/'mzd-tweaks/config-owners/android-auto.tsv',f'libpatch\tfile\t{data_persist_str}/mzd-tweaks/shims/android-auto/libpatch.conf\tassets/libpatch.conf\n')
      write(sm_conf,f'<services>\n<service name="jciAAPA" path="/jci/aapa/aapa.so">\n<environ_var env_name="LD_PRELOAD" env_value="{bp(managed_shim)}/libpatch-blmjciaapa.so"/>\n</service>\n</services>\n')
      write(Path(str(sm_conf)+'.org'),stock[sm_conf])
      write(opera_ini,'[User Prefs]\nUser JavaScript=1\n');write(Path(str(opera_ini)+'.org'),stock[opera_ini])
      write(veh_app,'// MOD veh\n');write(Path(str(veh_app)+'.orig'),stock[veh_app])
      write(sys_app,'// MOD sys\n');write(Path(str(sys_app)+'.orig'),stock[sys_app])
      write(syslog_conf,'# MOD syslog 5120\n');write(Path(str(syslog_conf)+'.org'),stock[syslog_conf])
    elif extra_scenario=='bad-oem-catalog':
      write(opera_ini,'[User Prefs]\nUser JavaScript=1\n');write(Path(str(opera_ini)+'.org'),'not stock opera.ini\n')
    elif extra_scenario=='multi-hash-secondary-oem':
      write(devmgr,'<devmgr>CPHUD_NA</devmgr>\n')
      write(Path(str(devmgr)+'.org'),'stale non-oem org\n')
      write(Path(str(devmgr)+'.bak_precphud'),'<devmgr>OEM_NA</devmgr>\n')
    elif extra_scenario=='multi-hash-bad-oem':
      write(devmgr,'<devmgr>CPHUD_NA</devmgr>\n')
      write(Path(str(devmgr)+'.org'),'unknown regional backup\n')
    elif extra_scenario=='loop-data-mount':
      data_mount_dir=base/'mnt_data';data_mount_dir.mkdir()
      write(usb/'lib/restore.sh',(usb/'lib/restore.sh').read_text().replace('/tmp/mnt/data"',bp(data_mount_dir)+'"'))
      write(mounts,f'/dev/sdb1 {bp(usb)} vfat rw 0 0\n/dev/mmcblk0p1 {bp(internal)} ext3 ro 0 0\n/dev/mmcblk0p3 {bp(persist)} ext3 ro 0 0\n/dev/loop0 {bp(data_mount_dir)} ext3 ro 0 0\n')
      data_link.unlink();data_link.symlink_to(data_mount_dir)
      syslog_loop=data_mount_dir/'log/syslog-ng.conf'
      write(syslog_loop,'# MOD loop syslog 5120\n');write(Path(str(syslog_loop)+'.org'),stock[syslog_conf])
    elif extra_scenario=='adr333-active-firmware':
      write(version,'JCI_SW_VER="MAZ_CMU-150_74.00.333"\n')
      write(opera_ini,'[User Prefs]\nUser JavaScript=1\n');write(Path(str(opera_ini)+'.org'),stock[opera_ini])
      write(sys_app,'// MOD sys\n');write(Path(str(sys_app)+'.orig'),stock[sys_app])
      write(veh_app,'// MOD veh\n');write(Path(str(veh_app)+'.org'),'// ADR 333 OEM veh\n')
    elif extra_scenario=='adr333-bad-veh-oem':
      write(version,'JCI_SW_VER="MAZ_CMU-150_74.00.333"\n')
      write(veh_app,'// MOD veh\n');write(Path(str(veh_app)+'.org'),'// unknown regional veh\n')
    elif extra_scenario=='restore-system-only':
      write(version,'JCI_SW_VER="MAZ_CMU-150_74.00.333"\n')
      for target in catalog_only:write(target,'modified '+target.name+'\n');write(Path(str(target)+'.org'),stock[target])
    elif extra_scenario=='restore-system-only-bad-oem':
      for target in catalog_only:write(target,'modified '+target.name+'\n');write(Path(str(target)+'.org'),stock[target])
      write(Path(str(sm_conf)+'.org'),'<services>not stock</services>\n')
    elif extra_scenario=='restore-system-only-na-324':
      # 74.00.324 NA: its own devmgr fingerprint; vehsettingsApp.js is the same in both regions.
      write(devmgr,'modified devmgr\n');write(Path(str(devmgr)+'.org'),'<devmgr>OEM_NA</devmgr>\n')
      write(veh_app,'modified veh\n');write(Path(str(veh_app)+'.org'),stock[veh_app])
    elif extra_scenario=='restore-system-only-333-regional':
      write(version,'JCI_SW_VER="MAZ_CMU-150_74.00.333"\n')
      write(devmgr,'modified devmgr\n');write(Path(str(devmgr)+'.org'),stock[devmgr])
      write(veh_app,'modified veh\n');write(Path(str(veh_app)+'.org'),'// ADR 333 OEM veh\n')
    elif extra_scenario=='restore-system-only-wrong-firmware-veh':
      # The 74.00.333 vehsettingsApp.js is not a 74.00.324 original.
      write(veh_app,'modified veh\n');write(Path(str(veh_app)+'.org'),'// ADR 333 OEM veh\n')
    elif extra_scenario=='restore-system-only-wrong-firmware-oem':
      # The NA devmgr_config_master.xml is a 74.00.324 original only.
      write(version,'JCI_SW_VER="MAZ_CMU-150_74.00.333"\n')
      write(devmgr,'modified devmgr\n');write(Path(str(devmgr)+'.org'),'<devmgr>OEM_NA</devmgr>\n')
    elif extra_scenario in ('restore-system-only-regional-sm-legacy','restore-system-only-uncatalogued-regional-sm'):
      # Synthetic regional variant (e.g. JP) where sm.conf / sm_WCP.conf differ from EU, with legacy folders present.
      reg_sm='<services>\n<!-- synthetic regional sm.conf -->\n<service name="jciAAPA" path="/jci/aapa/aapa.so">\n</service>\n</services>\n'
      reg_wcp='<services>\n<!-- synthetic regional sm_WCP.conf -->\n<service name="jciAAPA" path="/jci/aapa/aapa.so">\n</service>\n</services>\n'
      if extra_scenario=='restore-system-only-regional-sm-legacy':
        cat_file=usb/'tweaks/restore-system/assets/oem-catalog.tsv'
        write(cat_file,cat_file.read_text()+f'74.00.324\t{bp(sm_conf)}\t{md5(reg_sm)}\tJP\n74.00.324\t{bp(sm_wcp)}\t{md5(reg_wcp)}\tJP\n')
      write(sm_conf,reg_sm+'<!-- modified -->\n');write(Path(str(sm_conf)+'.org'),reg_sm)
      write(sm_wcp,reg_wcp+'<!-- modified -->\n');write(Path(str(sm_wcp)+'.org'),reg_wcp)
      write(stage_wifi,stock[stage_wifi]);write(start_normal,stock[start_normal])
      write(resources_real/'mzd-tweaks/ssh/service.sh','#!/bin/sh\n')
      write(data_real/'integration/mzd-gui-runtime/boot.js','// legacy gui\n')

    if extra_scenario.startswith('upstream-orphans'):
      # After a firmware reflash: stock SM configs, no backups, upstream folders left in data_persist.
      for target in [sm_conf,sm_wcp,stage_wifi,start_normal]:write(target,stock[target])
      if extra_scenario=='upstream-orphans-sm-not-stock':write(sm_conf,stock[sm_conf]+'<!-- edited without a backup -->\n')
      write(aa_dir/'libpatch-blmjciaapa.so','aa shim\n');write(aa_dir/'wl/reset-aa-dongle.sh','#!/bin/sh\n');write(aa_dir/'aa.conf','aa settings\n')
      cp_real=persist/'cp-hud-mod-real';write(cp_real/'libpatch-blmjcicarplay.so','cp shim\n');cp_dir.symlink_to(cp_real)
      write(fuel_dir/'readme.txt','no library here\n')
      write(persist/'other-mod/libpatch-other.so','unknown installer\n')
    events=base/'events'
    if extra_scenario in legacy_like:
      # Orphaned legacy MZD Tweaks payloads with no saved package in installed/: system-check blocks with
      # legacy_mzd -> restore-system:tweaks, and scope=tweaks must restore the legacy boot hook and remove
      # the legacy folders so system-check returns clean afterwards.
      for target in [sm_conf,sm_wcp,start_normal]:write(target,stock[target])
      if extra_scenario=='tweaks-scope-legacy-unrecognized-sm':
        # JP-like stock SM configs not in the catalog yet, without backups: legacy folders must stay.
        write(sm_conf,'<services>\n<!-- uncatalogued regional sm.conf -->\n</services>\n')
        write(sm_wcp,'<services>\n<!-- uncatalogued regional sm_WCP.conf -->\n</services>\n')
      if extra_scenario.startswith('tweaks-scope-leftover-'):
        # An orphaned payload with links (one broken) and a name the USB FAT cannot store: tar archive.
        payload=persist/'mzd-tweaks/old-payload'
        write(payload/'a:b.txt','payload with colon\n');write(payload/'sub/plain.txt','plain\n')
        (payload/'link').symlink_to('a:b.txt');(payload/'broken').symlink_to('../missing-target')
        payload_before=sorted((str(q.relative_to(payload)),os.readlink(q) if q.is_symlink() else q.read_bytes() if q.is_file() else b'dir') for q in payload.rglob('*'))
        log=shlex.quote(bp(events))
        tar_hook=''
        if extra_scenario=='tweaks-scope-leftover-tar-corrupt':
          tar_hook='if [ "$1" = -cf ]; then head -c 700 "$2" > "$2.cut" && mv "$2.cut" "$2"; fi\n'
        elif extra_scenario=='tweaks-scope-leftover-tar-mismatch':
          tar_hook='if [ "$1" = -xf ]; then for f in "$4"/*/a:b.txt; do [ -f "$f" ] && echo tampered > "$f"; done; fi\n'
        elif extra_scenario=='tweaks-scope-leftover-sync-failure':
          tar_hook='if [ "$1" = -cf ]; then : > '+shlex.quote(bp(base/'fail-next-sync'))+'; fi\n'
        write(bins/'tar','#!/bin/sh\necho "tar $*" >> '+log+'\n'+shlex.quote(real_tar)+' "$@" || exit\n'+tar_hook)
        write(bins/'sync','#!/bin/sh\nif [ -f '+shlex.quote(bp(base/'fail-next-sync'))+' ]; then '+shlex.quote(real_rm)+' -f '+shlex.quote(bp(base/'fail-next-sync'))+'; echo sync-failed >> '+log+'; exit 1; fi\necho sync >> '+log+'\n')
        write(bins/'rm','#!/bin/sh\necho "rm $*" >> '+log+'\nexec '+shlex.quote(real_rm)+' "$@"\n')
      write(stage_wifi,stock[stage_wifi]+'# MZD v74 SSH\nsh /tmp/mnt/resources/mzd-tweaks/ssh/service.sh boot >/dev/null 2>&1 &\n# MZD shared GUI services\nsh /data/integration/mzd-gui-runtime/service/supervisor.sh boot >/dev/null 2>&1 &\n')
      write(Path(str(stage_wifi)+'.org'),stock[stage_wifi])
      write(resources_real/'mzd-tweaks/ssh/service.sh','#!/bin/sh\n')
      write(data_real/'integration/mzd-gui-runtime/boot.js','// legacy gui\n')
      write(internal/'unrelated.js','live js\n');write(internal/'unrelated.js.org','other installer backup\n')
      if extra_scenario=='legacy-org-undiscovered':
        # Another mod changed sm.conf after saving the stock file as .org: "All MZD Tweaks" does not
        # look for that .org (no MZD Tweaks library, no saved installation), so "Everything" is needed.
        write(sm_conf,stock[sm_conf]+'<!-- changed by another mod -->\n');write(Path(str(sm_conf)+'.org'),stock[sm_conf])
      if extra_scenario=='tweaks-scope-legacy-missing-gate':
        sm_wcp.unlink()
      pre_check=subprocess.run([SHELL,bp(usb/'installer.sh'),'system-check'],capture_output=True,text=True,timeout=limit(25))
      pre_action={'tweaks-scope-legacy-unrecognized-sm':'none','tweaks-scope-legacy-missing-gate':'none','legacy-org-undiscovered':'restore-system:all'}.get(extra_scenario,'restore-system:tweaks')
      # Follow the recommended action (with none, show that "All MZD Tweaks" cannot help).
      followed_scope='scope=all' if pre_action=='restore-system:all' else 'scope=tweaks'
      assert pre_check.returncode==0 and 'mode\tlegacy_mzd\n' in pre_check.stdout and 'block_installs\ttrue\n' in pre_check.stdout and 'action\t'+pre_action+'\t' in pre_check.stdout,(pre_check.returncode,pre_check.stdout,pre_check.stderr)
    elif extra_scenario.startswith('tweaks-scope'):
      # A saved MZD Tweaks installation that owns sm.conf, with backups and folders of other mods beside it.
      for target in [sm_conf,sm_wcp,stage_wifi,start_normal]:write(target,stock[target])
      fixture=usb/'tweaks/sm-fixture';shutil.copytree(ROOT/'development/examples/patch',fixture)
      import re
      text=(fixture/'manifest.conf').read_text().replace('id=patch-example','id=sm-fixture').replace('target=/jci/gui/common/controls/List2/js/List2Ctrl.js','target='+bp(sm_conf))
      text=re.sub(r'^oem_backup_md5=.*$','oem_backup_md5='+md5(stock[sm_conf]),text,flags=re.M)
      text=re.sub(r'^lock_group=.*$','lock_group=sm-fixture',text,flags=re.M)
      write(fixture/'manifest.conf',text)
      # The saved worker reports its own state; Restore owns the reset.
      write(fixture/'run.sh','#!/bin/sh\n[ "$1" = status ] || exit 1\nif grep -q "mzd-tweaks/shims/sm-fixture/" '+shlex.quote(bp(sm_conf))+'; then echo installed; else echo uninstalled; fi\n')
      store=persist/'mzd-tweaks/installed';store.mkdir(parents=True)
      entry=store/'sm-fixture';stage=store/'.stage-sm-fixture'
      driver=base/'register.sh'
      write(driver,'#!/bin/sh\nPATH='+shlex.quote(bp(bins)+':/usr/bin:/bin')+'\nexport PATH\n. '+shlex.quote(bp(usb/'lib/manifest.sh'))+'\n. '+shlex.quote(bp(usb/'lib/packages.sh'))+'\nmzd_package_stage '+shlex.quote(bp(usb))+' '+shlex.quote(bp(stage))+' sm-fixture || exit 1\nmv '+shlex.quote(bp(stage))+' '+shlex.quote(bp(entry))+' || exit 1\nmzd_package_inventory '+shlex.quote(bp(entry))+' > '+shlex.quote(bp(entry/'package.files'))+' || exit 1\nmzd_package_set_state '+shlex.quote(bp(entry))+' installed\n')
      setup=subprocess.run([SHELL,bp(driver)],capture_output=True,text=True,timeout=limit(25))
      assert setup.returncode==0,(setup.stdout,setup.stderr)
      own_shim=persist/'mzd-tweaks/shims/sm-fixture';write(own_shim/'libpatch-fixture.so','own shim\n')
      leftover=persist/'mzd-tweaks/ssh/leftover.conf';write(leftover,'left by an interrupted uninstall\n')
      write(persist/'mzd-tweaks/shims/orphan/libpatch-orphan.so','no receipt\n')
      if extra_scenario!='tweaks-scope-resume':
        # Retained app data and settings (Uninstall keeping settings) are not leftovers.
        write(persist/'mzd-tweaks/gui-data/wallpaper-manager/keep','user content\n')
        write(persist/'mzd-tweaks/data/config-example/notes.txt','user notes\n')
        write(persist/'mzd-tweaks/shims/android-auto/libpatch.conf','aa_psk = kept\n')
        write(persist/'mzd-tweaks/config-owners/android-auto.tsv',f'libpatch\tfile\t{data_persist_str}/mzd-tweaks/shims/android-auto/libpatch.conf\tassets/libpatch.conf\n')
      else:
        # Fail once when deleting sm.conf.org, after the saved package is already forgotten.
        write(base/'fail-org-rm','1\n')
        write(bins/'rm','#!/bin/sh\ncase "$*" in *sm.conf.org) if [ -f '+shlex.quote(bp(base/'fail-org-rm'))+' ]; then '+shlex.quote(real_rm)+' -f '+shlex.quote(bp(base/'fail-org-rm'))+'; exit 1; fi ;; esac\nexec '+shlex.quote(real_rm)+' "$@"\n')
      foreign=f'<environ_var env_name="LD_PRELOAD" env_value="{data_persist_str}/oem-aa-mod/libpatch-blmjciaapa.so"/>\n' if extra_scenario=='tweaks-scope-foreign-shim' else ''
      sm_own=stock[sm_conf].replace('<service name="jciAAPA" path="/jci/aapa/aapa.so">\n','<service name="jciAAPA" path="/jci/aapa/aapa.so">\n'+f'<environ_var env_name="LD_PRELOAD" env_value="{data_persist_str}/mzd-tweaks/shims/sm-fixture/libpatch-fixture.so"/>\n'+foreign,1)
      write(sm_conf,sm_own);write(Path(str(sm_conf)+'.org'),stock[sm_conf])
      write(aa_dir/'libpatch-blmjciaapa.so','aa shim\n')
      write(devmgr,'<devmgr>CPHUD</devmgr>\n');write(Path(str(devmgr)+'.bak_precphud'),stock[devmgr])
      write(eco_app,'// MOD fuel-ending\n');write(Path(str(eco_app)+'.fuelend-orig'),stock[eco_app])
      write(internal/'unrelated.js','live js\n');write(internal/'unrelated.js.org','other installer backup\n')
    elif extra_scenario=='tweaks-journal-shim-referenced':
      # A pending shim row of an earlier run whose directory an SM config still loads: this run
      # restores no SM config, yet the still-referenced check must keep the directory and its row.
      for target in [sm_conf,sm_wcp,stage_wifi,start_normal]:write(target,stock[target])
      kept_shim=persist/'mzd-tweaks/shims/kept';write(kept_shim/'libpatch-kept.so','still loaded\n')
      write(sm_conf,stock[sm_conf].replace('<service name="jciAAPA" path="/jci/aapa/aapa.so">\n','<service name="jciAAPA" path="/jci/aapa/aapa.so">\n'+f'<environ_var env_name="LD_PRELOAD" env_value="{data_persist_str}/mzd-tweaks/shims/kept/libpatch-kept.so"/>\n',1))
      write(persist/'mzd-tweaks/restore-pending.tsv','shim\t'+bp(kept_shim)+'\n')
    if extra_scenario=='tweaks-scope-journal-unsaved':
      # The package store is not on scanned internal storage: the journal cannot be saved there.
      write(mounts,f'/dev/sdb1 {bp(usb)} vfat rw 0 0\n/dev/mmcblk0p1 {bp(internal)} ext3 ro 0 0\ntmpfs {bp(persist)} tmpfs rw 0 0\n')
    if extra_scenario in legacy_like:scope=followed_scope
    else:scope='scope=tweaks' if extra_scenario.startswith('tweaks-') else 'scope=all'
    result=subprocess.run([SHELL,bp(worker),'run',scope],capture_output=True,text=True,timeout=limit(25))
    expected=1 if extra_scenario in ['tweaks-scope-legacy-unrecognized-sm','tweaks-scope-legacy-missing-gate','tweaks-scope-journal-unsaved','tweaks-scope-leftover-tar-corrupt','tweaks-scope-leftover-tar-mismatch','tweaks-scope-leftover-sync-failure','tweaks-scope-resume','tweaks-scope-foreign-shim','differing-uncatalogued','bad-oem-catalog','multi-hash-bad-oem','adr333-bad-veh-oem','restore-system-only-bad-oem','restore-system-only-wrong-firmware-oem','restore-system-only-wrong-firmware-veh','restore-system-only-uncatalogued-regional-sm'] else 0
    assert result.returncode==expected,(extra_scenario,result.returncode,result.stdout,result.stderr,[p.read_text(errors='replace') for p in usb.glob('reports/**/run.log')])
    checks+=1
    if extra_scenario=='upstream-shims-and-backups':
      for target in [sm_conf,sm_wcp,devmgr,aap_std,aap_ucp,eco_app,fuel_ctrl]:
        assert target.read_text()==stock[target],(target,target.read_text())
      for bpath in [Path(str(sm_conf)+'.bak_precphud'),Path(str(sm_wcp)+'.bak_precphud'),Path(str(devmgr)+'.bak_precphud'),Path(str(aap_std)+'.orig'),Path(str(aap_ucp)+'.orig'),Path(str(eco_app)+'.fuelend-orig'),Path(str(fuel_ctrl)+'.fuelend-orig')]:
        assert not bpath.exists(),bpath
      assert not aa_dir.exists() and not cp_dir.exists() and not fuel_dir.exists()
      archived_aa=next(p.parent for p in usb.glob('reports/restore-system/run-*/shims/*/dir.path') if p.read_text().strip()==bp(aa_dir))
      assert (archived_aa/'data/wl/reset-aa-dongle.sh').exists() and (archived_aa/'data/README.txt').read_text()=='upstream notes\n'
      assert (commented_dir/'fake.so').exists()
      shim_archives=list(usb.glob('reports/restore-system/run-*/shims/*/dir.path'))
      archived_dirs={p.read_text().strip() for p in shim_archives}
      assert archived_dirs=={bp(aa_dir),bp(cp_dir),bp(fuel_dir)},archived_dirs
    elif extra_scenario=='priority-and-scopes':
      for target in [sm_conf,sm_wcp,devmgr,gbt,autostart]:
        assert target.read_text()==stock[target],target
      for bpath in [Path(str(sm_conf)+'.org'),Path(str(sm_conf)+'.orig'),Path(str(sm_conf)+'.bak'),Path(str(sm_conf)+'.fuelend-orig'),Path(str(sm_conf)+'.bak_precphud'),Path(str(sm_wcp)+'.fuelend-orig'),Path(str(sm_wcp)+'.bak_precphud'),Path(str(devmgr)+'.org'),Path(str(devmgr)+'.bak_precphud'),Path(str(gbt)+'.bak'),Path(str(autostart)+'.bak')]:
        assert not bpath.exists(),bpath
      # Verify .fuelend-orig was selected over lowest-priority .bak_precphud for sm_WCP.conf
      wcp_folder=next(p.parent for p in usb.glob('reports/restore-system/run-*/files/*/target.path') if p.read_text().strip()==bp(sm_wcp))
      assert (wcp_folder/'backup.path').read_text().strip().endswith('.fuelend-orig')
      assert (wcp_folder/'extra-1.path').read_text().strip().endswith('.bak_precphud')
      # Out-of-scope backups must remain completely untouched
      assert (internal/'random.db.bak').read_text()=='backup db\n'
      assert (internal/'unrelated.js.fuelend-orig').read_text()=='backup js\n'
      assert (internal/'unrelated.xml.bak_precphud').read_text()=='backup xml\n'
    elif extra_scenario=='differing-uncatalogued':
      assert (internal/'uncat.txt').read_text()=='changed\n'
      assert (internal/'uncat.txt.org').exists() and (internal/'uncat.txt.orig').exists()
    elif extra_scenario=='unrestored-sibling-sm':
      assert sm_conf.read_text()==stock[sm_conf]
      assert not Path(str(sm_conf)+'.org').exists()
      assert (aa_dir/'libpatch-aap_service.so').exists()
    elif extra_scenario=='protected-shim-dir':
      assert sm_conf.read_text()==stock[sm_conf]
      assert (internal/'jci/lib/rogue.so').exists()
      assert (persist/'rogue.so').exists()
    elif extra_scenario=='catalog-and-managed-shim':
      for target in [sm_conf,opera_ini,veh_app,sys_app,syslog_conf]:
        assert target.read_text()==stock[target],target
      assert not (persist/'mzd-tweaks/shims/android-auto').exists()
      assert not (persist/'mzd-tweaks/config-owners/android-auto.tsv').exists()
      assert not (persist/'mzd-tweaks').exists()
      assert list(usb.glob('reports/restore-system/run-*/shims/config-owner-android-auto.tsv'))
    elif extra_scenario=='bad-oem-catalog':
      assert opera_ini.read_text()=='[User Prefs]\nUser JavaScript=1\n'
      assert Path(str(opera_ini)+'.org').exists()
    elif extra_scenario=='multi-hash-secondary-oem':
      assert devmgr.read_text()=='<devmgr>OEM_NA</devmgr>\n'
      assert not Path(str(devmgr)+'.org').exists()
      assert not Path(str(devmgr)+'.bak_precphud').exists()
    elif extra_scenario=='multi-hash-bad-oem':
      assert devmgr.read_text()=='<devmgr>CPHUD_NA</devmgr>\n'
      assert Path(str(devmgr)+'.org').exists()
    elif extra_scenario=='loop-data-mount':
      assert (data_mount_dir/'log/syslog-ng.conf').read_text()==stock[syslog_conf]
      assert not (data_mount_dir/'log/syslog-ng.conf.org').exists()
    elif extra_scenario=='adr333-active-firmware':
      assert opera_ini.read_text()==stock[opera_ini] and not Path(str(opera_ini)+'.org').exists()
      assert sys_app.read_text()==stock[sys_app] and not Path(str(sys_app)+'.orig').exists()
      assert veh_app.read_text()=='// ADR 333 OEM veh\n' and not Path(str(veh_app)+'.org').exists()
      run_log=next(usb.glob('reports/restore-system/run-*/run.log')).read_text()
      assert f'Uncatalogued backup; OEM provenance cannot be verified: {bp(veh_app)}.org' not in run_log
      assert f'Uncatalogued backup; OEM provenance cannot be verified: {bp(opera_ini)}.org' not in run_log
      assert f'Uncatalogued backup; OEM provenance cannot be verified: {bp(sys_app)}.orig' not in run_log
    elif extra_scenario=='adr333-bad-veh-oem':
      assert veh_app.read_text()=='// MOD veh\n' and Path(str(veh_app)+'.org').exists()
    elif extra_scenario=='restore-system-only':
      assert sorted(p.name for p in usb.glob('tweaks/*'))==['restore-system']
      run_log=next(usb.glob('reports/restore-system/run-*/run.log')).read_text()
      for target in catalog_only:
        assert target.read_text()==stock[target] and not Path(str(target)+'.org').exists(),target
        assert 'Uncatalogued backup; OEM provenance cannot be verified: '+bp(target) not in run_log,target
    elif extra_scenario=='restore-system-only-na-324':
      assert sorted(p.name for p in usb.glob('tweaks/*'))==['restore-system']
      assert devmgr.read_text()=='<devmgr>OEM_NA</devmgr>\n' and not Path(str(devmgr)+'.org').exists()
      assert veh_app.read_text()==stock[veh_app] and not Path(str(veh_app)+'.org').exists()
    elif extra_scenario=='restore-system-only-333-regional':
      assert devmgr.read_text()==stock[devmgr] and not Path(str(devmgr)+'.org').exists()
      assert veh_app.read_text()=='// ADR 333 OEM veh\n' and not Path(str(veh_app)+'.org').exists()
    elif extra_scenario=='restore-system-only-wrong-firmware-oem':
      assert devmgr.read_text()=='modified devmgr\n' and Path(str(devmgr)+'.org').exists()
    elif extra_scenario=='restore-system-only-wrong-firmware-veh':
      assert veh_app.read_text()=='modified veh\n' and Path(str(veh_app)+'.org').exists()
    elif extra_scenario=='restore-system-only-regional-sm-legacy':
      assert sorted(p.name for p in usb.glob('tweaks/*'))==['restore-system']
      assert 'synthetic regional sm.conf' in sm_conf.read_text() and '<!-- modified -->' not in sm_conf.read_text()
      assert 'synthetic regional sm_WCP.conf' in sm_wcp.read_text() and '<!-- modified -->' not in sm_wcp.read_text()
      assert not Path(str(sm_conf)+'.org').exists() and not Path(str(sm_wcp)+'.org').exists()
      assert not (resources_real/'mzd-tweaks').exists() and not (data_real/'integration/mzd-gui-runtime').exists()
    elif extra_scenario=='restore-system-only-uncatalogued-regional-sm':
      assert '<!-- modified -->' in sm_conf.read_text() and Path(str(sm_conf)+'.org').exists()
      assert (resources_real/'mzd-tweaks/ssh/service.sh').exists() and (data_real/'integration/mzd-gui-runtime/boot.js').exists()
    elif extra_scenario=='tweaks-scope-orphaned-legacy':
      assert stage_wifi.read_text()==stock[stage_wifi] and not Path(str(stage_wifi)+'.org').exists()
      assert not (resources_real/'mzd-tweaks').exists() and not (data_real/'integration/mzd-gui-runtime').exists()
      assert (internal/'unrelated.js').read_text()=='live js\n' and (internal/'unrelated.js.org').exists()
      post_check=subprocess.run([SHELL,bp(usb/'installer.sh'),'system-check'],capture_output=True,text=True,timeout=limit(25))
      assert post_check.returncode==0 and 'mode\tclean\n' in post_check.stdout and 'block_installs\tfalse\n' in post_check.stdout,(post_check.returncode,post_check.stdout,post_check.stderr)
    elif extra_scenario=='legacy-org-undiscovered':
      assert sm_conf.read_text()==stock[sm_conf] and not Path(str(sm_conf)+'.org').exists()
      assert not (resources_real/'mzd-tweaks').exists() and not (data_real/'integration/mzd-gui-runtime').exists()
      post_check=subprocess.run([SHELL,bp(usb/'installer.sh'),'system-check'],capture_output=True,text=True,timeout=limit(25))
      assert post_check.returncode==0 and 'mode\tclean\n' in post_check.stdout,(post_check.stdout,post_check.stderr)
    elif extra_scenario=='tweaks-scope-legacy-missing-gate':
      output=result.stdout+result.stderr
      assert 'Restore finished with incomplete legacy cleanup' in output and bp(sm_wcp) in output,output
      assert (resources_real/'mzd-tweaks/ssh/service.sh').exists() and not sm_wcp.exists()
      post_check=subprocess.run([SHELL,bp(usb/'installer.sh'),'system-check'],capture_output=True,text=True,timeout=limit(25))
      assert post_check.returncode==0 and 'mode\tlegacy_mzd\n' in post_check.stdout and 'action\tnone\t' in post_check.stdout,(post_check.stdout,post_check.stderr)
    elif extra_scenario=='tweaks-scope-journal-unsaved':
      output=result.stdout+result.stderr
      assert 'the pending restore journal could not be saved' in output,output
      # Nothing that a rerun needs is forgotten.
      assert (persist/'mzd-tweaks/installed/sm-fixture').exists() and Path(str(sm_conf)+'.org').exists()
      assert not (persist/'mzd-tweaks/restore-pending.tsv').exists()
    elif extra_scenario=='tweaks-journal-shim-referenced':
      output=result.stdout+result.stderr
      log=next(usb.glob('reports/restore-system/run-*/run.log')).read_text()
      assert 'Retaining shim directory still referenced' in log and 'stays recorded' in output,(output,log)
      assert (kept_shim/'libpatch-kept.so').read_text()=='still loaded\n'
      assert (persist/'mzd-tweaks/restore-pending.tsv').read_text()=='shim\t'+bp(kept_shim)+'\n'
    elif extra_scenario=='tweaks-scope-legacy-unrecognized-sm':
      # Restored files stay restored, but the run does not claim success while legacy files stay.
      output=result.stdout+result.stderr
      assert 'Restore finished with incomplete legacy cleanup' in output and 'Restore completed' not in output,(result.stdout,result.stderr)
      assert bp(sm_conf) in output and bp(sm_wcp) in output and 'Running Restore System again will not remove them' in output,output
      assert stage_wifi.read_text()==stock[stage_wifi] and not Path(str(stage_wifi)+'.org').exists()
      assert (resources_real/'mzd-tweaks/ssh/service.sh').exists() and (data_real/'integration/mzd-gui-runtime/boot.js').exists()
      assert 'uncatalogued regional sm.conf' in sm_conf.read_text()
      post_check=subprocess.run([SHELL,bp(usb/'installer.sh'),'system-check'],capture_output=True,text=True,timeout=limit(25))
      assert post_check.returncode==0 and 'mode\tlegacy_mzd\n' in post_check.stdout and 'block_installs\ttrue\n' in post_check.stdout and 'action\tnone\t' in post_check.stdout,(post_check.stdout,post_check.stderr)
    elif extra_scenario.startswith('tweaks-scope-leftover-'):
      log=events.read_text().splitlines()
      create=[i for i,l in enumerate(log) if l.startswith('tar -cf ') and l.endswith(' old-payload')]
      assert len(create)==1,log
      removal=[i for i,l in enumerate(log) if l.startswith('rm -rf ') and l.endswith('/mzd-tweaks/old-payload')]
      if extra_scenario=='tweaks-scope-leftover-tar':
        # Created, read back, verified and flushed to the USB before the original is deleted.
        assert len(removal)==1 and not payload.exists(),log
        between=log[create[0]:removal[0]]
        assert 'sync' in between and any(l.startswith('tar -tf ') for l in between) and any(l.startswith('tar -xf ') for l in between),between
        import tarfile
        archive=next(q.parent/'archive.tar' for q in usb.glob('reports/restore-system/run-*/leftovers/*/path') if q.read_text().strip()==bp(payload))
        with tarfile.open(archive) as tf:
          members={m.name:m for m in tf.getmembers()}
          assert tf.extractfile(members['old-payload/a:b.txt']).read()==b'payload with colon\n'
          assert members['old-payload/link'].issym() and members['old-payload/link'].linkname=='a:b.txt'
          assert members['old-payload/broken'].issym() and members['old-payload/broken'].linkname=='../missing-target'
          assert tf.extractfile(members['old-payload/sub/plain.txt']).read()==b'plain\n'
      else:
        # A corrupt, mismatching or unflushed archive keeps the original untouched.
        assert not removal,log
        assert 'a leftover could not be archived' in result.stdout+result.stderr,(result.stdout,result.stderr)
        assert sorted((str(q.relative_to(payload)),os.readlink(q) if q.is_symlink() else q.read_bytes() if q.is_file() else b'dir') for q in payload.rglob('*'))==payload_before
        if extra_scenario=='tweaks-scope-leftover-sync-failure':assert 'sync-failed' in log,log
    elif extra_scenario=='tweaks-scope-resume':
      # The first run fails after the saved package was forgotten; the journal keeps the backup findable.
      journal=persist/'mzd-tweaks/restore-pending.tsv'
      assert 'some backups could not be removed' in result.stdout+result.stderr,(result.stdout,result.stderr)
      assert not (persist/'mzd-tweaks/installed/sm-fixture').exists()
      assert sm_conf.read_text()==stock[sm_conf] and Path(str(sm_conf)+'.org').exists()
      assert journal.is_file() and 'target\t'+bp(sm_conf)+'\n' in journal.read_text() and 'shim\t' in journal.read_text(),journal.read_text() if journal.exists() else None
      assert not (persist/'mzd-tweaks/ssh').exists() and not (persist/'mzd-tweaks/shims').exists()
      (bins/'rm').unlink()
      rerun=subprocess.run([SHELL,bp(worker),'run','scope=tweaks'],capture_output=True,text=True,timeout=limit(25))
      assert rerun.returncode==0,(rerun.stdout,rerun.stderr,[q.read_text(errors='replace') for q in usb.glob('reports/**/run.log')])
      assert 'Restore completed: 1 file(s)' in rerun.stdout+rerun.stderr,(rerun.stdout,rerun.stderr)
      assert sm_conf.read_text()==stock[sm_conf] and not Path(str(sm_conf)+'.org').exists()
      assert not journal.exists() and not (persist/'mzd-tweaks').exists(),list(persist.rglob('*'))
      # Other mods stay untouched on both runs.
      assert devmgr.read_text()=='<devmgr>CPHUD</devmgr>\n' and Path(str(devmgr)+'.bak_precphud').exists()
      assert (internal/'unrelated.js').read_text()=='live js\n' and (internal/'unrelated.js.org').exists()
    elif extra_scenario=='upstream-orphans-after-reflash':
      assert not aa_dir.exists()
      archived=[p.parent for p in usb.glob('reports/restore-system/run-*/leftovers/*/path')]
      assert [p for p in archived if (p/'path').read_text().strip()==bp(aa_dir) and (p/'data/wl/reset-aa-dongle.sh').exists() and (p/'data/aa.conf').read_text()=='aa settings\n'],archived
      # A link, a folder without a known library and an unknown installer stay.
      assert cp_dir.is_symlink() and (persist/'cp-hud-mod-real/libpatch-blmjcicarplay.so').exists()
      assert (fuel_dir/'readme.txt').exists() and (persist/'other-mod/libpatch-other.so').exists()
    elif extra_scenario=='upstream-orphans-sm-not-stock':
      assert (aa_dir/'libpatch-blmjciaapa.so').exists()
      assert 'sm.conf or sm_WCP.conf is not stock' in next(usb.glob('reports/restore-system/run-*/run.log')).read_text()
    elif extra_scenario=='tweaks-scope-owned-only':
      assert sm_conf.read_text()==stock[sm_conf] and not Path(str(sm_conf)+'.org').exists()
      assert not (persist/'mzd-tweaks/ssh').exists() and not (persist/'mzd-tweaks/shims/orphan').exists()
      assert not (persist/'mzd-tweaks/shims/sm-fixture').exists() and not (persist/'mzd-tweaks/installed').exists()
      archived=sorted((p.parent/'path').read_text().strip() for p in usb.glob('reports/restore-system/run-*/leftovers/*/path'))
      assert archived==sorted([bp(persist/'mzd-tweaks/ssh'),bp(persist/'mzd-tweaks/shims/orphan')]),archived
      assert list(usb.glob('reports/restore-system/run-*/leftovers/*/data/leftover.conf'))
      assert (persist/'mzd-tweaks/gui-data/wallpaper-manager/keep').read_text()=='user content\n'
      assert (persist/'mzd-tweaks/data/config-example/notes.txt').read_text()=='user notes\n'
      assert (persist/'mzd-tweaks/shims/android-auto/libpatch.conf').read_text()=='aa_psk = kept\n'
      assert (persist/'mzd-tweaks/config-owners/android-auto.tsv').exists()
      # Other mods' backups, files and folders are not touched.
      assert devmgr.read_text()=='<devmgr>CPHUD</devmgr>\n' and Path(str(devmgr)+'.bak_precphud').exists()
      assert eco_app.read_text()=='// MOD fuel-ending\n' and Path(str(eco_app)+'.fuelend-orig').exists()
      assert (internal/'unrelated.js').read_text()=='live js\n' and (internal/'unrelated.js.org').exists()
      assert (aa_dir/'libpatch-blmjciaapa.so').exists()
    elif extra_scenario=='tweaks-scope-foreign-shim':
      assert 'Another mod also loads a library through' in result.stderr+result.stdout,(result.stdout,result.stderr)
      assert sm_conf.read_text()!=stock[sm_conf] and Path(str(sm_conf)+'.org').exists()
      assert (persist/'mzd-tweaks/installed/sm-fixture').exists() and (persist/'mzd-tweaks/shims/sm-fixture/libpatch-fixture.so').exists()
      assert (persist/'mzd-tweaks/ssh/leftover.conf').exists() and (aa_dir/'libpatch-blmjciaapa.so').exists()
    elif extra_scenario=='restore-system-only-bad-oem':
      # Nothing is restored when one catalogued backup is not the OEM file.
      for target in catalog_only:
        assert target.read_text()=='modified '+target.name+'\n' and Path(str(target)+'.org').exists(),target

print('RESTORE_COMMAND_PASSED:',checks,'isolated entrypoint scenarios; archives, multi-suffix restore, shim cleanup, rollback, internal mount filtering, SSH hooks and failures.')
