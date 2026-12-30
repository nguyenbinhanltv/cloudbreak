"""
Rock cut modules. X along the road, Y into the hill (0 = barrier line at road level), Z up from the road.
Every module is modelled for a wall 8.5 m high; the game sinks it into the ground where the cut is lower.
    blender -b -P cliffs.py -- cliff_a [--quick]
The modules of one kind of rock are described in kinds/<ROCK_KIND>.py (default granite).
Writes blender/exports/rocks/<name>.glb and the front view of the full detail (normal, occlusion) for the atlas.
"""
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from rock_lib import *
from kinds import CUTS as SPECS, RAW, SCRATCH

WALL = 8.5
BATTER = 0.16


def clip(poly, n, cut, sign):
    """The part of a convex polygon with sign * (p . n - cut) <= 0."""
    side = sign * (poly @ n - cut)
    out = []
    for i in range(len(poly)):
        j = (i + 1) % len(poly)
        if side[i] <= 0:
            out.append(poly[i])
        if side[i] * side[j] < 0:
            out.append(poly[i] + (poly[j] - poly[i]) * side[i] / (side[i] - side[j]))
    return np.array(out) if len(out) else np.zeros((0, 2))


def shape_cost(poly):
    """1 for compact blocks, large for slivers and pieces with acute corners."""
    if len(poly) < 3:
        return 99.0
    e = np.roll(poly, -1, 0) - poly
    l = np.linalg.norm(e, axis=1) + 1e-6
    turn = -(e * np.roll(e, 1, 0)).sum(1) / (l * np.roll(l, 1))      # cosine of the inner corner
    area = 0.5 * abs(np.dot(poly[:, 0], np.roll(poly[:, 1], -1)) - np.dot(poly[:, 1], np.roll(poly[:, 0], -1)))
    return l.sum() ** 2 / (16 * area + 1e-6) + 5.0 * max(0.0, turn.max() - 0.30) + (1.2 if len(poly) == 3 else 0)


def build(name, quick=False):
    t0 = time.time()
    s = SPECS[name]
    rng = np.random.default_rng(s['seed'])
    W = s['width']
    half = W / 2
    h = 0.05 if quick else 0.032
    vol = Volume((-half - 0.1, -0.55, -0.75), (half + 0.1, 3.9, WALL + 1.75), h, BATTER)
    phase = rng.random(8) * 6.28

    def crest(x):
        return WALL + s['crest'] * (0.55 * math.sin(x * 0.55 + phase[0]) + 0.45 * math.sin(x * 1.3 + phase[1])) + 0.25

    def design(x, z):
        """Setback of the mean face behind the batter line: rounded ends, ledges, buttress."""
        e = max(0.0, abs(x) - (half - 1.7)) / 1.7
        o = 0.34 + 1.4 * e ** 2.2
        o += 0.16 * math.sin(x * 0.7 + phase[2]) + 0.12 * math.sin(z * 0.9 + phase[3])
        for zl, depth in s.get('ledges', ()):
            if z > zl + 0.35 * math.sin(x * 0.5 + phase[4]):
                o += depth
        if s.get('pillar'):
            o += 0.62 * float(smooth(0.2, 1.6, abs(x + 1.6) - 0.6)) - 0.22
            if 1.1 < x < 3.6 and 1.2 < z < 4.6:
                o += 0.55
        return o

    # ---- the face breaks along its joints, big blocks first; a joint ends where it meets an older one
    angles = np.radians([a for a, _ in s['joints']])
    weights = np.array([w for _, w in s['joints']])
    size_mean, size_dev = s['size']
    leaves = []

    def split(poly, planes, offset, tilt, level):
        """poly: corners of the block's outline on the face (x, z); planes: its side planes."""
        c = poly.mean(0)
        area = 0.5 * abs(np.dot(poly[:, 0], np.roll(poly[:, 1], -1)) - np.dot(poly[:, 1], np.roll(poly[:, 0], -1)))
        zone = math.sin(c[0] * 0.55 + phase[5]) * math.sin(c[1] * 0.7 + phase[6])
        want = size_mean * math.exp(size_dev * (0.9 * zone + rng.normal(0, 0.45)))
        if level > 11 or area < want * want or area < 0.10:
            leaves.append((poly, planes, offset, tilt, area))
            return
        # try several joints and keep the one that leaves well-shaped blocks
        best = None
        for _ in range(9):
            i = rng.choice(len(angles), p=weights / weights.sum())
            a = angles[i] + rng.normal(0, s.get('stray', 0.075))
            n = np.array([-math.sin(a), math.cos(a)])
            t = poly @ n
            cut = t.min() + (t.max() - t.min()) * rng.uniform(0.28, 0.72)
            cost = max(shape_cost(clip(poly, n, cut, 1)), shape_cost(clip(poly, n, cut, -1))) / weights[i] ** 0.35
            if best is None or cost < best[0]:
                best = (cost, a, n, cut)
        _, a, n, cut = best
        into = rng.normal(-0.14 * abs(math.cos(a)), 0.26)            # how the joint runs into the hill
        healed = level > 0 and rng.random() < 0.38                    # the crack never opened: both sides stay one face
        gap = -0.03 if healed else (0.022 if level < 3 else 0.007) * rng.random() ** 1.5
        for sign in (1, -1):
            out = clip(poly, n, cut, sign)
            if len(out) < 3:
                continue
            m = np.array([sign * n[0], sign * into, sign * n[1]])
            length = np.linalg.norm(m)
            plane = (m / length, (sign * cut + sign * into * (BATTER * c[1] + 0.5) - gap) / length)
            if healed:
                split(out, planes + [plane], offset, tilt, level + 1)
            else:
                step = s['setback'] * 0.74 ** level
                split(out, planes + [plane], offset + rng.normal(0, step), tilt + rng.normal(0, 0.15 * 0.75 ** level, 2), level + 1)

    outline = np.array([[-half - 0.6, -1.4], [half + 0.6, -1.4], [half + 0.6, WALL + 2.0], [-half - 0.6, WALL + 2.0]])
    split(outline, [], 0.0, np.zeros(2), 0)
    blocks = 0
    for poly, sides, offset, tilt, area in leaves:
        xc, zc = poly.mean(0)
        lo, hi = poly.min(0), poly.max(0)
        o = max(design(xc, zc) + np.clip(offset, -0.40, 0.95), -0.10)
        ybase = BATTER * zc + o
        r = math.sqrt(area)
        planes = list(sides)

        def add(nx, ny, nz, px, py, pz):
            m = unit((nx, ny, nz))
            planes.append((m, float(m @ np.array([px, py, pz]))))

        front = np.array([tilt[0], -1.0, BATTER + tilt[1]])
        add(*front, xc, ybase, zc)
        planes.append((np.array([0, 1.0, 0]), ybase + 3.0))
        for _ in range(rng.poisson(s['chips'] * min(1.6, 0.6 + 0.5 * r))):
            # a corner or an edge knocked off: the plane passes just inside a random point of the face
            cx, cz = rng.normal(0, 0.45), rng.normal(0, 0.45)
            n = np.array([tilt[0] + cx * 1.0 + rng.normal(0, 0.24), -1.0, tilt[1] + cz * 1.0 + BATTER + rng.normal(0, 0.24)])
            add(*n, xc + cx * (hi[0] - lo[0]), ybase + s['depth'] * min(1, r) * rng.random() ** 1.5, zc + cz * (hi[1] - lo[1]))
        core = [(m, d + 0.05) for m, d in sides]
        m = unit(front)
        core += [(m, float(m @ np.array([xc, ybase, zc])) - (s['open'] * min(1, r) if 'open' in s else 0.16) - 0.22 * rng.random()), (np.array([0, 1.0, 0]), ybase + 3.0)]
        vol.convex(core, (lo[0] - 0.35, o - 0.9, lo[1] - 0.6), (hi[0] + 0.35, o + 3.4, hi[1] + 0.6), 0.30 * min(1.5, r) if s.get('loaf') else 0.04)
        vol.convex(planes, (lo[0] - 0.35, o - 0.9, lo[1] - 0.6), (hi[0] + 0.35, o + 3.4, hi[1] + 0.6), rng.uniform(*s['round']) * (r if s.get('loaf') else min(1, r)))
        blocks += 1
    # ---- corestones: whole round boulders that still sit in the wall, each in its own hollow
    for cx, cz, out, rx, ry, rz in s.get('stones', ()):
        w = vol.window((cx - rx - 0.6, -0.55, cz - rz - 0.6), (cx + rx + 0.6, 3.9, cz + rz + 0.6))
        x, y, z = vol.coords(w)
        a = rng.normal(0, 0.16, 3)
        u, v = x - cx + a[0] * (z - cz), z - cz - a[0] * (x - cx)
        t = y - (BATTER * cz + out + ry) + a[1] * u + a[2] * v
        q = (np.abs(u / rx) ** 2.9 + np.abs(t / ry) ** 2.9 + np.abs(v / rz) ** 2.9) ** (1 / 2.9)
        stone = ((q - 1) * min(rx, ry, rz)).astype(F)
        # The hollow is open towards the road: no thin shells of other blocks are left in front of the boulder.
        q = np.where(t < 0, (np.abs(u / rx) ** 2.9 + np.abs(v / rz) ** 2.9) ** (1 / 2.9), q)
        hollow = ((1 - q) * min(rx, ry, rz)).astype(F)
        vol.d[w] = np.minimum(np.maximum(vol.d[w], 0.15 + hollow), stone)
        blocks += 1
    print(name, 'blocks', blocks, vol.n, '%.0fs' % (time.time() - t0))

    # ---- the mass behind, so that open joints end in rock and the top runs back into the hill
    x, y0, z = vol.x, vol.y0, vol.z
    e = np.clip(np.abs(x) - (half - 1.7), 0, None) / 1.7
    lump = vol.noise(rng, 0.5, 3.0, 1.9)
    y = y0 + BATTER * z
    vol.d = np.minimum(vol.d, (1.75 + sum(d for _, d in s.get('ledges', ())) + 1.3 * e ** 2.2 + 0.25 * lump - y0).astype(F))
    line = s['crest'] * (0.55 * np.sin(x * 0.55 + phase[0]) + 0.45 * np.sin(x * 1.3 + phase[1]))
    roof = z - (WALL - 0.10 + 0.55 * line + 0.10 * (y - 1.4) + 0.12 * lump) + 0.55 * smooth(0.9, -0.1, y0)
    vol.d = smax(vol.d, roof.astype(F), 0.22).astype(F)
    del roof

    # ---- weather: undulating faces, spalled skins, corners rounded where water works longest
    vol.d += (0.034 * lump).astype(F)
    mid = vol.noise(rng, 0.14, 0.7, 1.9)
    vol.d += 0.011 * mid
    if s.get('flakes'):
        skin = lump + 0.34 * mid
        for level, thick in ((0.35, 0.060), (-0.75, 0.045)):
            vol.d += thick * smooth(level - 0.02, level + 0.02, skin) - thick * 0.5
        del skin
    for level, thick in s.get('sheets', ()):
        # a skin of even thickness has come off along a long curved line
        vol.d += thick * (smooth(level - 0.03, level + 0.03, lump + 0.10 * mid) - 0.5)
    vol.d += 0.0045 * vol.noise(rng, 0.09, 0.30, 1.6)
    near = np.abs(vol.d) < 0.30
    worn = smooth(-0.3, 1.5, vol.noise(rng, 1.2, 5.0, 2.0) + 0.25 * mid + 0.30 * (vol.z / WALL))
    soft = vol.blur(np.clip(vol.d, -0.5, 0.5), 0.05, 0.5)
    vol.d += (soft - vol.d) * (0.45 * near)
    soft = vol.blur(np.clip(vol.d, -0.7, 0.7), 0.17, 0.7) - 0.03
    vol.d += (soft - vol.d) * (0.85 * s.get('worn', 1.0) * worn * near)
    del soft, near, worn
    if s.get('flutes'):
        vol.flutes(rng, *s['flutes'])
    print('weathered %.0fs' % (time.time() - t0))

    # nothing in front of the barrier line, whatever the noise did (y is the true distance here)
    vol.d = smax(vol.d, (0.06 + 0.035 * mid - y).astype(F), 0.08).astype(F)
    vol.d = np.maximum(vol.d, (0.015 - y).astype(F))
    del mid, lump

    # ---- full detail seen from the front, for the atlas
    sig = 0.030
    vol.bake_fields((sig, 0.07, 0.14, 0.26))
    solid = vol.d < 0
    first = np.argmax(solid, axis=1)
    hit = solid.any(axis=1)
    i, k = np.meshgrid(np.arange(vol.n[0]), np.arange(vol.n[2]), indexing='ij')
    j1 = np.clip(first, 1, None)
    d1, d0 = vol.d[i, j1, k], vol.d[i, j1 - 1, k]
    depth = vol.lo[1] + h * (j1 - np.clip(d1 / (d1 - d0 - 1e-9), 0, 1))
    depth = np.where(hit, depth, 3.8)
    p = np.stack([vol.x[:, 0, 0][i], depth + BATTER * vol.z[0, 0][k], vol.z[0, 0][k]], -1).reshape(-1, 3).astype(np.float64)
    n = vol.normals(p, sig)
    ao, shelter, ridge = vol.shade(p, n)
    os.makedirs(SCRATCH, exist_ok=True)
    np.savez(os.path.join(SCRATCH, f'{name}_front.npz'), n=n.reshape(vol.n[0], vol.n[2], 3), ao=ao.reshape(vol.n[0], vol.n[2]), ridge=ridge.reshape(vol.n[0], vol.n[2]),
             depth=depth.astype(F), lo=vol.lo, h=h, hit=hit)
    print('front view %.0fs' % (time.time() - t0))

    # ---- surface, without what the hill hides
    pts, quads = vol.mesh(name, 1 if quick else 2)
    c = pts[quads].mean(1)
    o = c[:, 1] - BATTER * c[:, 2]
    limit = 2.3 + 0.9 * np.clip(c[:, 2] - (WALL - 1.0), 0, 1)
    keep = (o < limit) & (c[:, 2] > -0.55) & (np.abs(c[:, 0]) < half - 0.02)
    pts, quads = weld_unused(pts, quads[keep])
    quads = largest_parts(pts, quads, 0.02)
    pts, quads = weld_unused(pts, quads)
    root = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(root)
    for k, v in dict(width=W, wall=WALL, batter=BATTER, zmin=-0.75, zmax=WALL + 1.75).items():
        root[k] = float(v)
    closed = vol.blur(np.clip(vol.d, -0.3, 0.3), 0.075, 0.3) + 0.012
    detail, vol.d = vol.d, closed
    far_p, far_q = vol.mesh(name, 3)
    vol.d = detail
    c = far_p[far_q].mean(1)
    o = c[:, 1] - BATTER * c[:, 2]
    far_p, far_q = weld_unused(far_p, far_q[(o < 2.3 + 0.9 * np.clip(c[:, 2] - (WALL - 1.0), 0, 1)) & (c[:, 2] > -0.55) & (np.abs(c[:, 0]) < half - 0.02)])
    far_q = largest_parts(far_p, far_q, 0.05)
    far_p, far_q = weld_unused(far_p, far_q)
    for lod, (source, count, sigma) in enumerate((((pts, quads), 4200, 0.14), ((far_p, far_q), 1300, 0.14), ((far_p, far_q), 360, 0.26))):
        q, t = decimate(*source, count)
        nn = vol.normals(q, sigma)
        a, sh, ri = vol.shade(q, nn)
        col = np.stack([a, sh, ri, np.ones(len(q), F)], -1)
        make_object(f'{name}_LOD{lod}', q, t, nn, col, None, root)
        print('  LOD%d %d vertices %d triangles, front limit %.3f' % (lod, len(q), len(t), q[:, 1].min()))
    os.makedirs(RAW, exist_ok=True)
    export(os.path.join(RAW, f'{name}.glb'), [root])
    print(name, 'done %.0fs' % (time.time() - t0))


if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else list(SPECS)
    for name in [a for a in args if not a.startswith('--')]:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        build(name, '--quick' in args)
