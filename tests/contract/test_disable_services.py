"""Disable Services: the real package on synthetic CMU files with the real service names.

The real installer, worker and shared library run in one fake CMU: a temporary folder with fake system
files (sm.conf, sm_WCP.conf, systemApp.js, version.ini, mounts) and fake tools in the PATH. The sections
run in this order on that one fake CMU; the state carries from one section to the next, so keep the order:

- T2: the assets are pinned byte-exact one-line replacements, and the unit table matches them;
  (j) the stock duplicates a whole-file anchor count would trip on.
- T1: manifest, settings and components.
- T3: every selection installs the model edit, keeps a stock .org and uninstalls byte-exactly.
- T4: the empty selection is refused before any write.
- T5: the detail view without settings.
- T6: (a) a foreign edit without .org and (d) a missing file are blocked; the worker preflight;
  validator refusals (b) to (t) and (h); waits the install would create (e), (o), (n); foreign states that
  are accepted (u); foreign edits after the install (w); the unit table (v); stale settings at uninstall (k);
  (y) jcitv already stopped by another tool, and services that depend on it; (x) a changed asset on the
  USB stick that the validator must refuse (an extra changed line, an extra hunk).
- T9: reflash and Restore hooks.
- T10: a failed second write rolls back; a hand-made mixed state is broken and Uninstall repairs it.
- T7: real neighbour packages on the same files, in every install and uninstall order; with the TV
  selections; our uninstall leaves the neighbour's edits exactly as the neighbour alone made them.
- T8: the installed Entertainment filter together with the custom audio order of mzd-tweaks (the real
  resident.js in node): the disabled rows never come back, the others follow the custom order.

With CMU_TEST_BUSYBOX=1 (set by tests/contract/test_workers.py in CI) the file tools are BusyBox applets.

Run it like the other contract tests:
    python3 tests/contract/test_disable_services.py
"""

from collections import namedtuple
from contextlib import contextmanager
from pathlib import Path
import hashlib
import json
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
# The md5 of the OEM files, as the package names them.
SM_MD5 = '74d9fc389b74fb01d0cfc2615a82c782'
WCP_MD5 = '030e918f5d6edcd62d196ee37b86fe99'
JS_MD5 = '383d7e688256e09b825ced9e3eb69ee9'
ASSET_SHA256 = {
    'assets/sm.conf.patch': 'b171acd71b0633efd12d198e55ce345e01075260c69e5e83db3e945cf7606934',
    'assets/sm_WCP.conf.patch': '384ed89ffd77a8eabbbc0bd942499e4c9ff56f9556e59e69a39d01350ea0c265',
    'assets/systemApp.js.patch': '2049ea850dbc06d9c8027af5f413c2735161470d30d314271cb08965ab7a7817',
}
# The tools that come from BusyBox when CMU_TEST_BUSYBOX is set.
BUSYBOX_APPLETS = ['awk', 'patch', 'diff', 'cp', 'cmp', 'md5sum', 'cut', 'readlink', 'dirname',
                   'mktemp', 'mkdir', 'rm', 'cat', 'grep', 'od', 'dd', 'tail']


def bp(path):
    """Path as the shell sees it (Git Bash drive letters on Windows)."""
    text = Path(path).resolve().as_posix()
    if len(text) > 1 and text[1] == ':':
        return '/' + text[0].lower() + text[2:]
    return text


def write(path, text):
    """Write an executable file with Unix line ends; a symbolic link is replaced, not followed."""
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.is_symlink():
        path.unlink()
    path.write_text(text, encoding='utf-8', newline='\n')
    path.chmod(0o755)


def md5(data):
    """Hex md5 of bytes."""
    return hashlib.md5(data).hexdigest()


def org(path):
    """The .org backup next to a system file."""
    return path.with_name(path.name + '.org')


# --- The assets ---------------------------------------------------------------------------------------------


def hunks(text):
    """The hunks of a unified diff as (tag, body lines, (old start, old count, new start, new count))."""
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
    """The (tag, body) hunks of one of our assets; each hunk replaces lines one for one."""
    result = hunks(text)
    for tag, body, (a, b, c, d) in result:
        added = sum(line[0] == '+' for line in body)
        assert a == c and b == d and int(b) == len(body) - added, (tag, a, b)
    return [(tag, body) for tag, body, _ in result]


def hunk_headers(text):
    """The @@ lines of a diff."""
    return [line for line in text.splitlines() if line.startswith('@@')]


def old_lines(body):
    """The text a hunk expects (context and removed lines)."""
    return ''.join(line[1:] for line in body if line[0] in ' -')


TAGS = ['aha', 'aha', 'pandora', 'stitcher', 'pandora', 'offboard', 'stitcher', 'aha', 'tv']
SM_PATCH = (TWEAK / 'assets/sm.conf.patch').read_text(encoding='utf-8')
WCP_PATCH = (TWEAK / 'assets/sm_WCP.conf.patch').read_text(encoding='utf-8')
JS_PATCH = (TWEAK / 'assets/systemApp.js.patch').read_text(encoding='utf-8')
SM_HUNKS = own_hunks(SM_PATCH)
JS_HUNKS = own_hunks(JS_PATCH)
JS_MINUS = [line[1:] for line in JS_HUNKS[0][1] if line[0] == '-']
JS_PLUS = [line[1:] for line in JS_HUNKS[0][1] if line[0] == '+']
# The unit table in run.sh (disable_services_units): the hunk tags of the SM assets, the settings,
# and the rows the filter lists.
RUN_SH = (TWEAK / 'run.sh').read_text(encoding='utf-8')
UNITS_BLOCK = re.search(r'^disable_services_units\(\) \{\n(.*?)^\}\n', RUN_SH, re.M | re.S).group(1)
UNIT_LINES = re.findall(r"^ +'([^']*)'", UNITS_BLOCK, re.M)
UNITS = [line.split() for line in UNIT_LINES]
EXPECTED_UNITS = [
    ['aha', 'disable_aha', 'aharadio'],
    ['pandora', 'disable_pandora', 'pandora'],
    ['stitcher', 'disable_stitcher', 'stitcher'],
    ['offboard', '-', '-'],
    ['tv', 'disable_tv', 'tv'],
]
MANIFEST_SETTINGS = re.search(r'^settings=(.*)$', (TWEAK / 'manifest.conf').read_text(encoding='utf-8'), re.M)


# --- The stock files ----------------------------------------------------------------------------------------


def dependencies(names):
    """The dependency lines of a service block."""
    return ''.join(f'            <dependency type="service" value="{name}"/>\n' for name in names)


def stub(name, deps=(), autorun='yes'):
    """A service block; autorun=None leaves the attribute out (the <services> default applies)."""
    run = '' if autorun is None else f' autorun="{autorun}"'
    head = (f'        <service type="process" name="{name}" path="/fixture/{name}"{run}'
            ' reset_board="no" retry_count="0" args="">\n')
    return head + dependencies(deps) + '        </service>\n'


def add_services(text, *blocks):
    """The SM file with service blocks added at the end of <services>."""
    return text.replace('    </services>', ''.join(blocks) + '    </services>', 1)


def set_autorun(text, name, value):
    """The SM file with the autorun of one stub service changed."""
    line = f'name="{name}" path="/fixture/{name}" autorun="yes"'
    assert text.count(line) == 1, name
    return text.replace(line, line.replace('"yes"', f'"{value}"'))


IR_DEPS = {
    'irs_server': [],
    'irsstitcher_server': [],
    'blm_ira_pandora': ['irs_server', 'bds', 'audio_manager'],
    'offboard_service': [],
    'blm_ira_stitcher': ['irsstitcher_server', 'bds', 'audio_manager'],
    'blm_ira_aha': ['offboard_service', 'bds', 'audio_manager'],
    'jcitv': ['jciVBS', 'audio_manager'],
}


def sm_fixture(variant):
    """A stock SM file: every anchor line of the master asset in order, completed to well-formed XML.

    It has the neighbours' contexts too (tplink-rtl8811au: start_wifi and jciUSBMGR;
    lvds-handshake-fix: system_mazda_my14).
    """
    text = '<?xml version="1.0" encoding="UTF-8" ?>\n<sm_config>\n    <!--  All timeouts are in msec -->\n'
    text += '    <services>\n'
    for name in ['stage_3', 'bds', 'audio_manager', 'jciCARPLAY', 'stage_usb', 'usb_drivers', 'aap_service',
                 'system_mazda_my14', 'jciBCA', 'jciVBS']:
        text += stub(name)
    # Stock also ships services that do not start: a leaf, and one that waits for a running service.
    text += stub('jcixm', (), 'no') + stub('NNG', ['stage_3'], 'no')
    text += stub('stage_ir', ['bds', 'audio_manager'])
    neighbour_asset = 'sm_WCP.conf.patch' if variant == 'WCP' else 'sm.conf.patch'
    neighbour = (ROOT / 'usb/tweaks/tplink-rtl8811au/assets' / neighbour_asset).read_text(encoding='utf-8')
    text += '        <service type="process" name="start_wifi" path="/fixture/start_wifi" autorun="yes" args="">\n'
    text += old_lines(hunks(neighbour)[0][1])
    text += '        <!-- %s variant -->\n' % variant
    text += old_lines(SM_HUNKS[0][1]) + '        \n' + old_lines(SM_HUNKS[1][1])
    # A disabled copy inside a multi-line comment must be ignored by the validator. Without the
    # blank context line the hunk cannot match it (BusyBox patch takes the first match, GNU the nearest).
    text += '        <!-- Disabled for release\n' + old_lines(SM_HUNKS[7][1][1:]) + '        </service>\n      -->\n'
    for _, body in SM_HUNKS[2:]:
        start = [line for line in body if line[0] == '-'][0]
        name = re.search(r' name="([^"]+)"', start).group(1)
        text += old_lines(body) + dependencies(IR_DEPS[name]) + '        </service>\n'
    return text + '    </services>\n</sm_config>\n'


STOCK_SM = sm_fixture('standard')
STOCK_WCP = sm_fixture('WCP')
STOCK_JS = ('var rows = [\n'
            "        { appData : { appName : 'aharadio',       isVisible : false }, text1Id : 'AhaRadio' },\n"
            "        { appData : { appName : 'pandora',        isVisible : false }, text1Id : 'Pandora' },\n"
            "        { appData : { appName : 'stitcher',       isVisible : true }, text1Id : 'StitcherItem' },\n"
            "        { appData : { appName : 'tv',             isVisible : false }, text1Id : 'TV' }\n"
            '];\n' + old_lines(JS_HUNKS[0][1]) + '    }\n')
STOCK_TEXTS = [STOCK_SM, STOCK_WCP, STOCK_JS]
OFFBOARD_ON = 'name="offboard_service" path="/jci/offboard/obs_svc" autorun="yes"'
OFFBOARD_OFF = 'name="offboard_service" path="/jci/offboard/obs_svc" autorun="no"'
TV_ON = 'name="jcitv" path="/jci/tv/blmjcitv.so" autorun="yes"'
TV_OFF = 'name="jcitv" path="/jci/tv/blmjcitv.so" autorun="no"'


def check_hunk_shape(tag, body):
    """Context on both sides; each removed line is followed by its edit (autorun off, or the Aha re-point)."""
    kinds = ''.join(line[0] for line in body)
    lead = len(kinds) - len(kinds.lstrip(' '))
    trail = len(kinds) - len(kinds.rstrip(' '))
    assert lead == trail >= 1 and kinds.count('-') == kinds.count('+') >= 1, (tag, kinds)
    for i, line in enumerate(body):
        if line[0] != '-':
            continue
        assert body[i + 1][0] == '+', (tag, line)
        old = line[1:]
        new = body[i + 1][1:]
        edits = [old.replace(' autorun="yes" ', ' autorun="no" ', 1),
                 old.replace('value="blm_ira_aha"', 'value="stage_ir"', 1)]
        assert new in edits and new != old, (tag, line)


def check_assets():
    """T2: the assets are byte-exact one-line replacements; pinned to catch any normalisation."""
    for name, digest in ASSET_SHA256.items():
        assert hashlib.sha256((TWEAK / name).read_bytes()).hexdigest() == digest, name
    for text in [SM_PATCH, WCP_PATCH, JS_PATCH]:
        assert text.startswith('--- target.data\n+++ target.data\n') and '\r' not in text
    assert [tag for tag, _ in SM_HUNKS] == TAGS
    assert [body for _, body in SM_HUNKS] == [body for _, body in own_hunks(WCP_PATCH)], 'WCP bodies differ'
    assert hunk_headers(WCP_PATCH) != hunk_headers(SM_PATCH)
    for tag, body in SM_HUNKS:
        check_hunk_shape(tag, body)
    assert len(JS_HUNKS) == 1 and JS_HUNKS[0][0] == ''
    assert len(JS_MINUS) == len(JS_PLUS) == 1 and '(aharadio|pandora|stitcher|tv)' in JS_PLUS[0]
    assert JS_PLUS[0].startswith(JS_MINUS[0][:-2]) and JS_PLUS[0] != JS_MINUS[0]
    # The unit table matches the hunk tags and the filter list.
    assert UNITS == EXPECTED_UNITS, UNITS
    assert [unit[1] for unit in UNITS if unit[1] != '-'] == MANIFEST_SETTINGS.group(1).split()
    assert sorted(unit[0] for unit in UNITS) == sorted(set(TAGS))
    assert '(%s)' % '|'.join(unit[2] for unit in UNITS if unit[2] != '-') in JS_PLUS[0]
    # T6(j): the stock duplicates that a whole-file anchor count would trip on.
    assert STOCK_SM.count('value="blm_ira_aha"/> <!-- start after IR stage -->\n') == 2
    # Each live IR service and the comment.
    assert STOCK_SM.count('            <dependency type="service" value="stage_ir"/>\n') == 7


# --- The selections and the independent model ---------------------------------------------------------------

Selection = namedtuple('Selection', 'aha pandora stitcher tv', defaults=(False,))
AHA = Selection(True, False, False)
PANDORA = Selection(False, True, False)
STITCHER = Selection(False, False, True)
AHA_PANDORA = Selection(True, True, False)
AHA_STITCHER = Selection(True, False, True)
PANDORA_STITCHER = Selection(False, True, True)
ALL_THREE = Selection(True, True, True)
TV = Selection(False, False, False, True)
AHA_STITCHER_TV = Selection(True, False, True, True)
EVERYTHING = Selection(True, True, True, True)
NOTHING = Selection(False, False, False)
ALL_SELECTIONS = [AHA, PANDORA, STITCHER, AHA_PANDORA, AHA_STITCHER, PANDORA_STITCHER, ALL_THREE, TV, AHA_STITCHER_TV,
                  EVERYTHING]
# The stages the Aha edit re-points from blm_ira_aha to stage_ir.
AHA_STAGES = ('stage_wifi', 'stage_vr', 'stage_gap2')


def settings_args(sel):
    """The installer arguments for a selection: disable_aha=true and so on."""
    return ['disable_%s=%s' % (name, 'true' if on else 'false') for name, on in zip(Selection._fields, sel)]


def model_sm(text, sel):
    """Independent model of the SM edit: edits by service name, outside comments."""
    off = set()
    if sel.aha:
        off.add('blm_ira_aha')
    if sel.pandora:
        off |= {'irs_server', 'blm_ira_pandora'}
    if sel.stitcher:
        off |= {'irsstitcher_server', 'blm_ira_stitcher'}
    if sel.aha and sel.stitcher:
        off.add('offboard_service')
    if sel.tv:
        off.add('jcitv')
    out = []
    current = None
    comment = False
    for line in text.splitlines(keepends=True):
        if '<!--' in line and '-->' not in line:
            comment = True
        live = not comment
        if '-->' in line and comment and '<!--' not in line:
            comment = False
        match = re.search(r'<service [^>]*name="([^"]+)"', line)
        if match and live:
            current = match.group(1)
        if live and match and current in off:
            line = line.replace(' autorun="yes" ', ' autorun="no" ', 1)
        if live and sel.aha and current in AHA_STAGES:
            line = line.replace('value="blm_ira_aha"', 'value="stage_ir"')
        out.append(line)
        if '</service>' in line:
            current = None
    return ''.join(out)


def model_js(sel):
    """Independent model of the systemApp.js edit: the filter lists the chosen rows."""
    rows = [('aharadio', sel.aha), ('pandora', sel.pandora), ('stitcher', sel.stitcher), ('tv', sel.tv)]
    names = '|'.join(name for name, on in rows if on)
    return STOCK_JS.replace(JS_MINUS[0], JS_PLUS[0].replace('aharadio|pandora|stitcher|tv', names), 1)


# --- The fake CMU -------------------------------------------------------------------------------------------


class FakeCmu:
    """A temporary CMU with the package on its USB stick; counts the checks in self.checks.

    One check is one run of the installer, a worker or a reset hook, or one stock check.
    """

    def __init__(self, base):
        self.base = base
        self.usb = base / 'usb'
        self.internal = base / 'internal'
        self.persist = base / 'persist'
        self.bins = base / 'bin'
        self.mounts = base / 'mounts'
        self.version = base / 'version'
        self.gpio = base / 'watchdog'
        self.lock = base / 'packages.lock'
        self.devices = base / 'usb-devices'
        self.locks = base / 'locks'
        # While these files exist, the fake xmllint rejects every file and renaming sm_WCP.conf fails.
        self.xml_fail = base / 'xmllint-fails'
        self.mv_fail = base / 'mv-fails'
        self.reset_script = base / 'reset-hook.sh'
        self.store = self.persist / 'mzd-tweaks/installed'
        self.saved = self.store / ID / 'package'
        self.saved_worker = self.saved / 'tweaks' / ID / 'run.sh'
        self.sm = self.internal / 'sm.conf'
        self.wcp = self.internal / 'sm_WCP.conf'
        self.js = self.internal / 'systemApp.js'
        self.targets = [self.sm, self.wcp, self.js]
        self.checks = 0
        for folder in [self.usb, self.internal, self.persist, self.bins, self.devices, self.locks]:
            folder.mkdir()
        self.restore_stock()
        self._install_usb()
        self.set_firmware()
        write(self.gpio, '0\n')
        write(self.mounts, f'/dev/root {bp(self.internal)} relfs ro 0 0\n/dev/data {bp(self.persist)} relfs rw 0 0\n'
                           f'/dev/usb {bp(self.usb)} vfat rw 0 0\n')
        self._install_tools()
        self.env = dict(os.environ, PATH=bp(self.bins) + ':/usr/bin:/bin')
        # The package's system paths and OEM md5 values, replaced by the fake ones (in this order).
        self.replacements = {
            '/jci/sm/sm_WCP.conf': bp(self.wcp),
            '/jci/sm/sm.conf': bp(self.sm),
            '/jci/gui/apps/system/js/systemApp.js': bp(self.js),
            SM_MD5: md5(STOCK_SM.encode()),
            WCP_MD5: md5(STOCK_WCP.encode()),
            JS_MD5: md5(STOCK_JS.encode()),
            '/tmp/mnt/data_persist': bp(self.persist),
        }
        self.folder = self.install_tweak(ID)
        components = (self.folder / 'components.tsv').read_text()
        assert bp(self.js) in components and JS_MD5 not in components

    def _install_usb(self):
        """The USB stick's installer and library, pointed at the fake system paths."""
        shutil.copytree(ROOT / 'usb/lib', self.usb / 'lib')
        path_line = 'PATH=' + shlex.quote(bp(self.bins) + ':/usr/bin:/bin') + '\nexport PATH\n'
        installer = (ROOT / 'usb/installer.sh').read_text()
        write(self.usb / 'installer.sh', installer.replace('#!/bin/sh\n', '#!/bin/sh\n' + path_line, 1))
        for path in (self.usb / 'lib').glob('*.sh'):
            text = path.read_text()
            text = text.replace('/tmp/mnt/data_persist', bp(self.persist))
            text = text.replace('/proc/mounts', bp(self.mounts))
            text = text.replace('/jci/version.ini', bp(self.version))
            text = text.replace('MZD_SHIM_ROOT=/', 'MZD_SHIM_ROOT=' + shlex.quote(bp(self.internal)))
            text = text.replace('/tmp/mzd-packages.lock', bp(self.lock))
            text = text.replace('/sys/class/gpio/Watchdog\\ Disable/value', shlex.quote(bp(self.gpio)))
            text = text.replace('LOCK="/tmp/mzd-$LOCK_GROUP-tweak.lock"',
                                'LOCK="' + bp(self.locks) + '/$LOCK_GROUP.lock"')
            write(path, text)

    def _tool(self, name, body):
        """A fake command in the fake PATH."""
        write(self.bins / name, '#!/bin/sh\n' + body)

    def _install_tools(self):
        """The fake system tools; with CMU_TEST_BUSYBOX the file tools are BusyBox applets."""
        if os.environ.get('CMU_TEST_BUSYBOX'):
            busybox = shutil.which('busybox')
            assert busybox, 'BusyBox requested but missing.'
            for name in BUSYBOX_APPLETS:
                os.symlink(busybox, self.bins / name)
        self._tool('sync', 'exit 0\n')
        self._tool('df', 'printf "Filesystem 1024-blocks Used Available Capacity Mounted\\n'
                         'fixture 1000000 1 900000 1%% internal\\n"\n')
        self._tool('mount', 'exit 0\n')
        for name in ['insmod', 'rmmod', 'modprobe', 'reboot']:
            self._tool(name, 'exit 90\n')
        # The firmware's xmllint, as a real well-formedness check (Python outside the scripts' PATH).
        xml_fail = shlex.quote(bp(self.xml_fail))
        python = shlex.quote(bp(sys.executable))
        parse = "import sys, xml.parsers.expat as e; e.ParserCreate().ParseFile(open(sys.argv[1], 'rb'))"
        self._tool('xmllint', '[ "$1" = --noout ] && [ "$#" = 2 ] || exit 2\n'
                              f'[ ! -e {xml_fail} ] || exit 1\n'
                              f'exec {python} -I -c "{parse}" "$2" 2>/dev/null\n')
        # A failed rename of sm_WCP.conf simulates a power cut between the two SM writes.
        wcp = shlex.quote(bp(self.wcp))
        mv_fail = shlex.quote(bp(self.mv_fail))
        self._tool('mv', 'for arg do last=$arg; done\n'
                         f'case "$last" in {wcp}) [ ! -e {mv_fail} ] || exit 1 ;; esac\n'
                         'exec /bin/mv "$@"\n')

    @contextmanager
    def failing(self, flag):
        """Inside the block the fake tool that watches this flag file fails."""
        write(flag, '1\n')
        try:
            yield
        finally:
            flag.unlink()

    def install_tweak(self, tweak, extra=()):
        """Copy a real package to the USB stick, with the fake system paths in its manifest and components."""
        folder = self.usb / 'tweaks' / tweak
        shutil.copytree(ROOT / 'usb/tweaks' / tweak, folder)
        for name in ['manifest.conf', 'components.tsv']:
            text = (folder / name).read_text()
            for old, new in list(self.replacements.items()) + list(extra):
                text = text.replace(old, new)
            write(folder / name, text)
        return folder

    def set_firmware(self, version='74.00.324', patch='A', flavor='cmu150_EU'):
        """The fake /jci/version.ini."""
        write(self.version, f'JCI_SW_VER="MAZ_CMU-150_{version}"\nJCI_SW_VER_PATCH="{patch}"\n'
                            f'JCI_SW_FLAVOR="{flavor}"\n')

    def restore_stock(self):
        """The stock system files, without .org or .orig backups."""
        for target, text in zip(self.targets, STOCK_TEXTS):
            write(target, text)
        for target in self.targets:
            for suffix in ['.org', '.orig']:
                backup = target.with_name(target.name + suffix)
                if backup.exists():
                    backup.unlink()

    def target_texts(self):
        """The current sm.conf, sm_WCP.conf and systemApp.js."""
        return [target.read_text() for target in self.targets]

    def assert_stock(self):
        """The system files are stock and have no .org. One check."""
        assert self.target_texts() == STOCK_TEXTS
        assert not any(org(target).exists() for target in self.targets)
        self.checks += 1

    def has_receipt(self):
        """The package is recorded as installed (saved package and receipt)."""
        return (self.store / ID).exists()

    def write_selection(self, sel):
        """A settings file with the selection, as the worker reads it."""
        path = self.base / 'settings.conf'
        write(path, ''.join(arg + '\n' for arg in settings_args(sel)))
        return path

    def installer(self, argv, code=0):
        """Run usb/installer.sh; code=None expects any non-zero exit. One check."""
        command = 'exec /bin/sh ' + ' '.join(shlex.quote(arg) for arg in [bp(self.usb / 'installer.sh'), *argv])
        result = subprocess.run([SHELL, '-c', command], env=self.env, capture_output=True, text=True, timeout=300)
        expected = result.returncode != 0 if code is None else result.returncode == code
        assert expected, (argv, result.returncode, result.stdout, result.stderr)
        self.checks += 1
        return result

    def install(self, sel=None, tweak=ID, code=0):
        """Install a package through the installer, with the selection's settings if one is given."""
        argv = ['action', tweak, 'install']
        if sel is not None:
            argv += settings_args(sel)
        return self.installer(argv, code)

    def uninstall(self, tweak=ID, code=0):
        """Uninstall a package through the installer."""
        return self.installer(['action', tweak, 'uninstall'], code)

    def state(self, tweak=ID):
        """The installer's status lines for a package."""
        return self.installer(['statuses', tweak]).stdout

    def preflight_info(self, code=0):
        """The installer's detail view of the package (no settings)."""
        return self.installer(['preflight-info', ID], code)

    def _snapshot(self):
        """The md5 of every file of the fake CMU."""
        return {path.relative_to(self.base).as_posix(): md5(path.read_bytes())
                for path in self.base.rglob('*') if path.is_file()}

    def worker_status(self, worker, settings, expected):
        """Run a worker's status directly: it prints the expected state and writes no file. One check."""
        env = dict(self.env, MZD_WORKER_DIRECT='1', MZD_SETTINGS_FILE=bp(settings))
        before = self._snapshot()
        command = 'exec /bin/sh ' + shlex.quote(bp(worker)) + ' status'
        result = subprocess.run([SHELL, '-c', command], env=env, capture_output=True, text=True, timeout=120)
        assert result.returncode == 0 and result.stdout == expected + '\n', (
            result.returncode, result.stdout, result.stderr)
        assert before == self._snapshot(), 'Status wrote a file'
        self.checks += 1
        return result

    def usb_status(self, sel, expected):
        """The status of the USB worker for a selection."""
        return self.worker_status(self.folder / 'run.sh', self.write_selection(sel), expected)

    def saved_status(self, expected):
        """The status of the saved worker with its saved settings."""
        return self.worker_status(self.saved_worker, self.saved / 'settings.conf', expected)

    def worker_preflight(self, sel):
        """Run the USB worker's preflight directly for a selection; the caller checks the result. One check."""
        env = dict(self.env, MZD_WORKER_DIRECT='1', MZD_SETTINGS_FILE=bp(self.write_selection(sel)))
        command = 'exec /bin/sh ' + shlex.quote(bp(self.folder / 'run.sh')) + ' preflight'
        result = subprocess.run([SHELL, '-c', command], env=env, capture_output=True, text=True, timeout=60)
        self.checks += 1
        return result

    def write_reset_hook(self):
        """A script that runs the saved package's Restore hook as the reset bundle would."""
        archive = self.base / 'reset-archive'
        archive.mkdir()
        system = self.base / 'reset-system'
        system.mkdir()
        write(system / 'mounts', '')
        write(system / 'locks', '')
        write(self.reset_script, f'''ROOT={shlex.quote(bp(self.saved))}
HERE={shlex.quote(bp(self.saved / 'tweaks' / ID))}
MZD_SETTINGS_FILE={shlex.quote(bp(self.saved / 'settings.conf'))}
ACTION=run
MZD_RESET_DIR={shlex.quote(bp(archive))}
MZD_SYSTEM={shlex.quote(bp(system))}
. "$ROOT/lib/bundle.sh"
mzd_bundle_reset_main "$1"
''')

    def reset_hook(self, phase, code=0):
        """Run one phase of the Restore hook. One check."""
        command = [SHELL, bp(self.reset_script), phase]
        result = subprocess.run(command, env=self.env, capture_output=True, text=True, timeout=60)
        assert result.returncode == code, (phase, result.returncode, result.stdout, result.stderr)
        self.checks += 1

    @staticmethod
    def report_log(result):
        """The run.log of the report folder an installer run names on its last stderr line."""
        report = Path(result.stderr.split('Reports: ')[-1].strip())
        return (report / 'run.log').read_text()


# --- T1, T3, T4, T5: manifest, every selection, empty selection, detail view --------------------------------


def test_t1_manifest_settings_components(box):
    """T1: manifest, settings and components."""
    box.installer(['manifest', ID])
    info = box.installer(['settings-info', ID]).stdout
    for default in ['value.disable_aha=false', 'value.disable_pandora=false', 'value.disable_stitcher=true',
                    'value.disable_tv=false']:
        assert default in info, default
    order = [info.index(name) for name in ['disable_aha', 'disable_pandora', 'disable_stitcher', 'disable_tv']]
    assert order == sorted(order)
    lines = (TWEAK / 'components.tsv').read_text().splitlines()
    rows = [line.split('\t') for line in lines if not line.startswith('#')]
    assert [(row[0], row[1], row[4]) for row in rows] == [
        ('patch', '/jci/sm/sm.conf', SM_MD5),
        ('patch', '/jci/sm/sm_WCP.conf', WCP_MD5),
        ('patch', '/jci/gui/apps/system/js/systemApp.js', JS_MD5),
    ]
    manifest = (TWEAK / 'manifest.conf').read_text()
    for line in ['target=/jci/sm/sm.conf\n', f'oem_backup_md5={SM_MD5}\n', 'lock_group=sm-config\n']:
        assert line in manifest, line
    assert 'uninstalled' in box.state()
    box.usb_status(STITCHER, 'uninstalled')


def test_t3_every_selection(box):
    """T3: every selection installs the model edit, keeps a stock .org and uninstalls byte-exactly."""
    for sel in ALL_SELECTIONS:
        box.install(sel)
        assert box.target_texts() == [model_sm(STOCK_SM, sel), model_sm(STOCK_WCP, sel), model_js(sel)], sel
        for target, original in zip(box.targets, STOCK_TEXTS):
            assert org(target).read_text() == original
        offboard_off = OFFBOARD_OFF in box.sm.read_text()
        assert offboard_off == (sel.aha and sel.stitcher), sel
        assert f'{ID}\tinstalled\t' in box.state()
        box.saved_status('installed')
        box.uninstall()
        box.assert_stock()
        assert not box.has_receipt() and f'{ID}\tuninstalled\t' in box.state()


def test_t4_empty_selection(box):
    """T4: the empty selection is refused before any write."""
    result = box.install(NOTHING, code=None)
    assert 'Select at least one service to disable.' in result.stdout + result.stderr
    box.assert_stock()
    assert not box.has_receipt()
    result = box.usb_status(NOTHING, 'unavailable')
    assert 'No service is selected.' in result.stderr


def test_t5_detail_view(box):
    """T5: the detail view without settings: only the info line."""
    result = box.preflight_info()
    assert result.stdout.startswith('info\tYour choice is fixed') and 'block' not in result.stdout


# --- T6: foreign and broken states (blocks, validator refusals, waits, unit table) --------------------------


def test_t6_blocked_files_and_preflight(box):
    """T6(a) a foreign edit without .org, (d) a missing file: blocked, nothing written; the worker preflight."""
    foreign = STOCK_SM.replace('<!-- standard variant -->', '<!-- foreign edit -->')
    write(box.sm, foreign)
    write(box.internal / 'sm.conf.orig', STOCK_SM)
    result = box.preflight_info(code=1)
    assert result.stdout.startswith('block\t' + bp(box.sm) + ' is not a stock file. Another tool changed it,'
                                    ' or this firmware region (such as JP) is not supported.')
    assert 'Uninstall that tool or run Tools > Restore System with "Everything, including other mods".' in result.stdout
    box.install(code=None)
    assert box.sm.read_text() == foreign
    box.restore_stock()
    box.wcp.unlink()
    result = box.preflight_info(code=1)
    assert result.stdout == f'block\tA required system file is missing: {bp(box.wcp)}.\n'
    box.restore_stock()
    result = box.preflight_info()
    assert 'warning' not in result.stdout
    for sel in [PANDORA, AHA_STITCHER]:
        result = box.worker_preflight(sel)
        assert result.returncode == 0 and result.stdout.startswith('info\t'), (sel, result.stdout)
    result = box.worker_preflight(NOTHING)
    assert result.returncode == 1 and result.stdout == 'block\tSelect at least one service to disable.\n', result.stdout


# A foreign state of one system file (with a verified .org) that the validator refuses.
Refusal = namedtuple('Refusal', 'id target text selection reason')
STOCK_BY_TARGET = {'sm': STOCK_SM, 'wcp': STOCK_WCP, 'js': STOCK_JS}
AHA_START_LINE = [line for line in STOCK_SM.splitlines(keepends=True) if 'name="blm_ira_aha"' in line][1]
UNKNOWN_EDIT = 'Unknown or partial edit'
BAD_COMMENT = 'Invalid comment or file ending'
UNKNOWN_LIST_EDIT = 'Unknown edit of the Entertainment list'
REFUSALS = [
    # (b) a foreign edit of only the Aha start line.
    Refusal('b-aha-start-line-only', 'sm', STOCK_SM.replace(AHA_START_LINE, AHA_START_LINE.replace('"yes"', '"no"', 1)),
            AHA, UNKNOWN_EDIT),
    # (b') only the re-points, without the Aha start line.
    Refusal("b'-repoints-only", 'sm', STOCK_SM.replace('value="blm_ira_aha"/>\n', 'value="stage_ir"/>\n'),
            AHA, UNKNOWN_EDIT),
    # (c) a foreign Pandora edit while only Aha is chosen.
    Refusal('c-foreign-pandora-edit', 'sm', model_sm(STOCK_SM, PANDORA), AHA, UNKNOWN_EDIT),
    # (l) a foreign offboard_service edit while Stitcher is chosen.
    Refusal('l-foreign-offboard-edit', 'sm', STOCK_SM.replace(OFFBOARD_ON, OFFBOARD_OFF), STITCHER, UNKNOWN_EDIT),
    # (f) "--" inside a comment, and (p) a comment left open at the end.
    Refusal('f-double-dash-in-comment', 'wcp', STOCK_WCP.replace('<!-- WCP variant -->', '<!-- WCP -- variant -->'),
            STITCHER, BAD_COMMENT),
    Refusal('p-comment-open-at-end', 'sm', STOCK_SM + '<!-- tail\n', STITCHER, BAD_COMMENT),
    # (q) no final newline.
    Refusal('q-no-final-newline', 'sm', STOCK_SM.rstrip('\n'), STITCHER, 'failed (sm.conf): Invalid file ending.'),
    # (g) a duplicate service the asset names, compared case-insensitively; (r) one it does not name.
    Refusal('g-duplicate-named-service', 'sm', add_services(STOCK_SM, stub('BLM_IRA_AHA')),
            STITCHER, 'Missing or duplicate service blm_ira_aha'),
    Refusal('r-duplicate-other-service', 'sm', add_services(STOCK_SM, stub('JCIXM', (), 'no')),
            STITCHER, 'Duplicate service jcixm'),
    # (s) a service the asset names is missing.
    Refusal('s-named-service-missing', 'sm', STOCK_SM.replace('name="stage_ir"', 'name="stage_irx"'),
            STITCHER, 'service stage_ir'),
    # A dependency on a missing service, and an invalid autorun value.
    Refusal('dependency-on-missing-service', 'sm', add_services(STOCK_SM, stub('extra', ['nowhere'])),
            STITCHER, 'missing service nowhere'),
    Refusal('invalid-autorun', 'sm', add_services(STOCK_SM, stub('extra', (), 'maybe')), STITCHER, 'Invalid autorun'),
    # (y) jcitv already stopped by another tool: while TV is not chosen, and while TV is chosen with others.
    Refusal('y-foreign-tv-edit', 'sm', STOCK_SM.replace(TV_ON, TV_OFF), AHA, UNKNOWN_EDIT),
    Refusal('y-tv-already-off-with-others', 'sm', STOCK_SM.replace(TV_ON, TV_OFF), AHA_STITCHER_TV, UNKNOWN_EDIT),
    # (i) another filter list in systemApp.js, and (t) our filter with a row name that is not ours.
    Refusal('i-other-filter-list', 'js', model_js(AHA), STITCHER, UNKNOWN_LIST_EDIT),
    Refusal('t-foreign-row-name', 'js',
            STOCK_JS.replace(JS_MINUS[0], JS_PLUS[0].replace('|pandora|', '|pandoraone|'), 1),
            PANDORA, UNKNOWN_LIST_EDIT),
]


def test_t6_validator_refusals(box):
    """T6 validator refusals on foreign states that have a verified .org (USB worker status)."""
    targets = {'sm': box.sm, 'wcp': box.wcp, 'js': box.js}
    for case in REFUSALS:
        target = targets[case.target]
        write(target, case.text)
        write(org(target), STOCK_BY_TARGET[case.target])
        try:
            result = box.usb_status(case.selection, 'unavailable')
        except AssertionError as error:
            raise AssertionError(f'{case.id}: {case.reason}') from error
        assert case.reason in result.stderr, (case.id, case.reason, result.stderr)
        box.restore_stock()
    # (h) xmllint rejects the file.
    with box.failing(box.xml_fail):
        result = box.usb_status(STITCHER, 'unavailable')
    assert 'not well-formed XML' in result.stderr


# A foreign sm.conf in which the Aha edit would make a running service wait for one that does not start.
Wait = namedtuple('Wait', 'id text reason selection', defaults=(AHA,))
WAITS = [
    # (e) a running foreign service that depends on Aha.
    Wait('e-running-foreign-dependent', add_services(STOCK_SM, stub('foreign_radio', ['blm_ira_aha'])),
         'Service foreign_radio would wait for blm_ira_aha, which does not start'),
    # (o) a foreign service without autorun starts by the <services> default, so it would wait too.
    Wait('o-default-autorun-dependent', add_services(STOCK_SM, stub('foreign_tuner', ['blm_ira_aha'], None)),
         'Service foreign_tuner would wait for blm_ira_aha, which does not start'),
    # (n) stage_ir does not start: the Aha redirect would make the three stages wait for it.
    Wait('n-stage-ir-idle', set_autorun(STOCK_SM, 'stage_ir', 'no'),
         'Service stage_wifi would wait for stage_ir, which does not start'),
    # (y) a running foreign service that depends on jcitv while TV is chosen.
    Wait('y-running-tv-dependent', add_services(STOCK_SM, stub('foreign_tv_app', ['jcitv'])),
         'Service foreign_tv_app would wait for jcitv, which does not start', TV),
    Wait('y-running-tv-dependent-everything', add_services(STOCK_SM, stub('foreign_tv_app', ['jcitv'])),
         'Service foreign_tv_app would wait for jcitv, which does not start', EVERYTHING),
]


def test_t6_waits_the_install_would_create(box):
    """T6 waits the install would create: the state is reported as it is (uninstalled); the
    prerequisites block the install before anything is saved."""
    for case in WAITS:
        write(box.sm, case.text)
        write(org(box.sm), STOCK_SM)
        box.usb_status(case.selection, 'uninstalled')
        result = box.worker_preflight(case.selection)
        expected = f'block\t{case.reason}. Nothing was changed.\n'
        assert result.returncode == 1 and result.stdout == expected, (case.id, result.stdout, result.stderr)
        result = box.install(case.selection, code=None)
        assert case.reason in result.stdout + result.stderr, (case.id, result.stdout, result.stderr)
        assert box.sm.read_text() == case.text and not box.has_receipt(), case.id
        # Stitcher alone makes no wait.
        result = box.worker_preflight(STITCHER)
        assert result.returncode == 0, (case.id, result.stdout)
        box.restore_stock()


# A foreign sm.conf that the edit does not make worse.
Accepted = namedtuple('Accepted', 'id selection text')
ACCEPTED = [
    # A service that does not start may depend on Aha.
    Accepted('u-idle-aha-dependent', AHA, add_services(STOCK_SM, stub('foreign_idle', ['blm_ira_aha'], 'no'))),
    # Also when it does not start by an autorun="no" <services> default.
    Accepted('u-idle-by-default-aha-dependent', AHA,
             add_services(STOCK_SM, stub('foreign_idle', ['blm_ira_aha'], None))
             .replace('    <services>\n', '    <services autorun="no">\n', 1)),
    # A service that already waits for a foreign service that does not start is left as it is.
    Accepted('u-existing-foreign-wait', STITCHER,
             add_services(STOCK_SM, stub('foreign_off', (), 'no'), stub('waiter', ['foreign_off']))),
    Accepted('u-stage-ir-idle-without-aha', STITCHER, set_autorun(STOCK_SM, 'stage_ir', 'no')),
    # (y) an idle service may depend on jcitv; a running one may while TV is not chosen.
    Accepted('y-idle-tv-dependent', TV, add_services(STOCK_SM, stub('foreign_tv_idle', ['jcitv'], 'no'))),
    Accepted('y-idle-tv-dependent-everything', EVERYTHING,
             add_services(STOCK_SM, stub('foreign_tv_idle', ['jcitv'], 'no'))),
    Accepted('y-running-tv-dependent-without-tv', AHA_STITCHER,
             add_services(STOCK_SM, stub('foreign_tv_app', ['jcitv']))),
]


def test_t6_accepted_foreign_states(box):
    """T6(u) foreign states the edit does not make worse are accepted, and uninstall gives them back exactly."""
    for case in ACCEPTED:
        write(box.sm, case.text)
        write(org(box.sm), STOCK_SM)
        box.install(case.selection)
        assert box.sm.read_text() == model_sm(case.text, case.selection), case.id
        box.uninstall()
        assert box.sm.read_text() == case.text and not box.has_receipt(), case.id
        box.restore_stock()


def stop_stage_ir(text):
    """stage_ir no longer starts."""
    return set_autorun(text, 'stage_ir', 'no')


def add_late_services(text):
    """A running service that waits for stage_ir, and an idle one that depends on Aha."""
    return add_services(text, stub('late_radio', ['stage_ir']), stub('late_waiter', ['blm_ira_aha'], 'no'))


LateEdit = namedtuple('LateEdit', 'id selection edit')
LATE_EDITS = [
    LateEdit('w-stage-ir-stopped', AHA, stop_stage_ir),
    LateEdit('w-services-added', AHA, add_late_services),
]


def test_t6_late_foreign_edits(box):
    """T6(w) a foreign edit made after the install that would make a service wait for an OEM line:
    uninstall still puts the OEM lines back (its final check sees the OEM state again)."""
    for case in LATE_EDITS:
        box.install(case.selection)
        write(box.sm, case.edit(model_sm(STOCK_SM, case.selection)))
        box.uninstall()
        assert box.sm.read_text() == case.edit(STOCK_SM) and not box.has_receipt(), case.id
        box.restore_stock()
    # The other files are given back too.
    box.install(AHA)
    write(box.sm, stop_stage_ir(model_sm(STOCK_SM, AHA)))
    box.uninstall()
    assert box.sm.read_text() == stop_stage_ir(STOCK_SM) and box.target_texts()[1:] == [STOCK_WCP, STOCK_JS]
    box.restore_stock()


BrokenTable = namedtuple('BrokenTable', 'id old new reason')
BROKEN_TABLES = [
    BrokenTable('v-hunk-tag-without-unit', "'offboard  -", "'offboardx -", 'The unit table does not match'),
    BrokenTable('v-row-not-in-filter-list', "disable_pandora   pandora'", "disable_pandora   pandoraone'",
                'The unit table does not match'),
    BrokenTable('v-unknown-setting', "'pandora   disable_pandora ", "'pandora   disable_pandorax", 'disable_pandorax'),
]


def test_t6_unit_table(box):
    """T6(v) the unit table in run.sh must match the assets and the settings; otherwise nothing is written."""
    worker = box.folder / 'run.sh'
    for case in BROKEN_TABLES:
        assert RUN_SH.count(case.old) == 1, case.id
        write(worker, RUN_SH.replace(case.old, case.new))
        result = box.install(AHA_STITCHER, code=None)
        box.assert_stock()
        assert not box.has_receipt(), case.id
        assert case.reason in result.stdout + result.stderr, (case.id, result.stdout, result.stderr)
    write(worker, RUN_SH)


def test_t6_stale_settings_uninstall(box):
    """T6(k): settings say Aha only, the bytes say Aha+Stitcher+offboard: uninstall must refuse."""
    box.install(AHA)
    write(box.sm, model_sm(STOCK_SM, AHA_STITCHER))
    result = box.uninstall(code=None)
    assert UNKNOWN_EDIT in box.report_log(result), result.stderr
    assert box.sm.read_text() == model_sm(STOCK_SM, AHA_STITCHER) and box.has_receipt()
    write(box.sm, model_sm(STOCK_SM, AHA))
    box.uninstall()
    box.assert_stock()


def test_t6_tv_already_off(box):
    """T6(y) jcitv already stopped by another tool while only TV is chosen: the install is refused and
    nothing is written."""
    foreign = STOCK_SM.replace(TV_ON, TV_OFF)
    write(box.sm, foreign)
    write(org(box.sm), STOCK_SM)
    box.install(TV, code=None)
    assert box.target_texts() == [foreign, STOCK_WCP, STOCK_JS] and not box.has_receipt()
    assert not org(box.wcp).exists() and not org(box.js).exists()
    box.restore_stock()


def with_first_hunk(patch, hunk):
    """The patch with one more hunk before its first one."""
    head = '--- target.data\n+++ target.data\n'
    assert patch.startswith(head)
    return head + hunk + patch[len(head):]


JS_LINES = STOCK_JS.splitlines(keepends=True)
SM_LINES = STOCK_SM.splitlines(keepends=True)
assert SM_LINES[3] == '    <services>\n'
# A changed asset on the USB stick (the asset pin covers only the repository copy).
BadAsset = namedtuple('BadAsset', 'id asset text selection reason')
BAD_ASSETS = [
    # One more changed line in systemApp.js: the filter scan stays consistent, the line count does not change.
    BadAsset('x-js-second-changed-line', 'systemApp.js.patch',
             with_first_hunk(JS_PATCH, '@@ -1,2 +1,2 @@\n-' + JS_LINES[0] + '+var rows  = [\n ' + JS_LINES[1]),
             AHA, 'The prepared systemApp.js changes more than one line.'),
    # One more line in systemApp.js: the line count changes.
    BadAsset('x-js-added-line', 'systemApp.js.patch',
             with_first_hunk(JS_PATCH, '@@ -1,2 +1,3 @@\n ' + JS_LINES[0] + '+var extra = 1;\n ' + JS_LINES[1]),
             PANDORA, 'The prepared systemApp.js is not consistent.'),
    # One more Stitcher hunk in sm.conf: its anchor turns as expected, but a comment is added.
    BadAsset('x-sm-structure-changed', 'sm.conf.patch',
             with_first_hunk(SM_PATCH, '@@ -3,3 +3,3 @@ stitcher\n ' + SM_LINES[2] + '-' + SM_LINES[3]
                             + '+    <services><!-- extra -->\n ' + SM_LINES[4]),
             STITCHER, 'The prepared sm.conf is not consistent.'),
]


def test_t6_changed_usb_assets(box):
    """T6(x) the validator refuses a prepared patch that changes more than the chosen lines; nothing is written."""
    for case in BAD_ASSETS:
        asset = box.folder / 'assets' / case.asset
        write(asset, case.text)
        result = box.install(case.selection, code=None)
        box.assert_stock()
        assert not box.has_receipt(), case.id
        output = result.stdout + result.stderr
        if 'Reports: ' in result.stderr:
            output += box.report_log(result)
        assert case.reason in output, (case.id, result.stdout, result.stderr)
        shutil.copyfile(TWEAK / 'assets' / case.asset, asset)


# --- T9, T10: reflash and Restore hooks, rollback and partial state -----------------------------------------


def test_t9_reflash_and_restore_hooks(box):
    """T9: reflash and Restore hooks."""
    # A reflash puts the stock files back under an installed package.
    box.install(ALL_THREE)
    for target, original in zip(box.targets, STOCK_TEXTS):
        write(target, original)
    result = box.installer(['system-check'])
    assert 'mode\tpost_reflash' in result.stdout, result.stdout
    for target in box.targets:
        org(target).unlink()
    shutil.rmtree(box.store / ID)
    # Restore: finish fails while systemApp.js is not back yet, and passes once every file is.
    box.install(PANDORA_STITCHER)
    box.write_reset_hook()
    box.reset_hook('check')
    box.reset_hook('prepare')
    for target in box.targets[:2]:
        shutil.copyfile(org(target), target)
    box.reset_hook('finish', 1)
    shutil.copyfile(org(box.js), box.js)
    box.reset_hook('finish')
    for target in box.targets:
        org(target).unlink()
    shutil.rmtree(box.store / ID)
    box.assert_stock()


def test_t10_rollback_and_partial_state(box):
    """T10: a failed second write rolls back; a hand-made mixed state is broken and Uninstall repairs it."""
    with box.failing(box.mv_fail):
        box.install(AHA_STITCHER, code=None)
    texts = box.target_texts()
    assert texts == STOCK_TEXTS, [text == stock for text, stock in zip(texts, STOCK_TEXTS)]
    # The controller keeps the failed receipt; the saved uninstaller clears it.
    assert 'state=failed' in (box.store / ID / 'state.conf').read_text()
    box.uninstall()
    box.assert_stock()
    assert not box.has_receipt()
    box.install(AHA_STITCHER)
    write(box.wcp, STOCK_WCP)
    result = box.saved_status('broken')
    assert 'Partial component installation' in result.stderr
    box.uninstall()
    box.assert_stock()


# --- T7: neighbour tweaks that patch the same files ---------------------------------------------------------

NEIGHBOURS = ['tplink-rtl8811au', 'lvds-handshake-fix']
CFG80211_PATH = '/lib/modules/3.0.35/kernel/net/wireless/cfg80211.ko'
CFG80211_MD5 = '7fc7fe6f63774b82465318ee86fd6542'
LVDS_NATIVES = [
    ('/jci/system/svcjciblmsystem.so', '99e69bc2ce43e73be2f6001d9eec6a83'),
    ('/jci/lib/libjcilvds_client.so', '3e8fbfa2870ce3f54ff26cb2934ba0b6'),
    ('/jci/lvds/lvds_service', '1d3e74362d4a97814a9f0fb316ff583f'),
]
STITCHER_SERVER_OFF = 'name="irsstitcher_server" path="/jci/irs/irsstitcher_server" autorun="no"'


def copy_tplink(box):
    """The real tplink-rtl8811au package, with a synthetic cfg80211 module and fake log, Wi-Fi and USB paths."""
    cfg80211 = box.internal / 'cfg80211.ko'
    write(cfg80211, 'synthetic cfg80211 module\n')
    tplink = box.install_tweak('tplink-rtl8811au', [
        (CFG80211_PATH, bp(cfg80211)),
        (CFG80211_MD5, md5(cfg80211.read_bytes())),
    ])
    for source in [tplink / 'diagnostics.sh', tplink / 'assets/load-wlan1.sh']:
        write(source, source.read_text().replace('/data_persist/log', bp(box.base)))
    worker = (tplink / 'run.sh').read_text()
    worker = worker.replace('MANUAL_DIR=/tmp/mnt/data_persist/wl\n',
                            'MANUAL_DIR=' + shlex.quote(bp(box.base / 'manual-wl')) + '\n')
    worker = worker.replace('USB_DEVICES=/sys/bus/usb/devices\n',
                            'USB_DEVICES=' + shlex.quote(bp(box.devices)) + '\n')
    write(tplink / 'run.sh', worker)


def copy_lvds(box):
    """The real lvds-handshake-fix package, with synthetic native files."""
    natives = {}
    for path, digest in LVDS_NATIVES:
        local = box.internal / Path(path).name
        write(local, 'synthetic ' + path + '\n')
        natives[path] = bp(local)
        natives[digest] = md5(local.read_bytes())
    box.install_tweak('lvds-handshake-fix', natives.items())


def test_t7_neighbour_packages(box):
    """T7: real neighbour packages on the same files, both install and both uninstall orders."""
    copy_tplink(box)
    copy_lvds(box)
    for neighbour in NEIGHBOURS:
        for first, second in [(ID, neighbour), (neighbour, ID)]:
            for removal in [(first, second), (second, first)]:
                order = (neighbour, first, second, removal)
                box.install(tweak=first)
                box.install(tweak=second)
                assert f'{ID}\tinstalled\t' in box.state(), order
                assert f'{neighbour}\tinstalled\t' in box.state(neighbour), order
                box.saved_status('installed')
                for target in [box.sm, box.wcp]:
                    text = target.read_text()
                    assert STITCHER_SERVER_OFF in text, order
                    assert ('name="load_wlan1"' in text) == (neighbour == 'tplink-rtl8811au'), order
                    assert ('lvds_handshake_fix.so' in text) == (neighbour == 'lvds-handshake-fix'), order
                box.uninstall(tweak=removal[0])
                box.uninstall(tweak=removal[1])
                box.assert_stock()


def test_t7_neighbours_with_selections(box):
    """T7 with the TV selections: both install orders; our uninstall leaves the neighbour's edits exactly
    as the neighbour alone made them, and the neighbour still uninstalls to stock."""
    for sel in [AHA_STITCHER_TV, EVERYTHING]:
        for neighbour in NEIGHBOURS:
            box.install(tweak=neighbour)
            alone = box.target_texts()
            box.uninstall(tweak=neighbour)
            box.assert_stock()
            for first, second in [(ID, neighbour), (neighbour, ID)]:
                order = (sel, neighbour, first)
                box.install(sel if first == ID else None, tweak=first)
                box.install(sel if second == ID else None, tweak=second)
                assert box.target_texts() == [model_sm(alone[0], sel), model_sm(alone[1], sel), model_js(sel)], order
                box.saved_status('installed')
                box.uninstall()
                assert box.target_texts() == alone, order
                assert f'{neighbour}\tinstalled\t' in box.state(neighbour), order
                box.uninstall(tweak=neighbour)
                box.assert_stock()


# --- T8: the custom audio order of mzd-tweaks -----------------------------------------------------------------

RESIDENT_JS = ROOT / 'usb/tweaks/mzd-tweaks/assets/resident.js'
# Loads the real resident.js with a fake window whose systemApp builds the Entertainment list with the
# installed filter loop; prints the app names of the list the hooked builder returns.
AUDIO_ORDER_JS = r"""
const fs = require('fs'), vm = require('vm');
const resident = fs.readFileSync(process.argv[2], 'utf8');
const cases = JSON.parse(fs.readFileSync(process.argv[3], 'utf8'));
const results = cases.map(function (c) {
    function systemApp() {}
    systemApp.prototype._buildEntertainmentDataList = new Function(c.body);
    const win = { systemApp: systemApp, MzdGuiResidents: { register: function () {}, log: function () {} } };
    win.window = win;
    vm.runInNewContext(resident, win);
    if (!systemApp.prototype._mzdTweaksHooked) { throw new Error('systemApp was not hooked'); }
    win.mzdTweaks.audio_order_custom = true;
    win.mzdTweaks.audio_order = c.order;
    const app = new systemApp();
    app._masterEntertainmentDataList = { items: c.items };
    return app._buildEntertainmentDataList().items.map(function (item) { return item.appData.appName; });
});
process.stdout.write(JSON.stringify(results));
"""
# (appName, audioSourceId, audio order key, custom position): the disabled rows come first.
AUDIO_ROWS = [
    ('fmradio', 'FMRadio', 'audio_fm_radio', 6),
    ('aharadio', 'AhaRadio', 'audio_aha_radio', 0),
    ('pandora', 'Pandora', 'audio_pandora', 1),
    ('stitcher', 'Stitcher', 'audio_stitcher', 2),
    ('btaudio', 'BTAudio', 'audio_bt_audio', 5),
    ('usba', 'USB_A', 'audio_usb_a', 4),
    ('tv', 'TV', 'audio_tv', 3),
]


def test_t8_custom_audio_order(box):
    """T8: the installed filter with the mzd-tweaks custom audio order (real resident.js in node)."""
    node = shutil.which('node')
    assert node, 'node is required for T8'
    items = [{'appData': {'appName': name, 'audioSourceId': source, 'isVisible': True}}
             for name, source, _, _ in AUDIO_ROWS]
    order = {key: position for _, _, key, position in AUDIO_ROWS}
    cases = []
    expected = []
    for sel in ALL_SELECTIONS:
        box.install(sel)
        text = box.js.read_text()
        box.uninstall()
        box.assert_stock()
        loop = text[text.index('];\n') + 3:]
        cases.append({'body': 'var dataList = { items: [] };\n' + loop + 'return dataList;\n',
                      'items': items, 'order': order})
        off = {name for name, on in zip(['aharadio', 'pandora', 'stitcher', 'tv'], sel) if on}
        expected.append([name for name, _, _, _ in sorted(AUDIO_ROWS, key=lambda row: row[3]) if name not in off])
    script = box.base / 'audio-order.cjs'
    data = box.base / 'audio-order.json'
    write(script, AUDIO_ORDER_JS)
    write(data, json.dumps(cases))
    result = subprocess.run([node, bp(script), bp(RESIDENT_JS), bp(data)], capture_output=True, text=True, timeout=60)
    assert result.returncode == 0, result.stderr
    assert json.loads(result.stdout) == expected, (result.stdout, expected)
    box.checks += 1


# --- Main ---------------------------------------------------------------------------------------------------

# One shared fake CMU: the state carries from one section to the next, so the order matters.
SECTIONS = [
    test_t1_manifest_settings_components,
    test_t3_every_selection,
    test_t4_empty_selection,
    test_t5_detail_view,
    test_t6_blocked_files_and_preflight,
    test_t6_validator_refusals,
    test_t6_waits_the_install_would_create,
    test_t6_accepted_foreign_states,
    test_t6_late_foreign_edits,
    test_t6_unit_table,
    test_t6_stale_settings_uninstall,
    test_t6_tv_already_off,
    test_t6_changed_usb_assets,
    test_t9_reflash_and_restore_hooks,
    test_t10_rollback_and_partial_state,
    test_t7_neighbour_packages,
    test_t7_neighbours_with_selections,
    test_t8_custom_audio_order,
]


def main():
    check_assets()
    with tempfile.TemporaryDirectory(prefix='cmu-disable-services-') as directory:
        box = FakeCmu(Path(directory))
        for section in SECTIONS:
            section(box)
        checks = box.checks
    print('DISABLE_SERVICES_PASSED:', checks, 'real package checks; asset pins and hunk shape, 10 selections against'
          ' an independent model with exact uninstall, empty selection, foreign-edit blocks,'
          ' validator refusals of waits the install would create, foreign waits and idle dependents accepted with'
          ' exact uninstall, unit table against the assets,'
          ' stale-settings uninstall refusal, reflash and reset hooks, rollback and partial state,'
          ' jcitv stopped by another tool and its dependents, changed USB assets refused,'
          ' tplink-rtl8811au and lvds-handshake-fix coexistence in every order and with the TV selections,'
          ' the filter with the mzd-tweaks custom audio order.')


if __name__ == '__main__':
    main()
