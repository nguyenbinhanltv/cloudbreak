"""
Low-voltage line of the villages: short poles of cast concrete, one twisted bundle of black cable and a telephone wire.
  blender/environments/landmarks/build.sh places/mapileng/poles.py

pole_lv_a, pole_lv_b   7.2 m above the ground, H section with ladder holes; b leans a little and carries the box with the meters
pole_lv_end            with a stay, where the line begins, ends or turns
The front (-Y) looks back along the line. All reach 1.2 m into the ground.
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from kit import *                    # noqa: E402,F403
from parts import *                  # noqa: E402,F403

book = Book('poles', place='mapileng')
CAST = St('concrete', (1.12, 1.10, 1.05), moss=.03)
IRON = St('steel', srgb('#7c7468'))
BLACK = St('paint', (.018, .018, .018), smooth=60)
H = 7.2


def pole(lod, kind):
    p = Part()
    w = lambda z: .24 - .10 * (z + 1.2) / (H + 1.2)
    d = lambda z: .17 - .05 * (z + 1.2) / (H + 1.2)
    if lod == 0:                                             # two flanges and a web that is open between the rungs
        zs = [-1.2, .6, *np.arange(1.5, H - .5, .9), H]
        for s in (-1, 1):
            a, b = [(s * (w(z) / 2 - .028), 0, z) for z in (zs[0], zs[-1])]
            for z0, z1 in ((-1.2, H),):
                lo, hi = w(z0) / 2, w(z1) / 2
                p.frustum((s * (lo - .03), 0, z0), (.06, d(z0)), (.05, d(z1)), z1 - z0, CAST, skip='B', shift=(-s * (lo - hi), 0))
        for i, (z0, z1) in enumerate(zip(zs[:-1], zs[1:])):
            solid = z1 - z0 if i == 0 else .34
            p.box((0, 0, z0), (w((z0 + z1) / 2) - .10, d(z0) * .55, solid), CAST.but(tint=CAST.tint * .9))
    else:
        p.frustum((0, 0, -1.2), (w(-1.2), d(-1.2)), (w(H), d(H)), H + 1.2, CAST, skip='B')
    # Clamp for the bundle, hook for the telephone wire.
    if lod < 2:
        p.box((0, 0, H - .42), (w(H) + .05, d(H) + .05, .05), IRON)
        bar(p, (0, -.02, H - .40), (.19, -.02, H - .36), .035, IRON)
        p.box((.20, 0, H - .47), (.05, .10, .13), BLACK)
        p.box((0, 0, H - 1.22), (w(H) + .05, d(H) + .05, .04), IRON)
        bar(p, (0, -.02, H - 1.20), (.16, -.02, H - 1.18), .03, IRON)
    if kind == 'b' and lod < 2:
        p.box((0, -.16, 1.9), (.34, .16, .46), St('paint', srgb('#8d9698')))
        if lod == 0:
            p.box((0, -.245, 2.02), (.20, .01, .16), St('mirror', (.2, .22, .22)))
            p.cyl((.10, -.12, 2.36), (.10, -.09, H - .5), .016, n=4, st=BLACK)
    if kind == 'end':
        p.cyl((0, .02, H - .55), (0, 3.1, -.1), .010 if lod == 0 else .014, n=4 if lod == 0 else 3, st=IRON)
        if lod == 0:
            p.box((0, 3.1, -.4), (.30, .30, .45), CAST)
            p.cyl((0, 1.05, H - .55 - (H - .45) * .335), (0, 1.30, H - .55 - (H - .45) * .418), .035, n=6, st=BLACK, caps='01')
    if kind == 'b':
        p.tilt('y', 1.6)
    return p


for k in ('a', 'b', 'end'):
    lean = math.tan(math.radians(1.6)) if k == 'b' else 0
    book.put(f'pole_lv_{k}', *[pole(i, k) for i in range(3)], rays=24, reach=.6, ground=0.0, extras={
        'wires': [[.20 + lean * H, H - .47, 0], [.16 + lean * H, H - 1.18, .02]],
        'groups': [{'count': 1, 'sag': .00055, 'widths': [.034]}, {'count': 1, 'sag': .0007, 'widths': [.018]}]})
book.save()
