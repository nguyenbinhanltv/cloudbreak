"""
Kit for small houses in the country. A House is a list of choices; `build(lod)` puts it together with three levels of detail.

    from housekit import House, Hole
    House(w=9, d=6, h=2.8, wall='earth', roof='greytile', holes=[Hole('S', 0, 'door'), Hole('S', 2.6, 'bars')]).build(0)

Walls: earth (rammed), plank, bamboo, render (painted, `paint`), brick. Roofs: greytile, tile, fibro, tin, thatch.
Front towards -Y, origin on the ground in the middle of the footprint. The base reaches 1.5 m into the ground, for slopes.
"""
from dataclasses import dataclass, field
from kit import *  # noqa: F401,F403
from parts import *  # noqa: F401,F403

DARK = St('paint', (.012, .011, .010))
POST = St('wood', srgb('#7d6a54'), rot=True, smooth=60)
BEAM = St('wood', srgb('#6d5b47'))
STONE = St('fieldstone', (.95, .93, .90), moss=.25)
WALLS = {
    'earth': St('earth', (.90, .97, 1.08), moss=.05), 'plank': St('plank', (.95, .90, .85), moss=.05), 'bamboo': St('bamboo', (.92, .86, .78)),
    'render': St('render', (1, 1, 1), moss=.06), 'brick': St('brick+plaster', (.95, .9, .86), mix=.35, moss=.08),
}
#: Surface, thickness, how far the slope is hollow, how far the ridge hangs through.
ROOFS = {
    'greytile': (St('greytile', (1, 1, 1), moss=.08, smooth=35), .11, .22, .10), 'tile': (St('tile', srgb('#d9a48c'), moss=.12, smooth=35), .10, .10, .05),
    'fibro': (St('fibro', (1, 1, 1), moss=.08, smooth=25), .025, 0, .05), 'tin': (St('tin', srgb('#a87c66'), smooth=25), .02, 0, .03),
    'thatch': (St('thatch', (1, .97, .92), moss=.10, smooth=60), .26, -.10, .08),
}


@dataclass
class Hole:
    """Opening in a wall. face: S front, N back, E, W; at: metres along the wall from its middle, to the right as seen from outside."""
    face: str
    at: float
    #: door, open (door ajar), bars, shutter, or a picture of the facade sheet: casement, shutters, glassdoor, sliding, roller, shop, vents
    kind: str = 'door'
    w: float = 0
    h: float = 0
    #: Height of the sill above the floor.
    z: float = -1
    tint: tuple = (1, 1, 1)


SIZES = {'door': (1.25, 1.95, .02), 'open': (1.25, 1.95, .02), 'bars': (.95, .85, .85), 'shutter': (.85, .85, .85), 'casement': (1.2, 1.3, .9), 'shutters': (1.2, 1.4, .8),
         'glassdoor': (1.9, 2.4, .02), 'sliding': (2.2, 2.3, .02), 'roller': (3.2, 2.6, .02), 'shop': (3.2, 2.6, .02), 'vents': (.9, .5, 1.9)}


@dataclass
class House:
    w: float = 9.0
    d: float = 6.0
    #: Height of the walls under the eaves.
    h: float = 2.8
    wall: str = 'earth'
    paint: object = None
    #: Upper part of the gables; default as the walls.
    gable: str = ''
    roof: str = 'greytile'
    roof_tint: object = None
    rise: float = 2.2
    #: Overhang at the front, the back and the ends.
    eaves: tuple = (1.0, .7, .6)
    #: Length by which the ridge is shorter than the house at each end; 0 = gables.
    hip: float = 0.0
    #: 'x' = ridge along the front, 'y' = gable to the front.
    ridge: str = 'x'
    #: Height of the floor above the ground: on a plinth, or on stilts.
    floor: float = .35
    stilts: bool = False
    #: Depth of an open gallery inside the front wall line, and whether it has a railing.
    gallery: float = 0.0
    rail: bool = False
    #: Posts under the front eaves.
    posts: int = 0
    holes: list = field(default_factory=list)
    #: Maize cobs hung up under the eaves.
    maize: bool = False
    #: Side on which the stairs lead up (stilts): 'W', 'E' or '' for the middle of the front.
    stairs: str = 'W'
    seed: int = 1

    # ------------------------------------------------------------------------------------------------

    def _slope(self, z, back=False):
        """(y, z at the eaves; y -> z of the upper skin) of the front or back slope, in the axes of the roof: ridge along X."""
        half = (self.w if self.ridge == 'y' else self.d) / 2
        out = self.eaves[2] if self.ridge == 'y' else self.eaves[1 if back else 0]
        k = self.rise / half
        ye, ze, zr = half + out, z - out * k * (.72 if out > .5 else 1), z + self.rise
        hollow = ROOFS[self.roof][2]
        rise = lambda t: ze + (zr - ze) * (t + hollow * (t * t - t))
        return ye, ze, rise, lambda y: rise(1 - abs(y) / ye)

    def _sink(self, x, lod):
        """How far old timber lets the roof hang at x metres from the middle of the ridge; what carries it stays below."""
        if lod:
            return 0.
        ex = (self.d + 2 * max(self.eaves[:2]) if self.ridge == 'y' else self.w + 2 * self.eaves[2]) / 2
        return ROOFS[self.roof][3] * math.cos(x / ex * np.pi / 2) ** 2 + (.05 if self.roof == 'thatch' else .03)

    def build(self, lod=0):
        p = Part()
        turned = self.ridge == 'y'
        w, d = (self.d, self.w) if turned else (self.w, self.d)
        g = np.random.default_rng(self.seed)
        f = self.floor
        st = WALLS[self.wall]
        if self.paint is not None:
            st = st.but(tint=self.paint)
        base = f
        W, D = self.w, self.d
        y0 = -D / 2 + self.gallery
        if self.stilts:
            self._stilts(p, W, D, lod, g)
        else:
            top = St('render', srgb('#a39a8c'), moss=.15)
            p.box((0, -.25, -1.5), (W + .5, D + 1.0, 1.5 + f), STONE, top=top, skip='B')
            if self.gallery or self.posts:
                p.box((0, -D / 2 - .7, -1.5), (W + .4, .5, 1.5 + f * .55), STONE, top=top, skip='BN')
        z0, z1 = f, f + self.h
        hx, hy0, hy1 = W / 2, y0, D / 2
        # Walls as seen from outside: start, end, face.
        runs = {'S': ((-hx, hy0), (hx, hy0)), 'E': ((hx, hy0), (hx, hy1)), 'N': ((hx, hy1), (-hx, hy1)), 'W': ((-hx, hy1), (-hx, hy0))}
        thick = ROOFS[self.roof][1]
        for face, (a, b) in runs.items():                    # the walls below the eaves reach up to the roof
            under = {'S': hy0, 'N': hy1}.get(face) if not turned else {'W': -hx, 'E': hx}.get(face)
            top, clip = z1, 0.
            if under is not None:
                ye, _, _, at = self._slope(z1, face == 'N')
                top = at(under) - thick - .01
                if self.hip:                                 # there the end slopes cut the corners off
                    clip = max(0., w / 2 - (w / 2 + self.eaves[2] - (self.hip + self.eaves[2]) * (1 - abs(under) / ye)) + .05)
            self._wall(p, face, a, b, z0, top, st, lod, g, None if under is None else (clip, z1) if clip and top > z1 + .02 else (0., top))
        if self.wall in ('plank', 'bamboo') and lod < 2:     # frame of posts and plates
            for x in np.linspace(-hx, hx, 4 if W < 8 else 5) if lod == 0 else (-hx, hx):
                for y in (hy0, hy1):
                    p.box((x, y, z0), (.15, .15, z1 - z0), BEAM.but(rot=True), skip='TB')
            for y in (hy0, hy1):
                top = self._slope(z1, y > 0)[3](y) - thick - self._sink(0, lod)
                p.box((0, y, min(z1, top) - .15), (W + .2, .19, .13), BEAM)
        self._roof(p, w, d, z1, lod, g, turned)
        if self.gallery or self.posts:
            self._front(p, W, D, z0, z1, lod)
        if self.maize and lod < 2:
            y = -D / 2 - self.eaves[0] * .55
            self._maize(p, W, y, self._slope(z1)[3](y) - ROOFS[self.roof][1] - self._sink(0, lod) - .04, lod, g)
        return self._weather(p, lod, z0)

    def _wall(self, p, face, a, b, z0, z1, st, lod, g, clip=None):
        a, b = np.array([*a, 0.]), np.array([*b, 0.])
        l = np.linalg.norm(b - a)
        t = (b - a) / l
        n = np.array([t[1], -t[0], 0.])                      # outwards
        at = lambda u, z, out=0.: a + t * u + n * out + (0, 0, z)
        thick = {'earth': .42, 'render': .16, 'brick': .2}.get(self.wall, .07)
        holes = []
        for h in self.holes:
            if h.face != face:
                continue
            w, hh, sill = SIZES[h.kind]
            w, hh, sill = h.w or w, h.h or hh, h.z if h.z >= 0 else sill
            holes.append((h, l / 2 + h.at - w / 2, l / 2 + h.at + w / 2, z0 + sill, z0 + sill + hh))
        outer = [at(0, z0), at(l, z0)]
        if clip is None:
            outer += [at(l, z1), at(0, z1)]
        else:                                                # below the eaves
            c, corner = clip
            top = [at(u, z1 - self._sink(u - l / 2, lod)) for u in np.linspace(l - c, c, 2 if lod else 9)]
            outer += [at(l, corner), *top, at(0, corner)] if c else top
        if lod == 0:
            p.poly(outer, st, holes=[[at(u0, q0), at(u0, q1), at(u1, q1), at(u1, q0)] for _, u0, u1, q0, q1 in holes])
        else:
            p.poly(outer, st)
        for h, u0, u1, q0, q1 in holes:
            deep = -min(thick, .26) if lod == 0 else .02
            quad = [at(u0, q0, deep), at(u1, q0, deep), at(u1, q1, deep), at(u0, q1, deep)]
            if h.kind in ('door', 'open', 'bars', 'shutter'):
                wood = St('plank', np.array([.80, .72, .64]) * np.asarray(h.tint))
                if lod or h.kind in ('door', 'shutter'):
                    p.add(quad, DARK if h.kind in ('bars', 'open') else wood)
                else:
                    p.add(quad, DARK)
                if lod == 0 and h.kind == 'bars':
                    for u in np.linspace(u0, u1, 8)[1:-1]:
                        c = at(u, q0, deep * .4)
                        p.box(tuple(c), (.035, .035, q1 - q0), BEAM.but(rot=True), skip='TB')
                if lod == 0 and h.kind == 'open':            # one leaf stands open
                    c0, c1 = at(u0 + .04, q0, .02), at(u0 - .28, q0, .56)
                    q = [c0, c1, c1 + (0, 0, q1 - q0), c0 + (0, 0, q1 - q0)]
                    p.add(q, wood); p.add(q[::-1], wood)
                    m = (u0 + u1) / 2
                    p.add([at(m, q0, deep + .02), at(u1, q0, deep + .02), at(u1, q1, deep + .02), at(m, q1, deep + .02)], wood)
                if lod == 0 and h.kind in ('door', 'shutter'):
                    m = (u0 + u1) / 2
                    p.add([at(m - .012, q0, deep + .008), at(m + .012, q0, deep + .008), at(m + .012, q1, deep + .008), at(m - .012, q1, deep + .008)], DARK)
                    for zz in (q0 + .2 * (q1 - q0), q0 + .78 * (q1 - q0)):
                        p.add([at(u0, zz, deep + .02), at(u1, zz, deep + .02), at(u1, zz + .08, deep + .02), at(u0, zz + .08, deep + .02)], BEAM)
            else:
                picture(p, 'facade', h.kind, quad, h.tint)
            if lod == 0:
                r = st.but(tint=st.tint * .85)
                for q in ([at(u0, q0), at(u0, q0, deep), at(u0, q1, deep), at(u0, q1)], [at(u1, q0, deep), at(u1, q0), at(u1, q1), at(u1, q1, deep)],
                          [at(u0, q1), at(u0, q1, deep), at(u1, q1, deep), at(u1, q1)], [at(u0, q0, deep), at(u0, q0), at(u1, q0), at(u1, q0, deep)]):
                    p.add(q, r)
                fr = BEAM.but(rot=True) if self.wall not in ('render',) else TRIM
                k, o = .09, .035                             # frame round the opening
                for v0, v1, e0, e1 in ((u0 - k, u0, q0, q1 + k), (u1, u1 + k, q0, q1 + k), (u0, u1, q1, q1 + k)) + (((u0 - k, u1 + k, q0 - k, q0),) if q0 - z0 > .3 else ()):
                    f = [at(v0, e0, o), at(v1, e0, o), at(v1, e1, o), at(v0, e1, o)]
                    p.add(f, fr)
                    p.add([at(v1, e0, o), at(v1, e0, 0), at(v1, e1, 0), at(v1, e1, o)], fr); p.add([at(v0, e0, 0), at(v0, e0, o), at(v0, e1, o), at(v0, e1, 0)], fr)
                    p.add([at(v0, e1, o), at(v1, e1, o), at(v1, e1, 0), at(v0, e1, 0)], fr); p.add([at(v0, e0, 0), at(v1, e0, 0), at(v1, e0, o), at(v0, e0, o)], fr)

    # ------------------------------------------------------------------------------------------------ roof

    def _roof(self, p, w, d, z, lod, g, turned):
        """Built with the ridge along X and turned if need be."""
        st, thick, hollow, sag = ROOFS[self.roof]
        if self.roof_tint is not None:
            st = st.but(tint=self.roof_tint)
        front, back, end = self.eaves
        if turned:
            front, back, end = self.eaves[2], self.eaves[2], max(self.eaves[0], self.eaves[1])
        R = self.rise
        k = R / (d / 2)
        front_slope, back_slope = self._slope(z), self._slope(z, True)
        nx, ny = ((8, 4), (3, 2), (1, 1))[lod]
        seed = self.seed
        q = Part()
        ex = w / 2 + end
        rx = w / 2 - self.hip if self.hip else ex
        noise = .05 if self.roof == 'thatch' else .03

        def bend(pt):
            """Old timber gives way: the ridge hangs through a little and no line stays straight."""
            pt = np.asarray(pt, float).copy()
            if lod == 0:
                pt[2] -= sag * math.cos(pt[0] / ex * np.pi / 2) ** 2
                pt[2] += noise * (fbm(pt[None], 1.6, seed)[0] - .5) * 2
            return pt

        def slope(corner, st, thick):
            """corner(s, t): s along the eaves 0..1, t up the slope 0..1. Upper skin, underside and the edge at the eaves."""
            rows = [[bend(corner(i / nx, j / ny)) for i in range(nx + 1)] for j in range(ny + 1)]
            u0 = np.asarray(corner(0, 0)); along = np.asarray(corner(1, 0)) - u0; along /= np.linalg.norm(along)
            uv = np.array([[((a - u0) @ along, j / ny * np.linalg.norm(np.asarray(corner(.5, 1)) - np.asarray(corner(.5, 0)))) for a in row] for j, row in enumerate(rows)])
            q.grid(rows, st, uv=uv)
            if lod == 2:
                return
            low = [[a - (0, 0, thick) for a in row] for row in rows]
            under = St('bamboo', (.30, .26, .21)) if self.roof == 'thatch' else BEAM.but(tint=BEAM.tint * .45)
            q.grid(low, under, flip=True)
            edge = st.but(tint=st.tint * (.72 if self.roof == 'thatch' else .6), smooth=0)
            ragged = [a + (0, 0, -(g.uniform(.0, .10) if self.roof == 'thatch' and lod == 0 else 0)) for a in low[0]]
            q.grid([ragged, rows[0]], edge)

        zr = z + R
        for s in (-1, 1):
            ye, _, rise, _ = front_slope if s < 0 else back_slope
            def corner(a, t, s=s, ye=s * ye, rise=rise):
                u = a if s < 0 else 1 - a
                x = -ex + 2 * ex * u if not self.hip else (1 - t) * (-ex + 2 * ex * u) + t * (-rx + 2 * rx * u)
                return (x, ye * (1 - t), rise(t))
            slope(corner, st, thick)
            if not self.hip and lod < 2:                     # the edge of the roof over the gable
                for sx in (-1, 1):
                    for j in range(ny):
                        a, b = bend(corner(.5 + s * -sx * .5, j / ny)), bend(corner(.5 + s * -sx * .5, (j + 1) / ny))
                        f = [a - (0, 0, thick), b - (0, 0, thick), b, a]
                        q.add(f if s * sx < 0 else f[::-1], st.but(tint=st.tint * .6, smooth=0) if self.roof != 'tin' else BEAM)
        if self.hip:
            for sx in (-1, 1):
                (yf, _, rf, _), (yb, _, rb, _) = front_slope, back_slope
                def corner(a, t, sx=sx):
                    y0, y1, r0, r1 = (-yf, yb, rf, rb) if sx > 0 else (yb, -yf, rb, rf)
                    return (sx * (ex + (rx - ex) * t), (y0 + (y1 - y0) * a) * (1 - t), r0(t) + (r1(t) - r0(t)) * a)
                slope(corner, st, thick)
        # Ridge.
        cap = {'thatch': (.52, .16, st.but(tint=st.tint * .8)), 'greytile': (.24, .20, st.but(surf='render', tint=srgb('#8f8a80'), moss=.3)), 'tile': (.24, .16, st.but(surf='render', tint=srgb('#a88876'), moss=.2)),
               'fibro': (.36, .05, st), 'tin': (.36, .04, st)}[self.roof]
        wide, high, cs = cap
        m = nx if lod == 0 else 1
        if lod < 2 or self.roof in ('thatch', 'greytile'):
            path = [bend((-rx + 2 * rx * i / m, 0, zr)) + (0, 0, -.03) for i in range(m + 1)]
            if self.roof in ('fibro', 'tin'):
                sec = [(wide / 2, -wide / 2 * k), (0, high), (-wide / 2, -wide / 2 * k)]
                q.sweep(path, sec, cs, closed=False)
            else:
                sec = [(wide / 2, -.10), (wide * .36, high * .7), (0, high), (-wide * .36, high * .7), (-wide / 2, -.10)]
                q.sweep(path, sec, cs.but(smooth=50), closed=False)
                for a, s in ((path[0], -1), (path[-1], 1)):
                    f = [a + (0, -x, y) for x, y in sec]
                    q.poly(f if s < 0 else f[::-1], cs)
            if self.roof == 'greytile' and lod == 0:         # upturned ends
                for s in (-1, 1):
                    a = path[0 if s < 0 else -1]
                    q.sweep([a + (-s * .5, 0, .16), a + (s * .05, 0, .20), a + (s * .28, 0, .34)], [(.07, -.05), (.07, .06), (-.07, .06), (-.07, -.05)], cs, caps=True)
        # Gables.
        if not self.hip:
            gs = WALLS[self.gable or self.wall]
            if self.paint is not None and not self.gable:
                gs = gs.but(tint=self.paint)
            n = (4, 2, 1)[lod]
            for s in (-1, 1):                                # the upper edge follows the underside of the roof
                edge = [(s * w / 2, y, front_slope[3](y) - thick * .8 - .03) for y in np.linspace(-d / 2, 0, n + 1)] + [(s * w / 2, y, back_slope[3](y) - thick * .8 - .03) for y in np.linspace(0, d / 2, n + 1)[1:]]
                f = [(s * w / 2, -d / 2, z)] + [e for e in edge if e[2] > z + .02] + [(s * w / 2, d / 2, z)]
                q.poly(f[::-1] if s > 0 else f, gs)
                if self.gable and lod == 0:
                    q.box((s * (w / 2 + .01), 0, z - .08), (.10, d - .1, .14), BEAM)
        if lod == 0 and self.roof in ('tin', 'fibro', 'greytile', 'tile'):   # rafters show at the eaves
            ye, _, _, at = front_slope
            for x in np.linspace(-ex + .3, ex - .3, max(4, int(2 * ex / 1.3))):
                if not self.hip or abs(x) < rx:
                    low = thick + .06 + self._sink(x, lod)
                    bar(q, (x, -ye + .08, at(ye - .08) - low), (x, -d / 2 + .1, at(d / 2 - .1) - low), .08, BEAM)
        p += q.turn(90) if turned else q

    # ------------------------------------------------------------------------------------------------ front, stilts, dressing

    def _front(self, p, W, D, z0, z1, lod):
        """Posts under the eaves or in front of the gallery, a railing between them."""
        n = self.posts or 4
        front = self.eaves[0]
        y = -D / 2 + .10 if self.gallery else -D / 2 - front * .72
        zt = self._slope(z1)[3](y) - ROOFS[self.roof][1] - self._sink(0, lod) - .04
        xs = np.linspace(-W / 2 + .12, W / 2 - .12, n)
        zb = z0 if self.gallery else z0 * .55
        for x in xs:
            if self.wall == 'render':
                p.box((x, y, zb), (.20, .20, zt - zb), TRIM, skip='TB')
            else:
                p.cyl((x, y, zb), (x, y, zt), .085, .075, n=(8, 4, 3)[lod], st=POST)
                if lod == 0 and not self.stilts:
                    p.frustum((x, y, zb - .02), (.36, .36), (.26, .26), .16, STONE)
        if lod < 2:
            p.box((0, y, zt - .10), (W + .3, .12, .14), BEAM if self.wall != 'render' else TRIM)
        if self.rail:
            for zz in ((.42, .86) if lod < 2 else (.8,)):
                p.box((0, y, z0 + zz), (W, .06, .07), BEAM)
            if lod == 0:
                for x in np.arange(-W / 2 + .3, W / 2 - .1, .34):
                    p.box((x, y, z0 + .10), (.05, .04, .76), BEAM.but(rot=True), skip='TB')

    def _stilts(self, p, W, D, lod, g):
        f = self.floor
        nx, ny = max(3, int(W / 2.3) + 1), 3
        for x in np.linspace(-W / 2 + .1, W / 2 - .1, nx if lod < 2 else 3):
            for y in np.linspace(-D / 2 + .1, D / 2 - .1, ny if lod < 2 else 2):
                p.cyl((x, y, -1.4), (x + g.uniform(-.02, .02), y, f - .12), .12, .105, n=(9, 5, 3)[lod], st=POST)
                if lod == 0:
                    p.frustum((x, y, -.2), (.5, .5), (.34, .34), .32, STONE, skip='B')
        plank = St('plank', (.78, .72, .66), rot=True)
        p.box((0, 0, f - .06), (W + .16, D + .16, .06), plank)
        p.box((0, 0, f - .20), (W + .06, D + .06, .14), BEAM, skip='T')
        # Ladder of planks to the gallery.
        s = {'W': -1, 'E': 1}.get(self.stairs, 0)
        steps = max(3, int(f / .24))
        run = f * .62
        q = Part()
        for sx in (-1, 1):
            bar(q, (sx * .46, -run, 0), (sx * .46, 0, f), .10, BEAM)
        for i in range(steps if lod < 2 else 0):
            t = (i + .7) / (steps + .2)
            q.box((0, -run * (1 - t), f * t - .02), (.90, .24, .045), plank)
        if lod == 2:
            q.add([(-.46, -run, 0), (.46, -run, 0), (.46, 0, f), (-.46, 0, f)], plank)
        if s:                                                # leans on the end of the gallery
            p += q.turn(90 * s).move(s * (W / 2 + .08), -D / 2 + max(self.gallery / 2, .6), 0)
        else:
            p += q.move(0, -D / 2 - .08, 0)

    def _maize(self, p, W, y, z, lod, g):
        """Cobs dry in bundles under the eaves."""
        c = [srgb('#d99a2c'), srgb('#c9812a'), srgb('#e2b04a')]
        for x in np.arange(-W / 2 + .5, W / 2 - .3, .34 if lod == 0 else 1.0):
            if g.random() < .25:
                continue
            l = g.uniform(.45, .75)
            st = St('straw', c[g.integers(3)] * 1.4, smooth=50)
            if lod == 0:
                p.lathe([(.02, z - l), (.075, z - l * .9), (.095, z - l * .5), (.07, z - .06), (.02, z)], 6, st, (x, y + g.uniform(-.08, .08), 0))
            else:
                p.box((x, y, z - l), (.7, .10, l), st, skip='BT')

    def _weather(self, p, lod, z0):
        if lod == 0:                                         # splashed earth at the foot of the walls, dark streaks under the eaves
            walls = ('earth', 'plank', 'render', 'bamboo', 'brick+plaster')
            p.cut(2, [z0 + .35, z0 + .9], lambda f: f.surf in walls and np.ptp(f.p[:, 2]) > 1.2)
            p.wear(lambda q, f: .45 * ramp(z0 + .7, z0, q[:, 2]) if f.surf in walls else .3 * ramp(.5, .85, fbm(q, 1.6, self.seed)))
            for f in p.f:
                if f.surf in walls:
                    f.tint = f.tint * (1 - .28 * ramp(z0 + .55, z0, f.p[:, 2]))[:, None]
        return p
