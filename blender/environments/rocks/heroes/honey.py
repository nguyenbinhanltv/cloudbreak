"""
Granite of a hot dry coast: boulders that weathered round, piled on one another by nothing but time; crowns for cut walls, a standing
slab, balanced rocks, giants half buried in sand, sea cliffs of worn blocks, shore platforms, and a terrace of dead reef.
Everything is made of stones: superellipsoids with a few flat split faces, sheets that peel off, hollows that salt has eaten.
"""
from field import *

HONEY, PALE, ORANGE = colour('#A58A68'), colour('#C9B08C'), colour('#AE7440')
VARNISH, GREY, FRESH, CRACK = colour('#574B40'), colour('#8B8172'), colour('#D3B391'), colour('#3B3129')
SAND, STRAW, REEF, REEF_PALE = colour('#B9A67F'), colour('#A3946A'), colour('#7D7466'), colour('#A9A08E')


def rotation(yaw, pitch=0.0, roll=0.0):
    a, b, c = (math.radians(v) for v in (yaw, pitch, roll))
    z = np.array([[math.cos(a), -math.sin(a), 0], [math.sin(a), math.cos(a), 0], [0, 0, 1]])
    x = np.array([[1, 0, 0], [0, math.cos(b), -math.sin(b)], [0, math.sin(b), math.cos(b)]])
    y = np.array([[math.cos(c), 0, math.sin(c)], [0, 1, 0], [-math.sin(c), 0, math.cos(c)]])
    return (z @ x @ y).astype(F)


def stone(x, y, z, rx, ry, rz, yaw=0.0, pitch=0.0, roll=0.0, power=2.6, cuts=(), fillet=0.16):
    """One boulder: middle, half axes, turned; `cuts` = flat faces as (direction in the world, share of the way out that is left)."""
    r = rotation(yaw, pitch, roll)
    faces = []
    for n, share in cuts:
        n = unit(n)
        # how far the body reaches in this direction
        local = r.T @ n
        q = power / (power - 1)
        reach = float((np.abs(local * np.array([rx, ry, rz])) ** q).sum() ** (1 / q))
        faces.append((n.astype(F), share * reach))
    return dict(c=(x, y, z), r=(rx, ry, rz), m=r, power=power, faces=faces, fillet=fillet * min(rx, ry, rz), size=min(rx, ry, rz), far=1.25 * math.sqrt(rx * rx + ry * ry + rz * rz))


class Pile:
    """
    stones    see stone(); they touch, and lie one on the other
    h         grain of the volume; tris = triangles per level of detail
    skin      thickness of the sheets that peel off, metres; pits = 0..1 hollows eaten by salt; wave = metres of the broad unevenness
    joints    planes that cut through the whole pile: (normal, offset, half width, depth)
    mass      function(p) -> distance to the rock behind the stones, or None; back = y behind which nobody looks
    sand      height up to which sand has been blown against it (colour only)
    """

    def __init__(self, seed, stones, sink, h, tris, skin=0.10, pits=0.5, wave=0.020, joints=(), mass=None, back=None, sand=0.0, fresh=0.7, dark=1.0, box=None, wear=None):
        self.seed, self.stones, self.sink, self.h, self.tris = seed, stones, sink, h, tris
        self.skin, self.pits, self.wave, self.joints, self.mass, self.back, self.sand, self.fresh, self.dark, self.wear = skin, pits, wave, joints, mass, back, sand, fresh, dark, wear
        self.size = float(np.median([s['size'] for s in stones]))
        self.grain, self.streak, self.finest = 0.40 * self.size, 0.34 * self.size, 0.05
        lo, hi = np.full(3, 1e9), np.full(3, -1e9)
        for s in stones:
            e = np.abs(s['m']) @ np.array(s['r'])
            lo, hi = np.minimum(lo, np.array(s['c']) - e), np.maximum(hi, np.array(s['c']) + e)
        if box is not None:
            lo, hi = np.array(box[0], float), np.array(box[1], float)
        self.lo, self.hi = tuple(np.maximum(lo - 0.5, [-99, -99, -sink])), tuple(hi + 0.5)
        self.lo = (self.lo[0], self.lo[1], -sink)

    def shape(self, p, fine=False, parts=None):
        x, y, z = p
        s, R = self.seed, self.size
        n = x.size
        g1, g2 = noise(p, 3.0 * R, s + 1, beta=3.0), noise(p, 3.0 * R, s + 2, beta=3.0)
        d = np.full(n, 9.0, F)
        split = np.zeros(n, F)
        which = np.zeros(n, np.int16)
        for i, q in enumerate(self.stones):
            c, far = q['c'], q['far'] + 1.0
            at = np.nonzero((np.abs(x - c[0]) < far) & (np.abs(y - c[1]) < far) & (np.abs(z - c[2]) < far))[0]
            if not len(at):
                continue
            bend = 0.09 * q['size']
            u, v, w = x[at] - c[0] + bend * g1[at], y[at] - c[1] + bend * g2[at], z[at] - c[2] - bend * g1[at]
            m = q['m']
            a, b, e = (m[0, j] * u + m[1, j] * v + m[2, j] * w for j in range(3))
            k = q['power']
            t = ((np.abs(a / q['r'][0]) ** k + np.abs(b / q['r'][1]) ** k + np.abs(e / q['r'][2]) ** k) ** (1 / k) + 1e-6)
            body = np.sqrt(a * a + b * b + e * e) * (1 - 1 / t)
            # the longest half axis says little about a point beside a flat stone
            body = np.maximum(body, (t - 1) * q['size'] * 0.9)
            cut = np.full(len(at), -99.0, F)
            for f, off in q['faces']:
                cut = np.maximum(cut, f[0] * u + f[1] * v + f[2] * w - off)
            whole = smax(body, cut, q['fillet']) if q['faces'] else body
            near = whole < d[at]
            d[at] = np.where(near, whole, d[at])
            split[at] = np.where(near, smooth(-0.10 * q['size'], 0.0, cut - body), split[at])
            which[at] = np.where(near, i, which[at])
        if self.mass is not None:
            rock = self.mass(p, g1)
            split = np.where(rock < d, 0, split)
            d = np.minimum(d, rock)
        mid = noise(p, 0.9 * R, s + 4, beta=2.6)
        d = d + self.wave * R * mid
        # sheets: the outer skin has come off along curved lines, at the split faces less
        if self.skin:
            peel = 0.8 * noise(p, 3.6 * R, s + 3, beta=3.0) + 0.06 * mid + 0.45 * which.astype(F) % 1.3 - 0.4
            hard = 1 - 0.7 * split
            for level, share in ((0.62, 0.7), (-0.50, 0.45)):
                d = d + self.skin * share * hard * (smooth(level - 0.035, level + 0.035, peel) - 0.5)
        # hollows eaten out where the sun does not reach: under bulges and low on the sides
        if self.pits:
            pit = noise(p, 1.3 * R, s + 7, (1, 1, 1), beta=3.0) + 0.5 * noise(p, 5.0 * R, s + 6, beta=2.6)
            d = d + 0.20 * R * smooth(1.55, 2.2, pit) * self.pits
        for f, off, half, deep in self.joints:
            e = f[0] * x + f[1] * y + f[2] * z - off + 0.16 * R * g2
            d = np.maximum(d, np.where(d > -deep, half * (1 + np.minimum(d, 0) / deep) - np.abs(e), -9.0))
        if self.wear is not None:
            d = self.wear(p, d, g1, mid)
        # cracks that never opened
        crack = np.abs(noise(p, 1.5 * R, s + 8, (1, 1, 1), beta=2.8))
        line = smooth(0.030, 0.0, crack) * smooth(0.1, 0.9, noise(p, 1.9 * R, s + 9, beta=2.6))
        d = d + 0.05 * line
        if fine:
            d = d + 0.010 * noise(p, 0.26, s + 5, beta=1.2) + 0.022 * line
        if parts is not None:
            parts.update(split=split, which=which, mid=mid, broad=g1, line=line)
        return (0.90 * d).astype(F)

    def paint(self, p, n, ao, hollow, wet, parts):
        s, R = self.seed, self.size
        big, small, tiny = noise(p, 1.4 * R + 0.8, s + 60, beta=2.0), noise(p, 0.8, s + 61, beta=1.5), noise(p, 0.22, s + 62, beta=1.2)
        own = hashed(parts['which'], s) - 0.5
        up, side = np.clip(n[2], 0, 1), smooth(0.75, 0.25, np.abs(n[2]))
        c = blend(HONEY, PALE, 0.40 + 0.18 * big + 0.12 * small + 0.5 * own)
        # iron: warm bands on the flanks, strongest below the shoulders
        warm = smooth(-0.1, 1.2, noise(p, 1.9 * R, s + 63, (1, 1, 0.45), beta=2.0) + 0.3 * small)
        c = blend(c, ORANGE, 0.62 * warm * (0.35 + 0.65 * side))
        # old tops are grey, and nearly black where rain stands and runs over
        c = blend(c, GREY, 0.55 * smooth(0.35, 0.85, up) * smooth(-0.9, 0.7, small + big))
        lanes = np.abs(noise(p, 0.75, s + 64, (1, 1, 9), beta=1.9))
        run = smooth(0.95, 0.15, lanes) * smooth(-0.35, 0.8, noise(p, 1.6 * R, s + 65, (1, 1, 2.2), beta=2.0))
        c = blend(c, VARNISH, self.dark * np.clip(0.55 * wet * smooth(1.4, 0.2, lanes) + 0.60 * run * (0.25 + 0.75 * side) + 0.30 * smooth(0.6, 1.5, big) * up, 0, 0.82))
        # faces where a piece came off not so long ago
        young = self.fresh * parts['split'] * smooth(-1.1, 0.3, big + 0.5 * small)
        c = blend(c, blend(FRESH, ORANGE, 0.20 + 0.18 * small), 0.62 * young)
        c = blend(c, CRACK, 0.75 * smooth(0.58, 0.95, hollow) + 0.40 * smooth(0.60, 0.15, ao) + 0.45 * parts['line'])
        c = blend(c, PALE * 1.10, 0.35 * smooth(0.40, 0.12, hollow))
        c = c * (1 + 0.07 * small + 0.06 * tiny)
        if self.sand:
            level = p[2] - self.sand * (1 + 0.35 * big + 0.2 * small)
            c = blend(c, SAND * (1 + 0.08 * tiny), 0.85 * smooth(0.35, -0.05, level) + 0.7 * smooth(0.62, 0.86, n[2]) * smooth(1.6 * self.sand, 0.4 * self.sand, p[2]))
        return c


class Reef(Pile):
    """A terrace of dead coral: flat and pitted on top, a sharp overhanging lip towards the sea (front, -Y)."""

    def paint(self, p, n, ao, hollow, wet, parts):
        s = self.seed
        big, small = noise(p, 4.0, s + 60, beta=1.8), noise(p, 0.7, s + 61, beta=1.4)
        c = blend(REEF, REEF_PALE, 0.45 + 0.28 * big + 0.16 * small)
        c = blend(c, CRACK, 0.85 * smooth(0.52, 0.85, hollow) + 0.6 * smooth(0.7, 0.25, ao))
        return blend(c, SAND, 0.5 * smooth(0.7, 1.7, big - 0.4 * small) * smooth(0.6, 0.9, n[2]))


# ------------------------------------------------------------------------------------------------ rows

def row(seed, length, sizes, depth, high, bury=0.35, power=(2.3, 3.0), second=0.45, spread=0.8):
    """Boulders in a row from -length/2 to length/2, big and small in turn, some riding on others."""
    rng = np.random.default_rng(seed)
    out, x = [], -length / 2
    k = 0
    while x < length / 2:
        big = sizes[k % len(sizes)] * rng.uniform(0.92, 1.08)
        rx, ry, rz = 0.5 * big * rng.uniform(1.0, 1.25), 0.5 * big * rng.uniform(0.85, 1.05), 0.5 * big * rng.uniform(0.72, 0.95)
        rz = min(rz, 0.62 * high)
        x += 0.86 * rx
        if x + 0.8 * rx > length / 2 + 0.6:
            break
        y = rng.uniform(-0.5, 0.5) * spread + 0.35 * (depth - big)
        cuts = [(rng.normal(0, 1, 3) * [1, 1, 0.5], rng.uniform(0.66, 0.9)) for _ in range(rng.integers(1, 3))]
        out.append(stone(x, y, rz * (1 - 2 * bury), rx, ry, rz, rng.uniform(-35, 35), rng.normal(0, 9), rng.normal(0, 9), rng.uniform(*power), cuts))
        if rng.random() < second and k > 0:
            a = out[-2]
            small = 0.5 * big * rng.uniform(0.5, 0.7)
            top = 0.5 * (a['c'][2] + a['r'][2] + out[-1]['c'][2] + out[-1]['r'][2])
            out.append(stone(0.5 * (a['c'][0] + x), y * 0.5 + 0.2, top + 0.30 * small, small * 1.15, small, small * 0.85, rng.uniform(0, 90), rng.normal(0, 12), rng.normal(0, 12), rng.uniform(*power),
                             [(rng.normal(0, 1, 3), rng.uniform(0.7, 0.9))]))
        x += 0.86 * rx
        k += 1
    return out


def wall(seed, length, height, widths, heights, foot=2.0, batter=0.22, round_top=3.5, sink=5.0, jitter=0.7, power=(3.0, 4.6), depth=3.2):
    """
    A sea cliff of worn granite. The front of the middle of the wall lies near y = 0 at the water. No course runs through: every
    column begins at a height of its own and leans its own way, some blocks span two columns, the upper ones have weathered round,
    and what has fallen lies at the foot.
    """
    rng = np.random.default_rng(seed)
    out, x = [], -length / 2
    half = length / 2
    dip = rng.uniform(4, 9) * rng.choice([-1, 1])
    while x < half:
        w = rng.uniform(*widths) * rng.choice([0.62, 1.0, 1.0, 1.25])
        xc = x + w / 2
        e = abs(xc) / half
        top = height * (1 - 0.35 * max(0, e - 0.35) ** 1.4) * rng.uniform(0.76, 1.06)
        shift = rng.normal(0, jitter) + 3.4 * max(0, e - 0.55) ** 1.5 * 3
        lean = rng.normal(0, 0.10)
        z = -sink - rng.uniform(0, heights[1])
        while z < top - 0.8:
            t = rng.uniform(*heights) * rng.choice([0.55, 1.0, 1.0, 1.3])
            if z + t > top - 0.4 * heights[0]:
                t = top - z
            t = max(t, 1.5)
            zc = z + t / 2
            up = float(smooth(0.35, 0.95, zc / top))
            back = batter * max(zc, 0) + round_top * smooth(0.55, 1.05, zc / top) ** 2 + shift + rng.normal(0, 0.6 * jitter)
            back -= foot * rng.uniform(0.5, 1.0) * smooth(2.5, -1.0, zc)
            cuts = [((rng.normal(0, 0.45), -1, rng.normal(0.1, 0.35)), rng.uniform(0.70, 0.96))]
            for _ in range(rng.integers(0, 3)):
                cuts.append((rng.normal(0, 1, 3), rng.uniform(0.72, 0.92)))
            wide = 1.5 if rng.random() < 0.16 else 1.0
            out.append(stone(xc + lean * zc + rng.normal(0, 0.12 * w), back + depth, zc, 0.58 * w * wide, depth * rng.uniform(0.95, 1.15), 0.57 * t, rng.normal(0, 11), rng.normal(0, 6), dip + rng.normal(0, 7),
                             float(rng.uniform(*power) * (1 - up) + rng.uniform(2.3, 3.0) * up), cuts, 0.22))
            z += t
        x += w
    # loose boulders on the crest and at the foot
    for _ in range(max(2, int(length / 7))):
        r = rng.uniform(0.9, 2.0)
        at = rng.uniform(-0.8, 0.8) * half
        out.append(stone(at, -rng.uniform(0.2, 1.4) * r, rng.uniform(-0.6, 0.7), r * rng.uniform(1, 1.4), r, r * rng.uniform(0.7, 0.95), rng.uniform(0, 180), rng.normal(0, 14), rng.normal(0, 14), rng.uniform(2.2, 2.8), [(rng.normal(0, 1, 3), 0.86)]))
        r = rng.uniform(1.0, 2.1)
        at = rng.uniform(-0.7, 0.7) * half
        out.append(stone(at, batter * height + round_top + 0.4 * depth, height * rng.uniform(0.94, 1.0), r * rng.uniform(1, 1.5), r * 1.1, r * rng.uniform(0.7, 1.0), rng.uniform(0, 180), rng.normal(0, 10), rng.normal(0, 10), rng.uniform(2.3, 2.9), [(rng.normal(0, 1, 3), 0.88)]))
    return out


def behind(height, y0, batter, rise=0.35):
    """The rock that the blocks of a wall belong to."""
    def mass(p, g):
        x, y, z = p
        d = (y0 + batter * np.maximum(z, 0) - y + 0.5 * g) * 0.9
        return np.maximum(d, (z - (height - 1.2) - rise * (y - y0)) * 0.85 + 0.3 * g).astype(F)
    return mass


def notch(level=0.3, deep=0.9, half=1.1):
    """The sea has undercut the foot and worn everything smooth up to a few metres above it."""
    def wear(p, d, g, mid):
        z = p[2]
        return d + deep * np.exp(-((z - level - 0.25 * g) / half) ** 2)
    return wear


def pitted(p, d, g, mid):
    """Dead reef: the top level, then thousands of basins with sharp rims, sharper towards the edge."""
    x, y, z = p
    b = np.abs(noise(p, 1.5, 31, (1, 1, 2.5), beta=1.8))
    c = np.abs(noise(p, 0.55, 32, (1, 1, 2.5), beta=1.6))
    lies = smooth(-1.6, 0.2, z)
    return d + lies * (0.24 * smooth(0.55, 0.0, b) + 0.10 * smooth(0.5, 0.0, c) - 0.05)


def flat(seed, length, width, top, h, tris, n=9):
    rng = np.random.default_rng(seed)
    out = []
    for i in range(n):
        a = rng.uniform(-0.5, 0.5, 2)
        rx, ry = rng.uniform(0.20, 0.34) * length, rng.uniform(0.26, 0.42) * width
        out.append(stone(a[0] * (length - 1.6 * rx), a[1] * (width - 1.6 * ry), top - 2.6 + rng.normal(0, 0.10), rx, ry, 2.6, rng.uniform(-25, 25), rng.normal(0, 1.0), rng.normal(0, 1.0), 5.0, (), 0.1))
    return Reef(seed, out, 4.0, h, tris, skin=0.0, pits=0.0, wave=0.02, fresh=0, wear=pitted)


# ------------------------------------------------------------------------------------------------ the rocks

def make(name):
    up = (0, 0, 1)
    if name == 'crown_a':
        return Pile(701, row(701, 13.5, (4.6, 3.0, 5.4, 2.4), 5, 6.0, second=0.6), 2.0, 0.055, (3000, 900, 260, 70), skin=0.10)
    if name == 'crown_b':
        return Pile(714, row(714, 12.0, (3.2, 5.0, 2.6, 3.8), 5, 5.2, second=0.5), 2.0, 0.055, (3000, 900, 260, 70), skin=0.09)
    if name == 'crown_c':
        return Pile(723, row(723, 14.0, (2.6, 3.4, 2.2, 4.2, 2.8), 5, 4.2, second=0.35, power=(2.6, 3.6)), 2.0, 0.050, (2800, 850, 240, 64), skin=0.08)
    if name == 'crown_d':
        return Pile(735, row(735, 10.5, (6.2, 2.8, 3.4), 5.5, 6.4, second=0.7), 2.0, 0.055, (2800, 850, 240, 64), skin=0.12)
    if name == 'last_block':
        # A slab that stands on end, its forward edge as upright as a door post; a round boulder has rolled against its back.
        slab = stone(0.0, 0.0, 5.0, 4.9, 2.6, 9.2, 0, 0, 0, 5.5, [((1, 0.0, 0.0), 0.90), ((-0.92, -0.2, 0.30), 0.86), ((0.08, -1, 0.05), 0.86), ((0.25, 0.1, 1), 0.86), ((-0.5, 0, 1), 0.80)], 0.10)
        return Pile(751, [slab, stone(-1.6, 4.9, 2.6, 3.7, 3.4, 3.4, 20, 8, -6, 2.4, [((0.4, 1, 0.4), 0.85)]), stone(3.2, 4.6, 0.6, 2.0, 1.9, 1.7, 40, 0, 10, 2.6, [((1, 1, 0.2), 0.8)]),
                          stone(-4.9, -0.6, 0.1, 1.9, 1.7, 1.5, 15, 0, 0, 2.7, [((-1, -1, 0.6), 0.8)])],
                    3.0, 0.062, (5200, 1500, 420, 110), skin=0.14, pits=0.35, joints=[((0.12, 0.05, 0.99), 6.1, 0.045, 0.7), ((0.05, 0.99, 0.10), 0.55, 0.035, 0.8)], fresh=1.0)
    if name == 'balanced_a':
        return Pile(763, [stone(0, 0, -0.6, 3.6, 3.0, 1.9, 12, 0, 4, 2.7, [((0.2, 0, 1), 0.82)]), stone(0.25, -0.1, 3.55, 2.75, 2.35, 2.45, 30, 6, -10, 2.4, [((-1, -0.6, 0.25), 0.80)]), stone(-2.3, 1.6, 0.8, 1.2, 1.1, 0.95, 50, 0, 0, 2.6)],
                    1.5, 0.045, (2600, 780, 220, 60), skin=0.09, pits=0.7)
    if name == 'balanced_b':
        return Pile(774, [stone(-0.6, 0, 0.1, 2.5, 2.2, 1.7, -10, 0, 0, 2.7, [((0, -1, 0.3), 0.8)]), stone(2.2, 0.5, -0.2, 1.7, 1.8, 1.4, 25, 0, 0, 2.5), stone(0.55, 0.1, 3.0, 3.1, 1.9, 1.55, 8, 0, 13, 2.9, [((0.3, 0, 1), 0.88), ((1, -0.3, 0), 0.86)])],
                    1.5, 0.045, (2600, 780, 220, 60), skin=0.08, pits=0.5)
    # The blocks of a stack were one mass once: neighbours share their joints, and what lies on top overhangs on one side.
    if name == 'stack_a':
        return Pile(785, [stone(-2.7, 0.0, 1.4, 3.4, 3.5, 4.1, 4, 0, -2, 3.6, [((1, 0.05, 0.05), 0.86), ((-1, -0.6, 0.3), 0.80)]), stone(3.2, 0.3, 1.0, 3.0, 3.1, 3.9, 4, 0, 3, 3.4, [((-1, 0, 0), 0.86), ((0.5, -1, 0.2), 0.82)]),
                          stone(-0.7, -0.3, 7.1, 5.0, 3.3, 1.95, 8, 2, 6, 3.4, [((0.06, 0, 1), 0.90), ((1, -0.4, 0), 0.84)]), stone(-2.9, 0.2, 10.3, 2.5, 2.3, 1.75, 20, 0, -7, 3.0, [((-0.3, -1, 0.1), 0.80)]),
                          stone(-1.9, 0.1, 12.85, 1.9, 1.7, 1.15, -12, 0, 13, 2.7), stone(2.3, 0.4, 9.55, 1.5, 1.4, 1.15, 40, 0, 5, 2.6), stone(1.2, -3.9, -0.9, 2.1, 1.7, 1.6, 30, 0, 0, 2.6)],
                    3.0, 0.070, (5000, 1500, 420, 110), skin=0.13, pits=0.6)
    if name == 'stack_b':
        return Pile(796, [stone(-2.1, 0.0, 2.0, 2.3, 3.0, 4.7, 0, 0, 2, 4.0, [((1, 0, 0.03), 0.84), ((-0.4, -1, 0.1), 0.82)]), stone(2.3, 0.2, 1.7, 2.0, 2.8, 4.5, 0, 0, -3, 3.8, [((-1, 0, -0.03), 0.84)]),
                          stone(0.7, 0.0, 7.35, 3.8, 2.6, 1.55, -8, 0, -8, 3.2, [((0, 0, -1), 0.90), ((1, -0.5, 0.2), 0.82)]), stone(2.1, 0.1, 9.75, 1.75, 1.6, 1.25, 25, 0, 11, 2.7, [((-1, -1, 0.4), 0.84)]), stone(-4.3, -1.6, -0.5, 1.8, 1.6, 1.5, 40, 0, 0, 2.5)],
                    3.0, 0.062, (4200, 1250, 350, 90), skin=0.12, pits=0.7)
    if name == 'stack_c':
        return Pile(803, [stone(-0.4, 0, 2.3, 2.5, 2.4, 4.7, 0, 3, 8, 3.2, [((1, -0.6, 0.1), 0.80)]), stone(2.9, 0.6, 0.3, 2.2, 2.0, 2.0, 15, 0, 0, 2.6, [((1, 0, 0.5), 0.86)]), stone(0.9, 0, 7.75, 2.7, 2.1, 1.35, 20, 0, -7, 3.0, [((-0.5, -1, 0.2), 0.84), ((0, 0, -1), 0.9)]),
                          stone(-3.0, -1.0, -0.3, 1.7, 1.6, 1.5, 0, 0, 0, 2.6)],
                    3.0, 0.055, (3600, 1100, 300, 80), skin=0.11, pits=0.6)
    if name == 'stack_d':
        return Pile(814, [stone(-1.9, 0, 0.8, 2.3, 2.3, 2.5, 0, 0, 0, 3.2, [((-1, -0.7, 0.3), 0.82), ((1, 0, 0), 0.88)]), stone(2.0, 0.2, 0.4, 1.9, 2.1, 2.0, 0, 0, 4, 3.0, [((-1, 0, 0), 0.88)]), stone(0.5, 0, 4.0, 3.6, 2.0, 1.25, -10, 0, 12, 3.2, [((0.3, -1, 0.2), 0.84)]), stone(-1.0, 0.1, 6.0, 1.4, 1.3, 1.0, 40, 0, 6, 2.6)],
                    3.0, 0.050, (3200, 950, 270, 70), skin=0.10, pits=0.5)
    if name == 'giant_a':
        return Pile(825, [stone(0, 0, 0.7, 3.5, 2.9, 2.8, 0, 0, 5, 2.5, [((0.7, -1, 0.3), 0.86)]), stone(3.4, -1.2, -0.5, 1.4, 1.2, 1.1, 30, 0, 0, 2.6)], 2.0, 0.045, (2400, 720, 200, 54), skin=0.10, pits=0.6, sand=0.30)
    if name == 'giant_b':
        return Pile(836, [stone(-0.8, 0, 1.0, 4.0, 3.5, 3.5, 20, 0, -6, 2.6, [((1, -0.25, 0.1), 0.70), ((-0.4, -1, 0.5), 0.88)]), stone(3.7, -0.2, 0.2, 1.5, 2.4, 2.2, 24, 0, 16, 2.7, [((-1, 0.2, 0), 0.62)])], 2.0, 0.055, (2800, 850, 240, 64), skin=0.12, pits=0.7, sand=0.35, fresh=1.0)
    if name == 'giant_c':
        return Pile(847, [stone(-1.0, 0, 1.4, 4.9, 4.2, 4.6, 0, 0, 7, 2.6, [((-0.7, -1, 0.35), 0.86), ((0.2, 0.2, 1), 0.93)]), stone(4.1, -0.8, 0.4, 2.3, 2.1, 2.0, 35, 0, 0, 2.5, [((1, -0.4, 0.4), 0.82)]), stone(2.4, -3.3, -0.4, 1.4, 1.2, 1.1, 10, 0, 0, 2.6)],
                    2.0, 0.065, (3400, 1000, 280, 74), skin=0.13, pits=0.8, sand=0.35)
    if name == 'seacliff_a':
        return Pile(858, wall(858, 31, 13.0, (3.0, 7.5), (2.6, 7.0), jitter=0.9), 5.0, 0.11, (6200, 1900, 540, 140), skin=0.16, pits=0.8, mass=behind(13, 3.6, 0.30), back=7.5, box=((-16.5, -3.5, -5), (16.5, 9.5, 14.2)), wear=notch(), dark=1.0)
    if name == 'seacliff_b':
        return Pile(869, wall(869, 35, 16.0, (3.4, 8.5), (3.0, 9.0), foot=2.6, jitter=1.0), 5.0, 0.125, (6800, 2100, 600, 150), skin=0.18, pits=0.7, mass=behind(16, 4.2, 0.28), back=8.5, box=((-18.5, -4, -5), (18.5, 10.5, 17.4)), wear=notch(), dark=1.0)
    if name == 'seacliff_c':
        return Pile(873, wall(873, 25, 18.0, (3.0, 5.4), (4.5, 8.5), batter=0.16, power=(3.2, 5.0)), 5.0, 0.11, (6000, 1800, 520, 140), skin=0.16, pits=0.6, mass=behind(18, 3.6, 0.22), back=7.5, box=((-13.5, -3.5, -5), (13.5, 9.5, 19.4)), wear=notch(), dark=1.0)
    if name == 'platform_a':
        rng = np.random.default_rng(884)
        out = [stone(rng.uniform(-10, 10), rng.uniform(-4.5, 4.5), rng.uniform(-1.9, -0.7), rng.uniform(3.2, 5.6), rng.uniform(2.4, 4.0), rng.uniform(1.6, 2.5), rng.uniform(-30, 30), rng.normal(0, 4), rng.normal(0, 5), rng.uniform(2.6, 3.8), [((0.1, -0.2, 1), rng.uniform(0.8, 0.95))]) for _ in range(17)]
        return Pile(884, out, 3.0, 0.085, (4200, 1250, 350, 90), skin=0.10, pits=0.5)
    if name == 'platform_b':
        rng = np.random.default_rng(895)
        out = [stone(rng.uniform(-7, 7), rng.uniform(-4, 4), rng.uniform(-1.3, 0.1), rng.uniform(2.2, 4.4), rng.uniform(1.9, 3.2), rng.uniform(1.5, 2.4), rng.uniform(-40, 40), rng.normal(0, 7), rng.normal(0, 7), rng.uniform(2.5, 3.2), [(rng.normal(0, 1, 3) + [0, 0, 1], rng.uniform(0.75, 0.95))]) for _ in range(15)]
        return Pile(895, out, 3.0, 0.075, (4000, 1200, 340, 90), skin=0.10, pits=0.6)
    if name == 'reef_a':
        return flat(906, 38, 20, 1.0, 0.12, (5000, 1400, 380, 90), 11)
    if name == 'reef_b':
        return flat(917, 28, 16, 1.3, 0.10, (4400, 1250, 340, 80), 9)
    raise KeyError(name)


NAMES = ['crown_a', 'crown_b', 'crown_c', 'crown_d', 'last_block', 'balanced_a', 'balanced_b', 'stack_a', 'stack_b', 'stack_c', 'stack_d',
         'giant_a', 'giant_b', 'giant_c', 'seacliff_a', 'seacliff_b', 'seacliff_c', 'platform_a', 'platform_b', 'reef_a', 'reef_b']

# The files and the side of the picture of each rock, in texels, at the finest level.
SET = dict(file='honey_heroes', width=3072, scale=2 / 3, quality=(76, 80), size={
    'crown_a': 512, 'crown_b': 512, 'crown_c': 448, 'crown_d': 512, 'last_block': 768, 'balanced_a': 384, 'balanced_b': 384,
    'stack_a': 576, 'stack_b': 512, 'stack_c': 448, 'stack_d': 416, 'giant_a': 384, 'giant_b': 448, 'giant_c': 512,
    'seacliff_a': 768, 'seacliff_b': 832, 'seacliff_c': 768, 'platform_a': 512, 'platform_b': 448, 'reef_a': 576, 'reef_b': 512,
})

if __name__ == '__main__':
    from field import preview
    preview(make, NAMES)
