#!/usr/bin/env python3
"""Authoring tool: draws the MZD Tweaks main menu icon sets.

Writes the PNG artwork to usb/tweaks/mzd-tweaks/assets/images/icon-sets/ and the
stylesheet usb/tweaks/mzd-tweaks/assets/css/icon-sets.css. Needs rsvg-convert.
Never runs on the CMU.
"""
import math
import pathlib
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
ASSETS = ROOT / 'usb/tweaks/mzd-tweaks/assets'
IMAGES = ASSETS / 'images/icon-sets'
CSS = ASSETS / 'css/icon-sets.css'

CANVAS = 160
SETS = ('line', 'solid', 'tile', 'minimal')
GLYPH_STYLE = {'line': 'line', 'solid': 'fill', 'tile': 'fill', 'minimal': 'minimal'}
COINS = (('app', 'App'), ('ent', 'Ent'), ('com', 'Com'), ('nav', 'Nav'), ('set', 'Set'))
COLORS = (
    ('red', '#f0303a', '#8a0a14'),
    ('blue', '#0099ff', '#0048b3'),
    ('green', '#10dc60', '#00702c'),
    ('orange', '#ff9500', '#b35300'),
    ('purple', '#b020e0', '#5c0080'),
    ('pink', '#ff2d78', '#990038'),
    ('silver', '#d8e2ec', '#6a7684'),
    ('gold', '#ffd700', '#b38f00'),
    ('cyan', '#00e5ff', '#008099'),
)
DIM = '#c9ccd1'
PHONE = ('M6.5 3.5h3l1.5 4l-2 1.5a11 11 0 0 0 6 6l1.5-2l4 1.5v3a2 2 0 0 1-2 2'
         'A16 16 0 0 1 4.5 5.5a2 2 0 0 1 2-2z')
NAV = 'M12 2.5L20 21L12 16.5L4 21Z'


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
    if filled:
        return ('<path fill-rule="evenodd" d="%sM15.2 12a3.2 3.2 0 1 0-6.4 0a3.2 3.2 0 1 0 6.4 0z" %s/>'
                % (GEAR, fill))
    return '<path d="%s" %s/><circle cx="12" cy="12" r="3" %s/>' % (GEAR, stroke, stroke)


def svg(body, defs=''):
    return ('<svg xmlns="http://www.w3.org/2000/svg" width="%d" height="%d" viewBox="0 0 %d %d">'
            '<defs>%s</defs>%s</svg>' % (CANVAS, CANVAS, CANVAS, CANVAS, defs, body))


def glyph_svg(name, style, color):
    size, center_y = (92, 74) if style == 'minimal' else (64, 80)
    inner = glyph(name, style == 'fill', color)
    placed = ('<g transform="translate(%.1f %.1f) scale(%.4f)">%s</g>'
              % (80 - size / 2, center_y - size / 2, size / 24, inner))
    if style != 'fill':
        return svg(placed)
    shadow = ('<filter id="s" x="-30%" y="-30%" width="160%" height="160%">'
              '<feGaussianBlur in="SourceAlpha" stdDeviation="2.2"/><feOffset dy="1.5"/>'
              '<feComponentTransfer><feFuncA type="linear" slope="0.55"/></feComponentTransfer>'
              '<feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter>')
    return svg('<g filter="url(#s)">%s</g>' % placed, shadow)


def gradient(top, bottom):
    return ('<linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="%s"/>'
            '<stop offset="1" stop-color="%s"/></linearGradient>' % (top, bottom))


def shape_svg(name, accent):
    if name == 'line':
        if accent:
            return svg('<circle cx="80" cy="80" r="59" fill="#0c0c0e" fill-opacity="0.72" stroke="%s" stroke-width="6"/>'
                       % accent[0])
        return svg('<circle cx="80" cy="80" r="60" fill="#0c0c0e" fill-opacity="0.72" stroke="#b9bcc2" stroke-width="3"/>')
    if name == 'minimal':
        return svg('<rect x="58" y="136" width="44" height="6" rx="3" fill="%s"/>' % accent[0])
    top, bottom = accent if accent else ('#45464c', '#1b1b1f')
    edge = 'stroke="#ffffff" stroke-opacity="%s" stroke-width="2"' % ('0.35' if accent else '0.12')
    if name == 'solid':
        return svg('<circle cx="80" cy="80" r="61" fill="url(#g)" %s/>' % edge, gradient(top, bottom))
    return svg('<rect x="20" y="20" width="120" height="120" rx="31" fill="url(#g)" %s/>' % edge,
               gradient(top, bottom))


def render(name, markup):
    subprocess.run(['rsvg-convert', '-f', 'png', '-o', str(IMAGES / name)],
                   input=markup.encode(), check=True)


def render_images():
    IMAGES.mkdir(parents=True, exist_ok=True)
    for old in IMAGES.glob('*.png'):
        old.unlink()
    for key, _ in COINS:
        render('glyph-line-%s.png' % key, glyph_svg(key, 'line', '#ffffff'))
        render('glyph-fill-%s.png' % key, glyph_svg(key, 'fill', '#ffffff'))
        render('glyph-minimal-%s.png' % key, glyph_svg(key, 'minimal', '#ffffff'))
        render('glyph-minimal-%s-dim.png' % key, glyph_svg(key, 'minimal', DIM))
    for name in SETS:
        if name != 'minimal':
            render('%s-normal.png' % name, shape_svg(name, None))
        for color, top, bottom in COLORS:
            render('%s-%s.png' % (name, color), shape_svg(name, (top, bottom)))


COIN = '.MainMenuCtrl .mzd-coin.mzd-coin > div[class$="%s"]'


def scoped(scopes, tail):
    return ',\n'.join('%s %s' % (scope, tail) for scope in scopes)


def stylesheet():
    every = ['body.mzd-icons.mzd-icons-%s' % name for name in SETS]
    out = ['''/*
 * MZD Tweaks main menu icon sets.
 * Loaded only while an icon set other than the factory one is selected.
 * Generated by development/mzd-tweaks/render-icon-sets.py; edit that file.
 * Opera 12 (Presto) compatible: PNG layers and pseudo-elements only.
 */
''']
    out.append('%s,\n%s {\n'
               '    background-size: 100%% 100%% !important;\n'
               '    background-position: center center !important;\n'
               '    background-repeat: no-repeat !important;\n'
               '}\n' % (scoped(every, COIN % 'Normal'), scoped(every, COIN % 'Focus')))
    out.append('%s {\n'
               '    opacity: 0 !important;\n'
               '    -o-transition: opacity 0.2s linear;\n'
               '    transition: opacity 0.2s linear;\n'
               '}\n' % scoped(every, COIN % 'Focus'))
    out.append('%s {\n    opacity: 1 !important;\n}\n'
               % scoped(every, '.MainMenuCtrl .mzd-coin.mzd-coin.MainMenuCtrlCoinFocus > div[class$="Focus"]'))
    out.append('%s,\n%s {\n'
               '    content: "";\n'
               '    position: absolute;\n'
               '    top: 0;\n'
               '    left: 0;\n'
               '    width: 100%%;\n'
               '    height: 100%%;\n'
               '    background-size: 100%% 100%% !important;\n'
               '    background-position: center center !important;\n'
               '    background-repeat: no-repeat !important;\n'
               '}\n' % (scoped(every, COIN % 'Normal' + ':after'), scoped(every, COIN % 'Focus' + ':after')))
    for name in SETS:
        scope = 'body.mzd-icons.mzd-icons-%s' % name
        style = GLYPH_STYLE[name]
        out.append('\n/* %s */\n' % name.capitalize())
        normal = 'none' if name == 'minimal' else 'url(../images/icon-sets/%s-normal.png)' % name
        out.append('%s %s {\n    background-image: %s !important;\n}\n' % (scope, COIN % 'Normal', normal))
        for color, _, _ in COLORS:
            theme = '' if color == 'red' else '.mzd-theme-%s' % color
            out.append('%s%s %s {\n    background-image: url(../images/icon-sets/%s-%s.png) !important;\n}\n'
                       % (scope, theme, COIN % 'Focus', name, color))
        for key, coin in COINS:
            dim = '-dim' if name == 'minimal' else ''
            out.append('%s .MainMenuCtrl .mzd-coin.mzd-coin > .MainMenuCtrl%sNormal:after {\n'
                       '    background-image: url(../images/icon-sets/glyph-%s-%s%s.png) !important;\n}\n'
                       % (scope, coin, style, key, dim))
            out.append('%s .MainMenuCtrl .mzd-coin.mzd-coin > .MainMenuCtrl%sFocus:after {\n'
                       '    background-image: url(../images/icon-sets/glyph-%s-%s.png) !important;\n}\n'
                       % (scope, coin, style, key))
    return ''.join(out)


def main():
    render_images()
    CSS.write_text(stylesheet())
    total = sum(item.stat().st_size for item in IMAGES.glob('*.png'))
    sys.stdout.write('%d images, %d bytes; %s\n' % (len(list(IMAGES.glob('*.png'))), total, CSS))


if __name__ == '__main__':
    main()
