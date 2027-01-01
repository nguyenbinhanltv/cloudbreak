import { AmbientLight, Color, DirectionalLight, Group, HemisphereLight, Vector3, type InstancedBufferGeometry, type Light, type Mesh, type PerspectiveCamera, type Scene } from 'three';
import type { GraphicsPreset } from '../config/GraphicsConfig';
import type { GameEventMap, GameEventName, VehicleId, VehicleTelemetry } from '../core/types';
import { FEATURE_FLAGS } from '../features/flags';
import type { RoadPath } from '../world/RoadPath';
import { createFxTextures } from './fx-atlas';
import { MAX_BODIES, createFxUniforms, mix, trackView, type FxUniforms } from './fx-common';
import { FlameSystem } from './fx-flames';
import type { DebrisSystem } from './fx-debris';
import { GlintSystem } from './fx-glints';
import { GroundDecals } from './fx-ground';
import { ShellSystem } from './fx-shells';
import { LightTrails } from './fx-trails';
import { VehicleEffects, type FxStage } from './fx-vehicle';
import { ParticleSystem } from './ParticleSystem';
import { SkidMarks } from './SkidMarks';
import { SpeedEffects, type SpeedFrame } from './SpeedEffects';

export interface EffectsFrame {
  camera: PerspectiveCamera;
  vehicles: readonly VehicleTelemetry[];
  player: VehicleTelemetry;
  exhausts: ReadonlyMap<VehicleId, readonly [Vector3, Vector3]>;
  taillights: ReadonlyMap<VehicleId, readonly [Vector3, Vector3]>;
  sunDirection: Vector3;
  rain: number;
  /** Snowflakes in the air, 0..1. */
  snow: number;
  /** 0..1 how hard it is blown. */
  gale: number;
  canopy: number;
  reducedMotion: boolean;
  /** Looks back at the avalanche of the snow mode; null while there is no mirror. */
  mirror: PerspectiveCamera | null;
}

/** Hardly any wind, m/s. */
const CALM = { x: 0.8, z: 0.6 };
/** Middle of a car's bodywork above the road. */
const BODY_HEIGHT = 0.7;
/** The car that box was drawn round. */
const BODY = { width: 1.94, height: 1.21, length: 4.45 };

const axis = new Vector3();

/**
 * Everything that sells speed, grip and power. At most nine draw calls for any number of cars: skid marks, leaves,
 * ground decals, light trails, beams and vapour, soft particles, flames, sparks and the air around the camera.
 */
export class EffectsSystem {
  private readonly group = new Group();
  private readonly textures = createFxTextures();
  private readonly uniforms: FxUniforms;
  private readonly common: EffectsSystem['shared'];
  private readonly stage: FxStage;
  private readonly speed: SpeedEffects;
  private readonly cars = new Map<VehicleId, VehicleEffects>();
  private readonly telemetry = new Map<VehicleId, VehicleTelemetry>();
  private readonly eyeBefore = new Vector3();
  private readonly eyeVelocity = new Vector3();
  private readonly speedFrame: SpeedFrame;
  /** See SpeedFrame. */
  rush = 0;
  gust = 0;
  /** Beams of light and cones of vapour. Null where no feature makes any. */
  private readonly shells: ShellSystem | null = null;
  private started = false;
  private sun: DirectionalLight | null = null;
  private readonly ambient: Light[] = [];

  /** `wind` in m/s, x to the east and z to the south. */
  constructor(private readonly o: { scene: Scene; path: RoadPath; quality: GraphicsPreset; wind?: { x: number; z: number } }) {
    const { scene, path, quality, wind = CALM } = o;
    const amount = quality.particles;
    const u = (this.uniforms = createFxUniforms(this.textures.atlas, this.textures.noise));
    this.group.name = 'effects';
    this.group.matrixAutoUpdate = false;
    scene.add(this.group);
    this.speed = new SpeedEffects({ parent: this.group, path, quality, uniforms: u });
    this.stage = {
      path,
      puffs: new ParticleSystem((350 + 1100 * amount) * (path.snowy ? 1.35 : 1), u),
      glints: new GlintSystem(180 + 720 * amount, u),
      flames: new FlameSystem(u),
      ground: new GroundDecals(path, u),
      trails: new LightTrails(u, FEATURE_FLAGS.F16_VAPOUR ? 800 : 520),
      skids: new SkidMarks(path, (900 + 1500 * amount) * (path.snowy ? 4 : 1), u),
      debris: this.speed.debris,
      eye: new Vector3(),
      forward: new Vector3(0, 0, -1),
      amount,
      time: 0,
    };
    const s = this.stage;
    if (quality.level !== 'low' && (FEATURE_FLAGS.F14_LIMIT_BREAK || FEATURE_FLAGS.F17_LIGHT_SHAFTS)) {
      this.shells = new ShellSystem(u, 22);
      this.group.add(this.shells.mesh);
    }
    this.common = { puffs: s.puffs, glints: s.glints, flames: s.flames, trails: s.trails, debris: s.debris, shells: this.shells, uniforms: u, amount };
    this.group.add(s.skids.mesh, s.ground.mesh, s.trails.mesh, s.puffs.mesh, s.flames.mesh, s.glints.mesh);
    for (const layer of this.group.children) trackView(layer, u);
    s.puffs.windX = this.speed.windX = wind.x;
    s.puffs.windZ = this.speed.windZ = wind.z;
    this.speedFrame = {
      camera: null as unknown as PerspectiveCamera,
      cameraVelocity: this.eyeVelocity,
      vehicles: [],
      player: null as unknown as VehicleTelemetry,
      boost: 0,
      rush: 0,
      gust: 0,
      rain: 0,
      snow: 0,
      gale: 0,
      canopy: 0,
      reducedMotion: false,
    };
  }

  /**
   * Every layer takes part in the next pictures with one piece of no size. Drawn while the game loads, it makes the card
   * build what the layer needs, or the first drift or boost would make the race stutter. An empty layer is not enough:
   * its shader is compiled then, but the card leaves the rest of the work until there is something to draw. Returns how to
   * end it.
   */
  showAll(): () => void {
    const undo = this.group.children.map((layer) => {
      const { geometry } = layer as Mesh<InstancedBufferGeometry>;
      const { visible } = layer;
      const empty = geometry.instanceCount === 0;
      layer.visible = true;
      if (empty) geometry.instanceCount = 1;
      return () => {
        layer.visible = visible;
        if (empty) geometry.instanceCount = 0;
      };
    });
    return () => { for (const back of undo) back(); };
  }

  /** For whoever adds something of his own to the race: particles, sparks, and the light they are seen in. */
  get shared(): { puffs: ParticleSystem; glints: GlintSystem; flames: FlameSystem; trails: LightTrails; debris: DebrisSystem; shells: ShellSystem | null; uniforms: FxUniforms; amount: number } {
    return this.common;
  }

  onEvent<K extends GameEventName>(name: K, payload: GameEventMap[K]): void {
    const event = { name, payload } as { [N in GameEventName]: { name: N; payload: GameEventMap[N] } }[GameEventName];
    switch (event.name) {
      case 'collision': {
        const { vehicle, impact, point, normal, kind } = event.payload;
        if (impact > 0.7) this.cars.get(vehicle)?.collide(point, normal.x, normal.z, impact, kind === 'barrier');
        break;
      }
      case 'land': {
        const car = this.telemetry.get(event.payload.vehicle);
        if (car) this.cars.get(event.payload.vehicle)?.land(car, event.payload.impact);
        break;
      }
      case 'boost:start':
      case 'boost:level':
        this.cars.get(event.payload.vehicle)?.kick(event.payload.level);
        break;
      case 'respawn':
        this.cars.get(event.payload.vehicle)?.reset();
        break;
    }
  }

  update(dt: number, frame: EffectsFrame): void {
    const { stage, uniforms: u } = this;
    const { camera } = frame;
    camera.updateMatrixWorld();
    stage.eye.setFromMatrixPosition(camera.matrixWorld);
    camera.getWorldDirection(stage.forward);
    if (dt > 0) {
      if (this.started) this.eyeVelocity.subVectors(stage.eye, this.eyeBefore).divideScalar(dt);
      // A cut to another camera is not a movement.
      if (!this.started || this.eyeVelocity.lengthSq() > 160 * 160) this.eyeVelocity.copy(frame.player.velocity);
    }
    this.eyeBefore.copy(stage.eye);
    this.started = true;
    stage.time = (stage.time + dt) % 3600;
    u.uTime.value = stage.time;
    this.readLight(frame);

    for (const car of frame.vehicles) {
      let fx = this.cars.get(car.id);
      if (!fx) this.cars.set(car.id, (fx = new VehicleEffects(stage, car.spec)));
      this.telemetry.set(car.id, car);
      fx.update(dt, car, frame.exhausts.get(car.id), frame.taillights.get(car.id));
    }
    this.pickFires(frame.vehicles);
    this.placeBodies(frame.vehicles);

    const s = this.speedFrame;
    s.camera = camera;
    s.vehicles = frame.vehicles;
    s.player = frame.player;
    s.boost = this.cars.get(frame.player.id)?.boost ?? 0;
    s.rush = this.rush;
    s.gust = this.gust;
    s.rain = frame.rain;
    s.snow = frame.snow;
    s.gale = frame.gale;
    s.canopy = frame.canopy;
    s.reducedMotion = frame.reducedMotion;
    this.speed.update(dt, s);

    stage.skids.commit();
    stage.ground.commit();
    stage.trails.commit();
    this.shells?.commit();
    stage.flames.commit();
    stage.puffs.update(dt, camera, frame.mirror);
    stage.glints.update(dt, camera, this.eyeVelocity);
  }

  /** The two strongest flames near the camera light the smoke. */
  private pickFires(vehicles: readonly VehicleTelemetry[]): void {
    const [a, b] = this.uniforms.uFire.value;
    a.w = b.w = 0;
    let best = 0;
    let second = 0;
    for (const car of vehicles) {
      const fire = this.cars.get(car.id)!.fire;
      if (fire.w <= 0) continue;
      const dx = fire.x - this.stage.eye.x;
      const dz = fire.z - this.stage.eye.z;
      const score = fire.w / (30 + dx * dx + dz * dz);
      if (score > best) {
        b.copy(a);
        second = best;
        a.copy(fire);
        best = score;
      } else if (score > second) {
        b.copy(fire);
        second = score;
      }
    }
  }

  private placeBodies(vehicles: readonly VehicleTelemetry[]): void {
    const { uBodies, uBodyCount } = this.uniforms;
    const m = uBodies.value;
    const count = (uBodyCount.value = Math.min(MAX_BODIES, vehicles.length));
    for (let i = 0; i < count; i++) {
      const { position, quaternion, spec } = vehicles[i];
      // The shader knows one box; a larger car makes the world around it smaller.
      const scale = [BODY.width / spec.dims.width, BODY.height / spec.dims.height, BODY.length / spec.dims.length];
      const o = i * 16;
      for (let row = 0; row < 3; row++) {
        axis.set(row === 0 ? 1 : 0, row === 1 ? 1 : 0, row === 2 ? 1 : 0).applyQuaternion(quaternion).multiplyScalar(scale[row]);
        m[o + row] = axis.x;
        m[o + row + 4] = axis.y;
        m[o + row + 8] = axis.z;
        m[o + row + 12] = -axis.dot(position) - (row === 1 ? BODY_HEIGHT : 0);
      }
      m[o + 15] = 1;
    }
  }

  /** Effects are lit by the same lamps as the scene, so they need no numbers of their own for each weather. */
  private readLight(frame: EffectsFrame): void {
    const u = this.uniforms;
    if (!this.sun?.parent) {
      this.sun = null;
      this.ambient.length = 0;
      this.o.scene.traverse((node) => {
        if (node instanceof DirectionalLight && (!this.sun || node.intensity > this.sun.intensity)) this.sun = node;
        else if (node instanceof HemisphereLight || node instanceof AmbientLight) this.ambient.push(node);
      });
    }
    u.uSunDir.value.copy(frame.sunDirection).normalize();
    u.uCanopy.value = frame.canopy;
    const sun = u.uSunLight.value;
    if (this.sun) sun.copy(this.sun.color).multiplyScalar(this.sun.intensity / Math.PI);
    const sky = u.uSkyLight.value.setRGB(0, 0, 0);
    const ground = u.uGroundLight.value.setRGB(0, 0, 0);
    // The environment map gives the light of the sky once more, on top of the hemisphere light.
    const { environment, environmentIntensity } = this.o.scene;
    for (const light of this.ambient) {
      const amount = (light.intensity + (environment ? environmentIntensity : 0)) / Math.PI;
      addLight(sky, light.color, amount);
      addLight(ground, light instanceof HemisphereLight ? light.groundColor : light.color, amount);
    }
    if (sky.r + sky.g + sky.b < 0.01) sky.setRGB(sun.r * 0.16, sun.g * 0.22, sun.b * 0.34);
    // Haze and clouds around the horizon are greyer than the average sky.
    const grey = 0.2126 * sky.r + 0.7152 * sky.g + 0.0722 * sky.b;
    sky.setRGB(mix(sky.r, grey, 0.35), mix(sky.g, grey, 0.35), mix(sky.b, grey, 0.35));
    addLight(ground, sun, 0.07 * Math.max(0, u.uSunDir.value.y));
  }

  /** Race restart. Also right before a loading screen draws the scene for the first time. */
  reset(): void {
    for (const car of this.cars.values()) car.reset();
    this.stage.skids.reset();
    this.stage.puffs.reset();
    this.stage.glints.reset();
    this.speed.reset();
    this.started = false;
  }

  dispose(): void {
    const s = this.stage;
    this.shells?.dispose();
    for (const part of [s.skids, s.ground, s.trails, s.puffs, s.flames, s.glints, this.speed]) part.dispose();
    this.textures.dispose();
    this.group.removeFromParent();
    this.cars.clear();
    this.telemetry.clear();
  }
}

function addLight(out: Color, light: Color, amount: number): void {
  out.r += light.r * amount;
  out.g += light.g * amount;
  out.b += light.b * amount;
}
