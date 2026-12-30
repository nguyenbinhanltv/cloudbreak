import { BufferAttribute, BufferGeometry, Mesh, Vector3, type Group, type MeshStandardMaterial } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { CutModels } from '../plans/rocks';
import type { RoadPath } from '../RoadPath';
import { CUT_ROWS, cutDepth } from '../road/cutStrip';
import { clamp01, createRandom, smooth } from '../road/noise';
import type { WorldContext } from '../types';
import type { Shape } from './shapes';

type SideSign = -1 | 1;
type Random = () => number;
type ModuleSpec = CutModels['modules'][number];

/** Same numbers as blender/environments/rocks/cliffs.py and atlas.py. */
const WALL = 8.5;
const BATTER = 0.16;
const ATLAS_METRES = 33;
const ATLAS_FOOT = -0.75;
/** Neighbours overlap this much; their ends curve back into the hill. */
const OVERLAP = 2.3;
/** The crest wanders this far down from the top of a module; lifted by it, it always covers the top of the backing. */
const LIFT = 0.42;
/** The rock never comes closer to the road than this behind the barrier line. */
const FACE = 0.012;
/** Distance kept in front of the strip that the road mesh provides as backing, per level of detail. */
const COVER = [0.09, 0.15, 0.24] as const;
const CLIFF_LOD = [24, 75] as const;

interface CliffChunk {
  center: Vector3;
  radius: number;
  mesh: Mesh;
  /** First index and index count of each level; all levels share one geometry. */
  ranges: { start: number; count: number }[];
  level: number;
}

interface Placement {
  spec: ModuleSpec;
  /** Middle of the module, metres along the barrier line from the start of the run. */
  at: number;
  shift: number;
}

/** The displaced strip that RoadGenerator builds behind a rock cut (its `rockCut`), so that the modules can stay in front of it. */
class Backing {
  private readonly offsets: Float32Array;

  constructor(
    path: RoadPath,
    side: SideSign,
    private readonly stations: readonly number[],
  ) {
    const rows = CUT_ROWS;
    const name = side < 0 ? 'left' : 'right';
    this.offsets = new Float32Array(stations.length * (rows + 1));
    stations.forEach((s, i) => {
      const h = Math.max(0.2, path.wallHeight(s, name));
      for (let r = 0; r <= rows; r++) this.offsets[i * (rows + 1) + r] = cutDepth(s, r / rows, h, side);
    });
  }

  /** Distance of the strip behind the barrier line, or a large number where it does not exist. */
  offsetAt(s: number, y: number, h: number): number {
    const { stations } = this;
    const last = stations.length - 1;
    if (s < stations[0] || s > stations[last]) return 99;
    let lo = 0;
    let hi = last;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (stations[m] <= s) lo = m;
      else hi = m;
    }
    const t = ((y + 0.15) / (h + 0.15)) * CUT_ROWS;
    if (t > CUT_ROWS + 0.2) return 99;
    const r = Math.min(CUT_ROWS - 1, Math.max(0, Math.floor(t)));
    const v = Math.min(1, Math.max(0, t - r));
    const u = (s - stations[lo]) / (stations[hi] - stations[lo]);
    const k = CUT_ROWS + 1;
    const o = this.offsets;
    const a = o[lo * k + r];
    const c = o[hi * k + r + 1];
    // Each quad of the strip is cut from its first lower to its second upper corner.
    if (v > u) {
      const b = o[lo * k + r + 1];
      return a + (b - a) * v + (c - b) * u;
    }
    const d = o[hi * k + r];
    return a + (d - a) * u + (c - d) * v;
  }
}

/** Minimum with a fillet of width k. */
const softMin = (a: number, b: number, k: number): number => {
  const h = clamp01(0.5 + (0.5 * (b - a)) / k);
  return b + (a - b) * h - k * h * (1 - h);
};

/** Positions, directions and heights of the barrier line of one run, tabulated every quarter of a metre. */
class RunFrame {
  private static readonly STEP = 0.25;
  /** x, y, z, outward x, outward z, wall height, metres along the line. */
  private static readonly STRIDE = 7;
  private readonly table: Float32Array;
  private readonly count: number;
  readonly length: number;

  constructor(
    path: RoadPath,
    readonly side: SideSign,
    readonly from: number,
    readonly to: number,
    private readonly margin = 4,
  ) {
    const name = side < 0 ? 'left' : 'right';
    this.count = Math.ceil((to - from + 2 * margin) / RunFrame.STEP) + 1;
    this.table = new Float32Array(this.count * RunFrame.STRIDE);
    let along = 0;
    for (let i = 0; i < this.count; i++) {
      const s = path.clampS(from - margin + i * RunFrame.STEP);
      const heading = path.lookup(path.heading, s);
      const d = side * (path.lookup(side < 0 ? path.halfLeft : path.halfRight, s) + path.def.shoulder);
      const cos = Math.cos(heading);
      const sin = Math.sin(heading);
      const k = i * RunFrame.STRIDE;
      const x = path.lookup(path.x, s) + cos * d;
      const z = path.lookup(path.z, s) - sin * d;
      if (i > 0) along += Math.hypot(x - this.table[k - 7], z - this.table[k - 5]);
      this.table.set([x, path.lookup(path.y, s) + Math.tan(path.lookup(path.bank, s)) * d, z, cos * side, -sin * side, path.wallHeight(s, name), along], k);
    }
    const start = this.alongAt(from);
    for (let i = 0; i < this.count; i++) this.table[i * RunFrame.STRIDE + 6] -= start;
    this.length = this.alongAt(to);
  }

  private alongAt(s: number): number {
    const i = Math.min(this.count - 1, Math.max(0, Math.round((s - this.from + this.margin) / RunFrame.STEP)));
    return this.table[i * RunFrame.STRIDE + 6];
  }

  /** Writes x, y, z, outward x, outward z, wall height and station for a distance along the line. */
  at(along: number, out: Float64Array): void {
    const t = this.table;
    const w = RunFrame.STRIDE;
    let lo = 0;
    let hi = this.count - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (t[m * w + 6] <= along) lo = m;
      else hi = m;
    }
    const a = lo * w;
    const b = hi * w;
    const u = clamp01((along - t[a + 6]) / Math.max(1e-6, t[b + 6] - t[a + 6]));
    for (let k = 0; k < 6; k++) out[k] = t[a + k] + (t[b + k] - t[a + k]) * u;
    out[6] = this.from - this.margin + (lo + u) * RunFrame.STEP;
  }
}

/** The same stations as RoadGenerator uses: chunks of 128 m, rows every 2 m, 1 m in bends. */
function roadStations(path: RoadPath): number[] {
  const out: number[] = [];
  for (let from = path.sMin; from < path.sMax; from += 128) {
    const to = Math.min(path.sMax, from + 128);
    for (let s = from; s < to - 1e-6; s += Math.abs(path.curvatureAt(s)) > 1 / 130 ? 1 : 2) out.push(s);
  }
  out.push(path.sMax);
  return out;
}

/** Modelled rock faces in front of every `rockcut` stretch of the road, bent along the barrier line. */
export class RockCuts {
  private readonly cliffs: CliffChunk[] = [];
  private readonly finest: 0 | 1;

  constructor(
    private readonly models: CutModels,
    private readonly casts: boolean,
    private readonly group: Group,
    private readonly owned: { dispose(): void }[],
  ) {
    this.finest = casts ? 0 : 1;
  }

  async build(ctx: WorldContext, shapes: Map<string, Shape[]>, material: MeshStandardMaterial, onProgress: (f: number) => void): Promise<void> {
    const { path } = ctx;
    const modules = this.models.modules.filter((m) => shapes.has(m.name));
    const stations = roadStations(path);
    const runs: { side: SideSign; from: number; to: number }[] = [];
    for (const side of [-1, 1] as const) {
      const name = side < 0 ? 'left' : 'right';
      let start = -1;
      for (let i = 0; i < stations.length; i++) {
        const rock = i < stations.length - 1 && path.barrierAt(stations[i], name) === 'rockcut';
        if (rock && start < 0) start = i;
        if (!rock && start >= 0) {
          runs.push({ side, from: stations[start], to: stations[i] });
          start = -1;
        }
      }
    }
    let slice = performance.now();
    for (const [r, run] of runs.entries()) {
      const frame = new RunFrame(path, run.side, run.from, run.to, 20);
      const backing = new Backing(path, run.side, stations.filter((s) => s >= run.from && s <= run.to));
      const list = this.arrange(modules, frame.length, createRandom(Math.round(run.from) * 7 + run.side));
      for (let i = 0; i < list.length; i += 2) {
        this.addCliff(ctx, list.slice(i, i + 2), shapes, frame, backing, material);
        if (performance.now() - slice > 14) {
          onProgress((r + i / list.length) / runs.length);
          await new Promise((resolve) => setTimeout(resolve, 0));
          slice = performance.now();
        }
      }
    }
  }

  /** Lines modules up from one end of a run to the other; the same one never follows within two places. */
  private arrange(modules: readonly ModuleSpec[], length: number, random: Random): Placement[] {
    const list: Placement[] = [];
    let at = -3.4;
    let before = '';
    let last = '';
    while (at < length + 0.4) {
      const choice = modules.filter((m) => modules.length < 3 || (m.name !== last && m.name !== before));
      const spec = choice[Math.floor(random() * choice.length)];
      list.push({ spec, at: at + spec.width / 2, shift: random() * 8 });
      at += spec.width - OVERLAP * (0.75 + 0.6 * random());
      before = last;
      last = spec.name;
    }
    return list;
  }

  private addCliff(ctx: WorldContext, placements: Placement[], shapes: Map<string, Shape[]>, frame: RunFrame, backing: Backing, material: MeshStandardMaterial): void {
    // Low does without the finest shape: the relief of it is in the normal map, and it is most of the memory.
    const levels = [0, 1, 2].filter((level) => level >= this.finest).map((level) => this.bend(ctx, placements, shapes, frame, backing, level));
    const geometry = mergeGeometries(levels);
    const ranges: CliffChunk['ranges'] = Array.from({ length: this.finest }, () => ({ start: 0, count: levels[0].index!.count }));
    let start = 0;
    for (const g of levels) {
      ranges.push({ start, count: g.index!.count });
      start += g.index!.count;
      g.dispose();
    }
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    const sphere = geometry.boundingSphere!;
    const mesh = new Mesh(geometry, material);
    mesh.name = `rockcut_${Math.round(sphere.center.x)}_${Math.round(sphere.center.z)}`;
    mesh.matrixAutoUpdate = false;
    mesh.receiveShadow = true;
    mesh.castShadow = this.casts;
    const chunk: CliffChunk = { center: sphere.center.clone(), radius: sphere.radius, mesh, ranges, level: 2 };
    geometry.setDrawRange(ranges[2].start, ranges[2].count);
    mesh.userData.levels = true;
    if (!this.casts) {
      this.owned.push(geometry);
      this.group.add(mesh);
      this.cliffs.push(chunk);
      return;
    }
    // Shadows never need more than the middle level.
    mesh.onBeforeShadow = () => {
      const r = ranges[Math.max(1, chunk.level)];
      geometry.setDrawRange(r.start, r.count);
    };
    mesh.onAfterShadow = () => {
      const r = ranges[chunk.level];
      geometry.setDrawRange(r.start, r.count);
    };
    this.owned.push(geometry);
    this.group.add(mesh);
    this.cliffs.push(chunk);
  }

  /** Bends modules along the barrier line, sinks them to the height of the cut and tucks their backs into the hill. */
  private bend(ctx: WorldContext, placements: Placement[], shapes: Map<string, Shape[]>, frame: RunFrame, backing: Backing, level: number): BufferGeometry {
    const parts = placements.map((p) => {
      const lods = shapes.get(p.spec.name)!;
      return { p, shape: lods[Math.min(level, lods.length - 1)] };
    });
    const count = parts.reduce((n, { shape }) => n + shape.position.length / 3, 0);
    const position = new Float32Array(count * 3);
    const normal = new Int16Array(count * 3);
    const mask = new Uint8Array(count * 4);
    const cliff = new Float32Array(count * 4);
    const atlas = new Uint16Array(count * 2);
    const outward = new Int16Array(count * 2);
    const index = new Uint16Array(parts.reduce((n, { shape }) => n + shape.index.length, 0));
    const f = new Float64Array(7);
    const { side } = frame;
    let v = 0;
    let q = 0;
    for (const { p, shape } of parts) {
      const first = v;
      const { spec } = p;
      for (let i = 0; i < shape.position.length; i += 3, v++) {
        const lx = shape.position[i];
        const lz = shape.position[i + 1];
        const depth = -shape.position[i + 2] - BATTER * lz;
        // Seen from the road, x runs to the right: with the driving direction on the left side, against it on the right.
        frame.at(p.at - side * lx, f);
        const h = f[5];
        const beyond = Math.max(0, frame.from - f[6], f[6] - frame.to);
        let y = lz - (WALL - h) + LIFT;
        if (lz < -0.3) y = Math.min(y, -0.4);
        // Past the end of the run the rock leaves the face and dives behind the neighbouring wall.
        const past = Math.max(0, beyond - 0.8);
        // Right at the joint it comes forward, so that no slot opens beside the end of the wall.
        const inside = Math.max(0, Math.min(f[6] - frame.from, frame.to - f[6]));
        let o = softMin(depth, 0.10 + inside * 0.4, 0.2) + past * 0.9;
        y -= past * 0.8;
        const strip = backing.offsetAt(f[6], y, h);
        // The last bit of a module may sink behind the strip: its neighbour covers the place, and two faces never share one plane.
        const rim = smooth(spec.width / 2 - 0.85, spec.width / 2 - 0.1, Math.abs(lx));
        if (strip < 50) o = softMin(o, strip - BATTER * y - COVER[level] + 1.4 * rim, 0.22);
        let offset = Math.max(FACE, o + BATTER * Math.max(-0.5, y));
        // Behind the crest the rock dives under the hillside.
        const behind = offset - BATTER * h;
        if (behind > 0.9) {
          const start = 0.9;
          const x = f[0] + f[3] * offset;
          const z = f[2] + f[4] * offset;
          const near = h - 0.02 + 0.3 * (behind - start);
          const w = smooth(0, 4.6, behind - start);
          const ground = near + (ctx.terrain.heightAt(x, z) - f[1] - near) * w;
          y += (Math.min(y, ground - 0.45) - y) * smooth(1.0, 1.9, behind);
        }
        if (y < -0.45) offset = Math.max(offset, 0.05);
        position[v * 3] = f[0] + f[3] * offset;
        position[v * 3 + 1] = f[1] + y;
        position[v * 3 + 2] = f[2] + f[4] * offset;
        // Local axes in the world: x = (-oz, 0, ox), y = up, -z = outward.
        const nx = shape.normal[i];
        const ny = shape.normal[i + 1];
        const no = -shape.normal[i + 2];
        normal[v * 3] = Math.round((nx * -f[4] + no * f[3]) * 32767);
        normal[v * 3 + 1] = Math.round(ny * 32767);
        normal[v * 3 + 2] = Math.round((nx * f[3] + no * f[4]) * 32767);
        mask.set([shape.mask[(i / 3) * 4], shape.mask[(i / 3) * 4 + 1], shape.mask[(i / 3) * 4 + 2], 255], v * 4);
        cliff[v * 4] = lx + p.shift + p.at;
        cliff[v * 4 + 1] = y;
        // Depth of the rock as it was modelled: where it is pressed against the strip the texture would smear.
        cliff[v * 4 + 2] = -shape.position[i + 2];
        cliff[v * 4 + 3] = h + LIFT - y;
        atlas[v * 2] = Math.round(clamp01((spec.cell[0] + lx + spec.width / 2) / ATLAS_METRES) * 65535);
        atlas[v * 2 + 1] = Math.round(clamp01((spec.cell[1] + Math.min(10.9, lz - ATLAS_FOOT)) / ATLAS_METRES) * 65535);
        outward[v * 2] = Math.round(f[3] * 32767);
        outward[v * 2 + 1] = Math.round(f[4] * 32767);
      }
      for (const i of shape.index) index[q++] = first + i;
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(position, 3));
    g.setAttribute('normal', new BufferAttribute(normal, 3, true));
    g.setAttribute('aMask', new BufferAttribute(mask, 4, true));
    g.setAttribute('aCliff', new BufferAttribute(cliff, 4));
    g.setAttribute('aAtlas', new BufferAttribute(atlas, 2, true));
    g.setAttribute('aOut', new BufferAttribute(outward, 2, true));
    g.setIndex(new BufferAttribute(index, 1));
    return g;
  }

  update(eye: Vector3, lodScale: number): void {
    for (const c of this.cliffs) {
      const d = (eye.distanceTo(c.center) - c.radius * 0.8) / lodScale;
      // A little slack keeps a chunk from flickering between two levels.
      const near = CLIFF_LOD[0] + (c.level === 0 ? 4 : 0);
      const far = CLIFF_LOD[1] + (c.level <= 1 ? 6 : 0);
      const level = Math.max(this.finest, d < near ? 0 : d < far ? 1 : 2);
      if (level === c.level) continue;
      c.level = level;
      c.mesh.geometry.setDrawRange(c.ranges[level].start, c.ranges[level].count);
    }
  }
}
