"""Slim light guides, the common part of front and rear lamps."""
import numpy as np
from solid import face
from surf import grid_mesh, unit


def guide(path, out, half, depth, mat, coarse=False, closed_look=None):
    """
    Glowing bead along `path`. `out` is the direction it looks (one or per point), `half` its half width along the way,
    `depth` how far it stands out. v runs across it and `across` tells the game that direction.
    """
    path = np.asarray(path, float)
    t = unit(np.gradient(path, axis=0))
    o = np.broadcast_to(np.asarray(out, float), path.shape)
    n = unit(np.cross(o, t))
    o = unit(np.cross(t, n))
    half = np.broadcast_to(np.asarray(half, float), (len(path),))
    d = np.minimum(depth, half * 1.6)
    sec = [(-1, -.8), (-.8, .8), (.8, .8), (1, -.8)] if coarse else [(-1, -.9), (-1, .35), (-.72, .85), (0, 1), (.72, .85), (1, .35), (1, -.9)]
    p = np.stack([path + n * (half * a)[:, None] + o * (d * b)[:, None] for a, b in sec], 1)
    run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
    uv = np.stack([np.tile(run[:, None], (1, len(sec))), np.tile((np.array([a for a, _ in sec]) + 1) / 2, (len(path), 1))], 2)
    m = grid_mesh(p, mat, sharp_v=() if coarse else (1, 5), uv=uv)
    m.across = n[np.abs(m.uv[:, :1] - run).argmin(1)]
    return face(m, o.mean(0))


def bead(n, tip=.10):
    """Half width along a guide with round ends: 0..1."""
    s = np.linspace(0, 1, n)
    return np.sqrt(np.clip(1 - (1 - np.clip(np.minimum(s, 1 - s) / tip, 0, 1)) ** 2, .02, 1))
