"""Sweeps, lathes and bevelled plates for everything that is not a body panel."""
import numpy as np
from mathutils import Vector
from mathutils.geometry import delaunay_2d_cdt
from surf import Mesh, grid_mesh, join, unit


def fill(outline, normal, mat, origin=None, holes=()):
    """Flat cap for a planar loop of 3D points, with `holes` given as further loops. `normal` is the side it faces."""
    p = np.asarray(outline, float)
    n = unit(np.asarray(normal, float))
    a = unit(np.cross(n, [0, 0, 1] if abs(n[2]) < .9 else [0, 1, 0]))
    b = np.cross(n, a)
    o = p.mean(0) if origin is None else origin
    flat = lambda loop: np.stack([(np.asarray(loop) - o) @ a, (np.asarray(loop) - o) @ b], 1)
    loops = [flat(p)] + [flat(h) for h in holes]
    edges, k = [], 0
    for q in loops:
        edges += [(k + i, k + (i + 1) % len(q)) for i in range(len(q))]
        k += len(q)
    vo, _, fo, *_ = delaunay_2d_cdt([Vector(map(float, x)) for x in np.vstack(loops)], edges, [], 1, 1e-7, False)
    v = np.array([(x[0], x[1]) for x in vo])
    f = np.array([t for t in fo if len(t) == 3], int).reshape(-1, 3)
    for q in loops[1:]:
        f = f[~_inside(v[f].mean(1), q)]
    if not len(f):
        return None
    area = np.cross(np.c_[v[f[:, 1]] - v[f[:, 0]], np.zeros(len(f))], np.c_[v[f[:, 2]] - v[f[:, 0]], np.zeros(len(f))])[:, 2]
    f[area < 0] = f[area < 0][:, ::-1]
    return Mesh(o + v[:, :1] * a + v[:, 1:] * b, np.tile(n, (len(v), 1)), f, v, mat)


def _inside(c, loop):
    """Even-odd test of 2D points against a loop."""
    x, y = c[:, :1], c[:, 1:]
    a, b = loop, np.roll(loop, -1, 0)
    cross = (a[:, 1] > y) != (b[:, 1] > y)
    with np.errstate(divide='ignore', invalid='ignore'):
        at = a[:, 0] + (y - a[:, 1]) * (b[:, 0] - a[:, 0]) / (b[:, 1] - a[:, 1])
    return (cross & (x < at)).sum(1) % 2 == 1


def sweep(p, mat, sharp=(), closed=True, caps=(True, True), uv=None):
    """Closed tube through sections p (stations, points, 3). Caps close the ends flat."""
    m = grid_mesh(p, mat, closed_v=closed, sharp_v=sharp, uv=uv)
    if not closed:
        return m
    parts = [m]
    for on, i, j in ((caps[0], 0, 1), (caps[1], -1, -2)):
        if on:
            parts.append(fill(p[i], p[i].mean(0) - p[j].mean(0), mat))
    out = join(parts, mat)
    a, b, c = (m.p[m.f[:, i]] for i in range(3))
    side = (a - m.p.mean(0)) * np.cross(b - a, c - a)
    if side.sum() < 0:
        parts[0] = m.flipped()
        out = join(parts, mat)
    return out


def tube(path, r, mat, n=10, caps=(True, True)):
    """Round tube; `r` is one radius or one per point."""
    path = np.asarray(path, float)
    t = unit(np.gradient(path, axis=0))
    a = unit(np.cross(t, [0, 0, 1] if abs(t[0, 2]) < .9 else [1, 0, 0]))
    b = np.cross(t, a)
    th = np.linspace(0, 2 * np.pi, n, endpoint=False)
    r = np.broadcast_to(np.asarray(r, float), (len(path),))
    s = path[:, None] + r[:, None, None] * (np.cos(th)[None, :, None] * a[:, None] + np.sin(th)[None, :, None] * b[:, None])
    return sweep(s, mat, caps=caps)


def lathe(profile, n, mat, sharp=(), centre=(0, 0, 0), phase=0.0):
    """Revolves (x, r) pairs around the X axis; the profile runs so that the outside is on its left."""
    pr = np.asarray(profile, float)
    th = np.linspace(0, 2 * np.pi, n, endpoint=False) + phase
    p = np.stack([np.broadcast_to(pr[:, 0], (n, len(pr))), np.outer(np.cos(th), pr[:, 1]), np.outer(np.sin(th), pr[:, 1])], 2)
    lu = np.arange(n + 1)[:, None] / n * np.ones(len(pr))
    lv = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pr, axis=0), axis=1))])
    m = grid_mesh(p + np.asarray(centre, float), mat, closed_u=True, sharp_v=sharp, uv=np.stack([lu * 2 * np.pi * pr[:, 1].max(), np.tile(lv, (n + 1, 1))], 2))
    return m


def offset_loop(q, d):
    """Closed 2D loop moved inwards by d (counter-clockwise loops), mitred."""
    q = np.asarray(q, float)
    e0 = unit(q - np.roll(q, 1, 0))
    e1 = unit(np.roll(q, -1, 0) - q)
    n0, n1 = np.stack([-e0[:, 1], e0[:, 0]], 1), np.stack([-e1[:, 1], e1[:, 0]], 1)
    k = np.maximum((1 + (n0 * n1).sum(1))[:, None], .35)
    return q + d * (n0 + n1) / k


def plate(outline, t, mat, bevel=.0015, frame=None, corner=35, both=True):
    """
    Extruded outline of thickness t with softly shaded chamfers. `frame` is (origin, ex, ey): the outline lies in ex/ey
    and grows along ex x ey, centred on the origin plane.
    """
    q = np.asarray(outline, float)
    if (q[:, 0] * np.roll(q[:, 1], -1) - np.roll(q[:, 0], -1) * q[:, 1]).sum() < 0:
        q = q[::-1]
    o, ex, ey = frame or ((0, 0, 0), (1, 0, 0), (0, 1, 0))
    o, ex, ey = np.asarray(o, float), unit(ex), unit(ey)
    ez = np.cross(ex, ey)
    lift = lambda a, z: o + a[:, :1] * ex + a[:, 1:] * ey + ez * z
    i = offset_loop(q, bevel)
    h = t / 2
    parts = [fill(lift(i, h), ez, mat, o + ez * h)]
    if both:
        parts.append(fill(lift(i, -h), -ez, mat, o - ez * h))
    k = len(q)
    e = unit(np.roll(q, -1, 0) - q)
    out = np.stack([e[:, 1], -e[:, 0]], 1)
    prev = np.roll(out, 1, 0)
    soft = (out * prev).sum(1) > np.cos(np.radians(corner))
    avg = unit(out + prev)
    n0 = np.where(soft[:, None], avg, out)                       # normal at the start of each side
    n1 = np.where(np.roll(soft, -1)[:, None], np.roll(avg, -1, 0), out)
    w = lambda n: n[:, :1] * ex + n[:, 1:] * ey
    a0, a1, b0, b1 = q, np.roll(q, -1, 0), i, np.roll(i, -1, 0)
    rows = [(b0, b1, h, ez), (a0, a1, h - bevel, None), (a0, a1, -h + bevel, None)]
    if both:
        rows.append((b0, b1, -h, -ez))
    p, n, f = [], [], []
    for l, r, z, fixed in rows:
        p += [lift(l, z), lift(r, z)]
        n += [np.tile(fixed, (k, 1))] * 2 if fixed is not None else [w(n0), w(n1)]
    for r in range(len(rows) - 1):
        a = np.arange(k) + 2 * r * k
        b, c, d = a + k, a + 2 * k, a + 3 * k
        f += [np.stack([a, c, b], 1), np.stack([b, c, d], 1)]
    run = np.concatenate([[0], np.cumsum(np.linalg.norm(a1 - a0, axis=1))])
    uv = np.vstack([np.stack([run[:-1] if s == 0 else run[1:], np.full(k, r * .01)], 1) for r in range(len(rows)) for s in (0, 1)])
    parts.append(Mesh(np.vstack(p), np.vstack(n), np.vstack(f), uv, mat))
    return join(parts, mat)


def ribbon(rows, mat, sharp=(), flip=False):
    """Surface through a list of equally long polylines."""
    return grid_mesh(np.stack([np.asarray(r, float) for r in rows], 1), mat, sharp_v=sharp, flip=flip)


def face(m, direction):
    """Turns an open surface so that it looks along `direction` on average."""
    a, b, c = (m.p[m.f[:, i]] for i in range(3))
    s = np.cross(b - a, c - a).sum(0) @ np.asarray(direction, float)
    return m if s >= 0 else m.flipped()


def rot(axis, deg):
    a = np.radians(deg)
    c, s = np.cos(a), np.sin(a)
    return {'x': np.array([[1, 0, 0], [0, c, -s], [0, s, c]]), 'y': np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]]),
            'z': np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])}[axis]
