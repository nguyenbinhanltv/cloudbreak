import { Vector3, Vector4 } from 'three';
import type { VehicleDims, VehicleSpec } from '../config/VehicleConfig';
import type { VehicleTelemetry } from '../core/types';
import type { RoadPath } from '../world/RoadPath';
import { FEATURE_FLAGS } from '../features/flags';
import { AMBER, GOLD, Pulse, approach, clamp, mix, smoothstep } from './fx-common';
import type { DebrisSystem } from './fx-debris';
import type { FlameSystem } from './fx-flames';
import { GLINTS, type GlintSystem } from './fx-glints';
import type { GroundDecals } from './fx-ground';
import { ANCHORS, TrailHistory, type LightTrails } from './fx-trails';
import { PUFFS, type ParticleSystem, type PuffKind } from './ParticleSystem';
import type { SkidMarks } from './SkidMarks';

/** What all cars paint with, plus the view of the current frame. */
export interface FxStage {
  readonly path: RoadPath;
  readonly puffs: ParticleSystem;
  readonly glints: GlintSystem;
  readonly flames: FlameSystem;
  readonly ground: GroundDecals;
  readonly trails: LightTrails;
  readonly skids: SkidMarks;
  readonly debris: DebrisSystem;
  readonly eye: Vector3;
  readonly forward: Vector3;
  /** quality.particles, never above what the pools can hold. */
  readonly amount: number;
  time: number;
}

/** Rear wheels are 2 and 3; even wheels are on the left. */
const REAR = 2;

const right = new Vector3();
const up = new Vector3();
const back = new Vector3();
const nozzle = new Vector3();
const spot = new Vector3();
const rnd = (a: number, b: number): number => a + (b - a) * Math.random();

/** Thrust of the third boost level that the flames below belong to, m/s². */
const THRUST = 11;

/** Metres that follow from the size of a car. */
function measure({ length, setback = 0, width, wheelbase, trackFront, trackRear, tyreFront, tyreRear }: VehicleDims) {
  return {
    halfWidth: width / 2 - 0.04,
    halfLength: length / 2 - 0.105,
    setback,
    halfTrack: (trackFront + trackRear) / 4,
    halfBase: wheelbase / 2,
    front: tyreFront / 2,
    rear: tyreRear / 2,
    /** Where the lamps and exhausts sit when the model does not say: right, up, back. */
    exhaust: [0.45, 0.35, setback + length / 2 + 0.025],
    taillight: [width / 2 - 0.25, 0.78, setback + length / 2 - 0.025],
  } as const;
}

const flameOf = (car: VehicleSpec): number => Math.sqrt(car.tuning.boost.levels[2].thrust / THRUST);

/** Length of the flame at boost level 0..3. */
function flameLength(boost: number): number {
  return boost < 1 ? 0.55 * boost : boost < 2 ? mix(0.55, 1.15, boost - 1) : mix(1.15, 1.9, boost - 2);
}

/** Turns the telemetry of one car into smoke, spray, flames, marks and light. */
export class VehicleEffects {
  /** Boost level as it is shown: 0..3, eased. */
  boost = 0;
  /** The flames as one lamp for the smoke around them. */
  readonly fire = new Vector4();

  private readonly before = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  private readonly last = new Vector3();
  private readonly velocity = new Vector3();
  private fresh = true;
  private readonly tyres: number[] = [];
  private readonly smokePulse = [new Pulse(), new Pulse(), new Pulse(), new Pulse()];
  private readonly sprayPulse = [new Pulse(), new Pulse(), new Pulse(), new Pulse()];
  private readonly dropPulse = [new Pulse(), new Pulse(), new Pulse(), new Pulse()];
  private readonly dustPulse = new Pulse();
  private readonly stonePulse = new Pulse();
  private readonly scrapePulse = new Pulse();
  private readonly emberPulse = new Pulse();
  private readonly history = new TrailHistory();
  private readonly lamps = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  private kickTime = 9;
  private brakeGlow = 0;
  private readonly seed = Math.random() * 10;
  // Road plane under the car.
  private slopeX = 0;
  private slopeZ = 0;
  private baseY = 0;
  private baseX = 0;
  private baseZ = 0;
  /** 0..1, how much of the full effect a car at this distance gets. */
  private detail = 1;
  private car: VehicleSpec;
  private size: ReturnType<typeof measure>;
  /** A stronger boost burns longer and wider. */
  private flame: number;

  constructor(private readonly fx: FxStage, car: VehicleSpec) {
    this.car = car;
    this.size = measure(car.dims);
    this.flame = flameOf(car);
    for (let i = 0; i < 4; i++) this.tyres.push(fx.skids.addTyre());
  }

  /** Forget the past: the next frame starts somewhere else. */
  cut(): void {
    this.fresh = true;
    this.history.clear();
    for (const tyre of this.tyres) this.fx.skids.lift(tyre);
  }

  reset(): void {
    this.cut();
    this.boost = 0;
    this.brakeGlow = 0;
    this.kickTime = 9;
    this.fire.set(0, 0, 0, 0);
  }

  update(dt: number, car: VehicleTelemetry, exhausts: readonly [Vector3, Vector3] | undefined, taillights: readonly [Vector3, Vector3] | undefined): void {
    const { fx } = this;
    if (car.spec !== this.car) {
      // Another car drives under this number since the last race.
      this.car = car.spec;
      this.size = measure(car.spec.dims);
      this.flame = flameOf(car.spec);
      this.cut();
    }
    const { size } = this;
    right.set(1, 0, 0).applyQuaternion(car.quaternion);
    up.set(0, 1, 0).applyQuaternion(car.quaternion);
    back.set(0, 0, 1).applyQuaternion(car.quaternion);

    // A jump further than the car can drive is a respawn or a camera cut.
    if (this.last.distanceTo(car.position) > car.speed * dt * 2.5 + 3) this.cut();
    if (this.fresh) {
      this.fresh = false;
      for (let i = 0; i < 4; i++) this.before[i].copy(car.wheels[i].position);
    }
    this.last.copy(car.position);
    this.velocity.copy(car.velocity);
    this.fitRoad(car);
    for (let i = 0; i < 2; i++) {
      const side = i ? 1 : -1;
      this.place(this.lamps[i], car, taillights?.[i], side, size.taillight);
      this.place(this.lamps[i + 2], car, exhausts?.[i], side, size.exhaust);
    }

    spot.subVectors(car.position, fx.eye);
    const dist = spot.length();
    const seen = dist < 230 && spot.dot(fx.forward) > -10;
    this.detail = mix(0.25, 1, 1 - smoothstep(28, 130, dist));

    const target = car.boostLevel;
    this.boost += (target - this.boost) * approach(target > this.boost ? 13 : 8, dt);
    if (this.boost < 0.02 && target === 0) this.boost = 0;
    this.kickTime += dt;
    this.brakeGlow += (car.brake - this.brakeGlow) * approach(12, dt);

    this.leaveMarks(car);
    this.history.record(this.lamps);
    if (seen) {
      if (dt > 0) {
        this.tyreClouds(dt, car, dist);
        if (car.scraping > 0.01) this.scrape(dt, car);
      }
      if (dist < 160) {
        fx.ground.shadow(car.position, car.s, right, back, size.halfWidth - 0.07, size.halfLength - 0.04, size.halfTrack, size.halfBase, car.position.y - this.baseY, size.setback);
      }
      this.lights(car, dist);
    }
    this.burn(dt, car, seen, dist);
    for (let i = 0; i < 4; i++) this.before[i].copy(car.wheels[i].position);
  }

  private place(out: Vector3, car: VehicleTelemetry, given: Vector3 | undefined, side: number, at: readonly [number, number, number]): void {
    if (given) out.copy(given);
    else out.copy(car.position).addScaledVector(right, side * at[0]).addScaledVector(up, at[1]).addScaledVector(back, at[2]);
  }

  /** Plane through the four contact points: cheap ground for every particle this car throws. */
  private fitRoad(car: VehicleTelemetry): void {
    const [a, b, c, d] = car.wheels;
    const rx = b.position.x - a.position.x + d.position.x - c.position.x;
    const ry = b.position.y - a.position.y + d.position.y - c.position.y;
    const rz = b.position.z - a.position.z + d.position.z - c.position.z;
    const bx = c.position.x - a.position.x + d.position.x - b.position.x;
    const by = c.position.y - a.position.y + d.position.y - b.position.y;
    const bz = c.position.z - a.position.z + d.position.z - b.position.z;
    const nx = by * rz - bz * ry;
    const ny = bz * rx - bx * rz;
    const nz = bx * ry - by * rx;
    this.slopeX = ny > 1e-4 ? clamp(-nx / ny, -0.6, 0.6) : 0;
    this.slopeZ = ny > 1e-4 ? clamp(-nz / ny, -0.6, 0.6) : 0;
    this.baseX = (a.position.x + b.position.x + c.position.x + d.position.x) / 4;
    this.baseY = (a.position.y + b.position.y + c.position.y + d.position.y) / 4;
    this.baseZ = (a.position.z + b.position.z + c.position.z + d.position.z) / 4;
  }

  private groundAt(x: number, z: number): number {
    return this.baseY + (x - this.baseX) * this.slopeX + (z - this.baseZ) * this.slopeZ;
  }

  /** Sets up `puffs.next`: position, share of the car's velocity, plus a push in the car's axes. */
  private aimPuff(x: number, y: number, z: number, share: number, side: number, lift: number, rear: number, age: number): void {
    const n = this.fx.puffs.next;
    const v = this.velocity;
    n.x = x;
    n.z = z;
    n.ground = this.groundAt(x, z);
    n.y = n.ground + y;
    n.vx = v.x * share + right.x * side + back.x * rear;
    n.vy = v.y * share + lift;
    n.vz = v.z * share + right.z * side + back.z * rear;
    n.slopeX = this.slopeX;
    n.slopeZ = this.slopeZ;
    n.age = age;
    n.scale = 1;
  }

  private aimGlint(x: number, y: number, z: number, vx: number, vy: number, vz: number, age: number): void {
    const n = this.fx.glints.next;
    n.x = x;
    n.y = y;
    n.z = z;
    n.vx = vx;
    n.vy = vy;
    n.vz = vz;
    n.ground = this.groundAt(x, z);
    n.slopeX = this.slopeX;
    n.slopeZ = this.slopeZ;
    n.age = age;
    n.life = 1;
    n.scale = 1;
  }

  // ---------------------------------------------------------------- tyres

  private snowUnder(car: VehicleTelemetry): number {
    const { path } = this.fx;
    return path.lookup(path.snow, car.s);
  }

  private leaveMarks(car: VehicleTelemetry): void {
    const snow = this.snowUnder(car);
    if (car.isPlayer) this.fx.skids.snow = smoothstep(0.1, 0.45, snow);
    for (let i = 0; i < 4; i++) {
      const w = car.wheels[i];
      if (!w.contact) {
        this.fx.skids.lift(this.tyres[i]);
        continue;
      }
      // Rubber needs a sliding tyre, snow keeps the track of a rolling one.
      const strength = Math.max(smoothstep(0.14, 0.85, w.slip) * smoothstep(1.5, 6, car.speed) * mix(1, 0.4, car.wetness), 0.62 * smoothstep(0.1, 0.5, snow) * smoothstep(0.5, 3, car.speed));
      this.fx.skids.track(this.tyres[i], w.position.x, w.position.z, car.s, strength, i < REAR ? this.size.front : this.size.rear);
    }
  }

  private tyreClouds(dt: number, car: VehicleTelemetry, dist: number): void {
    const { fx } = this;
    const speed = car.speed;
    const snow = smoothstep(0.08, 0.7, this.snowUnder(car));
    const wet = smoothstep(0.22, 0.62, car.wetness) * (1 - snow);
    const many = this.detail * fx.amount;
    const throttleSpin = 1.2 + speed * 0.055;

    for (let i = 0; i < 4; i++) {
      const w = car.wheels[i];
      if (!w.contact) continue;
      const side = i % 2 ? 1 : -1;
      const a = this.before[i];
      const b = w.position;
      const heat = smoothstep(0.13, 0.7, w.slip);

      // Rubber smoke. Rear tyres make nearly all of it.
      const front = i < REAR;
      const smoke = heat * (1 - wet) * (1 - snow) * (front ? 0.34 : 1);
      if (smoke > 0.02) {
        const pulse = this.smokePulse[i];
        pulse.start((24 + speed / 0.48) * (0.35 + 0.65 * smoke) * many, dt);
        for (let f = pulse.next(); f >= 0; f = pulse.next()) {
          this.aimPuff(
            mix(a.x, b.x, f) + back.x * 0.18 + rnd(-0.08, 0.08), rnd(0.08, 0.22), mix(a.z, b.z, f) + back.z * 0.18 + rnd(-0.08, 0.08),
            rnd(0.38, 0.56), side * (front ? rnd(1.2, 3) : rnd(0.1, 1.5)) - car.lateralSpeed * 0.06, rnd(0.3, front ? 0.9 : 1.5), throttleSpin * rnd(0.6, 1.5), (1 - f) * dt,
          );
          fx.puffs.next.size = rnd(0.18, 0.32);
          // Smoke of rivals stays low and thin enough to see them through it.
          fx.puffs.next.opacity = (car.isPlayer ? 0.62 : 0.42) * smoke;
          fx.puffs.next.scale = rnd(0.75, 1.25) * (car.isPlayer ? 1 : 0.62);
          fx.puffs.emit(PUFFS.smoke);
        }
      }

      const rolling = smoothstep(8, 48, speed);
      const plough = heat * smoothstep(4, 18, speed);

      // Snow: a low veil behind a rolling tyre, a great white wing beside a sliding one.
      const powder = snow * Math.max(rolling * (front ? 0.12 : 0.42), plough * (front ? 0.7 : 1.3));
      if (powder > 0.02) {
        const pulse = this.smokePulse[i];
        pulse.start((10 + speed * 1.15) * (0.3 + 0.7 * Math.min(1, powder)) * many, dt);
        for (let f = pulse.next(); f >= 0; f = pulse.next()) {
          this.aimPuff(
            mix(a.x, b.x, f) + back.x * 0.25 + rnd(-0.1, 0.1), rnd(0.05, 0.22), mix(a.z, b.z, f) + back.z * 0.25 + rnd(-0.1, 0.1),
            rnd(0.4, 0.68), side * rnd(0.1, 1 + 2.4 * plough) - car.lateralSpeed * 0.12 * plough, rnd(0.5, 1.3 + 1.7 * plough), throttleSpin * plough * rnd(0.2, 0.9), (1 - f) * dt,
          );
          fx.puffs.next.size = rnd(0.14, 0.3);
          fx.puffs.next.opacity = Math.min(0.8, 0.3 * powder + 0.42 * plough) * (car.isPlayer ? 0.9 : 0.8);
          fx.puffs.next.scale = rnd(0.7, 1.25) * mix(0.75, 1.15, plough);
          fx.puffs.emit(PUFFS.powder);
        }
      }

      // Water: every rolling tyre lifts some, a sliding one ploughs it up.
      const water = wet * Math.max(rolling * (i < REAR ? 0.35 : 0.8), plough * (i < REAR ? 0.6 : 1.25));
      if (water > 0.02) {
        const pulse = this.sprayPulse[i];
        pulse.start((8 + speed * 0.95) * (0.3 + 0.7 * Math.min(1, water)) * many, dt);
        for (let f = pulse.next(); f >= 0; f = pulse.next()) {
          this.aimPuff(
            mix(a.x, b.x, f) + back.x * 0.25, rnd(0.08, 0.3), mix(a.z, b.z, f) + back.z * 0.25,
            rnd(0.5, 0.72), side * rnd(0, 1.2 + 2.2 * plough) - car.lateralSpeed * 0.1 * plough, rnd(0.6, 1.6 + 1.6 * Math.min(1, water)), 0, (1 - f) * dt,
          );
          fx.puffs.next.size = rnd(0.16, 0.34);
          fx.puffs.next.opacity = Math.min(0.9, 0.46 * water + 0.36 * plough) * (car.isPlayer ? 0.85 : 1);
          fx.puffs.next.scale = rnd(0.7, 1.3);
          fx.puffs.emit(PUFFS.spray);
        }
        if (dist < 45) {
          const drops = this.dropPulse[i];
          drops.start((30 + speed * 1.6) * Math.min(1.3, water) * (1 + 1.3 * plough) * fx.amount * (1 - smoothstep(22, 45, dist)), dt);
          for (let f = drops.next(); f >= 0; f = drops.next()) {
            const share = rnd(0.42, 0.9);
            const out = side * rnd(-0.4, 1.4 + 2.6 * plough) - car.lateralSpeed * 0.16 * plough;
            this.aimGlint(
              mix(a.x, b.x, f) + back.x * 0.3 + right.x * rnd(-0.12, 0.12), mix(a.y, b.y, f) + rnd(0.05, 0.3), mix(a.z, b.z, f) + back.z * 0.3 + right.z * rnd(-0.12, 0.12),
              this.velocity.x * share + right.x * out, this.velocity.y * share + rnd(0.6, 3.6), this.velocity.z * share + right.z * out, (1 - f) * dt,
            );
            fx.glints.next.scale = rnd(0.5, 1.3);
            fx.glints.emit(GLINTS.drop);
          }
        }
      }
    }

    if (car.surface === 'shoulder' && speed > 4) this.kickUpDust(dt, car, many, dist);
  }

  private kickUpDust(dt: number, car: VehicleTelemetry, many: number, dist: number): void {
    const { fx } = this;
    const outside = car.d > 0 ? 1 : 0;
    const strength = smoothstep(4, 32, car.speed) * mix(1, 0.3, car.wetness);
    const pulse = this.dustPulse;
    pulse.start((10 + car.speed * 1.7) * many, dt);
    for (let f = pulse.next(); f >= 0; f = pulse.next()) {
      const i = Math.random() < 0.7 ? REAR + outside : outside;
      const a = this.before[i];
      const b = car.wheels[i].position;
      this.aimPuff(
        mix(a.x, b.x, f) + rnd(-0.15, 0.15), rnd(0.04, 0.16), mix(a.z, b.z, f) + rnd(-0.15, 0.15),
        rnd(0.22, 0.5), (outside ? 1 : -1) * rnd(-0.3, 1.8), rnd(0.3, 1.6), rnd(0.4, 2), (1 - f) * dt,
      );
      fx.puffs.next.size = rnd(0.16, 0.34);
      fx.puffs.next.opacity = 0.5 * strength;
      fx.puffs.next.scale = rnd(0.7, 1.3);
      fx.puffs.emit(PUFFS.dust);
    }
    if (dist > 60) return;
    this.stonePulse.start(car.speed * 0.42 * fx.amount, dt);
    for (let f = this.stonePulse.next(); f >= 0; f = this.stonePulse.next()) {
      const i = REAR + outside;
      const p = car.wheels[i].position;
      const share = rnd(0.25, 0.75);
      fx.debris.stone(
        mix(this.before[i].x, p.x, f), p.y + 0.06, mix(this.before[i].z, p.z, f),
        this.velocity.x * share + right.x * rnd(-1.8, 1.8), rnd(0.8, 3.8), this.velocity.z * share + right.z * rnd(-1.8, 1.8),
        rnd(0.008, 0.022), car.s,
      );
    }
  }

  // ---------------------------------------------------------------- contact

  /** Metal on concrete: a shower that starts at the flank and falls behind the car. */
  private scrape(dt: number, car: VehicleTelemetry): void {
    const { fx } = this;
    const { halfWidth } = this.size;
    // The body itself knows where it touches. Without that the nearer edge of the road has to do.
    const exact = FEATURE_FLAGS.F02_TYRES_DAMAGE && car.rubRight !== 0;
    const side = (exact ? car.rubRight : car.d) > 0 ? 1 : -1;
    const v = this.velocity;
    const force = clamp(car.scraping, 0, 1) * smoothstep(3, 14, car.speed);
    if (force < 0.02) return;
    this.scrapePulse.start((60 + 270 * force) * this.detail * fx.amount, dt);
    // The spot that touches wanders along the flank.
    const contact = exact ? -car.rubAhead + Math.sin(fx.time * 12.7 + this.seed) * 0.12 : Math.sin(fx.time * 5.3 + this.seed) * 0.9 + Math.sin(fx.time * 12.7) * 0.35;
    for (let f = this.scrapePulse.next(); f >= 0; f = this.scrapePulse.next()) {
      const age = (1 - f) * dt;
      const along = contact + (exact ? rnd(-0.15, 0.15) : rnd(-0.35, 0.35));
      const x = car.position.x + right.x * side * halfWidth + back.x * along - v.x * age;
      const z = car.position.z + right.z * side * halfWidth + back.z * along - v.z * age;
      const share = rnd(0.5, 1);
      const off = -side * rnd(0.1, 4.2) * Math.random();
      this.aimGlint(
        x, car.position.y + rnd(0.3, 0.62) + right.y * side * halfWidth, z,
        v.x * share + right.x * off, v.y * share + rnd(-0.6, 4.4), v.z * share + right.z * off, age,
      );
      fx.glints.next.scale = rnd(0.55, 1.15);
      fx.glints.emit(GLINTS.spark);
      if (Math.random() < 0.13) {
        this.aimPuff(x, rnd(0.3, 0.6), z, rnd(0.3, 0.6), -side * rnd(0, 0.8), rnd(0.1, 0.8), 0, age);
        fx.puffs.next.size = rnd(0.1, 0.2);
        fx.puffs.next.opacity = 0.34 * force;
        fx.puffs.emit(PUFFS.chalk);
      }
    }
    const flicker = 0.6 + 0.4 * Math.sin(fx.time * 61 + this.seed) * Math.sin(fx.time * 37);
    const light = 2.2 * force * flicker;
    fx.glints.glow(
      car.position.x + right.x * side * (halfWidth + 0.02) + back.x * contact, car.position.y + 0.46, car.position.z + right.z * side * (halfWidth + 0.02) + back.z * contact,
      0.3, light * GOLD[0], light * GOLD[1], light * GOLD[2],
    );
  }

  /** `nx, nz` points away from what was hit. */
  collide(point: Vector3, nx: number, nz: number, impact: number, barrier: boolean): void {
    const { fx } = this;
    const v = this.velocity;
    const hard = clamp(impact / 12, 0, 1);
    const sparks = Math.round(Math.min(90, 12 + 7 * impact) * this.detail * Math.min(1, fx.amount));
    for (let i = 0; i < sparks; i++) {
      const share = rnd(0.35, 1.02);
      const off = rnd(0, 1.5 + 5 * hard) * Math.random();
      const wide = 1 + 3.4 * hard;
      let vx = v.x * share + rnd(-wide, wide);
      let vz = v.z * share + rnd(-wide, wide);
      // Nothing flies into what was hit.
      const into = Math.min(0, vx * nx + vz * nz) * -1.4 + off;
      vx += nx * into;
      vz += nz * into;
      this.aimGlint(point.x + rnd(-0.12, 0.12), point.y + rnd(-0.2, 0.2), point.z + rnd(-0.12, 0.12), vx, rnd(-0.5, 2 + 4.5 * hard), vz, Math.random() * 0.02);
      fx.glints.next.scale = rnd(0.7, 1.7);
      fx.glints.next.life = 1.15;
      fx.glints.emit(GLINTS.spark);
    }
    const light = 3 + 9 * hard;
    fx.glints.glow(point.x + nx * 0.1, point.y, point.z + nz * 0.1, 0.45 + 0.5 * hard, light * GOLD[0], light * GOLD[1], light * GOLD[2]);
    if (!barrier) return;
    const dust = Math.round((2 + 9 * hard) * Math.min(1, fx.amount));
    for (let i = 0; i < dust; i++) {
      this.aimPuff(point.x, 0, point.z, rnd(0.25, 0.65), 0, rnd(0.2, 1.4), 0, 0);
      const n = fx.puffs.next;
      n.y = point.y + rnd(-0.25, 0.2);
      n.vx += nx * rnd(0.2, 1.8) + rnd(-0.6, 0.6);
      n.vz += nz * rnd(0.2, 1.8) + rnd(-0.6, 0.6);
      n.size = rnd(0.14, 0.3);
      n.opacity = 0.3 + 0.3 * hard;
      fx.puffs.emit(PUFFS.chalk);
    }
  }

  land(car: VehicleTelemetry, impact: number): void {
    const { fx } = this;
    const force = clamp(impact / 8, 0.15, 1);
    const kind: PuffKind = this.snowUnder(car) > 0.2 ? PUFFS.powder : car.wetness > 0.4 ? PUFFS.spray : PUFFS.dust;
    const count = Math.round((4 + 9 * force) * Math.min(1.2, fx.amount) * this.detail);
    for (let i = 0; i < 4; i++) {
      const p = car.wheels[i].position;
      const side = i % 2 ? 1 : -1;
      for (let k = 0; k < count; k++) {
        const angle = Math.random() * Math.PI * 2;
        const push = rnd(0.8, 3.4) * (0.5 + 0.5 * force);
        this.aimPuff(p.x, rnd(0.05, 0.15), p.z, rnd(0.45, 0.7), side * rnd(0, 1.6) + Math.cos(angle) * push, rnd(0.2, 1.2), Math.sin(angle) * push, Math.random() * 0.02);
        fx.puffs.next.size = rnd(0.18, 0.36);
        fx.puffs.next.opacity = 0.32 + 0.3 * force;
        fx.puffs.next.scale = rnd(0.8, 1.3);
        fx.puffs.emit(kind);
      }
    }
    // The floor touches down on hard landings.
    const sparks = impact > 4 ? Math.round(26 * force * Math.min(1, fx.amount) * this.detail) : 0;
    for (let i = 0; i < sparks; i++) {
      const across = rnd(-0.6, 0.6);
      const share = rnd(0.5, 0.95);
      this.aimGlint(
        car.position.x + right.x * across + back.x * rnd(0.6, 1.9), car.position.y + 0.07, car.position.z + right.z * across + back.z * rnd(0.6, 1.9),
        this.velocity.x * share + right.x * rnd(-1.6, 1.6), rnd(0.3, 2.4), this.velocity.z * share + right.z * rnd(-1.6, 1.6), Math.random() * 0.03,
      );
      fx.glints.next.scale = rnd(0.6, 1.2);
      fx.glints.emit(GLINTS.spark);
    }
  }

  /** Boost lights up or climbs a level: the flame jumps and spits embers. */
  kick(level: number): void {
    this.kickTime = 0;
    const { fx } = this;
    const count = Math.round((5 + 5 * level) * this.detail * Math.min(1, fx.amount));
    for (let e = 2; e < 4; e++) {
      const p = this.lamps[e];
      for (let i = 0; i < count; i++) this.ember(p, 1, rnd(1.5, 7), Math.random() * 0.02);
    }
  }

  private ember(p: Vector3, scale: number, push: number, age: number): void {
    const v = this.velocity;
    const share = rnd(0.84, 0.97);
    this.aimGlint(
      p.x, p.y, p.z,
      v.x * share + back.x * push + right.x * rnd(-1.1, 1.1), v.y * share + rnd(-0.5, 1.5), v.z * share + back.z * push + right.z * rnd(-1.1, 1.1), age,
    );
    this.fx.glints.next.scale = rnd(0.5, 1.1) * scale;
    this.fx.glints.emit(GLINTS.ember);
  }

  // ---------------------------------------------------------------- light

  private burn(dt: number, car: VehicleTelemetry, seen: boolean, dist: number): void {
    const { fx } = this;
    this.fire.w = 0;
    if (this.boost < 0.03 || !seen) return;
    const b = this.boost;
    const t = fx.time;
    // A short overshoot when it lights, then a nervous flicker.
    const jump = Math.exp(-this.kickTime * 9) * Math.min(1, this.kickTime * 60);
    const length = this.flame * flameLength(b) * (1 + 0.42 * jump);
    const radius = this.flame * (0.07 + 0.024 * b) * (1 + 0.16 * jump);
    const power = (0.72 + 0.17 * b) * Math.min(1, b * 1.6) * (1 + 0.6 * jump);
    for (let i = 2; i < 4; i++) {
      const seed = this.seed + i * 3.1;
      const flicker = 1 + 0.07 * Math.sin(t * 83 + seed) + 0.05 * Math.sin(t * 131 + seed * 2);
      nozzle.copy(this.lamps[i]);
      fx.flames.add(nozzle, back, length * flicker, radius, power * (1.5 - 0.5 * flicker), 0.23 + 0.055 * b, seed, 0.85);
      const light = 0.3 * power;
      fx.glints.glow(nozzle.x + back.x * 0.12, nozzle.y + back.y * 0.12, nozzle.z + back.z * 0.12, 0.24 + 0.06 * b, light * AMBER[0], light * AMBER[1], light * AMBER[2]);
    }
    const flicker = 1 + 0.09 * Math.sin(t * 61 + this.seed) + 0.06 * Math.sin(t * 97);
    spot.addVectors(this.lamps[2], this.lamps[3]).multiplyScalar(0.5);
    const spacing = this.lamps[2].distanceTo(this.lamps[3]) / 2;
    const strength = power * (0.75 + 0.55 * b) * flicker;
    const height = spot.y - this.groundAt(spot.x, spot.z);
    if (dist < 130 && height < 2.5) fx.ground.light(spot, car.s, right, back, fx.eye, strength, length, spacing, car.wetness, height);

    const third = smoothstep(2.1, 3, b);
    if (third > 0.01) {
      const light = 0.045 * third * flicker;
      fx.glints.glow(spot.x + back.x * 0.7, spot.y + back.y * 0.7, spot.z + back.z * 0.7, 1.15, light * AMBER[0], light * AMBER[1], light * AMBER[2]);
      this.emberPulse.start(26 * third * this.detail * fx.amount, dt);
      for (let f = this.emberPulse.next(); f >= 0; f = this.emberPulse.next()) this.ember(this.lamps[Math.random() < 0.5 ? 2 : 3], 0.8, rnd(3, 9), (1 - f) * dt);
    }
    this.fire.set(spot.x + back.x * length * 0.4, spot.y, spot.z + back.z * length * 0.4, strength * 0.42);
  }

  private lights(car: VehicleTelemetry, dist: number): void {
    const { trails } = this.fx;
    if (dist > 150) return;
    const fast = smoothstep(40, 66, car.speed);
    const braking = this.brakeGlow * smoothstep(8, 26, car.speed);
    // Right in front of the chase camera a trail reads as a laser beam, so the player's own car only hints at it.
    const red = (0.5 * fast + 1.15 * braking) * (car.isPlayer ? 0.16 : 1);
    if (red > 0.02) {
      const length = (car.isPlayer ? 1.3 : 4) * (0.45 * fast + 0.75 * braking) * mix(0.7, 1.3, car.speed / 75);
      for (let a = 0; a < 2; a++) trails.add(this.history, a, length + 0.4, 0.04, red, red * 0.045, red * 0.02);
    }
    const second = smoothstep(1.15, 2, this.boost);
    if (second > 0.01) {
      const third = smoothstep(2.1, 3, this.boost);
      const length = (mix(4.6, 9, third) * second) * (car.isPlayer ? 0.8 : 1.15);
      const light = mix(0.8, 1.5, third) * second;
      const warm = mix(AMBER[1], 0.5, third);
      for (let a = 2; a < ANCHORS; a++) trails.add(this.history, a, length, mix(0.045, 0.07, third), light, light * warm, light * 0.09);
    }
  }
}
