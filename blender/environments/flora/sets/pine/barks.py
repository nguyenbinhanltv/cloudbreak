"""Bark of Pinus kesiya: thick red-brown plates below, thin orange flakes above. Painters return linear colour, height, depth, roughness."""
import numpy as np

from barkkit import lay, plates, tile_noise
from leafkit import rng_for, smooth, srgb


def _low(shape):
    """Old trunk: long flat plates of thin layers, grey-brown where they weathered and rust-red where they broke, with narrow cracks."""
    rng = rng_for('pine_low')
    n = lambda cy, cx, o=4: tile_noise(shape, (cy, cx), rng, o)
    f, g, b = n(90, 44, 3), n(20, 14, 4), n(5, 4, 3)
    crack, tone = plates(shape, (7, 9), rng, ((g - 0.5) * 110, (n(12, 8, 3) - 0.5) * 34 + (f - 0.5) * 8))
    crack2, tone2 = plates(shape, (22, 15), rng, ((f - 0.5) * 24, (g - 0.5) * 30))
    body = smooth(0.0, 0.2, crack + 0.10 * (f - 0.5))
    inner = smooth(0.0, 0.10, crack2)
    layers = 0.5 + 0.5 * np.sin((crack * 4.2 + g * 2.6 + tone2 * 0.6 + tone * 5) * 2 * np.pi)
    height = body * (0.6 + 0.16 * tone + 0.16 * layers + 0.08 * inner) + 0.12 * f
    col = np.ones(shape + (3,)) * srgb('#775645') * (0.72 + 0.26 * tone + 0.26 * tone2 + 0.4 * (f - 0.5))[..., None]
    col = lay(col, '#A07054', smooth(0.5, 0.85, tone2 + 0.4 * (g - 0.5)) * 0.5)
    col = lay(col, '#8F8074', smooth(0.42, 0.66, b + 0.35 * (tone - 0.5) + 0.2 * (f - 0.5)) * body * 0.7)
    col = lay(col, '#5A3E31', (1 - inner) * body * 0.45)
    col = lay(col, '#3C2A22', (1 - body) * 0.85)
    return col, height, 0.026, np.clip(0.86 + 0.1 * f, 0, 1)


def _high(shape):
    """Upper trunk: smooth, orange, peeling in thin paper flakes."""
    rng = rng_for('pine_high')
    n = lambda cy, cx, o=4: tile_noise(shape, (cy, cx), rng, o)
    f, g, b = n(70, 34, 3), n(18, 12, 4), n(5, 3, 3)
    crack, tone = plates(shape, (18, 9), rng, ((g - 0.5) * 70, (n(8, 8, 3) - 0.5) * 34))
    body = smooth(0.0, 0.16, crack)
    height = 0.45 * body + 0.4 * tone + 0.12 * f
    col = np.ones(shape + (3,)) * srgb('#9E6A4B') * (0.8 + 0.24 * tone + 0.3 * (f - 0.5))[..., None]
    col = lay(col, '#B98863', smooth(0.55, 0.85, tone + 0.3 * (g - 0.5)) * 0.4)
    col = lay(col, '#8A6F5E', smooth(0.52, 0.72, b + 0.2 * (f - 0.5)) * 0.5)
    col = lay(col, '#63402F', (1 - body) * 0.5)
    return col, height, 0.007, np.clip(0.74 + 0.12 * f, 0, 1)


def _mid(shape):
    """One piece that starts as the lower bark and ends as the upper one; both keep their rows, so its ends fit."""
    a, b = _low(shape), _high(shape)
    rng = rng_for('pine_mid')
    y = 1 - (np.arange(shape[0]) + 0.5)[:, None] / shape[0]
    t = smooth(0.12, 0.88, y + (tile_noise(shape, (7, 6), rng, 4) - 0.5) * 0.7 * np.sin(np.pi * y))
    mix = lambda p, q, k: p * (1 - k) + q * k
    return mix(a[0], b[0], t[..., None]), mix(a[1], b[1] * b[2] / a[2], t), a[2], mix(a[3], b[3], t)


def _limb(shape):
    """Limbs and young stems: grey-brown, rough with old needle scars."""
    rng = rng_for('pine_limb')
    n = lambda cy, cx, o=4: tile_noise(shape, (cy, cx), rng, o)
    f, g = n(60, 12, 3), n(14, 5, 3)
    crack, tone = plates(shape, (44, 5), rng, ((f - 0.5) * 20, (g - 0.5) * 26))
    body = smooth(0.0, 0.2, crack)
    col = np.ones(shape + (3,)) * srgb('#6C5344') * (0.55 + 0.5 * tone + 0.3 * f)[..., None]
    col = lay(col, '#96684A', smooth(0.5, 0.75, g) * 0.5)
    col = lay(col, '#2E221B', (1 - body) * 0.7)
    return col, 0.7 * body + 0.3 * f, 0.008, np.clip(0.82 + 0.1 * f, 0, 1)


def _dead(shape):
    """Barkless wood of a dead tree: silver-grey, long cracks along the grain."""
    rng = rng_for('pine_dead')
    n = lambda cy, cx, o=4: tile_noise(shape, (cy, cx), rng, o)
    grain, crack, f = n(3, 26, 3), n(3, 10, 3), n(30, 16, 3)
    split = smooth(0.62, 0.7, crack)
    col = np.ones(shape + (3,)) * srgb('#938A7E') * (0.62 + 0.55 * grain + 0.15 * (f - 0.5))[..., None]
    col = lay(col, '#6E5644', smooth(0.5, 0.75, n(4, 3, 3)) * 0.55)
    col = lay(col, '#2F2722', split * 0.8)
    return col, 0.5 * grain + 0.1 * f - 0.6 * split, 0.012, np.clip(0.8 + 0.1 * f, 0, 1)


# Painter and real size in metres, width and height.
BARKS = {'bark_low': (_low, (1.4, 2.8)), 'bark_mid': (_mid, (1.4, 2.8)), 'bark_high': (_high, (1.1, 2.2)), 'bark_limb': (_limb, (0.4, 1.6)), 'bark_dead': (_dead, (0.7, 2.8))}
