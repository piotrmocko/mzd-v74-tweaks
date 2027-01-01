"""Update MZD Installer: real worker, apply helper and launcher hooks with a fake network."""
from pathlib import Path
import hashlib
import json
import os
import shlex
import shutil
import subprocess
import sys
import tempfile
import time
import zipfile

from cases import CASES
from limits import limit, tries

ROOT = Path(__file__).resolve().parents[2]
REAL_OPENSSL = shutil.which('openssl')
REPO = 'piotrmocko/mzd-v74-tweaks'
UP_NAME = next((ROOT / 'usb').glob('*.up')).name
assert [k for k, v in CASES.items() if v == 'update-command'] == ['update-installer']

FAKE_OPENSSL = '''#!%(python)s
import hashlib, os, sys
real = %(real)r
args = sys.argv[1:]
if real:
    os.execv(real, [real] + args)
else:
    data = open(args[-1], 'rb').read()
    ok = open(args[args.index('-signature') + 1], 'rb').read() == hashlib.sha256(data).digest()
    print('Verified OK' if ok else 'Verification Failure'); sys.exit(0 if ok else 1)
'''
FAKE_CURL = '''#!%(python)s
import json, os, sys, time
base = %(base)r
args = sys.argv[1:]
option = lambda name: args[args.index(name) + 1]
assert args[0] == '-q' and args[1] == '-fsSL' and option('--proto') == '=https' and not {'-k', '--insecure'} & set(args)
config = json.load(open(base + '/network.json'))
status = '000'


def leave(code, text=''):
    sys.stdout.write(option('-w').replace('%%{http_code}', status).replace('%%{url_effective}', url))
    if code:
        sys.stderr.write('curl: (%%d) %%s\\n' %% (code, text))
    sys.stdout.flush(); sys.stderr.flush(); os._exit(code)


url = args[-1]
for hop in range(int(option('--max-redirs')) + 2):
    if hop > int(option('--max-redirs')):
        leave(47, 'Maximum redirects followed')
    if not url.startswith('https://'):
        leave(1, 'Protocol "http" disabled')
    open(base + '/requests', 'a').write(url + '\\n')
    answer = config['urls'].get(url)
    if isinstance(answer, int):
        leave(answer, 'failed')
    if answer == 'stall':
        time.sleep(int(option('--speed-time'))); leave(28, 'Operation too slow')
    line, headers, body = answer or ['404 Not Found', {}, None]
    status = line.split(' ')[0]
    data = open(body, 'rb').read() if body and '-I' not in args else b''
    headers = dict({'Content-Length': str(len(data))}, **headers)
    open(option('-D'), 'a').write('HTTP/1.1 ' + line + '\\r\\n' + ''.join(k + ': ' + v + '\\r\\n' for k, v in headers.items()) + '\\r\\n')
    location = headers.get('Location', headers.get('location'))
    if not location:
        break
    url = location
if status >= '400':
    leave(22, 'The requested URL returned error: ' + status)
length = int(headers['Content-Length'])
if length > int(option('--max-filesize')):
    leave(63, 'Maximum file size exceeded')
open(option('-o'), 'wb').write(data)
leave(0 if length == len(data) else 18, 'transfer closed with bytes remaining to read')
'''
FAKE_UNZIP = '''#!%(python)s
import sys, zipfile
zipfile.ZipFile(sys.argv[3]).extractall(sys.argv[5])
'''


def write(path, text, mode=0o755):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding='utf-8', newline='\n')
    path.chmod(mode)


def tree(root):
    return {p.relative_to(root).as_posix(): p.read_bytes() for p in root.rglob('*') if p.is_file()}


class Usb:
    def __init__(self, base):
        self.base, self.usb, self.bins = base, base / 'usb', base / 'bin'
        self.update = self.usb / 'update'
        shutil.copytree(ROOT / 'usb/lib', self.usb / 'lib')
        shutil.copytree(ROOT / 'usb/tweaks/update-installer', self.usb / 'tweaks/update-installer')
        for name in ['autorun.sh', 'installer.sh', UP_NAME]:
            shutil.copy(ROOT / 'usb' / name, self.usb / name)
        write(self.usb / 'ui/app.js', 'old ui\n')
        write(self.usb / 'VERSION', '2.1.0\n')
        write(self.usb / 'installer.conf', 'logging=off\n')
        write(self.usb / 'user/ssh/keep.conf', 'mine\n')
        write(self.usb / 'reports/old/run.log', 'report\n')
        mounts = base / 'mounts'
        write(mounts, f'usb {self.usb} vfat rw 0 0\n')
        for name in ['export.sh', 'report.sh']:
            helper = self.usb / 'lib' / name
            write(helper, helper.read_text().replace('/proc/mounts', str(mounts))
                  .replace('/tmp/mnt/sd[a-z][0-9]*|/mnt/sd[a-z][0-9]*', shlex.quote(str(self.usb))))
        write(self.usb / 'lib/release-tweaks.txt', 'update-installer\ncurl-ssl\ndropped\n')
        write(self.usb / 'tweaks/dropped/run.sh', 'dropped\n')
        apply_helper = self.usb / 'lib/update-apply.sh'
        write(apply_helper, apply_helper.read_text().replace('/tmp/mzd-update-apply.lock', str(base / 'apply.lock')))
        values = {'python': sys.executable, 'base': str(base), 'real': REAL_OPENSSL}
        write(self.bins / 'openssl', FAKE_OPENSSL % values)
        write(self.bins / 'unzip', FAKE_UNZIP % values)
        write(base / 'curl-ssl/curl', FAKE_CURL % values)
        fetch = self.usb / 'tweaks/update-installer/fetch.sh'
        write(fetch, fetch.read_text().replace('/tmp/mnt/data_persist/mzd-tweaks/curl-ssl/curl', str(base / 'curl-ssl/curl')))
        self.curl_state('installed')
        write(self.bins / 'mount', '#!/bin/sh\nexit 0\n')
        self.space(1000000)
        self.route('0.0.0.0 192.168.1.1 0.0.0.0 UG 0 0 0 wlan0')
        self.env = dict(os.environ, PATH=f"{self.bins}:{os.environ['PATH']}", UPDATE_STALL_SECONDS='2')
        self.key = self.usb / 'tweaks/update-installer/assets/release-key.pem'
        self.private = base / 'private.pem'
        if REAL_OPENSSL:
            subprocess.run([REAL_OPENSSL, 'genrsa', '-out', str(self.private), '2048'], check=True, capture_output=True)
            subprocess.run([REAL_OPENSSL, 'rsa', '-in', str(self.private), '-pubout', '-out', str(self.key)],
                           check=True, capture_output=True)
        else:
            write(self.key, 'fake key\n')
        self.release('2.2.0')

    def curl_state(self, state):
        write(self.usb / 'tweaks/curl-ssl/run.sh', f'#!/bin/sh\n[ -z "${{MZD_SETTINGS_FILE:-}}${{MZD_SETTINGS_LIVE:-}}" ] || exit 1\necho {state}\n')

    def space(self, free_kb):
        write(self.bins / 'df', f'#!/bin/sh\necho "Filesystem 1024-blocks Used Available Capacity Mounted"\necho "usb 2000000 1 {free_kb} 1% /usb"\n')

    def route(self, line):
        write(self.bins / 'route', f'#!/bin/sh\necho "Kernel IP routing table"\necho "{line}"\n')

    def release(self, tag, packed_version=None, omit=(), repo=REPO, private=None):
        self.tag, self.archive = tag, self.base / 'release.zip'
        self.content = {
            'VERSION': (packed_version or tag) + '\n', 'autorun.sh': '#!/bin/sh\n# new\n', 'installer.sh': 'new\n',
            'installer.conf': 'logging=debug\n', UP_NAME: '', 'added.txt': 'added\n',
            'lib/defines.sh': 'new lib\n', 'ui/app.js': 'new ui\n', 'tweaks/new/run.sh': 'new tweak\n',
        }
        with zipfile.ZipFile(self.archive, 'w', zipfile.ZIP_DEFLATED) as package:
            for name, text in self.content.items():
                if name not in omit:
                    package.writestr(name, text)
            package.writestr('ui/large.bin', b'\r\n\r\n\0' + bytes(range(256)) * 4000)
        self.signature = self.base / 'release.sig'
        if REAL_OPENSSL:
            subprocess.run([REAL_OPENSSL, 'dgst', '-sha256', '-sign', str(private or self.private), '-out', str(self.signature),
                            str(self.archive)], check=True)
        else:
            self.signature.write_bytes(hashlib.sha256(self.archive.read_bytes()).digest())
        url = f'https://github.com/{repo}/releases/download/{tag}/mzd-v74-tweaks-{tag}.zip'
        cdn = 'https://release-assets.githubusercontent.com/file'
        self.zip_url, self.sig_url, self.cdn = url, url + '.sig', cdn
        self.latest_url = f'https://github.com/{repo}/releases/latest'
        self.urls = {
            self.latest_url: ['302 Found', {'Location': f'https://github.com/{repo}/releases/tag/{tag}'}, None],
            url: ['302 Found', {'location': cdn + '/zip?sig=a%2Bb&x=1'}, None],
            url + '.sig': ['302 Found', {'location': cdn + '/sig'}, None],
            cdn + '/zip?sig=a%2Bb&x=1': ['200 OK', {}, str(self.archive)],
            cdn + '/sig': ['200 OK', {}, str(self.signature)],
            f'https://github.com/{repo}/releases/tag/{tag}': ['200 OK', {}, None],
        }

    def worker(self, *args, code=0):
        write(self.base / 'network.json', json.dumps({'urls': self.urls}))
        result = subprocess.run(['/bin/sh', str(self.usb / 'tweaks/update-installer/run.sh'), *args],
                                capture_output=True, text=True, timeout=limit(60), env=self.env)
        assert result.returncode == code, (args, result.returncode, result.stdout, result.stderr)
        return result

    def apply(self, **env):
        helper = self.base / 'apply.sh'
        shutil.copy(self.update / 'apply.sh', helper)
        return subprocess.run(['/bin/sh', str(helper), str(self.usb)], capture_output=True, text=True, timeout=limit(60),
                              env=dict(self.env, **env)).returncode

    def assert_new(self):
        for name, text in self.content.items():
            if name != 'installer.conf':
                assert (self.usb / name).read_text() == text, name
        for name in ['update-installer', 'curl-ssl', 'dropped']:
            assert not (self.usb / 'tweaks' / name).exists(), 'folders are replaced, not merged'
        self.assert_user_files()

    def assert_user_files(self):
        assert (self.usb / 'installer.conf').read_text() == 'logging=off\n'
        assert (self.usb / 'user/ssh/keep.conf').read_text() == 'mine\n'
        assert (self.usb / 'reports/old/run.log').read_text() == 'report\n'

    def package_files(self):
        return {k: v for k, v in tree(self.usb).items() if not k.startswith(('update/', 'reports/', 'added.txt'))}


def fetch_function(call):
    return subprocess.run(['/bin/sh', '-c', f'. {shlex.quote(str(ROOT / "usb/tweaks/update-installer/fetch.sh"))}\n{call}'],
                          capture_output=True, text=True, timeout=limit(10))


def test_curl_is_the_one_curl_ssl_installs():
    folder = ROOT / 'usb/tweaks/update-installer'
    path = next(line.split('=', 1)[1] for line in (folder / 'fetch.sh').read_text().splitlines() if line.startswith('UPDATE_CURL='))
    curl_ssl = ROOT / 'usb/tweaks/curl-ssl'
    components = [line.split('\t')[:2] for line in (curl_ssl / 'components.tsv').read_text().splitlines()]
    assert ['executable', path] in components, path
    name = next(line.split('=', 1)[1] for line in (curl_ssl / 'manifest.conf').read_text().splitlines() if line.startswith('name='))
    assert f'Install System > {name} first' in (folder / 'run.sh').read_text()
    assert 'requires=curl-ssl\n' in (folder / 'manifest.conf').read_text()


def test_pure_functions():
    for candidate, current, newer in [('2.2.0', '2.1.9', True), ('2.10.0', '2.9.0', True), ('3.0.0', '2.9.9', True),
                                      ('2.1.0', '2.1.0', False), ('2.0.9', '2.1.0', False), ('1.9.9', '2.0.0', False)]:
        assert (fetch_function(f'update_is_newer {candidate} {current}').returncode == 0) is newer, (candidate, current)
    assert fetch_function('update_tag_from_url https://github.com/a/b/releases/tag/2.1.0').stdout == '2.1.0\n'
    for url in ['https://github.com/a/b/releases', 'https://github.com/a/b/releases/tag/2.1.0-beta',
                'https://github.com/a/b/releases/tag/../../x', '']:
        assert fetch_function(f'update_tag_from_url "{url}"').returncode == 1, url


def test_status_and_arguments(fx):
    assert fx.worker('status').stdout == 'uninstalled\n'
    fx.worker(); fx.worker('--help')
    assert fx.worker('status', 'extra', code=1).stdout == ''
    assert fx.worker('install', code=1).stdout == ''
    for state in ['uninstalled', 'broken']:
        fx.curl_state(state)
        result = fx.worker('status')
        assert result.stdout == 'unavailable\n' and 'Install System > Secure Downloads (curl) first' in result.stderr
        for mode in ['download', 'check', 'replace']:
            assert 'Install System > Secure Downloads (curl) first' in fx.worker('run', 'mode=' + mode, code=1).stderr
        assert 'no download to delete' in fx.worker('run', 'mode=discard').stdout
    assert not (fx.base / 'requests').exists()
    fx.curl_state('installed')
    fx.key.rename(fx.base / 'moved-key')
    result = fx.worker('status')
    assert result.stdout == 'unavailable\n' and 'signing key' in result.stderr
    assert 'no signing key for ' + REPO in fx.worker('run', code=1).stderr
    assert 'is available' in fx.worker('run', 'mode=check').stdout


def test_check(fx):
    result = fx.worker('run', 'mode=check')
    assert 'Version 2.2.0 is available' in result.stdout and not fx.update.exists()
    fx.release('2.1.0')
    assert 'Nothing newer in ' + REPO in fx.worker('run').stdout and not fx.update.exists()
    fx.release('2.0.0')
    assert 'Nothing newer in ' + REPO in fx.worker('run').stdout
    fx.route('192.168.1.0 0.0.0.0 255.255.255.0 U 0 0 0 wlan0')
    assert 'no internet connection' in fx.worker('run', code=1).stderr


def test_check_keeps_a_downloaded_update(fx):
    fx.worker('run')
    before = tree(fx.update)
    result = fx.worker('run', 'mode=check')
    assert 'Version 2.2.0 is already downloaded' in result.stdout and 'MZD_EXIT_REQUIRED' not in result.stdout
    assert tree(fx.update) == before
    assert 'MZD_EXIT_REQUIRED mode=discard\n' in fx.worker('run').stdout


def test_preflight(fx):
    assert fx.worker('preflight').stdout == ''
    for state in ['uninstalled', 'broken']:
        fx.curl_state(state)
        kind, reason = fx.worker('preflight').stdout.rstrip('\n').split('\t')
        assert kind == 'warning' and 'Install System > Secure Downloads (curl) first' in reason
    fx.curl_state('installed')
    fx.route('192.168.1.0 0.0.0.0 255.255.255.0 U 0 0 0 wlan0')
    kind, reason = fx.worker('preflight').stdout.rstrip('\n').split('\t')
    assert kind == 'warning' and 'Wi-Fi' in reason and len(reason) < 512
    assert fx.worker('preflight', 'extra', code=1).stdout == ''
    result = subprocess.run(['/bin/sh', str(fx.usb / 'installer.sh'), 'preflight-info', 'update-installer'],
                            env=fx.env, capture_output=True, text=True, timeout=limit(30))
    assert result.returncode == 0 and result.stdout == f'warning\t{reason}\n', result.stderr


def test_download_failures(fx):
    before = fx.package_files()

    def refused(reason):
        result = fx.worker('run', code=1)
        assert reason in result.stderr, result.stderr
        assert not (fx.update / 'ready').exists() and not (fx.update / 'download').exists()
        assert fx.package_files() == before
        fx.release('2.2.0')

    for code in [60, 77]:
        fx.urls[fx.latest_url] = code
        refused('Could not verify that the answer comes from GitHub')
    fx.urls[fx.latest_url] = 7
    refused('curl: (7) failed')
    fx.urls[fx.latest_url] = 'stall'
    refused('curl: (28)')
    for url, limit_kb in [(fx.sig_url, 64), (fx.zip_url, 24576)]:
        fx.urls[url] = ['200 OK', {'Content-Length': str(limit_kb * 1024 + 1)}, None]
        refused('curl: (63)')
    fx.urls[fx.latest_url] = ['500 Oops', {}, None]
    refused('returned error: 500')
    del fx.urls[fx.latest_url]
    refused('There is no release in ' + REPO)
    fx.urls[fx.latest_url] = ['200 OK', {}, None]
    refused('There is no release in ' + REPO)
    del fx.urls[fx.sig_url]
    refused('has no signature')
    del fx.urls[fx.zip_url]
    refused('has no installer package')
    fx.urls[fx.zip_url] = ['302 Found', {'Location': fx.zip_url}, None]
    refused('curl: (47)')
    fx.urls[fx.zip_url] = ['302 Found', {'Location': 'http://example.com/x'}, None]
    refused('curl: (1)')
    fx.urls[fx.zip_url] = ['200 OK', {'Content-Length': str(24576 * 1024)}, str(fx.archive)]
    refused('curl: (18)')
    with fx.archive.open('ab') as archive:
        archive.write(b'x')
    refused('not signed with the key')
    fx.release('2.2.0', packed_version='2.0.0')
    refused('announced version')
    fx.release('2.2.0', omit=['autorun.sh'])
    refused('missing autorun.sh')


def test_download_and_apply(fx):
    before = fx.package_files()
    assert 'is ready' in fx.worker('run').stdout
    assert fx.package_files() == before, 'staging must not touch the running package'
    count = len((fx.base / 'requests').read_text().splitlines())
    assert 'already downloaded' in fx.worker('run').stdout
    assert len((fx.base / 'requests').read_text().splitlines()) == count + 2
    assert fx.apply() == 0
    fx.assert_new()
    assert not (fx.update / 'ready').exists() and not (fx.update / 'new').exists()
    assert (fx.update / 'old/VERSION').read_text() == '2.1.0\n' and (fx.update / 'old/lib/report.sh').exists()
    assert fx.apply() == 1, 'nothing is staged any more'


FORK = 'Someone/mzd-fork'


def add_source(fx, name, text, key=True):
    folder = fx.usb / 'user/update-installer/sources'
    write(folder / f'{name}.conf', text)
    private = fx.base / f'{name}-private.pem'
    if not key:
        return private
    if REAL_OPENSSL:
        subprocess.run([REAL_OPENSSL, 'genrsa', '-out', str(private), '2048'], check=True, capture_output=True)
        subprocess.run([REAL_OPENSSL, 'rsa', '-in', str(private), '-pubout', '-out', str(folder / f'{name}.pem')],
                       check=True, capture_output=True)
    else:
        write(folder / f'{name}.pem', 'fake key\n')
    return private


def test_source_choices(fx):
    def choices():
        lines = fx.worker('settings').stdout.splitlines()
        return {line.split('=', 1)[0].rsplit('.', 1)[1]: line.split('=', 1)[1] for line in lines}

    assert choices() == {'options': 'official', 'labels': 'Official', 'default': 'official'}
    add_source(fx, 'fork', f'repository={FORK}\r\n')
    add_source(fx, 'nokey', 'repository=a/b\n', key=False)
    for name, text in [('official', 'repository=evil/x'), ('Bad Name', 'repository=a/b'), ('._fork', 'repository=a/b'),
                       ('path', 'repository=a/b/c'), ('extra', 'repository=a/b\nother=1'), ('empty', '')]:
        add_source(fx, name, text, key=False)
    assert choices() == {'options': 'official fork nokey', 'labels': 'Official|fork|nokey', 'default': 'official'}
    fx.key.unlink()
    assert choices()['default'] == 'fork'
    assert fx.worker('status').stdout == 'uninstalled\n'
    write(fx.usb / 'user/update-installer/settings.conf', 'source=nokey\n')
    assert 'no signing key for a/b' not in fx.worker('run', 'source=fork', 'mode=check', code=1).stderr
    fx.worker('run', 'source=missing', code=1)
    assert 'https://github.com/a/b/releases/latest' not in (fx.base / 'requests').read_text()
    fx.worker('run', code=1)
    assert 'https://github.com/a/b/releases/latest' in (fx.base / 'requests').read_text()


def test_other_repository(fx):
    private = add_source(fx, 'fork', f'repository={FORK}\n')
    fx.release('2.2.0', repo=FORK, private=private)
    assert 'is ready' in fx.worker('run', 'source=fork').stdout
    assert (fx.update / 'ready').read_text() == f'2.2.0\n2.1.0\n{FORK}\n'
    fx.release('2.2.0')
    assert 'is ready' in fx.worker('run').stdout, 'the same version of another repository is a different package'
    assert (fx.update / 'ready').read_text().endswith(f'{REPO}\n')
    if REAL_OPENSSL:
        fx.release('2.3.0', repo=FORK)
        assert 'not signed with the key for ' + FORK in fx.worker('run', 'source=fork', code=1).stderr
    fx.release('2.2.0', repo=FORK, private=private)
    fx.worker('run', 'source=fork')
    assert fx.apply() == 0
    fx.assert_new()
    assert (fx.usb / 'user/update-installer/sources/fork.pem').exists()


def test_unsigned_repository(fx):
    add_source(fx, 'fork', f'repository={FORK}\nunsigned=true\n')
    settings = fx.worker('settings').stdout
    assert 'labels=Official|fork (unsigned)\n' in settings and 'default=official\n' in settings, settings
    kind, reason = fx.worker('preflight').stdout.rstrip('\n').split('\t')
    assert kind == 'warning' and '(unsigned)' in reason and len(reason) < 480
    fx.release('2.2.0', repo=FORK)
    assert 'is ready' in fx.worker('run', 'source=fork').stdout
    assert '.sig' not in (fx.base / 'requests').read_text()
    assert fx.apply() == 0
    fx.assert_new()
    assert (fx.usb / 'user/update-installer/sources/fork.conf').exists()


def test_unsigned_applies_only_to_its_own_repository(fx):
    add_source(fx, 'fork', f'repository={FORK}\nunsigned=true\n')
    add_source(fx, 'signed', 'repository=a/b\nunsigned=false\n', key=False)
    add_source(fx, 'official', f'repository={REPO}\nunsigned=true\n', key=False)
    add_source(fx, 'twice', 'repository=c/d\nunsigned=false\nunsigned=true\n', key=False)
    add_source(fx, 'other', 'repository=c/d\nunsigned=yes\n', key=False)
    assert 'labels=Official|fork (unsigned)|signed\n' in fx.worker('settings').stdout
    fx.signature.write_bytes(b'wrong')
    assert 'not signed with the key for ' + REPO in fx.worker('run', code=1).stderr
    fx.release('2.2.0', repo='a/b')
    assert 'no signing key for a/b' in fx.worker('run', 'source=signed', code=1).stderr
    fx.key.unlink()
    assert fx.worker('status').stdout == 'uninstalled\n' and 'default=fork\n' in fx.worker('settings').stdout


def test_a_source_cannot_replace_the_official_repository(fx):
    write(fx.usb / 'user/update-installer/settings.conf', 'source=mirror\n')
    fx.signature.write_bytes(b'wrong')
    for repository in [REPO, 'PiotrMocko/MZD-V74-Tweaks', REPO + '.git']:
        for flag in ['', 'unsigned=false\n', 'unsigned=true\n']:
            add_source(fx, 'mirror', f'repository={repository}\n{flag}')
            assert 'options=official\n' in fx.worker('settings').stdout, (repository, flag)
            fx.worker('run', 'source=mirror', code=1)
            assert 'not signed with the key for ' + REPO in fx.worker('run', code=1).stderr
    assert not (fx.update / 'ready').exists()
    add_source(fx, 'mirror', f'repository={REPO}-fork\n')
    assert 'options=official mirror\n' in fx.worker('settings').stdout


def test_missing_signature_keeps_the_downloaded_update(fx):
    add_source(fx, 'fork', f'repository={FORK}\n', key=False)
    shutil.copy(fx.key, fx.usb / 'user/update-installer/sources/fork.pem')
    fx.release('2.2.0', repo=FORK)
    fx.worker('run', 'source=fork')
    staged = tree(fx.update)
    fx.release('2.0.0')
    del fx.urls[fx.sig_url]
    assert 'Version 2.0.0 has no signature' in fx.worker('run', 'mode=replace', code=1).stderr
    assert tree(fx.update) == staged
    assert fx.apply() == 0 and (fx.usb / 'VERSION').read_text() == '2.2.0\n'


def test_discard(fx):
    assert 'no download to delete' in fx.worker('run', 'mode=discard').stdout
    assert 'MZD_EXIT_REQUIRED' not in fx.worker('run', 'mode=check').stdout
    before = tree(fx.usb)
    for _ in range(2):
        assert 'MZD_EXIT_REQUIRED mode=discard\n' in fx.worker('run').stdout
    fx.route('192.168.1.0 0.0.0.0 255.255.255.0 U 0 0 0 wlan0')
    result = fx.worker('run', 'mode=discard')
    assert 'was deleted' in result.stdout and 'MZD_EXIT_REQUIRED' not in result.stdout
    after = {k: v for k, v in tree(fx.usb).items() if not k.startswith('reports/update-installer/')}
    assert after == {k: v for k, v in before.items() if not k.startswith('reports/update-installer/')}
    assert not (fx.update / 'ready').exists() and not (fx.update / 'apply.sh').exists()


def test_discard_does_not_touch_an_unfinished_update(fx):
    fx.worker('run')
    interrupt(fx, 'ui')
    before = tree(fx.update)
    assert 'not finished' in fx.worker('run', 'mode=discard', code=1).stderr and tree(fx.update) == before


def test_replace_with_older_or_same_version(fx):
    for tag in ['2.1.0', '2.0.0']:
        fx.release(tag)
        assert 'Nothing newer' in fx.worker('run').stdout
        for _ in range(2):
            write(fx.update / 'new/ui/app.js', 'damaged\n')
            assert 'is ready' in fx.worker('run', 'mode=replace').stdout
    assert fx.apply() == 0
    fx.assert_new()


def test_manual_copy_wins(fx):
    fx.worker('run')
    write(fx.usb / 'VERSION', '2.3.0\n')
    before = fx.package_files()
    assert fx.apply() == 1
    assert fx.package_files() == before and not (fx.update / 'ready').exists()
    assert not (fx.update / 'failed').exists(), 'a newer manual copy is not a failed update'


def system_check(fx):
    script = '. "$1/lib/packages.sh" && . "$1/lib/report.sh" && . "$1/lib/version.sh" && . "$1/lib/system-check.sh" && mzd_system_check "$1"'
    result = subprocess.run(['/bin/sh', '-c', script, 'check', str(fx.usb)], env=fx.env, capture_output=True, text=True, timeout=limit(30))
    assert result.returncode == 0, result.stderr
    return dict(line.split('\t', 1) for line in result.stdout.splitlines())


def test_unfinished_apply_keeps_the_only_copy(fx):
    fx.worker('run')
    assert system_check(fx)['mode'] == 'clean', 'a staged update is not a problem'
    interrupt(fx, 'ui')
    before = tree(fx.usb)
    for mode in ['download', 'replace', 'check']:
        fx.release('2.3.0')
        assert 'not finished' in fx.worker('run', 'mode=' + mode, code=1).stderr, mode
        assert {k: v for k, v in tree(fx.usb).items() if not k.startswith('reports/')} == \
            {k: v for k, v in before.items() if not k.startswith('reports/')}, mode
    report = system_check(fx)
    assert report['mode'] == 'update_unfinished' and report['block_installs'] == 'true' and '2.2.0' in report['action']
    fx.release('2.2.0')
    assert fx.apply() == 0
    fx.assert_new()


def test_failed_apply_is_reported(fx):
    fx.worker('run')
    path = fake_mv(fx, 'exit 1')
    assert fx.apply(PATH=path, FAIL_AT='3') == 1
    report = system_check(fx)
    assert report['mode'] == 'update_failed' and report['block_installs'] == 'false' and '2.2.0' in report['action']
    assert 'is ready' in fx.worker('run').stdout, 'a restored version can be updated again'
    assert system_check(fx)['mode'] == 'clean'


def interrupt(fx, folder):
    (fx.usb / 'VERSION').rename(fx.update / 'old/VERSION')
    write(fx.usb / 'VERSION', 'updating\n')
    (fx.usb / folder).rename(fx.update / 'old' / folder)


def add_own_tweak(fx):
    write(fx.usb / 'tweaks/my tweak/run.sh', 'mine\n')
    write(fx.usb / 'tweaks/my tweak/assets/deep/file', 'data\n')


def assert_own_tweak(fx):
    assert tree(fx.usb / 'tweaks/my tweak') == {'run.sh': b'mine\n', 'assets/deep/file': b'data\n'}


def test_own_tweaks_are_kept(fx):
    add_own_tweak(fx)
    write(fx.usb / 'tweaks/new/run.sh', 'replaced by the release\n')
    write(fx.usb / 'tweaks/new/extra', 'not merged\n')
    before = fx.package_files()
    assert 'Your own tweaks are kept: my tweak.' in fx.worker('run').stdout
    assert fx.package_files() == before
    assert fx.apply() == 0
    fx.assert_new()
    assert_own_tweak(fx)
    assert not (fx.usb / 'tweaks/new/extra').exists()


def test_without_a_release_list_every_tweak_is_kept(fx):
    (fx.usb / 'lib/release-tweaks.txt').unlink()
    assert 'kept: curl-ssl dropped update-installer.' in fx.worker('run').stdout
    assert fx.apply() == 0 and (fx.usb / 'tweaks/dropped/run.sh').exists()


def test_failed_copy_of_an_own_tweak(fx):
    add_own_tweak(fx)
    before = fx.package_files()
    write(fx.bins / 'cp', f'#!/bin/sh\ncase "$*" in *"my tweak"*) exit 1 ;; esac\nexec {shutil.which("cp")} "$@"\n')
    assert 'Could not copy your own tweak my tweak' in fx.worker('run', code=1).stderr
    assert not (fx.update / 'ready').exists() and fx.package_files() == before


def test_interrupted_update_all(fx):
    pending = fx.usb / 'exports/update-all/pending/group/ready'
    write(pending, '')
    assert 'Update All' in fx.worker('run', code=1).stderr and not (fx.update / 'ready').exists()
    assert 'is available' in fx.worker('run', 'mode=check').stdout
    pending.unlink()
    fx.worker('run')
    write(pending, '')
    before = tree(fx.usb)
    assert fx.apply() == 1
    after = tree(fx.usb)
    after.pop('update/apply.log')
    assert after == before, 'the update waits'
    report = system_check(fx)
    assert report['mode'] == 'update_waiting' and report['block_installs'] == 'false' and '2.2.0' in report['action']
    assert 'Update All' in report['action'] and report['finding'].startswith('update_waiting\t')
    interrupt(fx, 'ui')
    assert system_check(fx)['mode'] == 'update_unfinished', 'an apply that started is the more serious state'
    (fx.usb / 'VERSION').unlink()
    (fx.update / 'old/VERSION').rename(fx.usb / 'VERSION')
    (fx.update / 'old/ui').rename(fx.usb / 'ui')
    pending.unlink()
    assert fx.apply() == 0
    fx.assert_new()


def test_low_space(fx):
    write(fx.update / 'old/large', 'stale\n')
    fx.space(65535)
    before = fx.package_files()
    assert 'Not enough free space' in fx.worker('run', code=1).stderr
    assert not (fx.update / 'old').exists(), 'stale files must not take the space'
    assert fx.package_files() == before
    fx.space(65536)
    fx.worker('run')


def test_cancel_during_download(fx):
    fx.urls[fx.cdn + '/zip?sig=a%2Bb&x=1'] = 'stall'
    write(fx.base / 'network.json', json.dumps({'urls': fx.urls}))
    before = fx.package_files()
    progress = fx.base / 'progress'
    process = subprocess.Popen(['/bin/sh', str(fx.usb / 'tweaks/update-installer/run.sh'), 'run'],
                               env=dict(fx.env, UPDATE_STALL_SECONDS='3000', MZD_PROGRESS_FILE=str(progress)), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    requests = fx.base / 'requests'
    for _ in range(tries(300, 0.1)):
        if requests.exists() and '/zip?' in requests.read_text():
            break
        time.sleep(0.1)
    for _ in range(tries(50, 0.1)):
        if 'Downloading version 2.2.0' in progress.read_text():
            break
        time.sleep(0.1)
    assert progress.read_text() == '0\n0\nDownloading version 2.2.0\n'
    process.terminate()
    assert process.wait(limit(30)) != 0
    progress.unlink()
    time.sleep(1.5)
    assert not progress.exists(), 'the progress loop must stop with the worker'
    assert not (fx.update / 'ready').exists() and not (fx.update / 'download').exists()
    assert fx.package_files() == before


def test_status_changes_nothing(fx):
    fx.worker('run')
    before = tree(fx.usb)
    fx.worker('status'); fx.worker('settings'); fx.worker('preflight')
    assert tree(fx.usb) == before


def test_concurrent_apply(fx):
    fx.worker('run')
    write(fx.base / 'apply.lock/pid', f'{os.getpid()}\n')
    before = fx.package_files()
    assert fx.apply() == 3 and fx.package_files() == before
    write(fx.base / 'apply.lock/pid', '99999999\n')
    assert fx.apply() == 0
    fx.assert_new()


def fake_mv(fx, action):
    real = shutil.which('mv')
    write(fx.base / 'faults/mv', f'''#!/bin/sh
count=$(($(cat "{fx.base}/count" 2>/dev/null || echo 0) + 1))
echo "$count" > "{fx.base}/count"
if [ "$count" = "$FAIL_AT" ]; then {action}; fi
exec {real} "$@"
''')
    return f"{fx.base / 'faults'}:{fx.env['PATH']}"


def each_move(fx, action, check):
    assert 'is ready' in fx.worker('run').stdout
    snapshot = fx.base / 'snapshot'
    fx.usb.rename(snapshot)
    path, step = fake_mv(fx, action), 0
    while True:
        step += 1
        shutil.rmtree(fx.usb, ignore_errors=True)
        shutil.copytree(snapshot, fx.usb)
        (fx.base / 'count').unlink(missing_ok=True)
        before = fx.package_files()
        if fx.apply(PATH=path, FAIL_AT=str(step)) == 0:
            break
        check(step, before)
    fx.assert_new()
    assert step > 15, step


def test_power_cut_at_every_move(fx):
    def check(step, before):
        resumes = 'update_helper' in (fx.usb / 'autorun.sh').read_text()
        assert resumes or not (fx.update / 'new/autorun.sh').exists(), step
        if (fx.update / 'ready').exists():
            assert fx.apply() == 0, step
        fx.assert_new()
    each_move(fx, 'kill -9 "$PPID"; sleep 1; exit 1', check)


def test_manual_copy_after_a_power_cut_at_every_move(fx):
    add_own_tweak(fx)
    copies = {}
    for version in ['2.1.0', '2.0.0', '2.2.0']:
        copy = copies[version] = fx.base / ('copy-' + version)
        shutil.copytree(fx.usb, copy, ignore=shutil.ignore_patterns('user', 'reports', 'installer.conf', 'my tweak'))
        for path in copy.rglob('*'):
            if path.is_file() and path.suffix != '.sh':
                write(path, version + '\n')

    def check(step, before):
        interrupted = fx.base / 'interrupted'
        shutil.rmtree(interrupted, ignore_errors=True)
        fx.usb.rename(interrupted)
        for version, copy in copies.items():
            shutil.rmtree(fx.usb, ignore_errors=True)
            shutil.copytree(interrupted, fx.usb)
            shutil.copytree(copy, fx.usb, dirs_exist_ok=True)
            (fx.base / 'count').write_text('1000')
            fx.apply()
            files = tree(fx.usb)
            changed = {name for name, data in tree(copy).items() if files.get(name) != data}
            moved = any(path.name != 'VERSION' for path in (interrupted / 'update/old').iterdir())
            if version == '2.2.0' and changed == {'autorun.sh'}:
                assert not (interrupted / 'update/new/VERSION').exists(), 'only the last step may still finish'
            elif changed:
                assert not moved and version == '2.1.0', (step, version, changed)
                fx.assert_new()
            assert not (fx.update / 'ready').exists() and not mixed(fx), (step, version)
            assert_own_tweak(fx)
            fx.assert_user_files()
        shutil.rmtree(fx.usb)
        interrupted.rename(fx.usb)

    each_move(fx, 'kill -9 "$PPID"; sleep 1; exit 1', check)


def mixed(fx):
    return (fx.usb / 'VERSION').read_text() == 'updating\n'


def test_failure_at_every_move_restores_the_old_version(fx):
    def check(step, before):
        assert fx.package_files() == before, step
        assert not (fx.update / 'ready').exists() and (fx.update / 'failed').exists(), step
        fx.assert_user_files()
    each_move(fx, 'exit 1', check)


def test_launcher_hooks(fx):
    source = (ROOT / 'usb/autorun.sh').read_text()
    start = source[source.index('# Finish an update'):source.index('\n. "$HERE/lib/defines.sh"')]
    session = fx.base / 'session'
    start = start.replace('/tmp/mzd-installer-session', str(session))
    fx.worker('run')
    new_autorun = '#!/bin/sh\necho "relaunched ${1:-}" >> "$EVENTS"\n'
    write(fx.update / 'new/autorun.sh', new_autorun)
    fx.content['autorun.sh'] = new_autorun
    events = fx.base / 'events'
    driver = fx.base / 'start.sh'
    write(driver, f'#!/bin/sh\nset -u\nHERE={fx.usb}\n{start}\necho continued >> "$EVENTS"\n')

    def launch(script):
        events.unlink(missing_ok=True)
        subprocess.run(['/bin/sh', str(script)], env=dict(fx.env, EVENTS=str(events)), timeout=limit(60), capture_output=True)
        return events.read_text().splitlines()

    session.mkdir()
    assert launch(driver) == ['continued'], 'a replug must not update a running installer'
    session.rmdir()
    interrupt(fx, 'lib')
    snapshot = tree(fx.usb)
    (fx.base / 'count').unlink(missing_ok=True)
    fx.env['PATH'], path = fake_mv(fx, 'exit 1; fi; if [ "$count" -gt 1 ]; then exit 1'), fx.env['PATH']
    fx.env['FAIL_AT'] = '1'
    assert launch(driver) == ['continued'], 'a failed retry must not restart the launcher forever'
    assert (fx.update / 'ready').exists() and mixed(fx) and tree(fx.usb).keys() - {'update/apply.log', 'update/copy.tmp'} == snapshot.keys()
    fx.env['PATH'] = path
    assert launch(driver) == ['relaunched --session'], 'must resume although lib/ is missing'
    fx.assert_new()
    assert launch(driver) == ['continued']


def test_exit_applies(fx, restart):
    source = (ROOT / 'usb/autorun.sh').read_text()
    finish = source[source.index('finish() {'):source.index('\nfail() {')]
    events, state = fx.base / 'events', fx.base / 'state'
    state.mkdir()
    for name in ['reboot', 'sync']:
        write(fx.bins / name, f'#!/bin/sh\n[ {name} = sync ] || echo {name} >> "$EVENTS"\n')
    fx.worker('run')
    new_autorun = '#!/bin/sh\necho relaunched >> "$EVENTS"\n'
    write(fx.update / 'new/autorun.sh', new_autorun)
    shutil.copy(ROOT / 'usb/lib/restart.sh', fx.update / 'new/lib/restart.sh')
    fx.content['autorun.sh'] = new_autorun
    if restart:
        write(state / 'ui-restart', '')
    driver = fx.base / 'finish.sh'
    write(driver, f'''#!/bin/sh
set -u
STATE={state}; HERE={fx.usb}; ACTIVE=0; OPERA_PID=; HTTP_PID=
. {ROOT}/usb/lib/version.sh
checkpoint() {{ :; }}
save_logs() {{ :; }}
mzd_session_release() {{ echo released >> "$EVENTS"; }}
{finish}
trap finish 0
exit "$1"
''')
    env = dict(fx.env, EVENTS=str(events))
    assert subprocess.run(['/bin/sh', str(driver), '1'], env=env, timeout=limit(60)).returncode == 1
    assert (fx.update / 'ready').exists(), 'a crashed launcher leaves the update for the next start'
    events.unlink()
    assert subprocess.run(['/bin/sh', str(driver), '0'], env=env, timeout=limit(60)).returncode == 0
    fx.assert_new()
    assert events.read_text().splitlines() == ['released', 'reboot' if restart else 'relaunched']


def test_exit_after_failed_apply(fx):
    source = (ROOT / 'usb/autorun.sh').read_text()
    finish = source[source.index('finish() {'):source.index('\nfail() {')]
    events, state = fx.base / 'events', fx.base / 'state'
    state.mkdir()
    fx.worker('run')
    write(fx.usb / 'autorun.sh', '#!/bin/sh\necho relaunched >> "$EVENTS"\n')
    driver = fx.base / 'finish.sh'
    write(driver, f'''#!/bin/sh
set -u
STATE={state}; HERE={fx.usb}; ACTIVE=0; OPERA_PID=; HTTP_PID=
. {ROOT}/usb/lib/version.sh
checkpoint() {{ :; }}
save_logs() {{ :; }}
mzd_session_release() {{ :; }}
{finish}
trap finish 0
exit 0
''')

    def leave(**env):
        events.write_text('')
        (fx.base / 'count').unlink(missing_ok=True)
        subprocess.run(['/bin/sh', str(driver)], env=dict(fx.env, EVENTS=str(events), **env), timeout=limit(60))
        return events.read_text().splitlines()

    assert leave(PATH=fake_mv(fx, 'exit 1'), FAIL_AT='3') == ['relaunched'], 'the next start shows the failure'
    assert (fx.update / 'failed').exists()
    assert leave() == [] and not (fx.update / 'failed').exists(), 'shown once'
    fx.worker('run')
    (fx.update / 'new').rename(fx.base / 'new')
    assert leave() == [] and (fx.update / 'ready').exists(), 'an update that cannot start must not reopen the installer'
    (fx.base / 'new').rename(fx.update / 'new')
    interrupt(fx, 'ui')
    before = tree(fx.usb)
    assert leave() == [] and tree(fx.usb) == before, 'Exit must not reopen an update that cannot finish'


def test_background_job(fx):
    write(fx.base / 'network.json', json.dumps({'urls': fx.urls}))
    state = fx.base / 'state'
    state.mkdir()
    env = dict(fx.env, INSTALLER_STATE=str(state), INSTALLER_LOG=str(state))
    result = subprocess.run(['/bin/sh', str(fx.usb / 'installer.sh'), 'settings-info', 'update-installer'],
                            env=env, capture_output=True, text=True, timeout=limit(30))
    assert result.returncode == 0 and 'value.mode=download' in result.stdout and 'setting.source.options=official' in result.stdout, (result.stdout, result.stderr)
    result = subprocess.run(['/bin/sh', str(fx.usb / 'installer.sh'), 'start-run', 'update-installer', 'mode=check'],
                            env=env, capture_output=True, text=True, timeout=limit(30))
    assert result.returncode == 0, result.stderr
    job = state / result.stdout.strip()
    for _ in range(tries(300, 0.1)):
        if (job / 'done').exists():
            break
        subprocess.run(['sleep', '0.1'], check=True)
    assert (job / 'done').read_text() == '0\n' and 'Version 2.2.0 is available' in (job / 'stdout').read_text()


def test_release_signing(fx):
    script = str(ROOT / 'build/release-sign.sh')
    archive, signature = fx.archive, Path(str(fx.archive) + '.sig')

    def sign(private, public):
        env = {k: v for k, v in os.environ.items() if k != 'RELEASE_SIGNING_KEY'}
        if private:
            env['RELEASE_SIGNING_KEY'] = private
        signature.unlink(missing_ok=True)
        return subprocess.run(['/bin/sh', script, str(archive), str(public)], env=env, capture_output=True).returncode

    private, missing = fx.private.read_text(), fx.base / 'missing.pem'
    assert sign(None, missing) == 0 and sign(private, missing) == 0 and not signature.exists()
    assert sign(None, fx.key) == 1
    assert sign(private, fx.key) == 0 and signature.read_bytes() == fx.signature.read_bytes()
    other = subprocess.run([REAL_OPENSSL, 'genrsa', '2048'], check=True, capture_output=True, text=True).stdout
    assert sign(other, fx.key) == 1


def test_release_zip_lists_its_tweaks(fx):
    repo = fx.base / 'repo'
    for name in ['autorun.sh', 'lib/a.sh', 'tweaks/one/run.sh', 'tweaks/two/run.sh']:
        write(repo / 'usb' / name, name)
    git = ['git', '-C', str(repo), '-c', 'user.name=t', '-c', 'user.email=t@example.com']
    for command in [['init', '-q'], ['add', '.'], ['commit', '-qm', 'x']]:
        subprocess.run(git + command, check=True, capture_output=True)
    out = fx.base / 'out.zip'
    subprocess.run(['/bin/sh', str(ROOT / 'build/release-zip.sh'), str(out)], cwd=repo, check=True)
    with zipfile.ZipFile(out) as package:
        assert package.read('lib/release-tweaks.txt') == b'one\ntwo\n' and 'lib/a.sh' in package.namelist()


test_curl_is_the_one_curl_ssl_installs()
test_pure_functions()
cases = [(test_status_and_arguments,), (test_source_choices,), (test_other_repository,), (test_unsigned_repository,), (test_unsigned_applies_only_to_its_own_repository,),
         (test_a_source_cannot_replace_the_official_repository,), (test_missing_signature_keeps_the_downloaded_update,), (test_discard,), (test_discard_does_not_touch_an_unfinished_update,),
         (test_replace_with_older_or_same_version,), (test_check,), (test_check_keeps_a_downloaded_update,), (test_preflight,), (test_download_failures,), (test_download_and_apply,),
         (test_unfinished_apply_keeps_the_only_copy,), (test_failed_apply_is_reported,), (test_exit_after_failed_apply,),
         (test_own_tweaks_are_kept,), (test_without_a_release_list_every_tweak_is_kept,), (test_failed_copy_of_an_own_tweak,),
         (test_interrupted_update_all,), (test_low_space,), (test_cancel_during_download,), (test_status_changes_nothing,),
         (test_manual_copy_after_a_power_cut_at_every_move,), (test_manual_copy_wins,), (test_concurrent_apply,), (test_launcher_hooks,), (test_exit_applies, False),
         (test_exit_applies, True), (test_background_job,),
         (test_power_cut_at_every_move,), (test_failure_at_every_move_restores_the_old_version,)]
if REAL_OPENSSL:
    cases.append((test_release_signing,))
if shutil.which('git') and shutil.which('zip'):
    cases.append((test_release_zip_lists_its_tweaks,))
for test, *args in cases:
    with tempfile.TemporaryDirectory(prefix='cmu-update-') as directory:
        test(Usb(Path(directory).resolve()), *args)
print('UPDATE_INSTALLER_PASSED: ' + ('real' if REAL_OPENSSL else 'simulated') + ' signatures, simulated network, '
      'refusals, staging, apply, interruption at every move, rollback and launcher hooks.')
