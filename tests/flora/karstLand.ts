import { BufferAttribute, BufferGeometry, Mesh, MeshStandardMaterial } from 'three';
import { FIELDS } from '../../src/tracks/mapileng/floraPlaces';
import { MaPiLeng } from '../../src/tracks/MaPiLeng';
import { valueNoise } from '../../src/world/road/noise';
import type { RoadPath } from '../../src/world/RoadPath';
import type { TerrainQuery } from '../../src/world/types';
import rough from './karstLand.json';

/**
 * The plants of Mã Pì Lèng on a rough land: the heights of docs/WORLD_MAPILENG.md every 8 m (40 m in the distance), with invented
 * beds of rock on the walls and terraces in the fields. The subject of karstLand.test.ts and of /dev/karst.html?plan=/tests/flora/karstLand.ts,
 * for the time before the land is baked, and good for nothing else.
 */
export { flora } from '../../src/tracks/mapileng/flora';
export const track = MaPiLeng;
export const start = 60;

interface Heights {
  x0: number;
  z0: number;
  cell: number;
  nx: number;
  nz: number;
  y: Float32Array;
}

/** Steps between neighbours in fifths of a metre, low bytes first, deflated. */
async function unpack({ data, ...grid }: (typeof rough)['near']): Promise<Heights> {
  const packed = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
  const bytes = new Uint8Array(await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
  const n = grid.nx * grid.nz;
  const y = new Float32Array(n);
  for (let i = 0, sum = 0; i < n; i++) {
    const step = ((bytes[i] | (bytes[n + i] << 8)) << 16) >> 16;
    sum = i % grid.nx ? sum + step : step;
    y[i] = sum / 5;
  }
  return { ...grid, y };
}
const [near, far] = await Promise.all([unpack(rough.near), unpack(rough.far)]);

const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
const smooth = (a: number, b: number, v: number): number => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
function sample({ x0, z0, cell, nx, nz, y }: Heights, x: number, z: number): number {
  const u = clamp((x - x0) / cell, 0, nx - 1.001);
  const v = clamp((z - z0) / cell, 0, nz - 1.001);
  const [i, j] = [Math.floor(u), Math.floor(v)];
  const [fu, fv] = [u - i, v - j];
  const k = j * nx + i;
  return (y[k] * (1 - fu) + y[k + 1] * fu) * (1 - fv) + (y[k + nx] * (1 - fu) + y[k + nx + 1] * fu) * fv;
}
const inNear = (x: number, z: number): number => Math.min(x - near.x0, z - near.z0, near.x0 + (near.nx - 1) * near.cell - x, near.z0 + (near.nz - 1) * near.cell - z);

export function createTerrain(path: RoadPath): TerrainQuery {
  const at = { x: 0, y: 0, z: 0 };
  const base = (x: number, z: number): number => {
    const k = smooth(0, 80, inNear(x, z));
    return k <= 0 ? sample(far, x, z) : k >= 1 ? sample(near, x, z) : sample(far, x, z) * (1 - k) + sample(near, x, z) * k;
  };
  /** 0..1 how steep the rough land is: 1 on the walls. */
  const wallness = (x: number, z: number): number => smooth(0.8, 1.6, Math.hypot(base(x + 6, z) - base(x - 6, z), base(x, z + 6) - base(x, z - 6)) / 12);
  const heightAt = (x: number, z: number): number => {
    let y = base(x, z);
    const n = path.nearest(x, z, 95);
    const steep = wallness(x, z);
    if (steep > 0.02) {
      // Beds of limestone some four metres thick: a step, a ledge, a step.
      const bed = 3.2 + 2.4 * valueNoise(x * 0.011 + 5, z * 0.011 + 8);
      const phase = (y + 5 * valueNoise(x * 0.02, z * 0.02)) / bed;
      const f = phase - Math.floor(phase);
      y += steep * 0.8 * bed * (smooth(0.45, 1, f) - f) + steep * 3 * (valueNoise(x * 0.17 + 4, z * 0.17 + 9) - 0.5);
    }
    y += 1.1 * (valueNoise(x * 0.09 + 3, z * 0.09 + 8) - 0.5);
    if (!n) return y;
    const { s, d } = n;
    const side = d < 0 ? 'left' : 'right';
    if (FIELDS.some((f) => f.side === side && s > f.from && s < f.to && Math.abs(d) > f.near && Math.abs(d) < f.far)) {
      const f = y / 1.4 - Math.floor(y / 1.4);
      y = 1.4 * (Math.floor(y / 1.4) + 0.1 * f + 0.9 * smooth(0.72, 1, f));
    }
    const out = Math.abs(d) - path.lookup(side === 'left' ? path.halfLeft : path.halfRight, s) - track.shoulder;
    if (out > 16) return y;
    const wall = path.wallHeight(s, side);
    path.toWorld(s, 0, at);
    if (out < 0.2) return at.y - 0.6;
    const foot = wall > 0.4 ? wall * 0.16 + 0.9 : 0.3;
    const edge = at.y + (wall > 0.4 ? wall * smooth(0, foot, out) + 0.25 * Math.max(0, out - foot) : -0.12 - 0.15 * out);
    return edge + (y - edge) * smooth(foot + 0.8, 14, out);
  };
  const slope = (x: number, z: number): number => Math.hypot(heightAt(x + 1.5, z) - heightAt(x - 1.5, z), heightAt(x, z + 1.5) - heightAt(x, z - 1.5)) / 3;
  return {
    heightAt,
    normalAt: (x, z, out) => out.set(heightAt(x - 1.5, z) - heightAt(x + 1.5, z), 3, heightAt(x, z - 1.5) - heightAt(x, z + 1.5)).normalize(),
    masksAt(x, z, out) {
      const steep = slope(x, z);
      const knots = smooth(0.72, 0.84, valueNoise(x * 0.045 + 31, z * 0.045 + 12));
      const scree = smooth(0.66, 0.8, valueNoise(x * 0.02 + 91, z * 0.02 + 2)) * smooth(0.35, 0.6, steep);
      const rock = Math.max(smooth(0.95, 1.5, steep), 0.8 * knots * smooth(0.1, 0.3, steep));
      return Object.assign(out, { forest: (1 - rock) * (1 - scree) * smooth(0.2, 0.5, valueNoise(x * 0.012 + 60, z * 0.012 + 60)), rock, sand: scree, flow: smooth(0.62, 0.9, valueNoise(x * 0.02 + 70, z * 0.02)) });
    },
  };
}

/** Plain ground: straw, earth in the fields, grey stone where it is steep. */
export function createGround(path: RoadPath, terrain: TerrainQuery): Mesh {
  const position: number[] = [];
  const colour: number[] = [];
  const index: number[] = [];
  const mask = { forest: 0, rock: 0, sand: 0, flow: 0 };
  const sheet = (x0: number, z0: number, step: number, w: number, h: number, hole: (x: number, z: number) => boolean): void => {
    const first = position.length / 3;
    for (let j = 0; j <= h; j++) {
      for (let i = 0; i <= w; i++) {
        const [x, z] = [x0 + i * step, z0 + j * step];
        position.push(x, terrain.heightAt(x, z), z);
        const m = terrain.masksAt(x, z, mask);
        const n = path.nearest(x, z, 95);
        const asphalt = n && Math.abs(n.d) < 6.4;
        const field = n && FIELDS.some((f) => f.side === (n.d < 0 ? 'left' : 'right') && n.s > f.from && n.s < f.to && Math.abs(n.d) > f.near && Math.abs(n.d) < f.far);
        const v = 0.75 + 0.5 * valueNoise(x * 0.3, z * 0.3);
        const soil = field ? [0.15, 0.085, 0.052] : [0.2, 0.165, 0.085];
        const grey = 0.2 + 0.1 * valueNoise(x * 0.05 + 7, z * 0.05);
        const stone = Math.max(m.rock, 0.6 * m.sand);
        colour.push(...(asphalt ? [0.06, 0.06, 0.062] : [0, 1, 2].map((q) => (soil[q] * (1 - stone) + grey * [0.98, 1, 1.02][q] * stone) * v)));
        if (i < w && j < h && !hole(x, z)) {
          const a = first + j * (w + 1) + i;
          index.push(a, a + w + 1, a + 1, a + 1, a + w + 1, a + w + 2);
        }
      }
    }
  };
  const [w, h] = [(near.nx - 1) * near.cell, (near.nz - 1) * near.cell];
  const step = 4;
  sheet(near.x0, near.z0, step, Math.floor(w / step), Math.floor(h / step), () => false);
  sheet(far.x0, far.z0, 40, far.nx - 1, far.nz - 1, (x, z) => inNear(x, z) > 0 && inNear(x + 40, z + 40) > 0);
  const land = new BufferGeometry();
  land.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  land.setAttribute('color', new BufferAttribute(new Float32Array(colour), 3));
  land.setIndex(new BufferAttribute(new Uint32Array(index), 1));
  land.computeVertexNormals();
  const mesh = new Mesh(land, new MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
  mesh.name = 'rough-land';
  mesh.receiveShadow = true;
  return mesh;
}
