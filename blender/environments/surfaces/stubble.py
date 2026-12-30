"""Finishes the harvested rice (6 m tile): drying mud with cracks, footprints and wet hollows below stubble_scene.py."""
from layered import *

SIZE, N = 6.0, 2048
rng = np.random.default_rng(1020)
z = Layers('stubble', SIZE)
d = np.load(os.path.join(SCRATCH, 'stubble_damp.npy'))
d = ndimage.zoom(np.pad(d, 2, mode='wrap'), N / d.shape[0], order=1)
off = (d.shape[0] - N) // 2
damp = smooth(-0.2, 1.3, blur(d[off:off + N, off:off + N].astype(F), 0.03, SIZE))
fa, fb = noise(N, SIZE, rng, 0.02, 0.25, 1.6), noise(N, SIZE, rng, 0.02, 0.25, 1.6)
crumb, lump = noise(N, SIZE, rng, 0.008, 0.05, 1.0), noise(N, SIZE, rng, 0.05, 0.5, 1.5)
cell = jittered(SIZE, 0.11, rng)
q, _ = nearest(cell, SIZE, N, 2, 0.012 * fa, 0.012 * fb)
split = np.clip(1 - (q[..., 1] - q[..., 0]) / 0.010, 0, 1) * smooth(0.6, 0.1, damp)
feet, _ = scatter(rng, SIZE, [(70, 0.10, 0.12)], spacing=1.0, rounds=8)
e, i = nearest(feet, SIZE, N, 1)
i = i[..., 0]
u, v = grid(N, SIZE)
turn = (rng.normal(0, 0.5, len(feet)) + np.pi * (rng.random(len(feet)) < 0.5)).astype(F)
x, y = wrapped(u - feet[i, 0].astype(F), SIZE), wrapped(v - feet[i, 1].astype(F), SIZE)
fx, fy = x * np.cos(turn[i]) + y * np.sin(turn[i]), -x * np.sin(turn[i]) + y * np.cos(turn[i])
print_ = smooth(1.15, 0.75, np.sqrt((fx / 0.12) ** 2 + (fy / (0.048 + 0.10 * np.clip(fx, 0, 0.12))) ** 2) + 0.05 * fa)
under_h = z.ground - 0.002 + 0.0022 * crumb * (1 - 0.6 * damp) + 0.006 * lump - 0.010 * split - 0.026 * print_
under_c = mix(lin('#6a553c'), lin('#84704f'), smooth(-1.3, 1.5, 0.6 * lump + 0.6 * crumb))
under_c = mix(under_c, lin('#3f3223'), 0.62 * damp + 0.16 * print_ * (1 - damp))
under_c = mix(under_c, lin('#2a2016'), 0.7 * split)
z.save(under_h, under_c, 0.92 - 0.50 * damp * smooth(0.4, -0.8, lump), reach=0.10, depth=0.55, dark=0.55, relief=0.85, mean='#8c754c', q=(68, 64, 38), quiet=0.35, calm=0.85)
