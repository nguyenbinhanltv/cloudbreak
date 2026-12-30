"""Pictures of the finished fields from above, for looking at the composition."""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

COLOURS = np.array([[214, 178, 62], [181, 167, 67], [127, 154, 60], [168, 140, 100]])
GRASS = np.array([110, 127, 52])


def draw(out: Path, lv, f, lines, height, road):
    out.mkdir(parents=True, exist_ok=True)
    gz, gx = np.gradient(height, lv.g.cell)
    n = np.stack([-gx, np.ones_like(gx), -gz], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    light = np.clip(n @ np.array([-0.55, 0.62, 0.3]), 0, 1) * 0.9 + 0.35
    light = np.repeat(np.repeat(light, 2, 0), 2, 1)[:f.label.shape[0], :f.label.shape[1]]
    state = np.r_[4, f.state][f.label]
    c = np.vstack([COLOURS, GRASS])[state] * (0.86 + 0.28 * np.r_[0.5, f.shade][f.label])[..., None]
    img = np.clip(c * light[..., None], 0, 255).astype(np.uint8)
    whole = Image.fromarray(img)
    whole.resize((whole.width // 2, whole.height // 2), Image.BOX).save(out / 'all.png')
    g = f.g

    def crop(name, x0, z0, w, h, k):
        a = whole.crop((int(x0 - g.x0), int(z0 - g.z0), int(x0 - g.x0 + w), int(z0 - g.z0 + h))).resize((w * k, h * k), Image.NEAREST)
        d = ImageDraw.Draw(a)
        for q, (l, r) in zip(lines.lines, lines.sides):
            if q[:, 0].max() < x0 or q[:, 0].min() > x0 + w or q[:, 1].max() < z0 or q[:, 1].min() > z0 + h:
                continue
            kind = (200, 60, 40) if l == 0 or r == 0 else (40, 60, 20) if f.index[l - 1] != f.index[r - 1] else (90, 120, 50)
            d.line([((x - x0) * k, (z - z0) * k) for x, z in q], fill=kind, width=2)
        xs, zs = np.asarray(road['x']), np.asarray(road['z'])
        for side, half in ((-1, road['halfLeft']), (1, road['halfRight'])):
            o = side * (np.asarray(half) + 1.1)
            a_, h_ = o, np.asarray(road['heading'])
            d.line([((x - x0) * k, (z - z0) * k) for x, z in zip(xs + a_ * np.cos(h_), zs - a_ * np.sin(h_))], fill=(240, 240, 240), width=2)
        a.save(out / f'{name}.png')
    for name, box in PLACES.items():
        crop(name, *box)


PLACES = {'bowl': (150, -1480, 330, 240, 4), 'knoll': (840, -1560, 200, 190, 6), 'sea': (850, -900, 250, 260, 5), 'east': (1150, -1400, 280, 220, 5),
          'start': (-120, -300, 200, 220, 5), 'weave': (90, -900, 260, 260, 4)}
