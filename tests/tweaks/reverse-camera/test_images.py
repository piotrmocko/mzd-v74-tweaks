"""Synthetic transactions; never reads or modifies a CMU target."""
from pathlib import Path
import hashlib, os, re, shlex, shutil, struct, subprocess, tempfile, zlib, sys

ROOT = Path(__file__).resolve().parents[3]
SOURCE = ROOT / 'usb/tweaks/reverse-camera'
SHELL = 'C:/Program Files/Git/bin/bash.exe' if os.name == 'nt' else '/bin/sh'
def bp(p):
    s = Path(p).resolve().as_posix()
    return '/' + s[0].lower() + s[2:] if len(s)>1 and s[1]==':' else s
def write(p,s):
    p.parent.mkdir(parents=True,exist_ok=True)
    p.write_text(s,encoding='utf-8',newline='\n'); p.chmod(0o755)
def md5(data): return hashlib.md5(data).hexdigest()

# Verify the complete published input inventory and decode our generated assets.
rows = [r.split('\t') for r in (SOURCE/'assets/camera-images.tsv').read_text().splitlines()]
assert len(rows)==74 and len({r[0] for r in rows})==74
assert [sum(r[3]==s for r in rows) for s in ('hide_warning','transparent_sensors','hide_buttons')]==[46,24,4]
ownership=[f'patch\t{Path("/jci/nativegui/images",r[0]).as_posix()}\t{r[3]}=true' for r in rows]
assert (SOURCE/'managed-paths.tsv').read_text().splitlines()==ownership
# Same size as stock and no pixel above the intended opacity: 40% background/car, 70% bars.
def rgba(path):
    d=path.read_bytes();width,height,*kind=struct.unpack('>IIBBBBB',d[16:29]);assert kind==[8,6,0,0,0],path
    pos=8;packed=b''
    while pos<len(d):
        n=int.from_bytes(d[pos:pos+4],'big')
        if d[pos+4:pos+8]==b'IDAT':packed+=d[pos+8:pos+8+n]
        pos+=n+12
    raw=zlib.decompress(packed);stride=width*4;previous=bytearray(stride);pixels=bytearray()
    for y in range(height):
        mode=raw[y*(stride+1)];line=bytearray(raw[y*(stride+1)+1:(y+1)*(stride+1)])
        for x in range(stride):
            a=line[x-4] if x>3 else 0;b=previous[x];c=previous[x-4] if x>3 else 0;q=a+b-c
            line[x]=(line[x]+[0,a,b,(a+b)//2,min((abs(q-a),0,a),(abs(q-b),1,b),(abs(q-c),2,c))[2]][mode])&255
        pixels+=line;previous=line
    return (width,height),pixels
sizes={'Background_sm':(123,243),'Background_sm_4s':(123,211),'Car_sm':(84,172),'Car_Ds_sm':(84,172)}
for name in (r[0][9:-4] for r in rows if r[3]=='transparent_sensors'):
    size,pixels=rgba(SOURCE/f'assets/sensors/{name}.png');solid=name in sizes
    expected=sizes.get(name) or ((84,55 if name[0]=='F' else 71) if 'Ctr' in name else (39,38 if name[0]=='F' else 39))
    assert size==expected and max(pixels[3::4])==(102 if solid else 179),(name,size,max(pixels[3::4]))
for width,height in ((800,50),(801,50),(60,70)):
    d=(SOURCE/f'assets/transparent-{width}x{height}.png').read_bytes()
    assert d[:8]==b'\x89PNG\r\n\x1a\n' and struct.unpack('>IIBBBBB',d[16:29])==(width,height,8,6,0,0,0)
    pos=8; encoded=b''
    while pos<len(d):
        n=int.from_bytes(d[pos:pos+4],'big');kind=d[pos+4:pos+8];data=d[pos+8:pos+8+n]
        assert zlib.crc32(kind+data)&0xffffffff==int.from_bytes(d[pos+8+n:pos+12+n],'big')
        if kind==b'IDAT': encoded+=data
        pos+=n+12
    assert zlib.decompress(encoded)==(b'\0'+b'\xff\xff\xff\0'*width)*height

# A synthetic camera page script that contains only the stock lines the patch needs, and its patched version.
def script(patch):
    old=[];new=[]
    for line in patch.splitlines():
        if line.startswith(('--- ','+++ ')):continue
        if line.startswith('@@ '):
            start=int(re.match(r'@@ -(\d+)',line)[1]);filler=[f'// stock line {n}' for n in range(len(old)+1,start)]
            old+=filler;new+=filler;continue
        if line[0]!='+':old.append(line[1:])
        if line[0]!='-':new.append(line[1:])
    return ['\n'.join(lines+['// end','']).encode() for lines in (old,new)]
STOCK_JS,PATCHED_JS=script((SOURCE/'assets/backupparkingApp.patch').read_text())

checks=0
with tempfile.TemporaryDirectory(prefix='cmu-safety-images-') as directory:
    b=Path(directory);usb=b/'usb';internal=b/'internal';persist=b/'persist';bins=b/'bin'
    for p in (usb,internal,persist,bins):p.mkdir()
    shutil.copytree(ROOT/'usb/lib',usb/'lib')
    shutil.copyfile(ROOT/'usb/installer.sh',usb/'installer.sh')
    shutil.copyfile(ROOT/'usb/VERSION',usb/'VERSION')
    worker=usb/'tweaks/reverse-camera';shutil.copytree(SOURCE,worker,ignore=shutil.ignore_patterns('tests','*.txt','*.md','*.tsv'))
    # Copy only the inventory/ownership text deliberately excluded above.
    shutil.copyfile(SOURCE/'assets/camera-images.tsv',worker/'assets/camera-images.tsv')
    shutil.copyfile(SOURCE/'managed-paths.tsv',worker/'managed-paths.tsv')
    shutil.copytree(ROOT/'usb/tweaks/restore-system',usb/'tweaks/restore-system')
    images=internal/'images';(images/'MiniView').mkdir(parents=True)
    if '--full' not in sys.argv:
        rows=[next(r for r in rows if r[0]==n) for n in ('SafetyText_DE_German.png','SafetyText_UK_English.png','MiniView/BackCtr_1_sm.png','MiniView/Car_sm.png','AdjustBtn_Ds.png','/jci/gui/apps/backupparking/js/backupparkingApp.js')]
    originals={}
    for row in rows:
        if row[0][0]=='/':
            row[0]=bp(internal)+row[0].removeprefix('/jci');Path(row[0]).parent.mkdir(parents=True);originals[row[0]]=STOCK_JS
            Path(row[0]).write_bytes(STOCK_JS);row[1]=md5(STOCK_JS);continue
        originals[row[0]]=b'synthetic original PNG fixture '+row[0].encode()
        (images/row[0]).write_bytes(originals[row[0]]);row[1]=md5(originals[row[0]])
    write(worker/'assets/camera-images.tsv',''.join('\t'.join(r)+'\n' for r in rows))
    write(worker/'managed-paths.tsv',''.join('patch\t'+bp(images/r[0])+'\t'+r[3]+'=true\n' for r in rows))
    fields=dict(l.split('=',1) for l in (worker/'manifest.conf').read_text().splitlines() if '=' in l and l[0]!='#')
    primary=images/Path(fields['target']).name
    m=(worker/'manifest.conf').read_text().replace(fields['target'],bp(primary)).replace(fields['oem_backup_md5'],md5(originals[primary.name]))
    write(worker/'manifest.conf',m)
    rp=usb/'tweaks/restore-system/manifest.conf';write(rp,rp.read_text().replace('target=/jci','target='+bp(internal)))
    version=b/'version';mounts=b/'mounts';gpio=b/'gpio'
    write(version,'JCI_SW_VER="MAZ_CMU-150_74.00.324"\n');write(gpio,'0\n')
    write(mounts,f'mock {bp(usb)} vfat rw 0 0\n/dev/root {bp(internal)} relfs ro 0 0\n/dev/mmcblk0p1 {bp(persist)} relfs rw 0 0\n')
    replacements={'/tmp/buc_installed':bp(b/'buc_installed'),'/jci/nativegui/images':bp(images),'/jci/gui/apps/backupparking':bp(internal/'gui/apps/backupparking'),'/tmp/mnt/data_persist':bp(persist),'/proc/mounts':bp(mounts),'/jci/version.ini':bp(version),'/tmp/mzd-packages.lock':bp(b/'packages.lock'),'/tmp/mzd-restore-system.lock':bp(b/'restore.lock'),'/tmp/mzd-$LOCK_GROUP-tweak.lock':bp(b/'target.lock'),'/sys/class/gpio/Watchdog\\ Disable/value':shlex.quote(bp(gpio)),'MZD_SHIM_ROOT=/':'MZD_SHIM_ROOT='+bp(internal),"EXPORT_SOURCE='/jci'":"EXPORT_SOURCE="+bp(internal)}
    for p in usb.rglob('*.sh'):
        s=p.read_text()
        for a,v in replacements.items():s=s.replace(a,v)
        s=s.replace('/tmp/mnt/sd[a-z][0-9]*|/mnt/sd[a-z][0-9]*',shlex.quote(bp(usb)))
        if p.name=='camera.sh':s=s.replace('warnings!=46',f"warnings!={sum(r[3]=='hide_warning' for r in rows)}").replace('sensors!=24',f"sensors!={sum(r[3]=='transparent_sensors' for r in rows)}").replace('buttons!=4',f"buttons!={sum(r[3]=='hide_buttons' for r in rows)}")
        s=s.replace('#!/bin/sh\n','#!/bin/sh\nPATH='+shlex.quote(bp(bins)+':/usr/bin:/bin')+'\nexport PATH\n',1)
        write(p,s)
    # BackCameraType as com.jci.settings answers the stock request, and the result file of the camera signal test.
    camera_type=b/'camera-type';signal=b/'buc_installed'
    write(bins/'dbus-send','#!/bin/sh\ncase "$*" in\n *com.jci.settings.Get_Settings_S16*string:Vehicle*string:BackCameraType*uint32:0*uint32:11141636*) ;;\n *) exit 1 ;;\nesac\n[ -f '+shlex.quote(bp(camera_type))+' ] || exit 1\nread -r value state < '+shlex.quote(bp(camera_type))+'\nprintf "   int16 %s\\n   uint32 0\\n   uint32 %s\\n" "$value" "$state"\n')
    def camera(kind,detected=None,state=100):
        camera_type.unlink(missing_ok=True);signal.unlink(missing_ok=True)
        if kind is not None:camera_type.write_text(f'{kind} {state}\n')
        if detected is not None:signal.write_bytes(detected)
    camera(2)
    write(bins/'sync','#!/bin/sh\nexit 0\n');write(bins/'mount','#!/bin/sh\nexit 0\n')
    write(bins/'df','#!/bin/sh\nprintf "Filesystem 1024-blocks Used Available Capacity Mounted\\nmock 1000000 1 999999 1%% persist\\n"\n')
    if os.environ.get('CMU_TEST_BUSYBOX'):
        busybox=shutil.which('busybox');assert busybox,'BusyBox requested but missing.'
        for name in ['awk','patch','diff','cp','cmp','md5sum','cut','readlink','dirname','mktemp','mkdir','rm','cat','grep','find','sort','stat','head','tail','od','dd','tr','sed','date','du']:
            os.symlink(busybox,bins/name)
        real_mv=shlex.quote(bp(busybox))+' mv'
    else:
        real_mv=shlex.quote(subprocess.run([SHELL,'-c','command -v mv'],capture_output=True,text=True,check=True).stdout.strip())
    warnings=[r for r in rows if r[3]=='hide_warning'];sensors=[r for r in rows if r[3]=='transparent_sensors']
    buttons=[r for r in rows if r[3]=='hide_buttons'];page=Path(buttons[-1][0]);assert page.name=='backupparkingApp.js'
    ALL=('transparent_sensors=true','hide_buttons=true')
    def payload(row):return PATCHED_JS if row[2].endswith('.patch') else (worker/'assets'/row[2]).read_bytes()
    first=images/rows[0][0];second=images/rows[1][0];fail=b/'fail';critical=b/'critical';tripped=b/'tripped'
    write(bins/'mv','#!/bin/sh\nfor arg do destination=$arg; done\nif [ -f '+shlex.quote(bp(fail))+' ] && [ "$destination" = '+shlex.quote(bp(second))+' ]; then\n if [ ! -f '+shlex.quote(bp(tripped))+' ]; then : > '+shlex.quote(bp(tripped))+'; exit 1; fi\nfi\nif [ -f '+shlex.quote(bp(critical))+' ] && [ -f '+shlex.quote(bp(tripped))+' ] && [ "$destination" = '+shlex.quote(bp(first))+' ]; then exit 1; fi\nexec '+real_mv+' "$@"\n')
    def call(action,code=0,direct=False,options=()):
        global checks
        args=[bp(worker/'run.sh'),action] if direct else [bp(usb/'installer.sh'),'action','reverse-camera',action,*options]
        env=dict(os.environ)
        if direct:env['MZD_WORKER_DIRECT']='1'
        r=subprocess.run([SHELL,*args],env=env,capture_output=True,text=True,timeout=600)
        assert r.returncode==code,(action,code,r.returncode,r.stdout,r.stderr)
        checks+=1;return r
    def status(expected):
        before={p.relative_to(b):p.read_bytes() for p in b.rglob('*') if p.is_file()}
        r=call('status',direct=True);assert r.stdout==expected+'\n',(r.stdout,r.stderr)
        if expected in ('broken','unavailable'):assert r.stderr
        assert before=={p.relative_to(b):p.read_bytes() for p in b.rglob('*') if p.is_file()},'Status mutated files'
    def original():
        assert all((images/n).read_bytes()==d for n,d in originals.items())
        assert gpio.read_text()=='0\n' and not (b/'target.lock').exists()
        assert not list(internal.rglob('*.mzd-restore-*'))
    if '--restore-only' in sys.argv:
        def restore(code=0):
            r=subprocess.run([SHELL,bp(usb/'installer.sh'),'action','restore-system','run','scope=all'],capture_output=True,text=True,timeout=600)
            assert r.returncode==code,(r.stdout,r.stderr,[p.read_text()[-5000:] for p in usb.glob('reports/restore-system/*/run.log')])
        call('install',options=ALL)
        restore()
        original();assert not list(internal.rglob('*.org'))
        assert not (persist/'mzd-tweaks/installed/reverse-camera').exists()
        assert list(usb.glob('reports/restore-system/*/reset-hooks/reverse-camera/camera-images.tsv'))
        # With one option saved, the hook and the reset cover its images only.
        call('install');restore();original()
        assert not (persist/'mzd-tweaks/installed/reverse-camera').exists()
        # Installed: a deleted image is recreated from its verified backup, and refused without one.
        call('install');backup=Path(str(first)+'.org');kept=backup.read_bytes()
        first.unlink();backup.unlink();restore(1)
        assert not first.exists() and (persist/'mzd-tweaks/installed/reverse-camera').exists()
        backup.write_bytes(kept);restore();original()
        assert not (persist/'mzd-tweaks/installed/reverse-camera').exists()
        # Not installed: a foreign or missing image without a backup must not block Restore System.
        foreign=images/sensors[0][0];foreign.write_bytes(b'foreign image')
        missing=images/sensors[1][0];missing.unlink()
        first.write_bytes((worker/'assets'/rows[0][2]).read_bytes());Path(str(first)+'.org').write_bytes(originals[rows[0][0]])
        restore()
        assert foreign.read_bytes()==b'foreign image' and not missing.exists() and first.read_bytes()==originals[rows[0][0]]
        print('CAMERA_RESTORE_PASSED: full controller restore, verified originals, receipt and backup cleanup;',len(rows),'files.')
        raise SystemExit(0)
    # The file ends with a NUL byte on the CMU.
    INFO='info\tDetected a supported reversing camera.';NONE='block\tNo reversing camera detected. If the car has one, restart the CMU'
    VIEW360='block\tDetected a 360 view camera.';UNKNOWN='warning\tCannot detect the reversing camera.'
    for reading,record in [((2,),INFO),((0,b'2\0'),INFO),((1,b'2\0'),INFO),((0,b'1\0'),NONE),((1,b'1\0'),NONE),((3,),VIEW360),
            ((3,b'2\0'),VIEW360),((0,),UNKNOWN),((0,b''),UNKNOWN),((0,b'7\0'),UNKNOWN),((None,b'1\0'),UNKNOWN),((4,b'1\0'),UNKNOWN),((3,None,200),UNKNOWN)]:
        camera(*reading);blocked=record.startswith('block')
        shown=subprocess.run([SHELL,bp(usb/'installer.sh'),'preflight-info','reverse-camera'],capture_output=True,text=True,timeout=60)
        assert shown.returncode==int(blocked) and shown.stdout.startswith(record) and shown.stdout.count('\n')==1,(reading,shown)
        status('unavailable' if blocked else 'uninstalled')
        if blocked:
            for direct in (True,False):
                refused=call('install',1,direct=direct)
                assert record.split('\t')[1] in refused.stderr,(reading,refused)
            original();assert not list(internal.rglob('*.org')) and not (persist/'mzd-tweaks/installed/reverse-camera').exists()
    # An unknown camera is only a warning: the installation still works.
    camera(None);call('install',options=ALL);status('installed');call('uninstall');original()
    # A camera that disappears later neither breaks the installed tweak nor blocks its removal.
    for reading in ((0,b'1\0'),(3,),(None,)):
        camera(2);call('install',options=ALL);camera(*reading);status('installed')
        call('uninstall');original()
    camera(2)
    status('uninstalled')
    missing=first.read_bytes();first.unlink();status('unavailable');first.write_bytes(missing)
    first.write_bytes(b'foreign');status('unavailable');call('install',1,direct=True);assert first.read_bytes()==b'foreign';first.write_bytes(missing)
    write(Path(str(first)+'.org'),'foreign backup');status('unavailable');Path(str(first)+'.org').unlink()
    if os.name!='nt':
        first.unlink();first.symlink_to(images/rows[1][0])
        before={p.relative_to(b):p.read_bytes() for p in b.rglob('*') if p.is_file()}
        rejected=call('status',1,direct=True)
        assert not rejected.stdout and 'Symbolic link' in rejected.stderr
        assert before=={p.relative_to(b):p.read_bytes() for p in b.rglob('*') if p.is_file()}
        first.unlink();first.write_bytes(missing)
    write(fail,'1');failed=call('install',1,direct=True)
    assert tripped.exists(),('Injected write failure was not reached.',failed.stdout,failed.stderr,[p.read_text()[-4000:] for p in usb.glob('reports/reverse-camera/*/run.log')])
    original();fail.unlink();tripped.unlink()
    # Start the managed lifecycle from a clean original state after rollback probes.
    for backup in internal.rglob('*.org'):backup.unlink()
    saved_meta={}
    for original_path in [images/r[0] for r in rows]:
        original_path.chmod(0o640);os.utime(original_path,(1234567800,1234567890))
        st=original_path.stat();saved_meta[original_path]=(st.st_mode & 0o7777,st.st_uid,st.st_gid,st.st_mtime_ns)
    # Options select which images are replaced, owned and checked.
    record=persist/'mzd-tweaks/installed/reverse-camera/paths.tsv'
    def system_mode():
        r=subprocess.run([SHELL,bp(usb/'installer.sh'),'system-check'],capture_output=True,text=True,timeout=60)
        assert r.returncode==0,(r.stdout,r.stderr)
        return r.stdout.splitlines()[0].split('\t')[1]
    # Only the stock camera page or exactly this patch is accepted.
    for changed in (STOCK_JS+b'// other mod\n',PATCHED_JS+b'// other mod\n',b'other mod\n'):
        page.write_bytes(changed);status('unavailable');call('install',1,options=ALL);assert page.read_bytes()==changed
    page.write_bytes(STOCK_JS);os.chmod(page,0o640);os.utime(page,(1234567800,1234567890));original()
    refused=call('install',1,options=('hide_warning=false',))
    assert 'Turn on at least one option' in refused.stderr and not record.exists();original()
    for options,on,off in [((),warnings,sensors+buttons),(('hide_warning=false','transparent_sensors=true'),sensors,warnings+buttons),(('hide_warning=false','hide_buttons=true'),buttons,warnings+sensors)]:
        # An image of an option that is off is ignored, even when another mod changed it.
        other=images/off[0][0];other.write_bytes(b'other mod')
        call('install',options=options)
        assert all((images/r[0]).read_bytes()==payload(r) for r in on)
        assert other.read_bytes()==b'other mod' and not Path(str(other)+'.org').exists()
        assert record.read_text().splitlines()==['patch\t'+bp(images/r[0]) for r in on]
        assert all((images/r[0]).read_bytes()==originals[r[0]] for r in off[1:])
        other.write_bytes(originals[off[0][0]]);os.chmod(other,0o640);os.utime(other,(1234567800,1234567890))
        assert system_mode()!='post_reflash','Images of an unselected option must not look like a reflash.'
        assert call('install',options=options).stdout.endswith('is already installed.\n')
        call('uninstall');original();assert not list(internal.rglob('*.org'))
    retired=persist/'mzd-tweaks/installed/remove-safety-warnings';retired.mkdir(parents=True)
    blocked='block\tThe older tweak Remove Safety Warnings is installed. Uninstall it first, then install this one.\n'
    shown=subprocess.run([SHELL,bp(usb/'installer.sh'),'preflight-info','reverse-camera'],capture_output=True,text=True,timeout=60)
    assert (shown.returncode,shown.stdout)==(1,blocked),shown
    assert blocked in call('install',1).stderr
    # On an unsupported car the camera is the reason: uninstalling the old tweak would not help.
    camera(3)
    shown=subprocess.run([SHELL,bp(usb/'installer.sh'),'preflight-info','reverse-camera'],capture_output=True,text=True,timeout=60)
    assert shown.returncode==1 and shown.stdout.startswith(VIEW360) and shown.stdout.count('\n')==1,shown
    camera(2)
    retired.rmdir();original()
    call('install',options=ALL);status('installed')
    assert all((images/r[0]).read_bytes()==payload(r) for r in rows)
    backup=Path(str(first)+'.org');kept=backup.read_bytes();backup.unlink();status('broken');backup.write_bytes(kept)
    write(first,'foreign edit');status('broken');call('uninstall',1,direct=True);assert first.read_text()=='foreign edit';first.write_bytes((worker/'assets'/rows[0][2]).read_bytes())
    page.write_bytes(PATCHED_JS+b'// foreign edit\n');status('broken');page.write_bytes(PATCHED_JS);status('installed')
    # Removal must use the saved worker/assets, never the replacement USB files.
    (worker/'assets/backupparkingApp.patch').write_bytes(b'replacement bad patch')
    (worker/'assets/transparent-800x50.png').write_bytes(b'replacement bad asset')
    call('uninstall');original()
    assert not list(internal.rglob('*.org')), 'managed uninstall must remove all owned image backups'
    for original_path,expected in saved_meta.items():
        st=original_path.stat()
        assert (st.st_mode & 0o7777,st.st_uid,st.st_gid,st.st_mtime_ns)==expected
    for name in ('transparent-800x50.png','backupparkingApp.patch'):shutil.copyfile(SOURCE/'assets'/name,worker/'assets'/name)
    status('uninstalled')
    # Unknown concurrent state during failed rollback is critical and remains archived.
    write(fail,'1');write(critical,'1');call('install',2,direct=True)
    assert first.read_bytes()==(worker/'assets'/rows[0][2]).read_bytes()
    assert list(usb.glob('reports/reverse-camera/*/files/1/before.data'))
    print('CAMERA_IMAGES_PASSED:',checks,'real entrypoint checks;',len(rows),'transaction files; all 74 inventory entries, transparent PNGs and sensor opacity verified.')
