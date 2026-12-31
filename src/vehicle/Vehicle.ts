import { Euler, Quaternion, Vector3 } from 'three';
import type { VehicleSpec } from '../config/VehicleConfig';
import type { DriverInput, EventSink, RewardKind, VehicleId, VehicleTelemetry, WheelTelemetry } from '../core/types';
import type { RoadPath } from '../world/RoadPath';
import { DriftSystem } from './DriftSystem';
import { CornerJudge, NitroSystem } from './NitroSystem';
import { Suspension } from './Suspension';
import { VehiclePhysics } from './VehiclePhysics';

/** Slots of the state that is blended between two physics steps. Wheels follow from WHEEL on, WHEEL_SIZE each. */
const X = 0, Y = 1, Z = 2, YAW = 3, PITCH = 4, ROLL = 5, VX = 6, VY = 7, VZ = 8, S = 9, D = 10;
const SPEED = 11, FORWARD = 12, LATERAL = 13, SLIP = 14, YAW_RATE = 15, STEER = 16, LONG = 17, LAT = 18;
const THROTTLE = 19, BRAKE = 20, RPM = 21, ENERGY = 22, BODY_ROLL = 23, BODY_PITCH = 24, BODY_HEAVE = 25;
const AERO = 26, SCRAPING = 27, WETNESS = 28;
const WHEEL = 29, WHEEL_SIZE = 6;
const SLOTS = WHEEL + 4 * WHEEL_SIZE;

const euler = new Euler(0, 0, 0, 'YXZ');

type Writable<T> = { -readonly [K in keyof T]: T[K] };

/** One car, driven by the player or by an AI: the same physics for everybody. */
export class Vehicle {
  readonly id: VehicleId;
  readonly isPlayer: boolean;
  readonly spec: VehicleSpec;
  /** What the rest of the game sees, blended for the current frame by interpolate(). */
  readonly telemetry: VehicleTelemetry;
  /** State of the latest physics step, for AI, collisions and race rules. */
  readonly physics: VehiclePhysics;
  readonly drift: DriftSystem;
  readonly nitro: NitroSystem;
  readonly suspension: Suspension;

  private readonly events: EventSink;
  private readonly wetnessAt: (s: number, d: number) => number;
  private readonly judge: CornerJudge;
  private readonly before = new Float64Array(SLOTS);
  private readonly now = new Float64Array(SLOTS);
  private wetness = 0;
  private aero = 0;
  private clock = 0;
  private lastHit = -1;
  private lastHitSpeed = 0;
  /** Time of the last reported contact with each other car. */
  private readonly contactTimes = new Map<VehicleId, number>();
  private flying = false;
  private flightTime = 0;
  private flightDistance = 0;
  private flightTouched = false;

  constructor(o: {
    id: VehicleId;
    isPlayer: boolean;
    spec: VehicleSpec;
    path: RoadPath;
    events: EventSink;
    /** 0..1 water on the road. Without it the road is dry. */
    wetnessAt?: (s: number, d: number) => number;
  }) {
    this.id = o.id;
    this.isPlayer = o.isPlayer;
    this.spec = o.spec;
    this.events = o.events;
    this.wetnessAt = o.wetnessAt ?? (() => 0);
    this.physics = new VehiclePhysics(o.path, o.spec.tuning, o.spec.dims);
    this.drift = new DriftSystem(o.spec.tuning.drift);
    this.nitro = new NitroSystem(o.spec.tuning);
    this.suspension = new Suspension(o.spec.tuning.body);
    this.judge = new CornerJudge(o.path);
    const wheel = (): WheelTelemetry => ({ position: new Vector3(), spin: 0, suspension: 0, slip: 0, contact: true });
    this.telemetry = {
      spec: o.spec, id: o.id, isPlayer: o.isPlayer, position: new Vector3(), quaternion: new Quaternion(), velocity: new Vector3(),
      s: 0, d: 0, speed: 0, forwardSpeed: 0, lateralSpeed: 0, slipAngle: 0, yawRate: 0, steerAngle: 0, longAccel: 0, latAccel: 0,
      throttle: 0, brake: 0, rpm: 0, gear: 0, grounded: true, airTime: 0, drifting: false, driftDistance: 0, energy: 0, boostLevel: 0,
      bodyRoll: 0, bodyPitch: 0, bodyHeave: 0, aero: 0, scraping: 0, rubAhead: 0, rubRight: 0, surface: 'asphalt', wetness: 0,
      wheels: [wheel(), wheel(), wheel(), wheel()],
    };
    this.reset(0, 0);
  }

  /** Grid placement and respawn: on the road, along the road, at rest or rolling. Boost energy is kept. */
  reset(s: number, d: number, speed = 0): void {
    this.physics.reset(s, d, speed);
    this.drift.reset();
    this.nitro.stop();
    this.suspension.reset();
    this.judge.reset();
    this.wetness = this.wetnessAt(this.physics.s, this.physics.d);
    this.aero = 0;
    this.flying = false;
    this.lastHit = -1;
    this.contactTimes.clear();
    this.capture(this.before);
    this.interpolate(1);
  }

  setEnergy(value: number): void {
    this.nitro.energy = 0;
    this.nitro.add(value);
  }

  addEnergy(value: number): void {
    this.nitro.add(value);
  }

  step(dt: number, input: DriverInput): void {
    const { physics: car, drift, nitro, events, id } = this;
    this.capture(this.before);
    this.clock += dt;
    this.wetness += (this.wetnessAt(car.s, car.d) - this.wetness) * (1 - Math.exp(-dt / 0.35));

    nitro.step(dt, input.nitro && input.brake < 0.4);
    nitro.add(drift.step(dt, input, car, nitro.level > 0 ? 0.4 : 1));
    car.bump = 0;
    car.step(dt, input, drift, nitro, this.wetness);
    this.suspension.step(dt, car);

    const wing = nitro.level > 0 ? 0.1 : car.brake > 0.1 && car.speed > 15 ? 1 : 0.35 * Math.min(1, Math.max(0, (car.speed - 22) / 20));
    this.aero += (wing - this.aero) * (1 - Math.exp(-dt / 0.14));

    if (drift.ended) {
      const { distance, duration, maxAngle, energy, clean } = drift.last;
      events.emit('drift:end', { vehicle: id, distance, duration, maxAngle, energy, clean });
      if (energy > 2) this.reward('drift', energy, distance, false);
      if (clean) this.reward('cleanExit', 10, car.speed * 3.6);
    }
    if (drift.started) events.emit('drift:start', { vehicle: id });
    if (nitro.level !== nitro.previous) {
      if (nitro.level === 0) events.emit('boost:end', { vehicle: id });
      else events.emit(nitro.previous === 0 ? 'boost:start' : 'boost:level', { vehicle: id, level: nitro.level });
    }
    if (car.gearbox.shifted !== 0) events.emit('gear', { vehicle: id, gear: car.gearbox.gear, up: car.gearbox.shifted > 0 });
    const bend = this.judge.step(dt, car, drift.active);
    if (bend > 0) this.reward('cleanLine', bend, this.judge.meanSpeed * 3.6);
    this.announceHit();
    this.announceFlight();
  }

  /** Blends the last two physics steps: 0 = previous, 1 = latest. */
  interpolate(alpha: number): void {
    const { physics: car, before, now } = this;
    this.capture(now);
    for (let i = 0; i < SLOTS; i++) now[i] = before[i] + (now[i] - before[i]) * alpha;
    const t = this.telemetry as Writable<VehicleTelemetry>;
    t.position.set(now[X], now[Y], now[Z]);
    t.quaternion.setFromEuler(euler.set(now[PITCH], now[YAW], now[ROLL]));
    t.velocity.set(now[VX], now[VY], now[VZ]);
    t.s = now[S];
    t.d = now[D];
    t.speed = now[SPEED];
    t.forwardSpeed = now[FORWARD];
    t.lateralSpeed = now[LATERAL];
    t.slipAngle = now[SLIP];
    t.yawRate = now[YAW_RATE];
    t.steerAngle = now[STEER];
    t.longAccel = now[LONG];
    t.latAccel = now[LAT];
    t.throttle = now[THROTTLE];
    t.brake = now[BRAKE];
    t.rpm = now[RPM];
    t.energy = now[ENERGY];
    t.bodyRoll = now[BODY_ROLL];
    t.bodyPitch = now[BODY_PITCH];
    t.bodyHeave = now[BODY_HEAVE];
    t.aero = now[AERO];
    t.scraping = now[SCRAPING];
    t.wetness = now[WETNESS];
    t.gear = car.gearbox.gear;
    t.grounded = car.wheelsDown > 0;
    t.airTime = car.wheelsDown > 0 ? 0 : car.airTime;
    t.drifting = this.drift.active;
    t.driftDistance = this.drift.distance;
    t.boostLevel = this.nitro.level;
    t.surface = car.surface;
    t.rubAhead = car.rubAhead;
    t.rubRight = car.rubRight;
    for (let i = 0, o = WHEEL; i < 4; i++, o += WHEEL_SIZE) {
      const w = t.wheels[i];
      w.position.set(now[o], now[o + 1], now[o + 2]);
      w.spin = now[o + 3];
      w.suspension = now[o + 4];
      w.slip = now[o + 5];
      w.contact = car.touches(i);
    }
  }

  /** Used by resolveVehicleCollisions(): true when this contact has not just been reported. */
  reportsContact(other: VehicleId): boolean {
    const last = this.contactTimes.get(other);
    this.contactTimes.set(other, this.clock);
    return last === undefined || this.clock - last > 0.3;
  }

  private reward(kind: RewardKind, energy: number, value: number, grant = true): void {
    if (grant) this.nitro.add(energy);
    this.events.emit('reward', { vehicle: this.id, kind, energy, value });
  }

  private announceHit(): void {
    const car = this.physics;
    if (car.impact < 1.5) return;
    if (this.clock - this.lastHit < 0.25 && car.impact < this.lastHitSpeed * 1.6) return;
    this.lastHit = this.clock;
    this.lastHitSpeed = car.impact;
    this.events.emit('collision', {
      vehicle: this.id, other: null, kind: 'barrier', impact: car.impact,
      point: new Vector3(car.impactX, car.y + 0.45, car.impactZ), normal: new Vector3(car.impactNx, 0, car.impactNz),
    });
  }

  /** Hops too short to notice are not jumps. */
  private announceFlight(): void {
    const { physics: car, events, id } = this;
    if (car.wheelsDown === 0) {
      this.flightTime = car.airTime;
      this.flightDistance = car.airDistance;
      if (!this.flying && car.airTime > 0.14) {
        this.flying = true;
        // A hop that a barrier caused is not a jump.
        this.flightTouched = this.clock - this.lastHit < 0.5;
        events.emit('jump', { vehicle: id });
      }
      if (car.scraping > 0) this.flightTouched = true;
    } else if (this.flying) {
      this.flying = false;
      const clean = !this.flightTouched && Math.abs(car.slip) < 0.16 && Math.abs(car.roadAngle) < 0.26;
      events.emit('land', { vehicle: id, airTime: this.flightTime, distance: this.flightDistance, impact: car.touchdown, clean });
      if (clean && this.flightTime > 0.35) this.reward('landing', Math.min(20, 5 + 7 * this.flightTime), this.flightTime);
    }
  }

  private capture(a: Float64Array): void {
    const { physics: car, suspension } = this;
    a[X] = car.x;
    a[Y] = car.y;
    a[Z] = car.z;
    a[YAW] = car.yaw;
    a[PITCH] = Math.atan(car.slopeF);
    a[ROLL] = Math.atan(car.slopeR * Math.cos(a[PITCH]));
    a[VX] = car.vx;
    a[VY] = car.vy;
    a[VZ] = car.vz;
    a[S] = car.s;
    a[D] = car.d;
    a[SPEED] = car.speed;
    a[FORWARD] = car.forwardSpeed;
    a[LATERAL] = car.lateralSpeed;
    a[SLIP] = car.slip;
    a[YAW_RATE] = car.yawRate;
    a[STEER] = car.wheelAngle;
    a[LONG] = car.longAccel;
    a[LAT] = car.latAccel;
    a[THROTTLE] = car.throttle;
    a[BRAKE] = car.brake;
    a[RPM] = car.gearbox.rpm;
    a[ENERGY] = this.nitro.energy;
    a[BODY_ROLL] = suspension.roll;
    a[BODY_PITCH] = suspension.pitch;
    a[BODY_HEAVE] = suspension.heave;
    a[AERO] = this.aero;
    a[SCRAPING] = car.scraping;
    a[WETNESS] = this.wetness;
    for (let i = 0, o = WHEEL; i < 4; i++, o += WHEEL_SIZE) {
      a[o] = car.wheelX[i];
      a[o + 1] = car.wheelY[i];
      a[o + 2] = car.wheelZ[i];
      a[o + 3] = car.wheelSpin[i];
      a[o + 4] = suspension.travel[i];
      a[o + 5] = car.wheelSlip[i];
    }
  }
}

/** Squared yaw radius of gyration for car-to-car hits, m². Larger than the real one: rubbing doors must not spin anybody. */
const CONTACT_K2 = 4;
const CONTACT_FRICTION = 0.06;

interface Overlap {
  depth: number;
  /** From the first car to the second. */
  nx: number;
  nz: number;
  /** Contact point. */
  x: number;
  z: number;
}
const overlap: Overlap = { depth: 0, nx: 0, nz: 0, x: 0, z: 0 };

/** Separates touching cars and trades momentum between them. Call once after all cars have made their step. */
export function resolveVehicleCollisions(cars: readonly Vehicle[], events: EventSink): void {
  // Positions first: a car against a barrier cannot give way, so the other one takes over what is left.
  for (let pass = 0; pass < 4; pass++) {
    let touching = false;
    for (let i = 0; i < cars.length; i++) {
      for (let j = i + 1; j < cars.length; j++) {
        const a = cars[i].physics;
        const b = cars[j].physics;
        if (!findOverlap(a, b)) continue;
        touching = true;
        if (pass === 0) exchange(cars[i], cars[j], events);
        // The lighter one gives way more.
        const { mass } = cars[i].spec;
        const back = (overlap.depth * cars[j].spec.mass) / (mass + cars[j].spec.mass);
        const on = overlap.depth - back;
        a.x -= overlap.nx * back;
        a.z -= overlap.nz * back;
        b.x += overlap.nx * on;
        b.z += overlap.nz * on;
        a.resync();
        b.resync();
      }
    }
    if (!touching) return;
  }
}

/** Do two cars stand in the same place? */
export const overlaps = (a: VehiclePhysics, b: VehiclePhysics): boolean => findOverlap(a, b);

/** Separating axis test between two outlines. */
function findOverlap(a: VehiclePhysics, b: VehiclePhysics): boolean {
  const aSin = Math.sin(a.yaw) * a.setback;
  const aCos = Math.cos(a.yaw) * a.setback;
  const bSin = Math.sin(b.yaw) * b.setback;
  const bCos = Math.cos(b.yaw) * b.setback;
  const dx = b.x + bSin - a.x - aSin;
  const dz = b.z + bCos - a.z - aCos;
  const reach = a.halfLength + a.halfWidth + b.halfLength + b.halfWidth;
  if (dx * dx + dz * dz > reach * reach || Math.abs(a.y - b.y) > 1.05) return false;
  const relative = b.yaw - a.yaw;
  const c = Math.abs(Math.cos(relative));
  const n = Math.abs(Math.sin(relative));
  overlap.depth = Infinity;
  for (let k = 0; k < 4; k++) {
    const own = k < 2 ? a : b;
    const other = k < 2 ? b : a;
    const forward = k % 2 === 0;
    const ax = forward ? -Math.sin(own.yaw) : Math.cos(own.yaw);
    const az = forward ? -Math.cos(own.yaw) : -Math.sin(own.yaw);
    const radius = forward
      ? own.halfLength + other.halfLength * c + other.halfWidth * n
      : own.halfWidth + other.halfWidth * c + other.halfLength * n;
    const along = dx * ax + dz * az;
    const depth = radius - Math.abs(along);
    if (depth <= 0) return false;
    if (depth < overlap.depth) {
      const sign = along < 0 ? -1 : 1;
      overlap.depth = depth;
      overlap.nx = ax * sign;
      overlap.nz = az * sign;
    }
  }
  // Contact point: mean of the corners of either car that lie inside the other.
  let x = 0;
  let z = 0;
  let hits = 0;
  for (let k = 0; k < 8; k++) {
    const own = k < 4 ? a : b;
    const other = k < 4 ? b : a;
    const f = (k & 1 ? own.halfLength : -own.halfLength) - own.setback;
    const r = k & 2 ? own.halfWidth : -own.halfWidth;
    const px = own.x - Math.sin(own.yaw) * f + Math.cos(own.yaw) * r;
    const pz = own.z - Math.cos(own.yaw) * f - Math.sin(own.yaw) * r;
    const qx = px - other.x - (k < 4 ? bSin : aSin);
    const qz = pz - other.z - (k < 4 ? bCos : aCos);
    if (Math.abs(-qx * Math.sin(other.yaw) - qz * Math.cos(other.yaw)) > other.halfLength + 0.02) continue;
    if (Math.abs(qx * Math.cos(other.yaw) - qz * Math.sin(other.yaw)) > other.halfWidth + 0.02) continue;
    x += px;
    z += pz;
    hits++;
  }
  overlap.x = hits > 0 ? x / hits : (a.x + b.x) / 2;
  overlap.z = hits > 0 ? z / hits : (a.z + b.z) / 2;
  return true;
}

/** Impulse between two cars at the contact point in `overlap`: a heavy one hardly notices a light one. */
function exchange(first: Vehicle, second: Vehicle, events: EventSink): void {
  const a = first.physics;
  const b = second.physics;
  const { nx, nz, x, z } = overlap;
  const leverA = (z - a.z) * nx - (x - a.x) * nz;
  const leverB = (z - b.z) * nx - (x - b.x) * nz;
  const closing = -((b.vx - a.vx) * nx + (b.vz - a.vz) * nz + b.yawRate * leverB - a.yawRate * leverA);
  if (closing <= 0) return;
  /** How easily each one is moved. */
  const easeA = 1 / first.spec.mass;
  const easeB = 1 / second.spec.mass;
  const push = ((closing > 2 ? 1.1 : 1) * closing) / (easeA + easeB + (leverA * leverA * easeA + leverB * leverB * easeB) / CONTACT_K2);
  a.vx -= nx * push * easeA;
  a.vz -= nz * push * easeA;
  b.vx += nx * push * easeB;
  b.vz += nz * push * easeB;
  a.yawRate = bounded(a.yawRate, (-leverA * push * easeA) / CONTACT_K2, first.spec.tuning.collision.maxSpin * 0.6);
  b.yawRate = bounded(b.yawRate, (leverB * push * easeB) / CONTACT_K2, second.spec.tuning.collision.maxSpin * 0.6);
  const slide = (b.vx - a.vx) * -nz + (b.vz - a.vz) * nx;
  const rub = Math.max(-CONTACT_FRICTION * push, Math.min(CONTACT_FRICTION * push, slide / (easeA + easeB)));
  a.vx -= nz * rub * easeA;
  a.vz += nx * rub * easeA;
  b.vx += nz * rub * easeB;
  b.vz -= nx * rub * easeB;
  a.bump = Math.max(a.bump, closing);
  b.bump = Math.max(b.bump, closing);
  if (closing < 0.8) return;
  // One event per contact, told from the player's side when the player is involved.
  const [who, other] = second.isPlayer ? [second, first] : [first, second];
  if (!who.reportsContact(other.id)) return;
  const sign = who === first ? -1 : 1;
  events.emit('collision', {
    vehicle: who.id, other: other.id, kind: 'vehicle', impact: closing,
    point: new Vector3(x, (a.y + b.y) / 2 + 0.5, z), normal: new Vector3(nx * sign, 0, nz * sign),
  });
}

/** Adds a change of yaw rate without letting it build up beyond a limit. */
function bounded(rate: number, change: number, limit: number): number {
  return Math.max(Math.min(rate, -limit), Math.min(Math.max(rate, limit), rate + change));
}
