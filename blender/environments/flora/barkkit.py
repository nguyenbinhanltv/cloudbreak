"""Tools for painted bark that repeats around and along the trunk."""
import numpy as np

from leafkit import srgb


def tile_noise(shape, cells, rng, octaves=4, gain=0.5):
    """Value noise that repeats in both directions."""
    h, w = shape
    out = np.zeros(shape)
    amp = total = 0.0
    amp = 1.0
    for o in range(octaves):
        cy, cx = cells[0] * 2 ** o, cells[1] * 2 ** o
        g = rng.random((cy, cx))
        y = np.arange(h) / h * cy
        x = np.arange(w) / w * cx
        iy, ix = y.astype(int), x.astype(int)
        fy, fx = y - iy, x - ix
        fy, fx = fy * fy * (3 - 2 * fy), fx * fx * (3 - 2 * fx)
        r = lambda j, i: g[(iy + j) % cy][:, (ix + i) % cx]
        fy = fy[:, None]
        out += amp * ((r(0, 0) * (1 - fx) + r(0, 1) * fx) * (1 - fy) + (r(1, 0) * (1 - fx) + r(1, 1) * fx) * fy)
        total += amp
        amp *= gain
    return out / total


def warp(img, dy, dx):
    from scipy import ndimage  # Blender has no scipy, and only this needs it.
    h, w = img.shape[:2]
    y, x = np.mgrid[0:h, 0:w].astype(float)
    return ndimage.map_coordinates(img, [(y + dy) % h, (x + dx) % w], order=1, mode='grid-wrap')


def lay(colour, target, mask):
    return colour + (srgb(target) - colour) * np.clip(mask, 0, 1)[..., None]


def plates(shape, cells, rng, wobble=None):
    """Cracked surface that repeats: (distance to the nearest crack, 0..1 number of the plate), both per pixel.

    cells: (plates down, plates across). wobble: two images in pixels, (down, across), that bend the cracks.
    """
    h, w = shape
    ny, nx = cells
    jy, jx, tone = rng.random((ny, nx)) * 0.9, rng.random((ny, nx)) * 0.9, rng.random((ny, nx))
    y, x = np.mgrid[0:h, 0:w].astype(float)
    if wobble is not None:
        y, x = y + wobble[0], x + wobble[1]
    y, x = y / h * ny, x / w * nx
    # Every second row is shifted by half a plate, as bricks are.
    iy = np.floor(y).astype(int)
    best = np.full(shape, 9.0)
    second = np.full(shape, 9.0)
    which = np.zeros(shape)
    for a in (-1, 0, 1):
        for b in (-2, -1, 0, 1, 2):
            r = iy + a
            shift = 0.5 * (r % 2)
            c = np.floor(x - shift).astype(int) + b
            ry, rx = r % ny, c % nx
            d = np.hypot(r + jy[ry, rx] - y, c + shift + jx[ry, rx] - x)
            closer = d < best
            second = np.where(closer, best, np.minimum(second, d))
            which = np.where(closer, tone[ry, rx], which)
            best = np.where(closer, d, best)
    return second - best, which
