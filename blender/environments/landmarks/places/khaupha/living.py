"""
Water buffaloes in three poses and two harvesters for the far fields.
  blender/environments/landmarks/build.sh places/khaupha/living.py
Origin on the ground under the middle of the body; the head looks towards -Y.
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
sys.path.insert(0, str(Path(__file__).resolve().parent))
from kit import *  # noqa: E402,F403
from bodies import *  # noqa: E402,F403

book = Book('living', place='khaupha')
HIDE = St('hide', (.56, .64, .76))
PALE = St('hide', (1.35, 1.32, 1.28))
DARKER = St('hide', (.30, .31, .33))
HORN = St('hide', (.80, .74, .66), smooth=70)


def unit(v):
    v = np.asarray(v, float)
    return v / np.linalg.norm(v)


def head(p, shapes, poll, nose, side, lod):
    """Skull, muzzle and jaw as volumes; horns, ears and eyes as faces. `nose` = direction of the muzzle, `side` = to the animal's left."""
    a, l = unit(nose), unit(side)
    up = np.cross(a, l)
    up = up if up[2] > 0 or abs(up[2]) < .2 and a[2] < 0 else -up
    at = lambda f, s=0., u=0.: poll + a * f + l * s + up * u
    shapes += [limb(at(-.02), at(.26), .135, .108, 0, .07), limb(at(.22, 0, .0), at(.46, 0, -.012), .102, .083, 0, .06), blob(at(.50, 0, -.018), (.085, .098, .078), 2, .05), limb(at(.05, 0, -.10), at(.42, 0, -.06), .082, .055, 0, .06),
               limb(at(.03, .075, .06), at(.03, -.075, .06), .062, .062, 0, .06)]
    for s in (-1, 1):
        shapes.append(blob(at(.50, s * .045, .035), (.034, .030, .026), 2, .03))
        shapes.append(blob(at(.13, s * .098, .055), (.05, .032, .035), 0, .04))
        # Horns: out of the sides of the brow, back in one wide crescent, tips in and up.
        n = (9, 5, 3)[lod]
        path = []
        for t in np.linspace(0, 1, n + 1):
            path.append(at(.03 - .50 * t ** 1.15, s * (.095 + .40 * math.sin(min(1.0, t * 1.02) * 2.05) ** 1.0 * (1 - .18 * t)), .06 + .02 * math.sin(t * 3) + .17 * t ** 2.2))
        for i in range(n):
            r = lambda t: .056 * (1 - t) ** .75 + .007
            c = HORN.but(tint=HORN.tint * ((.72 if i % 2 else 1.0) if lod == 0 else .86) * (1 - .35 * i / n))
            p.cyl(path[i], path[i + 1], r(i / n), r((i + 1) / n), n=(7, 4, 3)[lod], st=c, caps='1' if i == n - 1 else '')
        # Ears: a leaf, cupped, hanging a little.
        if lod < 2:
            b, o, w = at(-.01, s * .13, -.01), unit(l * s * 1.0 - up * .28 - a * .22), unit(a * .9 + up * .25)
            m = b + o * .15
            tip = b + o * .29
            cup = np.cross(o, w) * .03
            q = [b - w * .02, m - w * .062 , tip, m + w * .062, b + w * .035]
            for f, st in ((q, DARKER.but(tint=(.75, .66, .60))), (q[::-1], HIDE)):
                p.poly([v + (cup if i in (1, 3) else 0) for i, v in enumerate(f)], st.but(smooth=0))
        if lod == 0:
            e = at(.135, s * .124, .062)
            p.lathe([(.024, -.012), (.022, .008), (.002, .018)], 7, St('paint', (.012, .010, .009), smooth=70), tuple(e))


def finish(lods, turn=-90):
    for q in lods:
        q.turn(turn)
    return lods


def dusty(pts):
    """Mud on the legs and the belly, a lighter ring round the throat, a back bleached by the sun."""
    m = .84 + .36 * fbm(pts, .5, 3)
    low = ramp(.55, .05, pts[:, 2])
    out = m[:, None] * (1 + low[:, None] * np.array([.40, .30, .16])) * (1 + .22 * ramp(1.0, 1.3, pts[:, 2]))[:, None]
    return out


def buffalo(lod, pose):
    p = Part()
    dz = -.44 if pose == 'lie' else 0.
    S = [blob((0, 0, .86 + dz), (.86, .355, .35)), blob((.50, 0, .87 + dz), (.44, .30, .40), 0, .12), blob((-.60, 0, .93 + dz), (.42, .315, .33), 0, .12), blob((-.04, 0, .74 + dz), (.62, .365, .29), 0, .14),
         limb((.52, 0, 1.17 + dz), (-.05, 0, 1.13 + dz), .11, .09, 0, .12), limb((-.05, 0, 1.12 + dz), (-.60, 0, 1.17 + dz), .08, .10, 0, .12), limb((-.60, 0, 1.17 + dz), (-.93, 0, 1.05 + dz), .11, .07, 0, .1)]
    for s in (-1, 1):
        S += [blob((-.40, s * .225, 1.10 + dz), (.13, .075, .075), 0, .10), blob((-.92, s * .13, 1.0 + dz), (.09, .07, .08), 0, .08)]
    legs = []
    if pose == 'lie':
        for s in (-1, 1):
            S += [limb((.46, s * .22, .52), (.40, s * .29, .22), .17, .11, 0, .12), limb((.40, s * .29, .20), (.76, s * .27, .10), .10, .070, 0, .05), limb((.76, s * .27, .085), (.50, s * .20, .06), .058, .05, 1, .04), blob((.45, s * .185, .055), (.075, .055, .045), 2, .03)]
        S += [limb((-.56, .20, .52), (-.18, .38, .20), .23, .13, 0, .14), limb((-.18, .40, .16), (-.56, .47, .08), .10, .062, 0, .05), limb((-.56, .47, .07), (-.26, .50, .06), .052, .048, 1, .04), blob((-.20, .50, .055), (.075, .055, .045), 2, .03)]
        S += [limb((-.56, -.20, .50), (-.24, -.30, .20), .23, .13, 0, .14), limb((-.24, -.31, .14), (-.50, -.30, .07), .09, .06, 0, .05), blob((-.10, -.36, .05), (.075, .055, .045), 2, .03)]
    else:
        step = {'graze': (.10, -.06, .05, -.09), 'stand': (.0, .05, -.04, .06)}[pose]
        for i, s in enumerate((-1, 1)):
            o = step[i]
            S += [limb((.50, s * .185, .92), (.45 + o * .3, s * .215, .62), .175, .115, 0, .12), limb((.45 + o * .3, s * .21, .62), (.50 + o * .7, s * .19, .36), .105, .072, 0, .07), limb((.50 + o * .7, s * .19, .36), (.49 + o, s * .185, .13), .062, .050, 1, .04), blob((.52 + o, s * .185, .055), (.088, .07, .07), 2, .035)]
            o = step[i + 2]
            S += [limb((-.60, s * .185, .92), (-.46 + o * .3, s * .235, .66), .215, .145, 0, .12), limb((-.46 + o * .3, s * .23, .66), (-.76 + o * .7, s * .19, .43), .135, .070, 0, .08), limb((-.76 + o * .7, s * .19, .43), (-.68 + o, s * .185, .13), .062, .050, 1, .04), blob((-.64 + o, s * .185, .055), (.088, .07, .07), 2, .035)]
    if pose == 'graze':
        poll = np.array([1.24, .05, .60])
        S += [limb((.62, 0, 1.0), (.95, .02, .82), .27, .20, 0, .14), limb((.95, .02, .82), poll, .20, .145, 0, .10), limb((.70, 0, .70), (1.08, .03, .60), .10, .08, 0, .12)]
        head(p, S, poll, (.62, .05, -.86), (0, 1, 0), lod)
    elif pose == 'stand':
        poll = np.array([1.24, .10, 1.24])
        S += [limb((.62, 0, 1.0), (.95, .03, 1.10), .28, .21, 0, .14), limb((.95, .03, 1.10), poll, .21, .145, 0, .10), limb((.70, 0, .78), (1.10, .06, 1.02), .11, .08, 0, .12)]
        head(p, S, poll, (.86, .34, -.42), (-.34, .94, 0), lod)
    else:
        poll = np.array([1.16, -.06, .94])
        S += [limb((.60, 0, .58), (.90, -.02, .76), .27, .20, 0, .14), limb((.90, -.02, .76), poll, .20, .14, 0, .10), limb((.70, 0, .38), (1.04, -.04, .70), .12, .08, 0, .12)]
        head(p, S, poll, (.90, -.26, -.36), (.27, .94, 0), lod)
    # The pale chevron across the throat.
    grow(p, S, (2300, 560, 150)[lod], [HIDE, PALE.but(tint=(1.05, 1.02, .98)), DARKER], voxel=.022 if lod == 0 else .03, tint=dusty)
    # Tail with its brush.
    z = 1.04 + dz
    n = (6, 4, 3)[lod]
    pts = [(-.96, 0, z), (-1.03, .01, z - .12), (-1.03, .03, .48 if not dz else .30), (-1.01, .05, .30 if not dz else .10)] if not dz else [(-.96, 0, z), (-1.04, .04, z - .16), (-1.04, .16, .12), (-.96, .30, .05)]
    for i in range(3):
        p.cyl(pts[i], pts[i + 1], (.034, .022, .030)[i], (.022, .017, .006)[i], n=n, st=HIDE if i < 2 else DARKER)
    return p


for pose in ('graze', 'stand', 'lie'):
    book.put(f'buffalo_{pose}', *finish([buffalo(i, pose) for i in range(3)]), rays=32, reach=1.0)


# ------------------------------------------------------------------------------------------------ people, for a hundred metres and more

INDIGO, KHAKI, SKIN, CLOTH, REED = St('cloth', srgb('#27304f') * 1.5), St('cloth', srgb('#6d6a4c') * 1.4), St('render', srgb('#a9775a')), St('cloth', srgb('#8a2f35') * 1.4), St('weave', srgb('#d0b67c'))


def harvester(lod, pose):
    """Bent over the rice with a sickle, or beating a sheaf against the box."""
    p = Part()
    w = (1.0, 1.25, 1.6)[lod]                            # thin limbs keep some width in the distance
    if pose == 'cut':
        hip, chest, neck = np.array([-.05, 0, .84]), np.array([.36, 0, 1.0]), np.array([.46, 0, 1.03])
        S = [limb(hip, chest, .13, .145, 0, .06), limb(neck, neck + (.10, 0, .05), .06, .05, 2, .03), blob(neck + (.16, 0, .06), (.10, .085, .11), 2, .03)]
        feet = ((.12, -.13), (-.16, .14))
        arms = (((.36, -.18, .98), (.46, -.24, .72), (.62, -.10, .50)), ((.36, .18, .98), (.50, .22, .74), (.66, .02, .56)))
    else:
        hip, chest, neck = np.array([0, 0, .88]), np.array([.10, 0, 1.24]), np.array([.13, 0, 1.38])
        S = [limb(hip, chest, .13, .145, 0, .06), limb(neck, neck + (.02, 0, .06), .055, .05, 2, .03), blob(neck + (.04, 0, .14), (.10, .085, .115), 2, .03)]
        feet = ((.16, -.12), (-.20, .13))
        arms = (((.12, -.18, 1.24), (.30, -.24, 1.36), (.42, -.06, 1.56)), ((.12, .18, 1.24), (.32, .22, 1.34), (.44, .05, 1.52)))
    for i, (x, y) in enumerate(feet):
        knee = np.array([(hip[0] + x) / 2 + .07, y * .95, .45])
        S += [limb(hip + (0, y * .6, -.02), knee, .095, .068 * w, 1, .05), limb(knee, (x, y, .10), .066 * w, .045 * w, 1, .03), blob((x + .06, y, .04), (.12, .05, .045), 1, .03)]
    for a, b, c in arms:
        S += [limb(a, b, .058 * w, .046 * w, 0, .04), limb(b, c, .044 * w, .034 * w, 0, .03), blob(c, (.045, .04, .045), 2, .02)]
    grow(p, S, (620, 220, 74)[lod], [INDIGO if pose == 'cut' else KHAKI, St('cloth', srgb('#1c1d22') * 1.6), SKIN], voxel=.02)
    h = neck + ((.17, 0, .13) if pose == 'cut' else (.04, 0, .20))
    n = (12, 8, 5)[lod]
    q = Part().lathe([(.225, -.03), (.02, .115)], n, REED, (0, 0, 0)); q.lathe([(.02, .10), (.225, -.035)], n, REED.but(tint=REED.tint * .4))
    p += q.tilt('y', 52 if pose == 'cut' else 6).move(*h)
    if pose == 'beat':                                   # the sheaf over the shoulder
        c = np.array(arms[0][2]) + (-.02, .06, .02)
        d = unit((.32, 0, .9))
        p.cyl(c - d * .18, c + d * .12, .05, .04, n=(6, 4, 3)[lod], st=St('straw', srgb('#d6c07c') * 1.5)); p.cyl(c + d * .12, c + d * .52, .045, .13, n=(6, 4, 3)[lod], st=St('straw', srgb('#d0a24e') * 1.5), caps='1')
    elif lod < 2:
        p.cyl((.66, .02, .56), (.60, .06, .30), .05, .10, n=(6, 4)[lod], st=St('straw', srgb('#d0a24e') * 1.5), caps='1')
    return p


book.put('harvester_cut', *finish([harvester(i, 'cut') for i in range(3)]), rays=24, reach=.7)
book.put('harvester_beat', *finish([harvester(i, 'beat') for i in range(3)]), rays=24, reach=.7)
book.save()
