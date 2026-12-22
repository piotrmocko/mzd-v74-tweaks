"""Disable Services: real package on synthetic CMU files with the real service names."""
from pathlib import Path
import hashlib
import os
import re
import shlex
import shutil
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[2]
SHELL = 'C:/Program Files/Git/bin/bash.exe' if os.name == 'nt' else '/bin/sh'
ID = 'disable-services'
TWEAK = ROOT / 'usb/tweaks' / ID
SM_MD5 = '74d9fc389b74fb01d0cfc2615a82c782'
WCP_MD5 = '030e918f5d6edcd62d196ee37b86fe99'
JS_MD5 = '383d7e688256e09b825ced9e3eb69ee9'


def bp(p):
    s = Path(p).resolve().as_posix()
    return '/' + s[0].lower() + s[2:] if len(s) > 1 and s[1] == ':' else s


def write(p, s):
    p.parent.mkdir(parents=True, exist_ok=True)
    if p.is_symlink():
        p.unlink()
    p.write_text(s, encoding='utf-8', newline='\n')
    p.chmod(0o755)


def md5(b):
    return hashlib.md5(b).hexdigest()


# T2: the assets are byte-exact one-line replacements; pinned to catch any normalisation.
for name, digest in {
    'assets/sm.conf.patch': '4a666c59e2c876956c122e582ffedf8cef072bc95e6862ccfb9cd5768c043646',
    'assets/sm_WCP.conf.patch': '9850fbdada35e90ae270583eebdf5e5b6643e4d0c46da10d6bcd13ccc89487a0',
    'assets/systemApp.js.patch': '8706b68bc9cc412ab78da041562e868fb06ddd87cb51d7eb978f5a376c578035',
}.items():
    assert hashlib.sha256((TWEAK / name).read_bytes()).hexdigest() == digest, name


def hunks(text):
    result = []
    for line in text.splitlines(keepends=True)[2:]:
        if line.startswith('@@ '):
            match = re.match(r'@@ -(\d+),(\d+) \+(\d+),(\d+) @@ ?(.*)\n$', line)
            assert match, line
            result.append((match.group(5), [], match.groups()[:4]))
        else:
            assert line[:1] in ' -+', line
            result[-1][1].append(line)
    return result


def own_hunks(text):
    result = hunks(text)
    for tag, body, (a, b, c, d) in result:
        assert a == c and b == d and int(b) == len(body) - sum(line[0] == '+' for line in body), (tag, a, b)
    return [(tag, body) for tag, body, _ in result]


TAGS = ['aha', 'aha', 'pandora', 'stitcher', 'pandora', 'offboard', 'stitcher', 'aha']
SM_PATCH = (TWEAK / 'assets/sm.conf.patch').read_text(encoding='utf-8')
WCP_PATCH = (TWEAK / 'assets/sm_WCP.conf.patch').read_text(encoding='utf-8')
JS_PATCH = (TWEAK / 'assets/systemApp.js.patch').read_text(encoding='utf-8')
for text in [SM_PATCH, WCP_PATCH, JS_PATCH]:
    assert text.startswith('--- target.data\n+++ target.data\n') and '\r' not in text
SM_HUNKS = own_hunks(SM_PATCH)
assert [tag for tag, _ in SM_HUNKS] == TAGS
assert [body for _, body in SM_HUNKS] == [body for _, body in own_hunks(WCP_PATCH)], 'WCP bodies differ'
assert [h for h in WCP_PATCH.splitlines() if h.startswith('@@')] != [h for h in SM_PATCH.splitlines() if h.startswith('@@')]
for tag, body in SM_HUNKS:
    kinds = ''.join(line[0] for line in body)
    lead = len(kinds) - len(kinds.lstrip(' ')); trail = len(kinds) - len(kinds.rstrip(' '))
    assert lead == trail >= 1 and kinds.count('-') == kinds.count('+') >= 1, (tag, kinds)
    for i, line in enumerate(body):
        if line[0] == '-':
            assert body[i + 1][0] == '+', (tag, line)
            new = body[i + 1][1:]
            assert new in [line[1:].replace(' autorun="yes" ', ' autorun="no" ', 1),
                           line[1:].replace('value="blm_ira_aha"', 'value="stage_ir"', 1)] and new != line[1:], (tag, line)
JS_HUNKS = own_hunks(JS_PATCH)
assert len(JS_HUNKS) == 1 and JS_HUNKS[0][0] == ''
JS_MINUS = [line[1:] for line in JS_HUNKS[0][1] if line[0] == '-']
JS_PLUS = [line[1:] for line in JS_HUNKS[0][1] if line[0] == '+']
assert len(JS_MINUS) == len(JS_PLUS) == 1 and '(aharadio|pandora|stitcher)' in JS_PLUS[0]
assert JS_PLUS[0].startswith(JS_MINUS[0][:-2]) and JS_PLUS[0] != JS_MINUS[0]


def old_lines(body):
    return ''.join(line[1:] for line in body if line[0] in ' -')


def stub(name, deps=(), autorun='yes'):
    return (f'        <service type="process" name="{name}" path="/fixture/{name}" autorun="{autorun}" reset_board="no" retry_count="0" args="">\n'
            + ''.join(f'            <dependency type="service" value="{d}"/>\n' for d in deps) + '        </service>\n')


IR_DEPS = {'irs_server': [], 'irsstitcher_server': [], 'blm_ira_pandora': ['irs_server', 'bds', 'audio_manager'],
           'offboard_service': [], 'blm_ira_stitcher': ['irsstitcher_server', 'bds', 'audio_manager'],
           'blm_ira_aha': ['offboard_service', 'bds', 'audio_manager']}


def sm_fixture(variant):
    # Every anchor line of the master asset in order, completed to well-formed XML, with the
    # neighbours' contexts (tplink-rtl8811au: start_wifi and jciUSBMGR; lvds-handshake-fix: system_mazda_my14).
    text = '<?xml version="1.0" encoding="UTF-8" ?>\n<sm_config>\n    <!--  All timeouts are in msec -->\n    <services>\n'
    for name in ['stage_3', 'bds', 'audio_manager', 'jciCARPLAY', 'stage_usb', 'usb_drivers', 'aap_service', 'system_mazda_my14']:
        text += stub(name)
    text += stub('stage_ir', ['bds', 'audio_manager'])
    neighbour = (ROOT / 'usb/tweaks/tplink-rtl8811au/assets' / ('sm_WCP.conf.patch' if variant == 'WCP' else 'sm.conf.patch')).read_text(encoding='utf-8')
    text += '        <service type="process" name="start_wifi" path="/fixture/start_wifi" autorun="yes" args="">\n'
    text += old_lines(hunks(neighbour)[0][1])
    text += '        <!-- %s variant -->\n' % variant
    text += old_lines(SM_HUNKS[0][1]) + '        \n' + old_lines(SM_HUNKS[1][1])
    # A disabled copy inside a multi-line comment must be ignored by the validator. Without the
    # blank context line the hunk cannot match it (BusyBox patch takes the first match, GNU the nearest).
    text += '        <!-- Disabled for release\n' + old_lines(SM_HUNKS[7][1][1:]) + '        </service>\n      -->\n'
    for tag, body in SM_HUNKS[2:]:
        start = [line for line in body if line[0] == '-'][0]
        name = re.search(r' name="([^"]+)"', start).group(1)
        text += old_lines(body) + ''.join(f'            <dependency type="service" value="{d}"/>\n' for d in IR_DEPS[name]) + '        </service>\n'
    return text + '    </services>\n</sm_config>\n'


STOCK_SM = sm_fixture('standard')
STOCK_WCP = sm_fixture('WCP')
STOCK_JS = ('var rows = [\n'
            "        { appData : { appName : 'aharadio',       isVisible : false }, text1Id : 'AhaRadio' },\n"
            "        { appData : { appName : 'pandora',        isVisible : false }, text1Id : 'Pandora' },\n"
            "        { appData : { appName : 'stitcher',       isVisible : true }, text1Id : 'StitcherItem' }\n"
            '];\n' + old_lines(JS_HUNKS[0][1]) + '    }\n')
# T6(j): the stock duplicates that a whole-file anchor count would trip on.
assert STOCK_SM.count('value="blm_ira_aha"/> <!-- start after IR stage -->\n') == 2
assert STOCK_SM.count('            <dependency type="service" value="stage_ir"/>\n') == 7  # each live IR service and the comment


def model_sm(text, aha, pandora, stitcher):
    # Independent model: edits by service name.
    off = set()
    if aha: off.add('blm_ira_aha')
    if pandora: off |= {'irs_server', 'blm_ira_pandora'}
    if stitcher: off |= {'irsstitcher_server', 'blm_ira_stitcher'}
    if aha and stitcher: off.add('offboard_service')
    out = []; current = None; comment = False
    for line in text.splitlines(keepends=True):
        if '<!--' in line and '-->' not in line: comment = True
        live = not comment
        if '-->' in line and comment and '<!--' not in line: comment = False
        match = re.search(r'<service [^>]*name="([^"]+)"', line)
        if match and live: current = match.group(1)
        if live and match and current in off:
            line = line.replace(' autorun="yes" ', ' autorun="no" ', 1)
        if live and aha and current in ('stage_wifi', 'stage_vr', 'stage_gap2'):
            line = line.replace('value="blm_ira_aha"', 'value="stage_ir"')
        out.append(line)
        if '</service>' in line: current = None
    return ''.join(out)


def model_js(aha, pandora, stitcher):
    names = '|'.join(n for n, on in [('aharadio', aha), ('pandora', pandora), ('stitcher', stitcher)] if on)
    return STOCK_JS.replace(JS_MINUS[0], JS_PLUS[0].replace('aharadio|pandora|stitcher', names), 1)


SELECTIONS = [(1, 0, 0), (0, 1, 0), (0, 0, 1), (1, 1, 0), (1, 0, 1), (0, 1, 1), (1, 1, 1)]


def args(sel):
    return ['disable_%s=%s' % (n, 'true' if v else 'false') for n, v in zip(['aha', 'pandora', 'stitcher'], sel)]


checks = 0
with tempfile.TemporaryDirectory(prefix='cmu-disable-services-') as temporary:
    base = Path(temporary)
    usb = base / 'usb'; internal = base / 'internal'; persist = base / 'persist'
    bins = base / 'bin'; mounts = base / 'mounts'; version = base / 'version'
    gpio = base / 'watchdog'; lock = base / 'packages.lock'; devices = base / 'usb-devices'
    for d in [usb, internal, persist, bins, devices, base / 'locks']:
        d.mkdir()
    store = persist / 'mzd-tweaks/installed'
    sm = internal / 'sm.conf'; wcp = internal / 'sm_WCP.conf'; js = internal / 'systemApp.js'
    targets = [sm, wcp, js]

    def stock():
        write(sm, STOCK_SM); write(wcp, STOCK_WCP); write(js, STOCK_JS)
        for t in targets:
            for suffix in ['.org', '.orig']:
                if t.with_name(t.name + suffix).exists(): t.with_name(t.name + suffix).unlink()
    stock()

    shutil.copytree(ROOT / 'usb/lib', usb / 'lib')
    write(usb / 'installer.sh', (ROOT / 'usb/installer.sh').read_text().replace('#!/bin/sh\n', '#!/bin/sh\nPATH=' + shlex.quote(bp(bins) + ':/usr/bin:/bin') + '\nexport PATH\n', 1))
    for p in (usb / 'lib').glob('*.sh'):
        s = p.read_text().replace('/tmp/mnt/data_persist', bp(persist)).replace('/proc/mounts', bp(mounts)).replace('/jci/version.ini', bp(version))
        s = s.replace('MZD_SHIM_ROOT=/', 'MZD_SHIM_ROOT=' + shlex.quote(bp(internal)))
        s = s.replace('/tmp/mzd-packages.lock', bp(lock))
        s = s.replace('/sys/class/gpio/Watchdog\\ Disable/value', shlex.quote(bp(gpio)))
        s = s.replace('LOCK="/tmp/mzd-$LOCK_GROUP-tweak.lock"', 'LOCK="' + bp(base / 'locks') + '/$LOCK_GROUP.lock"')
        write(p, s)

    def firmware(ver='74.00.324', patch='A', flavor='cmu150_EU'):
        write(version, f'JCI_SW_VER="MAZ_CMU-150_{ver}"\nJCI_SW_VER_PATCH="{patch}"\nJCI_SW_FLAVOR="{flavor}"\n')
    firmware(); write(gpio, '0\n')
    write(mounts, f'/dev/root {bp(internal)} relfs ro 0 0\n/dev/data {bp(persist)} relfs rw 0 0\n/dev/usb {bp(usb)} vfat rw 0 0\n')
    if os.environ.get('CMU_TEST_BUSYBOX'):
        busybox = shutil.which('busybox')
        assert busybox, 'BusyBox requested but missing.'
        for name in ['awk', 'patch', 'diff', 'cp', 'cmp', 'md5sum', 'cut', 'readlink', 'dirname',
                     'mktemp', 'mkdir', 'rm', 'cat', 'grep', 'od', 'dd', 'tail']:
            os.symlink(busybox, bins / name)
    write(bins / 'sync', '#!/bin/sh\nexit 0\n')
    write(bins / 'df', '#!/bin/sh\nprintf "Filesystem 1024-blocks Used Available Capacity Mounted\\nfixture 1000000 1 900000 1%% internal\\n"\n')
    write(bins / 'mount', '#!/bin/sh\nexit 0\n')
    for name in ['insmod', 'rmmod', 'modprobe', 'reboot']:
        write(bins / name, '#!/bin/sh\nexit 90\n')
    # The firmware's xmllint, as a real well-formedness check (Python outside the scripts' PATH).
    xml_fail = base / 'xmllint-fails'
    write(bins / 'xmllint', '#!/bin/sh\n[ "$1" = --noout ] && [ "$#" = 2 ] || exit 2\n[ ! -e ' + shlex.quote(bp(xml_fail)) + ' ] || exit 1\n'
          'exec ' + shlex.quote(bp(sys.executable)) + ' -I -c "import sys, xml.parsers.expat as e; e.ParserCreate().ParseFile(open(sys.argv[1], \'rb\'))" "$2" 2>/dev/null\n')
    # A failed rename of sm_WCP.conf simulates a power cut between the two SM writes.
    mv_fail = base / 'mv-fails'
    write(bins / 'mv', '#!/bin/sh\nfor arg do last=$arg; done\ncase "$last" in ' + shlex.quote(bp(wcp)) + ') [ ! -e ' + shlex.quote(bp(mv_fail)) + ' ] || exit 1 ;; esac\nexec /bin/mv "$@"\n')
    env = dict(os.environ, PATH=bp(bins) + ':/usr/bin:/bin')

    replacements = {'/jci/sm/sm_WCP.conf': bp(wcp), '/jci/sm/sm.conf': bp(sm), '/jci/gui/apps/system/js/systemApp.js': bp(js),
                    SM_MD5: md5(STOCK_SM.encode()), WCP_MD5: md5(STOCK_WCP.encode()), JS_MD5: md5(STOCK_JS.encode()),
                    '/tmp/mnt/data_persist': bp(persist)}

    def install_tweak(tid, extra=()):
        folder = usb / 'tweaks' / tid
        shutil.copytree(ROOT / 'usb/tweaks' / tid, folder)
        for name in ['manifest.conf', 'components.tsv']:
            text = (folder / name).read_text()
            for old, new in list(replacements.items()) + list(extra):
                text = text.replace(old, new)
            write(folder / name, text)
        return folder
    folder = install_tweak(ID)
    assert bp(js) in (folder / 'components.tsv').read_text() and JS_MD5 not in (folder / 'components.tsv').read_text()

    def call(argv, code=0):
        global checks
        command = 'exec /bin/sh ' + ' '.join(shlex.quote(a) for a in [bp(usb / 'installer.sh'), *argv])
        r = subprocess.run([SHELL, '-c', command], env=env, capture_output=True, text=True, timeout=300)
        assert (r.returncode != 0 if code is None else r.returncode == code), (argv, r.returncode, r.stdout, r.stderr)
        checks += 1
        return r

    def deep(worker, settings, state):
        global checks
        cfg = dict(env, MZD_WORKER_DIRECT='1', MZD_SETTINGS_FILE=bp(settings))
        before = {p.relative_to(base).as_posix(): md5(p.read_bytes()) for p in base.rglob('*') if p.is_file()}
        r = subprocess.run([SHELL, '-c', 'exec /bin/sh ' + shlex.quote(bp(worker)) + ' status'], env=cfg, capture_output=True, text=True, timeout=120)
        assert r.returncode == 0 and r.stdout == state + '\n', (r.returncode, r.stdout, r.stderr)
        assert before == {p.relative_to(base).as_posix(): md5(p.read_bytes()) for p in base.rglob('*') if p.is_file()}, 'Status wrote a file'
        checks += 1
        return r

    def selection_file(sel):
        path = base / 'settings.conf'
        write(path, ''.join(a + '\n' for a in args(sel)))
        return path

    def files():
        return [t.read_text() for t in targets]

    def is_stock():
        global checks
        assert files() == [STOCK_SM, STOCK_WCP, STOCK_JS]
        assert not any(t.with_name(t.name + '.org').exists() for t in targets)
        checks += 1

    def state(tid=ID):
        return call(['statuses', tid]).stdout

    saved = store / ID / 'package'
    saved_worker = saved / 'tweaks' / ID / 'run.sh'

    # T1: manifest, settings and components.
    call(['manifest', ID])
    info = call(['settings-info', ID]).stdout
    assert 'value.disable_aha=false' in info and 'value.disable_pandora=false' in info and 'value.disable_stitcher=true' in info
    assert info.index('disable_aha') < info.index('disable_pandora') < info.index('disable_stitcher')
    rows = [line.split('\t') for line in (TWEAK / 'components.tsv').read_text().splitlines() if not line.startswith('#')]
    assert [(r[0], r[1], r[4]) for r in rows] == [('patch', '/jci/sm/sm.conf', SM_MD5), ('patch', '/jci/sm/sm_WCP.conf', WCP_MD5),
                                                    ('patch', '/jci/gui/apps/system/js/systemApp.js', JS_MD5)]
    manifest = (TWEAK / 'manifest.conf').read_text()
    assert 'target=/jci/sm/sm.conf\n' in manifest and f'oem_backup_md5={SM_MD5}\n' in manifest and 'lock_group=sm-config\n' in manifest
    assert 'uninstalled' in state()
    deep(folder / 'run.sh', selection_file((0, 0, 1)), 'uninstalled')

    # T3: every selection installs the model edit, keeps a stock .org and uninstalls byte-exactly.
    for sel in SELECTIONS:
        call(['action', ID, 'install', *args(sel)])
        assert files() == [model_sm(STOCK_SM, *sel), model_sm(STOCK_WCP, *sel), model_js(*sel)], sel
        for t, original in zip(targets, [STOCK_SM, STOCK_WCP, STOCK_JS]):
            assert t.with_name(t.name + '.org').read_text() == original
        offboard_off = 'name="offboard_service" path="/jci/offboard/obs_svc" autorun="no"' in sm.read_text()
        assert offboard_off == (sel[0] == 1 and sel[2] == 1), sel
        assert f'{ID}\tinstalled\t' in state()
        deep(saved_worker, saved / 'settings.conf', 'installed')
        call(['action', ID, 'uninstall'])
        is_stock(); assert not (store / ID).exists() and f'{ID}\tuninstalled\t' in state()

    # T4: the empty selection is refused before any write.
    r = call(['action', ID, 'install', *args((0, 0, 0))], None)
    assert 'Select at least one service to disable.' in r.stdout + r.stderr
    is_stock(); assert not (store / ID).exists()
    r = deep(folder / 'run.sh', selection_file((0, 0, 0)), 'unavailable'); assert 'No service is selected.' in r.stderr

    # T5: the detail view without settings; only the first block.
    r = call(['preflight-info', ID]); assert r.stdout.startswith('info\tYour choice is fixed') and 'block' not in r.stdout
    for ver, flavor, shown in [('74.00.324', 'cmu150_JP', '74.00.324A JP'), ('74.00.331', 'cmu150_EU', '74.00.331A EU'),
                               ('74.00.333', 'cmu150_NA', '74.00.333A NA')]:
        firmware(ver, 'A', flavor); write(sm, STOCK_SM.replace('<!-- standard variant -->', '<!-- JP -->'))
        r = call(['preflight-info', ID], 1)
        assert r.stdout == f'block\tThis firmware ({shown}) has not been verified for this tweak. Nothing was changed.\n', r.stdout
    stock(); version.unlink()
    r = call(['preflight-info', ID], 1); assert 'This firmware (unknown)' in r.stdout
    for ver, flavor in [('74.00.324', 'cmu150_NA'), ('74.00.333', 'cmu150_ADR'), ('74.00.324', 'cmu150_EU')]:
        firmware(ver, 'A', flavor); call(['preflight-info', ID])

    # T6(a) a foreign edit without .org, (d) a missing file: blocked, nothing written.
    foreign = STOCK_SM.replace('<!-- standard variant -->', '<!-- foreign edit -->')
    write(sm, foreign); write(internal / 'sm.conf.orig', STOCK_SM)
    r = call(['preflight-info', ID], 1)
    assert r.stdout.startswith('block\t' + bp(sm) + ' was changed by another tool.') and 'sm.conf.orig was found' in r.stdout
    r = call(['action', ID, 'install'], None); assert sm.read_text() == foreign
    stock(); wcp.unlink()
    r = call(['preflight-info', ID], 1); assert r.stdout == f'block\tA required system file is missing: {bp(wcp)}.\n'
    stock()
    r = call(['preflight-info', ID]); assert 'warning' not in r.stdout
    def preflight(sel):
        global checks
        cfg = dict(env, MZD_WORKER_DIRECT='1', MZD_SETTINGS_FILE=bp(selection_file(sel)))
        r = subprocess.run([SHELL, '-c', 'exec /bin/sh ' + shlex.quote(bp(folder / 'run.sh')) + ' preflight'], env=cfg, capture_output=True, text=True, timeout=60)
        checks += 1
        return r
    r = preflight((0, 1, 0)); assert r.returncode == 0 and r.stdout.startswith('info\t'), r.stdout
    r = preflight((1, 0, 1)); assert r.returncode == 0 and r.stdout.startswith('info\t'), r.stdout
    r = preflight((0, 0, 0)); assert r.returncode == 1 and r.stdout == 'block\tSelect at least one service to disable.\n', r.stdout

    # T6 validator refusals on foreign states that have a verified .org (deep status, then one install).
    def foreign_state(target, text, original, sel, reason):
        write(target, text); write(target.with_name(target.name + '.org'), original)
        r = deep(folder / 'run.sh', selection_file(sel), 'unavailable')
        assert reason in r.stderr, (reason, r.stderr)
        return r
    radio = STOCK_SM.replace('    </services>', stub('foreign_radio', ['blm_ira_aha']) + '    </services>')
    aha_line = [line for line in STOCK_SM.splitlines(keepends=True) if 'name="blm_ira_aha"' in line][1]
    cases = [
        # (b) a foreign edit of only the Aha start line (that state itself stalls stage_wifi).
        (sm, STOCK_SM.replace(aha_line, aha_line.replace('"yes"', '"no"', 1)), STOCK_SM, (1, 0, 0), 'stage_wifi would wait for the disabled service blm_ira_aha'),
        # (b') only the re-points, without the Aha start line.
        (sm, STOCK_SM.replace('value="blm_ira_aha"/>\n', 'value="stage_ir"/>\n'), STOCK_SM, (1, 0, 0), 'Unknown or partial edit'),
        # (c) a foreign Pandora edit while only Aha is chosen.
        (sm, model_sm(STOCK_SM, 0, 1, 0), STOCK_SM, (1, 0, 0), 'Unknown or partial edit'),
        # (l) a foreign offboard_service edit while Stitcher is chosen.
        (sm, STOCK_SM.replace('name="offboard_service" path="/jci/offboard/obs_svc" autorun="yes"', 'name="offboard_service" path="/jci/offboard/obs_svc" autorun="no"'),
         STOCK_SM, (0, 0, 1), 'blm_ira_aha would wait for the disabled service offboard_service'),
        # (e) a running foreign service that depends on Aha.
        (sm, radio, STOCK_SM, (1, 0, 0),
         'foreign_radio would wait for the disabled service blm_ira_aha'),
        # (f) "--" inside a comment.
        (wcp, STOCK_WCP.replace('<!-- WCP variant -->', '<!-- WCP -- variant -->'), STOCK_WCP, (0, 0, 1), 'Invalid comment or file ending'),
        # (g) a duplicate service, compared case-insensitively.
        (sm, STOCK_SM.replace('    </services>', stub('BLM_IRA_AHA') + '    </services>'), STOCK_SM, (0, 0, 1), 'Missing or duplicate service blm_ira_aha'),
        # a dependency on a missing service, and an invalid autorun value.
        (sm, STOCK_SM.replace('    </services>', stub('extra', ['nowhere']) + '    </services>'), STOCK_SM, (0, 0, 1), 'missing service nowhere'),
        (sm, STOCK_SM.replace('    </services>', stub('extra', (), 'maybe') + '    </services>'), STOCK_SM, (0, 0, 1), 'Invalid autorun'),
        # (i) another filter list in systemApp.js.
        (js, model_js(1, 0, 0), STOCK_JS, (0, 0, 1), 'Unknown edit of the Entertainment list'),
    ]
    for target, text, original, sel, reason in cases:
        foreign_state(target, text, original, sel, reason); stock()
    # (h) xmllint rejects the file.
    write(xml_fail, '1\n'); r = deep(folder / 'run.sh', selection_file((0, 0, 1)), 'unavailable'); xml_fail.unlink()
    assert 'not well-formed XML' in r.stderr
    write(sm, radio); write(internal / 'sm.conf.org', STOCK_SM)
    r = call(['action', ID, 'install', *args((1, 0, 0))], None)
    assert 'would wait for the disabled service blm_ira_aha' in r.stderr and sm.read_text() == radio and not (store / ID).exists(), (r.stdout, r.stderr)
    stock()

    # T6(k): settings say Aha only, the bytes say Aha+Stitcher+offboard: uninstall must refuse.
    call(['action', ID, 'install', *args((1, 0, 0))])
    write(sm, model_sm(STOCK_SM, 1, 0, 1))
    r = call(['action', ID, 'uninstall'], None)
    assert sm.read_text() == model_sm(STOCK_SM, 1, 0, 1) and (store / ID).exists()
    write(sm, model_sm(STOCK_SM, 1, 0, 0))
    call(['action', ID, 'uninstall']); is_stock()

    # T9: reflash and Restore hooks.
    call(['action', ID, 'install', *args((1, 1, 1))])
    for t, original in zip(targets, [STOCK_SM, STOCK_WCP, STOCK_JS]):
        write(t, original)
    r = call(['system-check']); assert 'mode\tpost_reflash' in r.stdout, r.stdout
    for t in targets:
        t.with_name(t.name + '.org').unlink()
    shutil.rmtree(store / ID)
    call(['action', ID, 'install', *args((0, 1, 1))])
    archive = base / 'reset-archive'; archive.mkdir()
    system = base / 'reset-system'; system.mkdir(); write(system / 'mounts', ''); write(system / 'locks', '')
    reset_script = base / 'reset-hook.sh'
    write(reset_script, f'''ROOT={shlex.quote(bp(saved))}
HERE={shlex.quote(bp(saved / 'tweaks' / ID))}
MZD_SETTINGS_FILE={shlex.quote(bp(saved / 'settings.conf'))}
ACTION=run
MZD_RESET_DIR={shlex.quote(bp(archive))}
MZD_SYSTEM={shlex.quote(bp(system))}
. "$ROOT/lib/bundle.sh"
mzd_bundle_reset_main "$1"
''')

    def reset(phase, code=0):
        global checks
        r = subprocess.run([SHELL, bp(reset_script), phase], env=env, capture_output=True, text=True, timeout=60)
        assert r.returncode == code, (phase, r.returncode, r.stdout, r.stderr)
        checks += 1
    reset('check'); reset('prepare')
    for t in targets[:2]:
        shutil.copyfile(t.with_name(t.name + '.org'), t)
    reset('finish', 1)
    shutil.copyfile(js.with_name(js.name + '.org'), js)
    reset('finish')
    for t in targets:
        t.with_name(t.name + '.org').unlink()
    shutil.rmtree(store / ID); is_stock()

    # T10: a failed second write rolls back; a hand-made mixed state is broken and Uninstall repairs it.
    write(mv_fail, '1\n')
    call(['action', ID, 'install', *args((1, 0, 1))], None)
    mv_fail.unlink()
    assert files() == [STOCK_SM, STOCK_WCP, STOCK_JS], [f == g for f, g in zip(files(), [STOCK_SM, STOCK_WCP, STOCK_JS])]
    # The controller keeps the failed receipt; the saved uninstaller clears it.
    assert 'state=failed' in (store / ID / 'state.conf').read_text()
    call(['action', ID, 'uninstall']); is_stock(); assert not (store / ID).exists()
    call(['action', ID, 'install', *args((1, 0, 1))])
    write(wcp, STOCK_WCP)
    r = deep(saved_worker, saved / 'settings.conf', 'broken'); assert 'Partial component installation' in r.stderr
    call(['action', ID, 'uninstall']); is_stock()

    # T7: real neighbour packages on the same files, both install and both uninstall orders.
    cfg80211 = internal / 'cfg80211.ko'; write(cfg80211, 'synthetic cfg80211 module\n')
    tplink = install_tweak('tplink-rtl8811au', [
        ('/lib/modules/3.0.35/kernel/net/wireless/cfg80211.ko', bp(cfg80211)),
        ('7fc7fe6f63774b82465318ee86fd6542', md5(cfg80211.read_bytes()))])
    for source in [tplink / 'diagnostics.sh', tplink / 'assets/load-wlan1.sh']:
        write(source, source.read_text().replace('/data_persist/log', bp(base)))
    worker = (tplink / 'run.sh').read_text()
    write(tplink / 'run.sh', worker.replace('MANUAL_DIR=/tmp/mnt/data_persist/wl\n', 'MANUAL_DIR=' + shlex.quote(bp(base / 'manual-wl')) + '\n')
          .replace('USB_DEVICES=/sys/bus/usb/devices\n', 'USB_DEVICES=' + shlex.quote(bp(devices)) + '\n'))
    natives = {}
    for path, digest in [('/jci/system/svcjciblmsystem.so', '99e69bc2ce43e73be2f6001d9eec6a83'),
                         ('/jci/lib/libjcilvds_client.so', '3e8fbfa2870ce3f54ff26cb2934ba0b6'),
                         ('/jci/lvds/lvds_service', '1d3e74362d4a97814a9f0fb316ff583f')]:
        local = internal / Path(path).name; write(local, 'synthetic ' + path + '\n')
        natives[path] = bp(local); natives[digest] = md5(local.read_bytes())
    install_tweak('lvds-handshake-fix', natives.items())
    for neighbour in ['tplink-rtl8811au', 'lvds-handshake-fix']:
        for first, second in [(ID, neighbour), (neighbour, ID)]:
            for remove in [(first, second), (second, first)]:
                call(['action', first, 'install']); call(['action', second, 'install'])
                assert f'{ID}\tinstalled\t' in state() and f'{neighbour}\tinstalled\t' in state(neighbour)
                deep(saved_worker, saved / 'settings.conf', 'installed')
                for t in [sm, wcp]:
                    text = t.read_text()
                    assert 'name="irsstitcher_server" path="/jci/irs/irsstitcher_server" autorun="no"' in text
                    assert ('name="load_wlan1"' in text) == (neighbour == 'tplink-rtl8811au')
                    assert ('lvds_handshake_fix.so' in text) == (neighbour == 'lvds-handshake-fix')
                call(['action', remove[0], 'uninstall']); call(['action', remove[1], 'uninstall'])
                is_stock()

print('DISABLE_SERVICES_PASSED:', checks, 'real package checks; asset pins and hunk shape, 7 selections against an'
      ' independent model with exact uninstall, empty selection, firmware/flavour and foreign-edit blocks, service-scoped'
      ' validator refusals, stale-settings uninstall refusal, reflash and reset hooks, rollback and partial state,'
      ' tplink-rtl8811au and lvds-handshake-fix coexistence in every order.')
