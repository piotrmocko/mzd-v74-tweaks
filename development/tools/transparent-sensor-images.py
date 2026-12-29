#!/usr/bin/env python3
"""Generate the semi-transparent parking sensor images of the Reverse Camera tweak.

Usage: python3 transparent-sensor-images.py <stock MiniView folder> <output folder>

Needs Pillow. Only the alpha channel is scaled (100% keeps an image as it is, 0% hides it);
size, colors and the 8-bit RGBA format stay the same.
"""
from pathlib import Path
import sys

from PIL import Image

LEVELS = 40, 70  # percent of the stock opacity: background and car, distance bars
BACKGROUND = ['Background_sm', 'Background_sm_4s', 'Car_sm', 'Car_Ds_sm']
BARS = [f'{side}{part}_{level}_sm' for side in ('Front', 'Back')
        for part, count in (('Ctr', 4), ('Lt', 3), ('Rt', 3)) for level in range(1, count + 1)]

source, output = map(Path, sys.argv[1:])
output.mkdir(parents=True, exist_ok=True)
for names, percent in zip((BACKGROUND, BARS), LEVELS):
    for name in names:
        image = Image.open(source / f'{name}.png')
        assert image.mode == 'RGBA', (name, image.mode)
        image.putalpha(image.getchannel('A').point([(a * percent + 50) // 100 for a in range(256)]))
        image.save(output / f'{name}.png', optimize=True)
