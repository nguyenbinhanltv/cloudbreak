import {
  Box3,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  RepeatWrapping,
  SRGBColorSpace,
  Vector3,
  type Material,
  type Texture,
} from 'three';
import type { BarrierKind, BridgeDef, RampDef } from '../tracks/types';
import type { RoadLook } from './plans/road';
import type { RoadPath } from './RoadPath';
import type { WorldContext, WorldSystem, WorldView } from './types';
import { createAsphaltMaterial, type AsphaltMaterial, type AsphaltTextures } from './road/asphaltMaterial';
import { Barriers, type Part } from './road/barriers';
import { abutment, deck, firmGround } from './road/bridges';
import { EdgeSweep, sideName, type Detail, type Profile, type SideSign } from './road/EdgeSweep';
import { MeshBuilder } from './road/MeshBuilder';
import { hash1 } from './road/noise';
import { createFenceMaterial, createRoadsideMaterial, createSteelMaterial, createTurfMaterial, type RoadsidePart } from './road/roadsideMaterials';
import { buildRoadPaint } from './road/roadPaint';
import { loadSurface, type SurfaceName } from './road/surfaces';

/** Metres of road drawn as one piece. Longer pieces mean fewer draw calls but coarser culling. */
const CHUNK = 256;
/** On Low every material is one draw call however short the pieces are, see StaticBatches.ts: they can follow the eye more closely. */
const LOW = { chunk: 64, coarseFrom: 130 };
/** Metres from the barrier or the crest of a wall to the rows of the ground strip. */
const GROUND_REACH = [0, 0.7, 1.6, 2.7, 3.9, 5.3];
/** Default for `RoadLook.coarseFrom`. */
const COARSE_FROM = 320;
const UP = new Vector3(0, 1, 0);
const STUD = { width: 0.11, height: 0.022, length: 0.1, spacing: 9, white: new Color(0.9, 0.88, 0.8), amber: new Color(0.95, 0.5, 0.06) };

/** Only this part of the index throws a shadow. A function of its own, so that the hooks do not keep the builders of the chunk alive. */
function castOnly(mesh: Mesh, first: number, count: number): void {
  mesh.userData.casts = { start: first, count };
  mesh.onBeforeShadow = () => mesh.geometry.setDrawRange(first, count);
  mesh.onAfterShadow = () => mesh.geometry.setDrawRange(0, Infinity);
}

/** Road surface, shoulders, drains, barriers, walls and the ground strip that ties them to the hillside. */
export class RoadGenerator implements WorldSystem {
  readonly group = new Group();
  /** Materials that take the reflections of the last frame. */
  readonly asphalt: AsphaltMaterial[] = [];

  private path!: RoadPath;
  private ctx!: WorldContext;
  private look!: RoadLook;
  private sweeper!: EdgeSweep;
  private barriers!: Barriers;
  private farBarriers!: Barriers;
  /** Both copies of every chunk, where this road has a coarse one. */
  private readonly copies: { near: Group; far: Group; box: Box3 }[] = [];
  private plain = false;
  /** Metres from the camera to a chunk at which its coarse copy takes over. */
  private coarseFrom = COARSE_FROM;
  private readonly owned: (Material | Texture | BufferGeometry)[] = [];

  /** `ground` returns the terrain's own material, so that the strip beside the road is indistinguishable from the hillside. */
  constructor(private readonly ground: (() => Material | null) | null = null) {
    this.group.name = 'Road';
  }

  async load(ctx: WorldContext, onProgress?: (fraction: number) => void): Promise<void> {
    this.ctx = ctx;
    this.path = ctx.path;
    this.plain = ctx.quality.level === 'low';
    this.look = ctx.world.road;
    this.coarseFrom = this.plain ? LOW.coarseFrom : (this.look.coarseFrom ?? COARSE_FROM);
    if (this.plain) this.group.userData.still = { triangles: 500, width: 80 };
    const { asphalt, materials } = await this.createMaterials(ctx);
    this.asphalt.push(asphalt);
    this.sweeper = new EdgeSweep(ctx.path);
    const barriers = (detail: Detail): Barriers =>
      new Barriers(this.sweeper, { look: this.look.masonry ?? {}, detail, bareCuts: !ctx.world.rocks.cuts, hillside: (s, side) => this.hillside(s, side) });
    this.barriers = barriers(this.plain ? 'plain' : 'full');
    this.farBarriers = barriers('far');
    const coarse = Number.isFinite(this.coarseFrom);
    const length = this.plain ? LOW.chunk : CHUNK;

    const { sMin, sMax } = this.path;
    const total = Math.ceil((sMax - sMin) / length);
    for (let c = 0; c < total; c++) {
      const from = sMin + c * length;
      const to = Math.min(sMax, from + length);
      const near = this.buildChunk(from, to, asphalt, materials);
      this.group.add(near);
      if (coarse) {
        const far = this.buildChunk(from, to, asphalt, materials, true);
        far.visible = false;
        this.group.add(far);
        this.copies.push({ near, far, box: new Box3().setFromObject(near) });
      }
      if ((c + 1) % (6 * CHUNK / length) === 0) {
        onProgress?.((c + 1) / total);
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    }
    for (const ramp of this.path.def.ramps) this.group.add(this.buildRamp(ramp));
    if (this.look.studs !== false && !this.plain) this.buildStuds();
    const paint = buildRoadPaint(this.path, this.look.lines);
    this.owned.push(paint.geometry, paint.material, paint.material.map!);
    this.group.add(paint);
    ctx.scene.add(this.group);
    onProgress?.(1);
  }

  /** One material for everything the barriers and shoulders of this road are made of. */
  private async createMaterials(ctx: WorldContext): Promise<{ asphalt: AsphaltMaterial; materials: Partial<Record<Part, Material>> }> {
    const { assets, quality } = ctx;
    const { edge, shoulder = {}, masonry = {} } = this.look;
    const { stone = 'stonewall', fieldstone = 'fieldstone', earth = 'soil' } = masonry;
    const kinds = new Set<BarrierKind>(ctx.path.def.barriers.map((b) => b.kind));
    const has = (...any: BarrierKind[]): boolean => any.some((k) => kinds.has(k));
    const wanted: [part: RoadsidePart, surface: SurfaceName, tint?: readonly [number, number, number]][] = [['concrete', 'concrete']];
    if (has('stonewall')) wanted.push(['stone', stone, masonry.stoneTint]);
    if (has('rockcut')) wanted.push(['granite', ctx.world.rocks.look.surface]);
    if (shoulder.surface || shoulder.tint) wanted.push(['shoulder', shoulder.surface ?? 'concrete', shoulder.tint]);
    if (has('stoneparapet', 'fence')) wanted.push(['fieldstone', fieldstone, masonry.fieldstoneTint]);
    if (has('bank')) wanted.push(['earth', earth, masonry.earthTint]);
    if (has('concretewall')) wanted.push(['retaining', 'concrete', masonry.concreteTint]);
    const loads = new Map<string, Promise<AsphaltTextures>>();
    const surface = (name: SurfaceName): Promise<AsphaltTextures> => {
      if (!loads.has(name)) loads.set(name, loadSurface(assets, name, ctx.world));
      return loads.get(name)!;
    };
    const [asphaltTex, concreteTex, litterTex, fenceTex, turfTex] = await Promise.all([
      surface('asphalt'),
      surface('concrete'),
      edge?.surface ? surface(edge.surface) : null,
      has('fence') ? surface('fence') : null,
      has('bank') ? assets.texture('textures/surfaces/turf_albedo.webp', { srgb: true }) : null,
      ...wanted.map(([, name]) => surface(name)),
    ]);
    const asphalt = createAsphaltMaterial(asphaltTex, quality.roadReflections, this.look, litterTex);
    asphalt.userData.uniforms.uShadowFade.value.set(quality.shadowDistance * 0.72, quality.shadowDistance);
    const materials: Partial<Record<Part, Material>> = {};
    for (const [part, name, tint] of wanted) materials[part] = createRoadsideMaterial(part, name, await surface(name), masonry, tint);
    // Three.js draws materials in the order they were made; where rail and masonry touch, the rail comes last.
    materials.steel = createSteelMaterial();
    if (fenceTex) materials.fence = createFenceMaterial(fenceTex);
    if (has('bank')) materials.turf = createTurfMaterial(turfTex, quality.msaa > 0);
    this.owned.push(asphalt, ...Object.values(materials));
    const shared = this.ground?.();
    materials.ground = shared ?? this.fallbackGround(concreteTex);
    if (!shared) this.owned.push(materials.ground);
    return { asphalt, materials };
  }

  /** Rows are 2 m apart on straights and 1 m apart in bends, twice that on the lowest graphics level (2 cm off at most). */
  private stations(from: number, to: number, far: boolean): number[] {
    const out: number[] = [];
    if (far) {
      // Every barrier must begin and end where it does in the full copy.
      const ends = new Set([from, to]);
      for (const b of this.path.def.barriers) for (const s of [b.from - 8, b.from, b.to, b.to + 8]) if (s > from + 1 && s < to - 1) ends.add(s);
      const list = [...ends].sort((a, b) => a - b);
      for (let i = 0; i + 1 < list.length; i++) {
        let s = list[i];
        do {
          out.push(s);
          s += Math.abs(this.path.curvatureAt(s)) > 1 / 130 ? 4 : 8;
        } while (s < list[i + 1] - 1.5);
      }
      out.push(to);
      return out;
    }
    const step = this.plain ? 2 : 1;
    let s = from;
    while (s < to - 1e-6) {
      out.push(s);
      s += Math.abs(this.path.curvatureAt(s)) > 1 / 130 ? step : 2 * step;
    }
    out.push(to);
    return out;
  }

  private buildChunk(from: number, to: number, asphalt: Material, materials: Partial<Record<Part, Material>>, far = false): Group {
    const stations = this.stations(from, to, far);
    const barriers = far ? this.farBarriers : this.barriers;
    const chunk = new Group();
    chunk.name = `road_${from}${far ? '_far' : ''}`;
    const add = (name: string, geometry: BufferGeometry, material: Material, cast: boolean): Mesh => {
      const mesh = new Mesh(geometry, material);
      mesh.name = name;
      mesh.receiveShadow = true;
      mesh.castShadow = cast && !far;
      mesh.matrixAutoUpdate = false;
      this.owned.push(geometry);
      chunk.add(mesh);
      return mesh;
    };
    add('asphalt', this.asphaltGeometry(stations), asphalt, false);

    const builders = new Map<Part, MeshBuilder>();
    const part = (name: Part): MeshBuilder => {
      if (!builders.has(name)) builders.set(name, new MeshBuilder());
      return builders.get(name)!;
    };
    const concrete = part('concrete');
    const strip = materials.shoulder ? part('shoulder') : concrete;
    for (const side of [-1, 1] as const) this.shoulder(strip, stations, side);
    const flat = concrete.indexCount;
    for (const side of [-1, 1] as const) {
      barriers.build(part, from, to, stations, side);
      this.groundStrip(part('ground'), stations, side);
    }
    for (const b of this.path.def.bridges ?? []) {
      if (b.to < from - 9 || b.from > to + 9) continue;
      deck(concrete, this.path, b, stations, from, to);
      if (!b.walls) continue;
      const land = (x: number, z: number): number => this.ctx.terrain.heightAt(x, z);
      for (const end of ['from', 'to'] as const) if (b[end] >= from && b[end] < to) abutment(concrete, this.path, b, end, (side) => this.lastLine(b, end, side), land);
    }
    const walls = this.wallsShadeRoad(stations);
    const casts: Record<Part, boolean> = {
      concrete: concrete.indexCount > flat, stone: walls, granite: walls, steel: true, ground: false,
      shoulder: false, fieldstone: true, earth: walls, retaining: walls, fence: true, turf: false,
    };
    for (const name of Object.keys(casts) as Part[]) {
      const builder = builders.get(name);
      if (!builder || builder.empty) continue;
      const mesh = add(name, builder.build(), materials[name]!, casts[name]);
      if (name !== 'concrete' || !flat || far) continue;
      // The strips beside the asphalt lie flat: only the parapet behind them in the index throws a shadow.
      castOnly(mesh, flat, concrete.indexCount - flat);
    }
    if (this.plain && !far && this.look.studs !== false) add('studs', this.simpleStuds(from, to), this.studMaterial(), false);
    return chunk;
  }

  /** Whether a retaining wall stands between the sun and the road. The others only shade the hill behind them. */
  private wallsShadeRoad(stations: readonly number[]): boolean {
    const sun = this.ctx.sunDirection;
    for (let i = 0; i < stations.length; i += 4) {
      for (const side of [-1, 1] as const) {
        if (this.path.wallHeight(stations[i], sideName(side)) < 0.4) continue;
        const f = this.sweeper.edge(stations[i], side);
        if (f.ox * sun.x + f.oz * sun.z > 0) return true;
      }
    }
    return false;
  }

  // ---------------------------------------------------------------- asphalt

  private asphaltGeometry(stations: number[]): BufferGeometry {
    const p = this.path;
    // Everything varies evenly across the road; a few columns only keep the long triangles in bends well shaped.
    const cols = 4;
    const rows = stations.length;
    const n = rows * (cols + 1);
    const position = new Float32Array(n * 3);
    const normal = new Float32Array(n * 3);
    const uv = new Float32Array(n * 2);
    const road = new Float32Array(n * 4);
    const site = new Float32Array(n * 4);
    const dir = new Float32Array(n * 2);
    const snow = p.snowy ? new Float32Array(n) : null;
    const index: number[] = [];
    let v = 0;
    for (let r = 0; r < rows; r++) {
      const s = stations[r];
      const h = p.lookup(p.heading, s);
      const cos = Math.cos(h);
      const sin = Math.sin(h);
      const grade = p.lookup(p.grade, s);
      const bank = Math.tan(p.lookup(p.bank, s));
      const hl = p.lookup(p.halfLeft, s);
      const hr = p.lookup(p.halfRight, s);
      const cx = p.lookup(p.x, s);
      const cy = p.lookup(p.y, s);
      const cz = p.lookup(p.z, s);
      // right × forward, with right = (cos, bank, -sin) and forward = (-sin, grade, -cos).
      const nx = bank * -cos - -sin * grade;
      const nz = cos * grade - bank * -sin;
      const nl = Math.hypot(nx, 1, nz);
      const canopy = p.lookup(p.canopy, s);
      const wet = p.lookup(p.wetness, s);
      const uphill = this.uphillSide(s);
      const sky = 1 - 0.5 * canopy - 0.16;
      const sun = this.sunlit(cx, cy, cz);
      const mark = this.centreLine(s);
      for (let c = 0; c <= cols; c++) {
        const d = -hl + ((hl + hr) * c) / cols;
        position[v * 3] = cx + cos * d;
        position[v * 3 + 1] = cy + bank * d;
        position[v * 3 + 2] = cz - sin * d;
        normal[v * 3] = nx / nl;
        normal[v * 3 + 1] = 1 / nl;
        normal[v * 3 + 2] = nz / nl;
        uv[v * 2] = d;
        uv[v * 2 + 1] = s;
        road.set([hl, hr, mark, uphill], v * 4);
        site.set([wet, canopy, sky, sun], v * 4);
        if (snow) snow[v] = p.lookup(p.snow, s);
        dir[v * 2] = -sin;
        dir[v * 2 + 1] = -cos;
        if (r < rows - 1 && c < cols) {
          const a = v;
          const b = v + 1;
          const e = v + cols + 2;
          const f = v + cols + 1;
          index.push(a, b, e, a, e, f);
        }
        v++;
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(position, 3));
    g.setAttribute('normal', new BufferAttribute(normal, 3));
    g.setAttribute('uv', new BufferAttribute(uv, 2));
    g.setAttribute('aRoad', new BufferAttribute(road, 4));
    g.setAttribute('aSite', new BufferAttribute(site, 4));
    g.setAttribute('aDir', new BufferAttribute(dir, 2));
    if (snow) g.setAttribute('aSnow', new BufferAttribute(snow, 1));
    g.setIndex(index);
    g.computeBoundingSphere();
    return g;
  }

  /** -1 mountain on the left … 1 on the right, turning over gradually where the road crosses the ridge. */
  private uphillSide(s: number): number {
    let sum = 0;
    for (let q = -40; q <= 40; q += 8) sum += this.uphillSign(s + q);
    return sum / 11;
  }

  private uphillSign(s: number): number {
    const left = this.path.wallHeight(s, 'left');
    const right = this.path.wallHeight(s, 'right');
    if (left > 1 && right > 1) return left >= right ? -0.5 : 0.5;
    return left >= right ? -1 : 1;
  }

  /** 0 dashed on open straights, 1 solid, 2 double through the tight bends. */
  private centreLine(s: number): number {
    let worst = 0;
    for (let q = -50; q <= 70; q += 10) worst = Math.max(worst, Math.abs(this.path.curvatureAt(s + q)));
    return worst < 1 / 700 ? 0 : worst > 1 / 100 ? 2 : 1;
  }

  /** 1 where the sun clears the terrain, falling softly to 0 in mountain shadow. */
  private sunlit(x: number, y: number, z: number): number {
    const sun = this.ctx.sunDirection;
    // With `shade` in its weather plan the air itself carries the shadow of the land, see LandLight.ts.
    if (sun.y <= 0.02 || this.ctx.world.weather?.shade) return 1;
    let clear = 1;
    for (let t = 24; t < 1500; t *= 1.22) {
      const gap = y + 2 + sun.y * t - this.ctx.terrain.heightAt(x + sun.x * t, z + sun.z * t);
      clear = Math.min(clear, 0.5 + gap / (t * 0.035 + 1));
      if (clear <= 0) return 0;
    }
    return Math.min(1, clear);
  }

  // ---------------------------------------------------------------- shoulders and barriers

  private shoulder(out: MeshBuilder, stations: readonly number[], side: SideSign): void {
    const w = this.path.def.shoulder;
    const drain = this.look.shoulder?.drain !== false;
    const isWall = (s: number): boolean => drain && this.path.wallHeight(s, sideName(side)) > 1.2;
    // Mountain side: a lined channel at the foot of the wall. Sea side: a worn concrete strip.
    const channel: Profile = [
      [-w, 0.004], [-w + 0.3, 0.004], [-w + 0.38, -0.12], [-0.12, -0.13], [-0.04, 0.02], [0.3, 0.05],
    ];
    const strip: Profile = [
      [-w, 0.004], [-w + 0.3, 0.0], [-w + 0.38, -0.015], [-0.12, -0.03], [-0.04, -0.03], [0.3, -0.03],
    ];
    // Without a channel anywhere in the piece Low leaves out the two points in the middle, a step of three centimetres.
    const kept = this.plain && !stations.some(isWall) ? [0, 1, 3, 5] : [0, 1, 2, 3, 4, 5];
    this.sweeper.sweep(
      out,
      stations,
      side,
      (s) => {
        const all = isWall(s) ? channel : strip;
        const level = kept.length < 6 ? kept.map((k) => all[k]) : all;
        if (this.look.shoulder?.flush === false) return level;
        const bank = Math.tan(this.path.lookup(this.path.bank, s)) * side;
        // The inner edge lies a little below the edge of the asphalt.
        return level.map(([o, y], k) => (k ? [o, y + bank * Math.min(0, o)] : [o - 0.005, bank * o - 0.004]));
      },
      (s, i) => {
        const k = kept[i];
        const wall = isWall(s);
        const dark = wall ? [0.62, 0.6, 0.4, 0.3, 0.45, 0.4][k] : [0.6, 0.55, 0.5, 0.46, 0.42, 0.4][k];
        return [dark, dark * 0.98, dark * 0.9, 0];
      },
    );
  }

  /** The ground across the road axis at one station, from `start` metres behind the barrier line outwards. */
  private groundLine(s: number, side: SideSign): { isWall: boolean; start: number; points: Vector3[] } {
    const wall = this.path.wallHeight(s, sideName(side));
    const isWall = wall > 0.4;
    const start = isWall ? this.barriers.crest(s, side, wall) : 0.3;
    const base = isWall ? wall - 0.02 : -0.05;
    const f = this.sweeper.edge(s, side);
    const points = GROUND_REACH.map((o) => {
      const off = start + o;
      const x = f.x + f.ox * off;
      const z = f.z + f.oz * off;
      const t = o / 4.6;
      const w = t >= 1 ? 1 : t * t * (3 - 2 * t);
      const near = f.y + base + (isWall ? 0.3 * o : -0.03 * o);
      const far = this.path.def.bridges ? this.landBeside(s, side, off, x, z, f.y) : this.ctx.terrain.heightAt(x, z);
      let y = near + (far - near) * w - (o === 5.3 ? 0.4 : 0);
      // Where the place has laid ground of its own over the land (rice terraces), the strip dives below it.
      if (this.ctx.terrain.covered?.(x, z)) y = Math.min(y, far - 0.35);
      return new Vector3(x, y, z);
    });
    return { isWall, start, points };
  }

  /** Height of the land behind the barrier, right behind an abutment that of the ground a little further back. */
  private landBeside(s: number, side: SideSign, off: number, x: number, z: number, y: number): number {
    const back = firmGround(this.path, s, side * (this.path.lookup(side < 0 ? this.path.halfLeft : this.path.halfRight, s) + this.path.def.shoulder + off));
    if (back === s) return this.ctx.terrain.heightAt(x, z);
    // The frame is the one the caller works with.
    const f = this.sweeper.edge(back, side);
    const height = this.ctx.terrain.heightAt(f.x + f.ox * off, f.z + f.oz * off) + y - f.y;
    this.sweeper.edge(s, side);
    return height;
  }

  /** The ground line right at the end of an opening, which may cross the road at an angle. */
  private lastLine(b: BridgeDef, end: 'from' | 'to', side: SideSign): { d: number; at: Vector3 }[] {
    const { start } = this.groundLine(b[end], side);
    const edge = this.path.lookup(side < 0 ? this.path.halfLeft : this.path.halfRight, b[end]) + this.path.def.shoulder;
    return GROUND_REACH.map((o, k) => {
      const d = side * (edge + start + o);
      return { d, at: this.groundLine(b[end] + (b.skew ?? 0) * d, side).points[k] };
    });
  }

  /** The ground lines of the strip, one list for every stretch of solid ground. */
  private solidGround(stations: readonly number[], side: SideSign): { isWall: boolean; points: Vector3[] }[][] {
    const all = (list: readonly number[]): { isWall: boolean; points: Vector3[] }[] => list.map((s) => this.groundLine(s, side));
    const out: { isWall: boolean; points: Vector3[] }[][] = [];
    const last = stations[stations.length - 1];
    let rest = stations;
    let first: { isWall: boolean; points: Vector3[] }[] = [];
    for (const b of this.path.def.bridges ?? []) {
      const edge = side * (this.path.lookup(side < 0 ? this.path.halfLeft : this.path.halfRight, b.from) + this.path.def.shoulder);
      const slant = (b.skew ?? 0) * side;
      const [from, to] = [b.from + (b.skew ?? 0) * edge, b.to + (b.skew ?? 0) * edge];
      if (to <= rest[0] || from >= last) continue;
      const line = (end: 'from' | 'to'): { isWall: boolean; points: Vector3[] } => ({ isWall: false, points: this.lastLine(b, end, side).map((q) => q.at) });
      if (from > rest[0]) out.push([...first, ...all(rest.filter((s) => s < from - 0.15 + Math.min(0, slant * 6))), line('from')]);
      if (to >= last) return out;
      first = [line('to')];
      rest = [...rest.filter((s) => s > to + 0.15 + Math.max(0, slant * 6))];
    }
    out.push([...first, ...all(rest)]);
    return out;
  }

  /** The same as a profile, for the ends of walls that reach up to it. */
  private hillside(s: number, side: SideSign): Profile {
    const { start, points } = this.groundLine(s, side);
    const { y } = this.sweeper.edge(s, side);
    return points.map((p, k) => [start + GROUND_REACH[k], p.y - y] as const);
  }

  /** Verge or hillside from the barrier out to where the terrain mesh takes over. */
  private groundStrip(out: MeshBuilder, stations: readonly number[], side: SideSign): void {
    if (this.path.def.bridges) for (const lines of this.solidGround(stations, side)) this.groundPiece(out, lines, side);
    else this.groundPiece(out, stations.map((s) => this.groundLine(s, side)), side);
  }

  private groundPiece(out: MeshBuilder, lines: readonly { isWall: boolean; points: Vector3[] }[], side: SideSign): void {
    const rows = lines.map((l) => l.points);
    const openness = lines.map((l) => (l.isWall ? 1 : 0));
    const n = new Vector3();
    const du = new Vector3();
    const dv = new Vector3();
    let previous: number[] | null = null;
    rows.forEach((row, i) => {
      const ring = row.map((p, k) => {
        const before = rows[Math.max(0, i - 1)][k];
        const after = rows[Math.min(rows.length - 1, i + 1)][k];
        du.subVectors(after, before);
        dv.subVectors(row[Math.min(row.length - 1, k + 1)], row[Math.max(0, k - 1)]);
        n.crossVectors(dv, du);
        if (side < 0) n.negate();
        const ao = openness[i] ? 0.85 : k === 0 ? 0.6 : 0.95;
        return out.vertex(p.x, p.y, p.z, n.x, n.y, n.z, p.x, p.z, ao, ao, ao, 1);
      });
      if (previous) for (let k = 0; k < ring.length - 1; k++) out.face(previous[k], previous[k + 1], ring[k + 1], ring[k], side < 0);
      previous = ring;
    });
  }

  private fallbackGround(textures: AsphaltTextures): Material {
    return new MeshStandardMaterial({ color: new Color(0.09, 0.12, 0.04), roughness: 0.95, map: textures.albedo });
  }

  // ---------------------------------------------------------------- ramp and studs

  private buildRamp(r: RampDef): Group {
    const p = this.path;
    const group = new Group();
    group.name = r.id;
    const rows = 20;
    const ds = [r.dMin - r.flare, r.dMin, (r.dMin + r.dMax) / 2, r.dMax, r.dMax + r.flare];
    const deck = new MeshBuilder();
    const at = { x: 0, y: 0, z: 0 };
    const grid: number[][] = [];
    const P = (s: number, d: number, lift: number): Vector3 => {
      p.toWorld(s, d, at);
      return new Vector3(at.x, at.y + p.rampHeight(s, d) + lift, at.z);
    };
    const n = new Vector3();
    for (let i = 0; i <= rows; i++) {
      const s = r.from + ((r.to - r.from) * i) / rows;
      const lift = 0.012 + 0.03 * Math.min(1, i / 2);
      grid.push(
        ds.map((d, k) => {
          const a = P(Math.max(r.from, s - 0.4), d, 0);
          const b = P(Math.min(r.to, s + 0.4), d, 0);
          const c = P(s, k === 0 ? d + 0.01 : ds[k - 1] + 0.01, 0);
          const e = P(s, k === ds.length - 1 ? d - 0.01 : ds[k + 1] - 0.01, 0);
          n.crossVectors(e.sub(c), b.sub(a));
          const q = P(s, d, k === 0 || k === ds.length - 1 ? -0.02 : lift);
          const u = (d - r.dMin) / (r.dMax - r.dMin);
          return deck.vertex(q.x, q.y, q.z, n.x, n.y, n.z, u, (s - r.from) / 6);
        }),
      );
    }
    for (let i = 0; i < rows; i++) for (let k = 0; k < ds.length - 1; k++) deck.quad(grid[i][k], grid[i][k + 1], grid[i + 1][k + 1], grid[i + 1][k]);
    // Vertical back under the lip.
    const h = p.lookup(p.heading, r.to);
    const fx = -Math.sin(h);
    const fz = -Math.cos(h);
    const back = ds.map((d) => {
      const top = P(r.to, d, 0.03);
      p.toWorld(r.to, d, at);
      const u = (d - r.dMin) / (r.dMax - r.dMin);
      return [deck.vertex(top.x, top.y, top.z, fx, 0, fz, u, 0.02, 0.3, 0.3, 0.3), deck.vertex(at.x, at.y, at.z, fx, 0, fz, u, 0.2, 0.2, 0.2, 0.2)];
    });
    for (let k = 0; k < back.length - 1; k++) deck.quad(back[k][0], back[k + 1][0], back[k + 1][1], back[k][1]);
    const texture = this.rampTexture();
    const material = new MeshStandardMaterial({ map: texture, roughness: 0.62, metalness: 0.15, vertexColors: true });
    const geometry = deck.build();
    this.owned.push(texture, material, geometry);
    const mesh = new Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    return group;
  }

  private rampTexture(): Texture {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 640;
    const g = c.getContext('2d')!;
    g.fillStyle = '#4a4744';
    g.fillRect(0, 0, 512, 640);
    for (let i = 0; i < 7; i++) {
      g.fillStyle = `rgba(${20 + i * 9},${18 + i * 8},${16 + i * 7},.35)`;
      g.fillRect(0, i * 92, 512, 4);
    }
    g.fillStyle = '#e9e2d2';
    for (let i = 0; i < 2; i++) {
      const y = 70 + i * 320;
      g.beginPath();
      g.moveTo(256, y);
      g.lineTo(436, y + 150);
      g.lineTo(436, y + 236);
      g.lineTo(256, y + 86);
      g.lineTo(76, y + 236);
      g.lineTo(76, y + 150);
      g.closePath();
      g.fill();
    }
    for (let y = 0; y < 640; y += 80) {
      g.fillStyle = (y / 80) % 2 ? '#e9e2d2' : '#b3261a';
      g.fillRect(0, y, 34, 80);
      g.fillRect(478, y, 34, 80);
    }
    for (let i = 0; i < 2600; i++) {
      const x = hash1(i) * 512;
      const y = hash1(i + 9000) * 640;
      g.fillStyle = `rgba(${30 + hash1(i + 5) * 60},${28 + hash1(i + 5) * 55},${26 + hash1(i + 5) * 50},${0.1 + hash1(i + 77) * 0.35})`;
      g.fillRect(x, y, 1 + hash1(i + 31) * 3, 4 + hash1(i + 63) * 34);
    }
    const t = new CanvasTexture(c);
    t.colorSpace = SRGBColorSpace;
    t.wrapS = t.wrapT = RepeatWrapping;
    t.anisotropy = 8;
    return t;
  }

  private studs: MeshStandardMaterial | null = null;

  private studMaterial(): MeshStandardMaterial {
    if (!this.studs) {
      this.studs = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.25, metalness: 0.1, emissive: 0xffffff, emissiveIntensity: 0.06, vertexColors: this.plain });
      this.owned.push(this.studs);
    }
    return this.studs;
  }

  /** Low: the studs of a near piece of road, only the top and the two sides that drivers see. From further away they are less than a pixel. */
  private simpleStuds(from: number, to: number): BufferGeometry {
    const p = this.path;
    const out = new MeshBuilder();
    const [half, top] = [STUD.width / 2, STUD.height + 0.009 - STUD.height / 2];
    const at = { x: 0, y: 0, z: 0 };
    const first = p.sMin + STUD.spacing / 2;
    for (let k = Math.ceil((from - first) / STUD.spacing); first + k * STUD.spacing < to; k++) {
      const s = first + k * STUD.spacing;
      const h = p.lookup(p.heading, s);
      const [fx, fz] = [-Math.sin(h), -Math.cos(h)];
      for (let lane = -1; lane <= 1; lane++) {
        const d = lane < 0 ? -p.lookup(p.halfLeft, s) + 0.2 : lane > 0 ? p.lookup(p.halfRight, s) - 0.2 : 0;
        if (p.rampHeight(s, d) > 0) continue;
        const { r, g, b } = lane ? STUD.white : STUD.amber;
        const v = (ds: number, dd: number, y: number, nx: number, ny: number, nz: number): number => {
          p.toWorld(s + ds, d + dd, at);
          return out.vertex(at.x, at.y + y, at.z, nx, ny, nz, 0, 0, r, g, b);
        };
        const l = STUD.length / 2;
        out.quad(v(-l, -half, top, 0, 1, 0), v(-l, half, top, 0, 1, 0), v(l, half, top, 0, 1, 0), v(l, -half, top, 0, 1, 0));
        out.quad(v(-l, -half, -0.01, -fx, 0, -fz), v(-l, half, -0.01, -fx, 0, -fz), v(-l, half, top, -fx, 0, -fz), v(-l, -half, top, -fx, 0, -fz));
        out.quad(v(l, half, -0.01, fx, 0, fz), v(l, -half, -0.01, fx, 0, fz), v(l, -half, top, fx, 0, fz), v(l, half, top, fx, 0, fz));
      }
    }
    return out.build();
  }

  /** Reflective road studs along both edge lines and the centre line. */
  private buildStuds(): void {
    const p = this.path;
    const geometry = new BoxGeometry(STUD.width, STUD.height, STUD.length);
    const material = this.studMaterial();
    this.owned.push(geometry);
    const { spacing, white, amber } = STUD;
    const m = new Matrix4();
    const q = new Quaternion();
    const at = new Vector3();
    const one = new Vector3(1, 1, 1);
    for (let from = p.sMin; from < p.sMax; from += 512) {
      const to = Math.min(p.sMax, from + 512);
      const count = Math.floor((to - from) / spacing) * 3;
      const mesh = new InstancedMesh(geometry, material, count);
      let i = 0;
      for (let k = 0; k < count / 3; k++) {
        const s = from + (k + 0.5) * spacing;
        q.setFromAxisAngle(UP, p.lookup(p.heading, s));
        for (let lane = -1; lane <= 1; lane++) {
          const d = lane < 0 ? -p.lookup(p.halfLeft, s) + 0.2 : lane > 0 ? p.lookup(p.halfRight, s) - 0.2 : 0;
          p.toWorld(s, d, at);
          at.y += p.rampHeight(s, d) > 0 ? -1 : 0.009;
          mesh.setMatrixAt(i, m.compose(at, q, one));
          mesh.setColorAt(i++, lane === 0 ? amber : white);
        }
      }
      mesh.computeBoundingSphere();
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }
  }

  setWetness(value: number): void {
    for (const m of this.asphalt) m.userData.uniforms.uWetness.value = value;
  }

  /** Last frame's colour and depth, for reflections on wet asphalt. */
  setSceneHistory(color: Texture | null, depth: Texture | null, viewProjection: Matrix4): void {
    for (const m of this.asphalt) {
      const u = m.userData.uniforms;
      u.uSceneColor.value = color;
      u.uSceneDepth.value = depth;
      u.uSceneOn.value = color && depth ? 1 : 0;
      u.uSceneMatrix.value.copy(viewProjection);
      u.uSceneMatrixInv.value.copy(viewProjection).invert();
    }
  }

  update(_dt: number, { camera }: WorldView): void {
    if (!this.copies.length) return;
    const zoom = Math.tan((camera.fov * Math.PI) / 360) / Math.tan(Math.PI / 6);
    const limit = this.coarseFrom;
    for (const { near, far, box } of this.copies) {
      // A little later on the way out than on the way in, so that a chunk at the limit does not flicker.
      const coarse = box.distanceToPoint(camera.position) * zoom > (far.visible ? limit - 12 : limit);
      near.visible = !coarse;
      far.visible = coarse;
    }
  }

  dispose(): void {
    this.group.removeFromParent();
    this.group.traverse((node) => {
      if (node instanceof InstancedMesh) node.dispose();
    });
    for (const item of this.owned) item.dispose();
    this.owned.length = 0;
  }
}
