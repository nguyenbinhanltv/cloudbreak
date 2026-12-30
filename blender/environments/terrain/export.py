"""Last stage: writes the land in a compact form the browser can unpack with its built-in inflate.

land.json    grids, quantisation, point lists, tunnel roofs, and a few road positions to recognise the track again;
             `outside` = height beyond the largest grid, where a place does not end in the open sea
height<k>.bin   16 bit heights: difference to a plane through three neighbours, low bytes first, then high bytes
cover<k>.bin    masks at half resolution, one channel after the other: difference to the left/upper mean
points.bin      mesh points: x and z in eighths of a metre, y in sixteenths above the height grid, sorted along a Z-curve
All .bin files are raw deflate streams.
"""
from __future__ import annotations

import json
import zlib
from pathlib import Path

import numpy as np

from grids import Grid
from masks import Composite
from place import Place

# Stored channels and how many steps each has.
COVER = [('ao', 63), ('grass', 31), ('vine', 31), ('rock', 31), ('sand', 31), ('soil', 31), ('flow', 31)]
UNIT_XZ, UNIT_Y = 0.125, 0.0625


def pack(data: bytes) -> bytes:
    z = zlib.compressobj(9, zlib.DEFLATED, -15, 9)
    return z.compress(data) + z.flush()


def zigzag(a: np.ndarray) -> np.ndarray:
    a = a.astype(np.int64)
    return np.where(a >= 0, a * 2, -a * 2 - 1)


def plane_difference(q: np.ndarray) -> np.ndarray:
    p = np.pad(q.astype(np.int64), ((1, 0), (1, 0)))
    p[0, 1:] = 0
    left, up, corner = p[1:, :-1], p[:-1, 1:], p[:-1, :-1]
    guess = left + up - corner
    guess[0, :] = left[0, :]
    guess[:, 0] = up[:, 0]
    guess[0, 0] = 0
    return q - guess


def mean_difference(q: np.ndarray) -> np.ndarray:
    p = np.pad(q.astype(np.int64), ((1, 0), (1, 0)))
    left, up = p[1:, :-1], p[:-1, 1:]
    guess = (left + up) >> 1
    guess[0, :] = left[0, :]
    guess[:, 0] = up[:, 0]
    guess[0, 0] = 0
    return q - guess


def planes(a: np.ndarray, count: int) -> bytes:
    """Zigzag numbers split into byte planes, lowest first."""
    z = zigzag(a).ravel()
    assert z.max() < 256 ** count, z.max()
    return b''.join(((z >> (8 * k)) & 255).astype(np.uint8).tobytes() for k in range(count))


def morton(x: np.ndarray, z: np.ndarray) -> np.ndarray:
    def spread(v):
        v = v.astype(np.uint64)
        for shift, mask in ((16, 0x0000FFFF0000FFFF), (8, 0x00FF00FF00FF00FF), (4, 0x0F0F0F0F0F0F0F0F), (2, 0x3333333333333333), (1, 0x5555555555555555)):
            v = (v | (v << np.uint64(shift))) & np.uint64(mask)
        return v
    return spread(x) | (spread(z) << np.uint64(1))


def write(place: Place, out: Path, grids: list[Grid], heights: list[np.ndarray], masks: list[dict], mesh: dict, road, report=print) -> None:
    out.mkdir(parents=True, exist_ok=True)
    total = 0

    def put(name: str, data: bytes) -> None:
        nonlocal total
        packed = pack(data)
        (out / name).write_bytes(packed)
        total += len(packed)
        report(f'{name}: {len(packed) / 1024:.0f} kB')

    # Shadows of the mountains are not stored: the game works them out for the sun of the day (terrainTextures.ts, sweepSun).
    channels = COVER + [(name, 63) for name in place.extra_masks]
    meta = dict(version=1, seaLevel=0.0, levels=[], cover=[dict(name=n, steps=s) for n, s in channels])
    if place.outside != Place.outside:
        meta['outside'] = place.outside
    stored = []
    for k, (g, h) in enumerate(zip(grids, heights)):
        base = float(np.floor(h.min()))
        step = max(place.height_step[k], float(np.ceil((h.max() - base) / 650) / 100))
        q = np.round((h - base) / step).astype(np.int64)
        assert q.max() < 65536
        stored.append((q * step + base).astype(np.float32))
        put(f'height{k}.bin', planes(plane_difference(q), 2))
        half = g.coarser(2)
        data = b''
        for name, steps in channels:
            if name == 'grass':
                m = masks[k]
                a = np.clip(1 - m['forest'] - m['rock'] - m['sand'] - m['soil'], 0, 1)
            else:
                a = masks[k][name]
            data += planes(mean_difference(np.round(np.clip(a, 0, 1) * steps).astype(np.int64)), 1)
        put(f'cover{k}.bin', data)
        meta['levels'].append(dict(x0=g.x0, z0=g.z0, cell=g.cell, nx=g.nx, nz=g.nz, base=base, step=step,
                                   height=f'height{k}.bin', cover=f'cover{k}.bin', coverNx=half.nx, coverNz=half.nz))

    pts, rank = mesh['points'], mesh['rank']
    far = grids[-1]
    qx = np.round((pts[:, 0] - far.x0) / UNIT_XZ).astype(np.int64)
    qz = np.round((pts[:, 1] - far.z0) / UNIT_XZ).astype(np.int64)
    order = np.lexsort((morton(qx, qz), rank))
    qx, qz, y, rank = qx[order], qz[order], pts[order, 2], rank[order]
    # No two points may fall on the same spot after rounding.
    key = qx * (1 << 24) + qz
    _, first = np.unique(key, return_index=True)
    first = np.sort(first)
    qx, qz, y, rank = qx[first], qz[first], y[first], rank[first]
    ground = Composite(grids, stored)(qx * UNIT_XZ + far.x0, qz * UNIT_XZ + far.z0)
    qy = np.round((y - ground) / UNIT_Y).astype(np.int64)
    groups = []
    data = b''
    for n, limit in enumerate(mesh['steps']):
        m = rank == n
        groups.append(dict(limit=limit, count=int(m.sum())))
        if m.any():
            data += planes(np.diff(qx[m], prepend=0), 3) + planes(np.diff(qz[m], prepend=0), 3) + planes(np.diff(qy[m], prepend=0), 2)
    put('points.bin', data)
    meta['points'] = dict(file='points.bin', x0=far.x0, z0=far.z0, unit=UNIT_XZ, unitY=UNIT_Y, groups=groups)
    meta['roofs'] = [[[round(float(v), 2) for v in p] for p in roof] for roof in mesh.get('roofs', [])]
    meta['roofColumns'] = mesh.get('roofColumns', 0)
    marks = [road.index(s) for s in range(0, int(road.s[road.real][-1]) + 1, 300)]
    meta['road'] = [[float(road.s[i]), round(float(road.x[i]), 2), round(float(road.y[i]), 2), round(float(road.z[i]), 2)] for i in marks]
    text = json.dumps(meta, separators=(',', ':'))
    (out / 'land.json').write_text(text)
    report(f'{len(qx)} points, {(total + len(text)) / 1048576:.2f} MB in all')
