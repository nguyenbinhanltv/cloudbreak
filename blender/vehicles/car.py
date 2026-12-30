"""Puts the SAO LA together: which parts go on which node."""
import numpy as np
import shape as S
from aero import Aero
from body import Body, Detail
from cabin import Cabin
from front import Front
from interior import Interior
from surf import unit
from tail import Tail
from wheels import Wheels


def mirror(ms):
    """Both halves. Surfaces that cross the centreline get a normal without sideways part there, so no seam shows."""
    ms = [m for m in ms if m is not None and len(m.f)]
    for m in ms:
        seam = (np.abs(m.p[:, 0]) < 1e-5) & (np.abs(m.n[:, 0]) < .6)
        m.n[seam, 0] = 0
        m.n[seam] = unit(m.n[seam])
    return ms + [m.mirrored() for m in ms]


def build(lod):
    q = Detail(lod)
    b = Body(q)
    tail, cab, aero, fr = Tail(b), Cabin(b), Aero(b), Front(b)
    nodes = {}
    body = b.shell() + [cab.horn()] + cab.roof() + cab.louvres() + cab.cover() + cab.vent() + cab.seals()
    body += tail.channel() + tail.slots() + tail.mesh() + tail.diffuser() + [tail.bay()] + aero.skirt() + aero.wells() + aero.intake()
    body += fr.lamp_body() + fr.mouth() + fr.struts() + fr.splitter() + fr.hood_vents() + fr.mirror()
    if 'vent' in b.fp:
        body.append(b.fp['vent'].mesh({'*': None}, 'grille', offset=-.024))
    nodes['Body'] = (mirror(body) + tail.shroud() + mirror(aero.floor()) + tail.plate(), (0, 0, 0))
    nodes['Headlights'] = (mirror(fr.lamp_blades() + fr.lamp_cover()), (0, 0, 0))
    ins = Interior(b)
    if lod == 0:
        nodes['Interior'] = (ins.build() + mirror(ins.frit()), (0, 0, 0))
    nodes['Glass'] = (mirror(cab.glass()), (0, 0, 0))
    tl = [tail.blade('upper'), tail.blade('lower')] + ([tail.rain()] if lod < 2 else [])
    nodes['TailLights'] = (mirror(tl), (0, 0, 0))
    nodes['BrakeLights'] = (mirror([tail.brake()]), (0, 0, 0))
    nodes['Spoiler'] = (mirror(tail.wing() + [tail.wing_light()]), tuple(tail.HINGE))
    e = tail.exhaust_pos()
    nodes['Exhaust_R'] = (tail.exhaust(), tuple(e))
    nodes['Exhaust_L'] = ([m.mirrored() for m in tail.exhaust()], (-e[0], e[1], e[2]))
    wh = Wheels(q)
    for w in 'FR':
        x, y, r, _ = S.WHEELS[w]
        wheel = wh.tyre(w) + wh.rim(w) + wh.disc(w)
        cal = wh.caliper(w)
        for side, sx in (('L', -1), ('R', 1)):
            take = lambda ms: ms if sx > 0 else [m.mirrored() for m in ms]
            nodes[f'Wheel_{w}{side}'] = (take(wheel), (sx * x, y, r))
            nodes[f'Caliper_{w}{side}'] = (take(cal), (sx * x, y, r))
    return nodes, b
