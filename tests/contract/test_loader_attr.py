"""loader-attr.awk remove_attr token-position reversibility on synthetic files.

Regression for issue #98: JP sm_WCP.conf has GPS=UBLOX before Region=JP, so
restoring the removed token at the end broke byte-exact reversibility.
"""
from pathlib import Path
import os
import shlex
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[2]
SHELL = 'C:/Program Files/Git/bin/bash.exe' if os.name == 'nt' else '/bin/sh'

def bp(p):
    s = Path(p).resolve().as_posix()
    return '/' + s[0].lower() + s[2:] if len(s) > 1 and s[1] == ':' else s

def write(p, s):
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(s, encoding='utf-8', newline='\n')
    p.chmod(0o755)

checks = 0

def stock(args):
    return ('<services>\n'
            '    <service name="jciLDS" path="/jci/lds/svcjcilds.so" autorun="yes" reset_board="yes" args="' + args + '">\n'
            '    </service>\n'
            '</services>\n')

with tempfile.TemporaryDirectory(prefix='cmu-loader-attr-') as temporary:
    base = Path(temporary)
    runner = base / 'attr-runner.sh'
    write(runner, (
        '. ' + shlex.quote(bp(ROOT / 'usb/lib/shim.sh')) + '\n'
        'ROOT=' + shlex.quote(bp(ROOT / 'usb')) + '\n'
        'mzd_loader_attr_transform "$1" "$2" "$3" "$4" "$5" "${6:-0}"\n'
    ))

    def transform(text, mode):
        src = base / 'in.xml'
        write(src, text)
        r = subprocess.run([SHELL, bp(runner), bp(src), mode, 'jciLDS', 'GPS=UBLOX', 'remove_attr'],
                           capture_output=True, text=True)
        assert r.returncode == 0, (r.stdout, r.stderr, mode)
        return r.stdout

    def transform_fails(text, mode):
        src = base / 'in.xml'
        write(src, text)
        r = subprocess.run([SHELL, bp(runner), bp(src), mode, 'jciLDS', 'GPS=UBLOX', 'remove_attr'],
                           capture_output=True, text=True)
        assert r.returncode != 0, (r.stdout, r.stderr, mode)
        return r

    # Token at end (EU/NA layout): install removes it, uninstall restores byte-identical.
    eu = stock('/jci/lds/lds ConfigFile=/jci/lds/lds.xml GPS=UBLOX')
    installed = transform(eu, 'install')
    assert 'GPS=UBLOX' not in installed.split('<!--')[0]
    assert transform(installed, 'uninstall').encode() == eu.encode()
    checks += 2

    # Token before another argument (JP layout, issue #98).
    jp = stock('/jci/lds/lds ConfigFile=/jci/lds/lds.xml GPS=UBLOX Region=JP')
    installed = transform(jp, 'install')
    assert 'GPS=UBLOX Region=JP' not in installed
    assert 'Region=JP' in installed
    assert transform(installed, 'uninstall').encode() == jp.encode()
    checks += 3

    # Token first.
    first = stock('GPS=UBLOX Region=JP')
    assert transform(transform(first, 'install'), 'uninstall') == first
    checks += 1

    # Token absent: install marks absent, uninstall restores byte-identical.
    absent = stock('/jci/lds/lds Region=JP')
    installed = transform(absent, 'install')
    assert 'removed_args=absent' in installed
    assert transform(installed, 'uninstall') == absent
    checks += 2

    # Legacy marker without token index: uninstall appends (old behaviour).
    legacy = stock('/jci/lds/lds Region=JP').replace(
        '">\n', '"> <!-- mzd-attr-GPS:removed_args=UBLOX -->\n', 1)
    restored = transform(legacy, 'uninstall')
    assert 'Region=JP GPS=UBLOX' in restored
    assert '<!-- mzd-attr-' not in restored
    checks += 2

    # GPS as the only argument.
    only = stock('GPS=UBLOX')
    assert transform(transform(only, 'install'), 'uninstall').encode() == only.encode()
    checks += 1

    def marked(args, marker):
        return stock(args).replace('">\n', '"> <!-- mzd-attr-GPS:removed_args=' + marker + ' -->\n', 1)

    # Indexed marker validation fails closed (no silent drop or legacy fallback).
    transform_fails(marked('/jci/lds/lds Region=JP', 'UBLOX:99'), 'uninstall')
    transform_fails(marked('/jci/lds/lds Region=JP', 'UBLOX:0'), 'uninstall')
    transform_fails(marked('/jci/lds/lds Region=JP', 'UBLOX:x'), 'uninstall')
    transform_fails(marked('/jci/lds/lds Region=JP', 'UBLOX:1:2'), 'uninstall')
    transform_fails(marked('/jci/lds/lds Region=JP', 'OTHER:1'), 'uninstall')
    checks += 5

    # Duplicate token is ambiguous on install and on uninstall.
    transform_fails(stock('GPS=UBLOX Region=JP GPS=UBLOX'), 'install')
    transform_fails(marked('GPS=UBLOX Region=JP', 'UBLOX:2'), 'uninstall')
    checks += 2

    # Whitespace variants cannot round-trip byte-exactly; safely rejected.
    transform_fails(stock('/jci/lds/lds  GPS=UBLOX Region=JP'), 'install')
    transform_fails(stock('/jci/lds/lds\tGPS=UBLOX Region=JP'), 'install')
    transform_fails(marked('/jci/lds/lds  Region=JP', 'UBLOX:2'), 'uninstall')
    checks += 3

print('LOADER_ATTR_PASSED:', checks, 'token-position reversibility checks.')
