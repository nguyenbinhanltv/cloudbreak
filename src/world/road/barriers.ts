import { Vector3 } from 'three';
import type { BarrierKind } from '../../tracks/types';
import type { MasonryLook, Rgb } from '../plans/road';
import type { RoadPath } from '../RoadPath';
import { CUT_ROWS, cutDepth, cutHeight } from './cutStrip';
import { EdgeSweep, sideName, type Detail, type Paint, type Profile, type SideSign } from './EdgeSweep';
import { bankDepth, bankShade, BANK_ROWS, bankTurf, concreteWall, endWall, WALL_BATTER, type HighWall } from './highWalls';
import { blocks, fence, stoneParapet, WHITEWASH, type LowBarrier } from './lowBarriers';
import type { MeshBuilder } from './MeshBuilder';
import { hash1, smooth, valueNoise } from './noise';

/** What a piece of roadside is made of; each becomes one mesh per chunk of road. */
export type Part = 'concrete' | 'stone' | 'granite' | 'steel' | 'ground' | 'shoulder' | 'fieldstone' | 'earth' | 'retaining' | 'fence' | 'turf';
export type Parts = (part: Part) => MeshBuilder;

const BARE: Rgb = [1, 1, 1];

/** Low concrete parapet, with the shade of its paint at each edge. */
const PARAPET: { profile: Profile; shade: readonly number[] } = {
  profile: [[0, -0.12], [0.02, 0.12], [0.05, 0.7], [0.09, 0.76], [0.29, 0.76], [0.33, 0.7], [0.36, -0.3]],
  shade: [0.42, 0.72, 1, 1, 1, 0.9, 0.5],
};
/** The same without its small bevels. */
const PARAPET_PLAIN: typeof PARAPET = {
  profile: [[0, -0.12], [0.06, 0.76], [0.32, 0.76], [0.36, -0.3]],
  shade: [0.5, 1, 1, 0.5],
};

const W_BEAM: Profile = [
  [0.1, 0.43],
  [0.03, 0.465],
  [0.03, 0.51],
  [0.1, 0.555],
  [0.1, 0.615],
  [0.03, 0.66],
  [0.03, 0.705],
  [0.1, 0.74],
];

/** Seen from far away: its outline only. */
const W_BEAM_FAR: Profile = [[0.05, 0.43], [0.05, 0.74]];

type WallKind = Extract<BarrierKind, 'stonewall' | 'rockcut' | 'bank' | 'concretewall'>;
const isWall = (kind: BarrierKind): kind is WallKind => kind === 'stonewall' || kind === 'rockcut' || kind === 'bank' || kind === 'concretewall';

/** The end of a wall sinks into the ground within this many metres (half the window of `RoadPath.wallHeight`), behind whatever barrier follows. */
const WING = 8;
/** How far behind the barrier line the sinking end stands. */
const WING_BACK = 0.46;

const PART_OF: Record<WallKind, Part> = { stonewall: 'stone', rockcut: 'granite', bank: 'earth', concretewall: 'retaining' };

interface WallSpot {
  kind: WallKind;
  /** Metres the foot of the wall stands behind the barrier line. */
  back: number;
}

const shares = (rows: number): number[] => Array.from({ length: rows + 1 }, (_, r) => r / rows);

/** Builds everything that stands along both edges of the road. */
export class Barriers {
  private readonly path: RoadPath;
  private readonly wings: boolean;

  constructor(
    private readonly sweeper: EdgeSweep,
    private readonly o: {
      look: MasonryLook;
      detail: Detail;
      /** No modelled faces cover the top of the rock cuts: the hillside then has to begin exactly at the edge of their strip. */
      bareCuts: boolean;
      /** The ground behind the barrier line at a station. */
      hillside(s: number, side: SideSign): Profile;
    },
  ) {
    this.path = sweeper.path;
    this.wings = o.look.wings ?? true;
  }

  build(parts: Parts, from: number, to: number, stations: readonly number[], side: SideSign): void {
    const name = sideName(side);
    const kindAt = (s: number): BarrierKind => this.path.barrierAt(s, name);
    // Split the chunk into runs of one kind; walls overlap their neighbours by a station so no gap can open.
    const spots = stations.map((s) => this.wallAt(s, side));
    let start = 0;
    while (start < stations.length - 1) {
      const kind = spots[start]?.kind;
      let end = start + 1;
      while (end < stations.length - 1 && spots[end]?.kind === kind) end++;
      const run = stations.slice(start, end + 1);
      if (kind === 'stonewall') this.stoneWall(parts('stone'), run, side);
      else if (kind === 'rockcut') this.rockCut(parts('granite'), run, side);
      else if (kind) {
        const wall: HighWall = { sweeper: this.sweeper, side, stations: run, look: this.o.look, detail: this.o.detail, back: (s) => this.back(s, side) };
        if (kind === 'concretewall') concreteWall(parts('retaining'), wall);
        else {
          this.bank(parts('earth'), run, side);
          bankTurf(parts('turf'), wall);
        }
      }
      if (kind && this.wings) {
        const last = run[run.length - 1];
        // The neighbour is what the next station sees; beyond this chunk, what stands there.
        const before = start > 0 ? spots[start - 1] : this.wallAt(run[0] - 0.3, side);
        const after = spots[end]?.kind !== kind ? spots[end] : this.wallAt(last + 0.3, side);
        if (run[0] > this.path.sMin && before?.kind !== kind) this.closeEnd(parts, kind, run[0], run[1], side, -1);
        if (last < this.path.sMax && after?.kind !== kind) this.closeEnd(parts, kind, last, run[run.length - 2], side, 1);
      }
      start = end;
    }
    const has = new Set<BarrierKind>(stations.map(kindAt));
    this.parapetBlocks(parts('concrete'), from, to, side, kindAt);
    this.guardRail(parts('steel'), from, to, side, kindAt);
    const low: LowBarrier = { sweeper: this.sweeper, side, from, to, stations, look: this.o.look, detail: this.o.detail };
    if (has.has('blocks')) blocks(parts('concrete'), low);
    if (has.has('stoneparapet')) stoneParapet(parts('fieldstone'), low);
    if (has.has('fence')) fence(parts('fieldstone'), parts('fence'), low);
  }

  /** The wall that stands at a station: its own, or the end of the neighbouring one where that still has some height. */
  wallAt(s: number, side: SideSign): WallSpot | null {
    const name = sideName(side);
    const own = this.path.barrierAt(s, name);
    if (isWall(own)) return { kind: own, back: 0 };
    if (!this.wings || this.path.wallHeight(s, name) < 0.12) return null;
    for (let q = 0.5; q <= WING; q += 0.5) {
      for (const dir of [-1, 1]) {
        const kind = this.path.barrierAt(this.path.clampS(s + dir * q), name);
        if (isWall(kind)) return { kind, back: WING_BACK * smooth(0, 1.2, q) };
      }
    }
    return null;
  }

  /** Metres from the barrier line to where the ground behind the wall begins. */
  crest(s: number, side: SideSign, height: number): number {
    const spot = this.wallAt(s, side);
    const kind = spot?.kind ?? this.path.barrierAt(s, sideName(side));
    const back = spot?.back ?? 0;
    if (kind === 'rockcut') return back + (this.o.bareCuts ? this.rockDepth(s, 1, height, side) : height * 0.16 + 0.9);
    if (kind === 'bank') return back + bankDepth(s, 1, height, side) + 0.1;
    if (kind === 'concretewall') return back + height * WALL_BATTER + 0.4;
    return back + height * 0.1 + 0.3;
  }

  private back(s: number, side: SideSign): number {
    return this.wings ? (this.wallAt(s, side)?.back ?? WING_BACK) : 0;
  }

  // ---------------------------------------------------------------- walls

  private stoneWall(out: MeshBuilder, stations: readonly number[], side: SideSign): void {
    const name = sideName(side);
    this.sweeper.sweep(
      out,
      stations,
      side,
      (s) => {
        const h = Math.max(0.15, this.path.wallHeight(s, name));
        const batter = 0.1 * h;
        const profile: Profile = [
          [0, -0.15], [batter * 0.3, h * 0.3], [batter * 0.65, h * 0.65], [batter, h],
          [batter - 0.05, h], [batter - 0.05, h + 0.15], [batter + 0.42, h + 0.17], [batter + 0.5, h - 0.4],
        ];
        const back = this.back(s, side);
        return back ? profile.map(([o, y]) => [o + back, y] as const) : profile;
      },
      (_s, k) => {
        const v = [0.42, 0.78, 0.92, 0.84, 0.5, 1.02, 0.96, 0.6][k];
        return [v, v, v * 0.98, 0];
      },
    );
  }

  /** Bare rock behind the drain. The face never comes closer to the road than the barrier line. */
  private rockCut(out: MeshBuilder, stations: readonly number[], side: SideSign): void {
    const name = sideName(side);
    this.relief(out, stations, side, CUT_ROWS, {
      height: (s) => Math.max(0.2, this.path.wallHeight(s, name)),
      depth: (s, t, h) => this.back(s, side) + this.rockDepth(s, t, h, side),
      shade: (s, t, h) => {
        const shade = 0.5 + 0.5 * Math.min(1, t * 2.4) - 0.16 * valueNoise(s * 0.43 + 9, t * h * 0.5 + side * 17);
        return [shade, shade, shade, 0];
      },
    });
  }

  /** Metres the rock lies behind its foot. A bare strip runs in to the line of its neighbours within a few metres of its ends. */
  private rockDepth(s: number, t: number, h: number, side: SideSign): number {
    const depth = cutDepth(s, t, h, side);
    if (!this.o.bareCuts) return depth;
    const run = this.path.def.barriers.find((b) => b.kind === 'rockcut' && b.side === sideName(side) && s >= b.from && s < b.to);
    const inside = run ? smooth(0, 5, Math.min(s - run.from, run.to - s)) : 0;
    const flat = WALL_BATTER * t * h;
    return flat + (depth - flat) * inside;
  }

  /** Steep earth. */
  private bank(out: MeshBuilder, stations: readonly number[], side: SideSign): void {
    const name = sideName(side);
    this.relief(out, stations, side, BANK_ROWS, {
      height: (s) => Math.max(0.15, this.path.wallHeight(s, name)),
      depth: (s, t, h) => this.back(s, side) + bankDepth(s, t, h, side),
      shade: (s, t, h) => bankShade(s, t, h, side),
    });
  }

  /** Where one kind of wall ends and another begins behind it, the open end is closed. `inner` = the next station inside the wall. */
  private closeEnd(parts: Parts, kind: WallKind, s: number, inner: number, side: SideSign, dir: -1 | 1): void {
    const h = Math.max(0.15, this.path.wallHeight(s, sideName(side)));
    const back = this.back(s, side);
    // The points of the wall's own profile.
    const steps = { stonewall: [0, 0.3, 0.65, 1], rockcut: shares(CUT_ROWS), bank: shares(BANK_ROWS), concretewall: [0, 1] }[kind];
    const face = steps.map((t) => {
      if (kind === 'stonewall') return [back + 0.1 * t * h, t ? t * h : -0.15] as const;
      const depth = kind === 'bank' ? bankDepth(s, t, h, side) : kind === 'rockcut' ? this.rockDepth(s, t, h, side) : WALL_BATTER * t * h;
      return [back + depth, cutHeight(t, h)] as const;
    });
    const out = parts(PART_OF[kind]);
    const ground = this.o.hillside(s, side);
    endWall(out, this.sweeper, s, side, dir, face, ground, [0.8, 0.8, 0.78, 0]);
    // On top, the edge of the ground swings from this wall to the deeper crest of the neighbour.
    const top = face[face.length - 1];
    if (ground[0][0] < top[0] + 0.05) return;
    const at = (q: number, [o, y]: readonly [number, number]): number => {
      const f = this.sweeper.edge(q, side);
      return out.vertex(f.x + f.ox * o, f.y + y, f.z + f.oz * o, 0, 1, 0, q, o, 0.8, 0.8, 0.78, 0);
    };
    const patch = [at(inner, this.o.hillside(inner, side)[0]), at(s, top), at(s, ground[0])] as const;
    out.triangle(patch[0], patch[1], patch[2], false);
    out.triangle(patch[0], patch[1], patch[2], true);
  }

  /** A wall with a relief of its own: `depth` metres behind the barrier line at a share `t` of its height. */
  private relief(
    out: MeshBuilder,
    stations: readonly number[],
    side: SideSign,
    rows: number,
    o: { height(s: number): number; depth(s: number, t: number, h: number): number; shade(s: number, t: number, h: number): Paint },
  ): void {
    const point = (s: number, t: number, target: Vector3): number => {
      const h = o.height(s);
      const depth = o.depth(s, t, h);
      const f = this.sweeper.edge(s, side);
      target.set(f.x + f.ox * depth, f.y + cutHeight(t, h), f.z + f.oz * depth);
      return h;
    };
    const p = new Vector3();
    const a = new Vector3();
    const b = new Vector3();
    const n = new Vector3();
    let previous: number[] | null = null;
    for (const s of stations) {
      const ring: number[] = [];
      for (let r = 0; r <= rows; r++) {
        const t = r / rows;
        const h = point(s, t, p);
        point(s + 0.4, t, a);
        const ax = a.x - p.x;
        const ay = a.y - p.y;
        const az = a.z - p.z;
        const dt = r === rows ? -0.06 : 0.06;
        point(s, t + dt, b);
        b.sub(p).multiplyScalar(Math.sign(dt));
        a.set(ax, ay, az);
        n.crossVectors(b, a);
        if (side < 0) n.negate();
        ring.push(out.vertex(p.x, p.y, p.z, n.x, n.y, n.z, s, t * h, ...o.shade(s, t, h)));
      }
      if (previous) for (let r = 0; r < rows; r++) out.face(previous[r], previous[r + 1], ring[r + 1], ring[r], side < 0);
      previous = ring;
    }
  }

  // ---------------------------------------------------------------- open side

  private parapetBlocks(out: MeshBuilder, from: number, to: number, side: SideSign, kindAt: (s: number) => BarrierKind): void {
    const { paint: body = WHITEWASH, ends = null, openEnds = false } = this.o.look.parapet ?? {};
    const pitch = 3.2;
    const gap = 0.22;
    for (let i = Math.ceil(from / pitch); i * pitch < to; i++) {
      const s0 = i * pitch;
      const s1 = s0 + pitch - gap;
      if (kindAt(s0) !== 'parapet' || kindAt(s1) !== 'parapet') continue;
      const band = 0.62;
      // A block of three metres looks straight except in the hairpins.
      const middle = Math.abs(this.path.curvatureAt(s0)) > 1 / 70 ? [s0 + band, (s0 + s1) / 2, s1 - band] : [s0 + band, s1 - band];
      const settle = (hash1(i * 3 + side) - 0.5) * 0.035;
      const lean = (hash1(i * 7 + side) - 0.5) * 0.03;
      const { shade, profile: mould } = this.o.detail === 'full' ? PARAPET : PARAPET_PLAIN;
      const profile = mould.map(([o, y]) => [o + lean * Math.max(0, y), y + settle] as const);
      const face = body ?? BARE;
      const end = ends ?? face;
      const painted = body ? 1 : 0;
      for (let part = 0; part < 3; part++) {
        const list = part === 0 ? [s0, s0 + band] : part === 1 ? middle : [s1 - band, s1];
        const paint = part === 1 ? face : end;
        this.sweeper.sweep(out, list, side, () => profile, (_s, k) => {
          const c = shade[k];
          return [paint[0] * c, paint[1] * c, paint[2] * c, painted * (k === 0 || k === shade.length - 1 ? 0.25 : 1)];
        });
      }
      const closed = (y: number): Paint => {
        const c = y < 0.1 ? 0.45 : 0.95;
        return [end[0] * c, end[1] * c, end[2] * c, painted];
      };
      this.sweeper.cap(out, s0, side, profile, -1, closed, openEnds);
      this.sweeper.cap(out, s1, side, profile, 1, closed, openEnds);
    }
  }

  private guardRail(out: MeshBuilder, from: number, to: number, side: SideSign, kindAt: (s: number) => BarrierKind): void {
    const far = this.o.detail === 'far';
    const pitch = far ? 4 : 2;
    const beam = far ? W_BEAM_FAR : W_BEAM;
    const zinc = [0.52, 0.54, 0.55, 1] as const;
    for (let i = Math.ceil(from / pitch); i * pitch < to; i++) {
      const s0 = i * pitch;
      if (kindAt(s0) !== 'wbeam') continue;
      if (kindAt(s0 + pitch) === 'wbeam') {
        const tone = 0.9 + hash1(Math.floor(i / 2) * 5 + side) * 0.16;
        this.sweeper.sweep(out, [s0, s0 + pitch], side, () => beam, (_s, k) => {
          const shade = tone * (far ? 0.9 : k === 3 || k === 4 ? 0.62 : 1);
          return [zinc[0] * shade, zinc[1] * shade, zinc[2] * shade, 1];
        });
      }
      this.sweeper.box(out, s0, side, 0.12, 0.24, -0.35, 0.78, 0.055, [0.44, 0.45, 0.46]);
      if (i % 3 === 0 && !far) this.sweeper.box(out, s0, side, 0.015, 0.035, 0.55, 0.63, 0.05, i % 6 === 0 ? [0.75, 0.07, 0.04] : [0.8, 0.5, 0.05]);
    }
  }
}
