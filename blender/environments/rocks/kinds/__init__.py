"""The kind of rock to build, named by the environment variable ROCK_KIND, and where its files go."""
import importlib
import os

KIND = os.environ.get('ROCK_KIND', 'granite')
_kind = importlib.import_module(f'kinds.{KIND}')
_root = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..', '..'))

CUTS = getattr(_kind, 'CUTS', {})
CELLS = getattr(_kind, 'CELLS', {})
LOOSE = getattr(_kind, 'LOOSE', {})
FILES = getattr(_kind, 'FILES', dict(cuts=f'{KIND}_cuts', relief=f'{KIND}_relief', mask=f'{KIND}_mask', loose=f'{KIND}_loose'))

# One GLB per rock, with all its levels of detail.
RAW = os.environ.get('ROCKS_RAW', os.path.join(_root, 'blender', 'exports', 'rocks'))
# Front views of the cut faces, on their way into the pictures.
SCRATCH = os.environ.get('ROCKS_SCRATCH', os.path.join(RAW, 'front'))
OUT = os.environ.get('ROCKS_OUT', os.path.join(_root, 'public', 'models', 'rocks'))
