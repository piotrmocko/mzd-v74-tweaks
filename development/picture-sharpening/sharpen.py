#!/usr/bin/env python3
"""Sharpen CMU pictures without halos and without stair-stepped edges.

A developer tool: it runs on a computer, never on the CMU. It needs Python 3,
Pillow and NumPy. See README.md in this folder for what it does and the proofs.

    python3 development/picture-sharpening/sharpen.py IN OUT [--strength full|half]

IN and OUT are PNG files, or folders: a folder is processed with its subfolders
and the same layout is written under OUT. OUT must not be inside IN.
"""
import argparse
import sys
from pathlib import Path

import numpy as np
from PIL import Image

# (amount, pop, aa). full: buttons, icons, focus frames. half: photos and backgrounds,
# where full strength makes smoke and gradients look gritty.
STRENGTHS = {'full': (1.2, 0.5, 0.8), 'half': (0.6, 0.25, 0.4)}
LUMA = np.array([0.299, 0.587, 0.114], np.float32)


def _smooth(x, e0, e1):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def _pad(x, width, mode):
    pad = [(width, width), (width, width)] + [(0, 0)] * (x.ndim - 2)
    return np.pad(x, pad, mode=mode)


def _blur(x, sigma):
    """Gaussian blur; the border is mirrored (edge pixel repeated)."""
    size = int(np.rint(sigma * 8 + 1)) | 1
    r = size // 2
    k = np.exp(-((np.arange(size, dtype=np.float64) - r) ** 2) / (2 * sigma * sigma))
    k = (k / k.sum()).astype(np.float32)
    h, w = x.shape[:2]
    p = _pad(x, r, 'symmetric')
    rows = sum(k[i] * p[i:i + h] for i in range(size))
    return sum(k[i] * rows[:, i:i + w] for i in range(size))


def _sobel(g):
    """Horizontal and vertical 3x3 Sobel, divided by 4 (a step of 1 gives 1)."""
    h, w = g.shape
    p = _pad(g, 1, 'reflect')
    gx = (p[0:h, 2:] - p[0:h, :w]) + 2 * (p[1:h + 1, 2:] - p[1:h + 1, :w]) + (p[2:, 2:] - p[2:, :w])
    gy = (p[2:, 0:w] - p[:h, 0:w]) + 2 * (p[2:, 1:w + 1] - p[:h, 1:w + 1]) + (p[2:, 2:] - p[:h, 2:])
    return gx / 4, gy / 4


def _erode(a):
    """3x3 minimum; pixels outside the picture do not count."""
    h, w = a.shape
    p = _pad(a, 1, 'edge')
    return np.min([p[y:y + h, x:x + w] for y in range(3) for x in range(3)], axis=0)


def _reflect(i, n):
    i = np.where(i < 0, -i - 1, i)
    i = np.where(i >= n, 2 * n - i - 1, i)
    return np.clip(i, 0, n - 1)


def _sample(img, xs, ys):
    """Bilinear sample of img (H, W, C) at float positions; the border is mirrored."""
    h, w = img.shape[:2]
    xs, ys = np.rint(xs * 32) / 32, np.rint(ys * 32) / 32
    x0, y0 = np.floor(xs), np.floor(ys)
    fx, fy = (xs - x0)[..., None], (ys - y0)[..., None]
    x0, y0 = x0.astype(np.int64), y0.astype(np.int64)
    xa, xb = _reflect(x0, w), _reflect(x0 + 1, w)
    ya, yb = _reflect(y0, h), _reflect(y0 + 1, h)
    top = img[ya, xa] * (1 - fx) + img[ya, xb] * fx
    bottom = img[yb, xa] * (1 - fx) + img[yb, xb] * fx
    return top * (1 - fy) + bottom * fy


def enhance(im, amount=1.2, pop=0.5, aa=0.8, limit=0.09):
    """Return a sharpened copy of a Pillow image (RGB stays RGB, everything else becomes RGBA).

    amount: fine detail inside surfaces (chrome, mesh, gradients), capped by limit so no halo forms.
    pop:    a wider pass for depth, also capped.
    aa:     smooths hard edges along the edge only, which removes the stair-steps while the edge
            stays crisp across. Outlines and hard edges are never sharpened.
    """
    rgba = np.asarray(im.convert('RGBA')).astype(np.float32) / 255.0
    rgb, a = rgba[..., :3].copy(), rgba[..., 3].copy()
    w = a[..., None]
    # The colour under (semi)transparent pixels comes from the visible ones next to them, so the
    # filters do not pull in the black of fully transparent pixels.
    den = _blur(a, 2.0)[..., None]
    fill = _blur(rgb * w, 2.0) / np.maximum(den, 1e-4)
    base = rgb * w + fill * (1 - w)
    g = _blur(base @ LUMA, 0.7)
    gx, gy = _sobel(g)
    edge = np.sqrt(gx * gx + gy * gy)
    soft = 1 - _smooth(edge, 0.10, 0.30)                 # 1 on surfaces, 0 on hard edges
    interior = _smooth(_erode(a), 0.6, 1.0)              # 0 on the outline of an icon
    out = rgb.copy()
    if amount:
        d = np.clip(base - _blur(base, 0.8), -limit, limit)
        out += amount * d * (soft * interior)[..., None]
    if pop:
        d = np.clip(base - _blur(base, 3.0), -limit, limit)
        out += pop * d * ((0.4 + 0.6 * soft) * interior)[..., None]
    out = np.clip(out, 0, 1)
    if aa:
        pm = np.concatenate([out * w, w], -1)             # premultiplied: outlines are smoothed too
        ax, ay = _sobel(_blur(a, 0.7))
        tx, ty = gx + ax, gy + ay
        mag = np.sqrt(tx * tx + ty * ty)
        tx, ty = -ty / np.maximum(mag, 1e-6), tx / np.maximum(mag, 1e-6)   # along the edge
        h, wd = a.shape
        yy, xx = np.mgrid[0:h, 0:wd].astype(np.float32)
        acc = 2 * pm
        for step, weight in ((0.7, 1.0), (1.4, 0.5)):
            for sign in (1, -1):
                acc = acc + weight * _sample(pm, xx + sign * step * tx, yy + sign * step * ty)
        smoothed = acc / (2 + 2 * 1.0 + 2 * 0.5)
        m = (aa * _smooth(mag, 0.12, 0.35))[..., None]
        pm = pm * (1 - m) + smoothed * m
        na = np.clip(pm[..., 3], 0, 1)
        out = np.where(na[..., None] > 1e-3, pm[..., :3] / np.maximum(na[..., None], 1e-3), rgb)
        a = na
    res = np.concatenate([np.clip(out, 0, 1), a[..., None]], -1)
    result = Image.fromarray((res * 255 + 0.5).astype(np.uint8), 'RGBA')
    return result.convert('RGB') if im.mode == 'RGB' else result


def skip_reason(im, name):
    if im.mode not in ('RGB', 'RGBA'):
        return 'palette or grey picture (mode %s)' % im.mode
    if im.width > 800 or im.height > 480 or 'sprite' in name.lower():
        return 'animation strip (frames could pick up a line from the next one)'
    return None


def sharpen_file(src, dst, strength):
    im = Image.open(src)
    im.load()
    reason = skip_reason(im, src.name)
    if reason:
        print('skipped %s: %s' % (src, reason))
        return False
    amount, pop, aa = STRENGTHS[strength]
    dst.parent.mkdir(parents=True, exist_ok=True)
    enhance(im, amount, pop, aa).save(dst, 'PNG', optimize=True)
    return True


def main(argv=None):
    parser = argparse.ArgumentParser(description='Sharpen CMU pictures without halos or stair-steps.')
    parser.add_argument('source', type=Path, help='a PNG file or a folder of PNG files')
    parser.add_argument('target', type=Path, help='the PNG file or folder to write')
    parser.add_argument('--strength', choices=sorted(STRENGTHS), default='full',
                        help='full for buttons and icons (default), half for photos and backgrounds')
    args = parser.parse_args(argv)
    src, dst = args.source.resolve(), args.target.resolve()
    if src.is_dir():
        if dst == src or src in dst.parents:
            parser.error('the target folder must not be inside the source folder')
        files = sorted(p for p in src.rglob('*.png') if p.is_file())
        done = sum(sharpen_file(p, dst / p.relative_to(src), args.strength) for p in files)
        print('sharpened %d of %d pictures into %s' % (done, len(files), dst))
    elif src.is_file():
        if dst == src:
            parser.error('write to a new file; keep the original to compare and to undo')
        sharpen_file(src, dst, args.strength)
    else:
        parser.error('not found: %s' % src)
    return 0


if __name__ == '__main__':
    sys.exit(main())
