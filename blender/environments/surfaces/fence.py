"""
Weathered bamboo and timber for roadside fences: 2 m along the grain (u, tiles). Across (v) lie 24 split canes, 1/32 of
the picture each, up to v = 0.75, and four round posts above, 1/16 each. The mesh cuts its pieces out of these strips.
"""
import time

import numpy as np

from lib import *

SIZE = 2.0
N = 2048
px = SIZE / N
t0 = time.time()
rng = np.random.default_rng(5252)
u, v = grid(N, SIZE)
CANES, CANE, LOGS, LOG = 24, SIZE / 32, 4, SIZE / 16
cane = np.minimum((v / CANE).astype(int), CANES - 1)
is_log = v >= SIZE * 0.75
log = np.clip(((v - SIZE * 0.75) / LOG).astype(int), 0, LOGS - 1)
row = np.where(is_log, CANES + log, cane)
across = np.where(is_log, ((v - SIZE * 0.75) / LOG) % 1, (v / CANE) % 1) * 2 - 1            # -1..1 over the piece


def by_row(values):
    return np.asarray(values, dtype=F)[row]


rows = CANES + LOGS
shift = by_row(rng.random(rows) * SIZE)
su = np.mod(u + shift, SIZE)
r = np.arange(N)


def grainy(lo, hi, beta, stretch, seed):
    """Streaks along the grain that do not run over into the neighbouring piece."""
    g = noise(N, SIZE, np.random.default_rng(seed), lo, hi, beta, aniso=stretch)
    jump = by_row(np.random.default_rng(seed + 1).integers(0, N, rows)).astype(int)
    c = np.mod(np.arange(N)[None] + jump, N)
    return g[np.arange(N)[:, None], c]


fine, broad, crumb = grainy(0.003, 0.02, 0.8, 24, 1), grainy(0.02, 0.4, 1.3, 9, 2), grainy(0.004, 0.012, 0.3, 2.5, 3)

# ---- bamboo: nodes every 25 to 40 cm, on each cane at its own places
node_d = np.full((N, N), 9.0, F)
seg = np.zeros((N, N), np.int32)
for c in range(CANES):
    count = rng.integers(5, 8)
    at = (np.arange(count) + 0.5 + 0.30 * (rng.random(count) - 0.5)) / count * SIZE
    m = cane == c
    q = wrapped(u[..., None][m] - at[None].astype(F), SIZE)
    j = np.abs(q).argmin(-1)
    near = q[np.arange(len(j)), j]
    node_d[m] = near
    seg[m] = c * 16 + np.where(near > 0, j, (j - 1) % count)
bow = 0.006 * across * across
ring = np.exp(-((node_d - 0.004) / 0.0045) ** 2) - 0.7 * np.exp(-((node_d + 0.006) / 0.003) ** 2)
bamboo_h = 0.024 * np.sqrt(np.clip(1 - 0.80 * across ** 2, 0, 1)) + 0.0022 * ring + 0.00022 * fine
# old canes split along the grain
gap_at = by_row(rng.uniform(-0.5, 0.5, rows)) + 0.10 * noise(N, SIZE, rng, 0.2, 1.0, 1.5, aniso=4)
torn = by_row(rng.random(rows) < 0.5) * smooth(0.1, 0.7, grainy(0.15, 1.0, 1.4, 6, 7) + 0.2)
split = np.clip(1 - np.abs(across - gap_at) / (0.05 + 0.03 * torn), 0, 1) * torn
bamboo_h -= 0.007 * split

# ---- posts: grey barkless timber with long checks and knots
wood_h = 0.040 * np.sqrt(np.clip(1 - 0.85 * across ** 2, 0, 1)) + 0.0010 * fine + 0.0012 * broad
checks = smooth(1.15, 1.9, grainy(0.006, 0.05, 0.9, 22, 11))
wood_h -= 0.006 * checks
knots, kr = scatter(rng, SIZE, [(26, 0.012, 0.022)], spacing=4, rounds=10)
knots[:, 1] = SIZE * 0.75 + (knots[:, 1] % (SIZE * 0.25))
d, i = nearest(knots, SIZE, N, 1)
e = d[..., 0] / kr[i[..., 0]].astype(F)
knot = smooth(1.2, 0.7, e) * is_log
wood_h += 0.003 * knot * np.cos(e * 9)

height = np.where(is_log, wood_h, bamboo_h)
rim = smooth(0.80, 1.0, np.abs(across))

GREY, TAN, GREEN = lin('#a49a86'), lin('#b89a68'), lin('#8d8a5c')
silver = by_row(np.clip(rng.normal(0.55, 0.28, rows), 0, 1))
bam = mix(TAN * by_row(0.85 + 0.35 * rng.random(rows))[..., None], GREY, np.clip(silver + 0.16 * broad, 0, 1))
bam = mix(bam, GREEN, by_row((rng.random(rows) < 0.2) * 0.45))
bam = bam * (1 + 0.11 * fine + 0.10 * broad + 0.10 * (rng.random(CANES * 16).astype(F)[seg] - 0.5))[..., None]
soot = smooth(0.5, 1.8, grainy(0.006, 0.10, 1.0, 5, 21) + 0.8 * np.exp(-(node_d / 0.03) ** 2))
bam = mix(bam, lin('#57503f'), 0.55 * soot)                                                       # mildew, most at the nodes
bam = mix(bam, lin('#8b6f46'), 0.6 * np.exp(-((node_d + 0.003) / 0.004) ** 2))
bam = mix(bam, lin('#2e271c'), np.clip(0.9 * split + 0.5 * rim, 0, 1))
wood = mix(lin('#8a8174'), lin('#6f6151'), by_row(rng.random(rows)))
wood = wood * (1 + 0.16 * fine + 0.12 * broad + 0.05 * crumb)[..., None]
wood = mix(wood, lin('#33291f'), np.clip(0.85 * checks + 0.55 * rim + 0.45 * knot, 0, 1))
moss = smooth(1.0, 2.0, grainy(0.05, 0.4, 1.2, 2, 31)) * is_log
wood = mix(wood, lin('#5d6440'), 0.4 * moss)
albedo = np.where(is_log[..., None], wood, bam)
ao = np.clip(1 - 0.45 * rim - 0.5 * np.where(is_log, checks, split), 0, 1)
rough = np.where(is_log, 0.88 + 0.05 * checks, 0.58 + 0.22 * silver + 0.16 * soot + 0.05 * fine)
# The strips are separate pieces: their slopes stop at the border instead of leading into the neighbour.
gu, gv = slopes(height, px)
edge = np.abs(across) > 0.94
fu = np.where(edge, 0, gu)
fv = np.where(edge, -np.sign(across) * 2.2, np.clip(gv, -2.2, 2.2))
save_set('fence', albedo, height, np.clip(rough, 0.35, 0.97), ao, SIZE, 2048, strength=0.8, detail=(fu - gu, fv - gv), q=(76, 76, 66))
print('done %.0fs' % (time.time() - t0))
