"""
Pale beach sand after rain, 6 m tile: soft hollows, drying crust, rain pits, crumbs of shell and driftwood.
The wind ripples are nearly washed out and never in the colour: where a shader lays two turned samples over each other
to hide the tile, crossing crests draw thin arcs that look like hair.
"""
import time

import numpy as np

from lib import *

SIZE = 6.0
N = 2048
px = SIZE / N
t0 = time.time()
rng = np.random.default_rng(31)
u, v = grid(N, SIZE)

# ---- ripples: a narrow band of wavelengths and directions gives crests that fork and die out like real ones
k = np.fft.fftfreq(N, d=px)
kx, ky = k[None, :], k[:, None]
f = np.sqrt(kx ** 2 + ky ** 2) + 1e-9
ang = np.arctan2(ky, kx)
bend = np.exp(-0.5 * ((f - 1 / 0.105) / 1.0) ** 2) * (np.exp(-0.5 * (np.angle(np.exp(1j * (ang - 0.35))) / 0.13) ** 2) + np.exp(-0.5 * (np.angle(np.exp(1j * (ang - 0.35 - np.pi))) / 0.13) ** 2))
rip = np.fft.ifft2(np.fft.fft2(rng.standard_normal((N, N))) * bend).real.astype(F)
rip /= rip.std()
rip = np.tanh(rip * 0.7) + 0.12 * rip ** 2                       # sharper crests, flat troughs
rip = blur(rip, 0.004, SIZE)
swell = noise(N, SIZE, rng, 0.6, 3.0, 1.7)
mound = noise(N, SIZE, rng, 0.12, 0.7, 1.6)
calm = smooth(0.2, 1.7, noise(N, SIZE, rng, 0.5, 2.6, 1.5))       # ripples fade in places
height = 0.0013 * rip * calm + 0.008 * swell + 0.0046 * mound
dimple = noise(N, SIZE, rng, 0.02, 0.10, 1.3)
height += 0.0010 * dimple

# ---- rain pits and crumbs of crust
rp, rr = scatter(rng, SIZE, [(9000, 0.006, 0.011), (14000, 0.004, 0.006)], spacing=1.0, rounds=5)
d, i = nearest(rp, SIZE, N, 1)
e = d[..., 0] / rr[i[..., 0]].astype(F)
depth = (0.0004 + 0.0009 * rng.random(len(rp)))[i[..., 0]].astype(F)
height += depth * (-np.clip(1 - e * e, 0, 1) + 0.45 * np.exp(-((e - 1.1) / 0.22) ** 2))
grain = noise(N, SIZE, rng, 0.006, 0.012, 0.2)
height += 0.00022 * grain

# ---- shell, coral grit, bits of bark
bp, br = scatter(rng, SIZE, [(40, 0.009, 0.015), (420, 0.005, 0.009), (2000, 0.0035, 0.005)], spacing=1.6, rounds=6)
kind = rng.random(len(bp))
top, own, inner = raster_stones(N, SIZE, bp, br, rng, sides=6, reach=(0.6, 1.0), aspect=(0.3, 0.95), z0=0.0022 + 0.10 * br, tilt=0.12, drop=0.25)
bit = (own >= 0) & (top + 0.0 > 0)
cover = smooth(0.0, 0.35, inner) * bit
height = height + np.where(bit, np.clip(top, 0, 0.006), 0) * cover
print('relief %.0fs' % (time.time() - t0))

tone = noise(N, SIZE, rng, 0.3, 2.4, 1.4)
mott = noise(N, SIZE, rng, 0.03, 0.3, 1.2)
albedo = mix(lin('#bfb198'), lin('#d3c7af'), smooth(-1.6, 1.6, 0.6 * tone + 0.6 * mott))
albedo = albedo * (1 + 0.055 * grain + 0.035 * noise(N, SIZE, rng, 0.006, 0.010, 0.0))[..., None]
albedo = mix(albedo, lin('#8f8068'), 0.30 * smooth(1.2, 2.6, noise(N, SIZE, rng, 0.006, 0.014, 0.0)))      # dark mineral grains
albedo = mix(albedo, lin('#a8987c'), 0.22 * smooth(0.4, 2.0, -dimple))
damp = smooth(0.2, 1.8, -swell * 0.8 + 0.4 * mott)
albedo = mix(albedo, albedo * lin('#b9ac95') * 1.85, 0.40 * damp)
bits = np.stack([lin(c) for c in ['#e4ddcf', '#cfc0ab', '#b59f8b', '#8a7862', '#7a6b58', '#d8cbb6']])
pick = np.searchsorted([0.34, 0.56, 0.68, 0.82, 0.92], kind)
albedo = mix(albedo, bits[pick][np.clip(own, 0, None)], cover * 0.85)
ao = occlusion(height, px, 0.05, dirs=10, steps=6)
ao = np.clip(ao / np.percentile(ao, 92), 0, 1)
albedo = level(albedo, SIZE, 0.7, 0.72)
rough = np.clip(0.93 - 0.12 * damp - 0.15 * cover + 0.02 * grain, 0.5, 0.98)
save_set('sand', albedo, height, rough, ao, SIZE, 1024, strength=1.0, q=(86, 90, 82))
print('done %.0fs' % (time.time() - t0))
