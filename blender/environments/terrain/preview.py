"""Pictures of the grids for judging the shape from above."""
from __future__ import annotations

import numpy as np
from PIL import Image, ImageDraw

from grids import Grid


def shade(g: Grid, h: np.ndarray, azimuth: float = 300, elevation: float = 40, exaggerate: float = 1.0) -> np.ndarray:
    gz, gx = np.gradient(h * exaggerate, g.cell)
    a, e = np.radians(azimuth), np.radians(elevation)
    lx, ly, lz = np.sin(a) * np.cos(e), np.sin(e), -np.cos(a) * np.cos(e)
    return np.clip((-gx * lx + ly - gz * lz) / np.sqrt(gx * gx + gz * gz + 1), 0, 1)


def picture(g: Grid, h: np.ndarray, road=None, tint=None, scale: int = 1, box=None, contour: float = 0) -> Image.Image:
    """Hillshade with sea, contours and the road. `box` = x0, z0, x1, z1."""
    if box:
        i0, i1 = [int(np.clip((v - g.x0) / g.cell, 0, g.nx)) for v in (box[0], box[2])]
        j0, j1 = [int(np.clip((v - g.z0) / g.cell, 0, g.nz)) for v in (box[1], box[3])]
        h = h[j0:j1, i0:i1]
        if tint is not None:
            tint = tint[j0:j1, i0:i1]
        g = Grid(g.x0 + i0 * g.cell, g.z0 + j0 * g.cell, g.cell, i1 - i0, j1 - j0)
    s = shade(g, h) * 0.75 + 0.25 * shade(g, h, 100, 20)
    base = np.stack([0.42 + h * 0.00035, 0.52 + h * 0.0002, 0.33 + h * 0.00035], -1) if tint is None else tint
    rgb = np.clip(base * (0.25 + 1.25 * s[..., None]), 0, 1)
    sea = h < 0
    q = np.exp(np.clip(h, -60, 0) / 9)[sea]
    rgb[sea] = np.stack([0.07 + 0.2 * q, 0.2 + 0.24 * q, 0.34 + 0.16 * q], -1)
    if contour:
        k = np.floor(h / contour)
        line = (k != np.roll(k, 1, 0)) | (k != np.roll(k, 1, 1))
        rgb[line & ~sea] *= 0.72
    image = Image.fromarray((rgb * 255).astype(np.uint8)).resize((g.nx * scale, g.nz * scale), Image.BICUBIC)
    if road is not None:
        draw = ImageDraw.Draw(image)
        pts = [((x - g.x0) / g.cell * scale, (z - g.z0) / g.cell * scale) for x, z in zip(road.x[::4], road.z[::4])]
        draw.line(pts, fill=(255, 235, 120), width=max(1, scale))
    return image


def cover_picture(g: Grid, h: np.ndarray, masks: dict, road=None, box=None, scale: int = 1) -> Image.Image:
    """Map in the colours of the ground, lit from the morning sun."""
    big = lambda a: np.repeat(np.repeat(a, 2, 0), 2, 1)[:h.shape[0], :h.shape[1]][..., None]
    rgb = lambda c: np.array([int(c[i:i + 2], 16) for i in (1, 3, 5)]) / 255
    grass = np.clip(1 - masks['forest'] - masks['rock'] - masks['sand'] - masks['soil'], 0, 1)
    c = np.ones(h.shape + (3,)) * rgb('#4B5630')
    c = c + (rgb('#7A8A44') - c) * 0.8 * big(masks['vine'])
    c = c + (rgb('#8E9658') - c) * big(grass)
    c = c + (rgb('#8D8780') - c) * big(masks['rock'])
    c = c + (rgb('#94734B') - c) * big(masks['soil'])
    c = c + (rgb('#D2C6AE') - c) * big(masks['sand'])
    c = c * (1 - 0.35 * big(masks['flow'])) * (0.35 + 0.65 * big(masks['ao']))
    return picture(g, h, road, tint=c, box=box, scale=scale)
