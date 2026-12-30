import { BufferAttribute, BufferGeometry, IcosahedronGeometry, Vector3 } from 'three';
import { createRandom, hash1 } from '../road/noise';
import type { TerrainQuery } from '../types';
import type { Fall, Reach, Row } from './streamCourse';
import { halfWidthAt, type Knob } from './streamSplit';

type Ground = Pick<TerrainQuery, 'heightAt'>;

/** Share of the sun and of the sky that reaches a place, 0..1 each. */
export type Light = (x: number, y: number, z: number) => readonly [sun: number, sky: number];

/** What the surface of a vertex is; the shader blends between them. */
export const KIND = { channel: 0, brook: 1, rock: 2 } as const;

/** Collects the vertices of many pieces for one draw call. */
export class MeshParts {
  private readonly values: Record<string, number[]> = {};
  private readonly index: number[] = [];
  private count = 0;

  constructor(private readonly sizes: Record<string, number>) {
    for (const name in sizes) this.values[name] = [];
  }

  get triangles(): number {
    return this.index.length / 3;
  }

  vertex(values: Record<string, readonly number[]>): number {
    for (const name in this.sizes) for (let i = 0; i < this.sizes[name]; i++) this.values[name].push(values[name][i]);
    return this.count++;
  }

  /** Corners against the clock, seen from the front. */
  quad(a: number, b: number, c: number, d: number): void {
    this.index.push(a, b, c, a, c, d);
  }

  build(normals: boolean): BufferGeometry {
    const g = new BufferGeometry();
    for (const name in this.sizes) g.setAttribute(name, new BufferAttribute(new Float32Array(this.values[name]), this.sizes[name]));
    g.setIndex(this.count > 65535 ? new BufferAttribute(new Uint32Array(this.index), 1) : new BufferAttribute(new Uint16Array(this.index), 1));
    if (normals) g.computeVertexNormals();
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }
}

/** Layout of the running water and of the wet rock behind falls. */
export const BED_SIZES = { position: 3, aWay: 4, aFlow: 4, aLight: 2 };
/** Layout of the falling water. */
export const FALL_SIZES = { position: 3, normal: 3, aDown: 3, aPlace: 4, aShape: 4, aLight: 2 };

/** Metres of wet bank beside the water. */
const bankOf = (row: Row, channel: boolean): number => (channel ? 0.18 + row.half * 0.3 : 0.55 + Math.min(1.6, row.half * 0.4));

/** Leaves out rows that a straight piece shows just as well; far from the road that is most of them. */
function thin(rows: Row[], scale: number): Row[] {
  const kept: Row[] = [rows[0]];
  for (let i = 0; i < rows.length - 1; ) {
    const a = rows[i];
    const far = Math.min(a.road, 600);
    const longest = (1.4 + far * 0.035) * scale;
    const slack = (0.03 + far * 0.0009) * scale;
    let j = i + 1;
    while (j < rows.length - 1 && rows[j + 1].s - a.s < longest) {
      const b = rows[j + 1];
      let fits = true;
      for (let k = i + 1; k <= j && fits; k++) {
        const t = (rows[k].s - a.s) / (b.s - a.s || 1);
        const off = Math.abs(rows[k].y - a.y - (b.y - a.y) * t) + 0.3 * Math.abs(rows[k].half - a.half - (b.half - a.half) * t) + 0.7 * Math.hypot(rows[k].x - a.x - (b.x - a.x) * t, rows[k].z - a.z - (b.z - a.z) * t);
        fits = off < slack;
      }
      if (!fits) break;
      j++;
    }
    kept.push(rows[j]);
    i = j;
  }
  return kept;
}

/** Splits long reaches into pieces that can be sorted into draw calls. */
export function cutReach(reach: Reach, scale: number): Reach[] {
  const rows = thin(reach.rows, scale);
  const pieces: Reach[] = [];
  let from = 0;
  for (let i = 1; i < rows.length; i++) {
    if (rows[i].s - rows[from].s < 90 && i < rows.length - 1) continue;
    pieces.push({ ...reach, rows: rows.slice(from, i + 1) });
    from = i;
  }
  return pieces;
}

/** How far the water of a row reaches to one side before the land rises out of it. */
function edgeOf(row: Row, side: number, ground: Ground): number {
  for (let k = 1; k < 8; k++) {
    const d = (row.half * k) / 8;
    if (ground.heightAt(row.x - row.dz * side * d, row.z + row.dx * side * d) > row.y + 0.1) return d;
  }
  return row.half;
}

/** Water from bank to bank: five vertices across. The banks lie on the ground and fade out there. */
export function addReach(parts: MeshParts, reach: Reach, ground: Ground, light: Light): void {
  const { rows } = reach;
  const kind = reach.channel ? KIND.channel : KIND.brook;
  const edges = [-1, 1].map((side) => {
    const raw = rows.map((row) => edgeOf(row, side, ground));
    const at = (list: number[], i: number): number => list[Math.max(0, Math.min(list.length - 1, i))];
    const even = (list: number[]): number[] => list.map((d, i) => (at(list, i - 2) + 2 * at(list, i - 1) + 2 * d + 2 * at(list, i + 1) + at(list, i + 2)) / 8);
    return even(even(raw));
  });
  let last: number[] | null = null;
  rows.forEach((row, j) => {
    const bank = bankOf(row, reach.channel);
    const lift = reach.channel ? 0.12 : 0.4 + bank * 0.5;
    const rx = -row.dz;
    const rz = row.dx;
    const [sun, sky] = light(row.x, row.y + 0.5, row.z);
    const now: number[] = [];
    for (const [side, d] of [[-1, 2], [-1, 1], [0, 0], [1, 1], [1, 2]] as const) {
      const edge = edges[side > 0 ? 1 : 0][j];
      let out = d === 2 ? edge + bank : d * edge;
      // Not up a steep wall.
      while (d === 2 && out > edge + 0.1 && ground.heightAt(row.x + rx * side * out, row.z + rz * side * out) > row.y + lift) out -= bank / 5;
      const x = row.x + rx * side * out;
      const z = row.z + rz * side * out;
      const y = d === 2 ? Math.max(row.y - 1.5, Math.min(row.y + lift, ground.heightAt(x, z)) + 0.03) : row.y;
      // The shader sees the edge of the water at `half`, wherever the land has put it.
      const across = side * (d === 2 ? row.half + bank : d * row.half);
      now.push(parts.vertex({ position: [x, y, z], aWay: [row.s, across, row.half, kind], aFlow: [row.dx, row.dz, row.speed * (0.7 + 0.3 * reach.flow), Math.min(1, row.white * (0.75 + 0.25 * reach.flow))], aLight: [sun, sky] }));
    }
    if (last) for (let k = 0; k < 4; k++) parts.quad(last[k], last[k + 1], now[k + 1], now[k]);
    last = now;
  });
}

const bump = (x: number, y: number): number => {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const f = x - i;
  const g = y - j;
  const at = (a: number, b: number): number => hash1(a * 57.3 + b * 131.9);
  const u = f * f * (3 - 2 * f);
  const v = g * g * (3 - 2 * g);
  return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
};

/** How far the rock stands out before the middle line of the fall, for a row and a place beside that line. */
export type RockFace = (row: number, side: number) => number;

/** The land behind a fall, with some relief of its own and the ledges that split the water. */
export function rockFace(fall: Fall, knobs: readonly Knob[], ground: Ground, seed: number): RockFace {
  const { rows, height, dx, dz } = fall;
  if (height <= 3) return () => -0.02;
  return (j, side) => {
    const row = rows[j];
    const x = row.rockX - dz * side;
    const z = row.rockZ + dx * side;
    const v = row.way / fall.length;
    const half = halfWidthAt(fall, v);
    // The cliff beside the middle stands a little further out or in.
    let before = ground.heightAt(x - dx * 4, z - dz * 4) - row.rockY;
    let out = before < 0 ? -4 : 4;
    for (let o = -3.5; o <= 4; o += 0.5) {
      const now = ground.heightAt(x + dx * o, z + dz * o) - row.rockY;
      if (before >= 0 && now < 0) {
        out = o - 0.5 + (0.5 * before) / (before - now);
        break;
      }
      before = now;
    }
    const along = Math.min(1, Math.abs(side) / (half + 1.2 + 0.05 * height));
    out += (bump(side / 2.6 + seed * 3.1, row.way / 1.9) * 0.55 + bump(side / 1.1 + 9, row.way / 0.8 + seed) * 0.25) * (1 - along ** 4) * Math.min(1, height / 12) - 0.05 - 0.5 * along ** 6;
    for (const k of knobs) {
      const a = (side / half - k.u) / (k.r * 1.25);
      const b = ((v - k.v) * fall.length) / (0.5 + k.r * half * 0.9);
      // Flat on top, falling back below.
      out += Math.max(0, 1 - a * a) * (b < 0 ? Math.exp(-b * b * 9) : Math.exp(-b * 0.9)) * Math.min(1.1, 0.35 + k.r * half * 0.4);
    }
    // At the foot the land turns level: there the rock must not lie over the pool.
    return Math.min(out, 0.1 + 0.6 * (row.rockY - rows[rows.length - 1].rockY));
  };
}

/** How much coarser a fall may be: nobody comes nearer to it than the road does. */
const coarseness = (fall: Fall): number => (fall.height <= 3 || fall.road < 110 ? 1 : fall.road < 280 ? 2 : 3);

/** The dark wet rock that the water falls down. */
export function addWetRock(parts: MeshParts, fall: Fall, face: RockFace, light: Light): void {
  const { rows, height, dx, dz } = fall;
  const big = height > 3;
  const coarse = coarseness(fall);
  const columns = big ? 12 / coarse : 3;
  const step = (height > 25 ? 1 : 2) * coarse;
  let last: number[] | null = null;
  for (let j = 0; j < rows.length; j = j < rows.length - 1 ? Math.min(rows.length - 1, j + step) : rows.length) {
    const row = rows[j];
    const half = halfWidthAt(fall, row.way / fall.length);
    const reach = half + (big ? 1.2 + 0.05 * height : 0.25);
    const [sun, sky] = light(row.x + dx, row.y + 0.5, row.z + dz);
    const now: number[] = [];
    for (let i = 0; i <= columns; i++) {
      const side = ((i / columns) * 2 - 1) * reach;
      const out = face(j, side);
      now.push(parts.vertex({
        position: [row.rockX - dz * side + dx * out, row.rockY + (j === 0 ? 0.05 : 0), row.rockZ + dx * side + dz * out],
        aWay: [row.way, side, reach, KIND.rock], aFlow: [dx, dz, fall.channel ? 0 : 1, half / reach], aLight: [sun, sky],
      }));
    }
    if (last) for (let k = 0; k < columns; k++) parts.quad(last[k], last[k + 1], now[k + 1], now[k]);
    last = now;
  }
}

/**
 * The hull in which the falling water is drawn: bent round the front like half a tube, so that it has a side too. It
 * lies over the rock; where a ledge throws the water out, it falls on straight down from there.
 */
export function addFall(parts: MeshParts, fall: Fall, face: RockFace, slot: number, light: Light): void {
  const { rows, height, length } = fall;
  const coarse = coarseness(fall);
  const columns = Math.ceil((height > 8 ? 10 : height > 2.5 ? 6 : 3) / coarse);
  const right = new Vector3(-fall.dz, 0, fall.dx);
  const down = new Vector3();
  const normal = new Vector3();
  const out = new Vector3(fall.dx, 0, fall.dz);
  const thrown = new Array<number>(columns + 1).fill(-Infinity);
  let last: number[] | null = null;
  rows.forEach((row, j) => {
    if (j % coarse && j < rows.length - 1) return;
    const a = rows[Math.max(0, j - 1)];
    const b = rows[Math.min(rows.length - 1, j + 1)];
    down.set(b.x - a.x, b.y - a.y, b.z - a.z).normalize();
    normal.crossVectors(right, down);
    if (normal.dot(out) < 0) normal.negate();
    normal.normalize();
    const v = row.way / length;
    const half = halfWidthAt(fall, v);
    const free = Math.hypot(row.x - row.rockX, row.z - row.rockZ);
    const thick = Math.min(0.35 + half * 0.45, 0.07 + (fall.channel ? 0.05 : 0.17) * Math.sqrt(row.way) + 0.25 * Math.min(1.5, free));
    const [sun, sky] = light(row.x + fall.dx * 1.5, row.y, row.z + fall.dz * 1.5);
    const now: number[] = [];
    for (let i = 0; i <= columns; i++) {
      // Columns crowd towards the sides, where the hull bends back.
      const u = Math.sin((i / columns - 0.5) * Math.PI);
      const w = Math.sqrt(Math.max(0, 1 - u * u)) * thick;
      const side = u * half;
      // Metres out from the lip, of the line in the middle, of the rock here, and of the water that comes from above.
      const from = (row.x - rows[0].x) * fall.dx + (row.z - rows[0].z) * fall.dz;
      const rock = (row.rockX - rows[0].x) * fall.dx + (row.rockZ - rows[0].z) * fall.dz + face(j, side) + 0.1;
      // Where the land stands far out beside the fall there is no water.
      const free = 1 - Math.min(1, Math.max(0, rock - from - 1.2));
      thrown[i] = Math.max(from, j > 0 && j < rows.length - 1 ? Math.min(rock, from + 2.2) : from, thrown[i]);
      const more = thrown[i] - from;
      const p = [row.x + right.x * side + normal.x * (w - thick * 0.4) + fall.dx * more, row.y + normal.y * (w - thick * 0.4), row.z + right.z * side + normal.z * (w - thick * 0.4) + fall.dz * more];
      now.push(parts.vertex({
        position: p, normal: normal.toArray(), aDown: down.toArray(), aPlace: [side, row.way, w, slot], aShape: [half, length, thick, fall.flow * free], aLight: [sun, sky],
      }));
    }
    if (last) for (let k = 0; k < columns; k++) parts.quad(last[k], last[k + 1], now[k + 1], now[k]);
    last = now;
  });
}

/** A loose stone in or beside the water. */
export interface Stone {
  x: number;
  /** Height of the water it lies in. */
  y: number;
  z: number;
  dx: number;
  dz: number;
  size: number;
  /** How fast the water goes round it, 0..1; 0 on the bank. */
  swift: number;
  /** Metres the water sinks per metre behind it. */
  slope: number;
  sun: number;
  sky: number;
  seed: number;
}

/** Stones along the brook: big ones where it is steep and at the rims of pools, small ones everywhere. */
export function scatterStones(reach: Reach, ground: Ground, light: Light, seed: number, density: number): Stone[] {
  if (reach.channel) return [];
  const random = createRandom(seed * 31337 + 5);
  const stones: Stone[] = [];
  const { rows } = reach;
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    if (row.road > 95) continue;
    const length = row.s - rows[i - 1].s;
    const rate = (0.55 + 0.9 * Math.min(1, row.white * 2)) * Math.min(1.6, 0.5 + row.half * 0.3) * density;
    let n = length * rate;
    for (; n > 0; n--) {
      if (n < 1 && random() > n) break;
      const bank = random();
      // Most lie along the edges, a few in the middle.
      const d = (random() < 0.5 ? -1 : 1) * row.half * (bank < 0.3 ? Math.sqrt(random()) * 0.8 : 0.85 + random() * 0.45);
      const x = row.x - row.dz * d - row.dx * random() * length;
      const z = row.z + row.dx * d - row.dz * random() * length;
      const size = Math.min(row.half * 0.55 + 0.12, 0.16 + 0.75 * random() ** 2.6 * (0.7 + 0.5 * Math.min(2, row.half)));
      const land = ground.heightAt(x, z);
      const outside = Math.abs(d) > row.half || land > row.y + 0.1;
      const y = outside ? Math.max(row.y, Math.min(row.y + 0.7, land)) : row.y;
      // Its ring of foam needs water round it.
      let room = Math.min(1, Math.max(0, 0.3 + (row.half - Math.abs(d)) / size));
      for (const [down, side] of [[2.6, 0], [0.8, 1.5], [0.8, -1.5]]) {
        if (ground.heightAt(x + (row.dx * down - row.dz * side) * size, z + (row.dz * down + row.dx * side) * size) > row.y + 0.15) room *= 0.35;
      }
      const [sun, sky] = light(x, y + 0.5, z);
      let j = i;
      while (j < rows.length - 1 && rows[j].s - row.s < 1 + size * 2.5) j++;
      const slope = Math.min(1, Math.max(0, (row.y - rows[j].y) / Math.max(0.5, rows[j].s - row.s)));
      stones.push({ x, y, z, dx: row.dx, dz: row.dz, size, swift: outside ? 0 : room * Math.min(1, row.speed / 2.6), slope, sun, sky, seed: random() });
    }
  }
  return stones;
}

/** One stone with y = 0 at the water line, and the flat ring of foam that the water draws round it and behind it. */
export function stoneGeometry(): BufferGeometry {
  const stone = new IcosahedronGeometry(1, 2);
  const p = stone.attributes.position;
  const position: number[] = [];
  const normal: number[] = [];
  const foam: number[] = [];
  const v = new Vector3();
  // A boulder is a ball with worn flats.
  const random = createRandom(4021);
  const flats = Array.from({ length: 9 }, () => ({ n: new Vector3(random() - 0.5, random() - 0.35, random() - 0.5).normalize(), d: 0.62 + 0.24 * random() }));
  const shape = (o: Vector3): Vector3 => {
    for (const { n, d } of flats) {
      const over = o.dot(n) - d;
      if (over > 0) o.addScaledVector(n, -over * 0.85);
    }
    return o.multiplyScalar(1 + 0.05 * Math.sin(o.x * 5.1 + 1) * Math.cos(o.z * 4.7)).multiply(new Vector3(1.12, 0.8, 1.2)).add(new Vector3(0, 0.1, 0));
  };
  for (let i = 0; i < p.count; i++) {
    shape(v.fromBufferAttribute(p, i));
    position.push(v.x, v.y, v.z);
    foam.push(0);
  }
  const g = new BufferGeometry();
  // Smooth normals: the same corner appears in several faces.
  const sums = new Map<string, Vector3>();
  const key = (i: number): string => `${position[i * 3].toFixed(3)},${position[i * 3 + 1].toFixed(3)},${position[i * 3 + 2].toFixed(3)}`;
  for (let i = 0; i < p.count; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => new Vector3().fromArray(position, (i + k) * 3));
    const n = b.sub(a).cross(c.sub(a));
    for (let k = 0; k < 3; k++) sums.set(key(i + k), (sums.get(key(i + k)) ?? new Vector3()).add(n));
  }
  for (let i = 0; i < p.count; i++) normal.push(...sums.get(key(i))!.clone().normalize().toArray());
  // The ring: four quads in the plane of the water, long behind the stone (+z is downstream).
  const xs = [-2, 0, 2];
  const zs = [-1.7, 0.6, 4.6];
  for (let i = 0; i < 2; i++) {
    for (let j = 0; j < 2; j++) {
      for (const [a, b] of [[0, 0], [0, 1], [1, 1], [0, 0], [1, 1], [1, 0]]) {
        position.push(xs[i + a], 0.03, zs[j + b]);
        normal.push(0, 1, 0);
        foam.push(1);
      }
    }
  }
  g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3));
  g.setAttribute('aFoam', new BufferAttribute(new Float32Array(foam), 1));
  stone.dispose();
  return g;
}
