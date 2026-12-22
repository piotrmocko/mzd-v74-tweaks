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

    def transform(text, mode, spec='GPS=UBLOX'):
        # Byte-exact: fixtures and results stay bytes end to end, so a
        # CRLF/CR change cannot be hidden by text-mode normalization.
        src = base / 'in.xml'
        src.write_bytes(text if isinstance(text, bytes) else text.encode())
        r = subprocess.run([SHELL, bp(runner), bp(src), mode, 'jciLDS', spec, 'remove_attr'],
                           capture_output=True)
        assert r.returncode == 0, (r.stdout, r.stderr, mode)
        return r.stdout

    def transform_fails(text, mode, spec='GPS=UBLOX'):
        src = base / 'in.xml'
        src.write_bytes(text if isinstance(text, bytes) else text.encode())
        r = subprocess.run([SHELL, bp(runner), bp(src), mode, 'jciLDS', spec, 'remove_attr'],
                           capture_output=True)
        assert r.returncode != 0, (r.stdout, r.stderr, mode)
        # Fail closed: nothing on stdout, diagnostic on stderr.
        assert r.stdout == b'', (r.stdout, r.stderr, mode)
        assert b'LoaderAttr:' in r.stderr, (r.stdout, r.stderr, mode)
        return r

    # Token at end (EU/NA layout): install removes it, uninstall restores byte-identical.
    eu = stock('/jci/lds/lds ConfigFile=/jci/lds/lds.xml GPS=UBLOX')
    installed = transform(eu, 'install')
    assert b'GPS=UBLOX' not in installed.split(b'<!--')[0]
    assert transform(installed, 'uninstall') == eu.encode()
    checks += 2

    # Token before another argument (JP layout, issue #98).
    jp = stock('/jci/lds/lds ConfigFile=/jci/lds/lds.xml GPS=UBLOX Region=JP')
    installed = transform(jp, 'install')
    assert b'GPS=UBLOX Region=JP' not in installed
    assert b'Region=JP' in installed
    assert transform(installed, 'uninstall') == jp.encode()
    checks += 3

    # Token first.
    first = stock('GPS=UBLOX Region=JP')
    assert transform(transform(first, 'install'), 'uninstall') == first.encode()
    checks += 1

    # Token absent: install marks absent, uninstall restores byte-identical.
    absent = stock('/jci/lds/lds Region=JP')
    installed = transform(absent, 'install')
    assert b'removed_args=absent' in installed
    assert transform(installed, 'uninstall') == absent.encode()
    checks += 2

    # Legacy marker without token index: uninstall appends (old behaviour).
    legacy = stock('/jci/lds/lds Region=JP').replace(
        '">\n', '"> <!-- mzd-attr-GPS:removed_args=UBLOX -->\n', 1)
    restored = transform(legacy, 'uninstall')
    assert b'Region=JP GPS=UBLOX' in restored
    assert b'<!-- mzd-attr-' not in restored
    checks += 2

    # GPS as the only argument.
    only = stock('GPS=UBLOX')
    assert transform(transform(only, 'install'), 'uninstall') == only.encode()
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
    transform_fails(stock('GPS=UBLOX Region=JP\r'), 'install')
    transform_fails(stock(' GPS=UBLOX Region=JP'), 'install')
    transform_fails(stock('GPS=UBLOX Region=JP '), 'install')
    transform_fails(marked('/jci/lds/lds  Region=JP', 'UBLOX:2'), 'uninstall')
    transform_fails(marked('/jci/lds/lds Region=JP\r', 'UBLOX:2'), 'uninstall')
    checks += 7

    # Token values may contain colons: indexed marker splits at the last
    # colon, and a legacy marker equal to the token still appends.
    colon = stock('/jci/lds/lds GPS=12:34 Region=JP')
    installed = transform(colon, 'install', 'GPS=12:34')
    assert b'removed_args=12:34:2' in installed
    assert transform(installed, 'uninstall', 'GPS=12:34') == colon.encode()
    legacy_colon = stock('/jci/lds/lds Region=JP').replace(
        '">\n', '"> <!-- mzd-attr-GPS:removed_args=12:34 -->\n', 1)
    assert b'Region=JP GPS=12:34' in transform(legacy_colon, 'uninstall', 'GPS=12:34')
    checks += 3

    # Token values are data, not regex patterns: metacharacters in the
    # token must match literally and must not match a look-alike token.
    meta = stock('/jci/lds/lds GPS=U.B+LOX Region=JP')
    installed = transform(meta, 'install', 'GPS=U.B+LOX')
    assert b'GPS=U.B+LOX' not in installed.split(b'<!--')[0]
    assert transform(installed, 'uninstall', 'GPS=U.B+LOX') == meta.encode()
    lookalike = stock('/jci/lds/lds GPS=UXBLOX Region=JP')
    installed = transform(lookalike, 'install', 'GPS=U.B+LOX')
    assert b'removed_args=absent' in installed
    assert b'GPS=UXBLOX' in installed
    checks += 3

print('LOADER_ATTR_PASSED:', checks, 'token-position reversibility checks.')
