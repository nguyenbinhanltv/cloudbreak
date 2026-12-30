"""
Loose rocks: corestones, slabs and ledges, wave-worn shore outcrops, spires of karst. Origin at the ground line, Z up.
The rocks of one kind are described in kinds/<ROCK_KIND>.py (default granite).
    blender -b -P boulders.py -- boulder_a slab_a ...
Writes blender/exports/rocks/<name>.glb with LOD0-2, normals from the full detail and masks in the vertex colour.
"""
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from rock_lib import *
from kinds import LOOSE as SPECS, RAW


def corestone(vol, s, rng):
    """A joint block whose corners have rotted away: superellipsoid cut by joints, with peeling skins."""
    a, b, c = (0.5 * v for v in s['size'])
    x, y, z = vol.x, vol.y0, vol.z - (0.5 - s['sink']) * s['size'][2]
    # leaning, tapering joint block instead of a ball
    x = x * (1 + rng.uniform(0.05, 0.22) * z / c) + rng.normal(0, 0.16) * z + rng.normal(0, 0.10) * y
    y = y * (1 + rng.uniform(0.05, 0.25) * z / c) + rng.normal(0, 0.14) * z
    scale = min(a, b, c)
    big = vol.noise(rng, 0.5 * scale, 2.6 * scale, 2.0)
    p = s['power']
    r = (np.abs(x / a) ** p + np.abs(y / b) ** p + np.abs(z / c) ** p) ** (1 / p)
    d = ((r - 1) * scale * 0.95 + 0.055 * scale * np.clip(big, -1.7, 1.5)).astype(F)
    for _ in range(s['joints']):
        # planes close to the three joint directions, seldom right across a corner
        n = np.eye(3)[rng.choice(3, p=(0.34, 0.30, 0.36))] * rng.choice((-1, 1)) + rng.normal(0, 0.42, 3)
        n[2] = abs(n[2]) - 0.05
        n = unit(n)
        reach = math.sqrt((n[0] * a) ** 2 + (n[1] * b) ** 2 + (n[2] * c) ** 2)
        plane = n[0] * x + n[1] * y + n[2] * z - reach * rng.uniform(0.60, 0.86)
        d = smax(d, plane.astype(F), scale * rng.uniform(*s.get('fillet', (0.06, 0.24)))).astype(F)
    if s.get('split'):
        # one open joint right through, the two halves slightly apart
        n = unit((1.0, rng.normal(0, 0.35), rng.normal(0, 0.30)))
        t = n[0] * x + n[1] * y + n[2] * z - rng.normal(0, 0.12) * a + 0.05 * scale * big
        crack = 0.018 * scale * (1.4 - z / c) - np.abs(t)
        d = smax(d, crack.astype(F), 0.10 * scale).astype(F)
    # onion skins: thin shells broken off along ragged lines
    skin = vol.noise(rng, 0.35 * scale, 2.2 * scale, 1.9)
    for _ in range(s['steps']):
        level = rng.uniform(-0.6, 1.5)
        thick = rng.uniform(0.015, 0.035) * scale
        n = unit(rng.normal(size=3) + np.array([0, 0, 0.5]))
        side = (n[0] * x / a + n[1] * y / b + n[2] * z / c) * 1.3 + 0.55 * skin
        d += (thick * smooth(level - 0.03, level + 0.03, side) - 0.3 * thick).astype(F)
    vol.d = d
    return scale


def field(vol, height):
    """Distance-like solid below a height map given on the volume's x, y grid."""
    gx, gy = np.gradient(height, vol.h)
    steep = np.sqrt(1 + np.minimum(gx * gx + gy * gy, 30.0))
    return ((vol.z - height[:, :, None]) / steep[:, :, None]).astype(F)


def look(vol, a, x, y):
    i = int(np.clip((x - vol.lo[0]) / vol.h, 0, vol.n[0] - 1))
    j = int(np.clip((y - vol.lo[1]) / vol.h, 0, vol.n[1] - 1))
    return float(a[i, j])


def carve(vol, rng, envelope, height, lo, hi, joints, size, gone, thick, **shape):
    """Solid granite of the given outline, opened along its joints, with a few blocks fallen out of its skin."""
    def keep(c, r):
        under = look(vol, height, c[0], c[1]) - c[2]
        if under < -0.45 * r[2]:
            return False
        return not (under < 0.9 * r[2] + 0.1 * thick and rng.random() < gone)

    n = jointed(vol, rng, lo, hi, joints, size, keep, **shape)
    # what stands behind the skin is whole
    core = envelope + thick
    vol.d = np.minimum(vol.d, core)
    vol.d = smax(vol.d, envelope, 0.16 * thick).astype(F)
    return n


def ripple(x, y, rng, wave, n=5):
    """Smooth random height map with unit amplitude."""
    out = np.zeros(np.broadcast(x, y).shape, F)
    for i in range(n):
        a, k = rng.random() * 6.28, 6.28 / wave * (0.6 + 0.35 * i)
        out += np.sin((np.cos(a) * x + np.sin(a) * y) * k + rng.random() * 6.28) / (1 + 0.6 * i)
    return out / 1.9


def sheets(vol, s, rng):
    """Granite sheets stepping back up a slope, broken off along steep joints on the downhill side (-Y)."""
    w, dpt, hgt = s['size']
    foot = -s['sink'] * hgt
    x, y = vol.x[:, :, 0], vol.y0[:, :, 0]
    t = s['thick']
    e = np.abs(x / (0.5 * w)) ** 2.4
    q = (y / dpt + 0.5) * 1.18 - 0.16 - 0.30 * e + 0.10 * ripple(x, y, rng, 0.45 * w)
    n = max(2, round(hgt / t))
    k = np.clip(q, -0.4, 1.0) * n
    # treads that fall gently to the front, risers one third as deep
    tread = np.floor(k) + 0.16 * (k - np.floor(k)) + 0.84 * smooth(0.66, 1.0, k - np.floor(k))
    height = foot + hgt * (tread / n + 0.22) * 0.95 - hgt * 0.5 * smooth(0.75, 1.05, e) - 0.8 * hgt * smooth(-0.02, -0.12, q)
    height = height + 0.04 * hgt * ripple(x, y, rng, 0.3 * w)
    joints = (((0.05, -0.16, 1.0), 1.0, 0.45), ((1.0, 0.30, 0.10), 1.0, 1.35), ((-0.22, 1.0, 0.16), 0.8, 1.2))
    n = carve(vol, rng, field(vol, height), height, (-0.6 * w, -0.6 * dpt, foot - 0.4), (0.6 * w, 0.6 * dpt, foot + hgt * 1.3), joints, (t * 2.6, 0.55), 0.26, 0.9 * t,
              chips=2.0, chip=0.25, rounding=(0.03, 0.12), healed=0.35, slip=0.02, gap=0.018 * t)
    return t * 1.3, n


def shore(vol, s, rng):
    """A whaleback or a stack of jointed granite, smooth where the waves reach."""
    w, dpt, hgt = s['size']
    top = hgt * (1 - s['sink'])
    x, y = vol.x[:, :, 0], vol.y0[:, :, 0]
    a, b = 2 * x / w - rng.normal(0, 0.10), 2 * y / dpt - rng.normal(0, 0.10)
    turn = np.arctan2(b, a)
    r = np.sqrt(a * a + b * b) * (1 + 0.13 * np.sin(3 * turn + rng.random() * 6) + 0.08 * np.sin(5 * turn + rng.random() * 6))
    size, dev = s['blocks']
    wave = ripple(x, y, rng, 0.55 * w)
    if s.get('stack'):
        height = top * (1.0 + 0.16 * wave) - 0.42 * top * smooth(0.25, 0.80, r + 0.12 * wave) - 1.3 * top * smooth(0.80, 1.10, r)
        joints = (((0.06, 0.10, 1.0), 0.7, 1.1), ((1.0, 0.18, 0.10), 1.0, 0.8), ((-0.2, 1.0, 0.08), 1.0, 0.9))
    else:
        height = top * (1.05 - 1.35 * r ** 1.8 + 0.26 * wave)
        joints = (((0.05, -0.13, 1.0), 1.0, 0.45), ((1.0, 0.35, 0.12), 1.0, 1.1), ((-0.3, 1.0, 0.18), 1.0, 1.2))
    thick = 0.34 * size
    n = carve(vol, rng, field(vol, height), height, (-0.62 * w, -0.62 * dpt, -s['sink'] * hgt - 0.6), (0.62 * w, 0.62 * dpt, top * 1.5), joints, (size, dev), s.get('gone', 0.30), thick,
              chips=2.6, chip=0.30, rounding=(0.03, 0.11), healed=0.18, slip=0.035, gap=0.07)
    return size * 0.62, n


def spire(vol, s, rng):
    """Blades of limestone left standing between dissolved joints: a rank of sharp crests, each blade narrower towards its top."""
    w, dpt, hgt = s['size']
    foot = -s['sink'] * hgt
    x, y, z = vol.x, vol.y0, vol.z
    along = rng.uniform(-0.25, 0.25)            # the joints between them run the same way
    grain = 0.5 * min(w, dpt)
    bulge = vol.noise(rng, 0.3 * grain, 2.4 * grain, 1.8, (1, 1, 2.5))
    vol.d[:] = 9.0
    vol.thin = np.ones(vol.n, F)
    for i in range(s['blades']):
        share = 1.0 if i == 0 else rng.uniform(0.35, 0.86)
        a, b = w * rng.uniform(0.20, 0.32) * share ** 0.5, dpt * rng.uniform(0.17, 0.27) * share ** 0.5
        cx = 0 if i == 0 else np.clip(rng.uniform(-0.55, 0.55) * w, a - 0.5 * w, 0.5 * w - a)
        cy = 0 if i == 0 else np.clip(rng.uniform(-0.5, 0.5) * dpt, b - 0.5 * dpt, 0.5 * dpt - b)
        lx, ly, turn = rng.normal(0, 0.09), rng.normal(0, 0.07), along + rng.normal(0, 0.14)
        px, py = x - cx - lx * (z - foot), y - cy - ly * (z - foot)
        u, v = math.cos(turn) * px + math.sin(turn) * py, math.cos(turn) * py - math.sin(turn) * px
        top = hgt * (1 - s['sink']) * share
        t = np.clip((z - foot) / (top - foot), 0, 1.4)
        # bedding planes make shoulders
        t = t + 0.05 * np.sin(z / hgt * 24 + rng.random() * 6.28) * np.clip(1.0 - t, 0, 1)
        # the crest runs along the blade and falls towards one end
        t = t * (1 + 0.42 * np.abs(u / a - rng.uniform(-0.35, 0.35)))
        slim = np.where(t < 1, np.maximum(1 - t, 0) ** 0.78, -(t - 1) * 1.4)
        r = (np.abs(u / a) ** 2.2 + np.abs(v / b) ** 1.25) ** (1 / 1.6)
        d = ((r - slim) * min(a, b) * 0.8).astype(F)
        near = d < vol.d
        vol.thin = np.where(near, smooth(0.0, 0.45, np.broadcast_to(1 - t, vol.n)), vol.thin).astype(F)
        vol.d = np.where(near, d, vol.d)
    vol.d += (0.07 * grain * np.clip(bulge, -1.6, 1.6) * vol.thin).astype(F)
    for _ in range(s['joints']):
        a = rng.choice((0, 1.571)) + along + rng.normal(0, 0.2) + rng.choice((0, math.pi))
        n = unit((math.cos(a), math.sin(a), rng.normal(0.05, 0.12)))
        reach = 0.5 * (abs(n[0]) * w + abs(n[1]) * dpt)
        vol.d = smax(vol.d, (n[0] * x + n[1] * y + n[2] * z - reach * rng.uniform(0.62, 0.92)).astype(F), 0.02 * grain).astype(F)
    return grain


def pile(vol, s, rng):
    """Great round blocks on each other's shoulders, the largest at the bottom, as the sea leaves them when it has washed the grit away."""
    w, dpt, hgt = s['size']
    foot, top = -s['sink'] * hgt, hgt * (1 - s['sink'])
    x, y, z = vol.x, vol.y0, vol.z
    r0 = s['block']
    bulge = vol.noise(rng, 0.35 * r0, 2.2 * r0, 2.0)
    vol.d[:] = 9.0
    placed = []
    for i in range(s['blocks'] * 6):
        r = r0 * math.exp(rng.normal(0, 0.28)) * (1.0 if len(placed) < 4 else 0.8)
        a, q = rng.random() * 6.28, math.sqrt(rng.random())
        cx, cy = q * math.cos(a) * (0.5 * w - r), q * math.sin(a) * (0.5 * dpt - r)
        # rests on the ones that lie there already, higher up only near the middle
        cz = foot + 0.55 * r
        for px, py, pz, pr in placed:
            gap = math.hypot(cx - px, cy - py)
            reach = 0.70 * (r + pr)
            if gap < reach:
                cz = max(cz, pz + math.sqrt(reach * reach - gap * gap))
        if cz + 0.8 * r > foot + (top - foot) * (1.08 - 0.75 * q ** 1.6) and placed:
            continue
        placed.append((cx, cy, cz, r))
        turn, tip = rng.random() * 6.28, rng.normal(0, 0.16, 2)
        axes = r * np.array([rng.uniform(1.0, 1.3), rng.uniform(0.85, 1.05), rng.uniform(0.72, 0.95)])
        px, py, pz = x - cx, y - cy, z - cz
        u, v = math.cos(turn) * px + math.sin(turn) * py + tip[0] * pz, math.cos(turn) * py - math.sin(turn) * px + tip[1] * pz
        p = rng.uniform(2.3, 3.2)
        ball = (np.abs(u / axes[0]) ** p + np.abs(v / axes[1]) ** p + np.abs((pz - tip[0] * px - tip[1] * py) / axes[2]) ** p) ** (1 / p)
        vol.d = np.minimum(vol.d, ((ball - 1) * axes.min() * 0.95).astype(F))
        if len(placed) == s['blocks']:
            break
    vol.d += (0.05 * r0 * np.clip(bulge, -1.6, 1.4)).astype(F)
    print(len(placed), 'blocks')
    return r0


def build(name):
    t0 = time.time()
    s = SPECS[name]
    rng = np.random.default_rng(s['seed'])
    size = np.array(s['size'])
    kind = s.get('kind', 'core')
    pad = {'core': 0.18, 'sheets': 0.24, 'shore': 0.20, 'spire': 0.12, 'pile': 0.10}[kind]
    lo = np.array([-0.5 * size[0], -0.5 * size[1], -s['sink'] * size[2]]) - pad * size.min() - 0.1
    hi = np.array([0.5 * size[0], 0.5 * size[1], (1 - s['sink']) * size[2]]) + pad * size.min() + 0.1
    h = max(0.014, float(np.cbrt(np.prod(hi - lo) / 7.0e6)))
    vol = Volume(lo, hi, h)
    grain = {'core': corestone, 'sheets': sheets, 'shore': shore, 'spire': spire, 'pile': pile}[kind](vol, s, rng)
    broken = kind in ('sheets', 'shore')
    if broken:
        grain, blocks = grain
        print(name, blocks, 'blocks')
    mid = vol.noise(rng, max(3 * h, 0.05 * grain), 0.45 * grain, 1.9)
    lump = vol.noise(rng, 0.35 * grain, 2.4 * grain, 2.0)
    vol.d += (0.030 * grain * np.clip(lump, -1.8, 1.8)).astype(F)
    vol.d += 0.009 * grain ** 0.7 * mid
    clip = 0.5 * grain
    if broken:
        # rounded by weather, the shore ones much more below the reach of the waves
        soft = vol.blur(np.clip(vol.d, -clip, clip), 0.045 * grain, clip)
        vol.d += (soft - vol.d) * (0.6 * (np.abs(vol.d) < clip * 0.6))
        k = 0.075 * grain if kind == 'shore' else 0.06 * grain
        soft = vol.blur(np.clip(vol.d, -clip, clip), k, clip) - 0.25 * k
        where = smooth(-0.4, 1.4, lump)
        if kind == 'shore':
            where = np.maximum(where, 1 - smooth(0.0, 1.2, vol.z + 0.3 * lump))
        vol.d += (soft - vol.d) * (0.75 * where * (np.abs(vol.d) < clip * 0.6))
        del soft, where
    if s.get('flutes'):
        vol.flutes(rng, *s['flutes'], getattr(vol, 'thin', 1.0))
    vol.d += 0.0035 * grain ** 0.6 * vol.noise(rng, 2.6 * h, 9 * h, 1.4)
    del mid, lump
    g = max(grain, 0.5)
    sig = tuple(max(2.0 * h, v) for v in (0.045 * g, 0.075 * g, 0.14 * g))
    vol.bake_fields(sig, tuple(max(2.2 * h, v) for v in (0.07 * g, 0.22 * g, 0.65 * g)))
    pts, quads = vol.mesh(name, 1)
    keep = pts[quads].mean(1)[:, 2] > lo[2] + 0.05 * size[2]
    pts, quads = weld_unused(pts, quads[keep])
    quads = largest_parts(pts, quads, 0.03)
    pts, quads = weld_unused(pts, quads)
    root = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(root)
    top = float(pts[:, 2].max())
    root['height'] = top
    root['radius'] = float(np.hypot(pts[:, 0], pts[:, 1]).max())
    root['size'] = [float(v) for v in size]
    print(name, vol.n, 'h %.3f' % h, len(quads), 'quads %.0fs' % (time.time() - t0))
    for lod, count in enumerate(s['tris']):
        q, t = decimate(pts, quads, count)
        nn = vol.normals(q, sig[lod])
        a, sh, ri = vol.shade(q, nn)
        # the ground darkens the foot
        a = a * (0.45 + 0.55 * smooth(-0.02 * size[2], 0.22 * size[2], q[:, 2]))
        make_object(f'{name}_LOD{lod}', q, t, nn, np.stack([a, sh, ri, np.ones(len(q), F)], -1), None, root)
        print('  LOD%d %d vertices %d triangles' % (lod, len(q), len(t)))
    os.makedirs(RAW, exist_ok=True)
    export(os.path.join(RAW, f'{name}.glb'), [root])
    print(name, 'done %.0fs' % (time.time() - t0))


if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else list(SPECS)
    for name in args or list(SPECS):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        build(name)
