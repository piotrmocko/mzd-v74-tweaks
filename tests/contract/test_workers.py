"""Exercise real entrypoints on synthetic patch fixtures, never vehicle files.

Each worker runs with isolated target/service/mount paths and command guards.
Linux CI also runs this suite using BusyBox applets. No patch logic is mocked.
"""
from pathlib import Path
import hashlib
import json
import os
import re
import shlex
import shutil
import subprocess
import tempfile
import sys
from cases import CASES
from shard import shard
from limits import limit

ROOT = Path(__file__).resolve().parents[2] / 'usb'
SHELL = 'C:/Program Files/Git/bin/bash.exe' if os.name == 'nt' else '/bin/sh'

def bp(path):
    s = Path(path).resolve().as_posix()
    return '/' + s[0].lower() + s[2:] if len(s) > 1 and s[1] == ':' else s

def write(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.is_symlink():
        path.unlink()
    path.write_text(text, encoding='utf-8', newline='\n')
    path.chmod(0o755)

def fixture(patch, installed=False):
    # Reconstruct only the checked-in hunk contexts, with unique harmless gaps.
    lines = []; position = 0
    for line in patch.splitlines(keepends=True):
        if line.startswith('@@ '):
            match = re.match(r'@@ -(\d+)', line)
            while len(lines) < int(match.group(1)) - 1:
                lines.append('// contract fixture gap %d\n' % len(lines))
            position += 1
        elif position and line[:1] in [' ', '+', '-']:
            if line[:1] == ' ' or line[:1] == ('+' if installed else '-'):
                lines.append(line[1:])
    return ''.join(lines)

if not os.environ.get("CMU_TEST_ONLY") or os.environ["CMU_TEST_ONLY"]=="restore-system":
    subprocess.run([sys.executable,str(Path(__file__).with_name("test_restore_locks.py"))],check=True)

# The parts of the case ssh; MZD_TEST_SHARD (shard.py) can run them apart. Only the case that is run alone is split.
SSH_PARTS = ['contract', 'coexist-orders', 'coexist-restore']
if os.environ.get('CMU_TEST_ONLY') == 'ssh': SSH_PARTS = shard(SSH_PARTS)

checks = 0
for id_, runner in CASES.items():
    if os.environ.get('CMU_TEST_ONLY') and id_ != os.environ['CMU_TEST_ONLY']: continue
    if id_ == 'ssh' and 'contract' not in SSH_PARTS: continue
    if runner == 'camera-images':
        test = Path(__file__).resolve().parents[1] / 'tweaks/reverse-camera/test_images.py'
        for profile in ['--full', '--restore-only']:
            subprocess.run([sys.executable, str(test), profile], check=True)
        continue
    if runner == 'traffic-jam':
        subprocess.run([sys.executable,str(Path(__file__).with_name('test_gui_extensions.py')),'--'+id_+'-only'],check=True)
        continue
    if runner == 'gui-extension':
        subprocess.run([sys.executable,str(Path(__file__).with_name('test_gui_extensions.py')),{'wallpaper-manager':'--wallpaper-only','tetris':'--tetris-only','drivedash':'--drivedash-only','audio-source':'--audio-source-only'}[id_]],check=True)
        continue
    if runner == 'touch-transaction':
        subprocess.run([sys.executable, str(Path(__file__).with_name('test_touch.py'))], check=True)
        continue
    if runner == 'component-bundle':
        test_file = f'test_{id_.replace("-", "_")}.py'
        subprocess.run([sys.executable, str(Path(__file__).with_name(test_file))], check=True)
        continue
    if runner in ['widescreen', 'boot-animation']:
        # Contract run plus the tweak's own behavior and coexistence test.
        module = 'test_' + id_.replace('-', '_') + '.py'
        subprocess.run([sys.executable, str(Path(__file__).with_name(module))], check=True)
        subprocess.run([sys.executable, str(Path(__file__).resolve().parents[1] / 'tweaks' / id_ / module)], check=True)
        continue
    if runner in ['export-command', 'restore-command', 'scripts-runner-command', 'terminal-command']: continue
    assert runner == 'shared-patch', 'Add a dedicated runner for this implementation.'
    with tempfile.TemporaryDirectory(prefix='cmu-contract-') as directory:
        base = Path(directory); usb = base / 'usb'; usb.mkdir()
        shutil.copytree(ROOT / 'lib', usb / 'lib')
        worker = usb / 'tweaks' / id_
        shutil.copytree(ROOT / 'tweaks' / id_, worker)
        if id_ == 'ssh':
            # The real supervisor has its own fake-kernel/network suite. Here
            # only its read-only prerequisite interface is represented.
            write(worker / 'assets/service.sh', '#!/bin/sh\n[ "$1" = check ] || exit 1\nprintf "Prerequisites checked.\\n"\n')
        target = base / 'target.data'; service = base / 'service'
        version = base / 'version.ini'; lock = base / 'lock'; events = base / 'events'
        bins = base / 'bin'; bins.mkdir()
        # A status query, blocked action or help must never reach these commands.
        for name in ['mount', 'sync', 'iptables', 'reboot', 'killall', 'sshd', 'ssh-keygen']:
            write(bins / name, '#!/bin/sh\nprintf "%s\\n" ' + name + ' >> ' + shlex.quote(bp(events)) + '\nexit 90\n')
        if id_ == 'hud-street-name':
            write(bins / 'dbus-send', '''#!/bin/sh
case "${TEST_HUD:-whud}:$*" in
    none:*byte:13*) printf '   byte 0\\n' ;;
    unknown:*) exit 1 ;;
    mono:*byte:13*|combiner:*byte:13*) printf '   byte 1\\n' ;;
    mono:*byte:26*) printf '   byte 0\\n' ;;
    combiner:*byte:26*) printf '   byte 1\\n' ;;
    *byte:13*) printf '   byte 1\\n' ;;
    *byte:26*) printf '   byte 2\\n' ;;
    *) exit 1 ;;
esac
''')
        if os.environ.get('CMU_TEST_BUSYBOX'):
            busybox = shutil.which('busybox')
            assert busybox, 'BusyBox requested but missing.'
            for name in ['awk', 'patch', 'diff', 'cp', 'cmp', 'md5sum', 'cut', 'readlink', 'dirname', 'mktemp', 'mkdir', 'rm', 'cat', 'grep']:
                os.symlink(busybox, bins / name)
        # Deliberately reject grep -x even when the host BusyBox supports it.
        grep = bins / 'grep'
        if grep.exists(): grep.unlink()
        command = shlex.quote(shutil.which('busybox')) + ' grep' if os.environ.get('CMU_TEST_BUSYBOX') else '/usr/bin/grep'
        write(grep, '#!/bin/sh\nfor arg in "$@"; do case "$arg" in -*x*) exit 90 ;; esac; done\nexec ' + command + ' "$@"\n')
        [patch_path] = (worker / 'assets').glob('*.patch')
        patch = patch_path.read_text(encoding='utf-8')
        original = fixture(patch)
        write(target, original)
        write(version, 'JCI_SW_VER="MAZ_CMU-150_74.00.324"\n')
        p = worker / 'run.sh'; source = p.read_text(encoding='utf-8')
        source = source.replace('#!/bin/sh\n', '#!/bin/sh\nPATH=' + shlex.quote(bp(bins) + ':/usr/bin:/bin') + '\nexport PATH\n', 1)
        manifest_path = worker / 'manifest.conf'
        manifest_source = manifest_path.read_text(encoding='utf-8')
        manifest_source = re.sub(r'^target=.*$', 'target=' + bp(target), manifest_source, flags=re.M)
        manifest_source = re.sub(r'^oem_backup_md5=.*$', 'oem_backup_md5=' + hashlib.md5(original.encode()).hexdigest(), manifest_source, flags=re.M)
        write(manifest_path, manifest_source)
        source = source.replace('mzd_manifest_load "$HERE/manifest.conf" || exit 1',
            'mzd_manifest_load "$HERE/manifest.conf" || exit 1\nLOCK=' + shlex.quote(bp(lock)))
        source = re.sub(r'^SERVICE=.*$', 'SERVICE=' + shlex.quote(bp(service)), source, flags=re.M)
        source = re.sub(r'^RAM=.*$', 'RAM=' + shlex.quote(bp(base / 'ssh-runtime')), source, flags=re.M)
        write(p, source)
        for lib in (usb / 'lib').glob('*.sh'):
            text = lib.read_text(encoding='utf-8').replace('/jci/version.ini', bp(version))
            if lib.name == 'status.sh':
                # Keep sandbox probe diagnostics only for an actionable CI failure.
                text = text.replace('trap \'rm -rf "$MZD_REPORT"\' 0',
                    'trap \'mkdir -p ' + shlex.quote(bp(base / 'probe-debug')) + ' && cp "$MZD_REPORT"/*.log ' + shlex.quote(bp(base / 'probe-debug')) + '/ 2>/dev/null || :; rm -rf "$MZD_REPORT"\' 0')
            write(lib, text)
        env = dict(os.environ, MZD_WORKER_DIRECT="1", PATH=bp(bins) + ':/usr/bin:/bin')
        before_usb = lambda: {q.relative_to(usb).as_posix(): q.read_bytes() for q in usb.rglob('*') if q.is_file()}
        def run(action, state=None, code=0, reason=False):
            global checks
            snapshot = before_usb(); data = target.read_bytes(); v = version.read_bytes()
            backup_path = Path(str(target) + '.org')
            backup_data = backup_path.read_bytes() if backup_path.exists() else None
            service_data = {q.name: q.read_bytes() for q in service.glob('*') if q.is_file()}
            result = subprocess.run([SHELL, bp(p)] + action, env=env, capture_output=True, text=True, timeout=limit(30))
            assert result.returncode == code, (id_, action, result.returncode, result.stdout, result.stderr)
            if state is not None:
                if result.stdout != state + '\n':
                    for log in (base / 'probe-debug').rglob('*.log'):
                        print(log.relative_to(base), log.read_text(errors='replace'), flush=True)
                assert result.stdout == state + '\n', (id_, action, result.stdout, result.stderr)
                if reason: assert result.stderr.strip(), (id_, state, 'missing reason')
            elif code:
                assert result.stdout == '' and result.stderr.strip(), (id_, action, result.stdout, result.stderr)
            assert before_usb() == snapshot, 'Query/refusal wrote to USB.'
            assert target.read_bytes() == data and version.read_bytes() == v, 'Query/refusal changed target.'
            assert (backup_path.read_bytes() if backup_path.exists() else None) == backup_data, 'Query/refusal changed backup.'
            assert {q.name: q.read_bytes() for q in service.glob('*') if q.is_file()} == service_data, 'Query/refusal changed service.'
            assert not events.exists(), 'Query/refusal reached a modifying command.'
            checks += 1
            print('PASS', id_, ' '.join(action) or 'usage', state or code, flush=True)
            return result
        run(['status'], 'uninstalled')
        if id_ == 'hud-street-name':
            for hud in ['mono', 'combiner', 'none', 'unknown']:
                env['TEST_HUD'] = hud
                run(['status'], 'unavailable', reason=True)
                run(['install'], code=1)
                r = subprocess.run([SHELL, bp(p), 'preflight'], env=env, capture_output=True, text=True, timeout=limit(15))
                assert r.returncode == 1 and 'block\t' in r.stdout
                checks += 1
            env['TEST_HUD'] = 'whud'
            run(['status'], 'uninstalled')
            r = subprocess.run([SHELL, bp(p), 'preflight'], env=env, capture_output=True, text=True, timeout=limit(15))
            assert r.returncode == 0 and 'info\tDetected compatible color Windshield HUD.' in r.stdout
            checks += 1
        for action in [[], ['--help'], ['-h']]:
            assert 'Usage:' in run(action).stdout
        run(['unknown'], code=1); run(['status', 'extra'], code=1)
        # Build the installed fixture using the actual patch command, preserving offsets.
        subprocess.run([SHELL, '-c', 'cd "$1" && patch -N -p0 -i "$2"', '--', bp(base), bp(patch_path)], env=env, check=True, capture_output=True)
        backup = Path(str(target) + '.org')
        write(backup, original)
        if id_ == 'ssh':
            service.mkdir()
            for name in ['service.sh', 'sshd_config', 'password.hash', 'public.key', 'settings.conf']:
                shutil.copyfile(worker / 'assets' / name, service / name)
            write(service / 'enabled', 'enabled\n')
        run(['status'], 'installed')
        if id_ == 'hud-street-name':
            env['TEST_HUD'] = 'mono'
            run(['status'], 'broken', reason=True)
            env['TEST_HUD'] = 'whud'
            result = run(['status'], 'installed')
            assert 'Detected compatible color windshield HUD.' not in result.stderr
            for hud in ['mono', 'combiner', 'none', 'unknown']:
                env['TEST_HUD'] = hud
                run(['status'], 'broken', reason=True)
                run(['install'], code=1)
            env['TEST_HUD'] = 'whud'
            run(['status'], 'installed')
        write(backup, 'corrupt original backup\n')
        run(['status'], 'broken', reason=True)
        write(backup, original)
        # Installed state plus a failed worker-owned prerequisite is broken.
        injected = 'mzd_check_prerequisites() { printf "Required component missing.\\n" >&2; return 1; }\n'
        write(p, source.replace('if [ "$ACTION" = status ]; then', injected + 'if [ "$ACTION" = status ]; then', 1))
        run(['status'], 'broken', reason=True)
        write(p, source)
        if id_ == 'ssh':
            saved = target.read_text()
            additions = ''.join(line[1:] for line in patch.splitlines(keepends=True) if line.startswith('+') and not line.startswith('+++'))
            write(target, saved + additions)
            run(['status'], 'broken', reason=True)
            run(['install'], code=1); run(['uninstall'], code=1)
            write(target, saved)
            (service / 'enabled').unlink(); run(['status'], 'broken', reason=True)
            write(service / 'enabled', 'enabled\n')
            (service / 'service.sh').unlink(); run(['status'], 'broken', reason=True)
            shutil.copyfile(worker / 'assets/service.sh', service / 'service.sh')
        else:
            # Keep one applied hunk and damage another. Single-hunk patches use
            # a changed context and correctly return unavailable without guessing.
            installed = target.read_text(encoding='utf-8')
            hunks = patch.count('\n@@ ')
            match = list(re.finditer(r'^@@ .*\n', patch, re.M))[-1]
            context = next(line[1:] for line in patch[match.end():].splitlines() if line.startswith('+') and line[1:].strip())
            position = installed.rfind(context)
            assert position >= 0, (id_, 'last patch context not found')
            write(target, installed[:position] + installed[position:].replace(context, context + ' // damaged', 1))
            run(['status'], 'broken' if hunks > 1 else 'unavailable', reason=True)
        write(target, 'unsupported target content\n')
        if service.exists(): shutil.rmtree(service)
        run(['status'], 'unavailable', reason=True)
        run(['install'], code=1); run(['uninstall'], code=1)
        write(target, original)
        write(version, 'JCI_SW_VER="MAZ_CMU-150_99.00.000"\n')
        run(['status'], 'unavailable', reason=True)
        version.unlink()
        # Version is deliberately absent: capture manually, retaining mutation guards.
        r = subprocess.run([SHELL, bp(p), 'status'], env=env, capture_output=True, text=True, timeout=limit(30))
        assert r.returncode == 1 and r.stdout == '' and r.stderr.strip(); checks += 1
        write(version, 'JCI_SW_VER="MAZ_CMU-150_74.00.324"\n')
        lock.mkdir(); run(['status'], code=1); lock.rmdir()
        # Real worker dependency checks: missing requirement, conflict and cycle.
        # A conflict that is neither saved nor on the USB drive (a retired tweak) is absent.
        write(usb / 'tweaks/unresolved/run.sh', '#!/bin/sh\nexit 1\n')
        write(manifest_path, re.sub(r'^conflicts=.*$', 'conflicts=missing', manifest_source, flags=re.M))
        run(['status'], 'uninstalled')
        for setting, value in [('REQUIRES', 'missing'), ('CONFLICTS', 'unresolved'), ('REQUIRES', id_)]:
            write(manifest_path, re.sub(r'^' + setting.lower() + '=.*$', setting.lower() + '=' + value, manifest_source, flags=re.M))
            run(['status'], 'unavailable', reason=True)
        write(manifest_path, manifest_source)
        shutil.rmtree(usb / 'tweaks/unresolved')
        write(p, source)
        # Add a worker-owned component check without changing the status helper.
        injected = 'mzd_check_prerequisites() { printf "Required component missing.\\n" >&2; return 1; }\n'
        write(p, source.replace('if [ "$ACTION" = status ]; then', injected + 'if [ "$ACTION" = status ]; then', 1))
        run(['status'], 'unavailable', reason=True)
        write(p, source)
        write(patch_path, patch.replace('--- target.data', '--- forbidden.data'))
        run(['status'], code=1)
        write(patch_path, patch)
        # An unavailable/crashed probe tool is an inspection failure, not an
        # assertion that this target is incompatible.
        write(bins / 'patch', '#!/bin/sh\nprintf "patch: applet not found\\n" >&2\nexit 127\n')
        # OEM identity establishes absence without running the patch applet.
        run(['status'], 'uninstalled')
        write(target, 'unsupported target content\n')
        run(['status'], code=1)
        (bins / 'patch').unlink()
        if os.environ.get('CMU_TEST_BUSYBOX'): os.symlink(busybox, bins / 'patch')
        # Exercise successful changes and rollback through the same entrypoint.
        # Only mount/watchdog/service effects are simulated; real patching,
        # backup checks, reports, locks and result cleanup still execute.
        write(target, original)
        resources = base / 'resources'; resources.mkdir()
        mounts = base / 'mounts'; gpio = base / 'gpio'
        write(gpio, '0\n')
        mount_text = 'mock %s vfat rw 0 0\nroot / relfs ro 0 0\nmock %s relfs ro 0 0\n' % (bp(usb), bp(resources))
        write(mounts, mount_text)
        for lib in (usb / 'lib').glob('*.sh'):
            text = lib.read_text(encoding='utf-8').replace('/proc/mounts', bp(mounts))
            text = text.replace('/sys/class/gpio/Watchdog\\ Disable/value', bp(gpio))
            write(lib, text)
        modified = source
        modified = modified.replace('mzd_system_remount_rw /tmp/mnt/resources', 'mzd_system_remount_rw ' + bp(resources))
        modified = modified.replace('mzd_system_remount_rw /tmp/mnt/data_persist', 'mzd_system_remount_rw ' + bp(resources))
        write(p, modified)
        write(bins / 'sync', '#!/bin/sh\nprintf "sync\\n" >> ' + shlex.quote(bp(events)) + '\n')
        write(bins / 'mount', '''#!/bin/sh
printf 'mount\\n' >> EVENTS
if [ "$3" = / ] && [ "$2" = ro,remount ] && [ -f FAIL ]; then exit 1; fi
awk -v target="$3" -v option="$2" '$2==target {$4=(option=="rw,remount"?"rw":"ro")} {print}' MOUNTS > NEXT
mv NEXT MOUNTS
'''.replace('EVENTS', shlex.quote(bp(events))).replace('FAIL', shlex.quote(bp(base / 'fail-cleanup')))
              .replace('MOUNTS', shlex.quote(bp(mounts))).replace('NEXT', shlex.quote(bp(base / 'mounts.next'))))
        write(bins / 'cat', '''#!/bin/sh
case "$1" in
 */install/target.data|*/uninstall/target.data) if [ -f FAIL ]; then printf corrupt; exit 0; fi ;;
 */before.data) if [ -f BAD_ROLLBACK ]; then printf corrupt; exit 0; fi ;;
esac
exec /bin/cat "$@"
'''.replace('BAD_ROLLBACK', shlex.quote(bp(base / 'fail-rollback'))).replace('FAIL', shlex.quote(bp(base / 'fail-write'))))
        if id_ == 'ssh':
            write(worker / 'assets/service.sh', '''#!/bin/sh
case "$1" in
 check) exit 0 ;;
 check-auth) if [ -n "${MZD_SETTINGS_FILE:-}" ] && grep -q '^ssh_key=install$' "$MZD_SETTINGS_FILE"; then [ -s "$(dirname "$0")/public.key" ] || exit 1; fi ;;
 boot) [ ! -f FAIL_START ] || exit 1; echo $$ > RUNNING
  # Like the real supervisor, stay alive until stopped: run.sh treats an exited start process as failed.
  while read -r pid 2>/dev/null < RUNNING && [ "$pid" = $$ ]; do sleep 1; done ;;
 status) [ -f RUNNING ] ;;
 stop) [ ! -f FAIL_STOP ] || exit 1; rm -f RUNNING ;;
 *) exit 1 ;;
esac
'''.replace('FAIL_START', shlex.quote(bp(base / 'fail-start'))).replace('FAIL_STOP', shlex.quote(bp(base / 'fail-stop')))
                  .replace('RUNNING', shlex.quote(bp(base / 'running'))))
        def mutate(action, code=0):
            global checks
            previous_reports = set((usb / "reports" / id_).glob(action + "-*"))
            r = subprocess.run([SHELL, bp(p), action], env=env, capture_output=True, text=True, timeout=limit(30))
            if r.returncode != code:
                print('TARGET_ON_FAILURE', repr(target.read_text()), flush=True)
                logs = sorted((base / 'probe-debug').rglob('*.log'), key=lambda x: x.stat().st_mtime_ns)
                for log in logs[-10:]: print(log.relative_to(base), log.read_text(errors='replace'), flush=True)
            assert r.returncode == code, (id_, action, code, r.returncode, r.stdout, r.stderr)
            assert 'in progress' not in r.stdout, 'Stale progress leaked into final GUI output.'
            created = set((usb / "reports" / id_).glob(action + "-*")) - previous_reports
            assert len(created) == 1, (id_, action, created)
            report = created.pop()
            assert (report / "run.log").is_file() and (report / "status.txt").is_file()
            assert bp(report) in r.stdout + r.stderr, "Displayed report path does not match output directory."
            assert not (usb / "reports/diffpatch").exists()
            assert not lock.exists() and gpio.read_text().strip() == '0'
            assert not list(base.glob('*.mzd-restore-*'))
            if code == 2: assert 'Do NOT reboot' in r.stderr, (id_, r.stderr)
            elif code: assert 'completed.' not in r.stdout
            if code != 2: assert 'root / relfs ro ' in mounts.read_text()
            if events.exists(): events.unlink()
            checks += 1
            print('PASS', id_, action, 'exit', code, flush=True)
            return r
        if id_ == 'screen-switching-fix':
            # Later firmware has a different handler and message numbering, so it must be refused there.
            for release in ['331', '332', '333']:
                write(version, 'JCI_SW_VER="MAZ_CMU-150_74.00.%s"\n' % release)
                run(['status'], 'unavailable', reason=True)
                refused = subprocess.run([SHELL, bp(p), 'install'], env=env, capture_output=True, text=True, timeout=limit(30))
                assert refused.returncode == 1 and 'Requires firmware 74.00.324' in refused.stderr, refused.stderr
                assert target.read_text() == original
            write(version, 'JCI_SW_VER="MAZ_CMU-150_74.00.324"\n')
        mutate('install'); run(['status'], 'installed')
        mutate('install')
        # Preserve an unrelated edit through uninstall and reinstall.
        target.write_text(target.read_text() + '// unrelated sentinel\n', encoding='utf-8', newline='\n')
        if id_ == 'hud-street-name': env['TEST_HUD'] = 'combiner'
        mutate('uninstall'); assert target.read_text() == original + '// unrelated sentinel\n'
        if id_ == 'hud-street-name': env['TEST_HUD'] = 'whud'
        run(['status'], 'uninstalled')
        mutate('uninstall')
        write(base / 'fail-write', 'yes')
        mutate('install', 1); assert target.read_text() == original + '// unrelated sentinel\n'
        write(base / 'fail-rollback', 'yes')
        # When write fails before replacing the target, rollback is skipped and exit stays 1 without Do NOT reboot.
        r = mutate('install', 1)
        assert 'Do NOT reboot' not in r.stderr, r.stderr
        assert target.read_text() == original + '// unrelated sentinel\n'
        (base / 'fail-write').unlink()
        real_mv = (shlex.quote(bp(shutil.which('busybox'))) + ' mv') if os.environ.get('CMU_TEST_BUSYBOX') else shlex.quote(bp(shutil.which('mv') or '/bin/mv'))
        write(bins / 'mv', '#!/bin/sh\nif [ -f ' + shlex.quote(bp(base / 'corrupt-target')) + ' ]; then\n  for a do case "$a" in *.mzd-restore-*) printf corrupt > ' + shlex.quote(bp(target)) + '; rm -f "$a"; exit 1 ;; esac; done\nfi\nexec ' + real_mv + ' "$@"\n')
        write(base / 'corrupt-target', 'yes')
        mutate('install', 2)
        (base / 'corrupt-target').unlink(); (base / 'fail-rollback').unlink(); (bins / 'mv').unlink()
        write(target, original + '// unrelated sentinel\n')
        write(base / 'fail-cleanup', 'yes')
        mutate('install', 2)
        (base / 'fail-cleanup').unlink(); write(mounts, mount_text)
        mutate('uninstall')
        if id_ == 'fuel-consumption-values':
            # Persistent atomic publish failure during mv leaves target, mode, and pre-existing .org intact without *.mzd-restore-* leftovers or Do NOT reboot.
            target.chmod(0o640)
            orig_bytes = target.read_bytes()
            backup = Path(str(target) + '.org')
            assert backup.exists()
            write(bins / 'mv', '#!/bin/sh\nfor a do case "$a" in *.mzd-restore-*) exit 1 ;; esac; done\nexec ' + real_mv + ' "$@"\n')
            r = mutate('install', 1)
            assert 'Do NOT reboot' not in r.stderr, r.stderr
            assert target.read_bytes() == orig_bytes and (target.stat().st_mode & 0o777) == 0o640
            assert backup.exists() and not list(base.glob('*.mzd-restore-*'))
            (bins / 'mv').unlink()
            # Low free space before creating .org fails cleanly without leaving .org behind or emitting Do NOT reboot.
            backup.unlink()
            write(target, original); target.chmod(0o640)
            one_copy_kb = ((len(original.encode()) + 4095) // 4096) * 4
            write(bins / 'df', '#!/bin/sh\nprintf "Filesystem 1024-blocks Used Available Capacity Mounted on\\nmock 1000 900 %d /\\n"\n' % one_copy_kb)
            r = mutate('install', 1)
            assert 'Do NOT reboot' not in r.stderr, r.stderr
            assert 'Not enough free space' in r.stderr, r.stderr
            assert not backup.exists() and target.read_text() == original and (target.stat().st_mode & 0o777) == 0o640
            (bins / 'df').unlink()
            # Write failure after .org creation (e.g. ENOSPC race) with fail-rollback active leaves target untouched, removes newly-created .org, and exits 1 without Do NOT reboot.
            write(bins / 'mv', '#!/bin/sh\nfor a do case "$a" in ' + shlex.quote(bp(target)) + '.mzd-restore-*) exit 1 ;; esac; done\nexec ' + real_mv + ' "$@"\n')
            write(base / 'fail-rollback', 'yes')
            r = mutate('install', 1)
            assert 'Do NOT reboot' not in r.stderr, r.stderr
            assert not backup.exists() and target.read_text() == original and (target.stat().st_mode & 0o777) == 0o640
            assert not list(base.glob('*.mzd-restore-*'))
            (bins / 'mv').unlink(); (base / 'fail-rollback').unlink()
            target.chmod(0o755)
        if id_ == 'ssh':
            write(base / 'fail-start', 'yes')
            mutate('install', 1)
            assert target.read_text() == original + '// unrelated sentinel\n'
            (base / 'fail-start').unlink(); mutate('uninstall')
            mutate('install'); write(base / 'fail-stop', 'yes'); mutate('uninstall', 2)
            (base / 'fail-stop').unlink(); mutate('uninstall')
        if id_ in ['fuel-consumption-values', 'ssh', 'hud-street-name', 'disclaimer', 'screen-switching-fix']:
            # The real worker must also work from its persistent package with
            # its own helpers and reports still written to the originating USB.
            persist=base/'persist';persist.mkdir()
            mounts.write_text(mounts.read_text()+'mock '+bp(persist)+' relfs rw 0 0\n',encoding='utf-8',newline='\n')
            package_lib=usb/'lib/packages.sh'
            package_source=package_lib.read_text().replace('MZD_PACKAGE_STORE=/tmp/mnt/data_persist/mzd-tweaks/installed','MZD_PACKAGE_STORE='+shlex.quote(bp(persist/'installed'))).replace('MZD_PACKAGE_MOUNT=/tmp/mnt/data_persist','MZD_PACKAGE_MOUNT='+shlex.quote(bp(persist))).replace('MZD_PACKAGE_LOCK=/tmp/mzd-packages.lock','MZD_PACKAGE_LOCK='+shlex.quote(bp(base/'packages.lock')))
            write(package_lib,package_source)
            if id_=='ssh':
                paths=worker/'managed-paths.tsv'
                write(paths,paths.read_text().replace('/tmp/mnt/data_persist/mzd-tweaks/ssh',bp(service)))
            adapter=usb/'installer.sh'
            write(adapter,(ROOT/'installer.sh').read_text().replace('#!/bin/sh\n','#!/bin/sh\nPATH='+shlex.quote(bp(bins)+':/usr/bin:/bin')+'\nexport PATH\n',1))
            def managed(action, expected=None, settings=(), code=0):
                global checks
                r=subprocess.run([SHELL,bp(adapter),'action',id_,action,*settings],env=env,capture_output=True,text=True,timeout=limit(45))
                assert r.returncode==code,(id_,action,r.returncode,r.stdout,r.stderr)
                if expected is not None:assert r.stdout==expected+'\n',(id_,r.stdout,r.stderr)
                checks+=1
                return r
            if id_ == 'disclaimer':
                # The retired combined tweak must be uninstalled first.
                retired=persist/'installed/remove-safety-warnings';retired.mkdir(parents=True)
                before=target.read_bytes()
                assert 'Conflicting saved installation: remove-safety-warnings' in managed('install',code=1).stderr
                assert target.read_bytes()==before and not (persist/'installed/disclaimer').exists()
                retired.rmdir()
            if id_ == 'fuel-consumption-values':
                backup=Path(str(target)+'.org');backup.unlink(missing_ok=True)
                write(target,original);target.chmod(0o640);os.utime(target,(1234567800,1234567890))
                expected_meta=(target.stat().st_mode & 0o7777,target.stat().st_uid,target.stat().st_gid,target.stat().st_mtime_ns)
                managed('install');assert backup.exists()
                # An old controller cannot discard the new baseline without cleanup.
                current_controller=package_lib.read_text()
                write(package_lib,current_controller.replace('MZD_ORIGINALS_CLEANUP=1; export MZD_ORIGINALS_CLEANUP','unset MZD_ORIGINALS_CLEANUP'))
                installed_bytes=target.read_bytes();managed('uninstall',code=1)
                assert target.read_bytes()==installed_bytes and backup.exists()
                write(package_lib,current_controller);managed('uninstall')
                assert target.read_text()==original and not backup.exists()
                restored=target.stat()
                assert (restored.st_mode & 0o7777,restored.st_uid,restored.st_gid,restored.st_mtime_ns)==expected_meta
                # Unrelated later edits survive; keep the last original backup and explain why.
                managed('install');write(target,target.read_text()+'// unrelated sentinel\n');result=managed('uninstall')
                assert target.read_text()==original+'// unrelated sentinel\n' and backup.read_text()==original
                assert 'Retained ' in result.stdout
                # Existing backups belong to the pre-install state and are retained.
                write(backup,original);managed('install');managed('uninstall')
                assert backup.read_text()==original, 'pre-existing backup must be kept'
            if id_ == 'hud-street-name':
                env['TEST_HUD'] = 'whud'
                r = subprocess.run([SHELL, bp(adapter), 'preflight-info', id_], env=env, capture_output=True, text=True, timeout=limit(15))
                assert r.returncode == 0 and 'info\tDetected compatible color Windshield HUD.' in r.stdout
                checks += 1
                env['TEST_HUD'] = 'combiner'
                r = subprocess.run([SHELL, bp(adapter), 'preflight-info', id_], env=env, capture_output=True, text=True, timeout=limit(15))
                assert r.returncode == 1 and 'block\tDetected unsupported Combiner HUD (color).' in r.stdout
                checks += 1
                # Multi-firmware 74.00.333 + multi-hash oem_backup_md5 support (secondary OEM hash).
                env['TEST_HUD'] = 'whud'
                saved_manifest = (worker / 'manifest.conf').read_text(encoding='utf-8')
                write(version, 'JCI_SW_VER="MAZ_CMU-150_74.00.333"\n')
                write(worker / 'manifest.conf', re.sub(
                    r'^oem_backup_md5=.*$',
                    'oem_backup_md5=' + '0' * 32 + ',' + hashlib.md5(original.encode()).hexdigest(),
                    saved_manifest,
                    flags=re.M,
                ))
                # Clean target with no pre-existing .org backup (exercises backup size check in mzd_patch_apply).
                write(target, original); backup.unlink()
                managed('install'); managed('status', 'installed')
                assert backup.read_text() == original
                managed('uninstall')
                assert target.read_text() == original and not backup.exists() and not (persist / 'installed' / id_).exists()
                # Existing unrelated edit + pre-existing .org backup.
                write(target, original + '// unrelated sentinel\n'); write(backup, original)
                managed('install'); managed('status', 'installed'); managed('uninstall')
                assert target.read_text() == original + '// unrelated sentinel\n' and not (persist / 'installed' / id_).exists()
                write(version, 'JCI_SW_VER="MAZ_CMU-150_74.00.324"\n')
                write(worker / 'manifest.conf', saved_manifest)
                for bad_hud in ['combiner', 'unknown']:
                    env['TEST_HUD'] = 'whud'
                    managed('install'); managed('status', 'installed')
                    env['TEST_HUD'] = bad_hud
                    if bad_hud == 'unknown':
                        write(patch_path, 'new incompatible USB payload\n')
                    managed('uninstall')
                    assert target.read_text() == original + '// unrelated sentinel\n'
                    assert not (persist / 'installed' / id_).exists()
                env['TEST_HUD'] = 'whud'
            else:
                managed('install');managed('status','installed')
                if id_=='ssh':
                    assert 'ssh_password=enabled' in (service/'settings.conf').read_text()
                    assert 'wifi_on_start=false' in (service/'settings.conf').read_text()
                    managed('uninstall')
                    # Legacy 2-key install updates cleanly to the 3-key schema with wifi_on_start=false.
                    manifest=worker/'manifest.conf'
                    orig_manifest=manifest.read_text()
                    orig_settings=(worker/'assets/settings.conf').read_text()
                    legacy_manifest='\n'.join(l for l in orig_manifest.splitlines() if not l.startswith('setting.wifi_on_start.'))+'\n'
                    legacy_manifest=legacy_manifest.replace('version=1.1.0','version=0.8.12').replace('settings=ssh_key ssh_password wifi_on_start','settings=ssh_key ssh_password')
                    write(manifest,legacy_manifest)
                    write(worker/'assets/settings.conf','ssh_key=ignore\nssh_password=enabled\n')
                    key='ssh-rsa AAAAB3NzaC1yc2EAAAADAQABAAABAQCTest fixture\n'
                    write(usb/'user/ssh/public.key',key)
                    managed('install',settings=('ssh_key=install','ssh_password=disabled'))
                    assert 'wifi_on_start' not in (service/'settings.conf').read_text()
                    write(manifest,orig_manifest);write(worker/'assets/settings.conf',orig_settings)
                    managed('update')
                    managed('status','installed')
                    assert 'ssh_key=install' in (service/'settings.conf').read_text()
                    assert 'ssh_password=disabled' in (service/'settings.conf').read_text()
                    assert 'wifi_on_start=false' in (service/'settings.conf').read_text()
                    assert (persist/'installed/ssh/package/settings.conf').read_bytes()==(service/'settings.conf').read_bytes()
                    managed('uninstall')
                    (usb/'user/ssh/public.key').unlink()
                    # USB user/ssh/settings.conf overrides manifest defaults when omitted.
                    write(usb/'user/ssh/settings.conf','wifi_on_start=true\n')
                    managed('install')
                    assert 'wifi_on_start=true' in (service/'settings.conf').read_text()
                    managed('uninstall')
                    (usb/'user/ssh/settings.conf').unlink()
                    # Ignored key files must never enter the service or immutable snapshot.
                    write(usb/'user/ssh/public.key','unsupported-key fixture\n')
                    managed('install',settings=('ssh_key=ignore','ssh_password=enabled'))
                    assert 'wifi_on_start=false' in (service/'settings.conf').read_text()
                    assert not (service/'public.key').read_text()
                    snapshot=persist/'installed/ssh/package'
                    assert not (snapshot/'tweaks/ssh/assets/public.key').read_text()
                    assert list(snapshot.rglob('public.key'))==[snapshot/'tweaks/ssh/assets/public.key']
                    managed('uninstall')
                    # Post-firmware-flash recovery: stock stage_wifi.sh without .org backup.
                    saved_target=target.read_bytes()
                    saved_backup=backup.read_bytes() if backup.exists() else None
                    ssh_ram=base/'ssh-runtime'
                    def simulate_ssh_reflash():
                        write(target,original)
                        backup.unlink(missing_ok=True)
                    write(target,original);backup.unlink(missing_ok=True)
                    managed('install');managed('status','installed')
                    simulate_ssh_reflash()
                    events.unlink(missing_ok=True)
                    run(['status'],'broken',reason=True)
                    managed('uninstall')
                    assert target.read_text()==original and not backup.exists()
                    assert not service.exists() and not (persist/'installed/ssh').exists()
                    managed('install');simulate_ssh_reflash()
                    (service/'service.sh').unlink()
                    managed('uninstall')
                    assert not service.exists() and not (persist/'installed/ssh').exists()
                    managed('install');simulate_ssh_reflash()
                    shutil.rmtree(service)
                    managed('status','broken')
                    managed('uninstall')
                    assert not (persist/'installed/ssh').exists()
                    managed('install');simulate_ssh_reflash()
                    orig_cfg=(service/'sshd_config').read_bytes()
                    write(service/'sshd_config','foreign config\n')
                    managed('uninstall',code=1)
                    assert (service/'sshd_config').read_text()=='foreign config\n' and (persist/'installed/ssh').exists()
                    (service/'sshd_config').write_bytes(orig_cfg)
                    write(service/'custom.txt','keep me\n')
                    managed('uninstall',code=1)
                    assert (service/'custom.txt').read_text()=='keep me\n' and (persist/'installed/ssh').exists()
                    (service/'custom.txt').unlink()
                    (service/'service.sh').unlink();ssh_ram.mkdir()
                    managed('uninstall',code=1)
                    assert service.exists() and (persist/'installed/ssh').exists()
                    ssh_ram.rmdir()
                    managed('uninstall')
                    assert not service.exists() and not (persist/'installed/ssh').exists()
                    target.write_bytes(saved_target)
                    if saved_backup is not None: backup.write_bytes(saved_backup)
                    key='ssh-rsa AAAAB3NzaC1yc2EAAAADAQABAAABAQCTest fixture\n'
                    write(usb/'user/ssh/public.key',key)
                    managed('install',settings=('ssh_key=install','ssh_password=disabled','wifi_on_start=true'))
                    assert (service/'public.key').read_text()==key
                    assert 'ssh_password=disabled' in (service/'settings.conf').read_text()
                    assert 'wifi_on_start=true' in (service/'settings.conf').read_text()
                    snapshot=persist/'installed/ssh/package'
                    assert (snapshot/'tweaks/ssh/assets/public.key').read_text()==key
                    assert (snapshot/'settings.conf').read_bytes()==(service/'settings.conf').read_bytes()
                    (usb/'user/ssh/public.key').unlink()
                    manifest=worker/'manifest.conf'
                    write(manifest,manifest.read_text().replace('version=1.1.0','version=1.1.1'))
                    managed('update',code=1)
                    assert (service/'public.key').read_text()==key
                    managed('status','installed')
                    write(usb/'user/ssh/public.key',key)
                    managed('update')
                    assert (service/'public.key').read_text()==key
                    assert 'ssh_password=disabled' in (service/'settings.conf').read_text()
                    assert 'wifi_on_start=true' in (service/'settings.conf').read_text()
                    (usb/'user/ssh/public.key').unlink()
                    write(worker/'assets/public.key','changed USB key\n')
                # A newer USB payload/patch must not be used for the saved uninstall.
                if id_=='ssh':write(worker/'assets/service.sh','#!/bin/sh\nexit 97\n')
                else:write(patch_path,'new incompatible USB payload\n')
                managed('status','installed');managed('uninstall')
                assert target.read_text()==original+'// unrelated sentinel\n'
                assert not (persist/'installed'/id_).exists()
print('WORKER_CONTRACT_PASSED:', checks, 'real-entrypoint checks.')

if not os.environ.get("CMU_TEST_ONLY") or os.environ["CMU_TEST_ONLY"]=="ssh":
    for part in ['orders','restore']:
        if 'coexist-'+part in SSH_PARTS:
            subprocess.run([sys.executable,str(Path(__file__).with_name("test_gui_extensions.py")),"--ssh-coexist-only","--coexist="+part],check=True)
