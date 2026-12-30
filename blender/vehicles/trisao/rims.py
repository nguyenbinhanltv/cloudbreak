"""
Wheels of the TRI SAO: smooth, slightly twisted discs with ten narrow drop-shaped slots, made to let the air pass.
Tyres, brakes and local axes are those of the shared toolkit. The plates between the slots are what a fast wheel blurs.
"""
import numpy as np
import shape as S
from solid import lathe, ribbon
from surf import Mesh, smooth, unit
from wheels import HUB, RIM, Wheels

SLOTS = 10


class Rims(Wheels):
    def rim(self, w):
        _, _, r, width = S.WHEELS[w]
        q, h, R, hub = self.q, width / 2, RIM[w], HUB[w]
        n = q.pick(60, 25, 12)
        lip = [(h - .022, R + .005), (h - .0085, R + .005), (h - .0050, R + .0018), (h - .0050, R - .0022), (h - .0080, R - .0052), (h - .017, R - .0066),
               (h - .030, R - .0150), (h * .30, R - .0210), (-h * .55, R - .0240), (-h + .020, R - .0120), (-h + .012, R + .002)]
        if q.lod:
            lip = [lip[i] for i in ((1, 3, 5, 8, 10) if q.lod == 1 else (1, 5, 10))]
        m = lathe(lip, n, 'rim', sharp=(1, 4) if q.lod == 0 else ())
        inner = np.hypot(m.p[:, 1], m.p[:, 2]) < R - .01
        m = m if (m.n * m.p)[inner][:, 1:].sum() < 0 else m.flipped()
        out = [m]
        r0, r1 = .046, R - .0062
        dish = lambda rho: hub + (h - .0155 - hub) * smooth(.02, 1.0, (rho - r0) / (r1 - r0)) ** .8 - .004 * np.sin(np.pi * np.clip((rho - r0) / (r1 - r0), 0, 1))
        if q.lod == 2:
            th = np.linspace(0, 2 * np.pi, 20, endpoint=False)
            p = [[hub + .004, 0, 0]] + [[h - .017, r1 * np.cos(a), r1 * np.sin(a)] for a in th]
            nn = [[1., 0, 0]] + [list(unit(np.array([1., -.25 * np.cos(a), -.25 * np.sin(a)]))) for a in th]
            return out + [Mesh(p, nn, [[0, i + 1, (i + 1) % 20 + 1] for i in range(20)], np.array(p)[:, 1:], 'rim')]
        # Half the width of a slot over the radius: a needle inside, a round end outside.
        s0, s1 = R * .335, R * .905
        k = q.pick(11, 6, 0)
        t = np.linspace(0, 1, k)
        rho = s0 + (s1 - s0) * (1 - (1 - t) ** 1.35)
        x = (rho - s0) / (s1 - s0)
        slot = .0128 * (R / .272) * np.sqrt(np.clip(1 - np.clip((x - .80) / .20, 0, 1) ** 2, 0, 1)) * (.16 + .84 * smooth(0, .86, x)) * np.clip(x / .02, 0, 1)
        rho = np.concatenate([[r0, (r0 + s0) / 2], rho, [r1]])
        slot = np.concatenate([[0, 0], slot, [0]])
        half = np.pi / SLOTS
        m5 = q.pick(5, 3, 0)
        f = np.linspace(-1, 1, m5)
        ch = q.pick(.0024, 0, 0)
        for i in range(SLOTS):
            # The first slot stands upright, so that each of the five sectors of the game is symmetrical.
            mid = np.pi / 2 + 2 * half * i + half
            twist = .0062 * smooth(0, .25, (rho - r0) / (r1 - r0)) * (1 - smooth(.86, 1, (rho - r0) / (r1 - r0)))
            edge = half - np.arcsin(np.clip((slot + ch * (slot > 1e-5)) / rho, 0, 1))
            ang = mid + edge[:, None] * f
            depth = dish(rho)[:, None] + twist[:, None] * (f - .35 * (1 - f * f)) - .0016 * np.abs(f) ** 6 * (slot > 1e-5)[:, None]
            g = np.stack([depth, rho[:, None] * np.cos(ang), rho[:, None] * np.sin(ang)], 2)
            plate = ribbon([g[:, j] for j in range(m5)], 'rim')
            plate = plate if plate.n[:, 0].sum() > 0 else plate.flipped()
            plate.spoke = True
            out.append(plate)
            on = slot > 1e-5
            on = on | np.roll(on, 1) | np.roll(on, -1)
            on[0] = on[-1] = False
            for side, j in ((-1, 0), (1, -1)):
                true = half - np.arcsin(np.clip(slot / rho, 0, 1))
                a2 = mid + side * true
                p0 = g[:, j][on]
                p1 = np.stack([depth[:, j] - ch * .8, rho * np.cos(a2), rho * np.sin(a2)], 1)[on]
                p2 = p1 - [.016 if q.lod == 0 else .012, 0, 0]
                toward = np.array([0, -np.sin(mid), np.cos(mid)]) * side
                strips = [(p0, p1, 'metal'), (p1, p2, 'rim')] if q.lod == 0 else [(p1, p2, 'rim')]
                for a, b, mat in strips:
                    b_ = ribbon([a, b], mat)
                    b_ = b_ if (b_.n * (toward + [.4, 0, 0])).sum() > 0 else b_.flipped()
                    b_.spoke = True
                    out.append(b_)
        # Machined ring at the foot of the lip, hub, centre lock
        if q.lod == 0:
            ring = lathe([(h - .0165, R - .0105), (h - .0145, R - .0098), (h - .0140, R - .0078), (h - .0160, R - .0066)], n, 'metal')
            out.append(ring if ring.n[:, 0].sum() > 0 else ring.flipped())
        hubp = [(hub - .030, .060), (hub - .004, .060), (hub + .004, .054), (hub + .006, .044), (hub + .005, .028)]
        m = lathe(hubp, q.pick(30, 10, 0), 'rim', sharp=(1, 2) if q.lod == 0 else ())
        out.append(m if m.n[:, 0].sum() > 0 else m.flipped())
        nut = [(hub + .004, .0290), (hub + .015, .0270), (hub + .0185, .0235), (hub + .0185, .0170), (hub + .0135, .0150), (hub + .0135, .0001)]
        m = lathe(nut, q.pick(20, 10, 0), 'metal', sharp=(2, 3, 4) if q.lod == 0 else ())
        out.append(m if m.n[:, 0].sum() > 0 else m.flipped())
        return out
