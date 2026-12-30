"""Real export entrypoints/jobs with isolated source trees, USB and commands."""
from pathlib import Path
import hashlib
import os
import re
import shutil
import shlex
import subprocess
import tempfile
import calendar
import time
import zipfile
from cases import CASES
from limits import limit, tries

ROOT = Path(__file__).resolve().parents[2]
SHELL = 'C:/Program Files/Git/bin/bash.exe' if os.name == 'nt' else '/bin/sh'
assert {k for k, v in CASES.items() if v == 'export-command'} == {'backup-cmu', 'logs-collector'}
def bp(p):
    s = Path(p).resolve().as_posix()
    return '/' + s[0].lower() + s[2:] if len(s) > 1 and s[1] == ':' else s
def write(p, text):
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(text, encoding='utf-8', newline='\n'); p.chmod(0o755)
checks = 0
with tempfile.TemporaryDirectory(prefix='cmu-export-') as directory:
    base = Path(directory); usb = base/'usb'; source = base/'source'; bins = base/'bin'; state = base/'state'
    source.mkdir(); bins.mkdir(); state.mkdir()
    write(source/'first.log', 'first\n'); write(source/'nested/second log.txt', 'second\n')
    # Log Collector's tweak logs are read from a fake CMU (DIAG_ROOT); the board type from fake GPIO values.
    cmu = base/'cmu'
    write(cmu/'tmp/carplay_bridge.log', 'bridge\n')
    for name in ['aa-ap-start', 'cluster-language', 'fuel-ending-mmui']: write(cmu/('tmp/'+name+'.log'), name+'\n')
    write(cmu/'data_persist/log/aaw-boot-1.dmesg', 'one\n')
    write(cmu/'data_persist/log/aaw-boot-2.dmesg', 'two\n')
    write(cmu/'data_persist/log/other.log', 'not a tweak log\n')
    write(cmu/'tmp/wcp_board.log', 'x' * (8388608 + 1))
    os.symlink(bp(cmu/'data_persist/log/other.log'), cmu/'tmp/aaw_listend.log')
    gpio = base/'gpio'
    write(gpio/'DI_TP1056/value', '0\n'); write(gpio/'DI_TP1029/value', '0\n')
    # The HUD and the CMU language come from a fake dbus-send (below); the cluster and HUD language setting from
    # a saved installation of cluster-language on the fake CMU.
    cluster_language = cmu/'tmp/mnt/data_persist/mzd-tweaks/installed/cluster-language'
    write(cluster_language/'state.conf', 'format=1\nstate=installed\n')
    write(cluster_language/'package/settings.conf', 'hud_display_language=en-uk\nhud_display_code=0\n')
    # Backup System archives two directories, named jci and etc like the real ones.
    write(base/'jci/first.log', 'first\n'); write(base/'jci/nested/second log.txt', 'second\n'); write(base/'etc/hosts', '127.0.0.1 localhost\n')
    autostart_file = base/'autostart'
    write(autostart_file, '#!/bin/sh\nexit 0\n')
    aap_file = base/'aap_service'
    write(aap_file, 'aap\n')
    cfg80211_file = base/'cfg80211.ko'
    write(cfg80211_file, 'cfg80211\n')
    syslog_conf = base/'syslog-ng.conf'
    oem_syslog_text = (
        '@version: 3.3\n\n'
        'destination d_error_log {\n'
        '    program("/jci/tools/process-log  /data_persist/log/error_logs/ 2048" flags(no-multi-line) template(t_default));\n'
        '};\n\n'
        'destination d_ram_log {\n'
        '    # Error log file\n'
        '    program("/jci/tools/process-log  /var/log/running_log/ 512" flags(no-multi-line) template(t_default));\n'
        '};\n'
    )
    oem_syslog_md5 = hashlib.md5(oem_syslog_text.encode('utf-8')).hexdigest()
    write(syslog_conf, oem_syslog_text)
    shutil.copytree(ROOT/'usb/lib', usb/'lib')
    # A fixed car clock: 2026-11-01 16:49:39 UTC (development/CMU-time.md).
    write(base/'rtc', '1793551779\n'); dt=usb/'lib/datetime.sh'
    write(dt, dt.read_text().replace('/sys/class/rtc/rtc0/since_epoch', bp(base/'rtc')))
    shutil.copyfile(ROOT/'usb/installer.sh', usb/'installer.sh')
    version = base/'version'; mounts = base/'mounts'; events = base/'events'
    write(version, 'JCI_SW_VER="MAZ_CMU-150_74.00.324"\nJCI_SW_VER_PATCH="A"\nJCI_SW_FLAVOR="cmu150_NA_N"\n')
    write(mounts, 'mock '+bp(usb)+' vfat ro 0 0\n')
    lib = usb/'lib/export.sh'
    text = lib.read_text().replace('/jci/version.ini', bp(version)).replace('/proc/mounts', bp(mounts))
    text = text.replace('/tmp/mnt/sd[a-z][0-9]*|/mnt/sd[a-z][0-9]*', shlex.quote(bp(usb)))
    write(lib, text)
    report_lib = usb/'lib/report.sh'
    write(report_lib, report_lib.read_text().replace('/jci/version.ini', bp(version)))
    vehicle_lib = usb/'lib/vehicle.sh'
    write(vehicle_lib, vehicle_lib.read_text().replace('/sys/class/gpio', bp(gpio)))
    for id_ in ['backup-cmu', 'logs-collector']:
        folder = usb/'tweaks'/id_; shutil.copytree(ROOT/'usb/tweaks'/id_, folder)
        manifest = folder/'manifest.conf'
        data = (
            manifest.read_text()
            .replace('target=/jci', 'target='+bp(source))
            .replace('target=/data/log/syslog-ng.conf', 'target='+bp(syslog_conf))
            .replace('oem_backup_md5=62b15df0e73fd732774e9c5968041899', 'oem_backup_md5='+oem_syslog_md5)
        )
        write(manifest, data)
        worker = folder/'run.sh'
        worker_text = worker.read_text().replace('#!/bin/sh\n', '#!/bin/sh\nPATH='+shlex.quote(bp(bins)+':/usr/bin:/bin')+'\nexport PATH\n', 1)
        worker_text = worker_text.replace("EXPORT_SOURCES='/jci /etc'", "EXPORT_SOURCES=" + shlex.quote(bp(base/'jci') + ' ' + bp(base/'etc')))
        worker_text = worker_text.replace("EXPORT_FILES='/usr/bin/autostart /usr/bin/aap_service /data/log/syslog-ng.conf /lib/modules/3.0.35/kernel/net/wireless/cfg80211.ko'", "EXPORT_FILES=" + shlex.quote(bp(autostart_file) + ' ' + bp(aap_file) + ' ' + bp(syslog_conf) + ' ' + bp(cfg80211_file)))
        worker_text = worker_text.replace("EXPORT_SOURCE=${LOG_ROTATION_PATH%/}", "EXPORT_SOURCE=" + shlex.quote(bp(source)))
        worker_text = worker_text.replace("DIAG_ROOT=''", "DIAG_ROOT=" + shlex.quote(bp(cmu)))
        write(worker, worker_text)
    # Both target and mock mount paths include no fixed drive-letter assumptions.
    write(bins/'mount', '''#!/bin/sh
[ "$3" = USB ] || { echo FORBIDDEN_MOUNT >> EVENTS; exit 90; }
[ "$2" = rw,remount ] || { echo FORBIDDEN_USB_RO >> EVENTS; exit 91; }
echo mount >> EVENTS
awk -v mode="$2" '{$4=(mode=="rw,remount"?"rw":"ro"); print}' MOUNTS > NEXT
mv NEXT MOUNTS
'''.replace('USB',shlex.quote(bp(usb))).replace('EVENTS',shlex.quote(bp(events)))
          .replace('MOUNTS',shlex.quote(bp(mounts))).replace('NEXT',shlex.quote(bp(base/'mounts.next'))))
    write(bins/'sync', '#!/bin/sh\necho sync >> '+shlex.quote(bp(events))+'\n')
    for name in ['reboot','killall','iptables','sshd']:
        write(bins/name,'#!/bin/sh\necho FORBIDDEN >> '+shlex.quote(bp(events))+'\nexit 90\n')
    write(bins/'df', '#!/bin/sh\nprintf "Filesystem 1024-blocks Used Available Capacity Mounted\\nmock 999999 1 999998 1%% usb\\n"\n')
    # The car's services, as lib/vehicle.sh asks them: a color windshield HUD and Hungarian. With the file
    # dbus-fail they do not answer.
    write(bins/'dbus-send', '''#!/bin/sh
[ ! -e FAIL ] || exit 1
case "$*" in
    *Get_Settings_S16*LanguageDisplay*) printf '   int16 24\\n   uint32 0\\n   uint32 100\\n' ;;
    *GetCMUControlReq*byte:13*) printf '   byte 1\\n' ;;
    *GetCMUControlReq*byte:26*) printf '   byte 2\\n' ;;
    *) exit 1 ;;
esac
'''.replace('FAIL',shlex.quote(bp(base/'dbus-fail'))))
    # With the file cp-fail, copying the CarPlay bridge log stops halfway.
    write(bins/'cp', '''#!/bin/sh
if [ -e FAIL ]; then
    for last in "$@"; do :; done
    case "$last" in */tweak-logs/tmp/carplay_bridge.log) printf 'bri' > "$last"; echo 'cp: write error' >&2; exit 1 ;; esac
fi
exec REAL "$@"
'''.replace('FAIL',shlex.quote(bp(base/'cp-fail'))).replace('REAL',shlex.quote(bp(shutil.which('cp')) if os.name=='nt' else shutil.which('cp'))))
    # Real ZIP bytes are generated/verified using a portable stand-in, not a CMU zip binary.
    helper=base/'zip_mock.py'
    write(helper, '''import sys,os,zipfile,time
from pathlib import Path
def p(s):
 if os.name=='nt' and len(s)>3 and s[0]=='/' and s[2]=='/':s=s[1]+':'+s[2:]
 return Path(s)
base=p(sys.argv[1]);mode=sys.argv[2];args=sys.argv[3:]
if (base/('fail-'+mode)).exists():raise SystemExit(1)
if mode=='zip':
 time.sleep(0.2)
 with zipfile.ZipFile(p(args[-2]),'w',zipfile.ZIP_DEFLATED) as z:
  for f in p(args[-1]).rglob('*'):
   if f.is_file():z.write(f,f.as_posix())
else:
 with zipfile.ZipFile(p(args[-1])) as z:assert z.testzip() is None
''')
    for name in ['zip','unzip']:
        write(bins/name,'#!/bin/sh\nexec '+shlex.quote(bp(Path(os.sys.executable)))+' '+shlex.quote(bp(helper))+' '+shlex.quote(bp(base))+' '+name+' "$@"\n')
    env=dict(os.environ,INSTALLER_STATE=bp(state))
    def command(id_,args,expected=0):
        global checks
        r=subprocess.run([SHELL,bp(usb/'tweaks'/id_/'run.sh')]+args,env=env,capture_output=True,text=True,timeout=limit(20))
        assert r.returncode==expected,(id_,args,r.returncode,r.stdout,r.stderr)
        assert not events.exists() or 'FORBIDDEN' not in events.read_text()
        checks+=1;return r
    original={p.relative_to(base).as_posix():p.read_bytes() for d in ['source','jci','etc'] for p in (base/d).rglob('*') if p.is_file()}
    for id_ in ['backup-cmu','logs-collector']:
        if events.exists():events.unlink()
        snapshot={p.relative_to(usb).as_posix():p.read_bytes() for p in usb.rglob('*') if p.is_file()}
        assert command(id_,['status']).stdout=='uninstalled\n'
        assert not events.exists() and not (usb/'exports').exists() if id_=='backup-cmu' else not events.exists()
        assert snapshot=={p.relative_to(usb).as_posix():p.read_bytes() for p in usb.rglob('*') if p.is_file()}
        command(id_,[]); command(id_,['--help']); command(id_,['install'],1)
        r=command(id_,['run']);assert 'Saved to USB:' in r.stdout
        assert ' rw ' in mounts.read_text()
        complete=list((usb/'exports'/id_).glob('*-complete'));assert len(complete)==1
        assert (complete[0]/'run.log').read_text().startswith('Start: '),'run.log starts with the time line'
        if id_=='backup-cmu':
            with zipfile.ZipFile(complete[0]/'jci.zip') as z:assert z.testzip() is None and len(z.namelist())==2
            with zipfile.ZipFile(complete[0]/'etc.zip') as z:assert z.testzip() is None and z.namelist()==['etc/hosts']
            assert (complete[0]/bp(autostart_file).lstrip('/')).read_text()=='#!/bin/sh\nexit 0\n'
            assert (complete[0]/bp(syslog_conf).lstrip('/')).read_text()==oem_syslog_text
            assert (complete[0]/bp(cfg80211_file).lstrip('/')).read_text()=='cfg80211\n'
        else:
            assert (complete[0]/'logs/nested/second log.txt').read_text()=='second\n'
            tweak_logs=complete[0]/'tweak-logs'
            copied={p.relative_to(tweak_logs).as_posix():p.read_text() for p in tweak_logs.rglob('*') if p.is_file()}
            assert copied=={'tmp/carplay_bridge.log':'bridge\n','tmp/aa-ap-start.log':'aa-ap-start\n','tmp/cluster-language.log':'cluster-language\n','tmp/fuel-ending-mmui.log':'fuel-ending-mmui\n','data_persist/log/aaw-boot-1.dmesg':'one\n','data_persist/log/aaw-boot-2.dmesg':'two\n'},copied
            run_log=(complete[0]/'run.log').read_text()
            assert 'Tweak log not present: /data_persist/log/aaw-boot.log\n' in run_log,run_log
            assert 'Tweak log skipped: /tmp/aaw_listend.log (a link or not a readable file)\n' in run_log,'a linked log is not followed'
            assert 'Tweak log skipped: /tmp/wcp_board.log (8388609 bytes, 8388601 left for tweak logs)\n' in run_log,run_log
            assert 'aaw-boot-*.dmesg' not in run_log and 'other.log' not in run_log,run_log
            assert 'Copied 6 tweak log files.' in r.stdout and 'incomplete' not in r.stdout,r.stdout
            system='Firmware: 74.00.324A NA N\nBoard type: legacy (no native wireless CarPlay)\n'
            assert (complete[0]/'system.txt').read_text()==system+'HUD: Windshield HUD, color (WHUD_color)\nCMU language: LANGS_HU_HUNGARIAN (code 24)\nInstrument Cluster and HUD Language: en-uk\n'
            # The car's services do not answer, the tweak is not installed and a log cannot be copied: the export
            # still completes, says so and keeps no partial file.
            write(base/'dbus-fail','yes'); write(base/'cp-fail','yes'); shutil.rmtree(cluster_language)
        r=command(id_,['run']);second=set((usb/'exports'/id_).glob('*-complete'))-set(complete);assert len(second)==1
        if id_=='logs-collector':
            second=second.pop()
            assert 'The tweak logs are incomplete; see run.log.\n' in r.stdout and 'Copied 5 tweak log files.' in r.stdout,r.stdout
            assert 'cp: write error\nTweak log not copied: /tmp/carplay_bridge.log\n' in (second/'run.log').read_text()
            assert not (second/'tweak-logs/tmp/carplay_bridge.log').exists(),'a partial copy is removed'
            assert (second/'system.txt').read_text()==system+'HUD: unknown\nCMU language: unknown\nInstrument Cluster and HUD Language: not installed\n'
            (base/'dbus-fail').unlink(); (base/'cp-fail').unlink()
    # backup-cmu declares firmware=any: every version passes, as does an unreadable version.ini.
    # Firmware-pinned export workers accept their manifest firmware (including 74.00.331 and 74.00.333) and reject others.
    for fw, logs_expected in [('74.00.331','uninstalled\n'),('74.00.332','uninstalled\n'),('74.00.333','uninstalled\n'),('74.00.999','unavailable\n')]:
        write(version,'JCI_SW_VER="MAZ_CMU-150_'+fw+'"\n')
        r=command('backup-cmu',['status']);assert r.stdout=='uninstalled\n' and r.stderr=='',(fw,r.stdout,r.stderr)
        r=command('logs-collector',['status']);assert r.stdout==logs_expected,(fw,r.stdout,r.stderr)
        assert ('Requires firmware 74.00.324 74.00.331 74.00.332 74.00.333.' in r.stderr)==(logs_expected=='unavailable\n'),(fw,r.stderr)
    version.rename(base/'version.away')
    r=command('backup-cmu',['status']);assert r.stdout=='uninstalled\n' and r.stderr=='',(r.stdout,r.stderr)
    command('backup-cmu',['run'])
    assert len(list((usb/'exports/backup-cmu').glob('*-complete')))==3
    (base/'version.away').rename(version)
    write(version,'JCI_SW_VER="MAZ_CMU-150_74.00.324"\n')
    # A missing /etc is a reported unavailable state; missing extra files are skipped as a partial backup.
    (base/'etc').rename(base/'etc.away')
    r=command('backup-cmu',['status']);assert r.stdout=='unavailable\n' and 'Source directory is unavailable' in r.stderr
    (base/'etc.away').rename(base/'etc')
    autostart_file.rename(base/'autostart.away')
    r=command('backup-cmu',['status']);assert r.stdout=='uninstalled\n' and r.stderr=='',(r.stdout,r.stderr)
    before_partial=set((usb/'exports/backup-cmu').glob('*-complete'))
    r=command('backup-cmu',['run']);assert 'Skipped unavailable file:' in r.stdout and 'Saved to USB:' in r.stdout,(r.stdout,r.stderr)
    created_partial=set((usb/'exports/backup-cmu').glob('*-complete'))-before_partial;assert len(created_partial)==1
    partial_dir=next(iter(created_partial))
    assert not (partial_dir/bp(autostart_file).lstrip('/')).exists()
    assert (partial_dir/bp(aap_file).lstrip('/')).read_text()=='aap\n'
    assert (partial_dir/bp(syslog_conf).lstrip('/')).read_text()==oem_syslog_text
    assert (partial_dir/bp(cfg80211_file).lstrip('/')).read_text()=='cfg80211\n'
    assert 'Skipped unavailable extra file:' in (partial_dir/'run.log').read_text()
    (base/'autostart.away').rename(autostart_file)
    complete_count=len(list((usb/'exports/backup-cmu').glob('*-complete')))
    write(base/'fail-zip','yes');command('backup-cmu',['run'],1);(base/'fail-zip').unlink()
    assert len(list((usb/'exports/backup-cmu').glob('*-complete')))==complete_count
    assert list((usb/'exports/backup-cmu').glob('*/.incomplete'))
    write(base/'fail-unzip','yes');command('backup-cmu',['run'],1);(base/'fail-unzip').unlink()
    assert len(list((usb/'exports/backup-cmu').glob('*-complete')))==complete_count
    # Jobs use the real adapter and return immediately, allowing serial polling.
    adapter=usb/'installer.sh'
    write(adapter,adapter.read_text().replace('#!/bin/sh\n','#!/bin/sh\nPATH='+shlex.quote(bp(bins)+':/usr/bin:/bin')+'\nexport PATH\n',1))
    def job(args):
        r=subprocess.run([SHELL,bp(adapter)]+args,env=env,capture_output=True,text=True,timeout=limit(20))
        assert r.returncode==0,(args,r.stdout,r.stderr);return r.stdout
    token=job(['start-run','backup-cmu']).strip();assert token.startswith('job.')
    statuses=[]
    for _ in range(tries(100, 0.05)):
        result=job(['job-status',token]);statuses.append(result)
        if result.startswith('done\n'):break
        time.sleep(0.05)
    assert result=='done\n0\n',statuses
    assert any(s.startswith('running\n') for s in statuses), 'No independent progress polling occurred.'
    assert 'Saved to USB:' in job(['job-output',token,'stdout'])
    assert job(['job-output',token,'stderr'])==''
    assert not (state/'active-job').exists()
    # A nested installer still exports at the originating USB root.
    nested = usb / 'nested installer'
    shutil.copytree(usb / 'lib', nested / 'lib')
    shutil.copytree(usb / 'tweaks/logs-collector', nested / 'tweaks/logs-collector')
    before = set((usb / 'exports/logs-collector').glob('*-complete'))
    result = subprocess.run([SHELL, bp(nested / 'tweaks/logs-collector/run.sh'), 'run'],
                            env=env, capture_output=True, text=True, timeout=limit(20))
    assert result.returncode == 0, (result.stdout, result.stderr)
    created = set((usb / 'exports/logs-collector').glob('*-complete')) - before
    assert len(created) == 1 and bp(next(iter(created))) in result.stdout
    assert not (nested / 'exports').exists()
    assert original=={p.relative_to(base).as_posix():p.read_bytes() for d in ['source','jci','etc'] for p in (base/d).rglob('*') if p.is_file()}
    # File dates: the folder and the export's own files get the car's local time; copies keep theirs.
    stamp=calendar.timegm((2026,11,1,20,49,39))
    dated=dict(env,MZD_DATETIME_OFFSET='14400',MZD_DATETIME_ASKED='1')
    for id_,own,copied in [('logs-collector','source-files.txt','logs/first.log'),('backup-cmu','jci.zip',None)]:
        before=set((usb/'exports'/id_).glob('*-complete'))
        r=subprocess.run([SHELL,bp(usb/'tweaks'/id_/'run.sh'),'run'],env=dated,capture_output=True,text=True,timeout=limit(20))
        assert r.returncode==0,(r.stdout,r.stderr)
        created=set((usb/'exports'/id_).glob('*-complete'))-before;assert len(created)==1
        folder=next(iter(created));assert folder.name.startswith('20261101-204939-'),folder.name
        assert (folder/'run.log').read_text().startswith('Start: 2026-11-01 20:49:39 local (UTC 16:49:39, zone +4:00)')
        for p in [folder,folder/'run.log',folder/own]:assert int(p.stat().st_mtime)==stamp,p
        if copied:assert int((folder/copied).stat().st_mtime)!=stamp,'a copied file keeps its own date'
        checks+=1

    # Log Collector rotation settings lifecycle and error handling.
    help_out = command('logs-collector', ['--help']).stdout
    assert 'Usage: sh run.sh <run|status|settings> [log_rotation_size=512|1024|5120]' in help_out
    assert 'run       Copy running logs to USB' in help_out
    assert 'status    Check export readiness' in help_out
    assert 'settings  Print current rotation size' in help_out

    # Initial settings query reflects stock 512
    assert command('logs-collector', ['settings']).stdout == 'log_rotation_size=512\n'

    # Enlarging rotation size to 1024 creates .org backup, sets target, emits dynamic reboot signal
    r = command('logs-collector', ['run', 'log_rotation_size=1024'])
    assert 'MZD_REBOOT_REQUIRED\n' in r.stdout
    assert 'Running logs rotation size set to Medium 1 MB (1024 KiB).' in r.stdout
    assert 'Reboot the CMU for changes to take effect.' in r.stdout
    assert 'Saved to USB:' not in r.stdout
    assert (base / 'syslog-ng.conf.org').exists()
    assert (base / 'syslog-ng.conf.org').read_text() == oem_syslog_text
    assert '/var/log/running_log/ 1024"' in syslog_conf.read_text()

    # Settings query reflects 1024
    assert command('logs-collector', ['settings']).stdout == 'log_rotation_size=1024\n'

    # Enlarging rotation size to 5120 preserves existing .org backup
    r = command('logs-collector', ['run', 'log_rotation_size=5120'])
    assert 'MZD_REBOOT_REQUIRED\n' in r.stdout
    assert 'Running logs rotation size set to Enlarged 5 MB (5120 KiB).' in r.stdout
    assert (base / 'syslog-ng.conf.org').exists()
    assert (base / 'syslog-ng.conf.org').read_text() == oem_syslog_text
    assert '/var/log/running_log/ 5120"' in syslog_conf.read_text()

    # Settings query reflects updated rotation size
    assert command('logs-collector', ['settings']).stdout == 'log_rotation_size=5120\n'

    # Run with unchanged setting (already 5120) copies logs instead of re-applying rotation
    before_count = len(list((usb / 'exports/logs-collector').glob('*-complete')))
    r = command('logs-collector', ['run', 'log_rotation_size=5120'])
    assert 'Saved to USB:' in r.stdout
    assert 'MZD_REBOOT_REQUIRED' not in r.stdout
    assert len(list((usb / 'exports/logs-collector').glob('*-complete'))) == before_count + 1

    # Restoring stock 512 matches OEM checksum and removes .org backup
    r = command('logs-collector', ['run', 'log_rotation_size=512'])
    assert 'MZD_REBOOT_REQUIRED\n' in r.stdout
    assert 'Running logs rotation size set to Stock 512 KB (512 KiB).' in r.stdout
    assert syslog_conf.read_text() == oem_syslog_text
    assert not (base / 'syslog-ng.conf.org').exists()

    # Settings query reflects stock 512 again
    assert command('logs-collector', ['settings']).stdout == 'log_rotation_size=512\n'

    # Non-OEM modified target keeps .org backup when restored to stock 512
    command('logs-collector', ['run', 'log_rotation_size=5120'])
    assert (base / 'syslog-ng.conf.org').exists()
    write(syslog_conf, syslog_conf.read_text() + '# Non-OEM comment\n')
    r = command('logs-collector', ['run', 'log_rotation_size=512'])
    assert 'MZD_REBOOT_REQUIRED\n' in r.stdout
    assert (base / 'syslog-ng.conf.org').exists(), 'Non-OEM target retains .org backup'
    (base / 'syslog-ng.conf.org').unlink()
    write(syslog_conf, oem_syslog_text)

    # Pre-modified non-OEM file without .org warns and does not create .org
    write(syslog_conf, syslog_conf.read_text() + '# Pre-edit comment\n')
    r = command('logs-collector', ['run', 'log_rotation_size=1024'])
    assert 'MZD_REBOOT_REQUIRED\n' in r.stdout
    assert 'OEM backup (.org) was not created' in r.stdout
    assert not (base / 'syslog-ng.conf.org').exists()
    r = command('logs-collector', ['run', 'log_rotation_size=512'])
    assert not (base / 'syslog-ng.conf.org').exists()
    write(syslog_conf, oem_syslog_text)

    # Unrecognized target size (e.g. 1000 KiB) warns but allows changing to selected preset
    write(syslog_conf, oem_syslog_text.replace(' 512"', ' 1000"'))
    assert command('logs-collector', ['settings'], 1).returncode == 1
    r = command('logs-collector', ['run', 'log_rotation_size=512'])
    assert 'Warning: current log rotation size (1000 KiB) in' in r.stdout
    assert 'Running logs rotation size set to Stock 512 KB (512 KiB).' in r.stdout
    assert syslog_conf.read_text() == oem_syslog_text
    assert not (base / 'syslog-ng.conf.org').exists()

    write(syslog_conf, oem_syslog_text.replace(' 512"', ' 1000"'))
    r = command('logs-collector', ['run', 'log_rotation_size=1024'])
    assert 'Warning: current log rotation size (1000 KiB) in' in r.stdout
    assert 'OEM backup (.org) was not created' in r.stdout
    assert 'Running logs rotation size set to Medium 1 MB (1024 KiB).' in r.stdout
    assert not (base / 'syslog-ng.conf.org').exists()
    write(syslog_conf, oem_syslog_text)

    # Corrupted .org backup causes rotation modification to refuse
    write(base / 'syslog-ng.conf.org', 'corrupted\n')
    r = command('logs-collector', ['run', 'log_rotation_size=1024'], 1)
    assert 'OEM backup is invalid' in r.stderr
    (base / 'syslog-ng.conf.org').unlink()

    # Invalid setting value is rejected
    r = command('logs-collector', ['run', 'log_rotation_size=999'], 1)
    assert 'Invalid value for log_rotation_size: 999' in r.stderr

    # Missing target config file fails when attempting rotation change
    syslog_conf.rename(base / 'syslog-ng.conf.bak')
    r = command('logs-collector', ['run', 'log_rotation_size=5120'], 1)
    assert 'configuration file not found' in r.stderr
    r = command('logs-collector', ['settings'], 1)
    assert r.returncode == 1
    (base / 'syslog-ng.conf.bak').rename(syslog_conf)

    # Target file missing running_log pattern fails cleanly
    write(syslog_conf, '# config without running_log\n')
    r = command('logs-collector', ['run', 'log_rotation_size=5120'], 1)
    assert 'running_log rotation entry not found' in r.stderr
    write(syslog_conf, oem_syslog_text)
    checks += 14
# Log Collector copies every log file a tweak names on the CMU: a new one must be added to its TWEAK_LOGS.
# Compiled files are searched too (latin-1 reads any byte): some logs are named only in a shim.
listed = set(re.search(r"TWEAK_LOGS='\n(.*?)\n'", (ROOT/'usb/tweaks/logs-collector/run.sh').read_text(encoding='utf-8'), re.S).group(1).split())
named = {}
for file in sorted(list((ROOT/'usb/tweaks').rglob('*')) + list((ROOT/'usb/lib').rglob('*'))):
    if not file.is_file() or 'logs-collector' in file.parts: continue
    text = file.read_bytes().decode('latin-1')
    for path in re.findall(r'(?<![\w/.$}])/(?:tmp|data_persist)/[\w./-]*\.(?:log|dmesg)(?:\.\d+)?\b', text, re.A):
        named.setdefault(path, file.relative_to(ROOT).as_posix())
assert len(named) >= 11 and any(file.endswith('.so') for file in named.values()), named
missing = {path: file for path, file in named.items() if path not in listed}
assert not missing, ('add these tweak log files to TWEAK_LOGS in usb/tweaks/logs-collector/run.sh', missing)
checks += 1
# Log Collector names the CMU language with the firmware's own table, which lib/vehicle.sh has: both must agree.
table = dict((int(code), name) for code, name in re.findall(r'(?<!-)\b(\d+) LANGS_(\w+)', (ROOT/'usb/lib/vehicle.sh').read_text(encoding='utf-8')))
names = re.search(r'set -- (US_ENGLISH.*?UK_UKRAINIAN)\n', (ROOT/'usb/tweaks/logs-collector/run.sh').read_text(encoding='utf-8'), re.S).group(1).replace('\\\n', ' ').split()
assert len(names) == 46 and table == dict(enumerate(names)), (table, names)
checks += 1
print('EXPORT_COMMANDS_PASSED:',checks,'entrypoint checks, read-only sources, USB-only unique outputs, ZIP validation/failure and live jobs.')
