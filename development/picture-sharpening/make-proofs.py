#!/usr/bin/env python3
"""Make the before and after pictures in proofs/ from the stock CMU pictures.

    python3 development/picture-sharpening/make-proofs.py GUI OUT

GUI is the jci/gui folder of a Backup System export (jci.zip) of a 74.00 CMU.
The home screen is put together from its pictures at their places on the screen.
Each proof shows the same crop twice, stock on the left and sharpened on the right;
home-screen.png is at real size, the others are enlarged without smoothing so
single pixels can be seen.
"""
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, str(Path(__file__).resolve().parent))
import sharpen  # noqa: E402

MENU = 'apps/system/controls/MainMenu/images/'
# Home screen buttons: picture name and place on the screen (top left), Communication focused.
COINS = [('HomeApps', -35, 332), ('HomeAudio', 105, 224), ('HomeCom_Focus', 330, 193),
         ('HomeNav', 549, 224), ('HomeSet', 721, 332)]


def font(size):
    try:
        return ImageFont.load_default(size)
    except TypeError:               # Pillow before 10.1
        return ImageFont.load_default()


def load(gui, rel, strength):
    im = Image.open(gui / rel)
    im.load()
    if strength:
        amount, pop, aa = sharpen.STRENGTHS[strength]
        im = sharpen.enhance(im, amount, pop, aa)
    return im.convert('RGBA')


def home(gui, sharp):
    screen = load(gui, 'common/images/background.png', 'half' if sharp else None)
    pictures = [(MENU + 'Ellipse.png', 0, 253), (MENU + 'highlights/Glow.png', 219, 42)]
    pictures += [(MENU + 'coins/%s.png' % name, x, y) for name, x, y in COINS]
    for rel, x, y in pictures:
        layer = Image.new('RGBA', screen.size)
        im = load(gui, rel, 'full' if sharp else None)
        layer.paste(im, (x, y), im)
        screen.alpha_composite(layer)
    return screen.convert('RGB')


def left_button(gui, sharp):
    canvas = Image.new('RGBA', (180, 416), (6, 8, 10, 255))
    for rel, x in (('common/controls/LeftBtn/images/BtnLeft_Focus.png', 0),
                   ('common/controls/LeftBtn/images/Numbers_ChromeArc.png', 100)):
        im = load(gui, rel, 'full' if sharp else None)
        canvas.alpha_composite(im, (x, 0))
    return canvas.convert('RGB')


def pair(before, after, box, zoom, right_label):
    w, h = box[2] - box[0], box[3] - box[1]
    pw, ph, gap, top = w * zoom, h * zoom, 12, 34
    sheet = Image.new('RGB', (2 * pw + gap, ph + top), (12, 12, 14))
    draw = ImageDraw.Draw(sheet)
    for i, (im, label) in enumerate(((before, 'Stock'), (after, right_label))):
        x = i * (pw + gap)
        sheet.paste(im.crop(box).resize((pw, ph), Image.NEAREST), (x, top))
        draw.text((x + 6, 6), label, fill=(235, 235, 235), font=font(20))
    return sheet


def main(argv):
    if len(argv) != 2:
        raise SystemExit(__doc__)
    gui, out = Path(argv[0]), Path(argv[1])
    out.mkdir(parents=True, exist_ok=True)
    before, after = home(gui, False), home(gui, True)
    pair(before, after, (340, 196, 500, 316), 3, 'Sharpened').save(out / 'home-button.png', optimize=True)
    pair(before, after, (100, 210, 700, 420), 1, 'Sharpened').save(out / 'home-screen.png', optimize=True)
    pair(left_button(gui, False), left_button(gui, True), (0, 150, 140, 250), 3, 'Sharpened').save(
        out / 'left-button.png', optimize=True)
    bg = 'common/images/background.png'
    pair(load(gui, bg, None).convert('RGB'), load(gui, bg, 'half').convert('RGB'), (420, 300, 620, 420), 3,
         'Sharpened (half)').save(out / 'background.png', optimize=True)
    print('proofs written to %s' % out)


if __name__ == '__main__':
    main(sys.argv[1:])
