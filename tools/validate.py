"""PR entrypoint: metadata, syntax and developer test coverage."""
from pathlib import Path
import os
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
USB = ROOT / 'usb'
SUPPORTED_FIRMWARES = {'74.00.324', '74.00.331', '74.00.332', '74.00.333'}
SHELL = 'C:/Program Files/Git/bin/bash.exe' if os.name == 'nt' else '/bin/sh'
sys.path.insert(0, str(ROOT / 'tests/contract'))
from cases import CASES

def require(ok, message):
    if not ok:
        raise SystemExit(message)

from manifest import read as read_manifest

# GUI API level of the shipped provider (api= in api.conf). A tweak declares the lowest level it
# needs in gui_api. Level 1 is a provider from before the integer level (capabilities unknown), so
# every shared feature that existed then needs level 2; add a row per later provider bump.
_api_lines = [line[4:] for line in (USB / 'lib/gui-runtime/api.conf').read_text().splitlines() if line.startswith('api=')]
require(len(_api_lines) == 1 and re.fullmatch(r'[1-9][0-9]*', _api_lines[0]) is not None, 'lib/gui-runtime/api.conf must contain one api=<positive integer> line')
GUI_API_LEVEL = int(_api_lines[0])
# Level 6 moved the shared runtime and modules to data_persist (Factory Reset safe).
GUI_STORAGE_FEATURE = (6, re.compile(r'/data_persist/mzd-tweaks/gui/'))
GUI_FEATURES = [
    (2, re.compile(r'MzdSettings(Host|View)|createNativeMenu|onServiceRequest|MzdGuiModule\.request|\bsdk\.request\b|onSuspend|onResume')),
    (3, re.compile(r'Global\.IntentHome|\bIntentHome\b|action\s*===?\s*[\'"]home[\'"]|\bhome\s*:\s*true\b|\bapi\.home\b|audio_order|_masterEntertainmentDataList|\bonLeave\b|\brightSpinner\b')),
    (4, re.compile(r'Dialog3(?:Tmplt)?|\bdialog\s*:\s*true\b|[-_]native[-_]dialog\b')),
    (5, re.compile(r'(?<!service\.)request\s*\(\s*[\'"]save[\'"]\s*,\s*\{|type\s*:\s*[\'"](?:section|enumBool|choice)[\'"]|\bloadStylesheet\b|\bwrite_atomic\b')),
    GUI_STORAGE_FEATURE,
    (7, re.compile(r'\bitemStyle\s*:\s*[\'"]style09[\'"]|\bsplit\s*:')),
]
# Asset types that may reference the shared runtime or module URLs.
GUI_URL_ASSETS = ('*.js', '*.html', '*.css')

manifests = {}
for folder in sorted((USB / 'tweaks').iterdir()):
    if not folder.is_dir():
        continue
    require((folder / 'manifest.conf').is_file(), 'Unexpected folder under tweaks/: ' + folder.name)
    m = read_manifest(folder / 'manifest.conf')
    require(m['id'] == folder.name, 'Manifest ID/folder mismatch: ' + folder.name)
    require((m['firmware'] == ['any'] and m['type'] == 'command') or (m['firmware'] and set(m['firmware']) <= SUPPORTED_FIRMWARES), 'Unsupported firmware version in manifest: ' + folder.name)
    require(m['id'] in CASES, 'Register entrypoint tests in tests/contract/cases.py: ' + m['id'])
    if m.get('reset_entrypoint'):
        require((folder / m['reset_entrypoint']).is_file() and not (folder / m['reset_entrypoint']).is_symlink(), 'Reset hook missing or linked: ' + folder.name)
    if m['type'] in ['service', 'files', 'gui-extension']:
        require(m.get('reset_entrypoint') == 'reset.sh', 'Managed persistent extras require a reset hook: ' + folder.name)
    if m.get('gui_entrypoint'):
        require((folder / m['gui_entrypoint']).is_file() and not (folder / m['gui_entrypoint']).is_symlink(), 'GUI entrypoint missing or linked: ' + folder.name)
    for key in ['gui_resident', 'gui_service', 'gui_translations']:
        if m.get(key):
            require((folder / m[key]).is_file() and not (folder / m[key]).is_symlink(), 'GUI asset missing or linked: ' + folder.name + ' (' + key + ')')
    if m.get('gui_api'):
        require(re.fullmatch(r'[1-9][0-9]*', m['gui_api']) is not None, 'gui_api must be a positive integer: ' + folder.name)
        level = int(m['gui_api'])
        require(level <= GUI_API_LEVEL, 'gui_api ' + str(level) + ' is above the shipped GUI API ' + str(GUI_API_LEVEL) + ': ' + folder.name)
        needed = 1
        if any(m.get(k) for k in ['gui_resident', 'gui_service', 'gui_translations']) or any(k.startswith('config.') for k in m):
            needed = 2
        for script in (folder / 'assets').rglob('*.js'):
            text = script.read_text(encoding='utf-8')
            for feature_level, pattern in GUI_FEATURES:
                if pattern.search(text):
                    needed = max(needed, feature_level)
        for kind in GUI_URL_ASSETS:
            for asset in (folder / 'assets').rglob(kind):
                text = asset.read_text(encoding='utf-8')
                require('/data/integration/mzd-gui-' not in text, 'Legacy shared GUI path (use /data_persist/mzd-tweaks/gui/): ' + str(asset.relative_to(USB)))
                if GUI_STORAGE_FEATURE[1].search(text):
                    needed = max(needed, GUI_STORAGE_FEATURE[0])
        require(level >= needed, 'gui_api must be at least ' + str(needed) + ' for the shared GUI features this tweak uses: ' + folder.name)
    for key, val in m.items():
        if key.startswith('config.') and key.endswith('.source') and val != '-':
            require((folder / val).exists() and not (folder / val).is_symlink(), 'Config template source missing or linked: ' + folder.name + ' (' + val + ')')
    for key, val in m.items():
        if key.startswith('setting.') and key.endswith('.asset_dir'):
            options = m[key[:-len('asset_dir')] + 'options'].split()
            choices = folder / 'assets' / val
            require(choices.is_dir() and sorted(p.name for p in choices.iterdir() if p.is_dir()) == sorted(options),
                    'Expected one folder per option in assets/' + val + ' of ' + folder.name)
    source = (folder / 'run.sh').read_text(encoding='utf-8')
    require(('mzd_manifest_load "$HERE/manifest.conf"' in source or (m['type']=='gui-extension' and 'mzd_gui_main "$@"' in source) or (CASES[m['id']] == 'export-command' and 'mzd_export_main "$@"' in source) or (m.get('shim_asset') and 'mzd_shim_main "$@"' in source) or (m.get('components') and 'mzd_bundle_main "$@"' in source)), 'Worker must load its manifest: ' + folder.name)
    require(not re.search(r'^(ID|FIRMWARE|APP|ORIGINAL|LOCK|REQUIRES|CONFLICTS)=', source, re.M),
            'Do not duplicate manifest configuration in run.sh: ' + folder.name)
    require(not re.search(r'(^|\n|;)\s*(/jci/tools/)?(reboot|jci-dialog)(?=\s|$)', '\n'.join(line for line in source.splitlines() if not line.lstrip().startswith('#'))),
            'Workers must not open dialogs or reboot: ' + folder.name)
    for patch in sorted((folder / 'assets').rglob('*.patch')):
        headers = [line for line in patch.read_text(encoding='utf-8').splitlines() if line.startswith(('--- ', '+++ '))]
        require(headers == ['--- target.data', '+++ target.data'], 'Patch must target only target.data: ' + folder.name)
    manifests[m['id']] = m
# Removed from the USB drive but possibly still installed on cars; valid only in conflicts=.
RETIRED_TWEAKS = {'remove-safety-warnings'}
require(not RETIRED_TWEAKS & set(manifests), 'A retired tweak ID must not be reused.')
for id_, m in manifests.items():
    for other in m['requires'] + m['conflicts']:
        known = other in manifests or (other in RETIRED_TWEAKS and other in m['conflicts'])
        require(known and other != id_, 'Invalid dependency/conflict for ' + id_)
    paths_file = USB / 'tweaks' / id_ / 'managed-paths.tsv'
    for line in paths_file.read_text(encoding='utf-8').splitlines() if paths_file.is_file() else []:
        columns = line.split('\t')
        require(len(columns) in (2, 3), 'Expected two or three columns in managed-paths.tsv of ' + id_ + ': ' + line)
        if len(columns) == 3:
            setting, _, value = columns[2].partition('=')
            kind = m.get('setting.' + setting + '.type')
            allowed = ['true', 'false'] if kind == 'boolean' else m.get('setting.' + setting + '.options', '').split()
            require(setting in m.get('settings', '').split() and value in allowed, 'Unknown setting value in managed-paths.tsv of ' + id_ + ': ' + columns[2])
    require(not set(m['requires']) & set(m['conflicts']), 'A required tweak cannot also conflict: ' + id_)
def visit(id_, trail):
    require(id_ not in trail, 'Dependency cycle: ' + ' -> '.join(trail + [id_]))
    for dependency in manifests[id_]['requires']:
        visit(dependency, trail + [id_])
for id_ in manifests:
    visit(id_, [])
catalog_path = USB / 'tweaks/restore-system/assets/oem-catalog.tsv'
require(catalog_path.is_file() and not catalog_path.is_symlink(), 'OEM catalog missing or linked: ' + str(catalog_path))
catalog_by_fw_target = {}
catalog_seen = set()
for lineno, line in enumerate(catalog_path.read_text(encoding='utf-8').splitlines(), 1):
    if not line or line.startswith('#'):
        continue
    row = line.split('\t')
    require(len(row) in (3, 4), f'OEM catalog line {lineno}: expected 3 or 4 tab-separated columns')
    fw, target, digest = row[0], row[1], row[2]
    require(fw in SUPPORTED_FIRMWARES, f'OEM catalog line {lineno}: unsupported firmware {fw}')
    require(target.startswith('/'), f'OEM catalog line {lineno}: target must be absolute: {target}')
    require(re.fullmatch(r'[0-9a-f]{32}', digest) is not None, f'OEM catalog line {lineno}: invalid md5: {digest}')
    if len(row) == 4:
        require(re.fullmatch(r'[A-Z0-9][A-Z0-9/,-]*', row[3]) is not None, f'OEM catalog line {lineno}: invalid region: {row[3]}')
    key = (fw, target, digest)
    require(key not in catalog_seen, f'OEM catalog line {lineno}: duplicate entry {key}')
    catalog_seen.add(key)
    catalog_by_fw_target.setdefault((fw, target), set()).add(digest)
for id_, m in manifests.items():
    declared = []
    if m.get('target') and m.get('oem_backup_md5'):
        declared.append((m['target'], m['oem_backup_md5'].split(','), 'manifest.conf'))
    if m.get('components'):
        comp_path = USB / 'tweaks' / id_ / m['components']
        for line in comp_path.read_text(encoding='utf-8').splitlines():
            if not line or line.startswith('#'):
                continue
            cols = line.split('\t')
            if len(cols) >= 5 and cols[0] in ('loader', 'patch') and cols[4] != '-':
                declared.append((cols[1], cols[4].split(','), m['components']))
    for target, hashes, src in declared:
        for digest in hashes:
            require(
                any(digest in catalog_by_fw_target.get((fw, target), set()) for fw in m['firmware']),
                f'{id_} ({src}): {target} OEM hash {digest} missing from oem-catalog.tsv for firmware {m["firmware"]}',
            )
        for fw in m['firmware']:
            require(
                bool(set(hashes) & catalog_by_fw_target.get((fw, target), set())),
                f'{id_} ({src}): {target} has no matching OEM hash in oem-catalog.tsv for firmware {fw}',
            )
IGNORED_DIRS = {
    '.git', '.cache', 'private', 'mzd-emu', '__pycache__',
    'src/mazda/cmu', 'usb/exports', 'usb/installer-logs', 'usb/reports', 'usb/update',
    'development/test-runs/local', 'tests/transport/.test-cache',
}
for dirpath, dirnames, filenames in os.walk(ROOT):
    rel_dir = Path(dirpath).relative_to(ROOT)
    dirnames[:] = sorted(
        d for d in dirnames
        if d not in IGNORED_DIRS and (rel_dir / d).as_posix() not in IGNORED_DIRS
    )
    for name in sorted(filenames):
        if name.endswith('.sh'):
            subprocess.run([SHELL, '-n', str(Path(dirpath) / name)], check=True)
for name in ['server.lua', 'process.lua', 'protocol.lua']:
    require((USB / 'lib/lua-bridge' / name).is_file(), 'Lua transport file missing: ' + name)
require(not (USB / 'bin').exists(), 'Obsolete compiled helpers must not ship.')
require(not (USB / 'transport-backend').exists(), 'The installer uses Lua directly, without a selector.')
require((USB / 'installer.conf').is_file(), 'Installer logging configuration missing.')
require((USB / 'jci-autoupdate').is_file(), 'USB autoupdate marker missing.')
require(len(list(USB.glob('*.up'))) == 1, 'Expected exactly one automatic USB entry file.')
require(not (USB / 'start-ssh.sh').exists() and not (USB / 'mazda.pub').exists(), 'Temporary SSH must not ship.')
print('Validated', len(manifests), 'tweaks, dependency graph, syntax and runnable USB structure.')
