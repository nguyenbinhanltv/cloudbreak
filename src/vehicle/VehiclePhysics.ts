import { airDrag, GRAVITY, roadPull, tyreGrip, type VehicleDims, type VehicleTuning } from '../config/VehicleConfig';
import type { DriverInput, SurfaceKind } from '../core/types';
import { rampProfile, type RoadCoord, type RoadPath } from '../world/RoadPath';
import type { DriftSystem } from './DriftSystem';
import type { NitroSystem } from './NitroSystem';

/** Wheels count as touching up to this gap; the suspension fills it. */
const CONTACT_GAP = 0.045;
/** The outline stops this far from the ends of the path. */
const END_MARGIN = 5;
/** How far the body may be below the flank of a ramp before the ramp is a wall. Leaves room to squeeze past it. */
const CLEARANCE = 0.3;
/** Ramp sides steeper than this cannot be climbed. */
const CLIMB_SLOPE = 0.42;
/** The underbody rests on whatever would tip the car over further than this slope. */
const MAX_TILT = 0.24;
/** Slower than this into a wall, m/s, is a touch: nothing bounces and nothing breaks. */
const GRAZE = 2;
/** Faster than this into a wall, m/s, and the engine takes a moment to pull again. */
const HARD = 5;
/** A wall slows whoever leans on it in a bend to this share of the speed the tyres could hold there, at this rate, 1/s. */
const LEAN_SHARE = 0.65;
const LEAN_DRAG = 10;
/** Squared radii of gyration: yaw, pitch, roll, m². */
const YAW_K2 = 2.1;
const PITCH_K2 = 1.7;
const ROLL_K2 = 0.45;

/** Outline of the body in units of half length and half width: four corners, then the doors for convex walls. */
const OUTLINE_F = [1, 1, -1, -1, 0, 0];
const OUTLINE_R = [-1, 1, -1, 1, -1, 1];

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
/** Share of the way covered in `dt` by a first-order lag. */
const lag = (dt: number, tau: number): number => 1 - Math.exp(-dt / tau);
const wrapAngle = (a: number): number => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

/** Seven-speed automatic. Only shapes the thrust during shifts and feeds the rev counter and the engine sound. */
class Gearbox {
  gear = 0;
  /** 0..1 between idle and red line. */
  rpm = 0;
  /** +1 / -1 in the step in which a shift starts. */
  shifted = 0;
  private timer = 0;
  private dip = 1;

  constructor(private readonly t: VehicleTuning['engine']) {}

  reset(speed: number): void {
    this.gear = speed > 0.3 ? 1 : 0;
    while (this.gear > 0 && this.gear < this.t.gears.length && speed > this.t.gears[this.gear - 1] * 0.95) this.gear++;
    this.timer = 0;
    this.shifted = 0;
    this.rpm = this.target(speed, 0, false);
  }

  /** Returns the share of thrust that reaches the wheels. */
  step(dt: number, speed: number, throttle: number, freewheeling: boolean, held = false): number {
    const { gears, shiftTime, shiftThrust } = this.t;
    this.shifted = 0;
    this.timer = Math.max(0, this.timer - dt);
    if (speed < -0.5) this.gear = -1;
    else if (Math.abs(speed) < 0.4 && throttle < 0.05) this.gear = 0;
    else if (this.gear < 1) this.gear = 1;
    else if (this.timer === 0 && !freewheeling) {
      if (this.gear < gears.length && speed > gears[this.gear - 1] * 0.97) {
        this.gear++;
        this.shifted = 1;
        this.timer = shiftTime;
        this.dip = shiftThrust;
      } else if (this.gear > 1 && speed < gears[this.gear - 2] * (throttle > 0.5 ? 0.86 : 0.74)) {
        this.gear--;
        this.shifted = -1;
        this.timer = shiftTime * 0.5;
        this.dip = 1;
      }
    }
    this.rpm += (this.target(speed, throttle, freewheeling, held) - this.rpm) * lag(dt, this.timer > 0 ? 0.05 : 0.035);
    return this.timer > 0 ? this.dip : 1;
  }

  private target(speed: number, throttle: number, freewheeling: boolean, held = false): number {
    const v = Math.abs(speed);
    const top = this.gear > 0 ? this.t.gears[this.gear - 1] : this.t.reverseSpeed * 1.2;
    // 900 rpm idle, 8000 rpm red line; the clutch slips off the line and free wheels rev up.
    let f = (Math.max(v / top, 0.1125) - 0.1125) / 0.8875;
    if (this.gear <= 1) f = Math.max(f, throttle * (held ? 0.8 : 0.42) * (1 - v / top));
    if (freewheeling) f += throttle * 0.16;
    return clamp(f, 0, 1);
  }
}

/**
 * Motion of one car: velocity and yaw in the plane, a rigid chassis plane resting on four wheels in height, and the
 * solid edges of the road. World axes; `yaw` is positive to the left. Lateral values are positive to the right.
 */
export class VehiclePhysics {
  // Pose
  x = 0;
  y = 0;
  z = 0;
  /** Continuous, never wrapped. */
  yaw = 0;
  /** Rise of the chassis plane per metre forwards and per metre to the right. */
  slopeF = 0;
  slopeR = 0;
  // Motion
  vx = 0;
  vy = 0;
  vz = 0;
  yawRate = 0;
  slopeFRate = 0;
  slopeRRate = 0;
  // Road coordinates of the reference point
  s = 0;
  d = 0;
  // Derived from the motion, refreshed every step
  speed = 0;
  forwardSpeed = 0;
  lateralSpeed = 0;
  /** Heading minus direction of travel, and heading minus road heading; positive = nose to the left. */
  slip = 0;
  roadAngle = 0;
  /** Velocity along the road and across it, m/s; positive = towards the finish, and to the right. */
  roadSpeed = 0;
  roadDrift = 0;
  longAccel = 0;
  latAccel = 0;
  heaveAccel = 0;
  // Controls as they arrive at the wheels
  steer = 0;
  throttle = 0;
  brake = 0;
  /** Visual front wheel angle, radians, positive = right. */
  wheelAngle = 0;
  // Tyres
  /** Cornering limit right now, m/s². */
  grip = 17;
  /** Lateral force in use, 0..1+, and how fast it turns the direction of travel, rad/s, positive = left. */
  use = 0;
  turnRate = 0;
  /** Normal force against weight, smoothed. */
  load = 1;
  // Contact
  wheelsDown = 4;
  airTime = 0;
  /** Metres covered since the wheels left the ground. */
  airDistance = 0;
  /** Closing speed of the touchdown that happened in this step, else 0. */
  touchdown = 0;
  /** Hardest solid contact of this step: closing speed, and where. */
  impact = 0;
  impactX = 0;
  impactZ = 0;
  impactNx = 0;
  impactNz = 0;
  /** 0..1, decays quickly once the wall is left. */
  scraping = 0;
  /** Closing speed of a hit with another car since the last step, set by resolveVehicleCollisions(). */
  bump = 0;
  surface: SurfaceKind = 'asphalt';
  /** Snow mode: share of the grip that ice takes, 0..1 how deep the car is in loose snow, and how hard that snow pushes it to the left, m/s². */
  slick = 0;
  mire = 0;
  shove = 0;
  /**
   * Written by the rules in src/features, 0 without them: change of the air drag (below 0 in the wake of another car),
   * share of the grip that hot and worn tyres lack, and how far a bent wheel steers by itself, positive = right.
   */
  wind = 0;
  worn = 0;
  pull = 0;
  /** Where the car last rubbed along something solid, metres ahead of the reference point and to the right of it. */
  rubAhead = 0;
  rubRight = 0;
  /** `impact` as the last step left it. Cars that are pushed apart afterwards lose theirs. */
  struck = 0;
  /** Wheels: road height under the contact patch, its position, gap below the tyre, rolling angle, sliding 0..1. */
  readonly wheelX = new Float64Array(4);
  readonly wheelY = new Float64Array(4);
  readonly wheelZ = new Float64Array(4);
  readonly wheelGap = new Float64Array(4);
  readonly wheelSpin = new Float64Array(4);
  readonly wheelSlip = new Float64Array(4);
  readonly gearbox: Gearbox;

  readonly halfLength: number;
  /** The middle of the body lies this far behind (x, z). */
  readonly setback: number;
  readonly halfWidth: number;
  readonly wheelF: readonly number[];
  readonly wheelR: readonly number[];
  private readonly wheelRadius: readonly number[];
  private readonly drag: number;
  private readonly force = new Float64Array(4);
  private readonly coord: RoadCoord = { s: 0, d: 0 };
  private groundY = 0;
  private stopped = 0;
  private driven = false;
  /** Yaw rate with which the engine drags the nose along a wall it is pressed against, rad/s. */
  private peel = 0;
  /** The side chosen last for that, and the seconds for which it still counts. */
  private side = 0;
  private sideKept = 0;
  /** The side on which the car rubs along something solid, positive = right; fades once it is free. */
  private rubbing = 0;
  /** Seconds left without drive after a hard hit against something solid. */
  private shock = 0;
  // Contacts found in this step: lever from the reference point and normal.
  private readonly contact = new Float64Array(4 * 6);
  private contacts = 0;
  // Result of findContact()
  private depth = 0;
  private nx = 0;
  private nz = 0;
  private leverX = 0;
  private leverZ = 0;

  constructor(
    private readonly path: RoadPath,
    private readonly tuning: VehicleTuning,
    dims: VehicleDims,
  ) {
    this.gearbox = new Gearbox(tuning.engine);
    this.halfLength = dims.length / 2;
    this.setback = dims.setback ?? 0;
    this.halfWidth = dims.width / 2;
    const a = dims.wheelbase / 2;
    this.wheelF = [a, a, -a, -a];
    this.wheelR = [-dims.trackFront / 2, dims.trackFront / 2, -dims.trackRear / 2, dims.trackRear / 2];
    this.wheelRadius = [dims.wheelRadiusFront, dims.wheelRadiusFront, dims.wheelRadiusRear, dims.wheelRadiusRear];
    this.drag = airDrag(tuning.engine);
  }

  reset(s: number, d: number, speed: number): void {
    const path = this.path;
    const q = path.sampleAt(s);
    this.s = path.clampS(s);
    this.d = d;
    this.yaw = q.heading;
    this.x = q.x + Math.cos(q.heading) * d;
    this.z = q.z - Math.sin(q.heading) * d;
    this.groundY = this.y = path.surfaceY(s, d);
    this.slopeF = q.grade;
    this.slopeR = Math.tan(q.bank);
    this.vx = -Math.sin(q.heading) * speed;
    this.vz = -Math.cos(q.heading) * speed;
    this.vy = q.grade * speed;
    this.yawRate = this.slopeFRate = this.slopeRRate = 0;
    this.longAccel = this.latAccel = this.heaveAccel = 0;
    this.steer = this.throttle = this.brake = this.wheelAngle = 0;
    this.slick = this.mire = this.shove = 0;
    this.wind = this.worn = this.pull = this.rubAhead = this.rubRight = this.struck = 0;
    this.airTime = this.airDistance = this.touchdown = this.impact = this.bump = this.scraping = this.use = this.turnRate = this.stopped = this.peel = this.rubbing = this.shock = this.sideKept = 0;
    this.load = 1;
    this.driven = false;
    this.wheelsDown = 4;
    this.wheelSlip.fill(0);
    this.gearbox.reset(speed);
    this.contain(0);
    this.probeWheels();
    this.wheelGap.fill(0);
    this.derive();
  }

  /** Keeps this share of the speed after running into something that gives way. With `stun` the engine takes a moment to pull again. */
  knock(share: number, stun = true): void {
    this.vx *= share;
    this.vz *= share;
    if (stun) this.shock = Math.max(this.shock, 0.35);
    this.derive();
  }

  /** Curvature of the tightest turn plain steering gives at a speed, 1/m. `side` +1 = left: a banked bend helps. */
  steerLimit(speed: number, side: number): number {
    return 1 / Math.hypot(this.tuning.steering.minRadius, (speed * speed) / Math.max(4, this.grip + side * GRAVITY * this.slopeR));
  }

  step(dt: number, input: DriverInput, drift: DriftSystem, nitro: NitroSystem, wetness: number): void {
    const vx = this.vx;
    const vz = this.vz;
    this.steer += clamp(clamp(input.steer + this.pull, -1, 1) - this.steer, -14 * dt, 14 * dt);
    this.shock = Math.max(0, this.shock - dt);
    this.sideKept = Math.max(0, this.sideKept - dt);
    this.throttle = this.shock > 0 ? 0 : nitro.level > 0 ? 1 : clamp(input.throttle, 0, 1);
    this.brake = clamp(input.brake, 0, 1);
    if (this.wheelsDown > 0) this.drive(dt, drift, nitro, wetness);
    else this.fly(dt, nitro);
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    const yaw = this.yaw;
    this.yaw += this.yawRate * dt;
    this.locate();
    this.contain(dt, yaw);
    this.settle(dt);
    this.derive();

    // Accelerations in the car's frame, for the body, the camera and the HUD.
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    const ax = clamp((this.vx - vx) / dt, -60, 60);
    const az = clamp((this.vz - vz) / dt, -60, 60);
    const k = lag(dt, 0.07);
    this.longAccel += (-ax * sin - az * cos - this.longAccel) * k;
    this.latAccel += (ax * cos - az * sin - this.latAccel) * k;
    this.struck = this.impact;
    this.scraping = Math.max(0, this.scraping - dt / 0.12);
    if (this.contacts > 0) {
      this.scraping = clamp(this.speed / 25 + this.impact / 12, 0.15, 1);
      this.rubAhead = -this.contact[0] * sin - this.contact[1] * cos;
      this.rubRight = this.contact[0] * cos - this.contact[1] * sin;
    }
    this.turnWheels(dt, drift);
  }

  // --- On the ground -------------------------------------------------------------------------------------------

  private drive(dt: number, drift: DriftSystem, nitro: NitroSystem, wetness: number): void {
    const t = this.tuning;
    const v = this.speed;
    const half = this.halfAt(this.s, this.d);
    const offRoad = clamp((Math.abs(this.d) + this.wheelR[1] - half) / 0.4, 0, 1);
    this.grip = tyreGrip(t, v, wetness, this.load, this.path.lookup(this.path.snow, this.s)) * (1 - t.grip.shoulderLoss * offRoad) * (0.4 + 0.15 * this.wheelsDown) * (1 - this.slick) * (1 - this.worn);

    const reversing = this.forwardSpeed < -0.3;
    const thrust = this.thrust(dt, drift, nitro, offRoad, reversing);
    if (v < 3 || reversing) this.crawl(dt, thrust);
    else this.corner(dt, thrust, drift);
    if (this.shove > 0) {
      const heading = this.yaw - this.roadAngle;
      this.vx -= Math.cos(heading) * this.shove * dt;
      this.vz += Math.sin(heading) * this.shove * dt;
    }
  }

  /** Sum of the forces along the car, m/s², positive forwards. Braking never pushes past standstill. */
  private thrust(dt: number, drift: DriftSystem, nitro: NitroSystem, offRoad: number, reversing: boolean): number {
    const t = this.tuning;
    const e = t.engine;
    const vf = this.forwardSpeed;
    const v = this.speed;
    const share = this.gearbox.step(dt, vf, this.throttle, false, v < 0.5 && this.brake > 0.5);
    const slope = v > 0.5 ? (this.slopeF * vf + this.slopeR * this.lateralSpeed) / v : this.slopeF;
    const gravity = -GRAVITY * slope * (reversing ? -1 : 1);
    // Loose snow in front of the car: it has to be pushed away.
    const resist = this.drag * v * v * (1 + this.wind) + (e.rolling + 0.6 * offRoad) * Math.min(1, v) + this.mire * (4 + 0.55 * v) * Math.min(1, v / 2);

    if (reversing) {
      const push = this.brake * e.reverseAccel * clamp((e.reverseSpeed + vf) / 2, 0, 1);
      return -push + this.throttle * 9 + resist + gravity + 2 * Math.max(0, -vf - e.reverseSpeed);
    }
    if (this.brake > 0.05 && v < 0.4 && this.throttle < 0.05) {
      // Reverse comes after a short stop, so that hard braking does not roll straight into it, and never on the
      // grid, where the pedal holds the car.
      this.stopped += dt;
      return this.driven && this.stopped > 0.18 ? -this.brake * e.reverseAccel : -vf / dt;
    }
    this.stopped = 0;
    if (v > 1) this.driven = true;

    let a = (this.throttle * share * Math.min(e.launch, e.power / Math.max(v, 1)) + nitro.thrust(v)) * (1 - this.mire) - resist + gravity;
    if (this.throttle < 0.1) a -= (e.coasting * v) / (v + 4);
    // Past the top speed (downhill, or once the boost is over) the extra speed bleeds off gently.
    a -= 0.12 * Math.max(0, v - Math.max(e.topSpeed, nitro.topSpeed) * 1.04);
    a -= t.grip.scrub * Math.min(1.2, this.use) ** 3 * (1 - drift.blend);
    a -= t.drift.drag * Math.sin(Math.min(1, Math.abs(this.slip))) * drift.blend * (0.55 + (0.45 * v) / e.topSpeed);
    const brakes = this.brake * (t.brakes.decel + t.brakes.downforce * Math.min(1, (v / e.topSpeed) ** 2)) * (this.grip / t.grip.base) ** 0.5;
    a -= brakes;
    a -= this.arrester(v);
    return vf + a * dt < 0 ? -vf / dt : a;
  }

  /** The last metres of the path hold the car back just hard enough to stop it before the end. */
  private arrester(v: number): number {
    const along = this.roadSpeed;
    const room = (along > 0 ? this.path.sMax - this.s : this.s - this.path.sMin) - END_MARGIN - this.halfLength - 2;
    const need = (along * along) / (2 * Math.max(0.5, room));
    return need > 14 && v > 1 ? need : 0;
  }

  /** Walking pace and reverse: the velocity turns with the car and sideways motion dies out. */
  private crawl(dt: number, thrust: number): void {
    const t = this.tuning.steering;
    let vf = this.forwardSpeed + thrust * dt;
    if (this.forwardSpeed < -0.3 && vf > 0) vf = 0;
    if (Math.abs(vf) < 0.05 && this.throttle < 0.02 && this.brake < 0.02) vf = 0;
    let vr = this.lateralSpeed;
    vr -= clamp(vr * lag(dt, t.settle), -this.grip * dt, this.grip * dt);
    this.yawRate += (this.peel - this.steer * this.steerLimit(vf, 0) * vf - this.yawRate) * lag(dt, t.responseLow);
    this.use = 0;
    this.turnRate = this.yawRate;
    const yaw = this.yaw + this.yawRate * dt;
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    this.vx = -sin * vf + cos * vr;
    this.vz = -cos * vf - sin * vr;
  }

  /**
   * Forward driving. Tyres turn the direction of travel, never faster than the grip allows; the yaw controller turns
   * the nose. Plain steering asks for a yaw rate and lets the travel follow. A drift holds a slip angle instead and
   * pulls the car round with more force. `drift.blend` moves between the two.
   */
  private corner(dt: number, thrust: number, drift: DriftSystem): void {
    const t = this.tuning;
    const v = this.speed;
    const slip = this.slip;
    const fast = clamp(v / t.engine.topSpeed, 0, 1);
    const lean = GRAVITY * this.slopeR;
    const brakeUse = t.grip.brakeShare * this.brake;
    const limit = this.grip * Math.sqrt(1 - brakeUse * brakeUse);

    // Steering into a wall that is already there does not dig the nose into it.
    const steer = this.steer * (1 - 0.85 * clamp(this.rubbing * Math.sign(this.steer), 0, 1));
    const steerRate = -steer * this.steerLimit(v, -Math.sign(steer)) * v;
    // Whatever knocked the nose far out of line, it swings back towards the direction of travel.
    const excess = Math.sign(slip) * Math.max(0, Math.abs(slip) - 0.07);
    let yawTarget = steerRate - clamp(excess * 1.7, -2.6, 2.6);
    const attitude = t.steering.attitude * clamp((v * this.yawRate) / limit, -1, 1) * (1 + this.brake);
    let lateral = clamp(v * this.yawRate + (v * (slip - attitude)) / t.steering.settle, lean - limit, lean + limit);

    if (drift.blend > 0) {
      const pull = drift.pull * this.grip * (0.5 + 0.5 * clamp((slip * drift.turn) / 0.2, 0, 1));
      const hold = clamp(t.drift.hold * (drift.slipTarget - slip), -2.4, 2.4);
      yawTarget += (pull / v + hold - yawTarget) * drift.blend;
      lateral += (pull - lateral) * drift.blend;
    }
    this.use = Math.abs(lateral - lean) / limit;
    const tau = t.steering.responseLow + (t.steering.responseHigh - t.steering.responseLow) * fast;
    this.yawRate += (yawTarget - this.yawRate) * lag(dt, tau);

    // Turn the velocity (positive = left), then change its length.
    this.turnRate = lateral / v;
    const turn = this.turnRate * dt;
    const c = Math.cos(turn);
    const n = Math.sin(turn);
    const next = Math.max(0, v + thrust * dt) / v;
    const vx = this.vx * c + this.vz * n;
    this.vz = (this.vz * c - this.vx * n) * next;
    this.vx = vx * next;
  }

  // --- In the air ----------------------------------------------------------------------------------------------

  /** Ballistic flight. The wheel nudges the path and the nose a little, so a jump can still be aimed. */
  private fly(dt: number, nitro: NitroSystem): void {
    const { steer, yawLead } = this.tuning.air;
    this.gearbox.step(dt, this.forwardSpeed, this.throttle, true);
    this.use = this.turnRate = 0;
    const v = this.speed;
    if (v < 1) {
      this.yawRate -= this.yawRate * lag(dt, 0.3);
      return;
    }
    this.turnRate = (-this.steer * steer) / v;
    const target = this.turnRate + 2.8 * (-this.steer * yawLead - this.slip);
    this.yawRate += (clamp(target, -1.6, 1.6) - this.yawRate) * lag(dt, 0.22);
    const turn = this.turnRate * dt;
    const c = Math.cos(turn);
    const n = Math.sin(turn);
    const next = Math.max(0, v + (0.5 * nitro.thrust(v) - 0.6 * this.drag * v * v * (1 + this.wind)) * dt) / v;
    const vx = this.vx * c + this.vz * n;
    this.vz = (this.vz * c - this.vx * n) * next;
    this.vx = vx * next;
  }

  /**
   * Height, pitch and roll. The chassis plane falls freely and is lifted wherever a wheel would be below the road
   * (position-based, four one-sided contacts). Following the road, leaving a crest or a ramp with the speed it gave,
   * tipping over a lip and landing all come out of the same few lines.
   */
  private settle(dt: number): void {
    const wasDown = this.wheelsDown;
    const { wheelF: F, wheelR: R, wheelY, wheelGap, force } = this;
    if (wasDown === 0) this.level(dt);
    const pull = wasDown > 0 ? roadPull(this.tuning, this.speed) : GRAVITY;
    const vy = this.vy - pull * dt;
    let y = this.y + (wasDown > 0 ? vy : this.vy - 0.5 * pull * dt) * dt;
    let a = this.slopeF + this.slopeFRate * dt;
    let b = this.slopeR + this.slopeRRate * dt;
    this.probeWheels();
    // One side cannot hang further down than the underbody lets it.
    for (let i = 0; i < 4; i += 2) {
      const drop = MAX_TILT * (R[i + 1] - R[i]);
      const low = wheelY[i];
      wheelY[i] = Math.max(low, wheelY[i + 1] - drop);
      wheelY[i + 1] = Math.max(wheelY[i + 1], low - drop);
    }

    force.fill(0);
    let sum = 0;
    for (let iter = 0; iter < 10; iter++) {
      let moved = 0;
      for (let i = 0; i < 4; i++) {
        const f = F[i];
        const r = R[i];
        const need = (wheelY[i] - y - a * f - b * r) / (1 + (f * f) / PITCH_K2 + (r * r) / ROLL_K2);
        const next = Math.max(0, force[i] + need);
        const push = next - force[i];
        if (push === 0) continue;
        force[i] = next;
        sum += push;
        y += push;
        a += (push * f) / PITCH_K2;
        b += (push * r) / ROLL_K2;
        moved = Math.max(moved, Math.abs(push));
      }
      if (moved < 1e-6) break;
    }

    let down = 0;
    for (let i = 0; i < 4; i++) {
      wheelGap[i] = y + a * F[i] + b * R[i] - wheelY[i];
      if (this.touches(i)) down++;
    }
    const ground = this.path.surfaceY(this.s, this.d);
    this.touchdown = wasDown === 0 && down > 0 ? Math.max(0, (ground - this.groundY) / dt - vy) : 0;
    this.groundY = ground;
    if (this.touchdown > 2) {
      const keep = 1 - Math.min(0.04, 0.003 * this.touchdown);
      this.vx *= keep;
      this.vz *= keep;
    }

    // The contact pushes no harder than climbing the surface at this speed can explain.
    const vyNext = Math.min((y - this.y) / dt, Math.max(vy, this.steepestClimb()));
    this.heaveAccel += (clamp((vyNext - this.vy) / dt, -80, 80) - this.heaveAccel) * lag(dt, 0.03);
    this.load += (clamp(sum / (dt * dt * pull), 0, 4) - this.load) * lag(dt, 0.09);
    this.slopeFRate = clamp((a - this.slopeF) / dt, -4, 4);
    this.slopeRRate = clamp((b - this.slopeR) / dt, -4, 4);
    this.vy = down > 0 ? vyNext : vy;
    this.y = y;
    this.slopeF = a;
    this.slopeR = b;
    this.wheelsDown = down;
    if (down > 0) {
      if (this.touchdown === 0) this.airTime = this.airDistance = 0;
    } else {
      this.airTime += dt;
      this.airDistance += this.speed * dt;
    }
  }

  /**
   * How fast the surface may throw the car upwards, m/s. A ramp gives everybody what it gives those who take it from
   * the front: its flank lifts a car that drifts onto it, but does not kick it into the sky.
   */
  private steepestClimb(): number {
    const { path, s, d, halfLength: reach } = this;
    // What a wall has just left of the speed: in this step the car still gained the height of the speed before.
    const speed = Math.hypot(this.vx, this.vz);
    if (this.impact > GRAZE) return 0.25 * speed + 0.5;
    for (const r of path.def.ramps) {
      if (s < r.from - reach || s > r.to + reach || d < r.dMin - r.flare - reach || d > r.dMax + r.flare + reach) continue;
      // It is steepest in its last metre.
      const slope = r.height - rampProfile(r, r.to - 1, (r.dMin + r.dMax) / 2);
      return path.lookup(path.grade, s) * this.roadSpeed + slope * speed + 0.5;
    }
    return 0.45 * speed + 3;
  }

  /** Self-levelling in flight: towards the landing slope, nose slightly up, with a little say for the driver. */
  private level(dt: number): void {
    const { path } = this;
    const w = this.tuning.air.level;
    const ahead = this.s + this.forwardSpeed * 0.4;
    const rel = this.yaw - path.lookup(path.heading, ahead);
    const grade = path.lookup(path.grade, ahead);
    const bank = Math.tan(path.lookup(path.bank, ahead));
    const along = grade * Math.cos(rel) - bank * Math.sin(rel);
    const across = bank * Math.cos(rel) + grade * Math.sin(rel);
    const targetF = along + 0.03 + 0.05 * (this.throttle - 0.5) - 0.07 * this.brake;
    const targetR = across - 0.09 * this.steer;
    this.slopeFRate += (w * w * (targetF - this.slopeF) - 1.9 * w * this.slopeFRate) * dt;
    this.slopeRRate += (w * w * (targetR - this.slopeR) - 1.9 * w * this.slopeRRate) * dt;
  }

  private probeWheels(): void {
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    for (let i = 0; i < 4; i++) {
      const f = this.wheelF[i];
      const r = this.wheelR[i];
      const x = (this.wheelX[i] = this.x - sin * f + cos * r);
      const z = (this.wheelZ[i] = this.z - cos * f - sin * r);
      const c = this.path.project(x, z, this.s + f, this.coord);
      this.wheelY[i] = this.path.surfaceY(c.s, c.d);
    }
  }

  // --- Solid edges ---------------------------------------------------------------------------------------------

  private locate(): void {
    const c = this.path.project(this.x, this.z, this.s, this.coord);
    this.s = c.s;
    this.d = c.d;
  }

  /**
   * Pushes the outline out of barriers, ramp sides and the ends of the road, then takes the speed into them away
   * (with dt = 0 only the position is corrected). The walls are half-spaces in road coordinates, so no speed can
   * jump over them.
   */
  private contain(dt: number, previousYaw = this.yaw): void {
    this.contacts = 0;
    this.impact = this.peel = 0;
    this.rubbing -= this.rubbing * lag(dt, 0.12);
    if (!this.nearEdge()) return;
    const c = this.contact;
    // In the last rounds only the barriers count: where a ramp leaves no room, they are what holds.
    for (let iter = 0; iter < 10 && this.findContact(iter < 7); iter++) {
      this.x += this.nx * this.depth;
      this.z += this.nz * this.depth;
      if (this.contacts < 6) {
        const o = this.contacts++ * 4;
        if (o > 0 && c[o - 2] * this.nx + c[o - 1] * this.nz < -0.5) this.yaw = previousYaw; // wedged: undo the turn
        c[o] = this.leverX;
        c[o + 1] = this.leverZ;
        c[o + 2] = this.nx;
        c[o + 3] = this.nz;
      }
      this.locate();
    }
    if (dt === 0 || this.contacts === 0) return;
    const before = Math.hypot(this.vx, this.vz);
    let push = 0;
    for (let pass = 0; pass < 3; pass++) for (let i = 0; i < this.contacts; i++) push += this.bounce(i * 4, pass);
    // Metal on concrete: leaning on the wall costs speed on top of the friction, touching it does not. Whoever lets it
    // carry the car round a bend, or uses it to stop, comes out slower than tyres and brakes would have made it.
    const v = Math.hypot(this.vx, this.vz);
    const { scrape, crash } = this.tuning.collision;
    const lean = Math.min(1, push / dt / 5) * (scrape * Math.min(1, v / 25) + LEAN_DRAG * Math.max(0, v - this.leanLimit(c[2], c[3])));
    const rest = 1 - Math.min(0.7, (Math.max(0, this.impact - GRAZE) / crash) ** 1.25);
    const keep = v > 0 ? rest * Math.max(0, 1 - (lean * dt) / v) : 1;
    this.vx *= keep;
    this.vz *= keep;
    // Whoever it has nearly stopped is punished enough and may get going at once.
    if (this.impact > HARD && v * keep > 6) this.shock = Math.max(this.shock, Math.min(0.5, (this.impact - HARD) / crash));
    // A car that was driving uphill climbs no faster than it still drives: it would hop straight up at the wall.
    if (this.vy > 0 && before > 0) this.vy *= Math.min(1, (v * keep) / before);

    this.rubbing = c[3] * Math.sin(this.yaw) - c[2] * Math.cos(this.yaw);
    if (v < 6 && this.throttle > 0.2 && this.brake < 0.2) {
      // In a corner each wall would send the nose back to the other one: the side chosen first stays, unless the driver steers.
      // Not at the end of the road, where a car is to stand still.
      let way = this.wayOut(c[2], c[3]);
      if (this.sideKept > 0 && Math.abs(this.steer) < 0.2 && (way !== 0 || v < 1) && this.s < this.path.sMax - 20) way = this.side;
      if (way !== 0) [this.side, this.sideKept] = [way, 1];
      this.peel = 1.7 * this.throttle * way;
    }
  }

  /** Speed to which the wall on the outside of a bend slows a car that leans on it, m/s: well below what its tyres could do there. */
  private leanLimit(nx: number, nz: number): number {
    const { path, s, d } = this;
    const heading = path.lookup(path.heading, s);
    const k = path.curvatureAt(s);
    const bend = (k * (nz * Math.sin(heading) - nx * Math.cos(heading))) / (1 + k * d);
    return bend > 0 ? LEAN_SHARE * Math.sqrt(this.grip / bend) : Infinity;
  }

  /**
   * Nose against a wall with the foot down: the car works its way round to the nearer side. Straight on, the steering
   * chooses the side, or else the direction of the road. Nobody has to find reverse to get going again.
   */
  private wayOut(nx: number, nz: number): number {
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    const facing = sin * nx + cos * nz;
    if (facing < 0.2) return 0;
    const along = sin * nz - cos * nx;
    if (Math.abs(along) > 0.6 * facing) return Math.sign(along * (cos * nz + sin * nx));
    if (Math.abs(this.steer) > 0.2) return -Math.sign(this.steer);
    return wrapAngle(this.yaw - this.path.lookup(this.path.heading, this.s)) > 0 ? -1 : 1;
  }

  /** Cheap test that spares most steps the full outline check. */
  private nearEdge(): boolean {
    const reach = this.halfLength + this.setback + this.halfWidth + 0.2;
    const { path, s, d } = this;
    const shoulder = path.def.shoulder;
    if (d + reach > this.halfAt(s, 1) + shoulder - 0.3 || d - reach < -this.halfAt(s, -1) - shoulder + 0.3) return true;
    if (s < path.sMin + END_MARGIN + reach || s > path.sMax - END_MARGIN - reach) return true;
    for (const r of path.def.ramps) if (s > r.from - reach && s < r.to + reach && d > r.dMin - r.flare - reach && d < r.dMax + r.flare + reach) return true;
    return false;
  }

  /** Finds the deepest point of the outline inside something solid. */
  private findContact(ramps: boolean): boolean {
    const { path } = this;
    const shoulder = path.def.shoulder;
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    this.depth = 1e-5;
    let found = false;
    for (let i = 0; i < 6; i++) {
      const f = OUTLINE_F[i] * this.halfLength - this.setback;
      const r = OUTLINE_R[i] * this.halfWidth;
      const ox = -sin * f + cos * r;
      const oz = -cos * f - sin * r;
      const { s, d } = path.project(this.x + ox, this.z + oz, this.s + f, this.coord);
      const heading = path.lookup(path.heading, s);
      const tx = -Math.sin(heading);
      const tz = -Math.cos(heading);
      // Right of the road is (-tz, tx).
      for (let side = -1; side <= 1; side += 2) {
        const depth = side * d - this.halfAt(s, side) - shoulder;
        if (depth <= this.depth) continue;
        // The wall follows the changing road width, so its normal leans along the road.
        const lean = (this.halfAt(s + 0.5, side) - this.halfAt(s - 0.5, side)) / (1 + path.curvatureAt(s) * d);
        const n = 1 / Math.hypot(1, lean);
        found = this.keepContact(depth * n, (side * tz + lean * tx) * n, (-side * tx + lean * tz) * n, ox, oz);
      }
      const end = s - path.sMax + END_MARGIN;
      if (end > this.depth) found = this.keepContact(end, -tx, -tz, ox, oz);
      const start = path.sMin + END_MARGIN - s;
      if (start > this.depth) found = this.keepContact(start, tx, tz, ox, oz);
      if (ramps) for (const ramp of path.def.ramps) {
        const height = rampProfile(ramp, s, d);
        if (height < CLEARANCE || (this.s <= ramp.to && this.d > ramp.dMin && this.d < ramp.dMax)) continue;
        const lift = Math.max(0, this.y + this.slopeF * f + this.slopeR * r - path.surfaceY(s, d) + height);
        const full = rampProfile(ramp, s, (ramp.dMin + ramp.dMax) / 2);
        if (height < lift + CLEARANCE || full < CLIMB_SLOPE * ramp.flare) continue;
        // Out through the side the car is on, or through the back when the car is behind the lip.
        const foot = ramp.flare * (1 - (lift + CLEARANCE) / full);
        const side = this.d < (ramp.dMin + ramp.dMax) / 2 ? -1 : 1;
        const aside = side < 0 ? d - ramp.dMin + foot : ramp.dMax + foot - d;
        const back = this.s > ramp.to ? ramp.to - s : Infinity;
        if (Math.min(back, aside) <= this.depth) continue;
        if (back < aside) found = this.keepContact(back, tx, tz, ox, oz);
        else found = this.keepContact(aside, -side * tz, side * tx, ox, oz);
      }
    }
    return found;
  }

  private keepContact(depth: number, nx: number, nz: number, ox: number, oz: number): true {
    this.depth = depth;
    this.nx = nx;
    this.nz = nz;
    this.leverX = ox;
    this.leverZ = oz;
    return true;
  }

  /**
   * Velocity change at one contact: the speed into the wall goes, friction takes a little of the rest. Only the part
   * of the approach that comes from travelling turns the car. A tail that swings into the wall because the driver
   * steers away from it just pushes the car off, so a wall never holds on to anybody. Returns the push, m/s.
   */
  private bounce(o: number, pass: number): number {
    const t = this.tuning.collision;
    const ox = this.contact[o];
    const oz = this.contact[o + 1];
    const nx = this.contact[o + 2];
    const nz = this.contact[o + 3];
    const travel = this.vx * nx + this.vz * nz;
    const lever = oz * nx - ox * nz;
    const closing = travel + this.yawRate * lever;
    if (closing >= -1e-6) return 0;
    if (pass === 0 && -closing > this.impact) {
      this.impact = -closing;
      this.impactX = this.x + ox;
      this.impactZ = this.z + oz;
      this.impactNx = nx;
      this.impactNz = nz;
    }
    const bounce = 1 + (-closing > GRAZE ? t.restitution : 0);
    const share = this.wheelsDown > 0 ? clamp(travel / closing, 0, 1) : 0;
    let spin = (share * lever * (-bounce * closing)) / (YAW_K2 + share * lever * lever);
    spin = clamp(this.yawRate + spin, Math.min(this.yawRate, -t.maxSpin), Math.max(this.yawRate, t.maxSpin)) - this.yawRate;
    const push = -bounce * closing - lever * spin;
    this.yawRate += spin;
    this.vx += nx * push;
    this.vz += nz * push;
    const along = this.vx * -nz + this.vz * nx;
    const rub = clamp(along, -t.friction * push, t.friction * push);
    this.vx += nz * rub;
    this.vz -= nx * rub;
    return push;
  }

  // --- Helpers -------------------------------------------------------------------------------------------------

  /** Is this wheel on the ground? Order FL, FR, RL, RR. */
  touches(wheel: number): boolean {
    return this.wheelGap[wheel] < CONTACT_GAP;
  }

  /** Brings everything in line after somebody else has moved the car. */
  resync(): void {
    this.locate();
    this.contain(0);
    this.derive();
  }

  /** Asphalt half width on the right (side > 0) or left. */
  halfAt(s: number, side: number): number {
    return this.path.lookup(side > 0 ? this.path.halfRight : this.path.halfLeft, s);
  }

  /** Refreshes everything that follows from position, yaw and velocity. */
  derive(): void {
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    this.speed = Math.hypot(this.vx, this.vz);
    this.forwardSpeed = -this.vx * sin - this.vz * cos;
    this.lateralSpeed = this.vx * cos - this.vz * sin;
    this.slip = this.speed > 1.5 ? Math.atan2(this.lateralSpeed, Math.abs(this.forwardSpeed)) : 0;
    const angle = (this.roadAngle = wrapAngle(this.yaw - this.path.lookup(this.path.heading, this.s)));
    this.roadSpeed = this.forwardSpeed * Math.cos(angle) + this.lateralSpeed * Math.sin(angle);
    this.roadDrift = this.lateralSpeed * Math.cos(angle) - this.forwardSpeed * Math.sin(angle);
    const half = this.halfAt(this.s, this.d);
    if (this.wheelsDown === 0) this.surface = 'air';
    else if (this.path.rampHeight(this.s, this.d) > 0.01) this.surface = 'ramp';
    else this.surface = Math.abs(this.d) + this.wheelR[1] > half ? 'shoulder' : 'asphalt';
  }

  /** Rolling, sliding and steering of the wheels as the eye and the ear should get them. */
  private turnWheels(dt: number, drift: DriftSystem): void {
    const v = this.forwardSpeed;
    const grounded = this.wheelsDown > 0;
    const k = lag(dt, 0.06);
    const slide = clamp((Math.abs(this.slip) - 0.06) / 0.28, 0, 1) * clamp(this.speed / 12, 0, 1);
    const launch = this.throttle * (1 - this.brake) * clamp(1 - v / 9, 0, 1) * 0.7;
    const lock = this.brake * clamp(v / 20, 0, 1) * 0.35;
    const over = clamp((this.use - 0.9) / 0.35, 0, 1) * 0.45;
    for (let i = 0; i < 4; i++) {
      const rear = i > 1;
      const slip = this.touches(i) ? clamp(rear ? Math.max(slide, over * 0.7, lock * 0.6, launch) : Math.max(slide * 0.55, over, lock), 0, 1) : 0;
      this.wheelSlip[i] += (slip - this.wheelSlip[i]) * k;
      const driven = rear ? 1 + 0.18 * drift.blend + (grounded ? 0.8 * launch : 0.15 * this.throttle) : 1 - 0.12 * lock;
      this.wheelSpin[i] += ((v * driven + (rear ? 2.5 * launch : 0)) / this.wheelRadius[i]) * dt;
    }
    // The front wheels point where the car goes: steering lock shrinks with speed, a slide is caught automatically.
    const lockAngle = 0.12 + 0.44 / (1 + (this.speed / 14) ** 2);
    const angle = this.steer * lockAngle + this.slip * 0.85 * clamp(this.speed / 10, 0, 1);
    this.wheelAngle += (clamp(angle, -0.62, 0.62) - this.wheelAngle) * lag(dt, 0.05);
  }
}
