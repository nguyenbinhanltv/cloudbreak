import { DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RGBAFormat, RepeatWrapping, UnsignedByteType } from 'three';

/** Small, fast, seedable generator (mulberry32). */
export function createRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Stable pseudo-random value in 0..1 for an integer cell. */
export function hash1(n: number): number {
  const x = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return x - Math.floor(x);
}

function gradientLayer(size: number, period: number, random: () => number): (x: number, y: number) => number {
  const angles = new Float32Array(period * period).map(() => random() * Math.PI * 2);
  const at = (ix: number, iy: number, fx: number, fy: number): number => {
    const a = angles[(((iy % period) + period) % period) * period + (((ix % period) + period) % period)];
    return Math.cos(a) * fx + Math.sin(a) * fy;
  };
  return (px, py) => {
    const x = (px / size) * period;
    const y = (py / size) * period;
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
    const v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const a = at(ix, iy, fx, fy);
    const b = at(ix + 1, iy, fx - 1, fy);
    const c = at(ix, iy + 1, fx, fy - 1);
    const d = at(ix + 1, iy + 1, fx - 1, fy - 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
}

function fbm(size: number, start: number, octaves: number, random: () => number): (x: number, y: number) => number {
  const layers = Array.from({ length: octaves }, (_, i) => gradientLayer(size, start << i, random));
  return (x, y) => {
    let sum = 0;
    let amp = 0.5;
    for (const layer of layers) {
      sum += layer(x, y) * amp;
      amp *= 0.5;
    }
    return sum;
  };
}

/** Distance to the closest and second closest feature point on a tiling grid. */
function cellular(size: number, period: number, random: () => number): (x: number, y: number) => [number, number] {
  const pts = new Float32Array(period * period * 2).map(() => random());
  return (px, py) => {
    const x = (px / size) * period;
    const y = (py / size) * period;
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    let f1 = 9;
    let f2 = 9;
    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        const cx = (((ix + ox) % period) + period) % period;
        const cy = (((iy + oy) % period) + period) % period;
        const k = (cy * period + cx) * 2;
        const dx = ix + ox + pts[k] - x;
        const dy = iy + oy + pts[k + 1] - y;
        const d = Math.hypot(dx, dy);
        if (d < f1) {
          f2 = f1;
          f1 = d;
        } else if (d < f2) f2 = d;
      }
    }
    return [f1, f2];
  };
}

let shared: DataTexture | null = null;

/** Smooth value noise in 0..1 with one cell per unit. The same everywhere, so rock and plants agree with the road. */
export function valueNoise(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const h = (a: number, b: number): number => hash1(a * 57.31 + b * 131.7);
  const a = h(ix, iy);
  const b = h(ix + 1, iy);
  const c = h(ix, iy + 1);
  const d = h(ix + 1, iy + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/**
 * One tiling 512² helper texture for breaking up repetition:
 * R broad stains, G medium mottling, B soft blotches, A crack network (1 on a crack).
 */
export function getNoiseTexture(): DataTexture {
  if (shared) return shared;
  const size = 512;
  const random = createRandom(20251);
  const broad = fbm(size, 4, 5, random);
  const medium = fbm(size, 16, 4, random);
  const warpX = fbm(size, 8, 3, random);
  const warpY = fbm(size, 8, 3, random);
  const blotch = cellular(size, 12, random);
  const crackA = cellular(size, 9, random);
  const crackB = cellular(size, 23, random);
  const data = new Uint8Array(size * size * 4);
  const to8 = (v: number): number => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const wx = x + warpX(x, y) * 46;
      const wy = y + warpY(x, y) * 46;
      const [b1] = blotch(wx, wy);
      const [a1, a2] = crackA(wx, wy);
      const [c1, c2] = crackB(wx, wy);
      const crack = Math.max(1 - (a2 - a1) / 0.035, 0.75 - (c2 - c1) / 0.06);
      data[i] = to8(0.5 + broad(x, y) * 0.95);
      data[i + 1] = to8(0.5 + medium(x, y) * 1.05);
      data[i + 2] = to8(1 - b1 * 0.95);
      data[i + 3] = to8(crack);
    }
  }
  shared = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType);
  shared.wrapS = shared.wrapT = RepeatWrapping;
  shared.minFilter = LinearMipmapLinearFilter;
  shared.magFilter = LinearFilter;
  shared.generateMipmaps = true;
  shared.anisotropy = 8;
  shared.colorSpace = NoColorSpace;
  shared.needsUpdate = true;
  return shared;
}

export const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Smoothstep. */
export const smooth = (a: number, b: number, x: number): number => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
