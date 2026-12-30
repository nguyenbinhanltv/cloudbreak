import type { VehicleTuning } from '../config/VehicleConfig';
import type { DriverInput } from '../core/types';
import type { VehiclePhysics } from './VehiclePhysics';

const RAD = Math.PI / 180;
const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/** What a finished drift was worth. */
export interface DriftResult {
  /** Metres and seconds. */
  distance: number;
  duration: number;
  /** Degrees. */
  maxAngle: number;
  energy: number;
  /** No wall was touched and the car left the slide pointing down the road. */
  clean: boolean;
}

/**
 * The drift button. While it is held the rear lets go gradually and the steering no longer sets a yaw rate but a slip
 * angle and a cornering force: into the bend is a wide angle and a tight line, straight is a medium arc, counter-steer
 * closes the angle and opens the line. Full counter-steer that is held swings the car over into the other direction,
 * so S-bends can be linked. VehiclePhysics follows `slipTarget` and `pull` as far as `blend` says.
 */
export class DriftSystem {
  active = false;
  /** +1 round a left-hand bend, -1 round a right-hand one. */
  turn = 1;
  /** 0 = full rear grip, 1 = sliding. */
  blend = 0;
  /** Radians, positive = nose to the left of travel. */
  slipTarget = 0;
  /** Cornering force as a multiple of the grip, positive = left. */
  pull = 0;
  /** True in the step in which a slide starts, and in the one in which the car has settled after it. */
  started = false;
  ended = false;
  /** Running totals; the last finished drift stays readable in `last`. */
  distance = 0;
  readonly last: DriftResult = { distance: 0, duration: 0, maxAngle: 0, energy: 0, clean: false };

  private loose = 0;
  private duration = 0;
  private maxAngle = 0;
  private energy = 0;
  private touched = false;
  private counter = 0;
  /** Seconds since the button was released, -1 when there is nothing to settle. */
  private settling = -1;

  constructor(private readonly tuning: VehicleTuning['drift']) {}

  reset(): void {
    this.active = this.started = this.ended = false;
    this.blend = this.loose = this.slipTarget = this.pull = this.distance = 0;
    this.settling = -1;
  }

  /** Returns the boost energy earned in this step. `yieldShare` scales it. */
  step(dt: number, input: DriverInput, car: VehiclePhysics, yieldShare: number): number {
    const t = this.tuning;
    this.started = this.ended = false;
    let earned = 0;

    if (this.active) {
      if (!input.drift || car.forwardSpeed < t.dropSpeed || car.airTime > 0.25 || car.impact > 7 || car.bump > 6) {
        this.active = false;
        this.settling = 0;
      }
    } else if (input.drift && car.wheelsDown > 2 && car.forwardSpeed > t.minSpeed && Math.abs(car.steer) > 0.25) {
      if (this.settling >= 0) this.finish(car);
      this.active = this.started = true;
      this.turn = car.steer < 0 ? 1 : -1;
      this.distance = this.duration = this.maxAngle = this.energy = this.counter = 0;
      this.touched = false;
    }

    this.loose = clamp01(this.loose + (this.active ? dt / t.onset : -dt / t.release));
    this.blend = this.loose * this.loose * (3 - 2 * this.loose);
    if (this.blend > 0) this.aim(dt, car);

    if (this.active || this.settling >= 0) {
      const angle = Math.abs(car.slip) / RAD;
      if (car.scraping > 0 || car.bump > 1) this.touched = true;
      if (this.active) {
        this.duration += dt;
        this.distance += car.speed * dt;
        this.maxAngle = Math.max(this.maxAngle, angle);
        if (car.slip * this.turn > 0 && car.scraping === 0) {
          const speed = 0.6 + 0.7 * clamp01((car.speed - t.minSpeed) / 45);
          const length = 1 + 0.5 * clamp01(this.distance / 150);
          earned = t.energy * 1.2 * clamp01((angle - 6) / 17) * speed * length * yieldShare * dt;
          this.energy += earned;
        }
      } else {
        this.settling += dt;
        if (angle < 4.5 || this.settling > 0.9) this.finish(car);
      }
    }
    return earned;
  }

  /** Turns the steering into the wanted slip angle and cornering force. */
  private aim(dt: number, car: VehiclePhysics): void {
    const t = this.tuning;
    const into = -car.steer * this.turn;
    this.counter = this.active && into < -0.85 ? this.counter + dt : 0;
    if (this.counter > 0.38 && Math.abs(car.slip) < 14 * RAD) {
      this.turn = -this.turn;
      this.counter = 0;
    }
    const fast = clamp01((car.speed - 28) / 36);
    const wide = t.angleSlow + (t.angleFast - t.angleSlow) * fast;
    const straight = wide * t.neutral;
    const angle = into > 0 ? straight + (wide - straight) * into : straight + (straight - t.counterAngle) * into;
    const share = into > 0 ? t.neutralPull + (1 - t.neutralPull) * into : t.neutralPull + (t.neutralPull - t.counterPull) * into;
    this.slipTarget = this.active ? angle * RAD * this.turn : 0;
    this.pull = t.cornering * share * this.turn;
  }

  private finish(car: VehiclePhysics): void {
    const r = this.last;
    r.distance = this.distance;
    r.duration = this.duration;
    r.maxAngle = this.maxAngle;
    r.energy = this.energy;
    r.clean = !this.touched && this.settling < 0.9 && this.duration > 0.6 && this.maxAngle > 11 && Math.abs(car.roadAngle) < 0.32 && car.speed > 16;
    this.settling = -1;
    this.distance = 0;
    this.ended = true;
  }
}
