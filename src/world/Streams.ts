import {
  BufferAttribute,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  InstancedMesh,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  Mesh,
  RepeatWrapping,
  Sphere,
  Vector3,
  WebGLRenderTarget,
  DataArrayTexture,
  DataTexture,
  HalfFloatType,
  RGBAFormat,
  SRGBColorSpace,
  type Material,
  type Scene,
  type Texture,
} from 'three';
import { breathe, inSteps } from '../core/pace';
import type { StreamSound, StreamsPlan } from './plans/streams';
import { landPictures } from './road/surfaces';
import { bakeInPieces, bakeMaterial } from './shaders/skyBake';
import { createBedMaterial, createStoneMaterial, type StreamUniforms } from './shaders/stream';
import { PEBBLE_FRAGMENT, PUFF_FRAGMENT, RIPPLE_FRAGMENT, VEIL_FRAGMENT } from './shaders/streamBake';
import { followStream, type Course, type Fall, type Reach } from './shaders/streamCourse';
import { createFallMaterial, createMistMaterial } from './shaders/streamFall';
import { BED_SIZES, FALL_SIZES, MeshParts, addFall, addReach, addWetRock, cutReach, rockFace, scatterStones, stoneGeometry, type Light, type Stone } from './shaders/streamMesh';
import { SPLIT_HEIGHT, SPLIT_WIDTH, splitting, type Knob } from './shaders/streamSplit';
import type { TerrainMasks, WorldContext, WorldSystem, WorldView } from './types';

/** Everything here has soft edges, so it comes after land, sea and sky, but before all other things one sees through. */
const ORDER = -40;
/** Draw calls at most: running water, falling water; one more each for mist and loose stones. */
const BED_MESHES = 5;
const FALL_MESHES = 4;
/** Cross-sections of running water, eight triangles each. */
const MOST_ROWS = 1000;
/** Falls with a picture of their own; smaller ones share a few. */
const OWN_PICTURES = 20;
const SHARED_PICTURES = 4;
/** Metres within which loose stones are drawn, and how many at most. */
const STONE_REACH = 95;
const MOST_STONES = 120;
/** What is still heard of water below the ice. */
const BELOW_ICE = 0.3;

/**
 * Brooks, irrigation channels and waterfalls above y = 0. The lines of the plan are followed over the land once: that
 * gives running water, falls with the arc and the speed of real ones, pools at their feet, stones, mist, and the
 * places where all this can be heard. Everything that moves afterwards moves in the shaders.
 */
export class Streams implements WorldSystem {
  /** Where the water can be heard, after load(). */
  readonly sounds: StreamSound[] = [];
  readonly group = new Group();
  private readonly owned: { dispose(): void }[] = [];
  private uniforms: StreamUniforms | null = null;
  private scene: Scene | null = null;
  private clock = 0;
  private ice = false;
  private stones: Stone[] = [];
  private stoneMesh: InstancedMesh | null = null;
  private readonly gathered = new Vector3(Infinity, 0, 0);

  constructor() {
    this.group.name = 'streams';
  }

  async load(ctx: WorldContext, onProgress?: (fraction: number) => void): Promise<void> {
    const plan = ctx.world.streams;
    if (!plan?.streams.length) return;
    const { terrain, path, quality } = ctx;
    this.scene = ctx.scene;
    const courses: Course[] = [];
    for (const [i, def] of plan.streams.entries()) {
      courses.push(followStream(def, i + 1, terrain, path, (text) => console.warn(`[streams] stream ${i}: ${text}`)));
      await breathe();
    }
    onProgress?.(0.3);
    this.listen(courses);
    if (ctx.frozen) for (const sound of this.sounds) sound.strength *= BELOW_ICE;
    const light = lightOf(ctx);
    const falls = courses.flatMap((c) => c.falls).sort((a, b) => b.height * b.lip - a.height * a.lip);
    const { pictures, knobs } = await this.split(falls);
    this.uniforms = await this.prepare(ctx, plan, pictures);
    onProgress?.(0.6);

    const faces = falls.map((fall, i) => rockFace(fall, knobs[i], terrain, i));
    const cut = (scale: number): Reach[] => {
      const pieces = courses.flatMap((c) => c.reaches.flatMap((r) => cutReach(r, scale)));
      return scale < 8 && pieces.reduce((sum, r) => sum + r.rows.length, 0) > MOST_ROWS ? cut(scale * 1.3) : pieces;
    };
    const pieces = cut(1 / quality.lodScale);
    const middleOf = (o: Reach | Fall): Vector3 => {
      const p = o.rows[o.rows.length >> 1];
      return new Vector3(p.x, p.y, p.z);
    };
    type Piece = { reach: Reach } | { fall: Fall; index: number };
    const beds: Piece[] = [...pieces.map((reach) => ({ reach })), ...falls.map((fall, index) => ({ fall, index }))];
    const bed = this.own(createBedMaterial(this.uniforms, ctx.frozen));
    for (const group of gather(beds, (b) => middleOf('reach' in b ? b.reach : b.fall), BED_MESHES)) {
      const parts = new MeshParts(BED_SIZES);
      for (const b of group) {
        if ('reach' in b) addReach(parts, b.reach, terrain, light);
        else addWetRock(parts, b.fall, faces[b.index], light);
      }
      this.add('stream-bed', parts, true, bed, ORDER);
      await breathe();
    }
    onProgress?.(0.8);
    const water = this.own(createFallMaterial(this.uniforms, quality.water, ctx.frozen));
    for (const group of gather(falls.map((fall, index) => ({ fall, index })), (f) => middleOf(f.fall), FALL_MESHES)) {
      const parts = new MeshParts(FALL_SIZES);
      // Within one draw call the far ones should come first; from the road that is mostly the order of distance.
      for (const { fall, index } of group.sort((a, b) => b.fall.road - a.fall.road)) addFall(parts, fall, faces[index], slotOf(index), light);
      this.add('stream-fall', parts, false, water, ORDER + 2);
      await breathe();
    }
    this.ice = !!ctx.frozen;
    if (!this.ice) this.addMist(falls, light, quality.particles);
    this.stones = courses.flatMap((c, i) => c.reaches.flatMap((r, k) => scatterStones(r, terrain, light, i * 97 + k, quality.floraDensity)));
    this.addStones();
    if (this.triangles > 17000) console.warn(`[streams] ${this.triangles} triangles without the stones: leave out some falls far from the road`);
    ctx.scene.add(this.group);
    onProgress?.(1);
  }

  /** Triangles of the fixed meshes. */
  get triangles(): number {
    let sum = 0;
    for (const m of this.group.children as Mesh[]) sum += ((m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3) * ((m as InstancedMesh).count ?? (m.geometry as InstancedBufferGeometry).instanceCount ?? 1);
    return sum;
  }

  private own<T extends { dispose(): void }>(thing: T): T {
    this.owned.push(thing);
    return thing;
  }

  private add(name: string, parts: MeshParts, normals: boolean, material: Material, order: number): void {
    if (!parts.triangles) return;
    const mesh = new Mesh(this.own(parts.build(normals)), material);
    mesh.name = name;
    mesh.renderOrder = order;
    mesh.receiveShadow = normals;
    mesh.matrixAutoUpdate = false;
    this.group.add(mesh);
  }

  /** The picture of how the water spreads, one layer for each large fall. */
  private async split(falls: Fall[]): Promise<{ pictures: DataArrayTexture; knobs: Knob[][] }> {
    const layers = Math.min(falls.length, OWN_PICTURES) || 1;
    const data = new Uint16Array(SPLIT_WIDTH * SPLIT_HEIGHT * 4 * layers);
    const knobs: Knob[][] = falls.map(() => []);
    for (const [i, fall] of falls.slice(0, layers).entries()) {
      const one = await inSteps(splitting(fall, i + 1));
      data.set(one.data, i * SPLIT_WIDTH * SPLIT_HEIGHT * 4);
      knobs[i] = one.knobs;
    }
    const pictures = this.own(new DataArrayTexture(data, SPLIT_WIDTH, SPLIT_HEIGHT, layers));
    pictures.type = HalfFloatType;
    pictures.format = RGBAFormat;
    pictures.magFilter = pictures.minFilter = LinearFilter;
    pictures.needsUpdate = true;
    return { pictures, knobs };
  }

  private async prepare(ctx: WorldContext, plan: StreamsPlan, pictures: DataArrayTexture): Promise<StreamUniforms> {
    const { renderer, assets, quality } = ctx;
    const tile = async (fragment: string, size: number): Promise<Texture> => {
      const target = this.own(new WebGLRenderTarget(size, size, {
        depthBuffer: false, generateMipmaps: true, magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter, wrapS: RepeatWrapping, wrapT: RepeatWrapping, anisotropy: quality.anisotropy,
      }));
      await bakeInPieces(renderer, bakeMaterial(fragment, {}), target);
      return target.texture;
    };
    // Of the normals only x and y are read, so either picture will do.
    const stone = async (): Promise<(Texture | null)[]> => {
      const name = plan.rock ?? 'granite';
      const land = await landPictures(assets, name, ctx.world);
      if (land) return [land.colour, land.relief];
      const set = `textures/surfaces/${name}`;
      return Promise.all([
        assets.texture(`${set}_albedo.webp`, { srgb: true, anisotropy: quality.anisotropy }), assets.texture(`${set}_normal.webp`, { anisotropy: quality.anisotropy }),
      ]);
    };
    const [pebbles, ripple, veil, puff, [rock, rockNormal]] = await Promise.all([
      tile(PEBBLE_FRAGMENT, 512), tile(RIPPLE_FRAGMENT, 512), tile(VEIL_FRAGMENT, 512), tile(PUFF_FRAGMENT, 256),
      stone(),
    ]);
    const plain = (r: number, g: number, b: number, srgb: boolean): Texture => {
      const t = this.own(new DataTexture(new Uint8Array([r, g, b, 255]), 1, 1));
      if (srgb) t.colorSpace = SRGBColorSpace;
      t.needsUpdate = true;
      return t;
    };
    return {
      uTime: { value: 0 }, uPebbles: { value: pebbles }, uRipple: { value: ripple }, uVeil: { value: veil }, uPuff: { value: puff }, uSplit: { value: pictures },
      uRock: { value: rock ?? plain(120, 114, 104, true) }, uRockNormal: { value: rockNormal ?? plain(128, 128, 255, false) },
      uRockTint: { value: new Vector3(...(plan.rockTint ?? [1, 1, 1])) }, uDeep: { value: new Vector3(...(plan.deep ?? [0.018, 0.034, 0.026])) }, uClear: { value: new Vector3(...(plan.clear ?? [0.9, 0.42, 0.55])) },
      uSky: { value: null }, uSkyLod: { value: 0 }, uSkyPower: { value: 1 },
    };
  }

  /** Spray: puffs that rise where the water strikes, drift down the valley and thin out. */
  private addMist(falls: Fall[], light: Light, density: number): void {
    const from: number[] = [];
    const way: number[] = [];
    const look: number[] = [];
    let seed = 0.317;
    const next = (): number => (seed = (seed * 97.13 + 0.7131) % 1);
    for (const fall of falls) {
      if (fall.height < 2.4 || fall.channel || fall.mist <= 0) continue;
      const foot = fall.rows[fall.rows.length - 1];
      const power = Math.min(1, Math.sqrt(fall.height / 45)) * Math.min(1.3, 0.45 + 0.12 * fall.lip) * fall.mist * Math.sqrt(fall.flow);
      const count = Math.round(4 + Math.min(30, fall.height * 0.55) * Math.min(1, fall.mist) * density);
      const size = 1.2 + 1.5 * Math.sqrt(fall.height);
      const [sun, sky] = light(foot.x + fall.dx * 3, foot.y + size * 0.5, foot.z + fall.dz * 3);
      for (let i = 0; i < count; i++) {
        const side = (next() - 0.5) * fall.foot * 1.1;
        const far = 0.1 + 1.3 * next() ** 2;
        const grown = size * (0.55 + 0.75 * next());
        from.push(foot.x - fall.dz * side + fall.dx * size * 0.06, foot.y + size * 0.1, foot.z + fall.dx * side + fall.dz * size * 0.06, grown);
        way.push(fall.dx * size * far - fall.dz * side * 0.7, size * (0.02 + 0.6 * next() * next()), fall.dz * size * far + fall.dx * side * 0.7, 1 / (2.6 + 0.8 * Math.sqrt(fall.height) + 2.5 * next()));
        look.push(next(), Math.min(0.5, (0.21 / Math.sqrt(density)) * power * (0.5 + 0.8 * next())), sun, sky);
      }
    }
    if (!from.length) return;
    const geometry = this.own(new InstancedBufferGeometry());
    geometry.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    geometry.setAttribute('aFrom', new InstancedBufferAttribute(new Float32Array(from), 4));
    geometry.setAttribute('aWay', new InstancedBufferAttribute(new Float32Array(way), 4));
    geometry.setAttribute('aLook', new InstancedBufferAttribute(new Float32Array(look), 4));
    geometry.instanceCount = from.length / 4;
    const mesh = new Mesh(geometry, this.own(createMistMaterial(this.uniforms!)));
    mesh.name = 'stream-mist';
    mesh.frustumCulled = false;
    mesh.renderOrder = ORDER + 3;
    mesh.userData.moving = true;
    this.group.add(mesh);
  }

  private addStones(): void {
    if (!this.stones.length) return;
    const geometry = this.own(stoneGeometry());
    const most = Math.min(MOST_STONES, this.stones.length);
    geometry.setAttribute('aStone', new InstancedBufferAttribute(new Float32Array(most * 4), 4));
    geometry.setAttribute('aSky', new InstancedBufferAttribute(new Float32Array(most), 1));
    const mesh = new InstancedMesh(geometry, this.own(createStoneMaterial(this.uniforms!, STONE_REACH)), most);
    mesh.name = 'stream-stones';
    mesh.renderOrder = ORDER + 1;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.boundingSphere = new Sphere();
    mesh.userData.moving = true;
    mesh.count = 0;
    this.stoneMesh = this.own(mesh);
    this.group.add(mesh);
  }

  /** Picks the stones round the camera again after it has moved some metres. */
  private gatherStones(eye: Vector3): void {
    const mesh = this.stoneMesh;
    if (!mesh || eye.distanceToSquared(this.gathered) < 36) return;
    this.gathered.copy(eye);
    const near = this.stones.map((s) => ({ s, q: Math.hypot(s.x - eye.x, s.y - eye.y, s.z - eye.z) })).filter((o) => o.q < STONE_REACH + 6);
    if (near.length > mesh.instanceMatrix.count) near.sort((a, b) => a.q / (0.3 + a.s.size) - b.q / (0.3 + b.s.size)).length = mesh.instanceMatrix.count;
    const shape = mesh.geometry.attributes.aStone as InstancedBufferAttribute;
    const sky = mesh.geometry.attributes.aSky as InstancedBufferAttribute;
    const m = MATRIX;
    near.forEach(({ s }, i) => {
      // The stone looks downstream: its +z is the way the water goes.
      m.set(s.dz * s.size, 0, s.dx * s.size, s.x, 0, s.size, -s.slope * s.size, s.y, -s.dx * s.size, 0, s.dz * s.size, s.z, 0, 0, 0, 1);
      mesh.setMatrixAt(i, m);
      shape.setXYZW(i, s.size, s.swift, s.seed, s.sun);
      sky.setX(i, s.sky);
    });
    mesh.count = near.length;
    mesh.visible = near.length > 0;
    mesh.instanceMatrix.needsUpdate = shape.needsUpdate = sky.needsUpdate = true;
  }

  private listen(courses: Course[]): void {
    for (const { reaches, falls } of courses) {
      for (const f of falls) {
        const foot = f.rows[f.rows.length - 1];
        const strength = Math.min(1, 0.16 * Math.sqrt(f.height) * Math.sqrt(0.35 + 0.22 * f.lip) * Math.sqrt(f.flow));
        if (strength > 0.04) this.sounds.push({ x: foot.x, y: foot.y, z: foot.z, strength, kind: 'fall' });
      }
      for (const r of reaches) {
        let from = 0;
        for (let i = 0; i < r.rows.length; i++) {
          if (r.rows[i].s - r.rows[from].s < 45 && i < r.rows.length - 1) continue;
          const part = r.rows.slice(from, i + 1);
          from = i;
          const m = part[part.length >> 1];
          const white = part.reduce((sum, p) => sum + p.white, 0) / part.length;
          const strength = Math.min(0.4, (0.03 + 0.3 * white) * Math.sqrt(m.half) * r.flow * (r.channel ? 0.5 : 1));
          if (m.road < 160 && strength > 0.02) this.sounds.push({ x: m.x, y: m.y, z: m.z, strength, kind: 'brook' });
        }
      }
    }
  }

  update(dt: number, view: WorldView): void {
    const { uniforms: u, scene } = this;
    if (!u || !scene) return;
    // Tiles repeat after whole seconds times their length; an hour of driving loses no precision in the shader.
    if (!this.ice) this.clock += dt;
    u.uTime.value = this.clock % 3600;
    const sky = scene.environment;
    if (sky && u.uSky.value !== sky) {
      u.uSky.value = sky;
      u.uSkyLod.value = Math.max(0, (sky.mipmaps?.length ?? 1) - 1);
    }
    u.uSkyPower.value = scene.environmentIntensity;
    this.group.visible = !!sky;
    this.gatherStones(view.camera.position);
  }

  dispose(): void {
    this.group.removeFromParent();
    this.group.clear();
    for (const thing of this.owned) thing.dispose();
    this.owned.length = 0;
    this.sounds.length = 0;
    this.stones = [];
    this.stoneMesh = null;
    this.uniforms = null;
  }
}

const MATRIX = new Matrix4();

const slotOf = (index: number): number => (index < OWN_PICTURES ? index : OWN_PICTURES - 1 - (index % SHARED_PICTURES));

/** Sorts things into at most `most` groups of neighbours. */
function gather<T>(things: T[], middle: (thing: T) => Vector3, most: number): T[][] {
  if (things.length <= 1) return things.length ? [things] : [];
  const points = things.map(middle);
  // Start with places far from each other, then let everything join the nearest a few times.
  const seeds = [points[0].clone()];
  while (seeds.length < most) {
    let far = 0;
    let best = points[0];
    for (const p of points) {
      const d = Math.min(...seeds.map((s) => s.distanceTo(p)));
      if (d > far) {
        far = d;
        best = p;
      }
    }
    if (far < 160) break;
    seeds.push(best.clone());
  }
  let of: number[] = [];
  for (let round = 0; round < 6; round++) {
    of = points.map((p) => seeds.reduce((best, s, i) => (s.distanceToSquared(p) < seeds[best].distanceToSquared(p) ? i : best), 0));
    seeds.forEach((s, i) => {
      const mine = points.filter((_, k) => of[k] === i);
      if (mine.length) s.copy(mine.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(mine.length));
    });
  }
  return seeds.map((_, i) => things.filter((_t, k) => of[k] === i)).filter((g) => g.length);
}

/** Looks from a place to the sun and round the horizon, over the land and under its trees. */
function lightOf(ctx: WorldContext): Light {
  const { terrain, sunDirection: sun } = ctx;
  const masks: TerrainMasks = { forest: 0, rock: 0, sand: 0, flow: 0 };
  const known = new Map<string, readonly [number, number]>();
  return (x, y, z) => {
    const key = `${Math.round(x / 2.5)},${Math.round(y / 2.5)},${Math.round(z / 2.5)}`;
    let light = known.get(key);
    if (light) return light;
    let clear = 1;
    // Where the air carries the shadow of the land only the banks of the brook are left to look at.
    const far = ctx.world.weather?.shade ? 14 : 2600;
    for (let t = 3; t < far; t *= 1.35) clear = Math.min(clear, (y + sun.y * t - terrain.heightAt(x + sun.x * t, z + sun.z * t)) / t);
    let open = 0;
    for (let i = 0; i < 8; i++) {
      const a = (i + 0.5) * (Math.PI / 4);
      let highest = 0;
      for (let t = 2.5; t < 900; t *= 2.1) highest = Math.max(highest, (terrain.heightAt(x + Math.cos(a) * t, z + Math.sin(a) * t) - y) / t);
      open += 1 / (1 + highest * highest) / 8;
    }
    const { forest } = terrain.masksAt(x, z, masks);
    const s = Math.min(1, Math.max(0, clear / 0.05 + 0.3));
    light = [s * s * (3 - 2 * s), open * (1 - 0.45 * forest)];
    known.set(key, light);
    return light;
  };
}
