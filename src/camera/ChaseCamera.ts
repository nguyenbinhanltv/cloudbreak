import { MathUtils, PerspectiveCamera, Quaternion, Vector2, Vector3 } from 'three';
import type { VehicleDims } from '../config/VehicleConfig';
import type { Settings, VehicleTelemetry } from '../core/types';
import { motion } from '../ui/motion';
import type { RoadPath } from '../world/RoadPath';
import { AngleSpring, Spring, clamp, smoothstep, wander, wrapAngle } from './springs';

export type CameraMode = 'near' | 'far' | 'hood';
const MODES: readonly CameraMode[] = ['near', 'far', 'hood'];

/** The distances of all cameras are meant for a car of this size, metres. */
const LENGTH = 4.45;
const HEIGHT = 1.21;
/** How much further from its middle the ends of a car are, and how much taller it is: the cameras keep the same air to both. */
export const extraReach = (dims: VehicleDims): number => (dims.length - LENGTH) / 2 + (dims.setback ?? 0);
export const extraHeight = (dims: VehicleDims): number => dims.height - HEIGHT;

/** Metres and degrees, straight from the design brief. */
export const CHASE = {
  near: { distance: 5.8, height: 2.3 },
  far: { distance: 7.8, height: 2.95 },
  fovCruise: 52,
  fovFast: 62,
  fovBoost: 66,
  /** More of it in the wake of another car. */
  fovDraft: 1.8,
  /** km/h between which the field of view opens. */
  fovFrom: 70,
  fovTo: 235,
} as const;

/** Metres the rig sinks below its usual height, and falls back, at the top of a jump. */
const AIR_DROP = 1.35;
const AIR_BACK = 0.9;

/**
 * Third-person chase camera.
 *
 * The rig hangs from springs around the car: yaw follows a mix of where the car points and where it travels (so a
 * drift shows the car's flank and the corner exit), pitch follows the road and not the body, and the horizon stays
 * level. The view turns a little into the next bend before the car does.
 */
export class ChaseCamera {
  mode: CameraMode = 'near';
  /** 0..1 how deep the car is in the wake of another one: the view opens a little. */
  draft = 0;
  /** Where the road disappears on screen, 0..1, for peripheral blur. */
  readonly focus = new Vector2(0.5, 0.5);

  private readonly yaw = new AngleSpring(0, 8);
  private readonly look = new AngleSpring(0, 6);
  private readonly pitch = new Spring(0, 5);
  private readonly distance = new Spring(5.8, 5);
  private readonly lift = new Spring(0, 9);
  private readonly fov = new Spring(CHASE.fovCruise, 4);
  private readonly side = new Spring(0, 4);
  private readonly roll = new Spring(0, 4);
  private readonly bump = new Spring(0, 14);
  private readonly dip = new Spring(0, 9);
  /** 0 on the road, 1 high above it: the rig sinks and falls back so that daylight shows under the car. */
  private readonly air = new Spring(0, 3.4);
  private time = 0;
  private energy = 0;
  private hint = 0;
  private fresh = true;
  private readonly coord = { s: 0, d: 0 };
  private readonly target = new Vector3();
  private drawn: Vector3 | null = null;
  private drawnBy = 0;
  private readonly quaternion = new Quaternion();
  private readonly offset = new Vector3();

  constructor(
    readonly camera: PerspectiveCamera,
    private readonly path: RoadPath,
    private settings: Settings,
  ) {}

  setSettings(settings: Settings): void {
    this.settings = settings;
  }

  cycle(): CameraMode {
    this.mode = MODES[(MODES.indexOf(this.mode) + 1) % MODES.length];
    this.fresh = true;
    return this.mode;
  }

  /** Jump straight to the resting pose on the next update (start, respawn, camera change). */
  snap(): void {
    this.fresh = true;
  }

  /** `impact` in m/s downwards. */
  land(impact: number): void {
    this.dip.velocity -= clamp(impact * 0.26, 0, 2.4) * this.calm;
    this.bump.velocity += clamp(impact * 0.022, 0, 0.2) * this.calm;
  }

  /** `impact` in m/s into the obstacle. */
  hit(impact: number): void {
    this.energy = Math.min(1, this.energy + clamp(impact / 16, 0, 0.8) * this.calm);
  }

  /** Something large comes near: the ground trembles for as long as this is called. `strength` 0..1. */
  rumble(strength: number, dt: number): void {
    const level = 0.34 * strength * strength * this.calm;
    if (this.energy < level) this.energy = Math.min(level, this.energy + dt * 2.4);
  }

  /** Turns the eyes a little towards something beside the road, `strength` 0..1; null looks ahead again. */
  lookAt(point: Vector3 | null, strength = 1): void {
    this.drawn = point;
    this.drawnBy = strength;
  }

  /** Short push when boost lights or climbs a level. */
  kick(strength: number): void {
    this.distance.velocity += strength * 1.7 * this.calm;
    this.energy = Math.min(1, this.energy + 0.16 * strength * this.calm);
  }

  /** Something passes close by: the view shies away from it. `side` -1 to the left, 1 to the right. */
  flinch(side: number): void {
    this.side.velocity += side * 0.9 * this.calm;
    this.roll.velocity -= side * 0.1 * this.calm;
    this.energy = Math.min(1, this.energy + 0.14 * this.calm);
  }

  private get calm(): number {
    return motion.reduced ? 0.25 : 1;
  }

  update(dt: number, t: VehicleTelemetry): void {
    this.time += dt;
    const kmh = t.speed * 3.6;
    const fast = smoothstep(CHASE.fovFrom, CHASE.fovTo, kmh);
    const boost = t.boostLevel / 3;
    const path = this.path;
    const heading = headingOf(t.quaternion);

    // Where to look from: between the nose and the direction of travel, plus a glance into the next bend.
    const rolling = smoothstep(2, 9, t.speed) * (t.forwardSpeed >= 0 ? 1 : 0);
    const slide = clamp(t.slipAngle, -0.75, 0.75) * rolling;
    const ahead = clamp(t.speed * 0.55, 6, 36);
    const bend = wrapAngle(path.lookup(path.heading, t.s + ahead) - path.lookup(path.heading, t.s)) * rolling;
    const misaligned = Math.abs(wrapAngle(heading - path.lookup(path.heading, t.s)));
    const trust = 1 - smoothstep(0.9, 1.6, misaligned);
    const glance = clamp(bend * 0.3, -0.21, 0.21) * trust;
    const yawTarget = heading - slide * 0.72 + glance;
    let lookTarget = heading - slide * 0.95 + clamp(bend * 0.42, -0.3, 0.3) * trust;
    if (this.drawn) lookTarget += clamp(wrapAngle(Math.atan2(t.position.x - this.drawn.x, t.position.z - this.drawn.z) - heading), -0.34, 0.34) * 0.7 * this.drawnBy * trust;

    // The rig pitches with the road, also in the air: the landing spot has to stay in view on a downhill jump.
    const slope = Math.atan(path.lookup(path.grade, t.s + 4));
    const along = Math.cos(wrapAngle(this.yaw.value - path.lookup(path.heading, t.s)));
    const pitchTarget = slope * along;

    const base = this.mode === 'far' ? CHASE.far : CHASE.near;
    const c = this.settings.camera;
    // The wider lens already shrinks the car at speed. The rig hardly moves back, so it stays above a fifth of the width.
    const above = t.grounded ? 0 : t.position.y - path.surfaceY(t.s, t.d);
    const airTarget = smoothstep(0.5, 3.5, above) * (motion.reduced ? 0.4 : 1);
    const distanceTarget =
      (base.distance + extraReach(t.spec.dims)) * c.distance - fast * 0.12 + boost * 0.28 * this.calm + clamp(t.longAccel, -14, 14) * 0.022 * this.calm;
    const sideTarget = t.drifting ? clamp(-t.slipAngle * 1.5, -0.62, 0.62) : clamp(-t.latAccel * 0.012, -0.22, 0.22);
    const fovTarget = (CHASE.fovCruise + (CHASE.fovFast - CHASE.fovCruise) * fast + (CHASE.fovBoost - CHASE.fovFast) * boost + CHASE.fovDraft * this.draft * this.calm) * c.fov;
    const rollTarget = clamp(path.lookup(path.bank, t.s) * 0.22 * along + t.latAccel * 0.00045, -0.022, 0.022) * this.calm;

    if (this.fresh) {
      this.fresh = false;
      this.yaw.snap(yawTarget);
      this.look.snap(lookTarget);
      this.pitch.snap(slope * along);
      this.distance.snap(distanceTarget);
      this.side.snap(0);
      this.fov.snap(fovTarget);
      this.lift.snap(t.position.y);
      this.roll.snap(rollTarget);
      this.bump.snap(0);
      this.dip.snap(0);
      this.air.snap(airTarget);
      this.energy = 0;
      this.hint = t.s;
    }
    // Stiffer at speed so that the car does not outrun the camera in quick direction changes.
    const grip = t.drifting ? 5.2 : 6.2 + fast * 2.6;
    this.yaw.update(yawTarget, dt, grip);
    this.look.update(lookTarget, dt, grip * 0.82);
    this.pitch.update(pitchTarget, dt, t.grounded ? 5.5 : 2.6);
    this.distance.update(distanceTarget, dt, boost > 0 ? 6 : 3.6);
    this.side.update(sideTarget, dt);
    this.roll.update(rollTarget, dt);
    this.fov.update(fovTarget, dt, boost > 0 ? 6.5 : 2.8);
    // In the air the car rises and falls a little against the camera, but never by more than a hand's breadth on screen.
    this.lift.update(t.position.y, dt, t.grounded ? 34 : 13);
    const lag = this.lift.value - t.position.y;
    if (Math.abs(lag) > 0.45) this.lift.value = t.position.y + Math.sign(lag) * (0.45 + (Math.abs(lag) - 0.45) * 0.55);
    this.bump.update(0, dt);
    this.dip.update(0, dt);
    this.air.update(airTarget, dt, t.grounded ? 7 : 3.4);
    this.energy = Math.max(0, this.energy - dt * 1.9);

    const camera = this.camera;
    if (this.mode === 'hood') this.placeOnHood(t);
    else this.placeBehind(t, (base.height + extraHeight(t.spec.dims)) * c.height - fast * 0.16 - this.air.value * AIR_DROP);

    // Shake is rotational and tiny: road texture at speed, engine push, contact.
    const amount =
      c.shake *
      this.calm *
      (Math.pow(clamp(kmh / 270, 0, 1), 3) * 0.0019 +
        boost * 0.0022 +
        clamp(t.longAccel / 12, 0, 1) * 0.0008 +
        (t.surface === 'shoulder' ? 0.003 * clamp(kmh / 120, 0, 1) : 0) +
        this.energy * this.energy * 0.034);
    const w = this.time * 31;
    camera.rotateX(wander(w, 1) * amount + this.bump.value);
    camera.rotateY(wander(w * 0.93, 2) * amount * 0.8);
    camera.rotateZ(wander(w * 0.87, 3) * amount * 0.9 + this.roll.value);

    if (Math.abs(camera.fov - this.fov.value) > 0.005) {
      camera.fov = this.fov.value;
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld();
    path.toWorld(t.s + 60, 0, this.target);
    this.target.y += 1;
    this.target.project(camera);
    const visible = this.target.z < 1;
    this.focus.x += ((visible ? clamp(this.target.x * 0.5 + 0.5, 0.25, 0.75) : 0.5) - this.focus.x) * Math.min(1, dt * 5);
    this.focus.y += ((visible ? clamp(this.target.y * 0.5 + 0.5, 0.4, 0.66) : 0.52) - this.focus.y) * Math.min(1, dt * 5);
  }

  private placeBehind(t: VehicleTelemetry, height: number): void {
    const camera = this.camera;
    const sy = Math.sin(this.yaw.value);
    const cy = Math.cos(this.yaw.value);
    const sp = Math.sin(this.pitch.value);
    const cp = Math.cos(this.pitch.value);
    const back = this.distance.value + this.air.value * AIR_BACK;
    const shift = this.side.value;
    // Behind (+z in the rig), up, and sideways, rotated by the rig's yaw and pitch.
    const horizontal = back * cp + height * sp;
    const p = camera.position;
    p.x = t.position.x + sy * horizontal + cy * shift;
    p.z = t.position.z + cy * horizontal - sy * shift;
    p.y = this.lift.value + height * cp - back * sp + this.dip.value * 0.12;
    this.keepInside(p);

    const reach = 5.5 + smoothstep(60, 240, t.speed * 3.6) * 4.5;
    const ly = this.look.value;
    this.target.set(
      t.position.x - Math.sin(ly) * reach * cp,
      this.lift.value + 0.92 + 0.5 * extraHeight(t.spec.dims) - this.air.value * AIR_DROP * 0.9 + reach * sp,
      t.position.z - Math.cos(ly) * reach * cp,
    );
    camera.up.set(0, 1, 0);
    camera.lookAt(this.target);
  }

  private placeOnHood(t: VehicleTelemetry): void {
    const camera = this.camera;
    this.quaternion.copy(t.quaternion);
    this.offset.set(0, t.spec.dims.bonnet[0] + t.bodyHeave, -t.spec.dims.bonnet[1]).applyQuaternion(this.quaternion);
    camera.position.copy(t.position).add(this.offset);
    camera.quaternion.copy(this.quaternion);
    camera.rotateX(-0.055 + t.bodyPitch * 0.35);
    camera.rotateY(clamp(-t.slipAngle * 0.35, -0.2, 0.2));
  }

  /** The camera stays between the walls and above the road, so it can never cut through the hillside. */
  private keepInside(p: Vector3): void {
    const path = this.path;
    path.project(p.x, p.z, this.hint, this.coord);
    const { s, d } = this.coord;
    this.hint = s;
    const left = -(path.lookup(path.halfLeft, s) + path.def.shoulder - 0.45);
    const right = path.lookup(path.halfRight, s) + path.def.shoulder - 0.45;
    const inside = clamp(d, left, right);
    if (inside !== d) {
      const h = path.lookup(path.heading, s);
      p.x += Math.cos(h) * (inside - d);
      p.z -= Math.sin(h) * (inside - d);
    }
    const floor = path.surfaceY(s, inside) + 0.95;
    if (p.y < floor) p.y = floor;
  }
}

/** Yaw of a road-aligned attitude: 0 looks along -Z, positive turns left. */
export function headingOf(q: Quaternion): number {
  const x = 2 * (q.x * q.z + q.w * q.y);
  const z = 1 - 2 * (q.x * q.x + q.y * q.y);
  return Math.atan2(x, z);
}

export const degrees = MathUtils.radToDeg;
