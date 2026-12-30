import { Matrix4, Quaternion, Vector3 } from 'three';
import type { RoadPath } from '../RoadPath';
import type { TerrainQuery } from '../types';

/** How something stands: metres above its ground, radians away from facing the arriving driver, size. */
export interface Stand {
  lift?: number;
  turn?: number;
  scale?: number;
  /** Follow the crossfall of the road (things set into the pavement). */
  banked?: boolean;
}

/** Rows of the ground strip in RoadGenerator, metres outwards from its start. */
const ROWS = [0, 0.7, 1.6, 2.7, 3.9, 5.3];
const UP = new Vector3(0, 1, 0);
const ONE = new Vector3(1, 1, 1);

/** Test pages without the land answer 0 away from the road; real land does so nowhere for long. */
function hasLand(path: RoadPath, terrain: TerrainQuery): boolean {
  const p = new Vector3();
  for (let s = path.sMin; s <= path.sMax; s += 400) {
    for (const d of [-900, -400, 400, 900]) {
      path.toWorld(s, d, p);
      if (!path.nearest(p.x, p.z, 250) && terrain.heightAt(p.x, p.z) !== 0) return true;
    }
  }
  return false;
}

/** Where things stand: road coordinates and the ground one really sees there, from the barrier to the hillside. */
export class Site {
  /** False in test pages without the land; then everything uses its designed height. */
  readonly landed: boolean;
  private readonly p = new Vector3();
  private readonly q = new Quaternion();

  constructor(
    readonly path: RoadPath,
    readonly terrain: TerrainQuery,
  ) {
    this.landed = hasLand(path, terrain);
  }

  /** Height of the land, or `designed` while there is none. */
  land(x: number, z: number, designed = 0): number {
    return this.landed ? this.terrain.heightAt(x, z) : designed;
  }

  /** Distance from the centreline to the barrier face. */
  edge(s: number, side: number): number {
    const p = this.path;
    return p.lookup(side < 0 ? p.halfLeft : p.halfRight, s) + p.def.shoulder;
  }

  heading(s: number): number {
    return this.path.lookup(this.path.heading, s);
  }

  /** Visible ground at road coordinates. Mirrors the strip that RoadGenerator lays between barrier and hillside. */
  ground(s: number, d: number): number {
    const { path, p } = this;
    const side = d < 0 ? -1 : 1;
    const e = this.edge(s, side);
    const off = Math.abs(d) - e;
    path.toWorld(s, d, p);
    if (off <= 0) return p.y;
    path.toWorld(s, side * e, p);
    const edgeY = p.y;
    const name = side < 0 ? 'left' : 'right';
    const wall = path.wallHeight(s, name);
    const isWall = wall > 0.4;
    const start = isWall ? (path.barrierAt(s, name) === 'rockcut' ? wall * 0.16 + 0.9 : wall * 0.1 + 0.3) : 0.3;
    const base = edgeY + (isWall ? wall - 0.02 : -0.05);
    const o = off - start;
    if (o <= 0) return isWall && off > wall * 0.1 ? edgeY + wall + 0.15 : base;
    const row = (k: number): number => {
      const r = ROWS[k];
      path.toWorld(s, side * (e + start + r), p);
      const t = Math.min(1, r / 4.6);
      const near = base + (isWall ? 0.3 : -0.03) * r;
      return near + (this.land(p.x, p.z, near) - near) * t * t * (3 - 2 * t) - (k === 5 ? 0.4 : 0);
    };
    let strip = -Infinity;
    for (let k = 0; k < 5; k++) {
      if (o <= ROWS[k + 1]) {
        const a = row(k);
        strip = a + ((row(k + 1) - a) * (o - ROWS[k])) / (ROWS[k + 1] - ROWS[k]);
        break;
      }
    }
    if (o < 2.7) return strip;
    path.toWorld(s, d, p);
    return Math.max(strip, this.land(p.x, p.z, base));
  }

  /** Placement beside or on the road; without `turn` it faces the arriving driver. */
  beside(s: number, d: number, o: Stand = {}): Matrix4 {
    const y = this.ground(s, d) + (o.lift ?? 0);
    this.path.toWorld(s, d, this.p);
    const m = new Matrix4();
    this.q.setFromAxisAngle(UP, this.heading(s) + (o.turn ?? 0));
    if (o.banked) this.q.multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), this.path.lookup(this.path.bank, s)));
    return m.compose(new Vector3(this.p.x, y, this.p.z), this.q, new Vector3().setScalar(o.scale ?? 1));
  }

  /** Placement anywhere: `turn` is the direction the front (glTF +Z) looks to, 0 = south, a quarter turn = east. */
  free(x: number, y: number, z: number, turn = 0, scale: number | Vector3 = 1): Matrix4 {
    return new Matrix4().compose(
      new Vector3(x, y, z),
      new Quaternion().setFromAxisAngle(UP, turn),
      typeof scale === 'number' ? ONE.clone().multiplyScalar(scale) : scale,
    );
  }

  /** Lying on the ground as it slopes: boats on a beach, bales on a field. */
  onSlope(x: number, y: number, z: number, turn = 0): Matrix4 {
    const q = new Quaternion().setFromUnitVectors(UP, this.terrain.normalAt(x, z, new Vector3()));
    return new Matrix4().compose(new Vector3(x, y, z), q.multiply(new Quaternion().setFromAxisAngle(UP, turn)), ONE);
  }

  /** On the land, resting on the lowest ground under its footprint so that nothing hangs in the air. */
  onLand(x: number, z: number, turn: number, half: number, o: { scale?: number; designed?: number; lift?: number } = {}): Matrix4 {
    let low = Infinity;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]]) low = Math.min(low, this.land(x + a * half, z + b * half, o.designed ?? 3));
    return this.free(x, low + (o.lift ?? 0), z, turn, o.scale ?? 1);
  }
}
