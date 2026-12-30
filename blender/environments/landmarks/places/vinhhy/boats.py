"""
Boats of Vĩnh Hy: four blue fishing boats of 8 to 13 m, the white boat with a glass bottom, black coracles.
  blender/environments/landmarks/build.sh places/vinhhy/boats.py
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from hulls import *  # noqa: E402,F403

book = Book('boats', place='vinhhy')
BLUE = '#2474d2'


def fisher(L, B, draft, side, bow, blue, line, house, lod=0, kind='cabin', no='boat_id', seed=1, net='#2f8f63'):
    """kind: cabin (wheelhouse aft and an awning behind it), hood (half-round tarpaulin), open (engine box only)."""
    p = Part()
    h = Hull(L, B, draft, side, bow, side * .42)
    nt = 13 if lod == 0 else 8 if lod == 1 else 5
    H, LN = St('paint', srgb(blue)), St('paint', srgb(line))
    w = float(h.level(.5, .10))                              # a hand above the water
    bands = [(0, w * .6, REDLEAD), (w * .6, w, REDLEAD), (w, .70, H), (.70, .86, H), (.86, 1, RED_)] if lod == 0 else [(0, w, REDLEAD), (w, .86, H), (.86, 1, RED_)] if lod == 1 else [(0, w, REDLEAD), (w, .84, H), (.84, 1, RED_)]
    shell(p, h, bands, nt)
    big = L > 10
    drop = .50 if big else .36
    inner = St('paint', srgb('#7fb0cf'))
    deck(p, h, 8 if lod == 0 else 5 if lod == 1 else 3, drop, GREYED, inner)
    if lod < 2:
        rail(p, h, nt, .15 if big else .11, .05, TIMBER.but(tint=srgb('#b98a5c')), lod)
        stem(p, h, RED_, .42 if big else .30, .20 if big else .15)
        eyes(p, h, .855, .60, .98 if big else .74, lod)
    if lod == 0:
        strake(p, h, nt, .845, .03, LN)
        strake(p, h, nt, .56, .022, H.but(tint=srgb(blue, .75)))
    if lod < 2:
        number(p, h, no, .73, .70, 1.5 if big else 1.15, .32 if big else .24)
        tyres(p, h, (.24, .42, .60) if big else (.30, .55), .74, lod)
        # Two planks across the bow with the anchor rope made fast on them; the rope goes down into the water ahead.
        zb = float(h.sheer(.90)) + .04
        p.box((0, h.y(.90) + .05, zb - .10), (float(h.half(.90, 1)) * 2 + .1, .22, .12), TIMBER)
        rope(p, (0, h.y(.93), zb + .02), (.25, h.L * .5 + 3.4, -.6), .018, TIMBER.but(tint=srgb('#d9cfae')), .35, 3 if lod == 0 else 1)
    z = float(h.sheer(.3)) - drop
    # ---- superstructure
    if kind == 'cabin':
        y0, y1, wd = h.y(.13), h.y(.36), B * .56
        hs = St('paint', srgb(house))
        ym, d, hh = (y0 + y1) / 2, y1 - y0, 1.95
        p.box((0, ym, z), (wd, d, hh), hs, skip='B')
        rf = St('paint', srgb('#e9e5d8'))
        if lod == 0:
            p.rbox((0, ym + .16, z + hh), (wd + .46, d + .62, .10), rf, .03)
            p.box((0, ym, z + hh * .47), (wd + .04, d + .04, .06), PALE, skip='B')
            p.box((0, ym, z), (wd + .05, d + .05, .14), RED_, skip='TB')
        else:
            p.box((0, ym + .16, z + hh), (wd + .46, d + .62, .10), rf)
        if lod < 2:
            for s in (-1, 1):
                x = s * (wd / 2 + .012)
                q = [(x, ym - s * d * .42, z + hh * .52), (x, ym + s * d * .42, z + hh * .52), (x, ym + s * d * .42, z + hh * .90), (x, ym - s * d * .42, z + hh * .90)]
                picture(p, 'train', 'cab', q, (1.1, 1.1, 1.1), (0, .12, 1, .88))
            picture(p, 'train', 'cab', [(wd * .44, y1 + .012, z + hh * .52), (-wd * .44, y1 + .012, z + hh * .52), (-wd * .44, y1 + .012, z + hh * .90), (wd * .44, y1 + .012, z + hh * .90)], (1.1, 1.1, 1.1), (0, .12, 1, .88))
            picture(p, 'facade', 'door', [(-.36, y0 - .012, z + .1), (.36, y0 - .012, z + .1), (.36, y0 - .012, z + hh * .93), (-.36, y0 - .012, z + hh * .93)], srgb('#9cc4e0'))
        # On the roof: a rack with floats, drums and rolled tarpaulin; behind it an awning over the working deck.
        zr = z + hh + .1
        if lod < 2:
            for x, y, c in ((-.45, .5, '#2f6fc0'), (.15, .55, '#2f6fc0'), (.5, -.2, '#d86a2a')):
                drum(p, x, ym + y, zr, c, 1 if lod else 0, .60, .21)
            p.cyl((-wd * .4, ym - .62, zr + .14), (wd * .4, ym - .55, zr + .16), .14, n=7 if lod == 0 else 4, st=St('cloth', srgb('#5b8fc0'), rot=True), caps='01')
        ya = h.y(.0) - .25
        cl = St('cloth', srgb('#4a8fcf' if seed % 2 else '#e6dfcc'))
        tarp(p, -B * .38, B * .38, ya, y0 - .02, z + hh - .02, cl, .05, 2, .14, lod)
        if lod == 0:
            for s in (-1, 1):
                p.cyl((s * B * .35, ya + .12, float(h.sheer(.03)) - .05), (s * B * .36, ya + .12, z + hh), .026, n=5, st=ZINC)
        # Mast with a boom, stays and squid lamps.
        ms = h.y(.56)
        zs = float(h.sheer(.56)) - drop
        top = zs + L * .40
        p.cyl((0, ms, zs), (0, ms - .10, top), .075, .045, n=6 if lod == 0 else 3, st=TIMBER)
        if lod < 2:
            p.cyl((0, ms, zs + 1.25), (0, h.y(.84), zs + L * .24), .05, .035, n=5 if lod == 0 else 3, st=TIMBER)
            rope(p, (0, ms - .1, top - .05), (0, h.L * .5 + .35, h.sheer(1.0)), .014)
            rope(p, (0, ms - .1, top - .05), (0, y0, zr + .15), .014)
            rope(p, (0, h.y(.84), zs + L * .24), (0, ms - .08, top - .4), .012)
            for s in (-1, 1):
                rope(p, (0, ms - .08, top - .3), (s * h.half(.5, 1), h.y(.50), h.sheer(.5)), .012)
                a, b = (s * B * .33, y0 + .2, zr + .55), (s * B * .33, h.y(.70), zr + .75)
                p.cyl(a, b, .025, n=4 if lod == 0 else 3, st=ZINC)
                p.cyl((s * B * .33, y0 + .4, zr - .05), (s * B * .33, y0 + .4, zr + .57), .02, n=3, st=ZINC)
                p.cyl((s * B * .33, ms, zs), (s * B * .33, ms, zr + .67), .022, n=3, st=ZINC)
                if lod == 0:
                    for k in range(6):
                        t = (k + .5) / 6
                        c = np.array(a) + (np.array(b) - np.array(a)) * t
                        p.lathe([(.02, -.24), (.075, -.17), (.085, -.08), (.03, 0)], 6, St('paint', srgb('#f3f4f0'), smooth=60), c)
    elif kind == 'hood':
        # Half-round tarpaulin over bent bamboo from the stern to the middle.
        n = 9 if lod == 0 else 5
        r = B * .40
        ys = np.linspace(h.y(.10), h.y(.46), 4 if lod == 0 else 2)
        an = np.linspace(0, np.pi, n)
        arch = np.array([[(r * np.cos(a), y, z + .38 + 1.15 * np.sin(a) ** .8 - (.05 if lod == 0 and i % 2 else 0)) for a in an] for i, y in enumerate(ys)])
        st = St('cloth', srgb('#3a78b8'), smooth=60)
        p.grid(arch, st, flip=True)
        p.grid(arch * (.97, 1, 1) - (0, 0, .03), st.but(tint=srgb('#c9a878')), flip=False)
        p.box((0, h.y(.28), z), (r * 1.96, h.y(.46) - h.y(.10), .42), H.but(tint=srgb('#dcd8cc')), skip='BT')
        if lod == 0:
            for y in ys:
                p.sweep([(r * 1.01 * np.cos(a), y, z + .39 + 1.16 * np.sin(a) ** .8) for a in an], [(.02, 0), (.02, .03), (-.02, .03), (-.02, 0)], TIMBER, up=np.array([0, 1., 0]))
    if kind != 'cabin':
        # Engine box amidships, thwarts, short mast.
        p.box((0, h.y(.52 if kind == 'hood' else .30), z), (.78, 1.15, .62), St('paint', srgb('#c9d6da')), skip='B')
        if lod < 2:
            for t in (.62, .74) if kind == 'hood' else (.48, .62, .75):
                p.box((0, h.y(t), h.sheer(t) - .16), (float(h.half(t, .85)) * 2, .24, .05), TIMBER)
            p.cyl((.2, h.y(.66), z), (.2, h.y(.66), z + 2.6), .035, n=5 if lod == 0 else 3, st=TIMBER)
            cloth(p, 'flag_vn', (.2, h.y(.66), z + 2.0), (0, -.78, -.04), (0, 0, .52), 3 if lod == 0 else 1, 1, .11)
            # Tiller and a sculling oar along the side.
            p.cyl((0, h.y(.0) - .2, .75), (0, h.y(.10), z + .7), .035, n=4, st=TIMBER)
            p.cyl((B * .36, h.y(.12), h.sheer(.2) + .10), (B * .33, h.y(.72), h.sheer(.7) + .06), .028, n=4 if lod == 0 else 3, st=TIMBER)
    # ---- gear on deck
    zf = float(h.sheer(.62)) - drop
    heap(p, .05, h.y(.68), zf, B * .27, .62 if big else .42, St('weave', srgb(net) * 3), seed, min(lod, 1))
    if lod < 2:
        heap(p, -B * .2, h.y(.54), zf - .02, B * .17, .40, St('weave', srgb('#c9682f') * 2.4), seed + 4, lod)
        for x, t, c in ((B * .24, .52, '#2f6fc0'), (-B * .26, .44, '#2f6fc0'), (B * .25, .44, '#d86a2a')) if big else ((B * .22, .50, '#2f6fc0'),):
            drum(p, x, h.y(t), h.sheer(t) - drop, c, lod, .78, .25)
        crate(p, .30, h.y(.80), h.sheer(.80) - drop, '#d8412f', 20)
        crate(p, -.34, h.y(.79), h.sheer(.79) - drop, '#e8e4d8', -12)
        if lod == 0:
            crate(p, -.30, h.y(.795), h.sheer(.79) - drop + .30, '#3f8fcf', 8)
            coil(p, .1, h.y(.87), h.sheer(.87) - drop, .26, TIMBER.but(tint=srgb('#d9c79a')))
    if kind == 'cabin' and lod < 2:
        cloth(p, 'flag_vn', (0, ms - .12, top - .75), (0, -1.05, -.06), (0, 0, .70), 4 if lod == 0 else 1, 1, .13)
    return p


def tour(lod=0):
    """The white boat with a pane of glass in its floor: benches, blue canopy, life rings, a ladder at the stern."""
    p = Part()
    h = Hull(11.6, 3.3, .55, .95, .62, .10, .82, .36, .05)
    nt = 12 if lod == 0 else 7 if lod == 1 else 5
    white, blue = St('paint', srgb('#f2f0e8')), St('paint', srgb('#1677b3'))
    w = float(h.level(.5, .10))
    shell(p, h, [(0, w, blue.but(tint=srgb('#164f7c'))), (w, .74, white), (.74, .84, blue), (.84, 1, white)] if lod < 2 else [(0, w, blue), (w, 1, white)], nt)
    deck(p, h, 7 if lod == 0 else 4, .42, St('paint', srgb('#b9c4c6')), white)
    if lod < 2:
        rail(p, h, nt, .13, .045, blue, lod)
        number(p, h, 'boat_id4', .80, .62, 1.3, .26)
    z = float(h.sheer(.4)) - .42
    y0, y1, zt = h.y(.06), h.y(.74), z + 2.18
    cl = St('cloth', srgb('#2a86c8'))
    tarp(p, -1.62, 1.62, y0, y1, zt, cl, .06, 4, .20, lod)
    n = 5 if lod == 0 else 3
    for y in np.linspace(y0 + .08, y1 - .08, n) if lod < 2 else (y0, y1):
        for s in (-1, 1):
            p.cyl((s * 1.42, y, z + .4), (s * 1.50, y, zt + .02), .028 if lod == 0 else .035, n=5 if lod == 0 else 3, st=white)
        if lod == 0:
            p.cyl((-1.52, y, zt - .03), (1.52, y, zt - .03), .022, n=4, st=white)
    if lod < 2:
        for s in (-1, 1):
            p.cyl((s * 1.47, y0 + .08, z + 1.12), (s * 1.47, y1 - .08, z + 1.12), .022, n=4 if lod == 0 else 3, st=white)
            p.box((s * 1.12, (y0 + y1) / 2 + .3, z + .40), (.42, y1 - y0 - 1.4, .06), TIMBER.but(tint=srgb('#c99a62')))     # benches along the sides
            p.box((s * 1.02, (y0 + y1) / 2 + .3, z), (.08, y1 - y0 - 1.4, .40), white, skip='B')
            for y in ((-2.2, .4, 2.0) if lod == 0 else (-.9,)):                                                  # rings on the rail
                q = [(s * 1.52, y + .27 * np.cos(a), z + .92 + .27 * np.sin(a)) for a in np.linspace(0, 2 * np.pi, 9 if lod == 0 else 5)]
                p.sweep(q, [(.045, -.05), (.045, .05), (-.045, .05), (-.045, -.05)], St('paint', srgb('#f0653f')), up=np.array([1., 0, 0]))
        p.box((0, -.6, z), (1.2, 3.0, .50), white, skip='B', top=St('paint', srgb('#1d4a5c')))                 # well with the glass
        p.box((.55, h.y(.12), z), (.62, .5, 1.0), white, skip='B')                                            # helm
        p.box((0, h.y(0) - .28, .55), (.42, .40, .72), St('paint', srgb('#22282e')))                            # outboard
        p.box((0, h.y(0) - .30, -.35), (.14, .24, .9), St('paint', srgb('#22282e')), skip='T')
        cloth(p, 'flag_vn', (0, y0 + .1, zt + .35), (0, -.8, -.05), (0, 0, .52), 3 if lod == 0 else 1, 1, .11)
        p.cyl((0, y0 + .1, zt), (0, y0 + .1, zt + .95), .016, n=3, st=ZINC)
    return p


def coracle(rimcolor, lod=0, load='', r=1.0, inside='#e2c79c'):
    """Woven basket boat, tarred black outside, bright inside; the rim wrapped and painted. load: net, trap, gear."""
    p = Part()
    n = 18 if lod == 0 else 10 if lod == 1 else 7
    out = St('weave', srgb('#3a332d'), smooth=60)
    prof = [(.0, -.20), (.48, -.18), (.80, -.01), (.97, .25), (1.0, .47)]
    if lod: prof = [prof[0], prof[2], prof[4]]
    p.lathe(prof, n, out, uvscale=(1.4, 1.4))
    # The floor inside lies a little higher than the water outside, or the sea would show in it.
    q = Part().lathe([(.0, .07), (.86, .07), (.935, .26), (.965, .47)] if lod == 0 else [(.0, .07), (.88, .07), (.965, .47)], n, St('weave', srgb(inside) * 1.5, smooth=60), uvscale=(1.4, 1.4))
    for f in q.f:
        f.p, f.uv, f.tint, f.mix, f.moss = f.p[::-1], f.uv[::-1], f.tint[::-1], f.mix[::-1], f.moss[::-1]
    p += q
    rim, cane = St('paint', srgb(rimcolor)), St('wood', srgb('#b59b78'))
    p.lathe([(.975, .43), (1.05, .43), (1.06, .53), (.965, .53), (.96, .45)] if lod == 0 else [(1.03, .42), (1.05, .53), (.95, .53)], n, rim)
    if lod < 2:
        p.box((0, .12, .27), (1.80, .22, .04), cane)
        if load != 'man':
            p.cyl((-1.1, .30, .55), (1.45, -.25, .57), .022, n=4 if lod == 0 else 3, st=cane)
            p.box((1.42, -.245, .555), (.5, .17, .03), cane)
    if lod == 0:
        for k in range(8):
            a = k * np.pi / 4 + .2
            p.sweep([(c * .945 * np.cos(a), c * .945 * np.sin(a), z + .04) for c, z in ((.88, .06), (.955, .25), (.985, .46))], [(.018, -.01), (.018, .02), (-.018, .02), (-.018, -.01)], cane)
    if load == 'net':
        heap(p, .05, -.38, .06, .48, .46, St('weave', srgb('#2f8f63') * 3), 3, min(lod, 1))
        if lod < 2: drum(p, -.45, .42, .07, '#2f6fc0', 1, .5, .19)
    if load == 'gear' and lod < 2:
        crate(p, -.2, -.38, .07, '#d8412f', 25)
        crate(p, .36, .46, .07, '#e8e4d8', -40)
        coil(p, .45, -.2, .07, .22, cane, lod)
    return p.size(r)


def figure(p, x, y, z, shirt, trousers, lod, face=0, lean=8, arms='oar'):
    """A fisher who stands in his coracle and sculls: about 1.62 m with his hat."""
    q = Part()
    skin, sh, tr = St('paint', srgb('#8a5a3c'), smooth=60), St('cloth', srgb(shirt), smooth=60), St('cloth', srgb(trousers), smooth=60)
    n = 7 if lod == 0 else 4
    for s in (-1, 1):
        q.cyl((s * .13, .02, 0), (s * .10, .0, .42), .055, .07, n=n, st=skin if lod == 0 else tr)
        q.cyl((s * .10, .0, .38), (s * .085, -.01, .80), .085, .10, n=n, st=tr)
    q.lathe([(.135, .74), (.150, .80), (.125, .95), (.155, 1.12), (.165, 1.24), (.07, 1.32)], n + 2, sh, (0, 0, 0))
    q.cyl((0, .0, 1.28), (0, .02, 1.40), .048, n=n, st=skin)
    q.lathe([(.0, 1.36), (.075, 1.40), (.088, 1.48), (.075, 1.56), (.0, 1.60)], n, skin, (0, .03, 0))
    q.lathe([(.235, 1.505), (.12, 1.60), (.0, 1.68)], 12 if lod == 0 else 6, St('straw', srgb('#e8d6a8'), smooth=60), (0, .03, 0))      # hat
    q.lathe([(.0, 1.655), (.235, 1.50)], 12 if lod == 0 else 6, St('straw', srgb('#a88f62'), smooth=60), (0, .03, 0))
    hands = [(.10, .52, 1.10), (-.06, .56, .96)]
    for s, hd in zip((1, -1), hands):
        sh0, el = np.array([s * .175, .02, 1.22]), np.array([s * .24, .24, 1.0])
        q.cyl(sh0, el, .05, .042, n=max(4, n - 2), st=sh)
        q.cyl(el, hd, .040, .032, n=max(4, n - 2), st=skin)
    q.tilt('x', -lean).turn(face).move(x, y, z)
    p += q


def sculler(lod=0):
    p = coracle('#c23a2a', lod, 'man', 1.0)
    if lod < 2:
        figure(p, 0, -.22, .07, '#d9d4c4' if lod == 0 else '#d9d4c4', '#33475c', lod)
        cane = St('wood', srgb('#b59b78'))
        p.cyl((.02, .26, 1.16), (.10, 1.35, -.10), .022, n=4 if lod == 0 else 3, st=cane)
        p.add([(.0, 1.22, .10), (.2, 1.30, .04), (.22, 1.52, -.32), (.02, 1.46, -.28)], cane)
        p.add([(.02, 1.46, -.29), (.22, 1.52, -.33), (.2, 1.30, .03), (.0, 1.22, .09)], cane)
    else:
        p.cyl((0, -.1, 0), (0, .1, 1.35), .17, .13, n=4, st=St('cloth', srgb('#b8b0a0')))
        p.cyl((0, .1, 1.40), (0, .1, 1.60), .24, .02, n=4, st=St('straw', srgb('#e8d6a8')))
    return p


B = dict(rays=24, reach=1.7, ground=None)
FLEET = {
    'fisher_a': dict(L=12.8, B=3.9, draft=.95, side=1.10, bow=1.55, blue=BLUE, line='#f0ead8', house='#3a8edb', kind='cabin', no='boat_id', seed=1),
    'fisher_b': dict(L=10.6, B=3.3, draft=.80, side=.95, bow=1.30, blue='#2f86d8', line='#f2c94c', house='#e8e6da', kind='cabin', no='boat_id2', seed=2, net='#3a6fa3'),
    'fisher_c': dict(L=9.2, B=2.6, draft=.55, side=.74, bow=1.10, blue='#2167bf', line='#f0ead8', house='', kind='hood', no='boat_id3', seed=3),
    'fisher_d': dict(L=8.2, B=2.35, draft=.48, side=.66, bow=1.0, blue='#3b97de', line='#f0ead8', house='', kind='open', no='boat_id4', seed=6, net='#3fa0a0'),
}
for name, a in FLEET.items():
    book.put(name, *(fisher(lod=i, **a) for i in range(3)), **B)
book.put('tour', tour(), tour(1), tour(2), **B)
for name, *a in (('coracle_a', '#b8362a', 'net', 1.04), ('coracle_b', '#2a6fb8', '', .96), ('coracle_c', '#8d8474', 'gear', 1.0)):
    book.put(name, *(coracle(a[0], i, a[1], a[2]) for i in range(3)), **B)
book.put('sculler', sculler(), sculler(1), sculler(2), **B)
book.save()
