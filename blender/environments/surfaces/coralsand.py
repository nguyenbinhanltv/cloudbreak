"""
Coral sand of the dry south coast, 6 m tile: almost white, coarse, blown into low ripples that fade in and out, strewn
with shell halves, broken branches of coral and grey pumice. The ripples stay out of the colour (see sand.py).
"""
import time

import numpy as np

from lib import *

SIZE = 6.0
N = 2048
px = SIZE / N
t0 = time.time()
rng = np.random.default_rng(1100)
u, v = grid(N, SIZE)

k = np.fft.fftfreq(N, d=px)
kx, ky = k[None, :], k[:, None]
f = np.sqrt(kx ** 2 + ky ** 2) + 1e-9
ang = np.arctan2(ky, kx)
lobe = lambda a, w: np.exp(-0.5 * (np.angle(np.exp(1j * (ang - a))) / w) ** 2)
band = np.exp(-0.5 * ((f - 1 / 0.125) / 1.3) ** 2) * (lobe(1.15, 0.17) + lobe(1.15 - np.pi, 0.17))
rip = np.fft.ifft2(np.fft.fft2(rng.standard_normal((N, N))) * band).real.astype(F)
rip = rip / rip.std()
rip = blur(np.tanh(rip * 0.8) + 0.16 * rip ** 2, 0.004, SIZE)
swell, mound = noise(N, SIZE, rng, 0.6, 3.0, 1.7), noise(N, SIZE, rng, 0.12, 0.7, 1.6)
calm = smooth(-0.7, 1.1, noise(N, SIZE, rng, 0.5, 2.6, 1.5))
height = 0.0042 * rip * calm + 0.009 * swell + 0.0040 * mound
dimple = noise(N, SIZE, rng, 0.02, 0.10, 1.3)
height += 0.0010 * dimple
grain = noise(N, SIZE, rng, 0.006, 0.012, 0.2)
coarse = noise(N, SIZE, rng, 0.010, 0.022, 0.2)
height += 0.0004 * grain + 0.0004 * coarse

# ---- grit of shell and coral; it gathers in the troughs and in patches
drift = noise(N, SIZE, rng, 0.25, 1.8, 1.4)
want = np.exp(1.3 * drift - 0.7 * rip * calm)
want = np.clip(want / np.percentile(want, 97), 0.02, 1)
at = lambda p: rng.random(len(p)) < want[np.mod((p[:, 1] / px).astype(int), N), np.mod((p[:, 0] / px).astype(int), N)]
bp, br = scatter(rng, SIZE, [(36, 0.016, 0.028), (420, 0.008, 0.015), (5200, 0.0045, 0.008), (14000, 0.0035, 0.0045)], spacing=1.35, rounds=14, keep=at)
top, own, inner = raster_stones(N, SIZE, bp, br, rng, sides=6, reach=(0.6, 1.0), aspect=(0.35, 0.95), z0=0.0015 + 0.22 * br, tilt=0.16, drop=0.40, dome=0.18)
cover = smooth(0.0, 0.35, inner) * (own >= 0) * (top > 0)
height = height + np.where(own >= 0, np.clip(top, 0, 0.010), 0) * cover

# ---- shell halves: ribbed fans; branches of coral: knobbly fingers
fans, fan_r = scatter(rng, SIZE, [(46, 0.013, 0.024)], spacing=3, rounds=10)
d, i = nearest(fans, SIZE, N, 1)
i = i[..., 0]
turn = (rng.random(len(fans)) * 6.28).astype(F)
x = wrapped(u - fans[i, 0].astype(F), SIZE) / fan_r[i].astype(F)
y = wrapped(v - fans[i, 1].astype(F), SIZE) / fan_r[i].astype(F)
lx, ly = x * np.cos(turn[i]) + y * np.sin(turn[i]), -x * np.sin(turn[i]) + y * np.cos(turn[i])
hinge = np.hypot(lx, ly + 0.85)
a = np.arctan2(lx, ly + 0.85)
shell = smooth(1.72, 1.62, hinge) * smooth(1.05, 0.92, np.abs(a)) * smooth(0.0, 0.1, hinge)
ribs = 0.5 + 0.5 * np.cos(a * 16)
dome = np.clip(1 - ((hinge - 0.8) / 0.95) ** 2 - 0.35 * a * a, 0, 1)
height = height * (1 - shell) + shell * (height + fan_r[i].astype(F) * (0.34 * dome + 0.035 * ribs))
dc, pc, wc = cracks(N, SIZE, rng, 74, (0.030, 0.095), [0, 0.6, 1.2, 1.8, 2.4, 3.0], 0.4, 0.10, 0.03)
knob = noise(N, SIZE, rng, 0.008, 0.02, 0.5)
girth = (0.0055 + 0.0045 * rng.random(74).astype(F))[wc] * (1 + 0.16 * knob)
finger = np.sqrt(np.clip(1 - (dc / girth) ** 2, 0, 1)) * (pc > 0.02)
coral = smooth(0.1, 0.5, finger)
height += girth * finger * 1.2
print('relief %.0fs' % (time.time() - t0))

tone, mott = noise(N, SIZE, rng, 0.3, 2.4, 1.4), noise(N, SIZE, rng, 0.03, 0.3, 1.2)
albedo = mix(lin('#dacfba'), lin('#ece4d4'), smooth(-1.6, 1.6, 0.6 * tone + 0.6 * mott))
albedo = albedo * (1 + 0.055 * grain + 0.045 * coarse + 0.03 * noise(N, SIZE, rng, 0.006, 0.010, 0.0))[..., None]
albedo = mix(albedo, lin('#b8a182'), 0.30 * smooth(1.3, 2.6, noise(N, SIZE, rng, 0.006, 0.014, 0.0)))
albedo = mix(albedo, lin('#e2b9a0'), 0.24 * smooth(1.1, 2.4, noise(N, SIZE, rng, 0.006, 0.016, 0.0)))      # pink crumbs of shell
albedo = mix(albedo, lin('#c9b797'), 0.22 * smooth(0.4, 2.0, -dimple))
bits = np.stack([lin(c) for c in ['#f4efe4', '#e8dcc8', '#d8c1a8', '#cfa58d', '#a89c8a', '#8b8176']])
pick = np.searchsorted([0.38, 0.62, 0.78, 0.88, 0.95], rng.random(len(bp)))
albedo = mix(albedo, bits[pick][np.clip(own, 0, None)], cover * 0.85)
fan_c = np.stack([lin(c) for c in ['#efe3d2', '#e3c3ab', '#d9d2c4', '#c9a184']])[rng.integers(0, 4, len(fans))][i]
albedo = mix(albedo, fan_c * (0.80 + 0.28 * ribs + 0.08 * np.cos(hinge * 14))[..., None], shell)
albedo = mix(albedo, mix(lin('#e9e3d6'), lin('#c8beac'), smooth(-0.5, 1.5, knob)), coral)
ao = occlusion(height, px, 0.05, dirs=10, steps=6)
ao = np.clip(ao / np.percentile(ao, 92), 0, 1)
albedo = albedo * (0.86 + 0.14 * ao)[..., None]
albedo = level(albedo, SIZE, 0.6, 0.75)
albedo = match_mean(albedo, '#d2c8b6')
rough = np.clip(0.93 - 0.14 * cover - 0.30 * shell - 0.05 * coral + 0.02 * grain, 0.45, 0.98)
save_set('coralsand', albedo, height, rough, ao, SIZE, 2048, strength=1.0, q=(74, 72, 58))
print('done %.0fs' % (time.time() - t0))
