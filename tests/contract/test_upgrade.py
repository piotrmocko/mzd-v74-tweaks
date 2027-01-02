"""Saved GUI tweaks read every installed manifest with the manifest.sh of the release that installed them."""
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
from limits import limit

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools'))
from manifest import parse


def load(reader, manifest):
    return subprocess.run(['/bin/sh', '-c', '. "$1" && mzd_manifest_load "$2"', 'sh', str(reader), str(manifest)],
                          capture_output=True, text=True, timeout=limit(30))


readers = sorted((ROOT / 'tests/fixtures').glob('release-*/lib/manifest.sh'))
assert readers
installable = [path for path in sorted((ROOT / 'usb/tweaks').glob('*/manifest.conf')) if 'install' in parse(path.read_text(encoding='utf-8'))['actions']]
assert installable

for reader in readers:
    release = reader.parents[1].name
    for manifest in installable:
        result = load(reader, manifest)
        assert result.returncode == 0, f'{release} cannot read {manifest.parent.name}: {result.stderr}'

    with tempfile.TemporaryDirectory(prefix='cmu-upgrade-') as directory:
        usb = Path(directory)
        shutil.copytree(ROOT / 'usb/lib', usb / 'lib')
        shutil.copytree(ROOT / 'development/examples/bundle', usb / 'tweaks/bundle-example')
        manifest = usb / 'tweaks/bundle-example/manifest.conf'
        assert load(reader, manifest).returncode == 0, release
        manifest.write_text(''.join(line for line in manifest.read_text().splitlines(keepends=True)
                                    if not line.startswith(('target=', 'oem_backup_md5='))))
        result = load(reader, manifest)
        assert result.returncode != 0 and 'An absolute target is required.' in result.stderr, (release, result.stderr)

print(f'UPGRADE_PASSED: {len(installable)} installable manifests read by {len(readers)} earlier release(s).')
