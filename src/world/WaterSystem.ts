import {
  CircleGeometry,
  CustomBlending,
  DataTexture,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  NearestFilter,
  OneFactor,
  OneMinusSrcAlphaFactor,
  RGFormat,
  RepeatWrapping,
  ShaderMaterial,
  SrcAlphaFactor,
  UniformsLib,
  UniformsUtils,
  Vector2,
  Vector3,
  Vector4,
  WebGL3DRenderTarget,
  WebGLRenderTarget,
  ZeroFactor,
  type IUniform,
  type Scene,
  type Texture,
  type WebGLRenderer,
} from 'three';
import type { MapLine, RiverPlan } from './plans/water';
import { bakeInPieces, bakeMaterial } from './shaders/skyBake';
import { seaFragment } from './shaders/water';
import { FOAM_FRAGMENT, SHORE_FINISH, SHORE_JUMP, SHORE_SEED, WAVES_FRAGMENT, WAVE_LOOP } from './shaders/waterBake';
import { WATER_VERTEX } from './shaders/waterCommon';
import { COURSE_TURN, RiverCourse, riverBoat, type CoursePoint } from './shaders/waterCourse';
import { areaRound, areaUniform, openSea, readBed, skylineOf, type Area } from './shaders/waterMaps';
import { CAUSTIC_SIZE, bakeCaustics } from './shaders/waterReef';
import { RIVER_LIGHT, riverFragment } from './shaders/waterRiver';
import type { TerrainQuery, WorldContext, WorldSystem, WorldView } from './types';

/** Edge length of a wave tile in metres; matches the calls of addWaves in the shader. */
const WAVE_SIZES = [560, 118, 27, 6.1] as const;
const RADIUS = 31000;
/** The fine map of a river never gets more texels than this, however far it winds. */
const RIVER_TEXELS = 2.4e6;

/**
 * The water at y = 0: a sea to the horizon with its lagoon, or a river between its walls. A flat disc follows the
 * camera; everything else happens in the shader: waves from a looping spectral tile, light from the bottom through the
 * water, the baked sky as reflection, glitter, surf. Depth and distance to the shore come from the terrain, sampled
 * once into two maps. What the water of a place is like is its `WaterPlan`.
 */
export class WaterSystem implements WorldSystem {
  /** The line a river follows, for boats and whatever else keeps to it. Null at sea. */
  course: RiverCourse | null = null;
  private mesh: Mesh | null = null;
  private material: ShaderMaterial | null = null;
  private scene: Scene | null = null;
  private readonly owned: { dispose(): void }[] = [];
  private clock = 0;
  /** Direction the foam drifts to, metres per second. */
  private readonly drift = new Vector2();
  private river: RiverPlan | null = null;
  /** Bakes again how the light reaches a river; called when the sun has moved. */
  private relight: (() => Promise<void>) | null = null;
  private sun: Vector3 | null = null;
  private readonly sunBaked = new Vector3();
  private readonly spot: CoursePoint = { x: 0, z: 0, dx: 0, dz: 1 };

  async load(ctx: WorldContext, onProgress?: (fraction: number) => void): Promise<void> {
    const plan = ctx.world.water;
    if (!plan) return;
    const { renderer, quality, path, terrain } = ctx;
    this.scene = ctx.scene;
    this.sun = ctx.sunDirection;
    const tier = quality.water;
    const sea = plan.kind === 'sea' ? plan : null;
    this.river = plan.kind === 'river' ? plan : null;

    const waves = this.own(new WebGL3DRenderTarget(tier > 1 ? 256 : 128, tier > 1 ? 256 : 128, 32, {
      depthBuffer: false, generateMipmaps: true, magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter, wrapS: RepeatWrapping, wrapT: RepeatWrapping,
    }));
    waves.texture.wrapR = RepeatWrapping;
    const swell = openSea(tier > 1 ? 34 : 19);
    const phase = { value: 0 };
    await bakeInPieces(renderer, bakeMaterial(WAVES_FRAGMENT, { uPhase: phase, uWaves: { value: swell.waves }, uHeight: { value: swell.height } }), waves, (i) => (phase.value = i / 32));
    const foam = this.own(new WebGLRenderTarget(512, 512, {
      depthBuffer: false, generateMipmaps: true, magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter, wrapS: RepeatWrapping, wrapT: RepeatWrapping,
      anisotropy: quality.anisotropy,
    }));
    await bakeInPieces(renderer, bakeMaterial(FOAM_FRAGMENT, {}), foam);
    onProgress?.(0.15);

    // At sea a fine map round the road, along a river one round its course; a coarse one for all that can be seen.
    const detail = [2.2, 1.35, 1][tier];
    this.course = this.river ? new RiverCourse(this.river.course) : null;
    const near = this.course ? riverArea(this.course, detail) : areaRound(path.x, path.z, 1700, 4 * detail);
    const far = areaRound(path.x, path.z, 8000, 24 * detail);
    const lagoon = sea?.lagoon?.outline ?? [];
    const nearMap = await this.shoreMap(renderer, terrain, near, lagoon);
    onProgress?.(0.75);
    const farMap = await this.shoreMap(renderer, terrain, far, lagoon);
    onProgress?.(0.95);

    this.material = new ShaderMaterial({
      name: 'Water', vertexShader: WATER_VERTEX, fragmentShader: sea ? seaFragment(sea) : riverFragment(this.river!), defines: { WATER: tier }, fog: true, lights: true,
      // Blended at the water line only, but drawn with the solid objects: after the land, before the sky.
      // The picture itself stays opaque there: without post-processing it is the canvas, and a photo of it would get holes.
      transparent: false, blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor, depthWrite: true,
      uniforms: UniformsUtils.merge([UniformsLib.fog, UniformsLib.lights]),
    });
    const { uniforms } = this.material;
    Object.assign(uniforms, {
      uWaves: { value: waves.texture }, uFoam: { value: foam.texture }, uNear: { value: nearMap }, uFar: { value: farMap },
      uNearArea: { value: areaUniform(near) }, uFarArea: { value: areaUniform(far) },
      uSky: { value: null }, uSkyLod: { value: 0 }, uHills: { value: this.own(skylineOf(terrain, lagoon)) },
      uPixel: { value: 0.001 }, uClock: { value: 0 }, uLoop: { value: new Vector4() }, uDrift: { value: new Vector2() }, uWind: { value: sea ? (sea.wind ?? 1) : (this.river!.wind ?? 0.35) },
      uDeep: { value: new Vector3(...(sea ? sea.deep : this.river!.body)) }, uClear: { value: new Vector3(...plan.clear) },
    });
    if (sea) {
      uniforms.uLagoon = { value: new Vector3(...(sea.lagoon?.clear ?? [0, 0, 0])) };
      uniforms.uMurk = { value: new Vector3(...(sea.lagoon?.murk ?? [0, 0, 0])) };
      if (sea.reef) {
        uniforms.uCaustics = { value: this.own(bakeCaustics(renderer, waves.texture, tier > 1 ? 256 : 128)).texture };
        uniforms.uDance = { value: 0 };
      }
    } else this.addRiver(this.river!, near, uniforms, renderer, quality.level === 'low' ? 16 : 8);
    if (this.relight) await this.relight();
    this.setDrift(sea?.towards ?? 270);

    this.mesh = new Mesh(new CircleGeometry(RADIUS, 64).rotateX(-Math.PI / 2), this.material);
    this.mesh.name = 'water';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 800;
    ctx.scene.add(this.mesh);
    onProgress?.(1);
  }

  /** The maps only a river needs: the way along it, and the light that finds its way down to it. */
  private addRiver(river: RiverPlan, near: Area, uniforms: Record<string, IUniform>, renderer: WebGLRenderer, cell: number): void {
    uniforms.uCourse = { value: this.own(this.course!.map(near, (river.width ?? 80) * 0.5, cell)) };
    uniforms.uSkyPower = { value: 1 };
    uniforms.uRun = { value: 0 };
    if (river.boats?.length) uniforms.uBoats = { value: river.boats.map(() => new Vector4()) };
    const scale = Math.min(1, Math.sqrt(4e5 / (near.columns * near.rows)));
    const light = this.own(new WebGLRenderTarget(Math.ceil(near.columns * scale), Math.ceil(near.rows * scale), { depthBuffer: false, magFilter: LinearFilter, minFilter: LinearFilter }));
    uniforms.uLight = { value: light.texture };
    this.relight = async () => {
      this.sunBaked.copy(this.sun!);
      const { uNear, uFar, uNearArea, uFarArea } = uniforms;
      await bakeInPieces(renderer, bakeMaterial(RIVER_LIGHT, { uNear, uFar, uNearArea, uFarArea, uSun: { value: this.sunBaked } }), light);
    };
  }

  /** Foam and patches of wind go with the waves; a little across them, so that nothing lines up. */
  private setDrift(towards: number): void {
    const a = (towards * Math.PI) / 180;
    const c = -Math.sin(a);
    const s = Math.cos(a);
    const round = (v: number): number => Math.round(v * 1e6) / 1e6;
    this.drift.set(round(1.1 * c - 0.35 * s), round(1.1 * s + 0.35 * c));
  }

  update(dt: number, view: WorldView): void {
    const { mesh, material, scene } = this;
    if (!mesh || !material || !scene) return;
    this.clock += dt;
    const { camera } = view;
    mesh.position.set(camera.position.x, 0, camera.position.z);
    const u = material.uniforms;
    u.uClock.value = this.clock;
    // Phases are reduced here in double precision; the shader would lose it after a few minutes.
    const [a, b, c, d] = WAVE_SIZES;
    const turn = (size: number): number => (this.clock / (WAVE_LOOP * Math.sqrt(size))) % 1;
    u.uLoop.value.set(turn(a), turn(b), turn(c), turn(d));
    u.uDrift.value.set(this.clock * this.drift.x, this.clock * this.drift.y);
    if (u.uDance) u.uDance.value = turn(CAUSTIC_SIZE);
    u.uPixel.value = (2 * Math.tan((camera.fov * Math.PI) / 360)) / view.pixels;
    if (this.river) this.flow(this.river, u, view.time);
    const sky = scene.environment;
    if (sky && u.uSky.value !== sky) {
      u.uSky.value = sky;
      u.uSkyLod.value = Math.max(0, (sky.mipmaps?.length ?? 1) - 1);
    }
    mesh.visible = !!sky;
  }

  private flow(river: RiverPlan, u: Record<string, IUniform>, time: number): void {
    u.uSkyPower.value = this.scene!.environmentIntensity;
    u.uRun.value = (this.clock * (river.current ?? 0.35)) % COURSE_TURN;
    river.boats?.forEach((boat, i) => {
      const { x, z, dx, dz } = riverBoat(this.course!, boat, time, this.spot);
      (u.uBoats.value as Vector4[])[i].set(x, z, dx, dz);
    });
    if (this.sun!.distanceToSquared(this.sunBaked) > 1e-6) void this.relight!();
  }

  dispose(): void {
    this.mesh?.removeFromParent();
    this.mesh?.geometry.dispose();
    this.material?.dispose();
    for (const thing of this.owned) thing.dispose();
    this.owned.length = 0;
    this.mesh = this.material = null;
    this.relight = null;
  }

  private own<T extends { dispose(): void }>(thing: T): T {
    this.owned.push(thing);
    return thing;
  }

  /** Height of the bed, distance to the shore, sandiness and calm for one area. */
  private async shoreMap(renderer: WebGLRenderer, terrain: TerrainQuery, area: Area, lagoon: MapLine): Promise<Texture> {
    const { columns, rows } = area;
    const bed = new DataTexture(await readBed(terrain, area, lagoon), columns, rows, RGFormat, HalfFloatType);
    bed.magFilter = bed.minFilter = LinearFilter;
    bed.needsUpdate = true;
    const map = (filter: typeof LinearFilter | typeof NearestFilter): WebGLRenderTarget =>
      new WebGLRenderTarget(columns, rows, { type: HalfFloatType, depthBuffer: false, magFilter: filter, minFilter: filter });
    let from = map(NearestFilter);
    let to = map(NearestFilter);
    await bakeInPieces(renderer, bakeMaterial(SHORE_SEED, { uBed: { value: bed } }), from);
    for (let step = 128; step >= 1; step >>= 1) {
      await bakeInPieces(renderer, bakeMaterial(SHORE_JUMP, { uMap: { value: from.texture }, uStep: { value: step } }), to);
      [from, to] = [to, from];
    }
    const result = this.own(map(LinearFilter));
    await bakeInPieces(renderer, bakeMaterial(SHORE_FINISH, { uBed: { value: bed }, uMap: { value: from.texture }, uCell: { value: area.width / columns } }), result);
    from.dispose();
    to.dispose();
    bed.dispose();
    return result.texture;
  }
}

/** The land a river needs to know finely: its bed, its banks and the walls that stand over it. */
function riverArea(course: RiverCourse, detail: number): Area {
  const { width, depth } = areaRound(course.x, course.z, 650, 1000);
  return areaRound(course.x, course.z, 650, Math.max(3 * detail, Math.sqrt((width * depth * detail * detail) / RIVER_TEXELS)));
}
