import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  NoColorSpace,
  RGBAFormat,
  RepeatWrapping,
  UnsignedByteType,
} from 'three';

/**
 * Everything the effects draw comes from one 1024 x 1024 atlas and one small tiling noise texture, both computed
 * here, once for all races. All channels are linear data, no colours. That is a third of a second of work on a fast machine,
 * so every function that does a share of it stops now and then (`yield`), and the menu fits the pieces between its pictures.
 *
 *   y   0..255   smoke puffs, 4 variants, light from the right / top / left / bottom
 *   y 256..511   the same puffs, light from the front / back, thickness, cavity
 *   y 512..767   mist: 4 channels of a fine wet plume, each a different one, in 4 tiles
 *   y 768..1023  leaves, twigs and stones, 128 px each: shade, thinness, hue, coverage
 */
export const ATLAS_SIZE = 1024;
export const PUFF_VARIANTS = 4;
export const MIST_VARIANTS = 4;
/** Tiles of the debris rows: 0..7 leaves, 8..11 twigs and scraps, 12..15 stones. */
export const LEAF_TILES = 8;
export const SCRAP_TILES = 4;
export const STONE_TILES = 4;

const PUFF = 256;
const DEBRIS = 128;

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

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a: number, b: number, v: number): number => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const to8 = (v: number): number => Math.round(clamp01(v) * 255);

// ------------------------------------------------------------------ smoke

/** A share of the work: every `yield` is a place where it can wait for the next picture on the screen. */
type Work<T = void> = Generator<void, T>;

const VOL = 64;

/** Tiling 3D cellular noise in three octaves, high at the feature points: the cauliflower shape of smoke. */
function* billowVolume(random: () => number): Work<Float32Array> {
  const out = new Float32Array(VOL * VOL * VOL);
  const near = new Float32Array(out.length);
  const mask = VOL - 1;
  for (const [period, weight] of [
    [4, 0.58],
    [8, 0.28],
    [16, 0.14],
  ] as const) {
    const cell = VOL / period;
    near.fill(1);
    // Only points closer than one cell count, so each point visits its own surroundings.
    for (let k = 0; k < period ** 3; k++) {
      if (k % (period ** 3 / 8) === 0) yield;
      const px = ((k % period) + random()) * cell;
      const py = ((Math.floor(k / period) % period) + random()) * cell;
      const pz = (Math.floor(k / (period * period)) + random()) * cell;
      for (let z = Math.ceil(pz - cell); z < pz + cell; z++) {
        const dz = ((z - pz) / cell) ** 2;
        for (let y = Math.ceil(py - cell); y < py + cell; y++) {
          const dy = dz + ((y - py) / cell) ** 2;
          if (dy >= 1) continue;
          const row = ((z & mask) * VOL + (y & mask)) * VOL;
          for (let x = Math.ceil(px - cell); x < px + cell; x++) {
            const d = dy + ((x - px) / cell) ** 2;
            const i = row + (x & mask);
            if (d < near[i]) near[i] = d;
          }
        }
      }
    }
    for (let i = 0; i < out.length; i++) out[i] += (1 - Math.sqrt(near[i])) * weight;
  }
  return out;
}

function sampleVolume(v: Float32Array, x: number, y: number, z: number): number {
  const m = VOL - 1;
  const fx = Math.floor(x);
  const fy = Math.floor(y);
  const fz = Math.floor(z);
  const tx = x - fx;
  const ty = y - fy;
  const tz = z - fz;
  const x0 = fx & m;
  const x1 = (fx + 1) & m;
  const y0 = (fy & m) * VOL;
  const y1 = ((fy + 1) & m) * VOL;
  const z0 = (fz & m) * VOL * VOL;
  const z1 = ((fz + 1) & m) * VOL * VOL;
  const a = v[z0 + y0 + x0] + (v[z0 + y0 + x1] - v[z0 + y0 + x0]) * tx;
  const b = v[z0 + y1 + x0] + (v[z0 + y1 + x1] - v[z0 + y1 + x0]) * tx;
  const c = v[z1 + y0 + x0] + (v[z1 + y0 + x1] - v[z1 + y0 + x0]) * tx;
  const d = v[z1 + y1 + x0] + (v[z1 + y1 + x1] - v[z1 + y1 + x0]) * tx;
  const e = a + (b - a) * ty;
  return e + (c + (d - c) * ty - e) * tz;
}

/** Light left after an optical depth, with a slow tail that stands in for light scattered many times. 64 steps per unit. */
const GLOW = new Float32Array(1024).map((_, i) => 0.68 * Math.exp(-i / 64) + 0.32 * Math.exp((-0.2 * i) / 64));
const glow = (depth: number): number => GLOW[Math.min(1023, (depth * 64) | 0)];

/**
 * Builds one puff as a small density volume, lets light into it from six sides, and flattens the result as seen
 * from the front. The shader can then light the flat sprite from any direction as if it had a volume.
 */
function* bakePuff(data: Uint8Array, tile: number, volume: Float32Array, random: () => number): Work {
  const n = PUFF / 2;
  const nz = n / 2;
  const density = new Float32Array(n * n * nz);
  // A few overlapping lobes give every variant its own outline.
  const lobes = Array.from({ length: 6 }, (_, i) => {
    const a = (i / 6) * Math.PI * 2 + random() * 0.9;
    const r = i === 0 ? 0 : 0.2 + random() * 0.2;
    return [Math.cos(a) * r, Math.sin(a) * r, (random() - 0.5) * 0.3, 0.4 + random() * 0.14] as const;
  });
  const ox = random() * VOL;
  const oy = random() * VOL;
  const oz = random() * VOL;
  const scale = 25;
  for (let z = 0, i = 0; z < nz; z++) {
    if (z % 3 === 0) yield;
    const pz = ((z + 0.5) / nz) * 2 - 1;
    for (let y = 0; y < n; y++) {
      const py = ((y + 0.5) / n) * 2 - 1;
      for (let x = 0; x < n; x++, i++) {
        const px = ((x + 0.5) / n) * 2 - 1;
        const rr = px * px + py * py + pz * pz;
        if (rr > 0.94) continue;
        let body = -1;
        for (let k = 0; k < lobes.length; k++) {
          const l = lobes[k];
          const dx = px - l[0];
          const dy = py - l[1];
          const dz = pz - l[2];
          const q = l[3] - Math.sqrt(dx * dx + dy * dy + dz * dz);
          if (q > body) body = q;
        }
        if (body < -0.34) continue;
        const wisp = sampleVolume(volume, px * scale + ox, py * scale + oy, pz * scale + oz);
        const fine = sampleVolume(volume, px * scale * 2.3 + oy, py * scale * 2.3 + oz, pz * scale * 2.3 + ox);
        const field = body + (wisp - 0.46) * 0.86 + (fine - 0.46) * 0.24;
        // Fades out before the edge of the tile, whatever the noise does.
        density[i] = clamp01(field * 5) * (1 - smooth(0.72, 0.94, rr));
      }
    }
  }

  const voxel = 2 / n;
  const voxelZ = 2 / nz;
  const light = 5.2;
  const sum = new Float32Array(n * n * 7);
  // Optical depth towards each of the six sides, swept through the volume.
  const depth = [0, 1, 2, 3, 4, 5].map(() => new Float32Array(density.length));
  const sweep = (out: Float32Array, stride: number, count: number, lines: (visit: (start: number) => void) => void, step: number): void => {
    lines((start) => {
      let acc = 0;
      for (let k = 0, i = start; k < count; k++, i += stride) {
        const half = density[i] * step * light * 0.5;
        acc += half;
        out[i] = acc;
        acc += half;
      }
    });
  };
  const rows = (visit: (start: number) => void): void => {
    for (let i = 0; i < n * nz; i++) visit(i * n);
  };
  const columns = (visit: (start: number) => void): void => {
    for (let z = 0; z < nz; z++) for (let x = 0; x < n; x++) visit(z * n * n + x);
  };
  /** A quarter of them: lines through the depth of the volume jump about in memory. */
  const layers = (quarter: number, visit: (start: number) => void): void => {
    const count = (n * n) / 4;
    for (let i = quarter * count; i < (quarter + 1) * count; i++) visit(i);
  };
  sweep(depth[0], -1, n, (v) => rows((s) => v(s + n - 1)), voxel); // right, +x
  yield;
  sweep(depth[1], -n, n, (v) => columns((s) => v(s + n * (n - 1))), voxel); // top, +y
  yield;
  sweep(depth[2], 1, n, rows, voxel); // left
  yield;
  sweep(depth[3], n, n, columns, voxel); // bottom
  yield;
  for (let q = 0; q < 4; q++) {
    sweep(depth[4], -n * n, nz, (v) => layers(q, (s) => v(s + n * n * (nz - 1))), voxelZ); // front, +z towards the viewer
    yield;
    sweep(depth[5], n * n, nz, (v) => layers(q, v), voxelZ); // back
    yield;
  }

  for (let p = 0; p < n * n; p++) {
    if (p % (n * 8) === 0) yield;
    let through = 1;
    let weight = 0;
    let total = 0;
    const o = p * 7;
    for (let z = nz - 1; z >= 0; z--) {
      const i = z * n * n + p;
      // A trace of light from empty space lets empty pixels inherit plausible values, so filtered edges never turn dark.
      if (density[i] === 0 && z & 7) continue;
      const stop = 1 - Math.exp(-density[i] * voxelZ * 5.5);
      const w = through * stop + 8e-4;
      for (let k = 0; k < 6; k++) sum[o + k] += glow(depth[k][i]) * w;
      weight += w;
      through *= 1 - stop;
      total += density[i] * voxelZ;
    }
    for (let k = 0; k < 6; k++) sum[o + k] /= weight;
    sum[o + 6] = total;
  }

  const at = (x: number, y: number, k: number): number => {
    const cx = x < 0 ? 0 : x > n - 1 ? n - 1 : x;
    const cy = y < 0 ? 0 : y > n - 1 ? n - 1 : y;
    const x0 = Math.min(n - 2, Math.floor(cx));
    const y0 = Math.min(n - 2, Math.floor(cy));
    const i = (y0 * n + x0) * 7 + k;
    const tx = cx - x0;
    const a = sum[i] + (sum[i + 7] - sum[i]) * tx;
    const b = sum[i + n * 7] + (sum[i + n * 7 + 7] - sum[i + n * 7]) * tx;
    return a + (b - a) * (cy - y0);
  };
  for (let y = 0; y < PUFF; y++) {
    if (y % 16 === 0) yield;
    for (let x = 0; x < PUFF; x++) {
      const sx = (x + 0.5) / 2 - 0.5;
      const sy = (y + 0.5) / 2 - 0.5;
      const a = (y * ATLAS_SIZE + tile * PUFF + x) * 4;
      const b = a + PUFF * ATLAS_SIZE * 4;
      for (let k = 0; k < 4; k++) data[a + k] = to8(at(sx, sy, k));
      const thickness = at(sx, sy, 6);
      // Difference to the neighbourhood: creases between the billows.
      const around = (at(sx - 5, sy, 6) + at(sx + 5, sy, 6) + at(sx, sy - 5, 6) + at(sx, sy + 5, 6)) / 4;
      data[b] = to8(at(sx, sy, 4));
      data[b + 1] = to8(at(sx, sy, 5));
      data[b + 2] = to8(1 - Math.exp(-thickness * 1.55));
      data[b + 3] = to8(0.5 + (thickness - around) * 1.6);
    }
  }
}

// ------------------------------------------------------------------ 2D noise

type Field = (x: number, y: number) => number;

/** Tiling gradient noise over `size` pixels with `period` cells, about -0.7..0.7. */
function gradientNoise(size: number, periodX: number, periodY: number, random: () => number): Field {
  const gx = new Float32Array(periodX * periodY);
  const gy = new Float32Array(periodX * periodY);
  for (let i = 0; i < gx.length; i++) {
    const a = random() * Math.PI * 2;
    gx[i] = Math.cos(a);
    gy[i] = Math.sin(a);
  }
  const fade = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);
  return (px, py) => {
    const x = (px / size) * periodX;
    const y = (py / size) * periodY;
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const x0 = ((ix % periodX) + periodX) % periodX;
    const x1 = (x0 + 1) % periodX;
    const y0 = (((iy % periodY) + periodY) % periodY) * periodX;
    const y1 = ((((iy + 1) % periodY) + periodY) % periodY) * periodX;
    const a = gx[y0 + x0] * fx + gy[y0 + x0] * fy;
    const b = gx[y0 + x1] * (fx - 1) + gy[y0 + x1] * fy;
    const c = gx[y1 + x0] * fx + gy[y1 + x0] * (fy - 1);
    const d = gx[y1 + x1] * (fx - 1) + gy[y1 + x1] * (fy - 1);
    const u = fade(fx);
    const v = fade(fy);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
}

function fractal(size: number, period: number, octaves: number, random: () => number, stretch = 1): Field {
  const layers = Array.from({ length: octaves }, (_, i) => gradientNoise(size, period << i, Math.max(1, Math.round((period << i) / stretch)), random));
  return (x, y) => {
    let sum = 0;
    let amp = 0.5;
    for (const layer of layers) {
      sum += layer(x, y) * amp;
      amp *= 0.55;
    }
    return sum;
  };
}

/** Evaluates a tiling field once, for places that read it many times at shifted positions. */
function* tabulate(size: number, field: Field): Work<Float32Array> {
  const out = new Float32Array(size * size);
  for (let y = 0, i = 0; y < size; y++) {
    if (y % 64 === 0) yield;
    for (let x = 0; x < size; x++, i++) out[i] = field(x, y);
  }
  return out;
}

/** Fine water mist: a soft body torn into veils. Optically thin, so density is all it needs. */
function* bakeMist(data: Uint8Array, random: () => number): Work {
  const size = PUFF;
  const mask = size - 1;
  const warp = yield* tabulate(size, fractal(size, 4, 2, random));
  const veil = yield* tabulate(size, fractal(size, 5, 4, random));
  const grain = yield* tabulate(size, gradientNoise(size, 52, 52, random));
  for (let tile = 0; tile < 4; tile++) {
    for (let channel = 0; channel < 4; channel++) {
      const ox = Math.floor(random() * size);
      const oy = Math.floor(random() * size);
      const cx = (random() - 0.5) * 0.16;
      const cy = (random() - 0.5) * 0.16;
      for (let y = 0; y < size; y++) {
        if (y % 64 === 0) yield;
        const py = ((y + 0.5) / size) * 2 - 1;
        for (let x = 0; x < size; x++) {
          const px = ((x + 0.5) / size) * 2 - 1;
          const w = warp[((y + oy) & mask) * size + ((x + ox) & mask)];
          const r = Math.hypot(px - cx, py - cy) + w * 0.36;
          const body = Math.exp(-r * r * 4.2) * (1 - smooth(0.66, 0.98, Math.hypot(px, py)));
          // The veil is read at a bent position, which pulls it into strands.
          const vx = x + ox * 3 + w * 74;
          const vy = y + oy * 5 - w * 58;
          const x0 = Math.floor(vx);
          const y0 = Math.floor(vy);
          const tx = vx - x0;
          const ty = vy - y0;
          const r0 = (y0 & mask) * size;
          const r1 = ((y0 + 1) & mask) * size;
          const c0 = x0 & mask;
          const c1 = (x0 + 1) & mask;
          const a = veil[r0 + c0] + (veil[r0 + c1] - veil[r0 + c0]) * tx;
          const b = veil[r1 + c0] + (veil[r1 + c1] - veil[r1 + c0]) * tx;
          const v = 0.62 + (a + (b - a) * ty) * 1.7;
          const g = 1 + grain[((y + ox) & mask) * size + ((x + oy) & mask)] * 0.09;
          data[((512 + y) * ATLAS_SIZE + tile * size + x) * 4 + channel] = to8(body * v * g);
        }
      }
    }
  }
}

// ------------------------------------------------------------------ leaves, scraps, stones

interface LeafShape {
  /** Width over length. */
  aspect: number;
  /** Where along the leaf it is widest, 0 stalk to 1 tip. */
  belly: number;
  /** Tip sharpness. */
  tip: number;
  veins: number;
  /** Bites and tears in the edge, 0..1. */
  wear: number;
  bend: number;
}

const LEAVES: readonly LeafShape[] = [
  { aspect: 0.5, belly: 0.42, tip: 1.5, veins: 8, wear: 0.05, bend: 0.1 },
  { aspect: 0.4, belly: 0.36, tip: 1.9, veins: 10, wear: 0.2, bend: -0.16 },
  { aspect: 0.62, belly: 0.48, tip: 1.15, veins: 7, wear: 0.1, bend: 0.05 },
  { aspect: 0.16, belly: 0.4, tip: 1.3, veins: 0, wear: 0.04, bend: 0.2 },
  { aspect: 0.2, belly: 0.5, tip: 1.2, veins: 0, wear: 0.12, bend: -0.26 },
  { aspect: 0.46, belly: 0.44, tip: 1.6, veins: 9, wear: 0.5, bend: 0.22 },
  { aspect: 0.34, belly: 0.4, tip: 1.7, veins: 8, wear: 0.34, bend: -0.1 },
  { aspect: 0.56, belly: 0.4, tip: 1.3, veins: 6, wear: 0.24, bend: 0.14 },
];

function* bakeDebris(data: Uint8Array, random: () => number): Work {
  const size = DEBRIS;
  const table = (field: Float32Array): Field => (x, y) => field[(Math.floor(y) & (size - 1)) * size + (Math.floor(x) & (size - 1))];
  const rough = table(yield* tabulate(size, fractal(size, 6, 4, random)));
  const spots = table(yield* tabulate(size, fractal(size, 11, 2, random)));
  const put = (tile: number, x: number, y: number, shade: number, thin: number, hue: number, cover: number): void => {
    const i = ((768 + Math.floor(tile / 8) * size + y) * ATLAS_SIZE + (tile % 8) * size + x) * 4;
    data[i] = to8(shade);
    data[i + 1] = to8(thin);
    data[i + 2] = to8(hue);
    data[i + 3] = to8(cover);
  };
  for (const [tile, leaf] of LEAVES.entries()) {
    yield;
    const o = random() * size;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        // Stalk at the bottom, tip at the top. `t` runs along the leaf, `w` across it.
        const t = (y + 0.5) / size / 0.9 - 0.06;
        const mid = leaf.bend * (t * (1 - t) * 2 - 0.25);
        const w = ((x + 0.5) / size) * 2 - 1 - mid;
        const n = rough(x + o, y);
        const k = Math.log(0.5) / Math.log(leaf.belly);
        const u = t <= 0 || t >= 1 ? 0 : Math.pow(Math.sin(Math.PI * Math.pow(t, k)), t > leaf.belly ? leaf.tip : 0.8);
        const half = leaf.aspect * 0.92 * u * (1 - leaf.wear * Math.max(0, n * 2.4));
        const edge = half - Math.abs(w);
        const stalk = t < 0.12 && t > -0.05 ? 0.018 - Math.abs(w) : -1;
        const cover = clamp01(Math.max(edge, stalk) * size * 0.5 + 0.5);
        const rib = Math.exp(-Math.abs(w) * 46);
        const slant = t * leaf.veins - Math.abs(w) * leaf.veins * 0.75;
        const vein = leaf.veins ? Math.pow(Math.abs(Math.cos(slant * Math.PI)), 14) * smooth(0, 0.1, edge) : 0;
        const shade = 0.72 + n * 0.5 - vein * 0.12 + rib * 0.16 - (w > 0 ? 0.07 : 0);
        const dry = smooth(0.05, 0.4, spots(x - o, y) + (1 - smooth(0, 0.14, edge)) * 0.3 * (0.3 + leaf.wear));
        put(tile, x, y, shade, 1 - rib * 0.7 - vein * 0.35, dry, cover);
      }
    }
  }
  // Bits of bark and twig.
  for (let k = 0; k < SCRAP_TILES; k++) {
    yield;
    const o = random() * size;
    const fork = 0.2 + random() * 0.4;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const px = ((x + 0.5) / size) * 2 - 1;
        const py = ((y + 0.5) / size) * 2 - 1;
        const n = rough(x + o, y + o * 0.5);
        const curve = px + Math.sin(py * 2.2 + k) * 0.12 + n * 0.08;
        const branch = py > 0 ? Math.abs(px + Math.sin(k) * 0.12 - py * fork) - 0.028 * (1 - py) : 1;
        const width = k < 2 ? 0.045 * (1.2 - Math.abs(py)) : (0.2 + n * 0.3) * Math.sqrt(Math.max(0, 1 - (py * 1.25) ** 2));
        const d = Math.min(Math.abs(curve) - width, k < 2 ? branch : 1) + smooth(0.86, 0.95, Math.abs(py));
        put(8 + k, x, y, 0.55 + n * 0.8, 0, 1, clamp01(0.5 - d * size * 0.5));
      }
    }
  }
  // Stones: broken faces, each with its own shade. "Hue" and "thin" mean nothing for them.
  for (let k = 0; k < STONE_TILES; k++) {
    yield;
    const o = random() * size;
    const sides = 6 + (k % 2);
    const cuts = Array.from({ length: sides }, (_, i) => {
      const a = ((i + random() * 0.7) / sides) * Math.PI * 2;
      return { x: Math.cos(a), y: Math.sin(a), at: 0.5 + random() * 0.32 };
    });
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const px = ((x + 0.5) / size) * 2 - 1;
        const py = ((y + 0.5) / size) * 2 - 1;
        const n = rough(x + o, y);
        let edge = 1;
        let face = cuts[0];
        for (const c of cuts) {
          const q = c.at - (px * c.x + py * c.y);
          if (q < edge) {
            edge = q;
            face = c;
          }
        }
        // A flat top with bevels falling away to the sides.
        const bevel = 1 - smooth(0.16, 0.24, edge + n * 0.12);
        const shade = 0.78 + bevel * (face.y * 0.3 - face.x * 0.12 - 0.14) + n * 0.55;
        put(12 + k, x, y, shade, 0, 0.5, clamp01((edge + n * 0.07) * size * 0.4 + 0.5));
      }
    }
  }
}

// ------------------------------------------------------------------ public

function* bakeAtlas(seed = 7): Work<Uint8Array<ArrayBuffer>> {
  const random = createRandom(seed);
  const data = new Uint8Array(ATLAS_SIZE * ATLAS_SIZE * 4);
  const volume = yield* billowVolume(random);
  for (let i = 0; i < PUFF_VARIANTS; i++) yield* bakePuff(data, i, volume, random);
  yield* bakeMist(data, random);
  yield* bakeDebris(data, random);
  return data;
}

export const NOISE_SIZE = 256;

/** Tiling noise: R soft clouds, G finer clouds, B grain, A streaks that run along v. */
function* bakeNoise(seed = 19): Work<Uint8Array<ArrayBuffer>> {
  const random = createRandom(seed);
  const n = NOISE_SIZE;
  const soft = fractal(n, 4, 5, random);
  const fine = fractal(n, 10, 4, random);
  const grain = fractal(n, 48, 2, random);
  const streak = fractal(n, 24, 3, random, 12);
  const data = new Uint8Array(n * n * 4);
  for (let y = 0, i = 0; y < n; y++) {
    if (y % 8 === 0) yield;
    for (let x = 0; x < n; x++, i += 4) {
      data[i] = to8(0.5 + soft(x, y) * 1.15);
      data[i + 1] = to8(0.5 + fine(x, y) * 1.2);
      data[i + 2] = to8(0.5 + grain(x, y) * 1.3);
      data[i + 3] = to8(0.5 + streak(x, y) * 1.3);
    }
  }
  return data;
}

interface Pixels {
  atlas: Uint8Array<ArrayBuffer>;
  noise: Uint8Array<ArrayBuffer>;
}

function* bakeAll(): Work<Pixels> {
  return { atlas: yield* bakeAtlas(), noise: yield* bakeNoise() };
}

/** The same for every race, so they stay once they are made. */
let pixels: Pixels | null = null;
let work: Work<Pixels> | null = null;

/** Works on the pictures for about `ms`. Returns them once they are finished. */
export function bakeFx(ms: number): Pixels | null {
  const until = performance.now() + ms;
  while (!pixels) {
    work ??= bakeAll();
    try {
      const { done, value } = work.next();
      if (done) pixels = value;
    } catch (error) {
      // Without memory for it. The next one who asks starts afresh.
      work = null;
      throw error;
    }
    if (!pixels && performance.now() >= until) return null;
  }
  work = null;
  return pixels;
}

/** Does the work piece by piece while the player looks at the menu. A race that comes earlier does the rest at once. */
export async function bakeFxAhead(): Promise<void> {
  while (!bakeFx(3)) await new Promise((resolve) => setTimeout(resolve, 25));
}

function toTexture(data: Uint8Array<ArrayBuffer>, size: number): DataTexture {
  const t = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType);
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = true;
  t.colorSpace = NoColorSpace;
  t.needsUpdate = true;
  return t;
}

export interface FxTextures {
  atlas: DataTexture;
  noise: DataTexture;
  dispose(): void;
}

export function createFxTextures(): FxTextures {
  const made = bakeFx(Infinity)!;
  const atlas = toTexture(made.atlas, ATLAS_SIZE);
  const noise = toTexture(made.noise, NOISE_SIZE);
  noise.wrapS = noise.wrapT = RepeatWrapping;
  return {
    atlas,
    noise,
    dispose: () => {
      atlas.dispose();
      noise.dispose();
    },
  };
}
