"""Writes the terraces in a compact form: terraces.json (what is where) and terraces.bin (raw deflate).

Maps on the grid of the land (2 m), one byte plane after the other, zigzag differences to the plane through three neighbours:
    level   16 bit, 1/512 step
    pinch    8 bit, 0..255
    room     8 bit, 128 + 16 per metre
    field   16 bit, number of the field, 0 = none; difference to the left neighbour
    bund     4 bit, distance to the nearest bund without a step, 0.35 m each
Fields, one column after the other (16 bit): height above the lowest in cm, area * 4 + state, heading of the rows, shade, metres
to the road, floor index.
Lines: left field, right field, number of points (16 bit each), then x and z of all points as differences in 1/16 m."""
from __future__ import annotations

import json
import zlib
from pathlib import Path

import numpy as np
from scipy import ndimage as nd
from scipy.spatial import cKDTree

UNIT = 1 / 16


def zigzag(a):
    a = a.astype(np.int64)
    return np.where(a >= 0, a * 2, -a * 2 - 1)


def planes(z, count):
    z = np.asarray(z).ravel()
    assert z.min() >= 0 and z.max() < 256 ** count, (z.min(), z.max())
    return b''.join(((z >> (8 * k)) & 255).astype(np.uint8).tobytes() for k in range(count))


def plane_difference(q):
    p = np.pad(q.astype(np.int64), ((1, 0), (1, 0)))
    left, up, corner = p[1:, :-1], p[:-1, 1:], p[:-1, :-1]
    guess = left + up - corner
    guess[0, :], guess[:, 0] = left[0, :], up[:, 0]
    guess[0, 0] = 0
    return q - guess


def left_difference(q):
    return np.diff(q.astype(np.int64), axis=1, prepend=0)


def write(out: Path, lv, f, lines, say=print):
    out.mkdir(parents=True, exist_ok=True)
    g = lv.g
    keep = lv.room > -5
    _, (j, i) = nd.distance_transform_edt(~keep, return_indices=True)
    level = np.round(np.clip(lv.level, 0, 127) * 512).astype(np.int64)[j, i]
    pinch = np.round(lv.pinch * 255).astype(np.int64)[j, i]
    room = np.clip(np.round(lv.room * 16) + 128, 0, 255).astype(np.int64)

    # The number of the field at each sample: of the four squares around it the one that lies on its level.
    from fields import level_index
    k = level_index(lv.level, lv.pinch)
    lab = np.pad(f.label, ((1, 1), (1, 1)))
    index = np.r_[-9, f.index]
    best = np.zeros(k.shape, np.int64)
    for dj, di in ((0, 0), (0, 1), (1, 0), (1, 1)):
        q = lab[dj:dj + 2 * g.nz:2, di:di + 2 * g.nx:2][:g.nz, :g.nx]
        best = np.where((best == 0) & (index[q] == k), q, best)
    best = np.where(lv.room > 0, best, 0)

    # Bunds without a step: squares next to another field of the same height.
    a = f.label
    mark = np.zeros(a.shape, bool)
    for axis in (0, 1):
        o = np.roll(a, 1, axis)
        m = (a != o) & (a > 0) & (o > 0) & (index[a] == index[o])
        mark |= m | np.roll(m, -1, axis)
    J, I = np.nonzero(mark)
    key = np.r_[0, f.area * 1024 + f.index]
    tree = cKDTree(np.c_[f.x[J, I], f.z[J, I], key[a[J, I]] * 1000.0])
    x, z = g.mesh()
    m = best > 0
    far = np.full(k.shape, 15, np.int64)
    d, _ = tree.query(np.c_[x[m], z[m], key[best[m]] * 1000.0], distance_upper_bound=6, workers=3)
    far[m] = np.clip(np.round(np.maximum(np.where(np.isfinite(d), d, 9) - 0.5, 0) / 0.35), 0, 15)

    base = float(np.floor(f.y.min()))
    pts = np.round((np.vstack(lines.lines) - [g.x0, g.z0]) / UNIT).astype(np.int64)
    counts = np.array([len(q) for q in lines.lines])
    parts = dict(
        level=planes(zigzag(plane_difference(level)), 3), pinch=planes(zigzag(plane_difference(pinch)), 2), room=planes(zigzag(plane_difference(room)), 2),
        field=planes(zigzag(left_difference(best)), 3), bund=planes(zigzag(left_difference(far)), 1),
        fields=b''.join(planes(c, 2) for c in (np.round((f.y - base) * 100).astype(int), f.area * 4 + f.state, np.round((f.rows % np.pi) / np.pi * 65535).astype(int),
                                               np.round(f.shade * 255).astype(int), np.clip(np.round(np.maximum(f.off, 0)), 0, 9999).astype(int), f.index)),
        lines=planes(lines.sides[:, 0], 2) + planes(lines.sides[:, 1], 2) + planes(counts, 2)
        + planes(zigzag(np.diff(pts[:, 0], prepend=0)), 3) + planes(zigzag(np.diff(pts[:, 1], prepend=0)), 3),
    )
    data, meta = b'', []
    for name, raw in parts.items():
        c = zlib.compressobj(9, zlib.DEFLATED, -15, 9)
        packed = c.compress(raw) + c.flush()
        meta.append(dict(name=name, at=len(data), size=len(packed)))
        data += packed
    (out / 'terraces.bin').write_bytes(data)
    text = json.dumps(dict(
        version=1, x0=g.x0, z0=g.z0, cell=g.cell, nx=g.nx, nz=g.nz, base=base, unit=UNIT, fields=int(f.count), lines=len(counts), points=int(counts.sum()),
        parts=meta, areas=[dict(name=n, step=lv.place.AREAS[n]['step'], heights=[float(v) for v in h]) for n, h in zip(lv.names, lv.heights)]),
        separators=(',', ':'))
    (out / 'terraces.json').write_text(text)
    say('stored ' + ', '.join(f"{p['name']} {p['size'] / 1024:.0f}" for p in meta) + f' kB; {len(data) / 1048576:.2f} MB in all')
