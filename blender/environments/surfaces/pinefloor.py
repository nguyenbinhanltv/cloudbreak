"""Finishes the pine forest floor (4 m tile): dark mould below the needles rendered by pinefloor_scene.py."""
from layered import *

SIZE, N = 4.0, 2048
rng = np.random.default_rng(41)
z = Layers('pinefloor', SIZE)
crumb, lump = noise(N, SIZE, rng, 0.005, 0.03, 0.8), noise(N, SIZE, rng, 0.03, 0.3, 1.4)
under_h = z.ground - 0.002 + 0.0016 * crumb + 0.003 * lump
under_c = mix(lin('#3a2417'), lin('#5b3a25'), smooth(-1.4, 1.6, crumb + 0.5 * lump))
z.color = z.color * (1 + 0.10 * lump)[..., None]
z.save(under_h, under_c, 0.92, reach=0.05, depth=0.55, dark=0.6, relief=1.1, mean='#6b4d37', q=(74, 72, 44))
