"""
The passenger train: a box-shaped diesel and four kinds of carriage in deep blue, warm white and vermilion.
  tools/heavy.sh blender -b -t 3 --factory-startup --python blender/environments/landmarks/train.py
Nose along +Y (glTF -Z), z = 0 on top of the rails, origin in the middle of the vehicle. The livery is our own.
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from kit import *  # noqa: E402,F403

book = Book('train')
BLUE, WHITE, RED = St('paint', '#1f4486'), St('paint', '#ece8dd'), St('paint', '#c53220')
DARK, SOOT = St('paint', '#2a2c2e'), St('steel', (.10, .095, .09))
W = 1.42


def side(p, s, x, y0, y1, z0, z1, st, x1=None, uv=None):
    """Upright strip on the right (s = 1) or left flank; y runs along the train."""
    x1 = x if x1 is None else x1
    q = [(s * x, y0, z0), (s * x, y1, z0), (s * x1, y1, z1), (s * x1, y0, z1)]
    p.add(q if s > 0 else q[::-1], st)


def pane(p, s, x, yc, w, z0, z1, name, tint=(1, 1, 1), crop=(0, 0, 1, 1)):
    q = [(s * x, yc - s * w / 2, z0), (s * x, yc + s * w / 2, z0), (s * x, yc + s * w / 2, z1), (s * x, yc - s * w / 2, z1)]
    picture(p, 'train', name, q, tint, crop)


def bogie(p, y, lod, ln=3.0):
    w = 1.12
    for s in (-1, 1):
        pane(p, s, w, y, ln, .02, .98, 'bogie', (1.5, 1.45, 1.4))
        if lod == 0:
            pane(p, -s, w - .22, y, ln, .02, .98, 'bogie', (.35, .33, .3))
    if lod == 0:
        for s in (-1, 1):                                  # ends and wheels as discs
            p.add([(s * -w, y + s * ln / 2, .3), (s * w, y + s * ln / 2, .3), (s * w, y + s * ln / 2, .8), (s * -w, y + s * ln / 2, .8)][::-1], SOOT)
            for o in (-.9, .9):
                p.cyl((s * .56, y + o, .43), (s * .68, y + o, .43), .43, n=12, st=St('steel', (.3, .25, .21)), caps='01')


def roof(p, prof, y0, y1, st, ribs=0):
    """prof: (x, z) from the right edge over the top to the left edge."""
    for (xa, za), (xb, zb) in zip(prof[:-1], prof[1:]):
        p.add([(xa, y0, za), (xa, y1, za), (xb, y1, zb), (xb, y0, zb)], st.but(smooth=40))
    for k in range(ribs):
        y = y0 + (k + .5) * (y1 - y0) / ribs
        for (xa, za), (xb, zb) in zip(prof[:-1], prof[1:]):
            e = .035
            p.add([(xa, y - .03, za + e), (xa, y + .03, za + e), (xb, y + .03, zb + e), (xb, y - .03, zb + e)], st.but(tint=st.tint * .8))


def arc_roof(n, z0=3.12, z1=3.72, w=W):
    a = np.linspace(0, np.pi, n + 1)
    return [(w * np.cos(q) if abs(np.cos(q)) < .999 else w * np.sign(np.cos(q)), z0 + (z1 - z0) * np.sin(q) ** .62) for q in a]


def coach(kind, roof_tint, lod=0):
    p = Part()
    ln = 19.6
    h = ln / 2
    top = arc_roof(8 if lod == 0 else 4)
    for s in (-1, 1):
        side(p, s, W - .07, -h, h, .98, 1.12, BLUE.but(tint=BLUE.tint * .7), W)
        side(p, s, W, -h, h, 1.12, 1.76, BLUE)
        side(p, s, W + .008, -h, h, 1.76, 1.88, RED)
        side(p, s, W, -h, h, 2.94, 3.12, BLUE)
        # Window band: doors at the ends, windows between, plain panels in the gaps.
        doors = [] if kind == 'van' else [-h + .62, h - .62]
        names = {'seat': ['win1', 'win3', 'win1', 'win3', 'win1', 'win1', 'win3', 'win1', 'win3', 'win1'],
                 'sleeper': ['win2', 'win4', 'win2', 'win2', 'win4', 'win2', 'win4', 'win2', 'win4'],
                 'diner': ['win1', 'win1', 'win1', 'win3', 'win1', 'plain', 'grille', 'plain', 'win4'],
                 'van': ['win4', 'plain', 'grille', 'grille', 'plain', 'grille', 'plain', 'win2']}[kind]
        lo, hi = (-h + 1.25, h - 1.25) if doors else (-h + .2, h - .2)
        pitch = (hi - lo) / len(names)
        ww = min(1.28, pitch - .1)
        y = -h
        for i, nm in enumerate(names):
            c = lo + (i + .5) * pitch
            if nm == 'plain': continue
            a = c - ww / 2
            if i == 0 or a - y > .01:
                pass
            if lod < 1 or i % 2 == 0 or kind != 'seat':
                pane(p, s, W + .006, c, ww, 1.90, 2.92, nm, (1, .98, .93), (.02, .06, .98, .94))
        side(p, s, W, -h, h, 1.88, 2.94, WHITE)
        for d in doors:
            pane(p, s, W + .012, d, .92, 1.0, 2.96, 'door', (.95, .92, .86), (.10, .0, .90, 1))
        if lod == 0:
            pane(p, s, W - .16, 0, 7.6, .34, 1.0, 'under', (1.6, 1.5, 1.4))
            side(p, s, W + .03, -h, h, 3.10, 3.15, St('steel', (.5, .5, .5)))
    roof(p, top, -h, h, St('paint', roof_tint, moss=.0), 9 if lod == 0 else 0)
    # Ends with the bellows of the gangway.
    for s in (-1, 1):
        out = [(-W, .98), (W, .98), (W, 3.12)] + top[1:-1] + [(-W, 3.12)]
        q = [(x, s * h, z) for x, z in out]
        p.poly(q if s < 0 else q[::-1], BLUE.but(tint=BLUE.tint * .75))
        p.box((0, s * (h + .14), 1.0), (.98, .30, 2.15), DARK, skip='S' if s > 0 else 'N')
        if lod == 0:
            q = [(-.42, s * (h + .30), 1.05), (.42, s * (h + .30), 1.05), (.42, s * (h + .30), 3.05), (-.42, s * (h + .30), 3.05)]
            picture(p, 'train', 'gangway', q if s < 0 else [q[1], q[0], q[3], q[2]])
            for x in (-1.05, 1.05):
                q = [(x - .10, s * (h + .012), 1.3), (x + .10, s * (h + .012), 1.3), (x + .10, s * (h + .012), 1.5), (x - .10, s * (h + .012), 1.5)]
                picture(p, 'train', 'tail', q if s < 0 else [q[1], q[0], q[3], q[2]])
            p.box((0, s * (h + .30), .78), (.24, .34, .26), SOOT)
    p.box((0, 0, .72), (2.3, ln - .6, .28), SOOT, skip='T')
    for y in (-6.9, 6.9):
        bogie(p, y, lod)
    # Corners for the baked shade, so that it stays near the ends of the long panels.
    p.cut(1, [-h + .5, -5, 0, 5, h - .5] if lod == 0 else [-h + .5, h - .5], keep=lambda f: f.surf == 'paint')
    if lod == 0:                                           # vents along the ridge
        for y in np.linspace(-7.5, 7.5, 4 if kind != 'diner' else 6):
            p.rbox((0, y, 3.68), (.62, .95, .17), St('paint', roof_tint * .8), r=.05, skip='B')
        if kind == 'diner':
            p.rbox((.55, -3.2, 3.5), (.75, 2.2, .34), St('steel', (.8, .8, .78)), r=.05, skip='B')
    return p


def loco(lod=0):
    p = Part()
    # Side view of one end: (y, z) from the lower front edge to the roof.
    nose = [(8.05, .98), (8.30, 1.35), (8.30, 1.95), (8.12, 2.28), (7.62, 3.22), (7.05, 3.62)]
    w = 1.42
    zr = 3.72
    for e in (1, -1):
        for i in range(5):
            (ya, za), (yb, zb) = nose[i], nose[i + 1]
            wa, wb = [w - .16, w - .10, w - .10, w - .10, w - .16, w - .30][i:i + 2]
            st = [RED, WHITE, WHITE, None, WHITE][i]
            q = [(-e * -wa, e * ya, za), (-e * wa, e * ya, za), (-e * wb, e * yb, zb), (-e * -wb, e * yb, zb)]
            if st is None:
                p.add(q, BLUE.but(tint=BLUE.tint * .5))
                m = [(-e * -(wa - .10), e * (ya + .012), za + .10), (-e * (wa - .10), e * (ya + .012), za + .10), (-e * (wb - .06), e * (yb + .012), zb - .08), (-e * -(wb - .06), e * (yb + .012), zb - .08)]
                picture(p, 'train', 'cab', m, (1.1, 1.1, 1.1), (.05, .14, .95, .86))
            else:
                p.add(q, st)
            # The cheeks back to the flank.
            for s in (-1, 1):
                q = [(s * wa, e * ya, za), (s * w, e * (min(ya, 7.6) - .1), za), (s * w, e * (min(yb, 7.6) - .1), zb), (s * wb, e * yb, zb)]
                p.add(q if s * e < 0 else q[::-1], (RED if i == 0 else BLUE if i > 2 else WHITE).but(smooth=30))
        # Lamps low on the nose, one large lamp and horns on the brow.
        for s in (-1, 1):
            q = [(-e * (s * .92 - .17), e * 8.312, 1.50), (-e * (s * .92 + .17), e * 8.312, 1.50), (-e * (s * .92 + .17), e * 8.312, 1.84), (-e * (s * .92 - .17), e * 8.312, 1.84)]
            picture(p, 'train', 'lamp', q)
            if lod == 0:
                q = [(-e * (s * .56 - .1), e * 8.312, 1.56), (-e * (s * .56 + .1), e * 8.312, 1.56), (-e * (s * .56 + .1), e * 8.312, 1.76), (-e * (s * .56 - .1), e * 8.312, 1.76)]
                picture(p, 'train', 'tail', q)
        p.box((0, e * 7.18, 3.58), (.5, .34, .42), BLUE)
        q = [(-e * -.2, e * 7.36, 3.62), (-e * .2, e * 7.36, 3.62), (-e * .2, e * 7.36, 3.98), (-e * -.2, e * 7.36, 3.98)]
        picture(p, 'train', 'lamp', q)
        p.box((0, e * 8.22, .62), (2.5, .24, .40), RED)                                # buffer beam
        p.add([(e * -1.25, e * 8.36, .22), (e * 1.25, e * 8.36, .22), (e * 1.25, e * 8.32, .62), (e * -1.25, e * 8.32, .62)][:: -1], St('paint', '#c9a227'))
        if lod == 0:
            p.box((0, e * 8.42, .72), (.26, .26, .26), SOOT)
            for x in (-.75, .75):
                p.cyl((x, e * 6.6, 3.86), (x, e * 7.05, 3.90), .05, .10, n=8, st=St('steel', (.9, .85, .6)), caps='1')
    l = 7.5
    for s in (-1, 1):
        side(p, s, w - .05, -l, l, .98, 1.12, DARK, w)
        side(p, s, w, -l, l, 1.12, 3.40, BLUE)
        side(p, s, w, -l, l, 3.40, 3.62, BLUE.but(tint=BLUE.tint * .85), w - .12)
        # Livery: white waist line over a broad red band that sweeps up behind each cab.
        for z0, z1, st, o in ((1.30, 1.72, RED, .010), (1.72, 1.82, WHITE, .012)):
            q = [(-l, z0), (l, z0), (l, z1), (-l, z1)]
            q = [(s * (w + o), a, b) for a, b in q]
            p.add(q if s > 0 else q[::-1], st)
        for e in (-1, 1):
            for sh, wd, st in ((0, .62, RED), (.66, .12, WHITE)):
                a = [(e * (5.55 - sh), 1.75), (e * (5.55 - sh - wd), 1.75), (e * (4.35 - sh - wd), 3.40), (e * (4.35 - sh), 3.40)]
                q = [(s * (w + .014), y, z) for y, z in a]
                p.add(q if s * e < 0 else q[::-1], st)
            pane(p, s, w + .016, e * 6.95, .74, 1.15, 3.12, 'door', (.55, .62, .85), (.12, 0, .88, 1))
            pane(p, s, w + .018, e * 6.12, .72, 2.2, 3.0, 'cab', (1.1, 1.1, 1.1), (.06, .14, .94, .86))
        for y in (-2.9, -1.45, 0, 1.45, 2.9) if lod == 0 else (-2.2, 0, 2.2):
            pane(p, s, w + .016, y, 1.28 if lod == 0 else 2.0, 2.12, 3.22, 'grille', (.42, .47, .62))
        if lod == 0:


            printed(p, 'loco_id', [(s * (w + .02), -s * .62, 1.36), (s * (w + .02), s * .62, 1.36), (s * (w + .02), s * .62, 1.70), (s * (w + .02), -s * .62, 1.70)])
            p.cyl((s * 1.38, -7.55, 1.2), (s * 1.38, -7.55, 3.0), .02, n=4, st=St('steel'))
            p.cyl((s * 1.38, 7.55, 1.2), (s * 1.38, 7.55, 3.0), .02, n=4, st=St('steel'))
    r = St('paint', '#5b6066')
    p.add([(w - .12, -l - .1, 3.62), (w - .12, l + .1, 3.62), (.75, l + .1, zr), (.75, -l - .1, zr)], r)
    p.add([(-.75, -l - .1, zr), (-.75, l + .1, zr), (-w + .12, l + .1, 3.62), (-w + .12, -l - .1, 3.62)], r)
    p.add([(.75, -l - .1, zr), (.75, l + .1, zr), (-.75, l + .1, zr), (-.75, -l - .1, zr)], r)
    for y in (-3.7, -2.0):
        p.cyl((0, y, zr), (0, y, zr + .20), .68, n=16 if lod == 0 else 8, st=DARK)
        picture(p, 'train', 'fan', [(-.47, y - .47, zr + .205), (.47, y - .47, zr + .205), (.47, y + .47, zr + .205), (-.47, y + .47, zr + .205)], (1, 1, 1), (.17, .17, .83, .83))
    p.box((0, 1.1, zr), (.8, 1.9, .22), St('paint', '#3b3633'), skip='B')
    p.box((0, 4.3, zr), (1.1, 2.0, .14), r, skip='B')
    p.box((0, 0, .74), (2.4, 15.6, .26), SOOT, skip='T')
    p.rbox((0, 0, .25), (2.3, 4.2, .72), DARK, r=.12)
    p.cut(1, [-l + .4, -3, 3, l - .4], keep=lambda f: f.surf == 'paint')
    for y in (-5.2, 5.2):
        bogie(p, y, lod, 3.7)
    return p


book.put('loco', loco(), loco(1), rays=30, reach=1.6)
GREY, TAN, RUST, PALE = srgb('#9d9c97'), srgb('#9b8c74'), srgb('#8b6249'), srgb('#c0beb6')
for name, kind, r in (('coach_a', 'seat', GREY), ('coach_b', 'sleeper', TAN), ('coach_c', 'seat', RUST), ('coach_d', 'sleeper', PALE), ('coach_e', 'diner', GREY), ('coach_f', 'van', RUST)):
    book.put(name, coach(kind, r), coach(kind, r, 1), rays=26, reach=1.4)
book.save()
