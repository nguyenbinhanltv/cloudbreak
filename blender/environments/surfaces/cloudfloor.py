"""Finishes the floor of the cloud forest (4 m tile): black wet humus and moss cushions below what cloudfloor_scene.py has rendered."""
from layered import *

SIZE, N = 4.0, 2048
rng = np.random.default_rng(1974)
z = Layers('cloudfloor', SIZE)
c = np.load(os.path.join(SCRATCH, 'cloudfloor_cushion.npy'))
c = ndimage.zoom(np.pad(c, 2, mode='wrap'), N / c.shape[0], order=1)
off = (c.shape[0] - N) // 2
cushion = blur(c[off:off + N, off:off + N].astype(F), 0.012, SIZE)

lump, crumb = noise(N, SIZE, rng, 0.012, 0.09, 1.4), noise(N, SIZE, rng, 0.005, 0.016, 0.5)
pos, rad = scatter(rng, SIZE, [(7000, 0.008, 0.018), (24000, 0.004, 0.008)], spacing=0.7, rounds=7)
top, own, inner = raster_stones(N, SIZE, pos, rad, rng, sides=5, reach=(0.5, 1.0), aspect=(0.3, 0.9), z0=rng.normal(0, 0.0018, len(pos)), tilt=0.25)
humus = 0.0036 * lump + 0.0010 * crumb + np.where(own >= 0, np.clip(top + 0.004, 0, 0.012), 0)
bits = np.stack([lin(q) for q in ['#2c2017', '#3a2b1e', '#211812', '#4a3826', '#39351f']])[rng.integers(0, 5, len(pos))][np.clip(own, 0, None)]
soil = lin('#1f1812') * (1 + 0.18 * lump + 0.12 * crumb)[..., None]
under_c = mix(soil, bits, (own >= 0) * smooth(0.0, 0.3, inner) * 0.85)

# ---- moss: cushions with a velvet of tufts, a thin film over everything damp
taste, tuft = noise(N, SIZE, rng, 0.10, 0.9, 1.4), noise(N, SIZE, rng, 0.006, 0.026, 1.0)
moss = smooth(0.10, 0.55, cushion + 0.10 * lump + 0.12 * taste)
velvet = noise(N, SIZE, rng, 0.02, 0.09, 1.2)
under_h = z.ground + humus * (1 - 0.8 * moss) + moss * (0.0036 * tuft + 0.006 * velvet)
moss_c = mix(mix(lin('#2b3d15'), lin('#4d6826'), smooth(-1.6, 1.6, tuft + 0.4 * velvet)), lin('#83973d'), smooth(0.6, 2.4, tuft + 0.5 * taste + 0.3 * velvet) * 0.6)
moss_c = mix(moss_c, lin('#5e6b3c'), 0.4 * smooth(0.4, 1.6, noise(N, SIZE, rng, 0.2, 1.2, 1.3)))
under_c = mix(under_c, moss_c, moss * 0.97)
low = smooth(0.016, 0.002, z.height - under_h)
green = z.color[..., 1] > z.color[..., 0] * 1.05                    # living things stay clean
creep = np.clip(moss * low + 0.50 * smooth(0.5, 1.5, taste) * smooth(-0.3, 1.2, tuft), 0, 1) * (1 - green)
wet = smooth(0.2, -1.4, lump) * (1 - moss)
z.color = z.color * (1 + 0.08 * lump)[..., None]
z.save(under_h, under_c, 0.90 - 0.38 * wet, reach=0.08, depth=0.75, dark=0.55, relief=0.85, mean='#3f4524', q=(76, 74, 46), creep=creep * 0.9, creep_c=moss_c, quiet=0.4, calm=0.7)
