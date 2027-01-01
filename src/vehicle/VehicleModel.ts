import {
  Color,
  Group,
  InstancedBufferGeometry,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  SpotLight,
  Vector3,
  type BufferGeometry,
  type Camera,
  type Material,
  type WebGLRenderer,
} from 'three';
import type { GraphicsPreset } from '../config/GraphicsConfig';
import { VEHICLES, type Move } from '../config/VehicleConfig';
import type { AssetManager } from '../core/AssetManager';
import { within } from '../core/patience';
import type { VehicleTelemetry } from '../core/types';
import { FEATURE_FLAGS } from '../features/flags';
import { addLivery } from '../features/setup/livery';
import { RIMS, type CarLooks } from '../features/setup/setup';
import { assemble, CORNERS, type CarGeometry, type Detail } from './materials/assemble';
import { fallbackCar } from './materials/fallback';
import { createGlass } from './materials/glass';
import { createLamps, lampGlow } from './materials/lamps';
import { createPaint, mixPaint, type PaintMix } from './materials/paint';
import { lookIndex } from './materials/looks';
import { createParts } from './materials/parts';
import { patternTexture, PLATE_TEXT } from './materials/patterns';
import { hinged, moveParts, MOVE_COUNT, type Drives } from './materials/moves';
import { settleSnow } from './materials/snow';
import { createSurface, weather, type CarSurface } from './materials/surface';

export interface VehicleModelOptions {
  modelPath: string;
  paintHex: string;
  detail: 'player' | 'opponent' | 'showroom';
  quality: GraphicsPreset;
  /** Snow settles on it, see `snow`. */
  snowed?: boolean;
  /** It is out on a road, which shows on it, see `surface`. */
  outside?: boolean;
  /** Comes without its finest model, a quarter of the bytes; `refine` brings that. */
  plain?: boolean;
}

/** The player's headlights: a wide one that lights the road ahead and a narrow one for the bend. */
const BEAMS = [
  { height: 3.2, reach: 15, angle: 0.8, power: 5 },
  { height: 4.2, reach: 70, angle: 0.3, power: 9 },
];
/** Metres from the camera at which an opponent changes to the next simpler model, before the quality factor. */
const SWITCH = [12, 60];
/** The same on Low, where nobody drives the finest model. Beyond the length of a car and its camera: the player keeps the better one. */
export const SWITCH_LOW = [11.5];
/**
 * On the road the simplest model casts the shadow of all of them, except on Ultra: a point of the shadow map is some 5 cm wide,
 * and the finest model would cost its 50,000 triangles a second time. Metres it is pushed out of the light, so that it cannot
 * stain the better one.
 */
const SHADOW_BACK = 0.14;
/** A model is only exchanged when the car is this much beyond the limit, so that it never flickers between two. */
const HYSTERESIS = 0.08;

/** Parts that turn too fast or get too hot for snow. */
const WHEELS = ['tyre', 'rim', 'disc', 'caliper', 'exhaust'];

/** Static lean of the wheels, radians: the top towards the car. */
const CAMBER = [0.016, 0.026];
/** Extra lean per metre of compression. */
const CAMBER_GAIN = 0.35;
/** Radians per second above which the eye no longer follows the spokes, about 50 km/h, and where it finds them again. */
const BLUR_ON = 40;
const BLUR_OFF = 34;
/** Seconds the shutter is open. */
const SHUTTER = 1 / 120;

/** Metres per second between which a part comes out that follows the speed. */
const OPENS = [22, 58];

/** What moves on the car with this model. The wing did so before the others came. */
export function movesOf(modelPath: string): Move[] {
  const dims = VEHICLES.find((v) => v.modelPath === modelPath)?.dims;
  if (!dims) return [];
  const [rise, tilt] = dims.wing;
  return [{ node: 'Spoiler', by: 'brake', rise: [0, rise, 0], tilt: -tilt }, ...((FEATURE_FLAGS.F12_ACTIVE_AERO && dims.moves) || [])];
}

const FONT = '"Archivo VN", "Archivo Variable", "Saira Variable", system-ui, sans-serif';
/** Seconds a car that is ready waits for that font. */
const FONT_PATIENCE = 3;

const approach = (from: number, to: number, rate: number, dt: number): number => from + (to - from) * (1 - Math.exp(-rate * dt));

/** Geometry shared by all cars of one kind, released with the last of them. */
interface Shared {
  key: string;
  levels: Promise<CarGeometry[]>;
  users: number;
  /** The simplest model, where only it casts the shadow; null if its file did not arrive. */
  caster?: Promise<CarGeometry | null>;
  /** What every car of the kind draws into the shadow map. */
  shadow?: InstancedBufferGeometry;
  /** False if a file did not arrive. Such a car is used once and asked for again the next time. */
  whole: boolean;
}
const library = new Map<string, Shared>();

function dispose(geometry: CarGeometry): void {
  for (const g of buffers(geometry)) g.dispose();
}

/** One car less of a kind. */
function release(shared: Shared): void {
  if (--shared.users > 0) return;
  if (library.get(shared.key) === shared) library.delete(shared.key);
  void Promise.all([shared.levels, shared.caster]).then(([levels, caster]) => new Set([...levels, caster]).forEach((g) => g && dispose(g)));
  shared.shadow?.dispose();
}

function buffers(c: CarGeometry): BufferGeometry[] {
  return [c.paint, c.parts, c.glass, c.lamps, ...c.wheels, ...c.fastWheels, ...c.veils, ...c.calipers].filter((g) => g !== null);
}

/** The highest place of the roof, in the middle of the car. */
function topOf({ paint, parts, glass }: CarGeometry, out: Vector3): void {
  const near: { y: number; z: number }[] = [];
  for (const g of [paint, parts, glass]) {
    const at = g?.attributes.position;
    for (let i = 0; at && i < at.count; i++) if (Math.abs(at.getX(i)) < 0.3 && Math.abs(at.getZ(i)) < 1.1) near.push({ y: at.getY(i), z: at.getZ(i) });
  }
  const top = near.reduce((most, { y }) => Math.max(most, y), 0);
  const flat = near.filter(({ y }) => y > top - 0.03);
  out.set(0, top, flat.reduce((sum, { z }) => sum + z, 0) / Math.max(1, flat.length));
}

/** Loads the levels of detail from the finest to the simplest that is wanted. */
async function loadLevels(shared: Shared, assets: AssetManager, modelPath: string, finest: Detail, simplest: Detail, moves: readonly Move[]): Promise<CarGeometry[]> {
  const base = modelPath.replace(/\.glb$/, '');
  const all = [modelPath, `${base}_lod1.glb`, `${base}_lod2.glb`].map((path, i) => ({ path, detail: i as Detail }));
  const load = async (wanted: typeof all): Promise<CarGeometry[]> => {
    const scenes = await Promise.all(wanted.map((l) => assets.modelScene(l.path)));
    return scenes.flatMap((scene, i) => (scene ? [assemble(scene, wanted[i].detail, moves)] : []));
  };
  const levels = await load(all.slice(finest, simplest + 1));
  shared.whole = levels.length > simplest - finest;
  if (!shared.whole && library.get(shared.key) === shared) library.delete(shared.key);
  if (levels.length) return levels;
  // A simpler model may be missing where the full one is there.
  const full = finest > 0 ? await load(all.slice(0, 1)) : [];
  return full.length ? full : [assemble(fallbackCar(), 0)];
}

/** The model that casts the shadow: the last of the levels, or a file of its own where the car is only seen in its finest form. */
async function loadCaster(shared: Shared, assets: AssetManager, modelPath: string, simplest: Detail): Promise<CarGeometry | null> {
  const levels = await shared.levels;
  if (simplest === 2) return shared.whole ? levels[levels.length - 1] : null;
  const scene = await assets.modelScene(modelPath.replace(/\.glb$/, '_lod2.glb'));
  return scene && assemble(scene, 2);
}

/** One level of detail in the scene graph. */
interface Rig {
  root: Group;
  /** Everything that leans with the body. */
  body: Group;
  /** Steering and suspension of each wheel, and the part in it that turns. */
  hubs: Object3D[];
  spinners: Mesh[];
  veils: Mesh[];
}

/** Draws nothing: the mesh with it only exists for the shadow map. */
const unseen = new MeshBasicMaterial({ colorWrite: false, depthWrite: false });

/** Shares the buffers of `body`. Without an instance nothing is drawn and nothing is counted; the shadow pass gets its one. */
function shadowGeometry(body: BufferGeometry): InstancedBufferGeometry {
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', body.attributes.position);
  geometry.setIndex(body.index);
  geometry.boundingSphere = body.boundingSphere;
  geometry.instanceCount = 0;
  return geometry;
}

/** One draw call into the shadow map and none into the picture. */
function shadowOnly(geometry: InstancedBufferGeometry): Mesh {
  const mesh = new Mesh(geometry, unseen);
  mesh.name = 'car-shadow';
  mesh.castShadow = true;
  mesh.onBeforeShadow = () => {
    geometry.instanceCount = 1;
    mesh.modelViewMatrix.elements[14] -= SHADOW_BACK;
  };
  mesh.onAfterShadow = () => (geometry.instanceCount = 0);
  return mesh;
}

/** The visible car: follows the telemetry, turns wheels, glows. */
export class VehicleModel {
  readonly root = new Group();
  /** 0..1: how much snow lies on the car. */
  readonly snow = { value: 0 };

  private readonly rigs: Rig[] = [];
  private readonly mix: PaintMix = { color: new Color(), metalness: 0, roughness: 0, flake: 0, edge: new Color(), pearl: 0 };
  private readonly lamps = createLamps();
  private level = 0;
  /** What `refine` brought. */
  private fine: Shared | null = null;
  private headlights = false;
  private strength = 1;
  /** Share of the headlights that is on where the car is. */
  private shine = 1;
  private beams: SpotLight[] = [];
  /**
   * Carries the beams and leans with the body, whichever model is seen. On a model they would go out with it when the car
   * changes to a simpler one, and with the number of lights every shader of the scene is compiled anew: a third of a second.
   */
  private readonly mast = new Group();
  /** Leans with the body as well: whatever hangs on it sits on the roof. */
  readonly roof = new Group();
  private brake = 0;
  private heat = 0;
  private readonly drives: Drives = { brake: 0, boost: 0, speed: 0, steer: 0 };
  /** 0..1: holds the parts that move out for show, whatever the car does. */
  show = 0;
  /** Where the parts that move are now, for the shaders. */
  readonly moves = { value: Array.from({ length: MOVE_COUNT }, () => new Matrix4()) };
  private readonly spin = [0, 0, 0, 0];
  private readonly fast = [false, false, false, false];
  /** The one mesh that casts the shadow, whichever model is seen. Not on Ultra and not in the garage. */
  private readonly shadow: Mesh | null = null;

  static async load(assets: AssetManager, o: VehicleModelOptions): Promise<VehicleModel> {
    // On Low even the player drives the model that others use from 16 m on: a fifth of the triangles, much the same from behind.
    const finest: Detail = o.quality.level === 'low' || o.plain ? 1 : 0;
    const simplest: Detail = o.detail === 'opponent' || (finest === 1 && o.detail === 'player') ? 2 : finest;
    const shared = VehicleModel.share(assets, o.modelPath, finest, simplest);
    // The tyre walls also carry Vietnamese letters that live in a font file of their own. The browser would wait for it without
    // end; the car takes another font when it is not there soon after the model.
    const letters = document.fonts.load(`800 40px ${FONT}`, `${PLATE_TEXT} Ả`).catch(() => []);
    if (o.quality.level !== 'ultra' && o.detail !== 'showroom') shared.caster ??= loadCaster(shared, assets, o.modelPath, simplest);
    const [levels, caster] = await Promise.all([shared.levels, o.detail === 'showroom' ? null : shared.caster]);
    await within(FONT_PATIENCE, letters).catch(() => []);
    return new VehicleModel([...levels], shared, o, caster?.parts ?? null);
  }

  private static share(assets: AssetManager, modelPath: string, finest: Detail, simplest: Detail): Shared {
    const key = `${modelPath}|${finest}|${simplest}`;
    let shared = library.get(key);
    if (!shared) {
      library.set(key, (shared = { key, users: 0, whole: true } as Shared));
      shared.levels = loadLevels(shared, assets, modelPath, finest, simplest, movesOf(modelPath));
    }
    shared.users++;
    return shared;
  }

  private readonly paint;
  private readonly parts;
  private readonly glass;
  /** What the road does to it, for CarSkin to fill in. Null in the garage. */
  readonly surface: CarSurface | null = null;
  private readonly livery: ((looks: CarLooks) => void) | null = null;

  private constructor(
    private readonly geometry: CarGeometry[],
    private readonly shared: Shared,
    private readonly o: VehicleModelOptions,
    caster: BufferGeometry | null,
  ) {
    const fine = o.quality.level === 'high' || o.quality.level === 'ultra';
    const patterns = patternTexture(fine ? 1024 : 512, o.quality.anisotropy, FONT);
    this.paint = createPaint(patterns, o.detail !== 'opponent' || fine);
    this.parts = createParts(patterns);
    this.glass = createGlass(this.parts.turn);
    if (FEATURE_FLAGS.F07_SETUP && o.detail !== 'opponent') this.livery = addLivery(this.paint.material, this.parts.material);
    if (o.snowed) {
      settleSnow(this.paint.material, this.snow);
      settleSnow(this.parts.material, this.snow, WHEELS.map((name) => `look == ${lookIndex(name)}`).join(' || '));
    }
    // On Low only the player's own car shows the road, and without what costs the most.
    if (o.outside && FEATURE_FLAGS.F11_CAR_SURFACE && (o.quality.level !== 'low' || o.detail === 'player')) {
      const surface = (this.surface = createSurface());
      const rich = o.quality.level !== 'low';
      const wheels = WHEELS.map((name) => `look == ${lookIndex(name)}`).join(' || ');
      weather(this.paint.material, surface, 'paint', rich);
      weather(this.parts.material, surface, 'parts', rich, wheels);
      weather(this.glass, surface, 'glass', rich);
    }
    for (const material of [this.paint.material, this.parts.material, this.glass, this.lamps.material]) hinged(material, this.moves);
    if (caster) this.root.add((this.shadow = shadowOnly((shared.shadow ??= shadowGeometry(caster)))));
    for (const g of geometry) this.rigs.push(this.build(g));
    this.rigs.forEach((rig, i) => {
      rig.root.visible = i === 0;
      this.root.add(rig.root);
    });
    this.root.add(this.mast.add(this.roof));
    topOf(geometry[geometry.length - 1], this.roof.position);
    this.setPaint(o.paintHex);
  }

  private build(g: CarGeometry): Rig {
    const root = new Group(), body = new Group();
    const { lamps, parts } = this;
    const expose = (renderer: WebGLRenderer): void => {
      lamps.glow.value = parts.glow.value = lampGlow(renderer.toneMappingExposure);
      lamps.texel.value = 2 / (renderer.getRenderTarget()?.height ?? renderer.domElement.height);
    };
    const { root: car, surface } = this;
    const seen = surface && ((camera: Camera): void => void surface.view.value.copy(car.matrixWorld).invert().multiply(camera.matrixWorld));
    const add = (geometry: BufferGeometry | null, material: Material, parent: Object3D, cast = true): Mesh | null => {
      if (!geometry) return null;
      const mesh = new Mesh(geometry, material);
      const shines = material === lamps.material || material === parts.material;
      if (seen && material !== lamps.material) {
        mesh.onBeforeRender = (renderer, _, camera) => {
          if (shines) expose(renderer);
          seen(camera);
        };
      } else if (shines) mesh.onBeforeRender = expose;
      // Lights blend with the body behind them and shine through glass and smoke in front of them.
      if (material === lamps.material) mesh.renderOrder = -1;
      mesh.castShadow = cast && !this.shadow;
      mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    };
    add(g.paint, this.paint.material, body);
    add(g.parts, parts.material, body);
    add(g.lamps, lamps.material, body, false);
    add(g.glass, this.glass, body, false);
    const hubs: Object3D[] = [], spinners: Mesh[] = [];
    CORNERS.forEach((_, i) => {
      const hub = new Group();
      hub.position.copy(g.wheelAt[i]);
      hub.rotation.order = 'YZX';
      const wheel = add(g.wheels[i], parts.material, hub);
      if (wheel) spinners.push(wheel);
      add(g.calipers[i], parts.material, hub);
      root.add(hub);
      hubs.push(hub);
    });
    const veils = g.veils.map((v, i) => add(v, this.glass, g.veils.length > 1 ? spinners[i] : root, false)!);
    root.add(body);
    return { root, body, hubs, spinners, veils };
  }

  /** Brings the finest model to a car that came without it. From then on it is seen close to the camera. */
  async refine(assets: AssetManager): Promise<void> {
    if (!this.o.plain || this.fine || this.o.quality.level === 'low') return;
    const fine = (this.fine = VehicleModel.share(assets, this.o.modelPath, 0, 0));
    const [geometry] = await fine.levels;
    // The car may have left in the meantime, or the file did not arrive.
    if (this.fine !== fine || !fine.whole) return;
    this.geometry.unshift(geometry);
    const rig = this.build(geometry);
    rig.root.visible = false;
    this.rigs.unshift(rig);
    this.level++;
    this.root.add(rig.root);
  }

  /** False while a file of the car is missing. */
  get whole(): boolean {
    return this.shared.whole;
  }

  setPaint(hex: string): void {
    mixPaint(hex, this.mix);
    this.paint.set(this.mix);
    this.parts.setPaint(this.mix);
  }

  /** 0..1: how hot the brake discs glow. */
  glowDiscs(heat: number): void {
    this.parts.disc.value = heat;
  }

  /** Rims and livery from the garage. */
  setLooks(looks: CarLooks): void {
    this.livery?.(looks);
    this.parts.setRims(looks.rims && RIMS[looks.rims]);
  }

  /** `strength`: of the light on the road, 1 in the night. The lamps themselves look the same by day. */
  setHeadlights(on: boolean, strength = 1): void {
    this.headlights = on;
    this.strength = strength;
    this.shine = 1;
    // The number of lights is part of every shader, so the lamp only exists while it is needed.
    if (on && this.o.detail === 'player' && !this.beams.length) {
      // From lamp height the light would only graze the road but flood every bush beside it, and with a natural falloff
      // the bumper would glare and the bend stay dark. So it hangs above the bonnet and does not fade.
      for (const { height, reach, angle, power } of BEAMS) {
        const beam = new SpotLight(new Color(0.95, 0.97, 1), power, 130, angle, 1, 0);
        beam.position.set(0, height, -1.6);
        beam.target.position.set(0, -0.2, -reach);
        this.beams.push(beam);
        this.mast.add(beam, beam.target);
      }
    }
    this.beams.forEach((beam, i) => (beam.intensity = BEAMS[i].power * strength));
    if (!on) {
      for (const beam of this.beams) {
        beam.target.removeFromParent();
        beam.removeFromParent();
        beam.dispose();
      }
      this.beams = [];
    }
  }

  /** Turns headlights that are on down and up again, 0..1. They stay part of the scene, so nothing is compiled anew. */
  dimHeadlights(share: number): void {
    if (share === this.shine) return;
    this.shine = share;
    this.beams.forEach((beam, i) => (beam.intensity = BEAMS[i].power * this.strength * share));
  }

  update(dt: number, t: VehicleTelemetry, cameraPosition: Vector3): void {
    this.root.position.copy(t.position);
    this.root.quaternion.copy(t.quaternion);
    this.pick(cameraPosition.distanceTo(t.position));

    this.brake = approach(this.brake, t.brake > 0.05 ? 0.55 + 0.45 * t.brake : 0, t.brake > 0.05 ? 40 : 14, dt);
    this.heat = approach(this.heat, t.boostLevel / 3, t.boostLevel / 3 > this.heat ? 2.6 : 0.8, dt);
    const { drives } = this;
    drives.brake = approach(drives.brake, Math.max(t.aero, this.show), this.show ? 7 : 18, dt);
    drives.boost = approach(drives.boost, Math.max(t.boostLevel / 3, this.show), 5, dt);
    drives.speed = approach(drives.speed, Math.max(this.show, Math.min(1, (t.speed - OPENS[0]) / (OPENS[1] - OPENS[0]))), this.show ? 5 : 2.5, dt);
    drives.steer = approach(drives.steer, t.steerAngle / 0.55, 14, dt);
    moveParts(this.geometry[0].hinges, drives, this.moves.value);
    this.lamps.brake.value = this.brake;
    const on = this.headlights ? this.shine : 0;
    this.lamps.tail.value = 0.6 + 0.4 * on;
    this.lamps.head.value = 0.75 + 5.25 * on;
    this.parts.heat.value = this.heat;
    this.parts.wet.value = t.wetness;
    this.parts.plate.value = on;

    const { body, hubs, spinners, veils } = this.rigs[this.level];
    const { wheelAt, wheels, fastWheels } = this.geometry[this.level];
    body.position.y = t.bodyHeave;
    body.rotation.set(t.bodyPitch, 0, t.bodyRoll);
    this.mast.position.copy(body.position);
    this.mast.rotation.copy(body.rotation);
    if (this.shadow) {
      this.shadow.position.copy(body.position);
      this.shadow.rotation.copy(body.rotation);
    }
    for (let i = 0; i < 4; i++) {
      const wheel = t.wheels[i];
      const at = wheelAt[i];
      // `suspension` is measured from the leaning body; the wheel itself stays on the road.
      hubs[i].position.y = at.y + wheel.suspension + t.bodyHeave - t.bodyPitch * at.z + t.bodyRoll * at.x;
      const front = i < 2;
      const lean = CAMBER[front ? 0 : 1] + CAMBER_GAIN * Math.max(-0.05, Math.min(0.08, wheel.suspension));
      hubs[i].rotation.set(0, front ? -t.steerAngle : 0, at.x > 0 ? lean : -lean);
      if (dt > 0) {
        const rate = Math.abs(wheel.spin - this.spin[i]) / dt;
        this.fast[i] = rate > (this.fast[i] ? BLUR_OFF : BLUR_ON);
        if (i === 3) this.parts.turn.value = Math.min(0.5, (rate * SHUTTER) / (Math.PI * 2));
        this.spin[i] = wheel.spin;
      }
      const spinner = spinners[i];
      if (!spinner) continue;
      spinner.rotation.x = -wheel.spin % (Math.PI * 2);
      spinner.geometry = (this.fast[i] ? fastWheels[i] : wheels[i])!;
    }
    for (let i = 0; i < veils.length; i++) veils[i].visible = this.fast[i];
  }

  private pick(distance: number): void {
    const last = this.rigs.length - 1;
    const { level: quality, lodScale } = this.o.quality;
    const reach = quality === 'low' ? SWITCH_LOW : SWITCH;
    const scale = quality === 'low' ? 1 : lodScale;
    let { level } = this;
    while (level < last && distance > reach[level] * scale * (1 + HYSTERESIS)) level++;
    while (level > 0 && distance < reach[level - 1] * scale * (1 - HYSTERESIS)) level--;
    if (level === this.level) return;
    this.rigs[this.level].root.visible = false;
    this.rigs[level].root.visible = true;
    this.level = level;
  }

  getExhausts(out: [Vector3, Vector3]): void {
    this.locate(this.geometry[0].exhausts, out);
  }

  getTaillights(out: [Vector3, Vector3]): void {
    this.locate(this.geometry[0].tails, out);
  }

  private locate(from: readonly [Vector3, Vector3], out: [Vector3, Vector3]): void {
    const { body } = this.rigs[this.level];
    body.updateWorldMatrix(true, false);
    for (let i = 0; i < 2; i++) out[i].copy(from[i]).applyMatrix4(body.matrixWorld);
  }

  dispose(): void {
    this.setHeadlights(false);
    this.root.clear();
    for (const m of [this.paint.material, this.parts.material, this.glass, this.lamps.material]) m.dispose();
    release(this.shared);
    if (this.fine) release(this.fine);
    this.fine = null;
  }
}
