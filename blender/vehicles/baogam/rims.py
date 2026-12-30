"""Wheels: five claws, each a broad grooved stem that forks into two arms and meets its neighbours evenly round the rim."""
import numpy as np
import shape as S
import wheels
from solid import face, lathe, ribbon, sweep
from surf import Mesh, smooth

wheels.RIM.update(F=.259, R=.259)
HUB = {'F': .046, 'R': .034}


class Rims(wheels.Wheels):
    def rim(self, w):
        _, _, r, width = S.WHEELS[w]
        q, h, R, hub = self.q, width / 2, wheels.RIM[w], HUB[w]
        n = q.pick(60, 25, 12)
        lip = [(h - .022, R + .005), (h - .0085, R + .005), (h - .0050, R + .0018), (h - .0050, R - .0022), (h - .0085, R - .0060), (h - .021, R - .0075),
               (h - .030, R - .0150), (h * .30, R - .0200), (-h * .55, R - .0220), (-h + .020, R - .0120), (-h + .012, R + .002)]
        if q.lod:
            lip = [lip[i] for i in ((1, 3, 6, 8, 10) if q.lod == 1 else (1, 6, 10))]
        m = lathe(lip, n, 'rim', sharp=(1, 4, 6) if q.lod == 0 else ())
        inner = np.hypot(m.p[:, 1], m.p[:, 2]) < R - .01
        out = [m if (m.n * m.p)[inner][:, 1:].sum() < 0 else m.flipped()]
        if q.lod == 2:
            th = np.linspace(0, 2 * np.pi, 20, endpoint=False) + np.pi / 2
            rad = np.where(np.arange(20) % 4 == 0, .10, np.where(np.arange(20) % 2 == 0, .075, R - .01))
            star = np.array([[h - .034 if k % 2 else hub, a * np.cos(b), a * np.sin(b)] for k, (a, b) in enumerate(zip(rad, th))])
            p = np.vstack([[[hub + .01, 0, 0]], star])
            f = [[0, i + 1, (i + 1) % 20 + 1] for i in range(20)]
            return out + [Mesh(p, np.tile([1.0, 0, 0], (21, 1)), f, p[:, 1:], 'rim')]
        k = q.pick(12, 5, 0)
        r0, r1, fork = .044, R - .010, .108
        rho = np.concatenate([np.linspace(r0, fork, q.pick(4, 2, 0), endpoint=False), np.linspace(fork, r1, k - q.pick(4, 2, 0))])
        t = (rho - r0) / (r1 - r0)
        g = np.clip((rho - fork) / (r1 - fork), 0, 1)
        # Middle of an arm beside the axis of its claw, and half its width
        arm = rho * np.sin(np.radians(18.0) * g ** .92)
        half = np.interp(t, [0, .3, .7, 1], [.0115, .0112, .0102, .0175])
        lo = np.maximum(arm - half, 0)
        hi = np.where(rho <= fork, np.interp(rho, [r0, fork], [.0235, .0222]), np.maximum(arm + half, .0222 * (1 - g) ** 2))
        axial = hub + (h - .022 - hub) * (.06 * t + .94 * t ** 2.3) - .007 * np.sin(np.pi * t)
        depth = np.interp(t, [0, .3, .7, 1], [.038, .032, .024, .016])
        ch = .0032
        for claw in range(5):
            a = 2 * np.pi * claw / 5 + np.pi / 2
            er, et = np.array([0, np.cos(a), np.sin(a)]), np.array([0, -np.sin(a), np.cos(a)])
            for s in (-1, 1):
                mid, wide = (lo + hi) / 2, (hi - lo) / 2
                c = rho[:, None] * er + (s * mid)[:, None] * et + axial[:, None] * np.array([1.0, 0, 0])
                sec = lambda u, d: c + (wide * u)[:, None] * et + np.stack([d, 0 * d, 0 * d], 1)
                z = np.zeros(k)
                e = 1 - ch / wide
                rows = [sec(-.86, -depth), sec(-1, z - ch), sec(-e, z), sec(e, z), sec(1, z - ch), sec(.86, -depth)]
                if q.lod:
                    rows = [rows[i] for i in (0, 2, 3, 5)]
                b = sweep(np.stack(rows, 1), 'rim', sharp=range(len(rows)), caps=(False, False))
                a0, b0, c0 = (b.p[b.f[:, i]] for i in range(3))
                ctr = c.mean(0) - np.array([.01, 0, 0])
                b = b if ((a0 - ctr) * np.cross(b0 - a0, c0 - a0)).sum() > 0 else b.flipped()
                b.spoke = True
                out.append(b)
                if q.lod == 0:
                    # Turned faces: bright on the outside of the fork, dark in the grooves
                    up = np.array([.0003, 0, 0])
                    strip = face(ribbon([sec(-e, z) + up, sec(e, z) + up], 'metal'), (1, 0, 0))
                    strip.spoke = True
                    out.append(strip)
        hubp = [(hub - .050, .054), (hub - .012, .056), (hub - .001, .050), (hub + .003, .041), (hub + .003, .028)]
        m = lathe(hubp, q.pick(30, 10, 0), 'rim', sharp=(1, 3) if q.lod == 0 else ())
        out.append(m if m.n[:, 0].sum() > 0 else m.flipped())
        nut = [(hub + .003, .0275), (hub + .013, .0255), (hub + .0160, .0225), (hub + .0160, .0155), (hub + .0105, .0135), (hub + .0105, .0001)]
        m = lathe(nut, q.pick(20, 10, 0), 'metal', sharp=(2, 3, 4) if q.lod == 0 else ())
        out.append(m if m.n[:, 0].sum() > 0 else m.flipped())
        return out
