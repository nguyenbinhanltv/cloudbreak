"""
The one reference to the coat of the clouded leopard: irregular cells with soft corners, large ones with an island in the
middle. Cells are Voronoi regions of hand-placed seeds, drawn apart by the width of the web between them.
"""
import numpy as np
from solid import offset_loop
from surf import rounded


def clip(poly, point, normal):
    """The part of a convex polygon where (q - point) . normal <= 0."""
    d = (poly - point) @ normal
    out = []
    for i in range(len(poly)):
        j = (i + 1) % len(poly)
        if d[i] <= 0:
            out.append(poly[i])
        if (d[i] <= 0) != (d[j] <= 0):
            out.append(poly[i] + (poly[j] - poly[i]) * d[i] / (d[i] - d[j]))
    return np.array(out)


def area(q):
    return .5 * np.sum(q[:, 0] * np.roll(q[:, 1], -1) - np.roll(q[:, 0], -1) * q[:, 1])


def tidy(q, short):
    """Drops corners that lie closer together than `short`, which could not be rounded."""
    q = list(q)
    while len(q) > 4:
        e = [np.linalg.norm(q[i] - q[(i + 1) % len(q)]) for i in range(len(q))]
        i = int(np.argmin(e))
        if e[i] >= short:
            break
        j = (i + 1) % len(q)
        q[i] = (q[i] + q[j]) / 2
        q.pop(j)
    return np.array(q)


def cells(seeds, outline, web, radius, step=.006, island=.0):
    """
    Returns [(outer loop, island loop or None), ...], counter-clockwise. `outline` is a convex polygon; `island` is the
    width of the ring that remains open round an island, for cells large enough to carry one.
    """
    seeds, outline = np.asarray(seeds, float), np.asarray(outline, float)
    if area(outline) < 0:
        outline = outline[::-1]
    out = []
    for i, s in enumerate(seeds):
        q = outline
        for j, t in enumerate(seeds):
            if i != j:
                n = (t - s) / np.linalg.norm(t - s)
                q = clip(q, (s + t) / 2 - n * web / 2, n)
        if len(q) < 3:
            continue
        q = tidy(q, radius * .8)
        size = np.sqrt(abs(area(q)))
        loop = rounded(q, min(radius, size * .34), step)
        core = None
        if island and size > 3.4 * island:
            inner = tidy(offset_loop(q, island), radius * .5)
            # Islands sit a little off the middle, as if drawn by hand.
            shift = .16 * island * np.array([np.cos(2.4 * i), np.sin(2.4 * i)])
            core = rounded(inner + shift, min(radius, size * .34) * .62, step)
            if area(core) < 0:
                core = core[::-1]
        out.append((loop, core))
    return out
