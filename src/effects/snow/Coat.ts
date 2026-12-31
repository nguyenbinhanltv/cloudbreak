import type { VehicleTelemetry } from '../../core/types';
import { PUFFS } from '../ParticleSystem';
import type { SnowStage } from './stage';

/** Seconds of steady driving until the car carries all that stays in the wind. */
const SETTLES = 70;
/** What stays in the wind, what a car carries that has just been dug out, and with what it stands at the start. */
const MOST = 0.84;
const DUG_OUT = 1;
const PARKED = 0.32;
/** Share that leaves within a second of drifting, and with a blow. */
const SHED = 0.85;
const KNOCKED = 0.35;

/** Snow on the player's car: it settles as the car drives, and slides off in drifts. Drawn by the paint itself, see materials/snow. */
export class Coat {
  private lies: { value: number } = { value: 0 };
  /** Puffs that are due. */
  private due = 0;

  constructor(private readonly stage: SnowStage) {}

  /** `lies`: the amount that the car draws. */
  start(lies: { value: number } | null): void {
    this.lies = lies ?? { value: 0 };
    this.lies.value = lies ? PARKED : 0;
    this.due = 0;
  }

  dugOut(): void {
    this.lies.value = DUG_OUT;
  }

  /** A blow shakes some of it off. */
  knock(player: VehicleTelemetry): void {
    const gone = Math.min(KNOCKED, this.lies.value);
    this.lies.value -= gone;
    this.fly(player, Math.round(gone * 26 * (0.5 + 0.5 * this.stage.amount)));
  }

  update(dt: number, player: VehicleTelemetry): void {
    const { lies } = this;
    if (player.drifting && lies.value > 0) {
      const gone = Math.min(lies.value, SHED * dt * Math.min(1, Math.abs(player.slipAngle) / 0.35));
      lies.value -= gone;
      this.due += gone * 34 * (0.5 + 0.5 * this.stage.amount);
      const n = Math.floor(this.due);
      this.due -= n;
      this.fly(player, n);
    } else if (lies.value < MOST) lies.value = Math.min(MOST, lies.value + (dt / SETTLES) * Math.min(1, player.speed / 15));
  }

  /** From roof and tail, left behind by the car and thrown to the outside of the bend. */
  private fly({ position: at, velocity: v, latAccel, speed }: VehicleTelemetry, count: number): void {
    const { puffs } = this.stage;
    const n = puffs.next;
    const pace = Math.max(speed, 1);
    const [fx, fz] = [v.x / pace, v.z / pace];
    const out = -Math.sign(latAccel);
    for (let i = 0; i < count; i++) {
      const back = Math.random() * 2.2, side = (Math.random() - 0.5) * 1.3 + out * 0.3, push = out * (1.5 + Math.random() * 3);
      Object.assign(n, {
        x: at.x - fx * back - fz * side, y: at.y + 0.85 + Math.random() * 0.4, z: at.z - fz * back + fx * side,
        vx: v.x * 0.62 - fz * push, vy: 0.8 + Math.random() * 1.6, vz: v.z * 0.62 + fx * push,
        size: 0.22 + Math.random() * 0.4, opacity: 0.8, age: 0, scale: 0.8 + Math.random() * 0.5, ground: at.y, slopeX: 0, slopeZ: 0,
      });
      puffs.emit(PUFFS.powder);
    }
  }
}
