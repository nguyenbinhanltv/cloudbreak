"""Painted bark of the rainforest. Each painter returns linear colour, height 0..1, depth in metres and roughness."""
import numpy as np

from barkkit import lay, tile_noise, warp
from leafkit import rng_for, smooth, srgb


def pale(shape):
    """Smooth pale bole of a tall forest tree: lichen in soft-edged patches, algae, dark runs of rain water."""
    rng = rng_for('bark_pale')
    h, w = shape
    n = lambda cy, cx, o=4: tile_noise(shape, (cy, cx), rng, o)
    ones = np.ones(shape + (3,))
    a, b, c, f, g = n(4, 3), n(7, 5), n(5, 4), n(48, 30, 3), n(16, 12, 4)
    a = warp(a, (g - 0.5) * 70, (b - 0.5) * 60)
    c = warp(c, (g - 0.5) * 50, (f - 0.5) * 40)
    streak = tile_noise(shape, (2, 20), rng, 4)
    rings = tile_noise((h, 1), (42, 1), rng, 2) * np.ones(shape)
    col = ones * srgb('#7F7A6B') * (0.72 + 0.34 * f + 0.22 * g)[..., None]
    col = lay(col, '#A09C8D', smooth(0.47, 0.66, a + 0.16 * (f - 0.5)) * 0.75)
    col = lay(col, '#B4B2A4', smooth(0.6, 0.72, c + 0.2 * (g - 0.5)) * 0.65)
    col = lay(col, '#5F6A4A', smooth(0.5, 0.74, n(6, 4) + 0.2 * (f - 0.5)) * 0.6)
    col = lay(col, '#45413A', smooth(0.54, 0.82, streak) * 0.55)
    crack = smooth(0.66, 0.8, tile_noise(shape, (7, 40), rng, 3)) * smooth(0.45, 0.6, b)
    col = lay(col, '#38342B', crack * 0.45)
    height = 0.45 * f + 0.3 * g + 0.22 * rings - 0.35 * crack
    return col, height, 0.004, np.clip(0.62 + 0.2 * f, 0, 1)


def brown(shape):
    """Long shallow fissures that join and part, moss on the plates."""
    rng = rng_for('bark_brown')
    h, w = shape
    n = lambda cy, cx, o=4: tile_noise(shape, (cy, cx), rng, o)
    ones = np.ones(shape + (3,))
    wob = n(4, 4, 4)
    f, g = n(56, 34, 3), n(14, 10, 4)
    x = (np.arange(w) / w)[None, :] + (wob - 0.5) * 0.10 + (g - 0.5) * 0.03
    fur = np.abs(np.sin(x * 17 * np.pi))
    fur2 = np.abs(np.sin((x * 9 + 0.25) * np.pi + (n(3, 3, 2) - 0.5) * 3))
    ridge = np.clip(np.minimum(fur, 0.35 + fur2) ** 0.7, 0, 1)
    breaks = smooth(0.6, 0.78, tile_noise(shape, (26, 9), rng, 3))
    height = ridge * (1 - 0.45 * breaks) + 0.3 * f + 0.2 * g
    col = ones * srgb('#5E5344') * (0.5 + 0.55 * np.clip(height, 0, 1.4))[..., None]
    col = lay(col, '#857E6E', smooth(0.55, 0.74, n(8, 6) + 0.2 * (f - 0.5)) * 0.5)
    col = lay(col, '#4E5834', smooth(0.48, 0.7, n(4, 3) + 0.25 * (g - 0.5)) * 0.65)
    return col, height, 0.011, np.clip(0.8 + 0.1 * f, 0, 1)


def liana(shape):
    rng = rng_for('bark_liana')
    h, w = shape
    n = lambda cy, cx, o=4: tile_noise(shape, (cy, cx), rng, o)
    ones = np.ones(shape + (3,))
    f, b = n(40, 10, 3), n(8, 2)
    x = (np.arange(w) / w)[None, :]
    y = (np.arange(h) / h)[:, None]
    twist = 0.5 + 0.5 * np.sin((x * 2 + y * 3 + b * 0.4) * 2 * np.pi)
    height = twist * 0.8 + f * 0.3
    col = ones * srgb('#6E614C') * (0.5 + 0.7 * height)[..., None]
    col = lay(col, '#5B6632', smooth(0.45, 0.66, n(10, 3)) * 0.8)
    return col, height, 0.012, np.clip(0.78 + 0.1 * f, 0, 1)


def palm(shape):
    rng = rng_for('bark_palm')
    h, w = shape
    n = lambda cy, cx, o=4: tile_noise(shape, (cy, cx), rng, o)
    ones = np.ones(shape + (3,))
    f, b = n(50, 12, 3), n(6, 2)
    y = (np.arange(h) / h)[:, None] + 0.012 * tile_noise(shape, (1, 3), rng, 2)
    ring = np.abs(np.sin(y * 16 * np.pi)) ** 0.35
    crack = smooth(0.68, 0.76, tile_noise(shape, (9, 22), rng, 2))
    height = ring * 0.8 + f * 0.25 - crack * 0.5
    col = ones * srgb('#8F8776') * (0.45 + 0.65 * ring * (0.8 + 0.4 * f))[..., None]
    col = lay(col, '#A29D8E', smooth(0.5, 0.72, b + 0.2 * (f - 0.5)) * 0.5)
    col = lay(col, '#4A4438', crack * 0.5)
    return col, height, 0.009, np.clip(0.78 + 0.1 * f, 0, 1)


def banana(shape):
    rng = rng_for('bark_banana')
    h, w = shape
    n = lambda cy, cx, o=4: tile_noise(shape, (cy, cx), rng, o)
    ones = np.ones(shape + (3,))
    s1, s2, f = n(2, 9, 3), n(3, 20, 3), n(60, 14, 2)
    col = ones * srgb('#8D9A5C') * (0.72 + 0.5 * s2)[..., None]
    col = lay(col, '#B7B982', smooth(0.55, 0.75, s2) * 0.6)
    dry = smooth(0.46, 0.58, s1)
    col = lay(col, '#7B6040', dry * 0.9)
    col = lay(col, '#4F3B28', smooth(0.62, 0.75, s2) * dry * 0.8)
    height = s2 + dry * 0.4 + 0.1 * f
    return col, height, 0.012, np.clip(0.42 + 0.35 * dry + 0.1 * f, 0, 1)


def fern(shape):
    rng = rng_for('bark_fern')
    h, w = shape
    n = lambda cy, cx, o=4: tile_noise(shape, (cy, cx), rng, o)
    ones = np.ones(shape + (3,))
    f, g = n(50, 16, 3), n(20, 30, 2)
    x = (np.arange(w) / w)[None, :]
    y = (np.arange(h) / h)[:, None]
    scale = np.maximum(np.abs(np.sin((x * 3 + y * 7) * np.pi)), np.abs(np.sin((x * 3 - y * 7) * np.pi)))
    height = scale ** 2 * 0.8 + f * 0.4
    col = ones * srgb('#54412E') * (0.35 + 0.9 * height * (0.7 + 0.5 * g))[..., None]
    col = lay(col, '#565B30', smooth(0.55, 0.7, n(5, 3)) * 0.5)
    return col, height, 0.02, np.clip(0.85 + 0.1 * f, 0, 1)


# Painter and real size in metres, width and height.
BARKS = {
    'bark_pale': (pale, (1.4, 2.8)),
    'bark_brown': (brown, (1.4, 2.8)),
    'bark_liana': (liana, (0.35, 1.4)),
    'bark_palm': (palm, (0.8, 3.2)),
    'bark_banana': (banana, (0.6, 3.0)),
    'bark_fern': (fern, (0.55, 2.2)),
}
