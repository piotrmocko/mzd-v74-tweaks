#!/usr/bin/env python3
"""Authoring tool: writes the MZD Tweaks icon artwork and its stylesheets.

Writes the glyph and coin PNGs to usb/tweaks/mzd-tweaks/assets/images/icon-sets/
and images/icon-pack/, and the stylesheets css/icon-sets.css and css/icon-pack.css.
The coin colors are read from css/themes/, which also names the coin images.
Needs rsvg-convert, ImageMagick (magick) and pngquant. Never runs on the CMU.
"""
import math
import pathlib
import re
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
THEME_CSS = ASSETS / 'css/themes'

SETS = ('line', 'solid', 'tile', 'minimal')
COINS = (('app', 'App'), ('ent', 'Ent'), ('com', 'Com'), ('nav', 'Nav'), ('set', 'Set'))
# The Settings coin shows the veh glyph while it opens another screen.
GLYPHS = ('app', 'ent', 'com', 'nav', 'set', 'veh')
DOMAIN_ICONS = (('IcnSbnApps', 'app'), ('IcnSbnEnt', 'ent'), ('IcnSbnComm', 'com'),
                ('IcnSbnMap', 'nav'), ('IcnSbnSettings', 'set'))
STOCK_RED = '#f0303a'
WHITE = '#ffffff'
DIM = '#c9ccd1'
RING = '#b9bcc2'
DISC = '#33343a'
INSIDE = '#0c0c0e'
INSIDE_OPACITY = 0.7
PHONE = ('M6.5 3.5h3l1.5 4l-2 1.5a11 11 0 0 0 6 6l1.5-2l4 1.5v3a2 2 0 0 1-2 2'
         'A16 16 0 0 1 4.5 5.5a2 2 0 0 1 2-2z')
NAV = 'M12 2.5L20 21L12 16.5L4 21Z'
HOME = 'M4 11.5L12 4.5L20 11.5V20H4Z'
HOME_FILLED = 'M4 11.5L12 4.5L20 11.5V20H14.6V14H9.4V20H4Z'
GAUGE = 'M5.2 18.2a9 9 0 1 1 13.6 0'
PACK_STYLES = {'solid': 'fill', 'light': 'line'}
# With the original package the styles show the factory section icons, used from the firmware.
STOCK_ICONS = '/jci/gui/common/images/icons/%s.png'
# The factory has no gauge icon, so this one is drawn like its section icons: white, 35px of a
# 37px image, with a hard shadow one pixel to the right and down.
STOCK_ICON_SIZE = (37, 37)
# The factory icons are not centered in their images, mostly because the right and bottom edges
# hold the shadow. Each is moved by this many pixels of its image. The gauge moves like the gear.
STOCK_SHIFT = {'app': (1, 1), 'ent': (0.5, 0), 'com': (0.5, 0), 'nav': (1, 1.5), 'set': (1, 1), 'veh': (1, 1)}
STOCK_HEIGHT = {'nav': 40}
# The glyph size as a part of the coin, and its background-position; Minimal has its own.
GLYPH_BOX = (0.41, (50, 50))
MINIMAL_GLYPH_BOX = (0.57, (50, 38))
STOCK_SHADOW = '#040404'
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
# The factory size of the three middle coins, and the same coin focused (scaled by 1.2).
COIN_SIZE = (142, 152)
COIN_FOCUS_SIZE = (170, 182)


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
        # The hand is a triangle like in stock_gauge(), ending clear of the arc.
        width, hand, hub = (('2.6', 'M10.66 11L16.3 7.5L13.23 13.45Z', '2.1') if filled
                            else ('1.5', 'M11.05 11.4L16.7 7.1L12.88 13.15Z', '1.5'))
        arc = stroke.replace('stroke-width="1.5"', 'stroke-width="%s"' % width)
        return ('<path d="%s" %s/><path d="%s" %s/><circle cx="12" cy="12.4" r="%s" %s/>'
                % (GAUGE, arc, hand, fill, hub, fill))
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


def stock_gauge():
    shape = ('<path d="M6.2 29.3A15.4 15.4 0 1 1 28.8 29.3" fill="none" stroke="%s" stroke-width="4.2"/>'
             '<path d="M15.2 16.6L26.2 9.2L19.6 20.8Z" fill="%s"/><circle cx="17.5" cy="19" r="3.6" fill="%s"/>')
    return ('<g transform="translate(1 1)">%s</g>' % (shape % ((STOCK_SHADOW,) * 3))
            + shape % ((WHITE,) * 3))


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
    render_color(SET_IMAGES / 'stock-veh.png', stock_gauge(), STOCK_ICON_SIZE, STOCK_ICON_SIZE)
    for key in GLYPHS + ('home',):
        for style in PACK_STYLES.values():
            render(PACK_IMAGES / ('%s-%s.png' % (style, key)), status_bar(glyph(key, style == 'fill', WHITE)),
                   STATUS_BAR_SIZE, WHITE)
    for stock, name, body, color in status_icons():
        render(PACK_IMAGES / ('%s.png' % name), body, STATUS_ICON_SIZE, color, STATUS_ICON_SIZE)


def coin(shape, color, ring):
    """A whole coin; the edges are smoothed here because the CMU does not smooth CSS shapes."""
    width, height = COIN_SIZE
    left, top = width * 0.11, width * 0.118
    across, down = width / 2 - left, height / 2 - top
    ellipse = '<ellipse cx="%.2f" cy="%.2f" rx="%.2f" ry="%.2f" fill="%s"/>'
    if shape == 'line':
        # The centre is see-through, so the ring has a hole. The disc reaches under the
        # ring by most of a pixel, which leaves no light seam between them.
        circle = 'M%.2f %.2fa%.2f %.2f 0 1 0 %.2f 0a%.2f %.2f 0 1 0 %.2f 0z'
        outline = [circle % (width / 2 - rx, height / 2, rx, ry, 2 * rx, rx, ry, -2 * rx)
                   for rx, ry in ((across, down), (across * ring, down * ring))]
        disc = ellipse % (width / 2, height / 2, across * ring + 0.75, down * ring + 0.75, INSIDE)
        return (disc.replace('/>', ' fill-opacity="%s"/>' % INSIDE_OPACITY)
                + '<path fill-rule="evenodd" d="%s" fill="%s"/>' % (''.join(outline), color))
    shine = ('<radialGradient id="shine"><stop offset="0" stop-color="#fff" stop-opacity="0.26"/>'
             '<stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>')
    if shape == 'tile':
        body = ('<rect x="%.2f" y="%.2f" width="%.2f" height="%.2f" rx="%.2f" ry="%.2f" fill="%%s"/>'
                % (left, top, across * 2, down * 2, width * 0.28 - left, height * 0.28 - top))
    else:
        body = ellipse % (width / 2, height / 2, across, down, '%s')
    return shine + body % color + body % 'url(#shine)'


def render_color(target, body, size, box):
    drawn = subprocess.run(['rsvg-convert', '-f', 'png'], input=svg(body, size, box).encode(),
                           check=True, capture_output=True).stdout
    target.write_bytes(subprocess.run(['pngquant', '--nofs', '--strip', '--speed', '1', '128', '-'],
                                      input=drawn, check=True, capture_output=True).stdout)


def theme_colors():
    """The coin color of every coin image that css/themes/ names, plus Stock Red."""
    colors = {'red': STOCK_RED}
    for theme in sorted(THEME_CSS.glob('theme-*.css')):
        css = theme.read_text()
        color = re.search(r'mzd-icons-minimal\.mzd-theme-\w+ [^{]*\{\s*background-color: (#\w+)', css).group(1)
        name = re.search(r'coin-line-(\w+)\.png', css).group(1)
        if colors.setdefault(name, color) != color:
            raise ValueError('%s: coin image %s has another color' % (theme.name, name))
    return colors


def write_coins():
    colors = theme_colors()
    for shape in COIN_SHAPES:
        render_color(SET_IMAGES / ('coin-%s.png' % shape),
                     coin(shape, RING if shape == 'line' else DISC, 0.945), COIN_SIZE, COIN_SIZE)
        for name, color in colors.items():
            render_color(SET_IMAGES / ('coin-%s-%s.png' % (shape, name)), coin(shape, color, 0.895),
                         COIN_FOCUS_SIZE, COIN_SIZE)


COIN_SHAPES = ('line', 'solid', 'tile')
LAYER = '.MainMenuCtrl .mzd-coin > %s'


def rule(selectors, declarations):
    body = ''.join('    %s: %s !important;\n' % item for item in declarations)
    return '%s {\n%s}\n' % (',\n'.join(selectors), body)


def glyph_size(box):
    return '%d%% %d%%' % ((round(box[0] * 100),) * 2)


def stock_position(key, box):
    part, base = box
    size = (STOCK_ICON_SIZE[0], STOCK_HEIGHT.get(key, STOCK_ICON_SIZE[1]))
    # A background-position percentage counts the free space around the image.
    return ' '.join('%.1f%%' % (base[axis] + 100 * STOCK_SHIFT[key][axis] / size[axis] * part / (1 - part))
                    for axis in (0, 1))


def sets_stylesheet():
    every = 'body.mzd-icon-pack.mzd-icons'
    minimal = every + '.mzd-icons-minimal'
    normal = LAYER % 'div[class$="Normal"]'
    focus = LAYER % 'div[class$="Focus"]'
    out = ['''/*
 * MZD Tweaks main menu icon styles.
 * Loaded only while a modern style is selected.
 * Generated by development/mzd-tweaks/render-icon-sets.py; edit that file.
 * A coin is one image and its glyph is the :after element on top of it. The CMU
 * does not smooth the edges of shapes drawn with CSS, so only the straight
 * underline of Minimal is drawn that way.
 * The style sets the shape; the icons package picks the glyphs: filled, outline or, with
 * the original package, the factory section icons of the status bar.
 * The color here is for Stock Red; every other theme sets its own in css/themes/.
 * .mzd-icon-pack is always set together with .mzd-icons; naming both makes these rules
 * outrank the factory and theme coin styles.
 */
''']
    out.append('%s %s {\n    opacity: 0 !important;\n    -o-transition: opacity 0.2s linear;\n'
               '    transition: opacity 0.2s linear;\n}\n' % (every, focus))
    out.append(rule(['%s .MainMenuCtrl .mzd-coin.MainMenuCtrlCoinFocus > div[class$="Focus"]' % every],
                    [('opacity', '1')]))
    out.append(rule(['%s %s' % (every, normal), '%s %s' % (every, focus)], [
        ('background-repeat', 'no-repeat'),
        ('background-position', 'center center'),
        ('background-size', '100% 100%'),
    ]))
    out.append('/* Glyphs */\n')
    out.append('%s %s:after,\n%s %s:after {\n    content: "";\n    position: absolute;\n    top: 0;\n    left: 0;\n'
               '    width: 100%%;\n    height: 100%%;\n    background-repeat: no-repeat !important;\n'
               '    background-position: center center !important;\n    background-size: %s !important;\n}\n'
               % (every, normal, every, focus, glyph_size(GLYPH_BOX)))
    out.append(rule(['%s %s:after' % (minimal, normal), '%s %s:after' % (minimal, focus)],
                    [('background-position', '%d%% %d%%' % MINIMAL_GLYPH_BOX[1]),
                     ('background-size', glyph_size(MINIMAL_GLYPH_BOX))]))
    for pack, style in PACK_STYLES.items():
        for coin_class, key, name in [('', key, name) for key, name in COINS] + [('.mzd-coin-vehicle', 'veh', 'Set')]:
            layer = LAYER % ('.MainMenuCtrl%s' % name)
            scope = '%s.mzd-icon-pack-%s ' % (coin_class, pack)
            out.append(rule(['%s%s%sNormal:after' % (every, scope, layer), '%s%s%sFocus:after' % (every, scope, layer)],
                            [('background-image', 'url(../images/icon-sets/%s-%s.png)' % (style, key))]))
            out.append(rule(['%s%s%sNormal:after' % (minimal, scope, layer)],
                            [('background-image', 'url(../images/icon-sets/%s-%s-dim.png)' % (style, key))]))
    out.append('/* Original package */\n')
    stock_icons = dict((key, stock_icon) for stock_icon, key in DOMAIN_ICONS)
    for coin_class, key, name in [('', key, name) for key, name in COINS] + [('.mzd-coin-vehicle', 'veh', 'Set')]:
        scope = '%s.mzd-icon-pack-stock %s' % (coin_class, LAYER % ('.MainMenuCtrl%s' % name))
        image = STOCK_ICONS % stock_icons[key] if key in stock_icons else '../images/icon-sets/stock-veh.png'
        out.append(rule(['%s%sNormal:after' % (every, scope), '%s%sFocus:after' % (every, scope)],
                        [('background-image', 'url(%s)' % image),
                         ('background-position', stock_position(key, GLYPH_BOX))]))
        out.append(rule(['%s%sNormal:after' % (minimal, scope), '%s%sFocus:after' % (minimal, scope)],
                        [('background-position', stock_position(key, MINIMAL_GLYPH_BOX))]))
    # The other packages have dimmed images for this; the factory icons are white only.
    out.append(rule(['%s.mzd-icon-pack-stock %s:after' % (minimal, normal)], [('opacity', '0.8')]))
    out.append('/* Coins */\n')
    for shape in COIN_SHAPES:
        scope = '%s.mzd-icons-%s' % (every, shape)
        out.append(rule(['%s %s' % (scope, normal)],
                        [('background-image', 'url(../images/icon-sets/coin-%s.png)' % shape)]))
        out.append(rule(['%s %s' % (scope, focus)],
                        [('background-image', 'url(../images/icon-sets/coin-%s-red.png)' % shape)]))
    out.append(rule(['%s %s' % (minimal, normal), '%s %s' % (minimal, focus)], [('background-image', 'none')]))
    out.append(rule(['%s %s' % (minimal, focus)], [
        ('box-sizing', 'border-box'),
        ('padding', '94% 36% 8.8% 36%'),
        ('border-radius', '3px'),
        ('background-clip', 'content-box'),
        ('background-color', STOCK_RED),
    ]))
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
    write_coins()
    SET_CSS.write_text(sets_stylesheet())
    PACK_CSS.write_text(pack_stylesheet())
    images = list(SET_IMAGES.glob('*.png')) + list(PACK_IMAGES.glob('*.png'))
    total = sum(item.stat().st_size for item in images)
    sys.stdout.write('%d images, %d bytes\n' % (len(images), total))


if __name__ == '__main__':
    main()
