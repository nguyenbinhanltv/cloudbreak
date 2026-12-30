"""Pieces that the scripts of Ô Quy Hồ share: shingle roofs, laced tarpaulins, stones, bamboo."""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from housekit import *  # noqa: E402,F401,F403

SHINGLE = St('shingle', (.95, .92, .88), moss=.16, smooth=30)
GRANITE = St('granite', (1, 1, 1), moss=.10)
CANE = St('bamboo', srgb('#cbb98c'), smooth=70, scale=.5)
SPLIT = St('plank', (.90, .84, .76), moss=.12)
LOG = St('bark', (.92, .88, .84), smooth=70)
POLE = St('wood', srgb('#8d8069'), rot=True, smooth=70)
BLACK = St('paint', (.02, .019, .018))
#: How many sides round things have at each level.
SIDES = (8, 5, 3)

#: Mông houses are roofed with split fokienia boards. The kit builds them the way it builds tin: thin, straight, rafters below.
ROOFS['tin'] = (SHINGLE, .06, .06, .11)


def torus(p, c, r, t, n, m, st):
    """A ring lying flat: tyres, hoops."""
    p.lathe([(r + t * math.cos(a), t * math.sin(a)) for a in np.linspace(-np.pi, np.pi, m + 1)], n, st, c)


def boulder(p, c, size, seed, st, n=7, flat=.7):
    """A stone of about `size` metres that lies on its broad side."""
    g = np.random.default_rng(seed)
    q = Part()
    prof = [(.0, 0), (.42, .02), (.52, .22), (.44, .46), (.22, .60), (.0, .63)] if n > 5 else [(.45, 0), (.5, .25), (.0, .6)]
    q.lathe(prof, n, st.but(smooth=30, off=(g.uniform(0, 3), g.uniform(0, 3))))
    k = g.uniform(-1, 1, (4, 3))
    def push(v):
        w = 1 + .16 * np.sin(v @ k[0] * 6 + 1) + .13 * np.sin(v @ k[1] * 9 + 2)
        return v * np.stack([w, w, .9 + .1 * w], 1)
    q.map(push)
    p += q.size(size, size * g.uniform(.65, .95), size * flat).turn(g.uniform(0, 360)).move(*c)


def drape(p, corners, st, nx, ny, folds=.05, sag=0., seed=0, both=True, pin=None):
    """
    A tarpaulin between four corners (lower left, lower right, upper right, upper left): folds hang from the upper edge,
    `sag` sinks the middle (roofs). pin(a, b) -> metres it is pushed along its normal.
    """
    a, b, c, d = (np.asarray(v, float) for v in corners)
    n = np.cross(b - a, d - a)
    n /= np.linalg.norm(n)
    g = np.random.default_rng(seed)
    f = g.uniform(0, 6.3, 4)
    rows = []
    for j in range(ny + 1):
        v = j / ny
        row = []
        for i in range(nx + 1):
            u = i / nx
            q = (a * (1 - u) + b * u) * (1 - v) + (d * (1 - u) + c * u) * v
            w = folds * (.35 + .65 * (1 - v)) * (math.sin(u * 13 + f[0] + v * 1.3) + .6 * math.sin(u * 27 + f[1] - v * 2) + .3 * math.sin(v * 9 + f[2] + u * 4))
            q = q + n * (w + (pin(u, v) if pin else 0))
            q[2] -= sag * math.sin(math.pi * u) * math.sin(math.pi * v)
            row.append(q)
        rows.append(row)
    p.grid(rows, st.but(smooth=75))
    if both:
        p.grid([[q - n * .012 for q in r] for r in rows], st.but(smooth=75, tint=st.tint * .6), flip=True)
    return rows


def pyramid(p, half, z0, rise, st, thick, lod, hollow=.16, seed=1):
    """Roof over a square, every side curved a little inwards, hips covered with boards. half = eaves from the middle."""
    nx, ny = ((8, 5), (4, 3), (1, 2))[lod]
    k = lambda t: z0 + rise * (t - hollow * math.sin(math.pi * t))
    l = math.hypot(half, rise)
    for s in range(4):
        q = Part()
        rows, uv = [], []
        for j in range(ny + 1):
            t = j / ny
            h = half * (1 - t)
            rows.append([(-h + 2 * h * i / nx, -h, k(t) + (.035 * (fbm(np.array([[-h + 2 * h * i / nx, s * 9., t * 4.]]), .7, seed)[0] - .5) * 2 if lod == 0 and t < 1 else 0)) for i in range(nx + 1)])
            uv.append([(-h + 2 * h * i / nx + s * .77, t * l) for i in range(nx + 1)])
        q.grid(rows, st, uv=np.array(uv))
        if lod < 2:
            low = [[(x, y, z - thick) for x, y, z in r] for r in rows]
            q.grid(low, BEAM.but(tint=BEAM.tint * .45), flip=True)
            q.grid([low[0], rows[0]], st.but(tint=st.tint * .5, smooth=0))
        p += q.turn(90 * s)
    if lod < 2:
        for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            path = [(sx * half * (1 - t), sy * half * (1 - t), k(t) + .015) for t in np.linspace(-.02, .97, 6 if lod == 0 else 3)]
            p.sweep(path, [(.13, -.03), (0, .05), (-.13, -.03)], st.but(tint=st.tint * .85, smooth=0), closed=False)


def shingles_loose(p, at, seed, n, st=SHINGLE):
    """Single boards that lie crooked on a slope. at(g) -> (x, y, z, angle of the slope in degrees)."""
    g = np.random.default_rng(seed)
    for _ in range(n):
        x, y, z, tilt = at(g)
        q = Part().box((0, 0, 0), (g.uniform(.14, .22), g.uniform(.4, .6), .022), st.but(surf='plank', tint=np.array([.95, .93, .9]) * g.uniform(.7, 1.2), rot=False, off=(g.uniform(0, 2), g.uniform(0, 2))), skip='B')
        p += q.turn(g.uniform(-14, 14)).tilt('x', tilt + g.uniform(1, 5)).move(x, y, z + .01)


def bulb(p, x, y, z, lod, top=.35):
    """An energy-saving bulb on its wire."""
    if lod == 2:
        return
    p.cyl((x, y, z + .10), (x, y, z + top), .005, n=3, st=BLACK)
    p.cyl((x, y, z + .06), (x, y, z + .12), .018, n=6 if lod == 0 else 4, st=St('paint', '#d9d6cb'), caps='1')
    p.lathe([(.0, -.03), (.026, -.015), (.034, .015), (.022, .06)], 7 if lod == 0 else 4, St('paint', srgb('#fff1cf') * 1.6, smooth=70), (x, y, z))
