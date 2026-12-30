import { Matrix4, Quaternion, Vector3 } from 'three';
import type { Side } from '../../tracks/types';
import type { CoastPoint, LooseModels, LooseRocks, RockKit } from '../plans/rocks';
import type { RoadPath } from '../RoadPath';
import { createRandom, smooth, valueNoise } from '../road/noise';
import type { TerrainMasks, TerrainQuery, WorldContext } from '../types';

type SideSign = -1 | 1;

/** The entry of a list that may be shorter than the composition would like. */
const nth = (list: readonly string[], i: number): string => list[i % list.length];

/** Visible size decides how far away a rock is still drawn. */
export interface LooseSpec {
  name: string;
  /** Largest half width in metres. */
  radius: number;
  height: number;
  /** The lowest point of the rock in each of eight directions: x, y, z. All of them have to be in the ground. */
  base: Float32Array;
}

/** Lowest vertex per direction, without the middle, which always stands in the ground. */
export function basePoints(position: Float32Array, radius: number): Float32Array {
  const out = new Float32Array(24);
  const low = new Float32Array(8).fill(Infinity);
  for (let i = 0; i < position.length; i += 3) {
    const x = position[i];
    const z = position[i + 2];
    if (Math.hypot(x, z) < 0.35 * radius || position[i + 1] >= low[((Math.atan2(z, x) / (Math.PI * 2) + 1) * 8) & 7]) continue;
    const a = ((Math.atan2(z, x) / (Math.PI * 2) + 1) * 8) & 7;
    low[a] = position[i + 1];
    out[a * 3] = x;
    out[a * 3 + 1] = position[i + 1];
    out[a * 3 + 2] = z;
  }
  return out;
}

type View = { sign: number; from: number; to: number; drop?: number };

/** Highest something may stand at a place beside the road without cutting into a view, as an absolute height. */
export function viewCeiling(path: RoadPath, views: readonly View[], s: number, d: number): number {
  const side: SideSign = d < 0 ? -1 : 1;
  let limit = Infinity;
  for (const { sign, from, to, drop } of views) {
    if (sign !== side || s <= from - 25 || s >= to + 25 || Math.abs(d) >= 160) continue;
    // Without an angle half a metre above the road; otherwise the line of sight that sinks from the driver's eye.
    const above = drop === undefined ? 0.5 : 2.3 - Math.tan((drop * Math.PI) / 180) * Math.abs(d);
    limit = Math.min(limit, path.lookup(path.y, s) + above);
  }
  return limit;
}

type Emit = (kind: number, matrix: Matrix4, center: Vector3, radius: number) => void;

/** The names of a set in the order in which its rocks are numbered. */
export function rockNames(m: LooseModels): string[] {
  return [...new Set([m.small, m.middle, m.large, m.slabs, m.shore ?? [], m.stacks ?? [], m.others ?? []].flat())];
}

/** Decides where loose rocks lie. Everything is deterministic and sunk into the ground. */
export class Scatter {
  private readonly random = createRandom(90211);
  private readonly masks: TerrainMasks = { forest: 0, rock: 0, sand: 0, flow: 0 };
  private readonly normal = new Vector3();
  private readonly turn = new Quaternion();
  private readonly tilt = new Quaternion();
  private readonly up = new Vector3(0, 1, 0);
  private readonly point = new Vector3();
  private readonly path: RoadPath;
  private readonly terrain: TerrainQuery;
  private readonly views: readonly View[];
  /** Occupied discs in a coarse grid: x, z, radius. */
  private readonly taken = new Map<number, number[]>();

  constructor(
    ctx: WorldContext,
    private readonly plan: LooseRocks,
    private readonly specs: readonly LooseSpec[],
    private readonly emit: Emit,
  ) {
    this.path = ctx.path;
    this.terrain = ctx.terrain;
    this.views = (plan.views ?? ctx.path.def.views ?? []).map((v) => ({ ...v, sign: v.side === 'left' ? -1 : 1 }));
  }

  run(): void {
    const { plan } = this;
    for (const group of plan.groups ?? []) this.group(...group);
    plan.compose?.(this.kit());
    if (plan.slopes !== null) this.slopes(plan.slopes ?? {});
    if (plan.coast) this.shore(plan.coast);
  }

  private kit(): RockKit {
    const random = createRandom(41077);
    return {
      path: this.path,
      terrain: this.terrain,
      random,
      group: (...group) => this.group(...group),
      lay: (name, x, z, { scale = 1, yaw, lean = 0.5, sink = 0.15 } = {}) => {
        const kind = this.kind(name);
        const spec = this.specs[kind];
        if (!spec) throw new Error(`No rock ${name} in ${this.plan.models.model}`);
        const r = spec.radius * scale;
        const near = this.path.nearest(x, z, 170);
        if (near) {
          const half = this.path.lookup(near.d < 0 ? this.path.halfLeft : this.path.halfRight, near.s) + this.path.def.shoulder;
          if (Math.abs(near.d) < half + r + 0.6) return false;
          if (this.terrain.heightAt(x, z) + spec.height * scale > this.ceiling(near.s, near.d)) return false;
        }
        if (!this.free(x, z, r * 0.7)) return false;
        const turn = random() * 6.28;
        return this.place(kind, x, z, scale, yaw ?? (this.plan.models.slabs.includes(name) ? this.downhill(x, z) : turn), lean, sink);
      },
    };
  }

  private kind(name: string): number {
    return this.specs.findIndex((spec) => spec.name === name);
  }

  private pick(names: readonly string[]): number {
    return this.kind(names[Math.floor(this.random() * names.length)]);
  }

  private free(x: number, z: number, r: number): boolean {
    const cell = 24;
    const cx = Math.floor(x / cell);
    const cz = Math.floor(z / cell);
    for (let i = -1; i <= 1; i++) {
      for (let k = -1; k <= 1; k++) {
        const list = this.taken.get((cx + i) * 100003 + cz + k);
        if (!list) continue;
        for (let n = 0; n < list.length; n += 3) if (Math.hypot(list[n] - x, list[n + 1] - z) < (list[n + 2] + r) * 0.72) return false;
      }
    }
    const key = cx * 100003 + cz;
    const list = this.taken.get(key);
    if (list) list.push(x, z, r);
    else this.taken.set(key, [x, z, r]);
    return true;
  }

  /** `lean` 0 keeps the rock upright, 1 lies it on the slope. `yaw` turns its long side; the front of slabs looks downhill. */
  private place(kind: number, x: number, z: number, scale: number, yaw: number, lean: number, sink: number, atY?: number): boolean {
    const spec = this.specs[kind];
    const r = spec.radius * scale;
    this.terrain.normalAt(x, z, this.normal);
    this.normal.lerp(this.up, 1 - lean).normalize();
    this.tilt.setFromUnitVectors(this.up, this.normal);
    this.turn.setFromAxisAngle(this.up, yaw).premultiply(this.tilt);
    const size = new Vector3(scale, scale * (0.88 + 0.24 * this.random()), scale);
    const center = new Vector3(x, (atY ?? this.terrain.heightAt(x, z)) - sink * spec.height * scale, z);
    // Lower it until no side hangs in the air. What the sea hides may stay open.
    let gap = 0;
    for (let i = 0; i < spec.base.length; i += 3) {
      const q = this.point.fromArray(spec.base, i).multiply(size).applyQuaternion(this.turn).add(center);
      gap = Math.max(gap, q.y - Math.max(-0.4, this.terrain.heightAt(q.x, q.z)) + 0.06);
    }
    if (gap > 0.62 * spec.height * scale) return false;
    center.y -= gap;
    this.emit(kind, new Matrix4().compose(center, this.turn, size), center, r);
    return true;
  }

  /** Direction in which the ground falls, as a yaw for slabs (their front is +z in the model). */
  private downhill(x: number, z: number): number {
    this.terrain.normalAt(x, z, this.normal);
    return Math.atan2(this.normal.x, this.normal.z);
  }

  /** Highest a rock may stand here without cutting into a view, as an absolute height. */
  private ceiling(s: number, d: number): number {
    return viewCeiling(this.path, this.views, s, d);
  }

  /** Keeps everything laid from now on out of a disc. */
  reserve(x: number, z: number, r: number): void {
    // Large discs as rings of small ones, because the grid only looks at its neighbour cells.
    const rings = Math.ceil(r / 9);
    for (let k = 0; k < rings; k++) {
      const out = rings === 1 ? 0 : (r * k) / rings;
      const n = k === 0 ? 1 : Math.ceil((out * 6.28) / 12);
      for (let i = 0; i < n; i++) this.free(x + Math.cos((i / n) * 6.28) * out, z + Math.sin((i / n) * 6.28) * out, Math.min(r, 9));
    }
  }

  /** One big rock leaning against another, three or four at their feet, crumbs around them. */
  private group(s: number, name: Side, off: number, size: number, seed: number): void {
    const { small, middle, large, slabs } = this.plan.models;
    const side: SideSign = name === 'left' ? -1 : 1;
    const random = createRandom(seed * 7919);
    const p = { x: 0, y: 0, z: 0 };
    const half = this.path.lookup(side < 0 ? this.path.halfLeft : this.path.halfRight, s) + this.path.def.shoulder;
    const wall = this.path.wallHeight(s, name);
    this.path.toWorld(s, side * (half + off + wall * 0.2), p);
    const heading = this.path.lookup(this.path.heading, s);
    const lay = (kind: string, along: number, out: number, scale: number, lean: number, sink: number, yaw = random() * 6.28): void => {
      const x = p.x - Math.sin(heading) * along + Math.cos(heading) * side * out;
      const z = p.z - Math.cos(heading) * along - Math.sin(heading) * side * out;
      const k = this.kind(kind);
      const r = this.specs[k].radius * scale;
      const near = this.path.nearest(x, z, 60);
      if (near && Math.abs(near.d) < half + r + 0.6) return;
      if (near && this.terrain.heightAt(x, z) + this.specs[k].height * scale > this.ceiling(near.s, near.d)) return;
      if (!this.free(x, z, r * 0.7)) return;
      this.place(k, x, z, scale, yaw, lean, sink);
    };
    const big = seed % 3 === 0 ? large[0] : seed % 3 === 1 ? nth(large, 1) : nth(middle, 1);
    // Every other group rests against a ledge of the bedrock behind it.
    if (seed % 2 === 0) lay(seed % 4 ? nth(slabs, 2) : nth(slabs, 1), -1.5, 8.2 * size, 0.85 * size, 0.8, 0.12, this.downhill(p.x, p.z));
    lay(big, 0, 1.5, size, 0.25, 0.12);
    lay(seed % 2 ? nth(middle, 1) : large[0], 4.6 * size, 2.4 + random(), 0.72 * size, 0.4, 0.15);
    lay(middle[0], -3.9 * size, 0.6, 0.95 * size, 0.4, 0.15);
    lay(middle[0], 2.2 * size, -1.4, 0.62 * size, 0.5, 0.2);
    for (let i = 0; i < 7; i++) {
      const a = random() * 6.28;
      const r = (3 + random() * 5) * size;
      lay(random() < 0.5 ? small[0] : nth(small, 1), Math.cos(a) * r, Math.sin(a) * r * 0.7, 0.6 + random() * 0.8, 0.6, 0.22);
    }
  }

  /** Walks over the slopes on both sides of the road and drops rock where the terrain says rock or running water. */
  private slopes({ density = 1, size: grow = 1, reach = 150 }: NonNullable<LooseRocks['slopes']>): void {
    const { path, random } = this;
    const { small, middle, large, slabs } = this.plan.models;
    const company = [small[0], nth(small, 1), middle[0]];
    const p = { x: 0, y: 0, z: 0 };
    for (let s = path.sMin + 4; s < path.sMax; s += 3.2) {
      for (const side of [-1, 1] as const) {
        const half = path.lookup(side < 0 ? path.halfLeft : path.halfRight, s) + path.def.shoulder;
        const wall = path.wallHeight(s, side < 0 ? 'left' : 'right');
        for (let n = 0; n < 3; n++) {
          // Dense beside the road, thinning out up and down the slope.
          const out = 2.5 + wall * 0.35 + Math.pow(random(), 1.7) * reach;
          const chance = random();
          const type = random();
          const size = random();
          path.toWorld(s + (random() - 0.5) * 3, side * (half + out), p);
          const m = this.terrain.masksAt(p.x, p.z, this.masks);
          const wet = smooth(0.35, 0.8, m.flow);
          const bare = smooth(0.3, 0.8, m.rock);
          const keep = Math.max(wet * 0.95, bare * 0.62, 0.035 + (out < 30 ? 0.035 : 0));
          const wanted = typeof density === 'number' ? density : density(s, side * (half + out));
          if (chance > keep * wanted || m.sand > 0.4) continue;
          let kind: number;
          let scale: number;
          let lean = 0.5;
          this.terrain.normalAt(p.x, p.z, this.normal);
          const ledge = this.normal.y < 0.88 ? 0.11 : 0;
          if (type < (bare > wet ? 0.42 : ledge)) {
            kind = this.pick(slabs);
            scale = 0.6 + size * 0.7;
            lean = 0.8;
          } else if (type < 0.55) {
            kind = this.pick(small);
            scale = 0.7 + size * 0.9;
          } else if (type < 0.86) {
            kind = this.pick(middle);
            scale = 0.55 + size * 0.7;
          } else {
            kind = this.pick(large);
            scale = 0.6 + size * 0.6;
          }
          scale *= grow;
          this.drop(kind, p.x, p.z, scale, lean, wet > 0.4 ? 0.12 : 0.2, half);
          // Rocks lie in company: smaller ones roll against the lower side of a big one.
          const r = this.specs[kind].radius * scale;
          if (r > 1.1) {
            const down = this.downhill(p.x, p.z);
            const more = 2 + Math.floor(random() * 3);
            for (let i = 0; i < more; i++) {
              const a = down + (random() - 0.5) * 2.4;
              const away = r * (0.95 + random() * 0.7);
              this.drop(this.pick(company), p.x + Math.sin(a) * away, p.z + Math.cos(a) * away, (0.45 + random() * 0.6) * grow, 0.5, 0.2, half);
            }
          }
        }
      }
    }
  }

  private drop(kind: number, x: number, z: number, scale: number, lean: number, sink: number, clearance: number): void {
    const spec = this.specs[kind];
    const r = spec.radius * scale;
    const near = this.path.nearest(x, z, 170);
    if (near) {
      const half = this.path.lookup(near.d < 0 ? this.path.halfLeft : this.path.halfRight, near.s) + this.path.def.shoulder;
      const wall = this.path.wallHeight(near.s, near.d < 0 ? 'left' : 'right');
      if (Math.abs(near.d) < Math.max(half, clearance) + r + 0.8 + wall * 0.3) return;
      if (this.terrain.heightAt(x, z) + spec.height * scale > this.ceiling(near.s, near.d)) return;
    }
    if (!this.free(x, z, r)) return;
    const slab = this.plan.models.slabs.includes(spec.name);
    this.place(kind, x, z, scale, slab ? this.downhill(x, z) + (this.random() - 0.5) * 0.7 : this.random() * 6.28, lean, sink);
  }

  /** Follows the coast and finds the water line of the real ground across it. */
  private shore(coast: readonly CoastPoint[]): void {
    const { random, terrain } = this;
    const { middle, large, shore = [], stacks = shore } = this.plan.models;
    if (!shore.length) return;
    const rolled = [middle[0], nth(middle, 1), large[0], nth(large, 1)];
    for (let i = 0; i < coast.length - 1; i++) {
      const [x0, z0, c0] = coast[i];
      const [x1, z1, c1] = coast[i + 1];
      const length = Math.hypot(x1 - x0, z1 - z0);
      const tx = (x1 - x0) / length;
      const tz = (z1 - z0) / length;
      // The water is on the right hand when walking along the points.
      const sx = -tz;
      const sz = tx;
      for (let t = 0; t < length; t += 8) {
        const c = c0 + ((c1 - c0) * t) / length;
        const x = x0 + tx * t;
        const z = z0 + tz * t;
        const line = this.waterLine(x, z, sx, sz);
        if (line === null) continue;
        const wx = x + sx * line;
        const wz = z + sz * line;
        const face = Math.atan2(sx, sz);
        const sand = terrain.masksAt(wx, wz, this.masks).sand;
        const rocky = c * (1 - 0.9 * smooth(0.2, 0.7, sand));
        // Points where several joints cross run further out; bays between them stay almost empty.
        const point = Math.min(1, smooth(0.35, 0.75, valueNoise(x / 47 + 3, z / 47)) + 0.5 * smooth(1.4, 1.8, c));
        if (random() < rocky * (0.18 + 0.5 * point)) {
          const kind = c > 1.3 && random() < 0.4 ? this.kind(stacks[0]) : this.pick(shore);
          const scale = (0.6 + random() * 0.55) * (0.8 + 0.25 * c) * (1 + 0.45 * smooth(1.4, 1.9, c) * random());
          this.sea(kind, wx, wz, sx, sz, 1 + random() * (4 + 9 * point), scale, face + Math.PI + (random() - 0.5) * 0.9);
        }
        if (c > 0.95 && sand < 0.2 && random() < (c - 0.7) * (0.08 + 0.2 * point)) {
          this.sea(this.kind(random() < (c - 1) * 0.7 ? stacks[0] : shore[0]), wx, wz, sx, sz, 14 + random() * 38, 0.7 + random() * 0.8, random() * 6.28);
        }
        const loose = Math.round(rocky * (1.4 + 4.5 * point) * random());
        for (let n = 0; n < loose; n++) {
          const along = (random() - 0.5) * 12;
          let out = (random() - 0.45) * 16;
          const kind = this.pick(rolled);
          const scale = 0.6 + Math.pow(random(), 1.6) * 1.1;
          // Roll it down to the water: not on the wall above, not on the bottom of the bay.
          for (let k = 0; k < 5; k++) {
            const h = terrain.heightAt(wx + tx * along + sx * out, wz + tz * along + sz * out);
            if (h > 1.9) out += 3;
            else if (h < -1.6 * scale) out -= 2.5;
            else break;
          }
          const bx = wx + tx * along + sx * out;
          const bz = wz + tz * along + sz * out;
          const h = terrain.heightAt(bx, bz);
          const r = this.specs[kind].radius * scale;
          if (h > 2.4 || h < -1.8 * scale) continue;
          // On steep ground the low side decides; under water it is enough to reach below the surface.
          const drown = -0.25 * this.specs[kind].height * scale;
          let y = Math.max(h, drown);
          for (let a = 0; a < 6; a++) y = Math.min(y, Math.max(drown, terrain.heightAt(bx + Math.cos(a * 1.047) * r * 0.7, bz + Math.sin(a * 1.047) * r * 0.7)));
          if (h - y > 1.1 * this.specs[kind].height * scale || !this.free(bx, bz, r)) continue;
          this.place(kind, bx, bz, scale, random() * 6.28, 0, 0.1, y);
        }
      }
    }
  }

  /** Metres from the drawn coast to where the ground dips under the sea, searched 90 m both ways. */
  private waterLine(x: number, z: number, sx: number, sz: number): number | null {
    let before = this.terrain.heightAt(x - sx * 90, z - sz * 90);
    for (let t = -84; t <= 90; t += 6) {
      const h = this.terrain.heightAt(x + sx * t, z + sz * t);
      if (before > 0.2 && h <= 0.2) return t - (6 * (0.2 - h)) / (before - h);
      before = h;
    }
    return null;
  }

  /** Shore outcrops keep their own water line at the sea; from the water line they move out until they stand in it. */
  private sea(kind: number, wx: number, wz: number, sx: number, sz: number, out: number, scale: number, yaw: number): void {
    const r = this.specs[kind].radius * scale;
    for (let k = 0; k < 9; k++) {
      // Where the wall falls straight into deep water the rock stands against its foot.
      const at = k === 8 ? 0.35 * r : out;
      const x = wx + sx * at;
      const z = wz + sz * at;
      const h = this.terrain.heightAt(x, z);
      if (k < 8 && h > 0.9) out += 2.5;
      else if (k < 8 && h < -0.75 * r - 1.5) {
        if (out > 14) return;
        out -= 2;
      } else {
        if (h < 1.5 && this.free(x, z, r * 0.75)) this.place(kind, x, z, scale, yaw, 0, 0, -0.05 - 0.25 * this.random());
        return;
      }
    }
  }
}
