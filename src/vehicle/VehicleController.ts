import type { DriverInput, RawInput, Settings } from '../core/types';
import type { RoadPath } from '../world/RoadPath';
import type { Vehicle } from './Vehicle';

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Steering wheel travel per second for keys and touch buttons, at 60 and at 250 km/h. Quicker cars have a factor on it. */
const TURN_SLOW = 7.5;
const TURN_FAST = 2.7;
/** Letting go and changing direction are quicker than building up. */
const RETURN_GAIN = 2.6;
/** Largest share of the steering the assist may use at full strength, and how far from the barrier it wakes up, m. */
const ASSIST_LIMIT = 0.45;
const ASSIST_REACH = 2.6;
/** The need shrinks as the car turns, so asking for more than all of it ends a little short of all of it. */
const ASSIST_GAIN = 2.2;

/** Turns what the devices say into what a driver would do with wheel and pedals. */
export class VehicleController {
  private readonly out: DriverInput = { throttle: 0, brake: 0, steer: 0, drift: false, nitro: false };
  private wheel = 0;

  constructor(
    private readonly vehicle: Vehicle,
    private readonly path: RoadPath,
  ) {}

  reset(): void {
    this.wheel = 0;
    this.out.throttle = this.out.brake = this.out.steer = 0;
  }

  update(dt: number, raw: RawInput, controls: Settings['controls']): DriverInput {
    const { out } = this;
    const car = this.vehicle.physics;
    if (raw.analogSteer) this.wheel = raw.steer;
    else {
      const fast = clamp01((car.speed - 60 / 3.6) / (190 / 3.6));
      let rate = this.vehicle.spec.tuning.steering.hands * TURN_SLOW * (TURN_FAST / TURN_SLOW) ** fast;
      // A slide needs quick hands, whatever the speed.
      if (this.vehicle.drift.blend > 0.3) rate *= 1.5;
      const target = raw.steer;
      const returning = this.wheel !== 0 && (target === 0 || Math.sign(target) !== Math.sign(this.wheel));
      if (returning) {
        // Towards the middle first; what is left of the step then builds up on the other side.
        const back = Math.max(9, rate * RETURN_GAIN) * dt;
        this.wheel = Math.abs(this.wheel) <= back ? 0 : this.wheel - Math.sign(this.wheel) * back;
      } else {
        this.wheel += Math.max(-rate * dt, Math.min(rate * dt, target - this.wheel));
      }
    }
    out.steer = Math.max(-1, Math.min(1, this.wheel + this.assist(controls.steerAssist)));

    const brake = clamp01(raw.brake);
    const throttle = brake > 0.05 ? (controls.autoAccelerate ? 0 : raw.throttle) : controls.autoAccelerate ? 1 : raw.throttle;
    out.throttle = approach(out.throttle, clamp01(throttle), dt / 0.11, dt / 0.06);
    out.brake = approach(out.brake, brake, dt / 0.09, dt / 0.05);
    out.drift = raw.drift;
    out.nitro = raw.nitro;
    return out;
  }

  /**
   * A nudge away from the barrier the car is about to run into: a share of the turn that would just miss it. It only
   * wakes up near the edge, never exceeds ASSIST_LIMIT, and has no opinion about where on the road the car should be.
   */
  private assist(strength: number): number {
    const car = this.vehicle.physics;
    const v = car.speed;
    // Facing back, left and right of the road change places, so the help stays out of it.
    if (strength <= 0 || v < 8 || car.forwardSpeed < 0 || car.wheelsDown === 0 || Math.cos(car.roadAngle) <= 0) return 0;
    const drift = car.roadDrift;
    const side = drift > 0 ? 1 : -1;
    const room = car.halfAt(car.s, side) + this.path.def.shoulder - car.halfWidth - side * car.d;
    if (room > ASSIST_REACH) return 0;
    // Sideways acceleration the car already has against the road: an apex or a turning wheel may do the job.
    const own = side * (this.path.curvatureAt(car.s + v * 0.1) * v * v - v * car.yawRate);
    // The car answers about a tenth of a second late.
    const need = (drift * drift) / (2 * Math.max(0.2, room - 0.15 - 0.12 * side * drift)) + own;
    if (need < 0.5) return 0;
    const share = (ASSIST_GAIN * need) / (v * v * car.steerLimit(v, side));
    const near = clamp01((ASSIST_REACH - room) / 0.6);
    return -side * strength * near * Math.min(ASSIST_LIMIT, share) * (this.vehicle.drift.active ? 0.5 : 1);
  }
}

function approach(value: number, target: number, up: number, down: number): number {
  return target > value ? Math.min(target, value + up) : Math.max(target, value - down);
}
