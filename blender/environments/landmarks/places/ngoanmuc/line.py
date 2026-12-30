"""The line of the pipes as the game knows it, read from src/tracks/ngoanmuc/pipes.ts, and what the scripts of this place share."""
import re
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from parts import *  # noqa: E402,F401,F403

_TS = (ROOT / 'src/tracks/ngoanmuc/pipes.ts').read_text()
#: (u, height, kind, number of the block or 0)
KNEES = [(float(u), float(y), k, int(m or 0)) for u, y, k, m in re.findall(r"\{ u: (-?[\d.]+), y: ([\d.]+), kind: '(\w+)'(?:, mn: (\d+))? \}", _TS)]
APART = float(re.search(r'APART = ([\d.]+)', _TS)[1])
R = float(re.search(r'RADIUS = ([\d.]+)', _TS)[1])
STAND = float(re.search(r'STAND = ([\d.]+)', _TS)[1])


def slopes(i):
    """Slopes above and below knee i, in radians, positive downhill."""
    s = [math.atan2(a[1] - b[1], b[0] - a[0]) for a, b in zip(KNEES[:-1], KNEES[1:])]
    return s[max(0, i - 1)], s[min(i, len(s) - 1)]


# ------------------------------------------------------------------ what everything here is made of
SKIN = St('pipe+pipeworn', (1.09, 1.09, 1.09), mix=.10, smooth=60)
#: Grey-green oil paint of all steel that carries the pipes, #6F7A70, with rust breaking through.
GREEN = St('paint+steel', srgb('#93a095'), mix=.13, smooth=40)
GREENS = St('paint+steel', srgb('#93a095'), mix=.13)
IRON = St('paint+steel', srgb('#8a6248'), mix=.3)
RUSTY = St('paint+steel', srgb('#80492c'), mix=.3)
CRETE = St('oldcrete', (1.06, 1.04, 1.0))
CAP = St('oldcrete', (1.2, 1.17, 1.1))
RUBBLE = St('rubble', (1.08, 1.02, .94))
CUT = St('rubble', (1.22, 1.17, 1.08), scale=.72)
SIDES = (20, 12, 8)


def dusty(p, z0, z1, k=.25, tone=(1.0, .86, .66)):
    """Ochre dust that the rain has thrown against the foot of a wall."""
    t = np.asarray(tone)
    return p.shade(lambda q: 1 - (ramp(z1, z0, q[:, 2]) * k)[:, None] * (1 - t[None, :] * .9))
