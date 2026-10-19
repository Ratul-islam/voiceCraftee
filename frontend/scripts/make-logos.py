"""Builds every app logo from the one source drawing, voiceCraftee.svg at the repo root.

The drawing is the "VC" mark: six voice bars and two swooshes. Each image puts it,
white, on the app's violet (the --hero-from → --hero-to gradient in global.css).
It also writes the mark's shapes for the app to draw itself (brand-mark.data.ts).

Usage, from the repo root (needs Pillow and CairoSVG: pip install pillow cairosvg):
  python3 frontend/scripts/make-logos.py voiceCraftee.svg frontend/assets/images frontend/assets/store/play-icon-512.png
"""
import io
import json
import re
import sys

import cairosvg
from PIL import Image, ImageDraw

src, out = sys.argv[1], sys.argv[2]
DATA_TS = 'frontend/src/components/ui/brand-mark.data.ts'
# The app's hero gradient, light theme (global.css)
FROM, TO = (124, 105, 238), (87, 65, 216)

raw = open(src).read()
# Illustrator keeps the traced picture as a hidden layer; only the paths are the logo
paths = [re.sub(r'\s+', ' ', d).strip() for d in re.findall(r'<path[^>]*\sd="([^"]*)"', raw)]
assert len(paths) == 8, f'expected 6 bars and 2 swooshes, found {len(paths)} paths'
VIEW = 500


def render(ds, px):
    """The given paths in white on transparent, the 500-unit drawing at px pixels"""
    svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {VIEW} {VIEW}">' + ''.join(
        f'<path fill="#fff" d="{d}"/>' for d in ds) + '</svg>'
    return Image.open(io.BytesIO(cairosvg.svg2png(bytestring=svg.encode(), output_width=px, output_height=px)))


def bounds(ds):
    """Bounding box in drawing units, measured at 0.1 unit"""
    box = render(ds, VIEW * 10).getchannel('A').getbbox()
    return [round(v / 10, 1) for v in box]


# The mark's own box, so it can be centred and sized
mx0, my0, mx1, my1 = bounds(paths)
side = max(mx1 - mx0, my1 - my0)
print('mark', (mx0, my0, mx1, my1))

# Bars are capsules; kept as rectangles so the app can move them one by one
bars = []
for d in paths[:6]:
    x0, y0, x1, y1 = bounds([d])
    bars.append({'x': x0, 'y': y0, 'w': round(x1 - x0, 1), 'h': round(y1 - y0, 1)})
bars.sort(key=lambda b: b['x'])
swooshes = paths[6:]


def mark(px):
    """The mark alone, cropped square, px wide"""
    scale = px / side
    full = render(paths, round(VIEW * scale))
    cx, cy = (mx0 + mx1) / 2 * scale, (my0 + my1) / 2 * scale
    return full.crop((round(cx - px / 2), round(cy - px / 2), round(cx - px / 2) + px, round(cy - px / 2) + px))


def gradient(size):
    """Top-left to bottom-right violet"""
    g = Image.new('RGBA', (size, size))
    px = g.load()
    for y in range(size):
        for x in range(size):
            t = (x + y) / (2 * (size - 1))
            px[x, y] = tuple(round(a + (b - a) * t) for a, b in zip(FROM, TO)) + (255,)
    return g


def place(canvas, frac):
    """Mark centred, frac of the canvas wide"""
    W = canvas.size[0]
    m = mark(round(W * frac))
    canvas.alpha_composite(m, ((W - m.width) // 2, (W - m.height) // 2))
    return canvas


def tile(size, frac, radius=None):
    """Violet square (rounded when radius is a fraction of size) with the mark"""
    g = gradient(size)
    if radius is not None:
        ss = 4
        mask = Image.new('L', (size * ss, size * ss), 0)
        ImageDraw.Draw(mask).rounded_rectangle([0, 0, size * ss - 1, size * ss - 1], radius=int(size * ss * radius), fill=255)
        g.putalpha(mask.resize((size, size), Image.LANCZOS))
    return place(g, frac)


def transparent(size, frac):
    return place(Image.new('RGBA', (size, size), (0, 0, 0, 0)), frac)


tile(1024, 0.6).convert('RGB').save(f'{out}/icon.png')
gradient(512).convert('RGB').save(f'{out}/android-icon-background.png')
# Adaptive icon: the launcher crops to as little as a 66/108 circle, so the mark stays well inside it
transparent(512, 0.46).save(f'{out}/android-icon-foreground.png')
transparent(432, 0.46).save(f'{out}/android-icon-monochrome.png')
tile(456, 0.6, radius=0.26).save(f'{out}/splash-icon.png')
tile(48, 0.66, radius=0.22).save(f'{out}/favicon.png')
if len(sys.argv) > 3:
    tile(512, 0.6).convert('RGB').save(sys.argv[3])

# The same mark for the app (BrandLogo and the launch intro)
viewbox = [round((mx0 + mx1 - side) / 2, 1), round((my0 + my1 - side) / 2, 1), round(side, 1), round(side, 1)]
with open(DATA_TS, 'w') as f:
    f.write('// Made by frontend/scripts/make-logos.py from voiceCraftee.svg; run it again rather than editing\n\n')
    f.write('/** The mark\'s own square inside the 500-unit drawing: x, y, width, height */\n')
    f.write(f'export const MARK_VIEWBOX = {json.dumps(viewbox)} as const;\n\n')
    f.write('/** The six voice bars, left to right, as capsules */\n')
    f.write('export const MARK_BARS = [\n' + ''.join(f'  {{ x: {b["x"]}, y: {b["y"]}, w: {b["w"]}, h: {b["h"]} }},\n' for b in bars) + '] as const;\n\n')
    f.write('/** The "V" and "C" swooshes */\n')
    f.write('export const MARK_SWOOSHES = [\n' + ''.join(f"  '{d}',\n" for d in swooshes) + '] as const;\n')
print('wrote', DATA_TS)
