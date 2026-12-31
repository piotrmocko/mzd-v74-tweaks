# Picture sharpening

`sharpen.py` makes CMU pictures look sharper on the 800 x 480 screen without the
usual side effects of sharpening: no bright or dark halos, and no stair-steps on
round edges. It is a developer tool for theme, button and wallpaper work. It runs
on a computer, never on the CMU, and needs Python 3, Pillow and NumPy. MZD Tweaks
ships the main menu coins (`assets/images/coins/`) sharpened with it at full strength:
the coins that are not selected, and the focused coins of its color themes. It does not
sharpen the edge of a glyph, so the glyphs of the five factory coins that are not
selected are cut out again, with the outline of the factory selected coins and the
factory metal surface.

## What it does

- **Detail inside surfaces** (chrome, mesh, gradients) is sharpened, with a cap on
  how far any pixel can move, so no halo can form.
- **A wider pass** adds a little depth, with the same cap.
- **Hard edges and the outlines of icons are not sharpened**, because that is what
  makes the pixel steps show. They are smoothed along the edge instead, which
  removes the stair-steps while the edge stays crisp across it.
- **Transparent pixels do not leak in**: the colour under them is filled from the
  visible pixels next to them before filtering, and the smoothing works on
  premultiplied colour, so outlines stay clean on any background.

There are two strengths: `full` for buttons, icons and focus frames, and `half` for
photos and backgrounds, where full strength makes smoke and gradients look grainy.

## Use

```sh
python3 development/picture-sharpening/sharpen.py path/to/jci/gui sharpened/gui
python3 development/picture-sharpening/sharpen.py background.png background-sharp.png --strength half
```

A folder is processed with its subfolders, into the same layout under the target.
It leaves out palette and grey pictures, and animation strips (wider than 800 or
taller than 480, or with `sprite` in the name), so that no frame picks up a line
from the next one. The output is 32-bit (RGB stays RGB): quantize it before
shipping, as described in
[Asset optimization](../Gui-extensions.md#asset-optimization-and-image-compression),
and compare it with the unquantized picture.

## Proofs

Stock on the left, sharpened on the right. `make-proofs.py` makes them from the
stock 74.00.324 pictures (the `jci/gui` folder of a Backup System export); they
are quantized to 256 colours here.

Home screen at real size:

![Home screen, stock and sharpened, at real size](proofs/home-screen.png)

The focused Communication button, 3x: the chrome ring and the tick marks are
crisper, and the outer rings have no stair-steps:

![Communication button, stock and sharpened, enlarged 3 times](proofs/home-button.png)

The left button, 3x: the arrow's edges are smooth and the light rays behind it are
clearer. Next to strong colour the dark outline turns a little cooler, because the
wider pass works on each colour on its own; at real size it reads as a crisper
outline:

![Left button, stock and sharpened, enlarged 3 times](proofs/left-button.png)

The home background at half strength, 3x: more depth in the smoke without grain:

![Home background, stock and sharpened at half strength, enlarged 3 times](proofs/background.png)

## Tested

- **Vehicle**: in my car (CMU 74.00.324 NA) since 2026-11-18. All 1574 RGB and RGBA
  pictures under `jci/gui` at full strength (the CarPlay screens left as they are)
  and the home background at half strength, installed as file replacements with
  a backup. The screens look as in the proofs; nothing slower or broken has shown
  up.
- **This version**: the car got the same steps written with OpenCV. This NumPy
  version was checked against it on 300 random stock pictures at both strengths:
  no colour or alpha value differs by more than 1 of 255.
