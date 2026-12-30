"""Puts the TRI SAO together: which parts go on which node."""
import numpy as np
import shape as S
from cockpit import Cockpit
from crown import Crown
from hull import Hull, Level
from nose import Nose
from rims import Rims
from stern import Stern
from surf import unit
from under import Under


def mirror(ms):
    """Both halves. Surfaces that cross the centreline get a normal without sideways part there, so no seam shows."""
    ms = [m for m in ms if m is not None and len(m.f)]
    for m in ms:
        seam = (np.abs(m.p[:, 0]) < 1e-5) & (np.abs(m.n[:, 0]) < .6)
        m.n[seam, 0] = 0
        m.n[seam] = unit(m.n[seam])
    return ms + [m.mirrored() for m in ms]


def build(lod):
    q = Level(lod)
    h = Hull(q)
    nose, stern, crown, under, cabin = Nose(h), Stern(h), Crown(h), Under(h), Cockpit(h)
    nodes = {}
    body = h.shell() + h.setting() + h.roof() + crown.well() + crown.slats() + crown.quill() + crown.seal()
    body += nose.lamp_body() + nose.mouth() + nose.gill() + nose.splitter() + nose.mirror()
    body += under.sill() + under.floor() + under.wells()
    body += stern.fascia() + stern.diffuser() + stern.slot() + stern.bezel() + stern.boots() + h.inlay()
    nodes['Body'] = (mirror(body) + stern.plate(), (0, 0, 0))
    nodes['Headlights'] = (mirror(nose.lamp_lights() + nose.lamp_cover()), (0, 0, 0))
    if lod == 0:
        nodes['Interior'] = (cabin.build(), (0, 0, 0))
    nodes['Glass'] = (mirror(h.glass()), (0, 0, 0))
    nodes['TailLights'] = (mirror([stern.edge_light()] + stern.eyes()), (0, 0, 0))
    nodes['BrakeLights'] = (mirror([stern.brake()]), (0, 0, 0))
    # The fins hang on the hinge of the wing node, which the game raises and tilts under braking.
    fins = stern.fins() + [stern.fin_light()]
    nodes['Spoiler'] = (fins + [m.mirrored() for m in fins], S.HINGE)
    e = stern.exhaust_pos()
    nodes['Exhaust_R'] = (stern.exhaust(), tuple(e))
    nodes['Exhaust_L'] = ([m.mirrored() for m in stern.exhaust()], (-e[0], e[1], e[2]))
    wh = Rims(q)
    for w in 'FR':
        x, y, r, _ = S.WHEELS[w]
        wheel, cal = wh.tyre(w) + wh.rim(w) + wh.disc(w), wh.caliper(w)
        for side, sx in (('L', -1), ('R', 1)):
            take = lambda ms: ms if sx > 0 else [m.mirrored() for m in ms]
            nodes[f'Wheel_{w}{side}'] = (take(wheel), (sx * x, y, r))
            nodes[f'Caliper_{w}{side}'] = (take(cal), (sx * x, y, r))
    return nodes, h
