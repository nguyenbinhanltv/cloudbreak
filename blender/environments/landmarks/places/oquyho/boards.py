"""
Boards and reflectors of the road through the fog.
  blender/environments/landmarks/build.sh places/oquyho/boards.py
Front towards -Y (the arriving driver), origin on the ground.
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from bits import *  # noqa: E402,F403

book = Book('boards', place='oquyho')
WASH = St('render', srgb('#eae6da'), moss=.10)
HEAD = St('paint', srgb('#c02a1c'))
RETRO = St('paint', srgb('#e02818') * 1.5, smooth=0)


def foot(p, x, y=0, lod=0):
    if lod < 2:
        p.frustum((x, y, -.35), (.46, .46), (.34, .34), .40, CONC.but(moss=.5), skip='B')


def tube(p, x, z, lod, r=.045):
    p.cyl((x, .05, -.1), (x, .05, z), r, n=SIDES[lod], st=ZINC, caps='1')


def metal(p, name, x0, x1, z0, z1, lod, back=ZINC):
    """A sheet with a folded rim, a picture in front and rails behind."""
    printed(p, name, [(x0, -.012, z0), (x1, -.012, z0), (x1, -.012, z1), (x0, -.012, z1)])
    if lod == 0:
        p.box(((x0 + x1) / 2, .004, z0), (x1 - x0, .024, z1 - z0), back.but(tint=np.array([.72, .74, .76])), skip='S')
        for q in (.18, .82):
            p.box(((x0 + x1) / 2, .030, z0 + (z1 - z0) * q - .02), (x1 - x0 - .06, .03, .04), ZINC)
    else:
        p.add([(x1, .01, z0), (x0, .01, z0), (x0, .01, z1), (x1, .01, z1)], back.but(tint=np.array([.72, .74, .76])))


def fog_board(lod):
    """2.4 x 1.3 m: fog ahead, slow down, lights on. An amber lamp with its small solar panel blinks above it."""
    p = Part()
    for x in (-.85, .85):
        tube(p, x, 2.78, lod); foot(p, x, .05, lod)
    metal(p, 'fog_board', -1.2, 1.2, 1.42, 2.72, lod)
    tube(p, 0, 3.02, max(lod, 1), .03)
    p.cyl((0, .0, 3.12), (0, .13, 3.12), .115, n=(14, 8, 5)[lod], st=St('paint', (.05, .05, .05)), caps='1')
    q = Part().lathe([(.10, 0), (.085, .025), (.05, .045), (.0, .052)], (14, 8, 5)[lod], St('paint', srgb('#ffae26') * 1.4, smooth=70), (0, 0, 0))
    p += q.tilt('x', 90).move(0, .0, 3.12)
    if lod < 2:
        r = Part().box((0, 0, 0), (.44, .32, .025), St('paint', '#1a2438')); r.box((0, 0, -.012), (.47, .35, .014), ZINC)
        p += r.tilt('x', 32).move(0, .06, 3.36)
        p.cyl((0, .05, 3.0), (0, .06, 3.36), .022, n=SIDES[lod], st=ZINC)
    if lod == 0:
        for x, y, k, nme in ((-.95, -.1, .5, 'grass'), (.8, .2, .55, 'fern'), (.2, .25, .4, 'grass')):
            sprig(p, nme, (x, y, -.03), k, turn=x * 60)
    return p


def fog_post(lod):
    """Post of 1.05 m for the fog: whitewashed concrete, red head, a round reflector to either side, moss at the foot."""
    p = Part()
    w, h = .15, 1.05
    if lod == 0:
        p.rbox((0, 0, -.35), (w, w, .35 + h - .27), WASH, r=.018, skip='BT')
        p.rbox((0, 0, h - .27), (w + .004, w + .004, .23), HEAD, r=.018, skip='BT')
        p.frustum((0, 0, h - .04), (w, w), (w * .5, w * .5), .05, HEAD, skip='B')
        for s in (-1, 1):
            q = Part().lathe([(.058, 0), (.058, .012), (.050, .016)], 12, ZINC.but(smooth=30))
            q.lathe([(.050, .010), (.0, .018)], 12, RETRO)
            p += q.tilt('x', 90 if s < 0 else -90).move(0, s * (w / 2 + .001), h - .16)
        p.wear(lambda q, f: .75 * ramp(.42, .0, q[:, 2]) + .3 * ramp(.5, .8, fbm(q * 3, .5, 2)) if f.surf == 'render' else np.zeros(len(q)))
        p.shade(lambda q: 1 - .3 * ramp(.30, -.02, q[:, 2]))
    else:
        p.box((0, 0, -.25), (w, w, .25 + h - .27), WASH.but(moss=.25), skip='TB')
        p.box((0, 0, h - .27), (w, w, .28), HEAD, skip='B')
        for s in (-1, 1):
            y = s * (w / 2 + .006)
            r = .055
            a = [(-s * r, y, h - .16), (0, y, h - .16 - r), (s * r, y, h - .16), (0, y, h - .16 + r)]
            p.add(a if s < 0 else a, RETRO)
    return p


def wall_eye(lod):
    """Round reflector of 11 cm on a strap, bolted to the retaining wall. The wall stands behind it at +Y; it looks along -X and +X."""
    p = Part()
    n = (12, 6, 4)[lod]
    if lod == 0:
        p.box((0, .05, -.03), (.03, .14, .06), ZINC)
        p.box((0, .115, -.07), (.12, .012, .14), ZINC)
    for s in (-1, 1):
        q = Part()
        if lod == 0:
            q.lathe([(.062, 0), (.062, .014), (.054, .018)], n, ZINC.but(smooth=30))
            q.lathe([(.054, .011), (.0, .020)], n, RETRO)
        else:
            q.poly([(.06 * math.cos(a), .06 * math.sin(a), .016) for a in np.arange(n) * 2 * np.pi / n], RETRO)
        p += q.tilt('y', 90 * s).move(s * .015, -.02, 0)
    return p


def bridge_board(lod):
    """The name of the bridge on blue, 1.7 x 0.78 m."""
    p = Part()
    for x in (-.6, .6):
        tube(p, x, 2.45, lod, .038); foot(p, x, .05, lod)
    metal(p, 'face=name_bridge', -.85, .85, 1.62, 2.40, lod)
    if lod == 0:
        for x, k in ((-.7, .4), (.65, .5)):
            sprig(p, 'fern', (x, .1, -.03), k, turn=x * 90)
    return p


def way_board(lod):
    """An arrow of planks on a mossy post: the way up to the falls."""
    p = Part()
    LOGP = St('bark', (.8, .76, .7), moss=.35, smooth=70)
    p.cyl((0, .09, -.5), (.03, .08, 2.02), .075, .06, n=SIDES[lod], st=LOGP, caps='1')
    z0, z1 = 1.35, 1.80
    printed_poly(p, 'to_falls', [(-.35, 0, z0), (.94, 0, z0), (1.14, 0, (z0 + z1) / 2), (.94, 0, z1), (-.35, 0, z1)], ((-.37, 0, z0 - .02), (1.53, 0, 0), (0, 0, z1 - z0 + .04)))
    pts = [(-.35, .012, z0), (.94, .012, z0), (1.14, .012, (z0 + z1) / 2), (.94, .012, z1), (-.35, .012, z1)]
    p.poly([(x, .045, z) for x, _, z in pts][::-1], SPLIT.but(rot=True))
    if lod < 2:
        for i in range(5):
            a, b = pts[i], pts[(i + 1) % 5]
            p.add([a, (a[0], .045, a[2]), (b[0], .045, b[2]), b][::1], SPLIT.but(rot=True, tint=np.array([.7, .65, .6])))
    if lod == 0:
        for i in range(5):
            boulder(p, (.16 * math.cos(i * 1.3), .09 + .16 * math.sin(i * 1.3), -.06), .24, 70 + i, STONE.but(moss=.5))
        sprig(p, 'fern', (.25, .2, -.03), .55, turn=30); sprig(p, 'fern', (-.28, .1, -.03), .45, turn=110)
    return p


def fire_dial(lod):
    """The half dial of the foresters on two concrete posts, 1.9 m wide."""
    p = Part()
    con = CONC.but(moss=.35)
    for x in (-.78, .78):
        p.box((x, .08, -.4), (.14, .14, 2.05), con, skip='B')
    z0, w, h = 1.0, 1.9, 1.39
    m = (18, 9, 5)[lod]
    arc = [(-w / 2 + .03, 0, z0), (w / 2 - .03, 0, z0)] + [(.97 * w / 2 * math.cos(a), 0, z0 + .42 + .97 * w / 2 * math.sin(a)) for a in np.linspace(0, np.pi, m)]
    printed_poly(p, 'fire_dial', arc, ((-w / 2, 0, z0), (w, 0, 0), (0, 0, h)))
    back = [(x, .035, z) for x, _, z in arc]
    p.poly(back[::-1], con)
    if lod < 2:
        for i in range(len(arc)):
            a, b, c, d = arc[i], arc[(i + 1) % len(arc)], back[(i + 1) % len(arc)], back[i]
            p.add([a, d, c, b], con.but(smooth=40))
    if lod == 0:
        for x, k, nme in ((-1.0, .5, 'fern'), (.9, .6, 'fern'), (.1, .4, 'grass')):
            sprig(p, nme, (x, .15, -.03), k, turn=x * 60)
    return p


for name, make, reach in (('fog_board', fog_board, 1.2), ('fog_post', fog_post, .5), ('wall_eye', wall_eye, .2), ('bridge_board', bridge_board, 1.0), ('way_board', way_board, 1.0), ('fire_dial', fire_dial, 1.2)):
    book.put(name, *(make(i) for i in range(3)), reach=reach, **({'ground': None} if name == 'wall_eye' else {}), extras={'lamps': [lamp(0, -.06, 3.12, 'sodium', .7)]} if name == 'fog_board' else None)
book.save()
