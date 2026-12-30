"""Finishes the dry grass (6 m tile): warm coarse sand with grit below the tufts rendered by drygrass_scene.py."""
from layered import *

SIZE, N = 6.0, 2048
rng = np.random.default_rng(77)
z = Layers('drygrass', SIZE)
grain, crumb, mound = noise(N, SIZE, rng, 0.006, 0.014, 0.2), noise(N, SIZE, rng, 0.012, 0.10, 1.2), noise(N, SIZE, rng, 0.08, 0.6, 1.5)
under_h = z.ground - 0.003 + 0.0006 * grain + 0.0020 * crumb + 0.004 * mound
pos, rad = scatter(rng, SIZE, [(60, 0.020, 0.045), (700, 0.008, 0.020), (5000, 0.004, 0.008)], spacing=1.3, rounds=8)
top, own, inner = raster_stones(N, SIZE, pos, rad, rng, sides=7, reach=(0.66, 1.0), aspect=(0.55, 1.0), z0=0.30 * rad, tilt=0.16, shoulder=0.35, drop=0.7, dome=0.15)
stone = smooth(0.1, 0.5, inner) * (own >= 0) * (top > 0)
under_h = under_h + np.clip(top, 0, 0.04) * stone
tone = noise(N, SIZE, rng, 0.2, 2.0, 1.4)
under_c = mix(lin('#9c8259'), lin('#bda57b'), smooth(-1.5, 1.5, 0.6 * tone + 0.6 * crumb)) * (1 + 0.08 * grain)[..., None]
under_c = mix(under_c, lin('#8c6b47'), 0.30 * smooth(0.6, 1.8, tone - 0.4 * mound))
bits = np.stack([lin(q) for q in ['#b8a283', '#9b7f5e', '#8c8172', '#cdbb9c', '#a5744c']])[rng.integers(0, 5, len(pos))][np.clip(own, 0, None)]
under_c = mix(under_c, bits * (1 + 0.08 * grain)[..., None], stone * 0.9)
z.save(under_h, under_c, 0.94, reach=0.10, depth=0.50, dark=0.55, relief=0.75, mean='#a18858', q=(76, 73, 44), quiet=0.35, calm=0.85)
