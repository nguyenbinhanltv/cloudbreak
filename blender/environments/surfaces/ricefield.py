"""Finishes the ripe rice (6 m tile): shaded stalks and mud between the hills rendered by ricefield_scene.py."""
from layered import *

SIZE, N = 6.0, 2048
rng = np.random.default_rng(18)
z = Layers('ricefield', SIZE)
crumb = noise(N, SIZE, rng, 0.008, 0.08, 1.1)
under_h = z.ground + 0.004 * crumb
under_c = mix(lin('#3a3018'), lin('#54461f'), smooth(-1.2, 1.6, crumb))
z.save(under_h, under_c, 0.88, reach=0.16, depth=0.16, dark=0.62, relief=0.8, mean='#a58342', q=(64, 60, 34), quiet=0.8, calm=0.6)
