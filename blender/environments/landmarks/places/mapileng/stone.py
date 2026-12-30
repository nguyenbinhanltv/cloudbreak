"""
Dry stone walls of the H'Mông plots: limestone picked off the field, big stones below, flat ones above, no mortar.
  blender/environments/landmarks/build.sh places/mapileng/stone.py

fence_a..e  2.8 m along X, chest high (1.3 m), 0.5 m thick; from x = -1.4 to 1.4. Modules stand in a row and may be sheared to follow the ground.
            fence_e has lost its top in the middle; the stones lie at its foot.
fence_end   pier of bigger stones for corners, gates and ends
row_a..c    3.6 m of a lower field edge (0.9 m), wider, heaped rather than laid
All reach 0.7 m into the ground.
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from kit import *            # noqa: E402,F403

DRY = St('drystone', (1, 1, 1), moss=.03, smooth=50)
ROCK = St('limestone', (.92, .92, .90), smooth=42)
DEEP = .7


def rock(p, c, size, g, st=ROCK, n=6, rings=3, turn=None, lean=0.0, skip_foot=True):
    """A field stone: rough many-sided block, flat above and below, no two corners alike. c = middle of the foot."""
    w, d, h = size
    t = g.uniform(0, 2 * np.pi) if turn is None else turn
    an = np.radians({5: (24, 88, 158, 206, 332), 6: (22, 86, 156, 203, 272, 338), 8: (14, 58, 122, 167, 194, 238, 302, 345)}[n]) + g.uniform(-.24, .24, n)
    sup = 1 / (np.abs(np.cos(an)) ** 3 + np.abs(np.sin(an)) ** 3) ** (1 / 3)      # squarish outline
    base = np.stack([np.cos(an) * w / 2, np.sin(an) * d / 2], 1) * (sup * g.uniform(.86, 1.04, n))[:, None]
    ct, si = math.cos(t), math.sin(t)
    prof = {3: ((0, .86), (.42, 1.0), (1, .74)), 2: ((0, 1.0), (1, .80)), 4: ((0, .84), (.3, 1.0), (.72, .97), (1, .66))}[rings]
    slope = g.uniform(-.13, .13, 2) + (0, lean)
    ringp = []
    for k, (z, r) in enumerate(prof):
        q = base * r * g.uniform(.94, 1.05, n)[:, None]
        zz = z * h + (q @ slope if z > .5 else 0) + g.uniform(-.05, .05, n) * h * (0 < k)
        q = np.stack([q[:, 0] * ct - q[:, 1] * si, q[:, 0] * si + q[:, 1] * ct], 1)
        ringp.append(np.concatenate([q + np.asarray(c[:2]), (zz + c[2])[:, None]], 1))
    tone = g.uniform(.80, 1.12)
    warm = g.random()
    tint = st.tint * tone * (np.array([1.08, .98, .84]) if warm > .86 else np.array([1, 1, 1]))
    s = st.but(tint=tint, off=tuple(g.uniform(0, 2, 2)))
    for a, b in zip(ringp[:-1], ringp[1:]):
        for j in range(n):
            k = (j + 1) % n
            p.add([a[j], a[k], b[k], b[j]], s)
    p.poly(ringp[-1], s)
    if not skip_foot:
        p.poly(ringp[0][::-1], s)
    return p


def fence(lod, seed, L=2.8, H=1.3, foot=.36, top=.21, dip=None, rough=1.0):
    p, g = Part(), np.random.default_rng(seed)
    nx, nz = ((7, 4), (4, 2), (1, 1))[lod]
    crown = lambda x: H - .13 + rough * .07 * math.sin(x * 2.1 + seed) * (1 - abs(2 * x / L) ** 4) - (0 if dip is None else dip[2] * math.exp(-((x - dip[0]) / dip[1]) ** 2))
    half = lambda z: foot + (top - foot) * np.clip(z / H, 0, 1) ** .8
    off = tuple(g.uniform(0, 2.6, 2))
    xs = np.linspace(-L / 2, L / 2, nx + 1)
    for side in (-1, 1):
        rows = []
        for i in range(nz + 1):
            row = []
            for x in xs:
                z = -DEEP + (crown(x) + DEEP) * (i / nz if lod == 2 else [0, .37, .58, .80, 1][i] if nz == 4 else [0, .55, 1][i])
                end = abs(x) > L / 2 - .01
                b = 0 if end or lod == 2 else rough * .10 * (fbm(np.array([[x, side * 3.0, z]]), .7, seed)[0] - .5)
                row.append((x, side * (half(z) + b), z))
            rows.append(row)
        uv = np.array([[(x * -side + off[0] * side, z + off[1]) for x, _, z in r] for r in rows])
        p.grid(rows if side < 0 else [r[::-1] for r in rows], DRY, uv=uv if side < 0 else uv[:, ::-1])
    if lod:
        a = [(x, -half(H), crown(x)) for x in xs]
        b = [(x, half(H), crown(x)) for x in xs]
        if lod == 1:                                         # the uneven line of the top stones
            m = [(x + (0 if k in (0, nx) else g.uniform(-.2, .2)), g.uniform(-.05, .05), crown(x) + (.12, .02, .17, .06, .12)[k]) for k, x in enumerate(xs)]
            q = [((s[0] + t[0]) / 2, 0, (s[2] + t[2]) / 2 + (.05, -.02, .07, 0)[k]) for k, (s, t) in enumerate(zip(m[:-1], m[1:]))]
            line = [v for pair in zip(m, q) for v in pair] + [m[-1]]
            wide = lambda s: [(v[0], s * half(H), crown(v[0]) - .02) for v in line]
            st = ROCK.but(tint=ROCK.tint * .94, smooth=20)
            p.grid([wide(-1), line], st)
            p.grid([line, wide(1)], st)
        else:
            m = [(0.5 * (s[0] + t[0]), 0, s[2] + .11) for s, t in zip(a, b)]
            p.grid([a, m], ROCK.but(tint=ROCK.tint * .94, smooth=0)); p.grid([m, b], ROCK.but(tint=ROCK.tint * .94, smooth=0))
    else:
        p.grid([[(x, -half(H), crown(x)) for x in xs], [(x, half(H), crown(x)) for x in xs]], DRY.but(tint=(.4, .4, .4)))
        x = -L / 2 + .05
        while x < L / 2 - .1:                                # flat stones on top
            w = min(g.uniform(.26, .60), L / 2 - x + .10)
            keep = dip is None or abs(x + w / 2 - dip[0]) > dip[1] * .8
            if keep:
                rock(p, (x + w / 2, g.uniform(-.05, .05), crown(x + w / 2) - .07), (w * 1.16, g.uniform(.42, .56), g.uniform(.13, .25)), g, turn=g.uniform(-.12, .12) + (np.pi if g.random() < .5 else 0), rings=3)
            x += w * .97
        for side in (-1, 1):                                 # stones that stand out: big ones at the foot, and a stack over the joint of two modules
            for x in (g.uniform(-1.0, -.6), g.uniform(-.2, .3), g.uniform(.7, 1.1)):
                w, h = g.uniform(.46, .80), g.uniform(.26, .40)
                rock(p, (x, side * (half(.2) - .06), g.uniform(-.10, .03)), (w, .28, h), g, n=6, rings=3, turn=g.uniform(-.06, .06))
            for x in (g.uniform(-.9, -.2), g.uniform(.2, 1.0)):
                z = g.uniform(.42, .85)
                rock(p, (x, side * (half(z) - .085), z), (g.uniform(.34, .58), .24, g.uniform(.16, .26)), g, n=6, rings=2, turn=g.uniform(-.05, .05))
            z = g.uniform(-.1, .05)
            while z < H - .35:
                h = g.uniform(.17, .30)
                rock(p, (-L / 2 + g.uniform(-.05, .05), side * (half(z + h / 2) - .085), z), (g.uniform(.34, .62), .23, h * 1.06), g, n=6, rings=2, turn=g.uniform(-.07, .07))
                z += h * 1.06
        if dip is not None:                                  # what fell off lies in front
            for k in range(9):
                s = g.uniform(.16, .38)
                rock(p, (dip[0] + g.normal(0, .45), g.choice((-1, 1), p=(.8, .2)) * g.uniform(.45, 1.0), -.05), (s * 1.3, s, s * .7), g, n=5, rings=3)
    return p.wear(lambda q, f: .20 * ramp(.35, -.05, q[:, 2]) * fbm(q, .8, seed + 3) if f.surf == 'drystone' else 0 * q[:, 0])


def pier(lod, seed=21):
    p, g = Part(), np.random.default_rng(seed)
    if lod == 2:
        return p.frustum((0, 0, -DEEP), (.86, .86), (.62, .62), DEEP + 1.44, DRY, skip='B', top=ROCK)
    p.frustum((0, 0, -DEEP), (.84, .84), (.58, .58), DEEP + 1.34, DRY, skip='BT')
    if lod == 1:
        rock(p, (0, 0, 1.28), (.80, .76, .20), g, n=6, rings=2, turn=.1)
        return p
    z = -.1
    while z < 1.2:
        h = g.uniform(.20, .30)
        k = .42 - .10 * z
        for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):  # quoins
            rock(p, (sx * k * .66, sy * k * .66, z), (g.uniform(.34, .46), g.uniform(.30, .40), h * g.uniform(.9, 1.08)), g, n=5, rings=2, turn=g.uniform(-.15, .15))
        z += h * 1.02
    rock(p, (0, 0, 1.27), (.86, .80, .20), g, n=8, rings=3, turn=.1)
    rock(p, (.06, -.04, 1.45), (.40, .34, .16), g, n=6, rings=3)
    return p


def row(lod, seed, L=3.6, H=.86):
    """Edge of a field: stones ploughed up over generations and heaped on the line."""
    p, g = Part(), np.random.default_rng(seed)
    p = fence(lod if lod else 1, seed, L, H, foot=.52, top=.26, rough=1.7) if lod else p
    if lod:
        return p
    p = fence(0, seed, L, H, foot=.52, top=.26, rough=1.7)
    for k in range(7):
        s = g.uniform(.22, .48)
        rock(p, (g.uniform(-L / 2 + .2, L / 2 - .2), g.choice((-1, 1)) * g.uniform(.48, .80), -.08), (s * 1.3, s, s * .72), g, n=5, rings=3)
    return p


if __name__ == '__main__':
    book = Book('stone', place='mapileng')
    for name, seed, dip in (('a', 3, None), ('b', 11, None), ('c', 17, None), ('d', 29, None), ('e', 37, (.25, .42, .52))):
        book.put(f'fence_{name}', *[fence(k, seed, dip=dip) for k in range(3)], rays=32, reach=1.2, ground=0.0)
    book.put('fence_end', *[pier(k) for k in range(3)], rays=32, reach=1.2, ground=0.0)
    for name, seed in (('a', 41), ('b', 47), ('c', 53)):
        book.put(f'row_{name}', *[row(k, seed) for k in range(3)], rays=32, reach=1.2, ground=0.0)
    book.save()
