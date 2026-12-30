import { BufferAttribute, BufferGeometry, Mesh, MeshStandardMaterial } from 'three';
import { OQuyHo } from '../../src/tracks/OQuyHo';
import { valueNoise } from '../../src/world/road/noise';
import type { RoadPath } from '../../src/world/RoadPath';
import type { TerrainQuery } from '../../src/world/types';
import land from './cloudForestLand.json';

/**
 * The plants of Ô Quy Hồ on a rough land that is stretched between the ridges and streams of docs/WORLD_OQUYHO.md:
 * the subject of cloudForest.test.ts and of /dev/oquyho-flora.html, and good for nothing else.
 */
export { flora } from '../../src/tracks/oquyho/flora';
export const track = OQuyHo;
export const start = 380;

const X0 = -920;
const Z0 = -1700;
const CELL = 8;
const NX = 258;
const NZ = 324;

const smooth = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function createTerrain(path: RoadPath): TerrainQuery {
  const height = new Float32Array(NX * NZ).fill(170);
  const fixed = new Uint8Array(NX * NZ);
  const set = (x: number, z: number, y: number, weight = 1): void => {
    const i = Math.round((x - X0) / CELL);
    const j = Math.round((z - Z0) / CELL);
    if (i < 0 || j < 0 || i >= NX || j >= NZ || fixed[j * NX + i] > weight) return;
    height[j * NX + i] = y;
    fixed[j * NX + i] = weight;
  };
  for (const p of land.lines) {
    for (let k = 0; k + 1 < p.length; k++) {
      const [a, b] = [p[k], p[k + 1]];
      const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4);
      for (let q = 0; q <= n; q++) set(a[0] + ((b[0] - a[0]) * q) / n, a[1] + ((b[1] - a[1]) * q) / n, a[2] + ((b[2] - a[2]) * q) / n);
    }
  }
  const at = { x: 0, y: 0, z: 0 };
  for (let s = path.sMin; s <= path.sMax; s += 4) {
    for (const side of ['left', 'right'] as const) {
      path.toWorld(s, side === 'left' ? -13 : 13, at);
      set(at.x, at.z, at.y + (path.wallHeight(s, side) > 0.4 ? path.wallHeight(s, side) + 2 : -2.6), 2);
    }
  }
  for (const [w, rounds] of [[1.94, 520], [1.4, 60]]) {
    for (let n = 0; n < rounds; n++) {
      for (let j = 0; j < NZ; j++) {
        for (let i = 0; i < NX; i++) {
          const k = j * NX + i;
          if (fixed[k]) continue;
          const sum = height[j * NX + Math.max(0, i - 1)] + height[j * NX + Math.min(NX - 1, i + 1)] + height[Math.max(0, j - 1) * NX + i] + height[Math.min(NZ - 1, j + 1) * NX + i];
          height[k] += w * (sum / 4 - height[k]);
        }
      }
    }
  }
  const raw = (x: number, z: number): number => {
    const u = Math.min(NX - 1.001, Math.max(0, (x - X0) / CELL));
    const v = Math.min(NZ - 1.001, Math.max(0, (z - Z0) / CELL));
    const [i, j] = [Math.floor(u), Math.floor(v)];
    const [fu, fv] = [u - i, v - j];
    const k = j * NX + i;
    return (height[k] * (1 - fu) + height[k + 1] * fu) * (1 - fv) + (height[k + NX] * (1 - fu) + height[k + NX + 1] * fu) * fv
      + (valueNoise(x * 0.03 + 11, z * 0.03 + 5) - 0.5) * 5 + (valueNoise(x * 0.12 + 3, z * 0.12 + 8) - 0.5) * 1.2;
  };
  const heightAt = (x: number, z: number): number => {
    const y = raw(x, z);
    const n = path.nearest(x, z, 40);
    if (!n) return y;
    const side = n.d < 0 ? 'left' : 'right';
    const out = Math.abs(n.d) - path.lookup(side === 'left' ? path.halfLeft : path.halfRight, n.s) - track.shoulder;
    const wall = path.wallHeight(n.s, side);
    path.toWorld(n.s, 0, at);
    if (out < 0.4) return at.y - 0.6;
    const near = at.y + (wall > 0.4 ? wall + 0.3 * out : -0.12 - 0.2 * out);
    return near + (y - near) * smooth(1.5, 14, out);
  };
  const slope = (x: number, z: number): number => Math.hypot(heightAt(x + 3, z) - heightAt(x - 3, z), heightAt(x, z + 3) - heightAt(x, z - 3)) / 6;
  return {
    heightAt,
    normalAt: (x, z, out) => out.set(heightAt(x - 1.5, z) - heightAt(x + 1.5, z), 3, heightAt(x, z - 1.5) - heightAt(x, z + 1.5)).normalize(),
    masksAt(x, z, out) {
      const steep = slope(x, z);
      const y = heightAt(x, z);
      // Bare grass on the summit and along the ridge, woods below, rock where nothing holds.
      const ridge = smooth(326, 334, y) * smooth(-420, -400, x) * smooth(-960, -1000, z);
      const forest = (1 - smooth(440, 465, y)) * (1 - ridge) * (0.72 + 0.28 * smooth(0.2, 0.5, valueNoise(x * 0.01 + 60, z * 0.01 + 60)));
      return Object.assign(out, { forest, rock: smooth(1.1, 1.6, steep), sand: 0, flow: smooth(0.62, 0.9, valueNoise(x * 0.02 + 70, z * 0.02)) });
    },
  };
}

/** Plain ground: litter under the trees, dry turf on the ridge, grey where it is steep. */
export function createGround(_path: RoadPath, terrain: TerrainQuery): Mesh {
  const step = 4;
  const w = Math.floor(((NX - 1) * CELL) / step);
  const h = Math.floor(((NZ - 1) * CELL) / step);
  const position = new Float32Array((w + 1) * (h + 1) * 3);
  const colour = new Float32Array(position.length);
  const index = new Uint32Array(w * h * 6);
  const mask = { forest: 0, rock: 0, sand: 0, flow: 0 };
  for (let j = 0, q = 0, t = 0; j <= h; j++) {
    for (let i = 0; i <= w; i++, q += 3) {
      const [x, z] = [X0 + i * step, Z0 + j * step];
      position.set([x, terrain.heightAt(x, z), z], q);
      const m = terrain.masksAt(x, z, mask);
      const f = m.forest * (0.6 + 0.4 * valueNoise(x * 0.2, z * 0.2));
      const c = [0.17 * (1 - f) + 0.045 * f, 0.13 * (1 - f) + 0.046 * f, 0.055 * (1 - f) + 0.022 * f];
      colour.set(c.map((v) => v * (1 - m.rock) + 0.16 * m.rock), q);
      if (i < w && j < h) {
        const a = j * (w + 1) + i;
        index.set([a, a + w + 1, a + 1, a + 1, a + w + 1, a + w + 2], t);
        t += 6;
      }
    }
  }
  const land = new BufferGeometry();
  land.setAttribute('position', new BufferAttribute(position, 3));
  land.setAttribute('color', new BufferAttribute(colour, 3));
  land.setIndex(new BufferAttribute(index, 1));
  land.computeVertexNormals();
  const mesh = new Mesh(land, new MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
  mesh.name = 'rough-land';
  mesh.receiveShadow = true;
  return mesh;
}
