"""Which set of plants is being built, and where its parts live.

A set is a folder sets/<name>/ with
  cells.py    LAYOUT, SKINS, REACH, CELLS: the pictures of its leaf atlases
  barks.py    BARKS: painted bark, if it has any
  plants.py   the plants, each a function under @plant that returns three levels of detail
  canopy.py   the forest seen from above, if there is one
  atlas.json  written by pack_atlas.py: where the pictures ended up
Results go to public/models/flora/<name>/, public/textures/flora/<name>/ and public/textures/surfaces/canopy_<name>_*.webp.
"""
import importlib.util
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
PUBLIC = os.path.normpath(os.path.join(HERE, '..', '..', '..', 'public'))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

_current = None


class FloraSet:
    def __init__(self, name):
        global _current
        self.name, self.home = name, os.path.join(HERE, 'sets', name)
        if not os.path.isdir(self.home):
            raise SystemExit(f'no plant set "{name}" in {os.path.dirname(self.home)}')
        _current = self
        folder = getattr(self.module('cells'), 'FOLDER', name)
        self.models = os.path.join(PUBLIC, 'models', 'flora', folder)
        self.textures = os.path.join(PUBLIC, 'textures', 'flora', folder)
        self.canopy = os.path.join(PUBLIC, 'textures', 'surfaces', f'canopy_{folder}_' if folder else 'canopy_')
        self.atlas = os.path.join(self.home, 'atlas.json')

    def has(self, part):
        return os.path.exists(os.path.join(self.home, f'{part}.py'))

    def module(self, part):
        """cells, barks, plants or canopy of this set."""
        name = f'{self.name}_{part}'
        if name not in sys.modules:
            spec = importlib.util.spec_from_file_location(name, os.path.join(self.home, f'{part}.py'))
            sys.modules[name] = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(sys.modules[name])
        return sys.modules[name]


def current():
    return _current


if __name__ == '__main__':
    # The folder for the models of `--set NAME`, for build.sh.
    print(FloraSet(sys.argv[-1]).models)
