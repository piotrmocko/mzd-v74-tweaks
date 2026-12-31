#!/usr/bin/env python3
"""Authoring tool: writes the MZD Tweaks icon artwork and its stylesheets.

Writes the glyph PNGs to usb/tweaks/mzd-tweaks/assets/images/icon-sets/ and
images/icon-pack/, and the stylesheets css/icon-sets.css and css/icon-pack.css.
Needs rsvg-convert and ImageMagick (magick). Never runs on the CMU.
"""
import math
import pathlib
import struct
import subprocess
import sys
import zlib

ROOT = pathlib.Path(__file__).resolve().parents[2]
ASSETS = ROOT / 'usb/tweaks/mzd-tweaks/assets'
SET_IMAGES = ASSETS / 'images/icon-sets'
PACK_IMAGES = ASSETS / 'images/icon-pack'
SET_CSS = ASSETS / 'css/icon-sets.css'
PACK_CSS = ASSETS / 'css/icon-pack.css'

SETS = ('line', 'solid', 'tile', 'minimal')
COINS = (('app', 'App'), ('ent', 'Ent'), ('com', 'Com'), ('nav', 'Nav'), ('set', 'Set'))
GLYPHS = ('app', 'ent', 'com', 'nav', 'set', 'veh')
DOMAIN_ICONS = (('IcnSbnApps', 'app'), ('IcnSbnEnt', 'ent'), ('IcnSbnComm', 'com'),
                ('IcnSbnMap', 'nav'), ('IcnSbnSettings', 'set'))
STOCK_RED = '#f0303a'
WHITE = '#ffffff'
DIM = '#c9ccd1'
RING = '#b9bcc2'
DISC = '#33343a'
INSIDE = '#0c0c0e'
PHONE = ('M6.5 3.5h3l1.5 4l-2 1.5a11 11 0 0 0 6 6l1.5-2l4 1.5v3a2 2 0 0 1-2 2'
         'A16 16 0 0 1 4.5 5.5a2 2 0 0 1 2-2z')
NAV = 'M12 2.5L20 21L12 16.5L4 21Z'
HOME = 'M4 11.5L12 4.5L20 11.5V20H4Z'
HOME_FILLED = 'M4 11.5L12 4.5L20 11.5V20H14.6V14H9.4V20H4Z'
GAUGE = 'M5.2 18.2a9 9 0 1 1 13.6 0'
PACK_STYLES = {'solid': 'fill', 'light': 'line'}
STATUS_BAR_SIZE = (37, 37)
STATUS_BAR_SCALE = 1.08
# 800x480 is shown on a 16:9 panel, so pixels are wider than tall.
PIXEL_RATIO = (800 / 480) / (16 / 9)
STATUS_ICON_SIZE = (37, 29)
LOW = '#ff453a'
CHARGED = '#30d158'
BATTERY = (('00', 0.15, LOW), ('01', 0.25, WHITE), ('02', 0.5, WHITE), ('03', 0.75, WHITE),
           ('04', 1, WHITE), ('05', 1, CHARGED))
SIGNAL_BARS = 5
BLUETOOTH = 'M12.5 9.5L23.5 19L18 23.5V5.5L23.5 10L12.5 19.5'
COIN_GLYPH_SIZE = (96, 96)


def gear_path():
    teeth, outer, inner = 8, 9.6, 7.2
    step = math.pi * 2 / teeth
    half = step * 0.22
    points = []
    for index in range(teeth):
        angle = index * step
        for radius, at in ((inner, angle - step / 2 + half * 0.6), (outer, angle - half),
                           (outer, angle + half), (inner, angle + step / 2 - half * 0.6)):
            points.append('%.2f,%.2f' % (12 + radius * math.cos(at), 12 + radius * math.sin(at)))
    return 'M' + 'L'.join(points) + 'Z'


GEAR = gear_path()


def glyph(name, filled, color):
    stroke = 'fill="none" stroke="%s" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"' % color
    fill = 'fill="%s"' % color
    if name == 'app':
        cells = []
        for column in range(3):
            for row in range(3):
                paint = fill if filled else 'fill="none" stroke="%s" stroke-width="1.2"' % color
                cells.append('<rect x="%.1f" y="%.1f" width="4.8" height="4.8" rx="1.3" %s/>'
                             % (3.2 + column * 6.4, 3.2 + row * 6.4, paint))
        return ''.join(cells)
    if name == 'ent':
        if filled:
            return ('<path d="M8 18V5l13-2.4V16h-2V7.2L10 8.9V18z" %s/>'
                    '<circle cx="6.8" cy="18" r="3.1" %s/><circle cx="17.8" cy="16" r="3.1" %s/>'
                    % (fill, fill, fill))
        return ('<path d="M9 18V5.5l11-2V16" %s/><circle cx="6.5" cy="18" r="2.5" %s/>'
                '<circle cx="17.5" cy="16" r="2.5" %s/>' % (stroke, stroke, stroke))
    if name == 'com':
        return '<path d="%s" %s/>' % (PHONE, fill if filled else stroke)
    if name == 'nav':
        if filled:
            return '<path d="%s" %s stroke="%s" stroke-width="1" stroke-linejoin="round"/>' % (NAV, fill, color)
        return '<path d="%s" %s/>' % (NAV, stroke)
    if name == 'home' and filled:
        return ('<path d="%s" %s stroke="%s" stroke-width="1" stroke-linejoin="round"/>'
                % (HOME_FILLED, fill, color))
    if name == 'home':
        return '<path d="%s" %s/>' % (HOME, stroke.replace('stroke-width="1.5"', 'stroke-width="2"'))
    if name == 'veh':
        width = '2.6' if filled else '1.5'
        arc = stroke.replace('stroke-width="1.5"', 'stroke-width="%s"' % width)
        return ('<path d="%s" %s/><path d="M12 13.5L16.4 8" %s/><circle cx="12" cy="13.5" r="%s" %s/>'
                % (GAUGE, arc, arc, '2.1' if filled else '1.3', fill))
    if filled:
        return ('<path fill-rule="evenodd" d="%sM15.2 12a3.2 3.2 0 1 0-6.4 0a3.2 3.2 0 1 0 6.4 0z" %s/>'
                % (GEAR, fill))
    return '<path d="%s" %s/><circle cx="12" cy="12" r="3" %s/>' % (GEAR, stroke, stroke)


def svg(body, size, box=(24, 24)):
    return ('<svg xmlns="http://www.w3.org/2000/svg" width="%d" height="%d" viewBox="0 0 %d %d"'
            ' preserveAspectRatio="none">%s</svg>' % (size[0], size[1], box[0], box[1], body))


def battery(level, color):
    return ('<rect x="6" y="8.5" width="22" height="12" rx="3" fill="none" stroke="%s" stroke-width="1.6"/>'
            '<rect x="29.6" y="12" width="2.2" height="5" rx="1" fill="%s"/>'
            '<rect x="8.6" y="11.1" width="%.2f" height="6.8" rx="1.2" fill="%s"/>'
            % (color, color, 16.8 * level, color))


def signal(lit):
    bars = []
    for index in range(SIGNAL_BARS):
        height = 4 + index * 3.2
        bars.append('<rect x="%.1f" y="%.1f" width="3.4" height="%.1f" rx="1" fill="%s" opacity="%s"/>'
                    % (7 + index * 5, 22.5 - height, height, WHITE, '1' if index < lit else '0.3'))
    return ''.join(bars)


def bluetooth(opacity):
    return ('<path d="%s" fill="none" stroke="%s" stroke-width="1.6" stroke-linejoin="round"'
            ' stroke-linecap="round" opacity="%s"/>' % (BLUETOOTH, WHITE, opacity))


def status_icons():
    icons = [('IcnSbBatt_%s' % state, 'batt-%s' % state, battery(level, color), color)
             for state, level, color in BATTERY]
    icons += [('IcnSbPhoneSignal_%02d' % lit, 'signal-%02d' % lit, signal(lit), WHITE)
              for lit in range(SIGNAL_BARS + 1)]
    icons.append(('IcnSbBluetooth', 'bluetooth', bluetooth('1'), WHITE))
    icons.append(('IcnSbBluetooth_Ds', 'bluetooth-off', bluetooth('0.35'), WHITE))
    return icons


def chunk(kind, data):
    return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data))


def palette_png(size, color, alpha):
    """A 16-entry palette PNG: one color at 16 opacity levels, 4 bits per pixel."""
    width, height = size
    red, green, blue = (int(color[at:at + 2], 16) for at in (1, 3, 5))
    rows = []
    for row in range(height):
        levels = [(value + 8) // 17 for value in alpha[row * width:(row + 1) * width]]
        levels += [0] * (len(levels) % 2)
        rows.append(b'\x00' + bytes(levels[at] << 4 | levels[at + 1] for at in range(0, len(levels), 2)))
    return (b'\x89PNG\r\n\x1a\n'
            + chunk(b'IHDR', struct.pack('>IIBBBBB', width, height, 4, 3, 0, 0, 0))
            + chunk(b'PLTE', bytes((red, green, blue)) * 16)
            + chunk(b'tRNS', bytes(level * 17 for level in range(16)))
            + chunk(b'IDAT', zlib.compress(b''.join(rows), 9))
            + chunk(b'IEND', b''))


def render(target, body, size, color, box=(24, 24)):
    # Opera 12 does not paint an SVG background on the focused, scaled coin, so glyphs ship as PNG.
    drawn = subprocess.run(['rsvg-convert', '-f', 'png'], input=svg(body, size, box).encode(),
                           check=True, capture_output=True).stdout
    alpha = subprocess.run(['magick', 'png:-', '-alpha', 'extract', '-depth', '8', 'gray:-'],
                           input=drawn, check=True, capture_output=True).stdout
    target.write_bytes(palette_png(size, color, alpha))


def status_bar(body):
    return ('<g transform="translate(12 12) scale(%.4f %.4f) translate(-12 -12)">%s</g>'
            % (STATUS_BAR_SCALE * PIXEL_RATIO, STATUS_BAR_SCALE, body))


def write_images():
    for folder in (SET_IMAGES, PACK_IMAGES):
        folder.mkdir(parents=True, exist_ok=True)
        for old in list(folder.glob('*.png')) + list(folder.glob('*.svg')):
            old.unlink()
    for key in GLYPHS:
        render(SET_IMAGES / ('line-%s.png' % key), glyph(key, False, WHITE), COIN_GLYPH_SIZE, WHITE)
        render(SET_IMAGES / ('line-%s-dim.png' % key), glyph(key, False, DIM), COIN_GLYPH_SIZE, DIM)
        render(SET_IMAGES / ('fill-%s.png' % key), glyph(key, True, WHITE), COIN_GLYPH_SIZE, WHITE)
        render(SET_IMAGES / ('fill-%s-dim.png' % key), glyph(key, True, DIM), COIN_GLYPH_SIZE, DIM)
    for key in GLYPHS + ('home',):
        for style in PACK_STYLES.values():
            render(PACK_IMAGES / ('%s-%s.png' % (style, key)), status_bar(glyph(key, style == 'fill', WHITE)),
                   STATUS_BAR_SIZE, WHITE)
    for stock, name, body, color in status_icons():
        render(PACK_IMAGES / ('%s.png' % name), body, STATUS_ICON_SIZE, color, STATUS_ICON_SIZE)


def radial(stops):
    """An ellipse that touches the sides of its box; stops are (color, percent of that ellipse)."""
    legacy = ', '.join('%s %s%%' % (color, ('%.1f' % (at / math.sqrt(2))).replace('.0', '')) for color, at in stops)
    modern = ', '.join('%s %d%%' % (color, at) for color, at in stops)
    return ('-o-radial-gradient(center, ellipse cover, %s)' % legacy,
            'radial-gradient(ellipse closest-side at center, %s)' % modern)


def inside(edge):
    return radial(((INSIDE, 0), (INSIDE, edge), ('rgba(12, 12, 14, 0)', edge + 3)))


SHINE = radial((('rgba(255, 255, 255, 0.26)', 0), ('rgba(255, 255, 255, 0)', 100)))
NO_IMAGE = ('none', 'none')
LAYER = '.MainMenuCtrl .mzd-coin.mzd-coin > %s'
INSET = '11.8% 11%'
UNDERLINE = '94% 36% 8.8% 36%'
SHAPES = {
    'line': {'radius': '50%', 'padding': INSET, 'glyph': '41% 41%', 'at': 'center center',
             'normal': (RING, inside(93)), 'focus': inside(88)},
    'solid': {'radius': '50%', 'padding': INSET, 'glyph': '41% 41%', 'at': 'center center',
              'normal': (DISC, SHINE), 'focus': SHINE},
    'tile': {'radius': '28%', 'padding': INSET, 'glyph': '41% 41%', 'at': 'center center',
             'normal': (DISC, SHINE), 'focus': SHINE},
    'minimal': {'radius': '3px', 'padding': UNDERLINE, 'glyph': '57% 57%', 'at': '50% 38%',
                'normal': ('transparent', NO_IMAGE), 'focus': NO_IMAGE},
}


def rule(selectors, declarations):
    body = ''.join('    %s: %s !important;\n' % item for item in declarations)
    return '%s {\n%s}\n' % (',\n'.join(selectors), body)


def glyph_rule(scope, coin, layer, image, under):
    selector = '%s %s' % (scope, LAYER % ('.MainMenuCtrl%s%s' % (coin, layer)))
    url = 'url(../images/icon-sets/%s)' % image
    values = under[:1] if under[0] == under[1] else under
    return rule([selector], [('background-image', '%s, %s' % (url, value)) for value in values])


def sets_stylesheet():
    every = 'body.mzd-icons'
    normal = LAYER % 'div[class$="Normal"]'
    focus = LAYER % 'div[class$="Focus"]'
    out = ['''/*
 * MZD Tweaks main menu icon styles.
 * Loaded only while a modern icons package and a modern style are selected.
 * Generated by development/mzd-tweaks/render-icon-sets.py; edit that file.
 * The shape of a coin is its background color clipped to the padded, rounded
 * content box, so the theme color is one declaration and only glyphs are images.
 * The style sets the shape; the icons package picks filled or outline glyphs.
 * The color here is for Stock Red; every other theme sets its own in css/themes/.
 * .mzd-coin is doubled so these rules outrank the factory and theme coin styles.
 */
''']
    out.append(rule(['%s %s' % (every, normal), '%s %s' % (every, focus)], [
        ('box-sizing', 'border-box'),
        ('background-repeat', 'no-repeat'),
        ('background-origin', 'border-box, content-box'),
        ('background-clip', 'border-box, content-box'),
    ]))
    out.append('%s %s {\n    opacity: 0 !important;\n    -o-transition: opacity 0.2s linear;\n'
               '    transition: opacity 0.2s linear;\n}\n' % (every, focus))
    out.append(rule(['%s .MainMenuCtrl .mzd-coin.mzd-coin.MainMenuCtrlCoinFocus > div[class$="Focus"]' % every],
                    [('opacity', '1')]))
    out.append('/* The color themes draw the factory glyph over the focused coin. */\n')
    out.append(rule(['%s %s:after' % (every, focus)], [('display', 'none')]))
    out.append(rule(['%s %s' % (every, focus)], [('background-color', STOCK_RED)]))
    for name in SETS:
        shape = SHAPES[name]
        scope = '%s.mzd-icons-%s' % (every, name)
        color, under = shape['normal']
        dim = '-dim' if name == 'minimal' else ''
        out.append('\n/* %s */\n' % name.capitalize())
        out.append(rule(['%s %s' % (scope, normal), '%s %s' % (scope, focus)], [
            ('padding', shape['padding']),
            ('border-radius', shape['radius']),
            ('background-size', '%s, 100%% 100%%' % shape['glyph']),
            ('background-position', '%s, center center' % shape['at']),
        ]))
        out.append(rule(['%s %s' % (scope, normal)], [('background-color', color)]))
        for pack, style in PACK_STYLES.items():
            glyphs = '%s.mzd-icon-pack-%s' % (scope, pack)
            for key, coin in COINS:
                out.append(glyph_rule(glyphs, coin, 'Normal', '%s-%s%s.png' % (style, key, dim), under))
                out.append(glyph_rule(glyphs, coin, 'Focus', '%s-%s.png' % (style, key), shape['focus']))
    return ''.join(out)


def pack_stylesheet():
    every = 'body.mzd-icon-pack'
    out = ['''/*
 * MZD Tweaks icons package: status bar Home button, section, battery, phone
 * signal and Bluetooth icons.
 * Loaded only while a package other than the factory one is selected.
 * Generated by development/mzd-tweaks/render-icon-sets.py; edit that file.
 * The firmware sets these icons as inline background images, so the rules
 * match the file name in the style attribute.
 */
''']
    for pack, style in PACK_STYLES.items():
        scope = '%s-%s' % (every, pack)
        out.append(rule(['%s .StatusBarCtrlHomeBtn' % scope],
                        [('background-image', 'url(../images/icon-pack/%s-home.png)' % style)]))
        for stock, key in DOMAIN_ICONS:
            out.append(rule(['%s .StatusBarCtrlDomainIcon[style*="%s."]' % (scope, stock)],
                            [('background-image', 'url(../images/icon-pack/%s-%s.png)' % (style, key))]))
    for stock, name, body, color in status_icons():
        out.append(rule(['%s .StatusBarCtrlIcon[style*="%s."]' % (every, stock)],
                        [('background-image', 'url(../images/icon-pack/%s.png)' % name)]))
    return ''.join(out)


def main():
    write_images()
    SET_CSS.write_text(sets_stylesheet())
    PACK_CSS.write_text(pack_stylesheet())
    images = list(SET_IMAGES.glob('*.png')) + list(PACK_IMAGES.glob('*.png'))
    total = sum(item.stat().st_size for item in images)
    sys.stdout.write('%d images, %d bytes\n' % (len(images), total))


if __name__ == '__main__':
    main()
