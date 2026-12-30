"""Puts the BO TOT together: which parts go on which node."""
import form as S
from car import mirror
from cockpit import Cockpit
from face import Face
from flank import Flank
from hull import Detail, Hull
from stern import Stern
from wheel import Wheels


def build(lod):
    q = Detail(lod)
    b = Hull(q)
    fa, st, fl, co = Face(b), Stern(b), Flank(b), Cockpit(b)
    nodes = {}
    rain = st.rain()
    if not lod:
        for name, ms in (('shell', b.shell()), ('roof', b.roof()), ('seals', b.seals()), ('socket', fa.socket()), ('eyes', fa.eyes()), ('muzzle', fa.muzzle()), ('cheeks', fa.cheeks()),
                         ('splitter', fa.splitter()), ('scoops', fa.scoops()), ('mirror', fa.mirror()), ('band', st.band()), ('bay', st.bay()), ('gills', st.gills()), ('apron', st.apron()),
                         ('diffuser', st.diffuser()), ('sill', fl.sill()), ('wells', fl.wells()), ('outlet', fl.outlet())):
            print('[check]', name, 2 * sum(len(m.f) for m in ms))
    body = b.shell() + b.roof() + b.seals()
    body += fa.socket() + fa.eyes() + fa.muzzle() + fa.cheeks() + fa.splitter() + fa.scoops() + fa.mirror()
    body += st.band() + st.bay() + st.gills() + st.apron() + st.diffuser() + fl.sill() + fl.wells() + fl.outlet()
    centre = [st.pod] if rain else []
    nodes['Body'] = (mirror(body + fl.floor()) + st.plate() + centre, (0, 0, 0))
    nodes['Headlights'] = (mirror(fa.horn() + fa.slits() + fa.cover()), (0, 0, 0))
    if lod == 0:
        nodes['Interior'] = (co.build() + mirror(co.frit()), (0, 0, 0))
    nodes['Glass'] = (mirror(b.glass()), (0, 0, 0))
    nodes['TailLights'] = (mirror(st.horn()) + rain, (0, 0, 0))
    nodes['BrakeLights'] = (mirror(st.brake()), (0, 0, 0))
    nodes['Spoiler'] = (mirror(st.wing() + st.wing_light()), tuple(st.HINGE))
    e = st.exhaust_pos()
    nodes['Exhaust_R'] = (st.exhaust(), tuple(e))
    nodes['Exhaust_L'] = ([m.mirrored() for m in st.exhaust()], (-e[0], e[1], e[2]))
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
