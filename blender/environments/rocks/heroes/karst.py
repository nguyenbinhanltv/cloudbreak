"""
Limestone that stands against the sky: towers and needles built of pillars of thick beds, a leaning plate, ranks of cat's-ear blades.
Every rock is a class with `lo`, `hi`, `h` (box and grain of the volume), `shape(p, fine)` and `paint(...)`; see field.py.
"""
from field import *

DIP = math.tan(math.radians(12))
DIP_WAY = (0.707, -0.707)        # the beds sink towards the south-east (+X, -Y)


FACE, PALE, DARK, BLACK = colour('#8B8F92'), colour('#B3B1A9'), colour('#4B5054'), colour('#2E3236')
RUST, CREAM = colour('#9A6F4C'), colour('#C7B49A')
STRAW, GREEN, SHRUB, SCREE = colour('#A3946A'), colour('#66713F'), colour('#2F3A20'), colour('#8F8D86')


def limestone(p, n, ao, hollow, wet, seed, size, lightness, scar, crisp=1.0):
    """Bare stone: pale where it stands out, dark in the channels, black where water runs, cream and rust where a plate has come off."""
    big, small = noise(p, 1.6 * size, seed + 60, beta=2.0), noise(p, 0.35 * size, seed + 61, beta=1.6)
    c = blend(FACE, PALE, 0.42 + 0.30 * lightness + 0.16 * big + 0.10 * small)
    c = blend(c, FACE * 0.72, 0.35 - 0.35 * lightness - 0.12 * big)
    fresh = scar * smooth(-0.7, 0.4, small + 0.5 * big)
    c = blend(c, blend(RUST, CREAM, 0.62 + 0.35 * small), 0.55 * fresh)
    c = blend(c, DARK, 0.60 * crisp * smooth(0.55, 0.98, hollow) + 0.30 * smooth(0.75, 0.25, ao))
    c = blend(c, PALE * 1.04, 0.28 * crisp * smooth(0.42, 0.10, hollow))
    lanes = np.abs(noise(p, 0.16 * size, seed + 62, (1, 1, 14), beta=2.0))
    c = blend(c, BLACK, 0.55 * wet * smooth(1.5, 0.2, lanes) * (1 - 0.6 * fresh) * smooth(0.75, 0.35, n[2]))
    return c


def ledges(c, p, n, ao, seed, size, rich):
    """Earth, dry grass and shrubs wherever something can lie; `rich` = how much of it is green."""
    patch, fine = noise(p, 0.9 * size, seed + 70, beta=1.6), noise(p, 0.22 * size, seed + 71, beta=1.4)
    lies = smooth(0.52, 0.74, n[2] + 0.07 * fine + 0.05 * patch)
    ground = blend(STRAW, GREEN, rich + 0.30 * patch + 0.25 * fine)
    ground = blend(ground, SHRUB, smooth(0.45, 1.15, fine + 0.5 * patch))
    ground = blend(ground, SCREE, smooth(0.9, 1.6, -patch + 0.3 * fine))
    # they hang down over the edge and hold on to every crack
    hangs = smooth(0.18, 0.5, n[2]) * smooth(0.25, 1.1, fine + 0.4 * patch)
    return blend(blend(c, SHRUB * 1.15, 0.8 * hangs), ground, lies * 0.94)


class Tower:
    """
    height, radius      metres above the ground line, and half the width there
    sink                how far the body goes on below the ground line
    pillars             (x, y, r, top, steep) of every pillar: place and foot radius as shares of the radius, top as a share of the height,
                        mean angle of its sides; the first one is the highest
    bed                 mean thickness of a bed; joints: angle of the two joint directions
    ledges              share of the way inwards that is made by ledges and not by sloping faces
    ribs                (width, depth) of the upright ribs; flute: the same for the channels on them
    """

    def __init__(self, seed, height, radius, sink, pillars, bed=8.0, joints=20.0, ledges=0.8, h=0.45, warp=0.05, clefts=5, lean=(0, 0), tip=0.3, ribs=(13.0, 2.2), flute=(2.8, 0.6),
                 tris=(20000, 5200, 1300, 320), fill=0.026, crisp=1.0):
        rng = np.random.default_rng(seed)
        self.seed, self.H, self.R, self.sink, self.h, self.tris = seed, height, radius, sink, h, tris
        self.warp, self.flute, self.ribs, self.bed = warp * radius, flute, ribs, bed
        self.lean, self.grain, self.streak, self.finest = lean, 0.30 * bed, 0.16 * bed, 0.08
        self.crisp = crisp                                    # contrast of the smallest cracks: less for a rock that is only seen from afar
        self.fill = fill * height                             # gaps narrower than this are only painted
        m = 1.22 * radius + 0.10 * sink + 2
        self.lo, self.hi = (-m, -m, -sink), (m, m, height * 1.03 + 2)
        t = bed * np.exp(np.clip(rng.normal(0, 0.5, 300), -1.0, 0.9))
        self.bounds = -sink - 0.6 * radius + np.cumsum(t)
        self.bounds = self.bounds[self.bounds < height + 0.8 * radius]
        n = len(self.bounds)
        # Most partings between beds are only a line; a few are open, and there the wall springs back.
        self.open = np.array([0.12, 0.45, 1.0])[rng.choice(3, n + 2, p=(0.55, 0.27, 0.18))].astype(F)
        self.unit = np.cumsum(self.open > 0.3).astype(np.int32)
        self.phi = np.radians(joints + rng.normal(0, 6, n + 2)).astype(F)
        self.cu = (bed * rng.uniform(0.9, 2.2, n + 2)).astype(F)
        self.cv = (bed * rng.uniform(0.9, 2.2, n + 2)).astype(F)
        self.amp = (0.10 * bed * rng.uniform(0.5, 1.4, n + 2)).astype(F)
        self.tone = rng.normal(0, 1, n + 2).astype(F)
        shared = self.open[:n] ** 2 * rng.uniform(0.4, 1.0, n)
        self.grid = np.arange(self.bounds[0] - 5, self.bounds[-1] + 5, 0.25)
        self.pillars = []
        base = math.radians(joints)
        for i, (px, py, pr, pt, steep) in enumerate(pillars):
            r, top = pr * radius, pt * height
            total = min(top / math.tan(math.radians(steep)), 0.8 * r)
            within = (self.bounds > 0.04 * top) & (self.bounds < 0.96 * top)
            step = (0.5 * shared + 0.5 * self.open[:n] ** 2 * rng.random(n) ** 2) * within
            step *= ledges * total / max(step.sum(), 1e-6)
            inward = self.grid * (1 - ledges) * total / top
            for b, s in zip(self.bounds, step):
                inward += s * smooth(b - 0.35, b + 0.55, self.grid)
            inward -= np.interp(0.0, self.grid, inward)
            inward += tip * max(r - total, 0) * np.clip((self.grid / top - 0.78) / 0.22, 0, 1.2) ** 1.6
            k = rng.integers(5, 8)
            a = base + math.radians(rng.uniform(-8, 8)) + np.arange(k) * 2 * math.pi / k + rng.normal(0, 0.16, k)
            planes = [(math.cos(v), math.sin(v), rng.uniform(0.86, 1.10)) for v in a]
            # The crown is broken off along two or three slanting joints, never level and never a point.
            cuts = []
            rt = max(r - total, 0.05 * r)
            for j in range(rng.integers(2, 4)):
                v, tilt = rng.random() * 6.28, math.radians(rng.uniform(42, 68) if j else rng.uniform(12, 32))
                m3 = np.array([math.cos(v) * math.sin(tilt), math.sin(v) * math.sin(tilt), math.cos(tilt)])
                cuts.append((m3, float(m3[2] * top + (0.0 if j == 0 else rng.uniform(0.05, 0.45) * rt * math.sin(tilt)))))
            self.pillars.append(dict(x=px * radius, y=py * radius, r=r, rt=rt, top=top, inward=inward, planes=planes, cuts=cuts, lx=rng.normal(0, 0.018), ly=rng.normal(0, 0.018)))
        self.clefts = []
        for i in range(clefts):
            v = base + (i % 2) * math.pi / 2 + rng.normal(0, 0.15)
            self.clefts.append((math.cos(v), math.sin(v), rng.uniform(-0.6, 0.6) * radius, rng.uniform(1.0, 2.6) * (radius / 45) ** 0.5, rng.uniform(5, 13) * (radius / 45) ** 0.5))

    def beds(self, p):
        x, y, z = p
        b = z + DIP * (DIP_WAY[0] * x + DIP_WAY[1] * y) + 0.10 * self.bed * noise(p, 3.0 * self.bed, self.seed + 3, beta=2.4)
        k = np.searchsorted(self.bounds, b).astype(np.int32)
        lo = np.concatenate([[self.bounds[0] - self.bed], self.bounds])[k]
        hi = np.concatenate([self.bounds, [self.bounds[-1] + self.bed]])[np.minimum(k, len(self.bounds))]
        return b, k, (b - lo) / (hi - lo), hi - lo

    def shape(self, p, fine=False, parts=None):
        x, y, z = p
        s, R = self.seed, self.R
        g1, g2 = noise(p, 0.75 * R, s + 1, beta=2.4), noise(p, 0.75 * R, s + 2, beta=2.4)
        X = x + self.warp * g1 - self.lean[0] * np.maximum(z, 0)
        Y = y + self.warp * g2 - self.lean[1] * np.maximum(z, 0)
        b, k, u, T = self.beds(p)
        d, thin = None, 1.0
        for q in self.pillars:
            dx, dy = X - q['x'] - q['lx'] * z, Y - q['y'] - q['ly'] * z
            rho = (q['r'] - np.interp(b, self.grid, q['inward'])).astype(F)
            dp = None
            for nx, ny, a in q['planes']:
                e = nx * dx + ny * dy - a * rho
                dp = e if dp is None else smax(dp, e, 0.02 * R)
            for m, e in q['cuts']:
                dp = smax(dp, m[0] * dx + m[1] * dy + m[2] * z - e, 0.02 * R)
            slim = q['rt'] * (0.35 + 0.65 * smooth(0.0, 0.22, 1 - z / q['top']))
            if d is None:
                d, thin = dp, slim
            else:
                thin = np.where(dp < d, slim, thin)
                d = smin(d, dp, 0.012 * R)
        # A slender crown carries less relief than a broad wall.
        thin = np.clip(thin / (0.24 * R), 0.35, 1).astype(F)
        width, deep = self.ribs
        rib = np.abs(noise(p, width, s + 11, (1, 1, 6), beta=2.6))
        d = d + deep * thin * (0.75 - np.minimum(rib / 0.55, 1.35) + 0.25)
        # joints opened by water, running down through several beds
        for i, (nx, ny, c, w, depth) in enumerate(self.clefts):
            q = nx * X + ny * Y - c
            some = hashed(self.unit[k], i, s)
            groove = w * (0.35 + 1.0 * some) * (some > 0.25) * (1 + d / depth) - np.abs(q) - np.maximum(0, -d - 0.6 * depth)
            d = np.maximum(d, 0.8 * groove)
        # every bed is broken into blocks that stand out or lie back; upright joints go on through beds that are welded together
        kk = self.unit[k]
        c, sn = np.cos(self.phi[kk]), np.sin(self.phi[kk])
        jog = 0.10 * self.bed * noise(p, 1.2 * self.bed, s + 4, beta=2.2)
        U, V = c * X + sn * Y + jog, c * Y - sn * X + jog
        fu, fv = U / self.cu[kk] + 13.7 * hashed(kk, s), V / self.cv[kk] + 9.1 * hashed(kk, s + 1)
        iu, iv = np.floor(fu - 0.5), np.floor(fv - 0.5)
        w = 0.05 * self.bed
        tu, tv = smooth(0.5 - w / self.cu[kk], 0.5 + w / self.cu[kk], fu - 0.5 - iu), smooth(0.5 - w / self.cv[kk], 0.5 + w / self.cv[kk], fv - 0.5 - iv)
        val = lambda a, e: hashed(iu + a, iv + e, kk, s)
        stand = (val(0, 0) * (1 - tu) + val(1, 0) * tu) * (1 - tv) + (val(0, 1) * (1 - tu) + val(1, 1) * tu) * tv
        joint = np.minimum(np.abs(fu - 1 - iu) * self.cu[kk], np.abs(fv - 1 - iv) * self.cv[kk])
        d = d + self.amp[kk] * (stand ** 1.5 - 0.35) * 1.6 * thin
        d = d + 0.04 * self.bed * np.exp(-(joint / (0.035 * self.bed)) ** 2) * (stand > 0.45) * thin
        # the parting under a bed is washed out, its upper edge worn back
        below, above = self.open[k], self.open[np.minimum(k + 1, len(self.open) - 1)]
        d = d + thin * (0.09 * self.bed * below * np.exp(-(u * T / (0.07 * self.bed)) ** 2) + 0.10 * T * above * smooth(0.70, 1.0, u) ** 2)
        rough = noise(p, 0.7 * self.bed, s + 5)
        d = d + 0.035 * self.bed * rough
        spacing, deep = self.flute
        for q, wave, amount, on in ((6, spacing, deep, True), (7, 0.36 * spacing, 0.30 * deep, fine)):
            if on:
                run = np.abs(noise(p, wave, s + q, (1, 1, 12), beta=2.6))
                zone = smooth(-0.9, 0.7, g1 + 0.6 * rough + 0.8 * (u - 0.5))
                d = d + amount * (np.minimum(run, 1.4) - 0.7) * (0.2 + 0.8 * zone)
        if fine:
            d = d + 0.012 * self.bed * noise(p, 0.15 * self.bed, s + 8, (6, 6, 1)) * (0.4 + 0.6 * hashed(k, s + 9)) + 0.006 * self.bed * noise(p, 0.1 * self.bed, s + 10)
        if parts is not None:
            parts.update(k=k, u=u, T=T, stand=stand, below=below, block=hashed(np.floor(fu), np.floor(fv), kk, s + 3))
        return (0.92 * d).astype(F)

    def paint(self, p, n, ao, hollow, wet, parts):
        s, size = self.seed, 1.3 * self.bed
        tone = 0.22 * self.tone[np.minimum(parts['k'], len(self.tone) - 1)]
        scar = (parts['block'] > 0.93) * smooth(0.85, 0.55, parts['stand']) * smooth(0.5, 0.2, n[2])
        c = limestone(p, n, ao, hollow, wet, s, size, (0.35 + 0.55 * self.crisp) * (parts['stand'] - 0.45) + tone, scar, self.crisp)
        # shrubs in the open partings between beds
        crack = parts['below'] * smooth(0.10 + 0.05 * noise(p, 0.5 * size, s + 80), 0.0, parts['u']) * smooth(0.0, 0.9, noise(p, 0.45 * size, s + 81))
        c = blend(c, SHRUB * 1.1, 0.75 * crack)
        high = np.clip(p[2] / self.H, 0, 1)
        return ledges(c, p, n, ao, s, size, 0.55 - 0.35 * high)


TOWERS = {
    # north post of the gate: a broken block, one head and three shoulders
    'tower_gate': dict(seed=21, height=120, radius=72, sink=30, bed=9.0, joints=24, clefts=6, h=0.5, pillars=[
        (0.06, 0.05, 0.40, 1.00, 85), (0.38, -0.12, 0.40, 0.80, 85), (-0.36, 0.02, 0.40, 0.66, 84), (0.10, -0.46, 0.38, 0.45, 82), (0.60, 0.20, 0.32, 0.50, 83),
        (-0.22, 0.44, 0.42, 0.56, 82), (-0.14, -0.10, 0.17, 0.91, 87), (0.30, 0.14, 0.16, 0.90, 87), (-0.66, -0.22, 0.28, 0.34, 80), (0.40, 0.56, 0.34, 0.28, 78)]),
    # the free needle: one tall blunt shaft, a second one leaning on it, a third broken off half way
    'needle_brush': dict(seed=34, height=210, radius=44, sink=40, bed=11.0, joints=12, clefts=1, h=0.5, lean=(0.02, 0.0), tip=0.5, ribs=(11.0, 1.5), flute=(4.4, 0.8), fill=0.03, crisp=0.35, pillars=[
        (0.0, 0.0, 0.52, 1.00, 87.2), (0.36, -0.10, 0.42, 0.70, 87.5), (-0.40, 0.16, 0.40, 0.40, 86), (0.05, -0.46, 0.38, 0.27, 84), (0.08, 0.42, 0.38, 0.52, 86.5),
        (-0.60, -0.26, 0.34, 0.18, 82)]),
    # a fang: upright on one side, falling back in steps on the other
    'tower_fang': dict(seed=47, height=160, radius=45, sink=40, bed=9.5, joints=35, clefts=4, h=0.5, lean=(-0.05, 0.02), tip=0.55, ribs=(9.0, 1.7), crisp=0.6, pillars=[
        (-0.20, 0.0, 0.48, 1.00, 86.5), (0.22, 0.08, 0.44, 0.74, 86), (0.54, -0.06, 0.38, 0.45, 84), (0.02, -0.44, 0.40, 0.36, 83), (-0.10, 0.44, 0.42, 0.55, 85),
        (0.04, -0.14, 0.17, 0.90, 88), (0.70, 0.34, 0.28, 0.22, 80)]),
    'needle_neck_a': dict(seed=52, height=38, radius=24, sink=14, bed=5.0, joints=20, clefts=3, h=0.16, ribs=(5.0, 0.9), flute=(1.3, 0.32), tris=(7000, 2000, 560, 150), pillars=[
        (0.0, 0.0, 0.34, 1.00, 85), (0.40, -0.12, 0.30, 0.66, 85), (-0.42, 0.10, 0.34, 0.52, 83), (0.12, -0.44, 0.34, 0.36, 80), (-0.05, 0.40, 0.27, 0.74, 86), (0.74, 0.20, 0.24, 0.30, 80)]),
    'needle_neck_b': dict(seed=63, height=26, radius=17, sink=14, bed=4.0, joints=30, clefts=2, h=0.13, ribs=(4.0, 0.7), flute=(1.1, 0.28), tris=(6000, 1800, 480, 130), pillars=[
        (0.08, 0.0, 0.37, 1.00, 84), (-0.42, 0.06, 0.34, 0.74, 84), (0.55, -0.18, 0.32, 0.50, 82), (-0.05, -0.50, 0.34, 0.33, 79)]),
    'needle_neck_c': dict(seed=78, height=20, radius=15, sink=14, bed=3.6, joints=8, clefts=2, h=0.12, ribs=(3.6, 0.6), flute=(1.0, 0.25), tris=(5600, 1700, 460, 130), pillars=[
        (-0.10, 0.05, 0.40, 1.00, 83), (0.45, 0.10, 0.33, 0.80, 85), (0.05, -0.50, 0.38, 0.45, 79), (-0.65, -0.10, 0.28, 0.42, 80)]),
    # for the far rim and the tops of the Head: massive, each with another outline
    'tower_rim_a': dict(seed=85, height=360, radius=100, sink=60, bed=24.0, joints=18, clefts=6, h=1.0, ribs=(24.0, 5.0), flute=(7.0, 1.5), tris=(8000, 2400, 800, 240), pillars=[
        (-0.05, 0.0, 0.46, 1.00, 87), (0.36, 0.06, 0.42, 0.76, 86), (-0.46, 0.10, 0.40, 0.58, 85), (0.06, -0.46, 0.42, 0.62, 85), (0.10, 0.48, 0.44, 0.48, 84),
        (0.14, -0.14, 0.17, 0.95, 88), (0.70, -0.20, 0.32, 0.36, 82), (-0.66, -0.30, 0.32, 0.28, 81)]),
    'tower_rim_b': dict(seed=96, height=290, radius=92, sink=60, bed=21.0, joints=40, clefts=6, h=0.9, ribs=(22.0, 4.5), flute=(6.5, 1.4), tris=(8000, 2400, 800, 240), pillars=[
        (0.26, 0.0, 0.40, 1.00, 86.5), (-0.24, 0.04, 0.42, 0.90, 86), (-0.60, -0.10, 0.34, 0.55, 84), (0.10, -0.48, 0.40, 0.46, 83), (0.0, 0.48, 0.44, 0.66, 84), (0.70, 0.14, 0.32, 0.42, 82)]),
    'tower_rim_c': dict(seed=107, height=200, radius=88, sink=50, bed=16.0, joints=5, clefts=6, h=0.8, ribs=(18.0, 3.6), flute=(5.0, 1.1), tris=(8000, 2400, 800, 240), pillars=[
        (0.32, 0.04, 0.38, 1.00, 85), (-0.08, 0.10, 0.44, 0.84, 84), (-0.50, 0.0, 0.38, 0.68, 83), (0.05, -0.46, 0.40, 0.44, 80), (0.66, 0.30, 0.34, 0.48, 81), (0.18, -0.16, 0.16, 0.92, 87), (-0.30, 0.52, 0.38, 0.40, 80)]),
}


class Blades:
    """
    Cat's-ear rock: a crowd of thin blades, all standing the same way, their edges sharp and notched, rain channels fanning out from the tips.
    width, depth        of the crowd; height = (lowest, highest) blade; count of blades
    spacing             metres between the rain channels
    """

    def __init__(self, seed, width, depth, height, count, sink, spacing=0.22, h=0.03, thick=0.13, tris=(3200, 900, 260, 60)):
        rng = np.random.default_rng(seed)
        self.seed, self.sink, self.h, self.tris, self.spacing, self.H = seed, sink, h, tris, spacing, height[1]
        self.grain, self.streak, self.finest = 1.2 * spacing, 0.5 * spacing, 0.006
        self.lo, self.hi = (-0.62 * width, -0.62 * depth, -sink), (0.62 * width, 0.62 * depth, height[1] * 1.12)
        lean = rng.normal(0, 0.06), rng.uniform(0.08, 0.22) * rng.choice((-1, 1))
        self.blades = []
        for i in range(count):
            top = height[1] * (1.0 if i == 0 else rng.uniform(height[0] / height[1], 1.0) ** 1.3)
            length = top * rng.uniform(0.45, 0.85) + 0.10 * width * rng.random()
            for _ in range(60):
                a, q = rng.random() * 6.28, rng.random() ** 0.6 * (0.45 if i == 0 else 0.92)
                x, y = 0.5 * q * (width - length) * math.cos(a), 0.5 * q * depth * math.sin(a)
                if all(abs(x - b['x']) > 0.40 * (length + b['a']) or abs(y - b['y']) > 1.15 * (0.5 * thick * (top + b['top'])) for b in self.blades):
                    break
            # one tall tip and one or two lower ones on its shoulders
            tips = [(rng.uniform(-0.22, 0.22) * length, 1.0, rng.uniform(0.55, 0.9), rng.uniform(0.55, 0.9))]
            for _ in range(rng.integers(1, 4)):
                tips.append((rng.uniform(-0.48, 0.48) * length, rng.uniform(0.40, 0.80), rng.uniform(0.25, 0.5), rng.uniform(0.25, 0.5)))
            self.blades.append(dict(x=x, y=y, a=length, top=top, w=thick * top * rng.uniform(0.75, 1.25) + 0.06, turn=rng.normal(0, 0.13), tips=tips,
                                    lx=lean[0] + rng.normal(0, 0.09), ly=lean[1] + rng.normal(0, 0.07), p=rng.random(4) * 40))

    def shape(self, p, fine=False, parts=None):
        x, y, z = p
        s = self.seed
        scale = self.H
        g1, g2 = noise(p, 0.9 * scale, s + 1, (1, 1, 2.5), beta=2.6), noise(p, 0.9 * scale, s + 2, (1, 1, 2.5), beta=2.6)
        d = np.full(x.shape, 9.0, F)
        best = np.zeros(x.shape, F) if parts is not None else None
        for i, b in enumerate(self.blades):
            top = b['top']
            dx, dy = x - b['x'] - b['lx'] * z + 0.03 * top * g1, y - b['y'] - b['ly'] * z + 0.03 * top * g2
            c, sn = math.cos(b['turn']), math.sin(b['turn'])
            u, v = c * dx + sn * dy, c * dy - sn * dx
            # the line of the crest: tips with hollow flanks
            crest = np.full(x.shape, -9.0, F)
            for t, share, left, right in b['tips']:
                e = u - t
                reach = np.where(e < 0, left, right) * 0.62 * b['a']
                crest = np.maximum(crest, top * share * (1 - (np.abs(e) / reach) ** 0.92))
            side = np.where(v < 0, 1.0, 0.0)
            fan = 1 / (1 + 0.35 * np.clip((crest - z) / top, 0, 1.5))
            uneven = noise((u * fan, v * 0.0 + b['p'][3] + side * 11, z), 4.0 * self.spacing, s + 80 + i, (1, 1, 14), beta=2.6)
            run = (u * fan) / self.spacing + b['p'][0] + side * 7.3 + 0.75 * uneven
            wander = noise((u, v * 0.0 + b['p'][1] + side * 5, z), 1.8 * self.spacing, s + 3 + i, (1.6, 1, 16), beta=2.4)
            rill = np.abs(np.sin(math.pi * (run + 0.22 * wander)))
            broad = np.abs(noise((u, v * 0.0 + b['p'][2] + side * 9, z), 4.5 * self.spacing, s + 40 + i, (1, 1, 10), beta=2.6))
            left = crest - z - 0.30 * self.spacing * (rill + 0.8 * np.minimum(broad, 1.2))
            w = np.where(left > 0, b['w'] * (np.maximum(left, 0) / top) ** 0.72, 0.42 * left)
            # the ends of a blade run out as sharp as its crest
            end = np.maximum(np.abs(u) - 0.60 * b['a'] * (1 + 0.5 * np.clip(1 - z / top, 0, 1)), 0)
            deep = 0.26 * self.spacing * smooth(0.0, 0.12, left / top) * (0.55 + 0.45 * smooth(-1, 1, uneven))
            e = 0.9 * (np.abs(v) - w + deep * (1.0 * rill - 0.45) + 1.1 * deep * (np.minimum(broad, 1.3) - 0.6) + 0.55 * end)
            if parts is not None:
                best = np.where(e < d, i + np.clip(left / top, 0, 1.99) / 2, best)
            d = np.minimum(d, e)
        d = d + 0.012 * scale ** 0.6 * noise(p, 0.16 * scale, s + 5)
        if fine:
            d = d + 0.0035 * noise(p, 0.07, s + 6) + 0.05 * self.spacing * (np.abs(noise(p, 0.45 * self.spacing, s + 7, (1, 1, 7), beta=2.4)) - 0.8)
        if parts is not None:
            parts.update(blade=best)
        return d.astype(F)

    def paint(self, p, n, ao, hollow, wet, parts):
        s, size = self.seed, 0.55 * self.H
        which = np.floor(parts['blade'])
        up = 2 * (parts['blade'] - which)                 # 0 at the crest
        c = limestone(p, n, ao, hollow, 0.8 * wet, s, size, 0.55 * (hashed(which, s) - 0.5) + 0.35 * smooth(0.35, 0.0, up), 0 * up)
        # weathered black in patches, washed white along the crest, splashed with earth at the foot
        c = blend(c, DARK, 0.45 * smooth(0.3, 1.4, noise(p, 0.8 * size, s + 90)))
        c = blend(c, PALE * 1.12, 0.55 * smooth(0.10, 0.0, up))
        soil = smooth(0.10 * self.H + 0.12, -0.05, p[2] + 0.04 * self.H * noise(p, 0.5 * size, s + 91))
        return blend(c, blend(STRAW, colour('#7A5A41'), 0.6) * 0.8, 0.7 * soil)


class Plate:
    """
    The curtain: one great plate broken along the bedding, `length` along the road (+X is driving direction on the left side), leaning forward and towards the road,
    its front edge clean against the sky, smaller plates and broken blocks behind its other end.
    """

    def __init__(self, seed=5, length=7.0, height=9.0, thick=2.4, sink=2.5, h=0.05, tris=(4200, 1300, 380, 90)):
        self.seed, self.L, self.H, self.T, self.sink, self.h, self.tris = seed, length, height, thick, sink, h, tris
        self.grain, self.streak, self.finest = 0.6, 0.35, 0.012
        self.lo, self.hi = (-0.85 * length, -1.1 * thick, -sink), (0.85 * length, 1.5 * thick, height * 1.04)
        rng = np.random.default_rng(seed)
        L, H, T = length, height, thick
        # (point on the plane, normal) of the sides of each plate
        self.plates = [
            [((0.42 * L, 0, 0), (1, 0.16, -0.155)), ((0.42 * L, -0.1, 0), (0.80, -0.62, -0.13)), ((0, -0.45 * T, 0), (0.05, -1, -0.10)), ((0, 0.42 * T, 0), (0.12, 1, 0.20)),
             ((-0.36 * L, 0, 0), (-1, 0.1, 0.24)), ((0.50 * L, 0, H), (-0.46, 0.12, 0.88)), ((0.1 * L, 0, 0.84 * H), (-0.80, -0.1, 0.60))],
            [((0.05 * L, 0, 0), (1, 0.3, 0.02)), ((0, 0.10 * T, 0), (-0.1, -1, 0.02)), ((0, 0.85 * T, 0), (0, 1, 0.22)), ((-0.62 * L, 0, 0), (-1, -0.2, 0.20)), ((-0.2 * L, 0, 0.66 * H), (-0.35, -0.25, 0.9))],
            [((-0.22 * L, 0, 0), (1, -0.4, 0.05)), ((0, -0.42 * T, 0), (-0.16, -1, 0.14)), ((0, 0.6 * T, 0), (0, 1, 0.1)), ((-0.74 * L, 0, 0), (-1, 0.1, 0.12)), ((-0.45 * L, 0, 0.40 * H), (-0.12, -0.3, 0.95))],
        ]
        self.plates = [[(np.array(q, float), unit(n)) for q, n in plate] for plate in self.plates]

    def shape(self, p, fine=False, parts=None):
        x, y, z = p
        s = self.seed
        g = noise(p, 3.4, s + 1, beta=2.4)
        g2 = noise(p, 3.4, s + 2, beta=2.4)
        X, Y = x + 0.10 * g, y + 0.10 * g2
        d, which = None, None
        for i, plate in enumerate(self.plates):
            e = None
            for q, n in plate:
                a = n[0] * (X - q[0]) + n[1] * (Y - q[1]) + n[2] * (z - q[2])
                e = a if e is None else smax(e, a, 0.05)
            if d is None:
                d, which = e, np.zeros(x.shape, F)
            else:
                which = np.where(e < d, i, which)
                d = np.minimum(d, e)
        # two bedding lines, a joint, channels from top to bottom; the thin front edge stays clean
        body = 0.25 + 0.75 * smooth(0.0, 0.32 * self.L, 0.46 * self.L + 0.12 * z - X)
        b = z + DIP * (0.9 * x) + 0.25 * g
        for level, w in ((2.7, 0.10), (5.3, 0.06), (0.4, 0.12)):
            d = d + 1.6 * w * body * np.exp(-((b - level) / w) ** 2)
        rough = noise(p, 1.5, s + 3)
        d = d + 0.045 * rough * body
        zone = smooth(-0.8, 0.7, g + 0.5 * rough)
        d = d + 0.13 * (np.minimum(np.abs(noise(p, 0.95, s + 4, (1, 1, 10), beta=2.4)), 1.4) - 0.7) * (0.35 + 0.65 * zone) * body
        d = d + 0.045 * (np.minimum(np.abs(noise(p, 0.32, s + 5, (1, 1, 10), beta=2.4)), 1.4) - 0.7) * zone * body
        if fine:
            d = d + 0.010 * noise(p, 0.18, s + 6)
        if parts is not None:
            parts.update(which=which, b=b)
        return (0.92 * d).astype(F)

    def paint(self, p, n, ao, hollow, wet, parts):
        s, size = self.seed, 3.5
        fresh = smooth(0.5, 1.0, noise(p, 2.6, s + 95, beta=2.4)) * (parts['which'] == 0) * smooth(0.4, 0.2, n[2])
        c = limestone(p, n, ao, hollow, wet, s, size, 0.35 - 0.3 * parts['which'], 0.6 * fresh)
        return ledges(c, p, n, ao, s, 0.6 * size, 0.35)


BLADES = {
    'blades_s1': dict(seed=211, width=4.6, depth=3.8, height=(0.55, 1.45), count=11, sink=0.9, spacing=0.15, h=0.026, thick=0.17, tris=(2000, 600, 170, 44)),
    'blades_s2': dict(seed=222, width=5.0, depth=3.2, height=(0.45, 1.15), count=12, sink=0.8, spacing=0.14, h=0.026, thick=0.19, tris=(2000, 600, 170, 44)),
    'blades_s3': dict(seed=233, width=3.6, depth=3.4, height=(0.7, 1.75), count=8, sink=0.9, spacing=0.16, h=0.026, thick=0.16, tris=(1800, 560, 160, 40)),
    'blades_m1': dict(seed=244, width=7.6, depth=6.0, height=(1.1, 3.1), count=13, sink=1.4, spacing=0.21, h=0.042, thick=0.14, tris=(3000, 900, 250, 60)),
    'blades_m2': dict(seed=255, width=8.4, depth=5.0, height=(0.9, 2.5), count=14, sink=1.4, spacing=0.20, h=0.042, thick=0.15, tris=(3000, 900, 250, 60)),
    'blades_m3': dict(seed=266, width=6.4, depth=5.6, height=(1.3, 3.8), count=10, sink=1.4, spacing=0.23, h=0.042, thick=0.13, tris=(2800, 850, 240, 56)),
    'blades_l1': dict(seed=277, width=11.0, depth=8.0, height=(2.0, 5.6), count=13, sink=2.0, spacing=0.30, h=0.065, thick=0.125, tris=(4200, 1250, 340, 80)),
    'blades_l2': dict(seed=288, width=10.0, depth=8.4, height=(2.6, 7.0), count=10, sink=2.0, spacing=0.34, h=0.065, thick=0.12, tris=(4200, 1250, 340, 80)),
}


def make(name):
    if name in TOWERS:
        return Tower(**TOWERS[name])
    if name in BLADES:
        return Blades(**BLADES[name])
    if name == 'plate_curtain':
        return Plate()
    raise KeyError(name)


NAMES = [*TOWERS, 'plate_curtain', *BLADES]

# The files and the side of the picture of each rock, in texels, at the finest level.
SET = dict(file='karst_heroes', width=3072, quality=(58, 58), size={
    'tower_gate': 1024, 'needle_brush': 1024, 'tower_fang': 768, 'needle_neck_a': 512, 'needle_neck_b': 416, 'needle_neck_c': 384,
    'tower_rim_a': 512, 'tower_rim_b': 512, 'tower_rim_c': 448, 'plate_curtain': 512,
    'blades_s1': 384, 'blades_s2': 384, 'blades_s3': 320, 'blades_m1': 448, 'blades_m2': 448, 'blades_m3': 416, 'blades_l1': 512, 'blades_l2': 512,
})

if __name__ == '__main__':
    from field import preview
    preview(make, NAMES)
