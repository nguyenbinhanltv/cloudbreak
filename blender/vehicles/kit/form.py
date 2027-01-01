"""
The body of a supercar from a handful of curves. Each curve runs along the car, from the nose (+y) to the tail, and says
where one feature line of the body lies; `shell` lays the eleven rows of the skin through them.
"""
import numpy as np
from surf import Skin, smooth, spline1d

Y_SIDE = np.array([1.50, 1.22, .90, .56, .20, -.18, -.56, -.94, -1.32, -1.70])     # three more divide the way from here to the `tail`
NU = 7 + len(Y_SIDE) + 3
ROWS = ('K', 'D1', 'D2', 'C', 'S1', 'S2', 'T', 'I1', 'I2', 'I3', 'CL')

# A nose as a pattern: for each row its stations as (x share of the row's width, y behind the foremost point, z), from the
# lower lip over the front to the hood.
_Z = np.array([.160, .200, .285, .372, .450, .530, .600])
_BACK = {'K': (.01, .00, .00, .01, .03, .065, .115), 'D1': (.035, .010, .0, .013, .050, .115, .205), 'D2': (.053, .018, .0, .020, .085, .180, .305),
         'C': (.072, .030, .0, .015, .092, .210, .365), 'S1': (.100, .050, .004, .0, .092, .232, .415), 'S2': (.130, .078, .012, .0, .094, .247, .462)}
_BACK.update({k: (.160, .100, .020, .0, .093, .252, .490) for k in ('T', 'I1', 'I2', 'I3', 'CL')})


def key(y, points):
    """Smooth curve through (y, value) pairs, listed from the nose to the tail."""
    p = np.array(sorted(points), float)
    return spline1d(p[:, 0], p[:, 1], y)


def relax(net, k=.12):
    """Takes the last noise out of the control rows, nose to tail. The first and last stations stay."""
    n = len(net)
    d = np.diff(np.eye(n), 3, axis=0)
    a = np.eye(n) + k * d.T @ d
    a[0], a[-1] = np.eye(n)[0], np.eye(n)[-1]
    return np.linalg.solve(a, net.reshape(n, -1)).reshape(net.shape)


def shell(c):
    """
    Skin of the car described by `c`, a dict of curves and numbers:
      sill, belt, shoulder, crest     [(y, half width)] of the lower border, the widest line, the edge above it, the top of the fenders
      z_sill, z_belt, z_shoulder, z_crest, z_deck     [(y, height)] of the same and of the middle of the car
      valley      [(y, metres)] how far the surface between fender and middle hangs below both
      inner       [(y, share)] where between middle and crest that valley lies, default .62
      hollow      [(y, metres)] how far the flank is drawn in between sill and belt, optional
      tip, blunt, sweep, lip, brow    foremost point; length of the nose, 1 as drawn; how far the corners fall back; z of the lip; height of the hood above it
      front       half width of the nose between the wheels as a share of the belt at the first station
      tail        (y at the flank, y in the middle, upright share): where the body is cut off
      crease      half width of the fillet along the shoulder at nine stations
    """
    y_end, y_mid, _ = c['tail']
    ys = np.append(Y_SIDE, Y_SIDE[-1] + (y_end - Y_SIDE[-1]) * np.array([.36, .70, 1]))
    k = np.clip((ys - 1.5) / (y_end - 1.5), 0, 1)
    ym = ys + (y_mid - y_end) * k ** 3
    share = dict(zip(ROWS, (0, 0, 0, .05, .18, .36, .54, .72, .86, .97, 1)))
    rows = {}
    for name in ROWS:
        y = ys + (ym - ys) * share[name]
        f = lambda key_: key(y, c[key_])
        sill, belt, sh, crest = f('sill'), f('belt'), f('shoulder'), f('crest')
        zs, zb, zc, zt, zd, hang = f('z_sill'), f('z_belt'), f('z_shoulder'), f('z_crest'), f('z_deck'), f('valley')
        at = key(y, c['inner']) if 'inner' in c else np.full(len(y), .62)
        dip = lambda s: hang * np.exp(-((s - at) / .30) ** 2)
        cross = lambda s: zd + (zt - zd) * smooth(0, 1, s) ** 1.2 - dip(s)
        pinch = key(y, c['hollow']) if 'hollow' in c else 0 * y
        x, z = {
            'K': (sill, zs), 'D1': (sill + (belt - sill) * .72 - pinch, zs + (zb - zs) * .46), 'D2': (belt, zb), 'C': (sh, zc),
            'S1': (sh + (crest - sh) * .46, zc + (zt - zc) * .66), 'S2': (crest, zt),
            'T': (crest * .80, cross(.80)), 'I1': (crest * .57, cross(.57)), 'I2': (crest * .34, cross(.34)), 'I3': (crest * .13, cross(.13)), 'CL': (0 * y, cross(0.)),
        }[name]
        rows[name] = np.stack([x, y, z], 1)
    # The nose: the pattern, drawn out and bent to the plan of this car, running into the first stations of the body.
    tip, blunt, sweep = c['tip'], c['blunt'], c['sweep']
    net = []
    wide = rows['D2'][0, 0] * c['front']
    spread = dict(zip(ROWS, (1.0, .99, .965, .90, .80, .66, .50, .345, .20, .075, 0)))
    for name in ROWS:
        body = rows[name]
        s = spread[name]
        peak = tip - sweep * s ** c.get('round', 2.6)
        back = np.array(_BACK[name]) * blunt
        g = np.linspace(0, 1, 7)
        z = c['lip'] + (_Z - _Z[0]) * c.get('tall', 1.)
        into = smooth(.25, 1.25, g)
        lift = c['brow'] * (1 - (s * .9) ** 2) * smooth(.35, 1., g)
        top = body[0, 2]
        z = z + lift
        low = name in ('K', 'D1', 'D2', 'C')
        if low:             # the flank rows stay below one another all the way round
            z = c['lip'] + (top - c['lip']) * np.array([0, .24, .50, .70, .84, .93, .985]) * (1 if name != 'K' else .6)
        else:
            z = z + (top - z) * into * np.array([0, 0, 0, .12, .30, .58, .86])
        x = wide * s * np.array([.935, .955, .985, 1.0, 1.01, 1.02, 1.03])
        x = x + (body[0, 0] - x) * np.array([0, 0, .04, .10, .24, .48, .76])
        y = peak - back
        y = np.maximum(y, 1.5 + .055 * (7 - np.arange(7)) * .9) if low else np.maximum(y, 1.5 + .10 * (6.6 - np.arange(7)) * .8)
        net.append(np.vstack([np.stack([x, y, z], 1), body]))
    net = np.stack(net, 1)
    net[:, -1, 0] = 0
    at = np.linspace(0, NU - 1, 9)
    return Skin(relax(net), {3: np.interp(np.arange(NU), at, c['crease'])}, c.get('post'))


def drop(points, section):
    """The canopy: (y, half width, height of the foot, height of the top), nose to tail, over one section (share of the width, share of the height)."""
    if len(points) != 15 or len(section) != 7:
        raise ValueError('the meshes of the canopy count on 15 stations and 7 points across')
    y, w, a, b = np.array(points, float).T[:, :, None]
    x, h = np.array(section, float).T[:, None]
    return Skin(np.stack([w * x, np.broadcast_to(y, (len(points), len(section))), a + (b - a) * h], 2))


def flares(wheels, arch, size=.006, reach=.09):
    """A slow swell towards the wheel openings."""
    def post(p):
        q = p.copy()
        side = smooth(.80, .90, p[:, 0])
        for w in 'FR':
            _, y, r, _ = wheels[w]
            d = np.maximum(np.hypot(p[:, 1] - y, p[:, 2] - r) - arch[w], 0)
            q[:, 0] += side * size * np.exp(-(d / reach) ** 2)
        return q
    return post
