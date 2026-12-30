import type { VehicleTuning } from '../config/VehicleConfig';
import type { VehiclePhysics } from './VehiclePhysics';

/** Share of the chassis' vertical acceleration that reaches the springs; the full amount would sit on the stops. */
const HEAVE_GAIN = 0.42;
/** Upward kick left in the springs by a landing, per m/s of closing speed. */
const LANDING_GAIN = 0.14;

/** Unevenness of the asphalt under a wheel, metres. Smooth and repeatable, so all cars feel the same road. */
function roughness(s: number, d: number, shoulder: boolean): number {
  const a = Math.sin(s * 0.53 + d * 0.4) + 0.6 * Math.sin(s * 1.27 - d * 0.9 + 1.3) + 0.35 * Math.sin(s * 2.61 + d * 1.7 + 4.1);
  return a * (shoulder ? 0.008 : 0.0026);
}

/**
 * The body on its springs, for the eye only: squat, dive, roll, bumps and landings. It leans relative to the chassis
 * plane of VehiclePhysics and never feeds back into the driving.
 * Signs: roll > 0 raises the right side (right-hand bend), pitch > 0 raises the nose, heave > 0 raises the body.
 */
export class Suspension {
  roll = 0;
  pitch = 0;
  heave = 0;
  /** Compression per wheel from the ride height, metres. */
  readonly travel = new Float64Array(4);
  private rollRate = 0;
  private pitchRate = 0;
  private heaveRate = 0;
  /** Height of each wheel relative to the chassis plane: road texture, or hanging in the air. */
  private readonly wheel = new Float64Array(4);

  constructor(private readonly tuning: VehicleTuning['body']) {}

  reset(): void {
    this.roll = this.pitch = this.heave = this.rollRate = this.pitchRate = this.heaveRate = 0;
    this.travel.fill(0);
    this.wheel.fill(0);
  }

  step(dt: number, car: VehiclePhysics): void {
    const t = this.tuning;
    const { wheel, travel } = this;
    const { wheelF: F, wheelR: R } = car;
    const moving = Math.min(1, car.speed / 8);
    for (let i = 0; i < 4; i++) {
      const hanging = car.wheelGap[i] > 0.03;
      const outside = Math.abs(car.d + R[i]) > car.halfAt(car.s, R[i]);
      const target = hanging ? -Math.min(t.droop, car.wheelGap[i]) : moving * roughness(car.s + F[i], car.d + R[i], outside);
      wheel[i] += (target - wheel[i]) * (hanging ? 1 - Math.exp(-dt / 0.05) : 1 - Math.exp(-dt / 0.012));
    }
    const down = car.wheelsDown > 0 ? 1 : 0;
    const baseHeave = (down * (wheel[0] + wheel[1] + wheel[2] + wheel[3])) / 4;
    const basePitch = (down * (wheel[0] + wheel[1] - wheel[2] - wheel[3])) / 2 / (F[0] - F[2]);
    const baseRoll = (down * (wheel[1] + wheel[3] - wheel[0] - wheel[2])) / 2 / (R[1] - R[0]);

    if (car.touchdown > 0) {
      this.heaveRate -= Math.min(1.5, car.touchdown * LANDING_GAIN);
      this.pitchRate -= Math.min(0.5, car.touchdown * 0.035);
    }
    const wr = 2 * Math.PI * t.rollRate;
    const wp = 2 * Math.PI * t.pitchRate;
    const wh = 2 * Math.PI * t.heaveRate;
    const c = 2 * t.damping;
    const pitch = (down * car.longAccel * t.pitch) / (1 + Math.abs(car.longAccel) / 25);
    this.rollRate += (wr * wr * (baseRoll + down * car.latAccel * t.roll - this.roll) - c * wr * this.rollRate) * dt;
    this.pitchRate += (wp * wp * (basePitch + pitch - this.pitch) - c * wp * this.pitchRate) * dt;
    const push = Math.max(-25, Math.min(45, car.heaveAccel)) * HEAVE_GAIN;
    // Bump stops: the last centimetres are four times as stiff.
    const stop = Math.min(0, this.heave + t.bump * 0.6) * 3 + Math.max(0, this.heave - t.droop * 0.6) * 3;
    this.heaveRate += (wh * wh * (baseHeave - this.heave - stop) - c * wh * this.heaveRate - push) * dt;
    this.roll += this.rollRate * dt;
    this.pitch += this.pitchRate * dt;
    this.heave = Math.max(-t.bump, Math.min(t.droop, this.heave + this.heaveRate * dt));
    for (let i = 0; i < 4; i++) travel[i] = wheel[i] - this.heave - this.pitch * F[i] - this.roll * R[i];
  }
}
