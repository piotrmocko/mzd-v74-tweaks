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
    if answer == 'slow':
        time.sleep(int(option('--max-time')) if '--max-time' in args else 60); leave(28, 'Operation timed out')
    line, headers, body, *cut = answer or ['404 Not Found', {}, None]
    status = line.split(' ')[0]
    if cut == ['stall'] and '-I' not in args:
        time.sleep(int(option('--speed-time'))); leave(28, 'Operation too slow')
    data = open(body, 'rb').read() if body and '-I' not in args else b''
    if 'Transfer-Encoding' not in headers:
        headers = dict({'Content-Length': str(len(data))}, **headers)
    open(option('-D'), 'a').write('HTTP/1.1 ' + line + '\\r\\n' + ''.join(k + ': ' + v + '\\r\\n' for k, v in headers.items()) + '\\r\\n')
    location = headers.get('Location', headers.get('location'))
    if not location:
        break
    url = location
if status >= '400':
    leave(22, 'The requested URL returned error: ' + status)
length = int(headers.get('Content-Length', len(data)))
if length > int(option('--max-filesize')):
    leave(63, 'Maximum file size exceeded')
data = data[:-9] if cut else data
open(option('-o'), 'wb').write(data)
leave(0 if length == len(data) else 18, 'transfer closed with bytes remaining to read')
'''
FAKE_UNZIP = '''#!%(python)s
import fnmatch, sys, zipfile
args = sys.argv[1:]
package = zipfile.ZipFile(args[2])
pattern = args[3] if args[3] != '-d' else '*'
package.extractall(args[-1], [name for name in package.namelist() if fnmatch.fnmatchcase(name, pattern)])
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
        self.versions = base / 'versions'
        lookup = self.usb / 'tweaks/update-installer/versions.sh'
        write(lookup, lookup.read_text().replace('/tmp/mzd-update-installer-versions', str(self.versions))
              .replace('UPDATE_LOOKUP_SECONDS=8', 'UPDATE_LOOKUP_SECONDS=3'))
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
        self.releases(repo, [tag])

    def refs(self, repo, branches=(), tags=(), end='0000'):
        lines = [f'0000015a{"e" * 40} HEAD\0multi_ack symref=HEAD:refs/heads/main agent=git/github']
        lines += [f'003d{commit} refs/heads/{name}' for name, commit in branches] + [f'003d{"f" * 40} refs/tags/{tag}' for tag in tags]
        path = self.base / ('refs-' + repo.replace('/', '-'))
        path.write_bytes(('001e# service=git-upload-pack\n' + '\n'.join(lines) + '\n' + end).encode())
        self.urls[f'https://github.com/{repo}.git/info/refs?service=git-upload-pack'] = ['200 OK', {}, str(path)]

    def releases(self, repo, tags, signed=True, body='Notes', indent=None, **fields):
        answer = []
        for tag in tags:
            zip_name = f'mzd-v74-tweaks-{tag}.zip'
            names = [zip_name] + [zip_name + '.sig'] * signed
            answer.append(dict({
                'url': f'https://api.github.com/repos/{repo}/releases/1', 'tag_name': tag, 'name': tag, 'draft': False, 'prerelease': False,
                'published_at': '2026-12-06T10:20:08Z',
                'assets': [{'name': name, 'uploader': {'login': 'x'}, 'browser_download_url': f'https://github.com/{repo}/releases/download/{tag}/{name}'}
                           for name in names],
                'body': body}, **fields))
        path = self.base / ('releases-' + repo.replace('/', '-'))
        path.write_text(json.dumps(answer, indent=indent, separators=None if indent else (',', ':')))
        self.releases_url = f'https://api.github.com/repos/{repo}/releases?per_page=20'
        self.urls[self.releases_url] = ['200 OK', {}, str(path)]
        return answer

    def settings(self):
        lines = self.worker('settings').stdout.splitlines()
        values = {key[len('setting.'):]: value for key, value in (line.split('=', 1) for line in lines)}
        result = {}
        for name, prefix in [('version', 'Release '), ('branch', 'Branch ')]:
            rows = zip(values[name + '.labels'].split('|'), values[name + '.options'].split(' '), values[name + '.parent_options'].split(' '))
            result.update({(owner, prefix + label.split(' (')[0]): option for label, option, owner in rows})
        return result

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
        lines = [line for line in fx.worker('settings').stdout.splitlines() if line.startswith('setting.source.')]
        return {line.split('=', 1)[0].rsplit('.', 1)[1]: line.split('=', 1)[1] for line in lines}

    assert choices() == {'options': 'official', 'labels': 'Official', 'default': 'official', 'when': 'mode:'}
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
    fx.releases(FORK, [])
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


COMMIT = 'c1' * 20


def add_branch(fx, name, commit=COMMIT, version='2.1.0', omit=(), repo=FORK):
    archive = fx.base / (commit + '.zip')
    content = {'VERSION': version + '\n', 'autorun.sh': 'branch\n', 'installer.sh': 'branch\n', 'lib/defines.sh': 'branch\n',
               'ui/app.js': name + '\n', 'tweaks/new/run.sh': 'branch\n', 'tweaks/update-installer/run.sh': 'branch\n'}
    with zipfile.ZipFile(archive, 'w') as package:
        package.writestr(f'mzd-fork-{commit}/README.md', 'not for the USB drive\n')
        for path, text in content.items():
            if path not in omit:
                package.writestr(f'mzd-fork-{commit}/usb/{path}', text)
    fx.urls[f'https://codeload.github.com/{repo}/zip/{commit}'] = ['200 OK', {'Transfer-Encoding': 'chunked'}, str(archive)]


def unsigned_fork(fx):
    add_source(fx, 'fork', f'repository={FORK}\nunsigned=true\nbranches=true\n')


def expire(fx):
    fx.versions.unlink()


def branch_option(fx, name, source='fork'):
    return 'kind=branch', 'branch=' + fx.settings()[source, 'Branch ' + name]


def test_versions_of_each_repository(fx):
    unsigned_fork(fx)
    add_source(fx, 'signed', 'repository=a/b\n')
    branches = [('feat/x', COMMIT), ('bad|name', COMMIT), ('main', 'a' * 40)]
    fx.releases(REPO, ['1.0.0', '2.10.0', '2.9.0', '2.9.0-rc', 'v3.0.0'])
    fx.releases('a/b', ['0.1.0'])
    fx.releases(FORK, ['2.2.0', '2.1.0'])
    fx.refs(FORK, branches, ['9.9.9'])
    versions = fx.settings()
    assert list(versions) == [('*', 'Release Latest release'), ('official', 'Release 2.10.0'), ('official', 'Release 2.9.0'), ('official', 'Release 1.0.0'),
                              ('fork', 'Release 2.2.0'), ('fork', 'Release 2.1.0'), ('signed', 'Release 0.1.0'),
                              ('*', 'Branch Choose a branch'), ('fork', 'Branch main'), ('fork', 'Branch feat/x')], versions
    assert len(set(versions.values())) == len(versions)
    assert 'a/b.git' not in (fx.base / 'requests').read_text() and REPO + '.git' not in (fx.base / 'requests').read_text()
    assert fx.worker('preflight').stdout.count('\n') == 1
    requests = (fx.base / 'requests').read_text()
    assert fx.settings() == versions and (fx.base / 'requests').read_text() == requests, 'a recent answer is reused'
    for refused, reason in [(['source=signed', 'version=' + versions['fork', 'Release 2.2.0']], 'does not belong to the selected source'),
                            (['source=signed', 'kind=branch'], 'Value for kind does not apply here'),
                            (['source=fork', 'branch=' + versions['fork', 'Branch main']], 'Value for branch does not apply here'),
                            (['source=fork', 'kind=branch'], 'Choose a branch first')]:
        assert reason in fx.worker('run', *refused, code=1).stderr, refused
    assert 'no download to delete' in fx.worker('run', 'source=fork', 'kind=branch', 'mode=discard').stdout
    write(fx.usb / 'user/update-installer/settings.conf', 'kind=branch\n')
    assert 'is available' in fx.worker('run', 'mode=check').stdout, 'a saved choice does not reach a repository without branches'
    result = subprocess.run(['/bin/sh', str(fx.usb / 'installer.sh'), 'settings-info', 'update-installer'],
                            env=fx.env, capture_output=True, text=True, timeout=limit(30))
    assert 'setting.kind.when=source:fork\n' in result.stdout and 'labels=Choose a branch|main|feat/x\n' in result.stdout, result.stderr


def test_branches_are_sorted_by_their_last_push(fx):
    unsigned_fork(fx)
    names = ['a-old', 'b-older', 'feat/new', 'main', 'middle']
    fx.releases(FORK, [])
    fx.refs(FORK, [(name, COMMIT) for name in names])
    branches = lambda: [label[7:] for owner, label in fx.settings() if label.startswith('Branch ') and owner == 'fork']
    activity = fx.base / 'activity.json'
    pushed = ['feat/new', 'deleted', 'middle', 'feat/new', 'main']
    activity.write_text(json.dumps([{'id': 1, 'ref': 'refs/heads/' + name, 'actor': {'login': 'x'}} for name in pushed], separators=(',', ':')))
    url = f'https://api.github.com/repos/{FORK}/activity?per_page=100'
    fx.urls[url] = ['200 OK', {}, str(activity)]
    assert branches() == ['main', 'feat/new', 'middle', 'a-old', 'b-older']
    for answer in ['slow', ['403 rate limit exceeded', {}, None], ['200 OK', {'Transfer-Encoding': 'chunked'}, str(activity), 'cut']]:
        expire(fx)
        fx.urls[url] = answer
        assert branches() == ['main', 'a-old', 'b-older', 'feat/new', 'middle'], answer
        assert 'Could not' not in fx.worker('preflight').stdout
    assert f'repos/{REPO}/activity' not in (fx.base / 'requests').read_text(), 'only repositories with branches are asked'


def test_failed_lookup_keeps_the_list(fx, lost):
    unsigned_fork(fx)
    fx.releases(FORK, ['2.1.0'])
    fx.refs(FORK, [('main', COMMIT)])
    add_branch(fx, 'main')
    url = fx.releases_url if lost == 'releases' else f'https://github.com/{FORK}.git/info/refs?service=git-upload-pack'
    answer, versions = fx.urls[url], fx.settings()
    choose = ['source=fork', *branch_option(fx, 'main')]
    fx.versions.write_text(''.join(line.rsplit('\t', 1)[0] + '\t1\n' if '\tloaded\t' in line else line
                                   for line in fx.versions.read_text().splitlines(True)))
    fx.urls[url] = 7
    requests = fx.base / 'requests'
    requests.unlink()
    assert fx.settings() == versions, 'the earlier list survives'
    assert f'Could not refresh the versions of {FORK}.' in fx.worker('preflight').stdout
    requests.unlink()
    assert fx.settings() == versions
    assert url in requests.read_text() and REPO not in requests.read_text(), 'only the failed repository is asked again'
    fx.urls[url] = answer
    fx.settings()
    assert 'Could not' not in fx.worker('preflight').stdout
    fx.urls[url] = 7
    assert 'is ready' in fx.worker('run', *choose).stdout


def test_only_published_releases_are_listed(fx):
    add_source(fx, 'fork', f'repository={FORK}\nunsigned=true\n')
    labels = lambda: fx.worker('settings').stdout.split('setting.version.labels=')[1].split('\n')[0].split('|')[1:]
    quoted = '"tag_name":"7.7.7","prerelease":true,"published_at":"2020-01-01T00:00:00Z" mzd-v74-tweaks-7.7.7.zip | \\ "'
    path = fx.base / 'releases-list'
    for indent in [None, 2]:
        answer = (fx.releases(REPO, ['2.0.0'], signed=False, body=quoted) + fx.releases(REPO, ['2.1.0'], body=quoted, published_at='2026-11-30T23:00:00Z')
                  + fx.releases(REPO, ['3.0.0'], prerelease=True) + fx.releases(REPO, ['4.0.0'], assets=[]) + fx.releases(REPO, ['2.3.0-rc']))
        path.write_text(json.dumps(answer, indent=indent, separators=None if indent else (',', ':')))
        fx.urls[fx.releases_url] = ['200 OK', {}, str(path)]
        fx.releases(FORK, ['1.5.0'], signed=False)
        assert labels() == ['2.1.0 (30 Nov 2026)', '2.0.0 (6 Dec 2026, no signature)', '1.5.0 (6 Dec 2026)'], labels()
        expire(fx)


def test_missing_package_keeps_the_downloaded_update(fx):
    unsigned_fork(fx)
    fx.releases(FORK, ['2.0.0'])
    fx.refs(FORK, [('gone', COMMIT)])
    versions = fx.settings()
    fx.release('2.2.0')
    fx.worker('run')
    staged = tree(fx.update)
    for choose, reason in [(['version=' + versions['fork', 'Release 2.0.0']], 'Version 2.0.0 has no installer package'),
                           (['kind=branch', 'branch=' + versions['fork', 'Branch gone']], 'no longer exists')]:
        assert reason in fx.worker('run', 'source=fork', *choose, 'mode=replace', code=1).stderr
        assert tree(fx.update) == staged, reason


def test_branches_need_their_own_line(fx):
    unsigned_fork(fx)
    fx.releases(FORK, ['2.2.0'])
    fx.refs(FORK, [('main', COMMIT)])
    choose = ['source=fork', *branch_option(fx, 'main')]
    add_branch(fx, 'main')
    for flags in ['unsigned=true', 'unsigned=true\nbranches=false', 'branches=true', 'unsigned=false\nbranches=true']:
        add_source(fx, 'fork', f'repository={FORK}\n{flags}\n')
        versions = fx.settings()
        assert ('fork', 'Release 2.2.0') in versions and ('fork', 'Branch main') not in versions, flags
        fx.worker('run', *choose, code=1)
        assert 'setting.kind.when=source:\n' in fx.worker('settings').stdout, flags
    for flags in ['branches=yes', 'branches=true\nbranches=true']:
        add_source(fx, 'fork', f'repository={FORK}\nunsigned=true\n{flags}\n')
        assert 'setting.source.options=official\n' in fx.worker('settings').stdout, flags
    assert not (fx.update / 'ready').exists() and 'codeload' not in (fx.base / 'requests').read_text()
    add_source(fx, 'fork', f'repository={FORK}\nbranches=true\nunsigned=true\n')
    assert ('fork', 'Branch main') in fx.settings() and 'is ready' in fx.worker('run', *choose).stdout


def test_versions_without_an_answer(fx):
    unsigned_fork(fx)
    latest, branch = ('*', 'Release Latest release'), ('*', 'Branch Choose a branch')
    fx.releases(FORK, [])
    fx.refs(FORK, [('feat/x', COMMIT)], end='')
    fx.releases(REPO, ['2.2.0'])
    fx.urls[fx.releases_url].append('cut')
    assert list(fx.settings()) == [latest, branch], 'an incomplete answer is refused'
    assert f'warning\tCould not load the versions of {FORK}.' in fx.worker('preflight').stdout
    fx.refs(FORK, [('feat/x', COMMIT)])
    assert list(fx.settings()) == [latest, branch, ('fork', 'Branch feat/x')]
    assert f'warning\tCould not load the versions of {REPO}.' in fx.worker('preflight').stdout
    expire(fx)
    fx.urls[fx.releases_url] = 'slow'
    started = time.time()
    assert list(fx.settings()) == [latest, branch, ('fork', 'Branch feat/x')]
    assert time.time() - started < limit(20)
    expire(fx)
    fx.route('192.168.1.0 0.0.0.0 255.255.255.0 U 0 0 0 wlan0')
    (fx.base / 'requests').unlink()
    assert list(fx.settings()) == [latest, branch] and not (fx.base / 'requests').exists()
    fx.route('0.0.0.0 192.168.1.1 0.0.0.0 UG 0 0 0 wlan0')
    fx.curl_state('uninstalled')
    assert list(fx.settings()) == [latest, branch] and not (fx.base / 'requests').exists()


def test_long_version_lists(fx):
    unsigned_fork(fx)
    fx.releases(REPO, [f'1.{n}.0' for n in range(20)])
    sources = {'fork': FORK}

    def listed(counts, padding=''):
        if fx.versions.exists():
            expire(fx)
        for source, count in counts.items():
            repository = sources.setdefault(source, f'a/{source}')
            add_source(fx, source, f'repository={repository}\nunsigned=true\nbranches=true\n')
            fx.releases(repository, [])
            fx.refs(repository, [(f'feat/{n:03}{padding}', COMMIT) for n in range(count - 1)] + [('main', COMMIT)])
        lines = dict(line.split('=', 1) for line in fx.worker('settings').stdout.splitlines())
        owners, labels = lines['setting.branch.parent_options'].split(' '), lines['setting.branch.labels']
        assert len(owners) == len(labels.split('|')) <= 64 and len(labels) <= 4096
        assert labels.split('|')[owners.index('fork')] == 'main'
        left = [line.split(' of ')[1].split(' fit')[0] for line in fx.worker('preflight').stdout.splitlines() if 'Not all' in line]
        return [owners.count(source) for source in counts], sorted(left)

    assert listed({'fork': 46}) == ([46], [])
    assert listed({'fork': 63}) == ([63], [])
    assert listed({'fork': 64}) == ([63], [FORK])
    assert listed({'fork': 40, 'second': 40}) == ([32, 31], [FORK, 'a/second'])
    assert listed({'fork': 20, 'second': 40}) == ([20, 40], [])
    assert listed({'fork': 100, 'second': 3, 'third': 100}) == ([30, 3, 30], [FORK, 'a/third'])
    counts, left = listed({'fork': 100, 'second': 3, 'third': 100}, 'x' * 70)
    assert counts[1] == 3 and min(counts) > 1 and sum(counts) < 63 and left == [FORK, 'a/third']
    labels = fx.worker('settings').stdout.split('setting.version.labels=')[1].split('\n')[0]
    assert labels.startswith('Latest release|1.19.0 (6 Dec 2026)|1.18.0 (6 Dec 2026)|') and labels.count('|') == 10
    assert 'is ready' in fx.worker('run').stdout


def test_older_release(fx):
    fx.releases(REPO, ['2.2.0', '2.0.0'])
    option = 'version=' + fx.settings()['official', 'Release 2.0.0']
    fx.release('2.0.0')
    del fx.urls[fx.latest_url]
    assert 'Version 2.0.0 is not newer' in fx.worker('run', option).stdout and not (fx.update / 'ready').exists()
    result = fx.worker('run', option, 'mode=replace')
    assert 'Version 2.0.0 is ready' in result.stdout and 'does not contain Update MZD Installer' in result.stdout
    assert fx.apply() == 0
    fx.assert_new()
    assert (fx.usb / 'VERSION').read_text() == '2.0.0\n'


def test_older_release_without_a_signature(fx):
    fx.releases(REPO, ['2.0.0'], signed=False)
    option = 'version=' + fx.settings()['official', 'Release 2.0.0']
    fx.release('2.0.0')
    del fx.urls[fx.sig_url]
    before = fx.package_files()
    assert 'has no signature' in fx.worker('run', option, 'mode=replace', code=1).stderr
    assert fx.package_files() == before and not (fx.update / 'ready').exists()


def test_branch(fx):
    unsigned_fork(fx)
    add_own_tweak(fx)
    fx.refs(FORK, [('feat/x', COMMIT)])
    add_branch(fx, 'feat/x')
    choose = ['source=fork', *branch_option(fx, 'feat/x')]
    before = fx.package_files()
    label = f'Branch feat/x ({COMMIT[:7]})'
    assert label + ' is available' in fx.worker('run', *choose, 'mode=check').stdout
    result = fx.worker('run', *choose)
    assert label + ' is ready' in result.stdout and 'does not contain' not in result.stdout and 'kept: my tweak.' in result.stdout
    assert fx.package_files() == before
    result = fx.worker('run', *choose, 'mode=check').stdout
    assert label + ' is already downloaded' in result and 'MZD_EXIT_REQUIRED' not in result
    result = fx.worker('run', *choose).stdout
    assert label + ' is already downloaded' in result and 'MZD_EXIT_REQUIRED mode=discard\n' in result
    assert fx.apply() == 0
    assert (fx.usb / 'ui/app.js').read_text() == 'feat/x\n' and not (fx.usb / 'README.md').exists()
    assert (fx.usb / 'lib/release-tweaks.txt').read_text() == 'new\nupdate-installer\n'
    assert (fx.usb / 'lib/update-source.txt').read_text() == f'{FORK} feat/x {COMMIT}\n'
    assert_own_tweak(fx)
    fx.assert_user_files()


def test_branch_is_new_until_its_commit_is_installed(fx):
    unsigned_fork(fx)
    fx.refs(FORK, [('feat/x', COMMIT)])
    add_branch(fx, 'feat/x')
    choose = ['source=fork', *branch_option(fx, 'feat/x')]
    write(fx.usb / 'lib/update-source.txt', f'{FORK} feat/x {COMMIT}\n')
    assert 'Nothing newer: this USB drive already has Branch feat/x' in fx.worker('run', *choose).stdout and not (fx.update / 'ready').exists()
    assert 'is ready' in fx.worker('run', *choose, 'mode=replace').stdout
    newer = 'd2' * 20
    fx.refs(FORK, [('feat/x', newer)])
    add_branch(fx, 'feat/x', newer)
    expire(fx)
    assert branch_option(fx, 'feat/x') == tuple(choose[1:]), 'the option outlives a new commit'
    assert f'({newer[:7]}) is ready' in fx.worker('run', *choose).stdout


def test_back_from_a_branch_to_a_release(fx):
    write(fx.usb / 'lib/update-source.txt', f'{FORK} feat/x {COMMIT}\n')
    fx.release('2.1.0')
    for mode in ['check', 'download']:
        result = fx.worker('run', 'mode=' + mode).stdout
        assert f'has branch feat/x ({COMMIT[:7]}) of {FORK}, version 2.1.0. Choose Download even if same or older to replace it with version 2.1.0 of {REPO}' in result
    assert 'Version 2.1.0 is ready' in fx.worker('run', 'mode=replace').stdout
    assert fx.apply() == 0 and not (fx.usb / 'lib/update-source.txt').exists()


def test_an_empty_branch_marker_is_no_branch(fx):
    unsigned_fork(fx)
    fx.refs(FORK, [('feat/x', COMMIT)])
    add_branch(fx, 'feat/x')
    assert (fx.usb / 'lib/update-source.txt').read_bytes() == b'', 'a copied package clears the marker'
    assert 'is ready' in fx.worker('run', 'source=fork', *branch_option(fx, 'feat/x')).stdout
    fx.release('2.1.0')
    assert 'Nothing newer in ' + REPO in fx.worker('run').stdout


def test_a_choice_that_left_the_list(fx):
    unsigned_fork(fx)
    fx.refs(FORK, [('feat/x', COMMIT), ('main', COMMIT)])
    choose = ['source=fork', *branch_option(fx, 'feat/x')]
    fx.refs(FORK, [('main', COMMIT)])
    expire(fx)
    fx.settings()
    assert 'The selected branch is no longer listed.' in fx.worker('run', *choose, code=1).stderr


def test_branch_failures(fx):
    unsigned_fork(fx)
    fx.refs(FORK, [('feat/x', COMMIT)])
    choose = ['source=fork', *branch_option(fx, 'feat/x')]
    before = fx.package_files()

    def refused(reason):
        assert reason in fx.worker('run', *choose, code=1).stderr
        assert fx.package_files() == before and not (fx.update / 'ready').exists()

    refused('no longer exists')
    add_branch(fx, 'feat/x', omit=['VERSION'])
    refused('no valid VERSION file')
    add_branch(fx, 'feat/x', omit=['lib/defines.sh'])
    refused('missing lib')
    add_branch(fx, 'feat/x')
    fx.urls[f'https://codeload.github.com/{FORK}/zip/{COMMIT}'].append('cut')
    refused('curl: (18)')
    add_branch(fx, 'feat/x')
    fx.space(163839)
    refused('Not enough free space')
    fx.space(163840)
    assert 'is ready' in fx.worker('run', *choose).stdout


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


def test_official_branches_are_never_offered(fx):
    unsigned_fork(fx)
    fx.refs(FORK, [('main', COMMIT)])
    choose = ['source=fork', *branch_option(fx, 'main')]
    for repository in [REPO, 'PiotrMocko/MZD-V74-Tweaks', REPO + '.git']:
        fx.refs(repository, [('main', COMMIT)])
        add_branch(fx, 'main', repo=repository)
    for repository in [REPO, 'PiotrMocko/MZD-V74-Tweaks', REPO + '.git']:
        add_source(fx, 'fork', f'repository={repository}\nunsigned=true\nbranches=true\n')
        assert list(fx.settings()) == [('*', 'Release Latest release'), ('official', 'Release 2.2.0'), ('*', 'Branch Choose a branch')], repository
        for source in ['source=fork', 'source=official']:
            fx.worker('run', source, *choose[1:], code=1)
    assert 'codeload' not in (fx.base / 'requests').read_text()
    assert not (fx.update / 'ready').exists()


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
    result = fx.worker('run').stdout
    assert 'kept: curl-ssl dropped update-installer.' in result and 'does not contain' not in result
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
    fx.urls[fx.cdn + '/zip?sig=a%2Bb&x=1'].append('stall')
    write(fx.base / 'network.json', json.dumps({'urls': fx.urls}))
    before = fx.package_files()
    progress = fx.base / 'progress'
    process = subprocess.Popen(['/bin/sh', str(fx.usb / 'tweaks/update-installer/run.sh'), 'run'],
                               env=dict(fx.env, UPDATE_STALL_SECONDS='3000', MZD_PROGRESS_FILE=str(progress)), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    requests = fx.base / 'requests'
    for _ in range(tries(300, 0.1)):
        if requests.exists() and requests.read_text().count('/zip?') == 2:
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
         (test_a_source_cannot_replace_the_official_repository,), (test_official_branches_are_never_offered,),
         (test_versions_of_each_repository,), (test_branches_are_sorted_by_their_last_push,), (test_failed_lookup_keeps_the_list, 'releases'), (test_failed_lookup_keeps_the_list, 'branches'),
    (test_only_published_releases_are_listed,), (test_missing_package_keeps_the_downloaded_update,), (test_branches_need_their_own_line,), (test_versions_without_an_answer,), (test_long_version_lists,), (test_older_release,),
         (test_older_release_without_a_signature,), (test_branch,), (test_branch_is_new_until_its_commit_is_installed,), (test_back_from_a_branch_to_a_release,), (test_an_empty_branch_marker_is_no_branch,), (test_a_choice_that_left_the_list,), (test_branch_failures,),
         (test_missing_signature_keeps_the_downloaded_update,), (test_discard,), (test_discard_does_not_touch_an_unfinished_update,),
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
