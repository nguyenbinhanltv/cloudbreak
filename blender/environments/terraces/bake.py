"""Makes the rice terraces of a place from its finished land and writes public/environments/<track id>/terraces.*

    tools/heavy.sh uv run -q --with numpy --with scipy --with pillow python blender/environments/terraces/bake.py <track id>

Run it again after every bake of the land. Needs land.json and height0.bin of the place, public/tracks/<track id>.json and
places/<track id>.py. For trials: --land <.npz with nx, nz, H, or shape.pkl of the land's cache>, --out <folder>, --cache <folder>, --preview."""
from __future__ import annotations

import argparse
import importlib.util
import json
import sys
import time
import zlib
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from fields import Grid, Levels  # noqa: E402
import cut  # noqa: E402
import outline  # noqa: E402
import store  # noqa: E402

ROOT = HERE.parents[2]


def module(path: Path, name: str):
    spec = importlib.util.spec_from_file_location(name, path)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


def baked_land(folder: Path) -> tuple[Grid, np.ndarray]:
    """The finest grid of a baked land (see terrain/export.py)."""
    meta = json.loads((folder / 'land.json').read_text())['levels'][0]
    g = Grid(meta['x0'], meta['z0'], meta['cell'], meta['nx'], meta['nz'])
    raw = np.frombuffer(zlib.decompress((folder / meta['height']).read_bytes(), -15), np.uint8).astype(np.int64)
    n = g.nx * g.nz
    v = (raw[:n] | raw[n:2 * n] << 8).reshape(g.nz, g.nx)
    q = np.where(v & 1, -(v >> 1) - 1, v >> 1)
    q[0] = np.cumsum(q[0])
    q[1:, 0] = q[0, 0] + np.cumsum(q[1:, 0])
    # Each value is the difference to the plane through its three neighbours: summing up twice gives it back.
    q[1:, 1:] = np.cumsum(np.cumsum(q[1:, 1:], 0), 1) + q[:1, 1:] + q[1:, :1] - q[0, 0]
    return g, (meta['base'] + q * meta['step']).astype(np.float32)


def rough_land(file: str) -> tuple[Grid, np.ndarray]:
    g = Grid(-460, -2200, 2, 1024, 1568)
    x, z = g.mesh()
    from scipy import ndimage as nd
    if file.endswith('.pkl'):
        # The cache of the land's bake, stage `shape`.
        import pickle
        heights = pickle.load(open(file, 'rb'))[0]
        return g, heights[0].astype(np.float32)
    d = np.load(file)
    at = [(z - d['nz'][0]) / (d['nz'][1] - d['nz'][0]), (x - d['nx'][0]) / (d['nx'][1] - d['nx'][0])]
    return g, nd.map_coordinates(d['H'].astype(np.float32), at, order=1, mode='nearest').astype(np.float32)


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument('track')
    p.add_argument('--land')
    p.add_argument('--out')
    p.add_argument('--preview')
    q = p.parse_args()
    t0 = time.time()

    def say(text):
        print(f'[{time.time() - t0:5.1f} s] {text}', flush=True)

    place = module(HERE / 'places' / f'{q.track}.py', 'terrace_place')
    # Brooks, ditches and yards as the land really has them.
    sys.path.append(str(HERE.parent / 'terrain'))
    place.meet(module(HERE.parent / 'terrain/places' / f'{q.track}.py', 'land_place'))
    folder = ROOT / 'public/environments' / q.track
    g, height = rough_land(q.land) if q.land else baked_land(folder)
    road = json.loads((ROOT / f'public/tracks/{q.track}.json').read_text())
    levels = Levels(place, g, height, road, say)
    fields = cut.Fields(place, levels, road, say)
    lines = outline.Lines(levels, fields, say)
    store.write(Path(q.out) if q.out else folder, levels, fields, lines, say)
    if q.preview:
        import look
        look.draw(Path(q.preview), levels, fields, lines, height, road)
    say('done')
