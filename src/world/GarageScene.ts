import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  Group,
  HalfFloatType,
  HemisphereLight,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PMREMGenerator,
  PerspectiveCamera,
  PlaneGeometry,
  Points,
  PointsMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  Scene,
  SpotLight,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  type Light,
  type Material,
  type Object3D,
  type Texture,
  type WebGLRenderer,
} from 'three';
import { extraHeight, extraReach } from '../camera/ChaseCamera';
import { Spring } from '../camera/springs';
import type { GraphicsPreset } from '../config/GraphicsConfig';
import { VEHICLES, type VehicleDims, type VehicleSpec } from '../config/VehicleConfig';
import { WEATHERS, type WeatherPreset } from '../config/WeatherPresets';
import type { AssetManager } from '../core/AssetManager';
import { slimShadowMap } from '../core/shadowMap';
import type { Renderer } from '../core/Renderer';
import type { RoofHat } from '../effects/snow/RoofHat';
import { NEUTRAL, type CarLooks } from '../features/setup/setup';
import type { HatId } from '../racing/hats';
import { VehicleModel } from '../vehicle/VehicleModel';
import { restingTelemetry } from '../vehicle/restingTelemetry';
import { createRandom, getNoiseTexture } from './road/noise';
import type { AsphaltTextures } from './road/asphaltMaterial';
import { earlySurface, loadSurface } from './road/surfaces';
import { buildTrophy, type Trophy } from './Trophy';
import { GarageWinter } from './GarageWinter';

const DOOR_Z = -7.6;
/** How far the roller door is up. */
const GAP = 2.05;
const SUN = new Color(1, 0.72, 0.42);
/** Colour of the ground outside, on a dry morning and under snow. */
const DRY = new Color(0.15, 0.13, 0.11);
const WHITE = new Color(0.27, 0.29, 0.34);

/** A change of cars: the light goes for a moment, and as it comes back the next car rolls in and stops. Seconds, metres. */
const DUSK = 0.17;
const DAWN = 0.62;
const ROLL = 1.05;
const RUN_UP = 1.7;
/** Once it stands it shows what moves on it: from when to when, seconds after the light began to go. */
const SHOWS = [1.75, 3.5];
/** What is left of the light when the cars trade places. */
const DARK = 0.015;

/** Beside the menu, beside the figures of the car page, alone in the middle, or as the champion's car with the trophy. */
export type Pose = 'menu' | 'cars' | 'tune' | 'garage' | 'podium';
/** Angle round the car (0 = straight ahead of the nose), distance, height, aim height, share of the width the car is moved right. */
const POSES: Record<Pose, { angle: number; radius: number; height: number; aim: number; shift: number; fov: number }> = {
  menu: { angle: 0.62, radius: 8.6, height: 1.05, aim: 0.7, shift: 0.17, fov: 30 },
  cars: { angle: 0.86, radius: 8.9, height: 1.2, aim: 0.62, shift: 0.165, fov: 30 },
  tune: { angle: 0.86, radius: 8.9, height: 1.2, aim: 0.62, shift: 0.165, fov: 30 },
  garage: { angle: 0.82, radius: 7.7, height: 1.35, aim: 0.38, shift: 0, fov: 30 },
  podium: { angle: 0.6, radius: 10.4, height: 1.05, aim: 0.74, shift: 0.17, fov: 30 },
};
/** Winter: how much snow the car still carries. Whoever chooses a paint wants to see it. */
const CARRIES: Record<Pose, number> = { menu: 0.55, cars: 0.45, tune: 0.16, garage: 0.16, podium: 0.55 };
/**
 * On a phone the figures take half of the width: the car stands further off and more to the side. Alone in the garage it moves up,
 * out of the way of hats and paints: share of the height. Pixels of height as in styles.css.
 */
const PHONE = { below: 657, away: 0.9, shift: 0.05, up: 0.1 };

/**
 * The menu backdrop: a mountain garage at daybreak. The roller door is half up and one low streak of sun
 * runs across the polished floor and along the car. That streak is the ray that cuts through the logo.
 */
export class GarageScene {
  /** Exposure and colours of the final image in here. */
  static readonly grade: WeatherPreset = {
    ...WEATHERS[0],
    id: 'garage',
    exposure: 1,
    grade: { gain: [1, 1, 1], contrast: 1.34, saturation: 1.02, shadows: [0.97, 1, 1.05], highlights: [1.02, 1, 0.97] },
    image: { bloom: 0.75, vignette: 0.32 },
  };

  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(30, 16 / 9, 0.1, 160);

  private readonly root = new Group();
  private readonly carRoot = new Group();
  private floor!: Mesh;
  private motes!: Points;
  private readonly view = new MeshBasicMaterial({ color: new Color(0.5, 0.5, 0.52), fog: false });
  private readonly apron = new MeshBasicMaterial({ color: DRY.clone(), fog: false });
  /** Null on a dry morning. */
  private winter: GarageWinter | null = null;
  private readonly carries = new Spring(CARRIES.menu, 1.4);
  private readonly owned: { dispose(): void }[] = [];
  /** What wears the concrete, with the repeats across and up. */
  private readonly walls: { material: MeshStandardMaterial; across: number; up: number }[] = [];
  /** The concrete the menu opens with, until settle() has the kind that spares the graphics card. */
  private early: AsphaltTextures | null = null;
  private readonly mirror: WebGLRenderTarget;
  private readonly resolution = { value: new Vector2(1, 1) };
  private model: VehicleModel | null = null;
  private modelKey = '';
  private wanted = 0;
  /** On the roof of whichever car stands here. Its code comes with the first one that is worn. */
  private hat: RoofHat | null = null;
  private worn: HatId | null = null;
  /** Parked with the front wheels turned a little towards the camera. */
  private telemetry = restingTelemetry(VEHICLES[0], -0.34);
  /** The car that comes next, and the seconds since the light began to go; after ROLL nothing moves any more. */
  private next: { model: VehicleModel; spec: VehicleSpec; key: string } | null = null;
  /**
   * The car that has left. All cars are painted by the same programs, and three.js throws a program away with its last user: if this
   * one went before the next has been drawn, the graphics card would have to build them all again.
   */
  private last: VehicleModel | null = null;
  private change = Infinity;
  /** Seconds since the last change began. */
  private since = Infinity;
  private readonly lights: { light: Light; power: number }[] = [];
  /** Shadow under the car: half width, half length and setback of the body, half track and wheelbase, metres; and how far from its place it is. */
  private readonly under = { uUnder: { value: new Vector3() }, uTyres: { value: new Vector2() }, uRoll: { value: 0 } };
  private readonly reach = new Spring(0, 2.4);
  private readonly tall = new Spring(0, 2.4);
  private readonly angle = new Spring(POSES.menu.angle - 0.5, 1.6);
  private readonly radius = new Spring(POSES.menu.radius + 1.5, 1.6);
  private readonly height = new Spring(POSES.menu.height, 1.8);
  private readonly aim = new Spring(POSES.menu.aim, 1.8);
  private readonly shift = new Spring(POSES.menu.shift, 2);
  private readonly up = new Spring(0, 2);
  private pose: Pose = 'menu';
  /** Made for the first ceremony. */
  private trophy: Trophy | null = null;
  private aspect = 16 / 9;
  private portrait = 1;
  private phone = false;
  private time = 0;
  private readonly aimPoint = new Vector3();
  private readonly fx = { speed: 0, boost: 0, focus: new Vector2(0.5, 0.5), reducedMotion: false };

  constructor(
    private readonly renderer: WebGLRenderer,
    private readonly assets: AssetManager,
    private readonly quality: GraphicsPreset,
  ) {
    this.scene.background = new Color(0.004, 0.0045, 0.005);
    this.scene.add(this.root);
    this.root.add(this.carRoot);
    this.carRoot.rotation.y = Math.PI;
    this.outline(VEHICLES[0].dims);
    this.mirror = new WebGLRenderTarget(8, 8, {
      type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter,
    });
  }

  async load(): Promise<void> {
    this.early = await earlySurface(this.assets, 'concrete');
    const concrete = this.early ?? (await loadSurface(this.assets, 'concrete'));
    this.buildEnvironment();
    this.buildRoom();
    this.dress(concrete);
    this.buildLight();
  }

  /**
   * The compressed concrete takes the place of the early one. It is five times as many bytes, so nobody waits for it before the menu
   * is there; every road wants the same pictures and then has them.
   */
  async settle(): Promise<void> {
    const { early } = this;
    if (!early) return;
    this.early = null;
    this.dress(await loadSurface(this.assets, 'concrete'));
    for (const t of [early.albedo, early.normal, early.orm]) {
      t?.dispose();
      (t?.image as Partial<ImageBitmap> | null | undefined)?.close?.();
    }
  }

  /** Floor and walls repeat the concrete each in its own way, so each has its own view of the same pictures. */
  private dress(concrete: AsphaltTextures): void {
    for (const { material, across, up } of this.walls) {
      const view = (t: Texture | null): Texture | null => {
        if (!t) return null;
        const c = t.clone();
        c.wrapS = c.wrapT = RepeatWrapping;
        c.repeat.set(across, up);
        c.needsUpdate = true;
        return c;
      };
      const worn = [material.map, material.normalMap, material.roughnessMap];
      material.map = view(concrete.albedo);
      material.normalMap = view(concrete.normal);
      material.roughnessMap = view(concrete.orm);
      material.needsUpdate = true;
      for (const t of worn) t?.dispose();
    }
  }

  /** Swaps the car or its paint. Later calls win over slower earlier ones. Resolves when the car is there, before it has rolled in. */
  async show(spec: VehicleSpec, paintHex: string, looks: CarLooks = NEUTRAL): Promise<void> {
    const { modelPath } = spec;
    const snowed = this.winter !== null;
    const key = `${modelPath}${snowed ? ' snowed' : ''}`;
    const ticket = ++this.wanted;
    if (this.model && this.modelKey === key) {
      this.model.setPaint(paintHex);
      this.model.setLooks(looks);
      this.forget();
      return;
    }
    const model = await VehicleModel.load(this.assets, { modelPath, paintHex, detail: 'showroom', quality: this.quality, snowed });
    if (ticket !== this.wanted) {
      model.dispose();
      return;
    }
    model.setLooks(looks);
    model.setHeadlights(false);
    this.forget();
    this.next = { model, spec, key };
    // The first car has simply been there all the time.
    if (!this.model) {
      this.swap();
      this.change = Infinity;
    } else if (this.change > DUSK) this.change = DUSK * (1 - this.light);
    this.since = this.change;
  }

  /** `lands`: the player has just chosen it. */
  async wear(id: HatId | null, lands = false): Promise<void> {
    if (this.worn === id) return;
    this.worn = id;
    if (id && !this.hat) {
      const code = await import('../effects/snow/RoofHat').catch(() => null);
      if (!code || this.worn !== id) return;
      this.hat ??= new code.RoofHat();
    }
    this.seat(lands);
  }

  private seat(lands: boolean): void {
    const { hat, worn, model } = this;
    if (!hat) return;
    if (worn && model) {
      hat.dress(worn);
      hat.sit(model.roof, lands);
    } else hat.mesh.removeFromParent();
  }

  /** The car that was about to come stays away. */
  private forget(): void {
    this.next?.model.dispose();
    this.next = null;
  }

  /** The cars trade places. */
  private swap(): void {
    if (!this.next) return;
    const { model, spec, key } = this.next;
    this.next = null;
    this.model?.root.removeFromParent();
    this.release();
    this.last = this.model;
    this.model = model;
    this.modelKey = model.whole ? key : '';
    this.telemetry = restingTelemetry(spec, -0.34);
    this.outline(spec.dims);
    this.carRoot.add(model.root);
    this.seat(false);
  }

  private release(): void {
    this.last?.dispose();
    this.last = null;
  }

  private outline(d: VehicleDims): void {
    this.under.uUnder.value.set(d.width / 2 - 0.17, d.length / 2 - 0.175, d.setback ?? 0);
    this.under.uTyres.value.set((d.trackFront + d.trackRear) / 4 + 0.01, d.wheelbase / 2 - 0.02);
  }

  /** 0..1: how much light there is in this moment of a change. */
  private get light(): number {
    if (this.change < DUSK) return 1 - this.change / DUSK;
    return Math.min(1, (this.change - DUSK) / DAWN);
  }

  /** The change of cars, if there is one: light, swap, and the last metres of the new one. */
  private roll(dt: number): void {
    if (this.change === Infinity) return;
    const before = this.change;
    this.change += dt;
    if (before < DUSK && this.change >= DUSK) {
      this.swap();
      // A long frame, for example the first one with a new model, does not eat the arrival.
      this.change = DUSK;
    }
    const u = this.fx.reducedMotion ? 1 : Math.min(1, Math.max(0, (this.change - DUSK) / ROLL));
    const t = this.telemetry;
    if (this.change >= DUSK) {
      // Rolls out at an even pace and is held on the brake for the last bit; the nose dips, and comes up when it stands.
      const left = RUN_UP * (1 - u) ** 2.4;
      const { wheelRadiusFront, wheelRadiusRear } = t.spec.dims;
      const gone = t.position.z - left;
      t.wheels.forEach((w, i) => (w.spin += (u > 0 ? Math.max(0, gone) : 0) / (i < 2 ? wheelRadiusFront : wheelRadiusRear)));
      t.position.z = left;
      t.bodyPitch = -0.011 * Math.sin(Math.PI * Math.min(1, u * 1.35)) * (1 - u) ** 0.5;
      this.under.uRoll.value = left;
      if (this.change >= DUSK + Math.max(ROLL, DAWN)) {
        this.change = Infinity;
        this.release();
      }
    }
    const l = this.change === Infinity ? 1 : this.light;
    const k = DARK + (1 - DARK) * l * l * (3 - 2 * l);
    for (const { light, power } of this.lights) light.intensity = power * k;
    this.scene.environmentIntensity = k;
  }

  setPose(pose: Pose): void {
    this.pose = pose;
    if (pose === 'podium' && !this.trophy) {
      this.trophy = buildTrophy(this.scene.environment);
      // Off the tail of the car, nearer to the camera.
      this.trophy.group.position.set(3.27, 0, 1.64);
      this.trophy.group.rotation.y = 0.42;
      this.owned.push(this.trophy);
      this.root.add(this.trophy.group);
    }
    if (this.trophy) this.trophy.group.visible = pose === 'podium';
  }

  resize(width: number, height: number): void {
    this.aspect = width / height;
    this.phone = innerHeight < PHONE.below;
    // Narrow windows step back so that the car still fits.
    this.portrait = Math.max(1, 1.62 / this.aspect);
    const scale = this.quality.level === 'low' ? 0.35 : 0.6;
    this.mirror.setSize(Math.max(8, Math.round(width * scale)), Math.max(8, Math.round(height * scale)));
  }

  private buildEnvironment(): void {
    // What the paint reflects: dark room, long ceiling tubes, the glowing door.
    const studio = new Scene();
    const box = new BoxGeometry(1, 1, 1);
    const wall = new MeshBasicMaterial({ color: new Color(0.018, 0.02, 0.023), side: 1 });
    const room = new Mesh(box, wall);
    room.scale.set(18, 7, 26);
    room.position.y = 3.3;
    studio.add(room);
    const glow = (color: Color, strength: number, x: number, y: number, z: number, w: number, h: number, d: number): void => {
      const m = new Mesh(box, new MeshBasicMaterial({ color: color.clone().multiplyScalar(strength) }));
      m.position.set(x, y, z);
      m.scale.set(w, h, d);
      studio.add(m);
      this.owned.push(m.material as Material);
    };
    const cool = new Color(0.86, 0.94, 1);
    // Two ceiling tubes draw the long lines over roof and bonnet.
    glow(cool, 7, -2.3, 4.4, 1, 0.26, 0.08, 11);
    glow(cool, 7, 2.3, 4.4, 1, 0.26, 0.08, 11);
    // Soft daylight from high windows behind the camera models the nose and the flank.
    glow(cool, 1.5, 3.4, 3.5, 11.5, 8.5, 1.5, 0.1);
    glow(cool, 0.8, 8.8, 2.7, 3, 0.1, 1.1, 10);
    glow(cool, 0.9, -8.4, 2.6, 2.5, 0.08, 0.22, 9);
    glow(SUN, 6.5, 0, GAP / 2, DOOR_Z - 0.4, 7, GAP, 0.1);
    glow(SUN, 0.55, 0, -0.1, -3.4, 6.4, 0.05, 6);
    glow(new Color(0.03, 0.03, 0.032), 1, 0, -0.15, 4, 18, 0.05, 26);
    const pmrem = new PMREMGenerator(this.renderer);
    const target = pmrem.fromScene(studio, 0.012, 0.1, 60);
    pmrem.dispose();
    box.dispose();
    wall.dispose();
    this.scene.environment = target.texture;
    this.scene.environmentIntensity = 1;
    this.owned.push(target);
  }

  private buildRoom(): void {
    const own = <T extends { dispose(): void }>(x: T): T => {
      this.owned.push(x);
      return x;
    };
    const add = (geometry: BufferGeometry, material: Material, x: number, y: number, z: number, parent: Object3D = this.root): Mesh => {
      const mesh = new Mesh(own(geometry), material);
      mesh.position.set(x, y, z);
      mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    };
    const floorMaterial = own(
      new MeshStandardMaterial({ color: 0x3b3c3e, roughness: 0.62, normalScale: new Vector2(0.25, 0.25) }),
    );
    this.walls.push({ material: floorMaterial, across: 10, up: 10 });
    floorMaterial.onBeforeCompile = (shader) => {
      shader.uniforms.tMirror = { value: this.mirror.texture };
      shader.uniforms.uResolution = this.resolution;
      shader.uniforms.uNoise = { value: getNoiseTexture() };
      Object.assign(shader.uniforms, this.under);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vFloor;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvFloor = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vFloor;\nuniform sampler2D tMirror;\nuniform sampler2D uNoise;\nuniform vec2 uResolution;\nuniform vec3 uUnder;\nuniform vec2 uTyres;\nuniform float uRoll;')
        .replace(
          '#include <opaque_fragment>',
          /* glsl */ `
float polish = texture2D(uNoise, vFloor.xz / 6.5).r;
float worn = smoothstep(0.38, 0.7, polish * 0.7 + texture2D(uNoise, vFloor.zx / 1.9).g * 0.35);
vec2 mirrorUv = gl_FragCoord.xy / uResolution + normal.xz * vec2(0.012, 0.02) * (0.4 + worn);
float viewUp = clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0);
float fresnel = 0.045 + 0.85 * pow(1.0 - viewUp, 4.2);
vec3 mirrored = textureLod(tMirror, mirrorUv, mix(1.0, 3.6, worn)).rgb;
outgoingLight += mirrored * fresnel * mix(1.0, 0.45, worn);
// The car keeps the light of the room off the floor below it, most of all where the tyres stand.
vec2 place = abs(vFloor.xz + vec2(0.0, uRoll));
vec2 under = abs(vFloor.xz + vec2(0.0, uRoll + uUnder.z)) - uUnder.xy;
float gap = length(max(under, 0.0)) + min(max(under.x, under.y), 0.0);
float shade = 0.86 * (1.0 - smoothstep(-0.3, 0.62, gap));
vec2 tyre = (place - uTyres) / vec2(0.2, 0.3);
shade = max(shade, 0.97 * exp(-dot(tyre, tyre)));
outgoingLight *= 1.0 - shade;
#include <opaque_fragment>`,
        );
    };
    this.floor = add(new PlaneGeometry(40, 40), floorMaterial, 0, 0, 4);
    this.floor.rotation.x = -Math.PI / 2;

    const wall = own(new MeshStandardMaterial({ color: 0x4a4b4c, roughness: 0.92 }));
    this.walls.push({ material: wall, across: 6, up: 2.4 });
    const side = add(new PlaneGeometry(30, 6.4), wall, -8.6, 3.2, 4);
    side.rotation.y = Math.PI / 2;
    const other = add(new PlaneGeometry(30, 6.4), wall, 9.4, 3.2, 4);
    other.rotation.y = -Math.PI / 2;
    // Front wall with the door opening: piers left and right, a lintel above.
    const solid = (w: number, h: number, x: number, y: number): void => {
      const m = add(new BoxGeometry(w, h, 0.36), wall, x, y, DOOR_Z);
      m.castShadow = true;
    };
    solid(5.4, 6.4, -6.2, 3.2);
    solid(6.2, 6.4, 6.6, 3.2);
    solid(7.2, 2.6, 0, 5.1);
    add(new PlaneGeometry(20, 30), own(new MeshStandardMaterial({ color: 0x17181a, roughness: 1 })), 0, 6.2, 4).rotation.x = Math.PI / 2;

    // Roller door: slats with a rounded face, as in every shopfront in the country.
    const slats = 24;
    const steps = 5;
    const top = 3.9;
    const pos: number[] = [];
    const nor: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i < slats; i++) {
      for (let k = 0; k <= steps; k++) {
        const u = k / steps;
        const y = GAP + ((top - GAP) * (i + u)) / slats;
        const a = (u - 0.5) * 2.1;
        const b = pos.length / 3;
        pos.push(-3.5, y, Math.cos(a) * 0.034, 3.5, y, Math.cos(a) * 0.034);
        nor.push(0, Math.sin(a), Math.cos(a), 0, Math.sin(a), Math.cos(a));
        if (k < steps) idx.push(b, b + 1, b + 3, b, b + 3, b + 2);
      }
    }
    const doorGeometry = new BufferGeometry();
    doorGeometry.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    doorGeometry.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
    doorGeometry.setIndex(idx);
    const steel = own(new MeshStandardMaterial({ color: 0x4d5a5c, roughness: 0.48, metalness: 0.65 }));
    add(doorGeometry, steel, 0, 0, DOOR_Z + 0.06);
    const blocker = add(new BoxGeometry(7.1, top - GAP, 0.05), steel, 0, (top + GAP) / 2, DOOR_Z);
    blocker.castShadow = true;
    const rail = add(new BoxGeometry(7.05, 0.09, 0.09), steel, 0, GAP, DOOR_Z + 0.06);
    rail.castShadow = true;

    // Outside: the pass at sunrise, painted once. Ridge behind ridge down to the sea.
    if (!this.view.map) this.paintView();
    add(new PlaneGeometry(44, 11), own(this.view), 2, 2.4, DOOR_Z - 16).receiveShadow = false;
    const apron = add(new PlaneGeometry(16, 15.5), own(this.apron), 0, 0.001, DOOR_Z - 7.9);
    apron.rotation.x = -Math.PI / 2;
    const random = createRandom(12);

    // Ceiling tubes seen by the camera; the light they give is in the environment.
    const tube = own(new MeshBasicMaterial({ color: new Color(2.6, 2.85, 3.1), fog: false }));
    for (const x of [-2.1, 2.1]) add(new BoxGeometry(0.12, 0.05, 10), tube, x, 4.45, 1).receiveShadow = false;

    // Dust in the beam.
    const count = this.quality.level === 'low' ? 60 : 190;
    const motes = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) motes.set([(random() - 0.5) * 7, random() * 1.5, DOOR_Z + random() * 13], i * 3);
    const moteGeometry = own(new BufferGeometry());
    moteGeometry.setAttribute('position', new BufferAttribute(motes, 3));
    const moteMaterial = own(
      new PointsMaterial({ color: new Color(2.2, 1.5, 0.8), size: 0.012, transparent: true, opacity: 0.5, blending: AdditiveBlending, depthWrite: false }),
    );
    this.motes = new Points(moteGeometry, moteMaterial);
    this.root.add(this.motes);
  }

  /** Snow outside, on the sill and on the next car that is shown, or a dry morning. */
  setWinter(on: boolean): void {
    if (on === (this.winter !== null)) return;
    this.winter?.dispose();
    this.winter = null;
    if (on) {
      this.winter = new GarageWinter(GAP, 3.5, this.quality.level === 'low');
      this.winter.group.position.z = DOOR_Z;
      this.root.add(this.winter.group);
    }
    this.apron.color.copy(on ? WHITE : DRY);
    this.paintView();
  }

  private paintView(): void {
    this.view.map?.dispose();
    this.view.map = new CanvasTexture(paintMorning(this.winter ? SNOWY : MORNING));
    this.view.map.colorSpace = SRGBColorSpace;
  }

  private buildLight(): void {
    const sun = new SpotLight(SUN, 3000, 0, 0.2, 0.25, 1.9);
    sun.position.set(-4.6, 4.9, DOOR_Z - 21);
    sun.target.position.set(0.5, 0, 0.6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    slimShadowMap(sun.shadow, 'door');
    sun.shadow.camera.near = 12;
    sun.shadow.camera.far = 46;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.02;
    sun.shadow.radius = 3;
    this.root.add(sun, sun.target);
    // A cool overhead key so that the front of the car is modelled, and a faint fill.
    const key = new SpotLight(new Color(0.84, 0.92, 1), 210, 0, 0.6, 0.95, 1.8);
    key.position.set(3.6, 5.4, 6.6);
    key.target.position.set(0, 0.4, 0.4);
    const fill = new HemisphereLight(new Color(0.5, 0.58, 0.68), new Color(0.32, 0.2, 0.1), 0.16);
    this.root.add(key, key.target, fill);
    for (const light of [sun, key, fill]) this.lights.push({ light, power: light.intensity });

    // Haze in the doorway. It hangs between the door and the tail of the car, so it never cuts through the bodywork.
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    g.setTransform(1, 0, 0, 1.6, 0, 0);
    const glow = g.createRadialGradient(64, 66, 0, 64, 66, 63);
    glow.addColorStop(0, 'rgba(255,255,255,.95)');
    glow.addColorStop(0.4, 'rgba(255,255,255,.34)');
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = glow;
    g.fillRect(0, 0, 128, 128);
    const texture = new CanvasTexture(c);
    const material = new MeshBasicMaterial({
      map: texture, color: new Color(0.03, 0.02, 0.0115), transparent: true, blending: AdditiveBlending, depthWrite: false, side: 2, fog: false,
    });
    const geometry = new PlaneGeometry(1, 1).translate(0, 0.5, 0);
    for (let i = 0; i < 5; i++) {
      const veil = new Mesh(geometry, material);
      veil.scale.set(12.5 + i * 0.8, 3.6 - i * 0.25, 1);
      veil.position.set(0.25 * i, 0.02, DOOR_Z + 0.5 + i * 0.95);
      veil.renderOrder = 5;
      this.root.add(veil);
    }
    this.owned.push(texture, material, geometry);
  }

  update(dt: number): void {
    this.time += dt;
    this.since += dt;
    this.roll(dt);
    const p = POSES[this.pose];
    const { dims } = this.telemetry.spec;
    this.reach.update(extraReach(dims), dt);
    this.tall.update(extraHeight(dims), dt);
    const sway = Math.sin(this.time * 0.16) * 0.085;
    this.angle.update(p.angle + sway, dt);
    const beside = this.phone && (this.pose === 'cars' || this.pose === 'tune');
    this.radius.update((p.radius + (beside ? PHONE.away : 0) + this.reach.value) * this.portrait, dt);
    this.height.update(p.height + Math.sin(this.time * 0.11) * 0.06, dt);
    this.aim.update(p.aim, dt);
    this.shift.update(this.aspect > 1.2 ? p.shift + (beside ? PHONE.shift : 0) : 0, dt);
    this.up.update(this.phone && this.pose === 'garage' ? PHONE.up : 0, dt);
    const a = this.angle.value;
    this.camera.position.set(Math.sin(a) * this.radius.value, this.height.value, Math.cos(a) * this.radius.value);
    this.camera.lookAt(this.aimPoint.set(0, this.aim.value + 0.5 * this.tall.value, 0));
    this.camera.fov = p.fov;
    // setViewOffset() derives the camera's aspect from the full size it is given.
    const w = 1000 * this.aspect;
    this.camera.setViewOffset(w, 1000, -w * this.shift.value, 1000 * this.up.value, w, 1000);
    this.camera.updateMatrixWorld();
    this.carries.update(CARRIES[this.pose], dt);
    if (this.model && this.winter) this.model.snow.value = this.carries.value;
    this.winter?.update(this.time);
    if (this.model) {
      const shows = (this.pose === 'cars' || this.pose === 'garage') && !this.fx.reducedMotion && this.since > SHOWS[0] && this.since < SHOWS[1];
      this.model.show = shows ? 1 : 0;
      this.model.update(dt, this.telemetry, this.camera.position);
    }
    if (this.hat?.mesh.parent) this.hat.update(dt, this.telemetry);
    this.motes.position.x = Math.sin(this.time * 0.07) * 0.4;
    this.motes.position.y = Math.sin(this.time * 0.05) * 0.08;
  }

  /** The mirrored room for the floor, then the picture itself. */
  render(view: Renderer, dt: number, reducedMotion: boolean): void {
    const { renderer } = this;
    const target = renderer.getRenderTarget();
    this.resolution.value.copy(view.picture);
    this.floor.visible = false;
    this.root.scale.y = -1;
    renderer.setRenderTarget(this.mirror);
    renderer.clear();
    renderer.render(this.scene, this.camera);
    renderer.setRenderTarget(target);
    this.root.scale.y = 1;
    this.root.updateMatrixWorld(true);
    this.floor.visible = true;
    this.fx.reducedMotion = reducedMotion;
    view.render(this.scene, this.camera, dt, this.fx);
  }

  /** While a race is on: gives back what the next look into the garage makes anew (22 MB of shadow map and mirror). */
  rest(): void {
    void this.settle();
    this.mirror.dispose();
    for (const { light } of this.lights) {
      if (!(light instanceof SpotLight) || !light.shadow.map) continue;
      light.shadow.map.depthTexture?.dispose();
      light.shadow.map.dispose();
      // Not left to three.js, which would make the next one with colours. It weighs nothing until it is drawn into.
      slimShadowMap(light.shadow, 'door');
    }
  }

  dispose(): void {
    this.wanted++;
    this.forget();
    this.release();
    this.model?.dispose();
    this.mirror.dispose();
    for (const { material } of this.walls) for (const t of [material.map, material.normalMap, material.roughnessMap]) t?.dispose();
    this.hat?.dispose();
    this.winter?.dispose();
    this.view.map?.dispose();
    for (const x of this.owned) x.dispose();
    this.scene.clear();
  }
}

interface View {
  sky: readonly string[];
  below: readonly string[];
  /** Far to near, each with its foot. */
  ridges: readonly (readonly [string, string])[];
  /** The sun glitters on water. */
  sea: boolean;
  /** Snow on the upper slopes, far to near, or none. */
  snow: readonly string[] | null;
}
const MORNING: View = {
  sky: ['#5f86a6', '#9db4bf', '#e6cba6', '#f6bd80'],
  below: ['#d9b48c', '#8d9c9c', '#4c7480', '#2c4f5c'],
  ridges: [['#a9a9a8', '#e8c39a'], ['#7d8f94', '#d3b596'], ['#4a666b', '#a59d8c'], ['#1f3a38', '#4c5a50']],
  sea: true,
  snow: null,
};
/** The same place after a night of snow: white ridges over a sea of cloud. */
const SNOWY: View = {
  sky: ['#48658a', '#7690ae', '#b9b6bd', '#eebd92'],
  below: ['#e6c3a6', '#b3bdce', '#8b9fba', '#6d86a6'],
  ridges: [['#93a4bb', '#dcbfae'], ['#7d92af', '#b9b9c4'], ['#5f7898', '#9dabc0'], ['#2f445c', '#8296b0']],
  sea: false,
  snow: ['#d9cdd0', '#c6cbd8', '#aebdd2', '#8fa5c1'],
};

/** Sunrise over the sea: cool sky above, mist between the ridges, and trees along the edge of the nearest one. */
function paintMorning(view: View): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 2048;
  c.height = 512;
  const g = c.getContext('2d')!;
  const horizon = 292;
  const gradient = (y0: number, y1: number, stops: readonly (readonly [number, string])[]): CanvasGradient => {
    const fill = g.createLinearGradient(0, y0, 0, y1);
    for (const [at, color] of stops) fill.addColorStop(at, color);
    return fill;
  };
  const at = (stops: readonly number[], colors: readonly string[]): (readonly [number, string])[] => stops.map((s, i) => [s, colors[i]] as const);
  g.fillStyle = gradient(0, horizon, at([0, 0.4, 0.74, 1], view.sky));
  g.fillRect(0, 0, 2048, horizon);
  const random = createRandom(31);
  // Thin bars of cloud, lit from below.
  for (let i = 0; i < 46; i++) {
    const y = 40 + random() * 190;
    const w = 120 + random() * 420;
    g.fillStyle = `rgba(255,${206 + Math.round(random() * 24)},${168 + Math.round(random() * 30)},${0.05 + random() * 0.1})`;
    g.beginPath();
    g.ellipse(random() * 2048, y, w, 2 + random() * 6, 0, 0, Math.PI * 2);
    g.fill();
  }
  const sunX = 1250;
  const glow = g.createRadialGradient(sunX, horizon - 62, 6, sunX, horizon - 62, 460);
  glow.addColorStop(0, 'rgba(255,250,232,1)');
  glow.addColorStop(0.05, 'rgba(255,238,198,.9)');
  glow.addColorStop(0.3, 'rgba(255,206,142,.34)');
  glow.addColorStop(1, 'rgba(255,200,140,0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, 2048, horizon);
  g.fillStyle = gradient(horizon, 512, at([0, 0.12, 0.5, 1], view.below));
  g.fillRect(0, horizon, 2048, 512 - horizon);
  for (let i = 0; i < (view.sea ? 620 : 0); i++) {
    const depth = random() ** 1.7;
    const y = horizon + 2 + depth * 150;
    const spread = 40 + depth * 260;
    g.fillStyle = `rgba(255,226,180,${0.6 * (1 - depth * 0.7)})`;
    g.fillRect(sunX + (random() + random() - 1) * spread, y, 8 + depth * 46, 1 + depth * 2.4);
  }
  /** `trees` is the height of the crowns along the skyline, 0 for a ridge too far away to show them. */
  const ridge = (to: number, base: number, height: number, top: string, foot: string, seed: number, trees: number, snow?: string): void => {
    const from = -60;
    const r = createRandom(seed);
    const p = [r() * 9, r() * 9, r() * 9, r() * 9];
    g.fillStyle = gradient(base - height, base + 40, [[0, top], [0.55, top], [1, foot]]);
    g.beginPath();
    g.moveTo(from, 512);
    let crown = 0;
    const crest: [number, number][] = [];
    for (let x = from; x <= to; x += 2) {
      const u = (x - from) / (to - from);
      const fall = (1 - u) ** 0.8;
      const peak = Math.abs(Math.sin(x * 0.0041 + p[0]));
      const n = 0.5 + 0.34 * peak + 0.1 * Math.sin(x * 0.014 + p[1]) + 0.045 * Math.sin(x * 0.041 + p[2]) + 0.02 * Math.sin(x * 0.12 + p[3]);
      if (r() < 0.22) crown = r() * r() * trees;
      crest.push([x, base + 30 - (height + 30) * n * fall - crown * Math.min(1, fall * 3)]);
      g.lineTo(...crest[crest.length - 1]);
    }
    g.lineTo(to, 512);
    g.fill();
    if (!snow) return;
    // From the crest down, in tongues that follow the gullies.
    g.fillStyle = snow;
    g.beginPath();
    for (const [x, y] of crest) g.lineTo(x, y - 0.5);
    for (const [x, y] of crest.reverse()) {
      const gully = 0.5 + 0.5 * Math.sin(x * 0.09 + p[1]) * Math.sin(x * 0.037 + p[2]);
      g.lineTo(x, y + Math.max(0, base - y) * (0.12 + 0.5 * gully * gully) + (r() - 0.5) * 7);
    }
    g.fill();
  };
  const [far, further, near, nearest] = view.ridges;
  const [s0, s1, s2, s3] = view.snow ?? [];
  ridge(1240, horizon, 170, ...far, 5, 0, s0);
  ridge(980, horizon + 14, 215, ...further, 9, 0, s1);
  ridge(700, horizon + 60, 265, ...near, 14, 5, s2);
  ridge(430, horizon + 150, 350, ...nearest, 21, 15, s3);
  return c;
}
