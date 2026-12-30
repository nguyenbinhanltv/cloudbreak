"""Bark and skins of the dry coast. Painters return linear colour, height, depth in metres, roughness.

pad_skin holds four tones of prickly pear side by side, a quarter of the picture each: fresh, grown, old, corky. A joint takes its
piece from one quarter, so that picture need not repeat.
"""
import numpy as np

from barkkit import lay, plates, tile_noise, warp
from leafkit import rng_for, smooth, srgb


def _pale(shape):
    """Lannea: smooth pale grey with fine wrinkles, corky dots, and rust-coloured spots where thin plates fell off."""
    rng = rng_for('dry_pale')
    n = lambda cy, cx, o=4: tile_noise(shape, (cy, cx), rng, o)
    f, g, b = n(70, 40, 3), n(18, 12, 4), n(5, 4, 4)
    b = warp(b, (g - 0.5) * 60, (f - 0.5) * 40)
    wrinkle = 0.5 + 0.5 * np.sin((np.arange(shape[0])[:, None] / shape[0] * 46 + (g - 0.5) * 5 + (b - 0.5) * 6) * 2 * np.pi)
    dots = smooth(0.66, 0.78, n(60, 34, 2))
    scar = smooth(0.6, 0.68, b + 0.12 * (f - 0.5))
    col = np.ones(shape + (3,)) * srgb('#A29888') * (0.74 + 0.3 * f + 0.2 * g)[..., None]
    col = lay(col, '#BBB2A2', smooth(0.5, 0.75, n(7, 5)) * 0.6)
    col = lay(col, '#8E6F54', scar * 0.65)
    col = lay(col, '#6A5F52', dots * 0.55)
    col = lay(col, '#7D7467', smooth(0.75, 0.95, wrinkle) * 0.4)
    return col, 0.25 * wrinkle + 0.4 * f + 0.35 * dots - 0.5 * scar, 0.006, np.clip(0.76 + 0.12 * f, 0, 1)


def _grey(shape):
    """Old trunk of a slow tree: grey-brown, short crooked cracks, the ribs between them worn round by wind and sand."""
    rng = rng_for('dry_grey')
    n = lambda cy, cx, o=4: tile_noise(shape, (cy, cx), rng, o)
    f, g, b = n(80, 44, 3), n(16, 11, 4), n(5, 4, 3)
    crack, tone = plates(shape, (13, 8), rng, ((g - 0.5) * 90, (n(10, 7, 3) - 0.5) * 60 + (f - 0.5) * 10))
    body = smooth(0.0, 0.26, crack + 0.1 * (f - 0.5))
    col = np.ones(shape + (3,)) * srgb('#7C7264') * (0.62 + 0.3 * tone + 0.36 * f)[..., None]
    col = lay(col, '#9C9484', smooth(0.5, 0.7, b + 0.25 * (tone - 0.5)) * body * 0.7)
    col = lay(col, '#6E5C48', smooth(0.55, 0.75, g) * 0.5)
    col = lay(col, '#3E352C', (1 - body) * 0.8)
    return col, body * (0.7 + 0.2 * tone) + 0.2 * f, 0.014, np.clip(0.84 + 0.1 * f, 0, 1)


def _twig(shape, tone='#8F8576', dark='#4E453A', seed='dry_twig'):
    """Thin limbs: grey, wrinkled along their length, knots every now and then."""
    rng = rng_for(seed)
    n = lambda cy, cx, o=4: tile_noise(shape, (cy, cx), rng, o)
    grain, f, g = n(5, 14, 3), n(60, 14, 3), n(12, 4, 3)
    split = smooth(0.6, 0.72, n(9, 12, 3))
    knot = smooth(0.7, 0.8, n(22, 3, 2))
    col = np.ones(shape + (3,)) * srgb(tone) * (0.62 + 0.4 * grain + 0.3 * (f - 0.5))[..., None]
    col = lay(col, '#A89F8E', smooth(0.52, 0.72, g) * 0.5)
    col = lay(col, dark, np.maximum(split * 0.7, knot * 0.5))
    return col, 0.5 * grain + 0.25 * f - 0.4 * split + 0.4 * knot, 0.006, np.clip(0.82 + 0.1 * f, 0, 1)


def _shrub(shape):
    return _twig(shape, '#8A7E6E', '#463C31', 'dry_shrub')


def spines(shape, rng, points, length, colour_out, height_out, count=(3, 6), width=0.9, up=0.25):
    """Draws tufts of straight spines with their shadow into a colour picture. points: (row, column) in pixels, length in pixels."""
    h, w = shape
    r = int(length * 1.35) + 3
    yy, xx = np.mgrid[-r:r + 1, -r:r + 1].astype(float)
    for y, x in points:
        iy, ix = int(y), int(x)
        if not (r <= iy < h - r and r <= ix < w - r):
            continue
        box = (slice(iy - r, iy + r + 1), slice(ix - r, ix + r + 1))
        for _ in range(int(rng.integers(*count))):
            a = rng.uniform(0, 2 * np.pi)
            d = np.array([np.sin(a) - up, np.cos(a)])
            d /= np.linalg.norm(d)
            ln = length * rng.uniform(0.45, 1.25)
            for off, target, k in ((1.6, '#2C2A18', 0.42), (0.0, '#CDBB92' if rng.random() < 0.7 else '#94744E', 0.95)):
                q = (yy - off) * d[0] + (xx - off * 0.6) * d[1]
                e = np.abs((yy - off) * d[1] - (xx - off * 0.6) * d[0])
                m = (1 - smooth(width * 0.4, width * 1.25, e)) * (q > 0) * (1 - smooth(ln - 1.5, ln, q)) * k
                colour_out[box] = lay(colour_out[box], target, m)
                if off == 0:
                    height_out[box] = np.maximum(height_out[box], m * 0.5)


def _pads(shape):
    """Prickly pear skin: waxy grey-green, slanting rows of brown felt cushions with spines, scars; the old quarter turns to grey cork."""
    rng = rng_for('dry_pads')
    h, w = shape
    n = lambda cy, cx, o=4: tile_noise(shape, (cy, cx), rng, o)
    f, g, b = n(90, 90, 3), n(24, 24, 4), n(8, 8, 4)
    y, x = np.mgrid[0:h, 0:w].astype(float)
    quarter = (x > w / 2).astype(int) + 2 * (y > h / 2).astype(int)
    tones = np.array([srgb('#73824A'), srgb('#62713F'), srgb('#6D7449'), srgb('#84805E')])
    col = tones[quarter] * (0.8 + 0.22 * b + 0.2 * g + 0.12 * (f - 0.5))[..., None]
    # Bloom of wax, sun-bleached patches, brown scars.
    col = lay(col, '#93A078', smooth(0.5, 0.75, n(5, 5)) * 0.3)
    col = lay(col, '#A09A58', smooth(0.62, 0.78, n(7, 7)) * 0.4)
    scar = smooth(0.7, 0.76, n(17, 17, 3))
    col = lay(col, '#7C6A4E', scar * 0.75)
    cork = smooth(0.36, 0.62, b + 0.2 * (f - 0.5)) * (quarter == 3)
    col = lay(col, '#8C8270', cork * 0.85)
    height = 0.12 * f + 0.2 * g - 0.12 * scar + 0.3 * cork * f
    # Cushions 3 cm apart. The picture shows 0.6 m.
    gap = 0.031 * w / 0.6
    pts = []
    for i in range(-2, int(h / gap / 0.8) + 2):
        for j in range(-2, int(w / gap) + 2):
            pts.append((i * gap * 0.8 + rng.normal(0, 1.3), (j + 0.5 * (i % 2)) * gap + rng.normal(0, 1.3)))
    pts = np.array(pts)
    r = int(gap * 0.6)
    yy, xx = np.mgrid[-r:r + 1, -r:r + 1].astype(float)
    d = np.hypot(yy, xx)
    for py, px in pts:
        iy, ix = int(py), int(px)
        if r <= iy < h - r and r <= ix < w - r:
            box = (slice(iy - r, iy + r + 1), slice(ix - r, ix + r + 1))
            # A low hump, lighter below it, and the cushion on top.
            col[box] = lay(col[box], '#8E9A62', (1 - smooth(2.0, gap * 0.5, d)) * 0.25)
            height[box] = height[box] + 0.16 * (1 - smooth(1.0, gap * 0.5, d))
            col[box] = lay(col[box], '#6A4F32', (1 - smooth(1.6, 3.1, d)) * 0.95)
    spines(shape, rng, pts, 0.021 * w / 0.6, col, height, count=(1, 4), width=0.85)
    return col, height, 0.003, np.clip(0.42 + 0.14 * f + 0.25 * scar + 0.3 * cork, 0, 1)


def _spurge(shape):
    """Wing of the candelabra spurge, from the groove (left) to the crest (right): dark green, paler ribs, a horny brown crest with pairs of spines."""
    rng = rng_for('dry_spurge')
    h, w = shape
    n = lambda cy, cx, o=4: tile_noise(shape, (cy, cx), rng, o)
    f, g = n(60, 26, 3), n(10, 5, 4)
    u = (np.arange(w) + 0.5)[None, :] / w
    v = np.arange(h)[:, None] / h
    # The mesh uses the picture from 0.25 (groove) to 0.73 (crest), both ways.
    t = np.clip((u - 0.25) / 0.48, 0, 1)
    veins = 0.5 + 0.5 * np.sin((v * 36 + t * 1.8) * 2 * np.pi)
    col = np.ones(shape + (3,)) * srgb('#55693A') * (0.7 + 0.28 * g + 0.26 * f)[..., None]
    col = lay(col, '#788A54', smooth(0.6, 0.95, veins) * t * 0.45)
    col = lay(col, '#8A8A58', smooth(0.5, 0.72, n(6, 3)) * 0.35)
    teeth = 0.5 + 0.5 * np.cos(v * 18 * 2 * np.pi)
    col = lay(col, '#7E6F52', smooth(0.8, 0.95, t + 0.08 * teeth) * 0.85)
    col = lay(col, '#4A3426', smooth(0.86, 0.97, t) * smooth(0.75, 0.97, teeth) * 0.9)
    return col, 0.3 * veins * t + 0.2 * f + 0.5 * teeth * smooth(0.7, 1, t), 0.004, np.clip(0.46 + 0.16 * f, 0, 1)


def _ringed(tone, dark, rings, strength, seed):
    """Stems that keep the scars of their fallen leaves: low rings, never quite level, some worn away."""
    def paint(shape):
        rng = rng_for(seed)
        n = lambda cy, cx, o=4: tile_noise(shape, (cy, cx), rng, o)
        f, g, w = n(70, 16, 3), n(9, 4, 3), n(7, 5, 4)
        v = np.arange(shape[0])[:, None] / shape[0] + (w - 0.5) * 1.3 / rings + (f - 0.5) * 0.4 / rings
        q = np.abs((v * rings) % 1.0 - 0.5) * 2
        worn = smooth(0.3, 0.6, n(8, 3, 3))
        scar = smooth(0.66, 0.97, q) * (0.35 + 0.65 * worn)
        col = np.ones(shape + (3,)) * srgb(tone) * (0.62 + 0.42 * f + 0.3 * g)[..., None]
        col = lay(col, dark, scar * strength)
        col = lay(col, '#A79C88', smooth(0.55, 0.75, g) * 0.35)
        col = lay(col, dark, smooth(0.66, 0.78, n(12, 9, 3)) * 0.4)
        return col, 0.6 * f - 0.5 * scar * strength, 0.005, np.clip(0.8 + 0.1 * f, 0, 1)
    return paint


# Painter and real size in metres, width and height.
BARKS = {
    'bark_pale': (_pale, (0.9, 1.8)), 'bark_grey': (_grey, (0.9, 1.8)), 'bark_twig': (_twig, (0.28, 1.12)), 'bark_shrub': (_shrub, (0.24, 0.96)),
    'pad_skin': (_pads, (0.6, 0.6)), 'euph_skin': (_spurge, (0.2, 0.48)), 'bark_drac': (_ringed('#8E8474', '#4C4236', 34, 0.5, 'dry_drac'), (0.35, 1.4)), 'bark_pandan': (_ringed('#93826A', '#55452F', 36, 0.45, 'dry_pandan'), (0.4, 1.6)),
}
