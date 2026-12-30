"""Bamboo culms, the bark of the mountain pine and of the hawthorn. Painters return linear colour, height, depth, roughness."""
import importlib.util
import os

import numpy as np

from barkkit import lay, plates, tile_noise
from leafkit import rng_for, smooth, srgb

_path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'pine', 'barks.py')
_spec = importlib.util.spec_from_file_location('pine_barks_for_terraces', _path)
_pine = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_pine)


def _culm(old):
    """Bamboo: five nodes in the picture, each a pale waxy ring above a brown scar; between them smooth, streaked cane with grey blotches of lichen."""
    def paint(shape):
        rng = rng_for(f'culm{old}')
        n = lambda cy, cx, o=4: tile_noise(shape, (cy, cx), rng, o)
        h, w = shape
        streak, f, blot = n(3, 40, 3), n(60, 12, 3), n(9, 4, 4)
        v = (np.arange(h) + 0.5) / h
        nodes = (np.arange(5) + 0.5 + rng.uniform(-0.12, 0.12, 5)) / 5
        off = v[:, None] - nodes[None]
        off = off - np.round(off)
        near = off[np.arange(h), np.argmin(np.abs(off), 1)][:, None] * 2.2  # metres from the node, positive towards the foot (the picture runs downwards)
        near = near + (n(4, 9, 2) - 0.5) * 0.012
        ring = np.exp(-(near / 0.011) ** 2)
        scar = np.exp(-((near - 0.013) / 0.007) ** 2)
        wax = np.exp(-np.maximum(near, 0) / 0.055) * (near > 0.012)
        base = ('#8C9A55', '#A08A52')[old]
        col = np.ones(shape + (3,)) * srgb(base) * (0.78 + 0.34 * streak + 0.14 * (f - 0.5))[..., None]
        col = lay(col, ('#A9A95C', '#BBA468')[old], smooth(0.5, 0.8, streak) * 0.5)
        col = lay(col, ('#6D8040', '#86703E')[old], smooth(0.45, 0.75, n(3, 5, 3)) * 0.6)
        col = lay(col, '#C9CBB2', wax * (0.75 - 0.4 * old))
        col = lay(col, '#C6BE8E', ring * 0.7)
        col = lay(col, '#4E4026', scar * 0.85)
        col = lay(col, '#A8AC9A', smooth(0.62, 0.74, blot + 0.18 * (f - 0.5)) * (0.4 + 0.3 * old))
        col = lay(col, '#55502F', smooth(0.66, 0.8, n(14, 6, 4)) * 0.4)
        height = 0.75 * ring - 0.35 * scar + 0.06 * streak
        return col, height, 0.006, np.clip(0.42 + 0.3 * wax + 0.2 * (blot - 0.4) + 0.12 * old, 0, 1)
    return paint


def _low(shape):
    """Pine trunk of the pass: red-grey plates."""
    col, height, depth, rough = _pine._low(shape)
    grey = col.mean(-1, keepdims=True)
    return (col * 0.62 + grey * np.array([1.05, 0.98, 0.94]) * 0.38) * 0.94, height, depth, rough


def _haw(shape):
    """Hawthorn: grey-brown, finely cracked, with pale lichen."""
    rng = rng_for('haw')
    n = lambda cy, cx, o=4: tile_noise(shape, (cy, cx), rng, o)
    f, g = n(60, 14, 3), n(12, 5, 3)
    crack, t = plates(shape, (26, 7), rng, ((f - 0.5) * 22, (g - 0.5) * 24))
    body = smooth(0.0, 0.16, crack)
    col = np.ones(shape + (3,)) * srgb('#6F6456') * (0.62 + 0.4 * t + 0.3 * (f - 0.5))[..., None]
    col = lay(col, '#A3A592', smooth(0.55, 0.72, g + 0.2 * (f - 0.5)) * 0.65)
    col = lay(col, '#30281F', (1 - body) * 0.75)
    return col, 0.7 * body + 0.25 * f, 0.007, np.clip(0.84 + 0.1 * f, 0, 1)


def _maize(shape):
    """Maize stem: green cane with two nodes, dry sheaths wrapped round it."""
    rng = rng_for('maize_stem')
    n = lambda cy, cx, o=4: tile_noise(shape, (cy, cx), rng, o)
    streak, b = n(2, 26, 3), n(5, 3, 3)
    v = ((np.arange(shape[0]) + 0.5) / shape[0])[:, None] * 2 % 1 - 0.5
    ring = np.exp(-((v + (b - 0.5) * 0.04) / 0.03) ** 2)
    col = np.ones(shape + (3,)) * srgb('#8B9A50') * (0.72 + 0.5 * streak)[..., None]
    col = lay(col, '#B7A067', smooth(0.42, 0.6, b) * 0.8)
    col = lay(col, '#6A5A34', ring * 0.6)
    return col, 0.5 * streak + 0.5 * ring, 0.003, np.clip(0.5 + 0.25 * b, 0, 1)


BARKS = {'ngo_stem': (_maize, (0.12, 0.7)), 'culm': (_culm(0), (0.36, 2.2)), 'culm_old': (_culm(1), (0.36, 2.2)), 'bark_low': (_low, (1.4, 2.1)), 'bark_high': (_pine._high, (1.1, 1.65)), 'bark_limb': (_pine._limb, (0.4, 1.2)), 'bark_haw': (_haw, (0.5, 1.5))}
