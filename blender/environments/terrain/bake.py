"""Builds the land of one place and writes public/environments/<track id>/.

    tools/heavy.sh uv run -q --with numpy --with scipy --with pillow python blender/environments/terrain/bake.py <track id> [stage ...]

Stages: far middle near shape masks mesh export (default: all, about four minutes). Every stage leaves its result in a
cache folder in the system's temporary directory, one for each place, so a single stage can be repeated:
`bake.py <track id> masks mesh export`. `preview` draws the shaped land from above into the cache folder.
The result depends only on places/<track id>.py, public/tracks/<track id>.json and fixed random seeds.

For trying things out: --place <file.py>, --track-file <file.json>, --out <folder> replace the usual files, and the variable
TERRAIN_CACHE the cache folder.
"""
from __future__ import annotations

import argparse
import os
import pickle
import sys
import tempfile
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from land import Coast, build_far, refine, valley_floor  # noqa: E402
from place import load  # noqa: E402
from road import Beside, Road  # noqa: E402
import shape  # noqa: E402

ROOT = Path(__file__).resolve().parents[3]
STAGES = ['far', 'middle', 'near', 'shape', 'preview', 'masks', 'mesh', 'export']


class Bake:
    def __init__(self, name: str, place: str | None, track: str | None, out: str | None):
        self.t0 = time.time()
        self.place = load(place or name)
        self.out = Path(out) if out else ROOT / 'public/environments' / name
        self.cache = Path(os.environ.get('TERRAIN_CACHE', Path(tempfile.gettempdir()) / 'cloudbreak-terrain' / name))
        road = Road(Path(track) if track else ROOT / f'public/tracks/{name}.json')
        self.views = self.place.views if self.place.views is not None else road.views
        road.allow(self.place.cuts, self.place.drops)
        self.grids = self.place.grids(road)
        self.road = road.extended(self.place.tails)
        self.coast = Coast(self.place)

    def say(self, text: str) -> None:
        print(f'[{time.time() - self.t0:6.1f} s] {text}', flush=True)

    def keep(self, name: str, value) -> None:
        self.cache.mkdir(parents=True, exist_ok=True)
        with open(self.cache / f'{name}.pkl', 'wb') as f:
            pickle.dump(value, f, protocol=5)

    def recall(self, name: str):
        with open(self.cache / f'{name}.pkl', 'rb') as f:
            return pickle.load(f)

    def beside(self, g) -> Beside:
        b = Beside(self.road, g, self.views, 170.0, self.place.stacked, self.place.fills)
        b.spare(shape.view_room(self.place, g))
        return b

    def far(self):
        g, at = self.grids[2], self.road.points(8)
        drowned = (g.sample(self.coast.fields(g)[0], at[:, 0], at[:, 1]) < -40).mean()
        if drowned > 0.1:
            raise SystemExit(f'{drowned:.0%} of the road lies in the sea: does the outline in `land` go all the way round its land?')
        self.keep('far', build_far(self.place, self.grids[2], self.coast, self.road, self.say))

    def finer(self, name: str, k: int, before: str):
        """Continues on the next finer grid."""
        coarse, g = self.grids[k + 1], self.grids[k]
        h, area, rivers = self.recall(before)
        self.keep(name, refine(self.place, coarse, h, rivers, area, g, self.coast, self.road, beside=self.beside(g), report=self.say,
                               **self.place.erosion[name]))

    def middle(self):
        self.finer('middle', 1, 'far')

    def near(self):
        self.finer('near', 0, 'middle')

    def shape(self):
        """Coast, road bench, building ground; then the three grids are fitted into one another."""
        heights, sands, areas = [], [], []
        for k, (name, g) in enumerate(zip(('near', 'middle', 'far'), self.grids)):
            h, area, _ = self.recall(name)
            shore, soft, calm = self.coast.fields(g)
            h, sand = shape.coast_line(self.place, g, shape.round_crests(g, h, shore, self.place.crests), shore, soft, calm)
            if k < 2:
                h = shape.finish_near(self.place, self.road, self.beside(g), g, h, valley_floor(self.place, self.coast, shore, soft), shore, self.say)
            else:
                h, _ = shape.sculpted(self.place, g, h, self.road, shore)
            heights.append(h)
            sands.append(sand)
            areas.append(area)
        shape.nest(self.grids, heights)
        shape.check(self.road, self.beside(self.grids[0]), self.views, self.grids[0], heights[0], self.say)
        self.keep('shape', (heights, sands, areas))
        self.say('shaped')

    def preview(self):
        import preview
        heights, _, _ = self.recall('shape')
        for name, g, h in zip(('near', 'middle', 'far'), self.grids, heights):
            preview.picture(g, h, self.road, contour=50).save(self.cache / f'{name}.png')
        self.say(f'pictures in {self.cache}')

    def masks(self):
        import masks
        heights, sands, areas = self.recall('shape')
        self.keep('masks', masks.build(self.place, self.grids, heights, areas, sands, self.coast, self.road, self.say))

    def mesh(self):
        import mesh
        heights, _, _ = self.recall('shape')
        self.keep('mesh', mesh.build(self.place, self.grids, heights, self.recall('masks'), self.coast, self.road, self.say))

    def export(self):
        import export
        heights, _, _ = self.recall('shape')
        export.write(self.place, self.out, self.grids, heights, self.recall('masks'), self.recall('mesh'), self.road, self.say)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('track', help='track id')
    parser.add_argument('stages', nargs='*', help='some of: ' + ' '.join(STAGES))
    for option in ('--place', '--track-file', '--out'):
        parser.add_argument(option)
    q = parser.parse_intermixed_args()
    unknown = [s for s in q.stages if s not in STAGES]
    if unknown:
        sys.exit(f'unknown stage {unknown}; choose from {STAGES}')
    bake = Bake(q.track, q.place, q.track_file, q.out)
    for name in STAGES:
        if name in q.stages if q.stages else name != 'preview':
            getattr(bake, name)()
    bake.say('done')
