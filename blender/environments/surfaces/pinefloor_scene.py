"""Blender: floor of a three-needle pine forest on a 4 m square: layers of rust-brown needles, twigs, flakes of bark, cones."""
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from growth import *

SIZE = 4.0
g = Ground(SIZE, 1400, relief=0.014)
rng = g.rng
NEEDLE = [('#8a5a34', .24), ('#7a4c2c', .22), ('#9c6a3e', .18), ('#6a4129', .14), ('#ab7f4e', .10), ('#5a3a28', .07), ('#8d7a4c', .05)]
heaps, flow = g.field(0.25, 1.6, 7), g.field(0.6, 2.6, 8)


def needles(bundles, length, lift, lie):
    """Bundles of three needles joined at the foot, some already fallen apart."""
    p = g.places(bundles, heaps, 0.6)
    i = np.repeat(np.arange(bundles), 3)
    n = len(i)
    head = (rng.random(bundles) * TAU * (1 - lie) + lie * (1.1 * g.at(flow, p) + np.pi * (rng.random(bundles) < 0.5)))[i] + np.tile([-0.09, 0.0, 0.09], bundles) * rng.exponential(1.2, bundles)[i] + rng.normal(0, 0.05, n)
    L = (length[0] + (length[1] - length[0]) * rng.random(bundles))[i] * (0.9 + 0.2 * rng.random(n))
    mid = p[i] + np.stack([np.cos(head), np.sin(head)], 1) * (L * 0.5)[:, None]
    z = np.maximum(g.at(g.pile, p[i]), g.at(g.pile, mid)) + lift * rng.random(n)
    tilt = rng.normal(0.02, 0.05, n)
    tip = g.tones(NEEDLE, bundles, 0.26)[i] * (0.85 + 0.3 * rng.random((n, 1)))
    path = g.blades(p[i], z, head, L, np.full(n, 0.0024) + 0.0010 * rng.random(n), tilt, tip, tip * 0.80, 0.62, droop=1.6, curl=0.30, rows=6)
    np.maximum.at(g.pile, (np.mod((path[..., 1] / g.cell).astype(int), g.m), np.mod((path[..., 0] / g.cell).astype(int), g.m)), path[..., 2] + 0.0004)


def bark(n, size):
    """Thin flakes, reddish inside."""
    R, C = 5, 5
    t, s = np.linspace(-1, 1, R)[:, None], np.linspace(-1, 1, C)[None]
    r = size[0] + (size[1] - size[0]) * rng.random(n) ** 1.6
    jag = 1 + 0.18 * rng.normal(0, 1, (n, R, C)) * (np.maximum(np.abs(t), np.abs(s)) > 0.9)
    x = t[None] * r[:, None, None] * jag
    y = s[None] * (1 - 0.25 * t[None] ** 2) * (r * (0.45 + 0.4 * rng.random(n)))[:, None, None] * jag
    turn = rng.random(n) * TAU
    ca, sa = np.cos(turn)[:, None, None], np.sin(turn)[:, None, None]
    p = g.places(n)
    pose = np.array([g.settle(p[i, 0], p[i, 1], r[i], 0.004) for i in range(n)])
    wx, wy = ca * x - sa * y, sa * x + ca * y
    z = pose[:, 0, None, None] + 0.004 + (pose[:, 1] + rng.normal(0, 0.1, n))[:, None, None] * wx + (pose[:, 2] + rng.normal(0, 0.1, n))[:, None, None] * wy + 0.0010 * rng.normal(0, 1, (n, R, C)) - 1.5 * y * y
    v = np.stack([wx + p[:, 0, None, None], wy + p[:, 1, None, None], z], -1).reshape(n, -1, 3)
    c = g.tones([('#6d5141', .4), ('#84614a', .3), ('#57443a', .2), ('#a0714f', .1)], n)[:, None] * (0.85 + 0.3 * rng.random((n, R * C, 1)))
    g.batch.add(v, grid_quads(R, C), c, frames(v, R, C), 0.8)


def cones(n, size):
    """Open cones lying on their side: scales on a spiral, each a little spoon."""
    A, B = 4, 5
    t, s = np.linspace(0, 1, A)[:, None], np.linspace(-1, 1, B)[None]
    for cx, cy in g.places(n):
        L = size[0] + (size[1] - size[0]) * rng.random()
        z0 = g.settle(cx, cy, L * 0.4, L * 0.35)[0]
        turn, count = rng.random() * TAU, 95
        k = np.arange(count)
        phi = k * 2.39996
        u = (k + 0.5) / count
        body = np.sin(np.pi * np.clip(u * 0.86 + 0.10, 0, 1)) ** 0.8 * L * 0.30
        # axis along local x; keep the upper scales only
        axis = (u - 0.5) * L
        keep = np.sin(phi) > -0.45
        body, axis, phi, u = body[keep], axis[keep], phi[keep], u[keep]
        m = len(u)
        long = L * 0.20 * np.sin(np.pi * np.clip(u * 0.9 + 0.08, 0, 1)) ** 0.7
        out = np.stack([np.full(m, 0.45), np.cos(phi), np.sin(phi)], -1)
        out /= np.linalg.norm(out, axis=-1, keepdims=True)
        side = np.stack([np.zeros(m), -np.sin(phi), np.cos(phi)], -1)
        up = np.cross(side, out)
        up *= np.where((up * np.stack([np.ones(m) * -1, np.zeros(m), np.zeros(m)], -1)).sum(-1, keepdims=True) < 0, 1, 1)
        base = np.stack([axis, np.cos(phi) * body * 0.55, np.sin(phi) * body * 0.55], -1)
        w = np.interp(t[:, 0], [0, .5, .85, 1], [.45, .9, 1.0, .55])[:, None] * s
        v = base[:, None, None] + out[:, None, None] * (t[None, ..., None] * long[:, None, None, None]) + side[:, None, None] * (w[None, ..., None] * (long * 0.52)[:, None, None, None])
        v = v + up[:, None, None] * ((0.18 * t ** 2 - 0.10 * w ** 2)[None, ..., None] * long[:, None, None, None])
        ca, sa = np.cos(turn), np.sin(turn)
        x, y = v[..., 0] * ca - v[..., 1] * sa + cx, v[..., 0] * sa + v[..., 1] * ca + cy
        v = np.stack([x, y, v[..., 2] + z0 + L * 0.10], -1).reshape(m, -1, 3)
        tone = g.tones([('#7a5a3e', .5), ('#8f7052', .3), ('#5f4633', .2)], 1)[0]
        c = np.broadcast_to((tone * np.interp(t[:, 0], [0, .6, 1], [.35, .9, 1.45])[:, None, None]), (A, B, 3)).reshape(-1, 3)[None] * (0.85 + 0.3 * rng.random((m, 1, 1)))
        g.batch.add(v, grid_quads(A, B), c, frames(v, A, B), 0.7)


TWIG = [('#6f5c49', .4), ('#5a4839', .3), ('#85725c', .2), ('#473a30', .1)]
g.roots(4, 80, (0.012, 0.022), [('#6a5240', .6), ('#584435', .4)])
needles(9000, (0.10, 0.19), 0.003, 0.0)
g.twigs(120, (0.08, 0.40), (0.0016, 0.0045), TWIG)
needles(9000, (0.11, 0.21), 0.004, 0.0)
bark(520, (0.008, 0.034))
g.leaves(90, (0.05, 0.10), 0.26, [('#6b4d33', .5), ('#8a6a45', .5)])
needles(8000, (0.12, 0.22), 0.004, 0.15)
g.twigs(70, (0.12, 0.60), (0.0022, 0.0070), TWIG)
bark(160, (0.008, 0.026))
needles(5000, (0.12, 0.22), 0.004, 0.0)
cones(16, (0.055, 0.090))
needles(260, (0.12, 0.22), 0.004, 0.0)
# a few seedlings and blades of grass where light gets in
n = 900
p = g.places(n, g.field(0.4, 1.6, 9), 5)
tip = g.tones([('#76803e', .5), ('#8f8a4c', .5)], n)
g.blades(p, g.at(g.pile, p), rng.random(n) * TAU, 0.05 + 0.09 * rng.random(n), 0.0028 + 0.002 * rng.random(n), 0.5 + 0.6 * rng.random(n), tip, tip * 0.6, 0.55)
g.render('pinefloor')
