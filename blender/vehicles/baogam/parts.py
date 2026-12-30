"""Puts BÁO GẤM together: which parts go on which node."""
import shape as S
from car import mirror
from cockpit import Cockpit
from nose import Nose
from panels import Body, Detail
from rims import Rims
from rump import Rump
from under import Under


def build(lod):
    q = Detail(lod)
    b = Body(q)
    nose, rump, under, cab, wh = Nose(b), Rump(b), Under(b), Cockpit(b), Rims(q)
    nodes = {}
    body = b.shell() + b.cabin() + cab.seals()
    body += nose.lamp_body() + nose.mouth() + nose.splitter() + nose.mirror() + nose.vent()
    body += rump.bumper() + rump.mask() + rump.lamp_bowl() + rump.under() + rump.bay()
    body += under.skirt() + under.wells()
    nodes['Body'] = (mirror(body) + cab.wipers() + mirror(under.floor()) + rump.number(), (0, 0, 0))
    nodes['Headlights'] = (mirror(nose.lamp_lights() + nose.lamp_cover()), (0, 0, 0))
    if lod == 0:
        nodes['Interior'] = (cab.build() + mirror(cab.cage()), (0, 0, 0))
    nodes['Glass'] = (mirror(b.glass()), (0, 0, 0))
    nodes['TailLights'] = (mirror(rump.lamp_lights() + ([rump.fog()] if lod < 2 else [])), (0, 0, 0))
    nodes['BrakeLights'] = (mirror([rump.brake()]), (0, 0, 0))
    nodes['Spoiler'] = (mirror(rump.blade() + [rump.blade_light()]), tuple(rump.HINGE))
    e = rump.exhaust_pos()
    nodes['Exhaust_R'] = (rump.exhaust(), tuple(e))
    nodes['Exhaust_L'] = ([m.mirrored() for m in rump.exhaust()], (-e[0], e[1], e[2]))
    for w in 'FR':
        x, y, r, _ = S.WHEELS[w]
        wheel, cal = wh.tyre(w) + wh.rim(w) + wh.disc(w), wh.caliper(w)
        for side, sx in (('L', -1), ('R', 1)):
            take = lambda ms: ms if sx > 0 else [m.mirrored() for m in ms]
            nodes[f'Wheel_{w}{side}'] = (take(wheel), (sx * x, y, r))
            nodes[f'Caliper_{w}{side}'] = (take(cal), (sx * x, y, r))
    return nodes, b
