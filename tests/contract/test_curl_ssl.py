"""Secure Downloads (curl) real package on synthetic storage; the ARM program is not run (see tests/tweaks/curl-ssl/tls.sh)."""
from pathlib import Path
import os
import shlex
import shutil
import subprocess
import sys
import tempfile
from limits import limit

ROOT = Path(__file__).resolve().parents[2]
ID = 'curl-ssl'
ASSETS = ROOT / 'usb/tweaks' / ID / 'assets'
PARTS = ['curl', 'cacert.pem']


def write(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding='utf-8', newline='\n')
    path.chmod(0o755)


program = (ASSETS / 'curl').read_bytes()
assert program[:7] == b'\x7fELF\x01\x01\x01' and program[16:20] == b'\x02\x00\x28\x00', 'Expected an ARM ELF32 program.'
assert b'/tmp/mnt/data_persist/mzd-tweaks/curl-ssl/cacert.pem\0' in program, 'The CA path must be built in.'
assert b'/sys/class/rtc/rtc0/since_epoch\0' in program, 'The date must come from the RTC.'
assert b'/dev/urandom\0' in program and b'/dev/random\0' not in program, '/dev/random can block on the CMU.'
certificates = (ASSETS / 'cacert.pem').read_text(encoding='utf-8')
assert certificates.count('-----BEGIN CERTIFICATE-----') > 100

script = (ROOT / 'build/curl-ssl.sh').read_text(encoding='utf-8')
readme = (ROOT / 'usb/tweaks' / ID / 'README.md').read_text(encoding='utf-8')
pins = [line.split('=')[1] for line in script.splitlines() if line.startswith(('CURL', 'MBEDTLS', 'CACERT'))]
assert len(pins) == 6
for pin in pins:
    assert pin in readme, 'README does not name the pinned source: ' + pin

checks = 0
with tempfile.TemporaryDirectory(prefix='cmu-curl-ssl-') as temporary:
    base = Path(temporary).resolve()
    usb, internal, persist, bins, locks = (base / name for name in ['usb', 'internal', 'persist', 'bin', 'locks'])
    mounts, version, gpio, package_lock = (base / name for name in ['mounts', 'version', 'watchdog', 'packages.lock'])
    for folder in [usb, internal, persist, bins, locks]:
        folder.mkdir()
    replacements = {
        '/tmp/mnt/data_persist': str(persist),
        '/tmp/mnt/data/integration': str(base / 'integration'),
        '/tmp/mnt/resources': str(base / 'resources'),
        '/tmp/mnt/sd[a-z][0-9]*|/mnt/sd[a-z][0-9]*': str(usb),
        '/proc/mounts': str(mounts),
        '/jci/version.ini': str(version),
        'MZD_SHIM_ROOT=/': 'MZD_SHIM_ROOT=' + str(internal),
        '/tmp/mzd-packages.lock': str(package_lock),
        '/sys/class/gpio/Watchdog\\ Disable/value': str(gpio),
        'LOCK="/tmp/mzd-$LOCK_GROUP-tweak.lock"': f'LOCK="{locks}/$LOCK_GROUP.lock"',
    }
    shutil.copytree(ROOT / 'usb/lib', usb / 'lib')
    for path in (usb / 'lib').glob('*.sh'):
        text = path.read_text(encoding='utf-8')
        for old, new in replacements.items():
            text = text.replace(old, new)
        write(path, text)
    write(usb / 'installer.sh', (ROOT / 'usb/installer.sh').read_text(encoding='utf-8').replace(
        '#!/bin/sh\n', f'#!/bin/sh\nPATH={bins}:/usr/bin:/bin\nexport PATH\n', 1))
    write(version, 'JCI_SW_VER="MAZ_CMU-150_74.00.324"\n')
    write(gpio, '0\n')
    write(mounts, f'/dev/root {internal} relfs ro 0 0\n/dev/data {persist} relfs rw 0 0\n/dev/usb {usb} vfat rw 0 0\n')
    if os.environ.get('CMU_TEST_BUSYBOX'):
        busybox = shutil.which('busybox')
        assert busybox, 'BusyBox requested but missing.'
        for name in ['awk', 'patch', 'diff', 'cp', 'cmp', 'md5sum', 'cut', 'readlink', 'dirname', 'mktemp', 'mkdir',
                     'rm', 'cat', 'grep', 'od', 'dd']:
            os.symlink(busybox, bins / name)
    write(bins / 'sync', '#!/bin/sh\nexit 0\n')
    write(bins / 'mount', '#!/bin/sh\nexit 0\n')
    write(bins / 'df', '#!/bin/sh\nprintf "Filesystem 1024-blocks Used Available Capacity Mounted\\n'
                       'fixture 1000000 1 900000 1%% internal\\n"\n')
    env = dict(os.environ, PATH=f'{bins}:/usr/bin:/bin')

    folder = usb / 'tweaks' / ID
    shutil.copytree(ROOT / 'usb/tweaks' / ID, folder)
    manifest, table = folder / 'manifest.conf', folder / 'components.tsv'
    for path in [manifest, table]:
        write(path, path.read_text(encoding='utf-8').replace('/tmp/mnt/data_persist', str(persist)))
    original_manifest, original_table = manifest.read_text(), table.read_text()
    payload = persist / 'mzd-tweaks/curl-ssl'
    saved = persist / 'mzd-tweaks/installed' / ID / 'package'

    def run(command, code, **extra):
        global checks
        result = subprocess.run(['/bin/sh', *map(str, command)], env=dict(env, **extra), capture_output=True, text=True,
                                timeout=limit(120))
        assert result.returncode == code, (command, result.returncode, result.stdout, result.stderr)
        checks += 1
        return result

    def action(name, code=0, id_=ID):
        return run([usb / 'installer.sh', 'action', id_, name], code)

    def deep_status():
        return run([saved / 'tweaks' / ID / 'run.sh', 'status'], 0, MZD_WORKER_DIRECT='1',
                   MZD_SETTINGS_FILE=str(saved / 'settings.conf'))

    def assert_installed():
        assert sorted(path.name for path in payload.iterdir()) == sorted(PARTS)
        for name in PARTS:
            assert (payload / name).read_bytes() == (ASSETS / name).read_bytes()
        assert (payload / 'curl').stat().st_mode & 0o777 == 0o755
        assert (payload / 'cacert.pem').stat().st_mode & 0o777 == 0o644
        assert deep_status().stdout == 'installed\n'

    def assert_removed():
        assert not payload.exists() and not package_lock.exists() and gpio.read_text() == '0\n'
        assert action('status').stdout == 'uninstalled\n'

    # A bundle without a target may only add files to its own folder.
    for bad_table in ['', original_table + f'patch\t{internal}/a.js\tassets/a.patch\t-\t{"0" * 32}\n',
                      original_table + f'loader\t{internal}/sm.conf\t-\t-\t{"0" * 32}\n',
                      original_table.replace(f'{payload}/curl\t', f'{internal}/curl\t')]:
        write(table, bad_table)
        action('install', 1)
        assert not payload.exists()
    write(table, original_table)

    assert_removed()
    assert 'Restart' not in action('install').stdout
    assert_installed()
    action('install')
    assert_installed()

    write(manifest, original_manifest.replace('version=1.0.0', 'version=1.0.1'))
    action('update')
    assert_installed()
    assert 'version=1.0.1' in (saved / 'tweaks' / ID / 'manifest.conf').read_text()

    (payload / 'curl').chmod(0o644)
    broken = deep_status()
    assert broken.stdout == 'broken\n' and 'not executable' in broken.stderr
    (payload / 'curl').chmod(0o755)
    (payload / 'cacert.pem').write_text('changed\n')
    broken = deep_status()
    assert broken.stdout == 'broken\n' and 'differs' in broken.stderr
    shutil.copyfile(ASSETS / 'cacert.pem', payload / 'cacert.pem')

    # requires= has to be checked by a command tweak itself, as the README says.
    command = usb / 'tweaks/needs-curl'
    write(command / 'manifest.conf', '\n'.join([
        'contract_version=1', 'id=needs-curl', 'name=Needs curl', 'description=Test', 'version=1.0.0', 'type=command',
        'group=tools', 'firmware=any', 'entrypoint=run.sh', 'actions=run status', 'status_scope=configuration',
        'reboot_required=false', 'requires=curl-ssl', 'conflicts=', '']))
    write(command / 'run.sh', '#!/bin/sh\nHERE=$(dirname "$(readlink -f "$0")")\nROOT=$(cd "$HERE/../.." && pwd)\n'
                              '. "$ROOT/lib/manifest.sh" || exit 1\nmzd_manifest_load "$HERE/manifest.conf" || exit 1\n'
                              '. "$ROOT/lib/status.sh" || exit 1\nmzd_status_dependencies || exit 1\necho STARTED\n')
    assert 'STARTED' in action('run', id_='needs-curl').stdout
    action('uninstall')
    assert_removed()
    blocked = action('run', 1, 'needs-curl')
    assert 'STARTED' not in blocked.stdout and 'Requires installed tweak: curl-ssl.' in blocked.stderr + blocked.stdout

    # A failed write of the second file removes the first one too.
    mv = shlex.quote(shutil.which('mv'))
    write(bins / 'mv', f'#!/bin/sh\nfor value; do case "$value" in {payload}/cacert.pem.mzd-restore-*) exit 1 ;; esac; done\n'
                       f'exec {mv} "$@"\n')
    action('install', 1)
    (bins / 'mv').unlink()
    assert not payload.exists()
    action('uninstall')
    assert_removed()

    # Restore System removes the files through the reset hook.
    action('install')
    archive, system = base / 'archive', base / 'system'
    archive.mkdir()
    write(system / 'mounts', '')
    write(system / 'locks', '')
    for phase in ['check', 'prepare', 'finish']:
        run([saved / 'tweaks' / ID / 'reset.sh', phase], 0, ACTION='run', MZD_SETTINGS_FILE=str(saved / 'settings.conf'),
            MZD_RESET_DIR=str(archive), MZD_SYSTEM=str(system))
        assert payload.exists() == (phase != 'finish')
    assert len(list(archive.glob('payload-*'))) == len(PARTS)
    action('uninstall')
    assert_removed()

    # The full Restore System run also handles a bundle without a target.
    restore = usb / 'tweaks/restore-system'
    shutil.copytree(ROOT / 'usb/tweaks/restore-system', restore)
    worker = (restore / 'run.sh').read_text(encoding='utf-8')
    for old, new in {"EXPORT_SOURCE='/jci'": f'EXPORT_SOURCE={internal}',
                     '/tmp/mzd-restore-system.lock': f'{locks}/restore.lock',
                     '#!/bin/sh\n': f'#!/bin/sh\nPATH={bins}:/usr/bin:/bin\nexport PATH\n'}.items():
        assert old in worker, old
        worker = worker.replace(old, new, 1)
    write(restore / 'run.sh', worker)
    action('install')
    assert_installed()
    run([restore / 'run.sh', 'run', 'scope=tweaks'], 0)
    assert not saved.parent.exists()
    assert_removed()
    assert not list(internal.iterdir()), 'A factory file or its backup was written.'
print('CURL_SSL_PASSED:', checks, 'package checks: install, update, broken states, rollback, uninstall, reset, Restore System and requires=.')
# Next to a GUI tweak saved by an older release. Here it also runs on the CMU-like BusyBox.
subprocess.run([sys.executable, str(ROOT / 'tests/contract/test_gui_extensions.py'), '--saved-library-only'], check=True)
