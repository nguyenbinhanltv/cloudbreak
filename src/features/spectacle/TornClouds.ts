import { Vector3 } from 'three';
import type { VehicleTelemetry } from '../../core/types';
import type { EffectsFrame } from '../../effects/EffectsSystem';
import { Pulse, clamp, mix, smoothstep } from '../../effects/fx-common';
import { PUFFS } from '../../effects/ParticleSystem';
import { AIR_TEARS } from '../../world/shaders/air';
import type { Air } from '../../world/atmosphere';
import type { Place, SessionFeature } from '../SessionFeatures';

/** Extinction per metre from which a bank counts as a cloud one can tear. */
const CLOUD = 0.006;
/** A tunnel stays open that many seconds behind a car and closes at this rate once the car is out, per second. */
const STAYS = 2.6;
const CLOSES = 0.42;
/** It opens that many metres before the nose, or the driver would sit in the cloud he tears. */
const AHEAD = 13;
/** Rivals further ahead of the player than this tear nothing that he could see. */
const SEEN = 170;

const forward = new Vector3();
const right = new Vector3();
const rnd = (a: number, b: number): number => a + (b - a) * Math.random();

/** What one car has torn open: an egg without cloud from where it is, or was last, to where it came from. */
class Tear {
  car: VehicleTelemetry | null = null;
  inside = false;
  /** 0..1 how open it is. */
  open = 0;
  /** Extinction of the cloud round the car. */
  thick = 0;
  speed = 0;
  burst = 0;
  private readonly front = new Vector3();
  private readonly tail = new Vector3();
  private readonly egg = { x: 0, y: 0, z: 0, heading: 0, length: 1, width: 1, height: 1 };

  begin(car: VehicleTelemetry): void {
    this.car = car;
    this.inside = false;
    this.open = this.thick = this.burst = 0;
  }

  /** Returns true when the car has just gone in. */
  follow(dt: number, air: Air): boolean {
    const car = this.car!;
    const { x, y, z } = car.position;
    const here = Math.max(air.thickness(x, y + 1, z), air.thickness(x + forward.x * 4, y + 1, z + forward.z * 4));
    const inside = here > CLOUD && car.speed > 8;
    const entered = inside && !this.inside && this.open < 0.3;
    this.inside = inside;
    if (inside) {
      if (entered) this.tail.copy(car.position);
      this.front.copy(car.position);
      this.thick = Math.max(here, this.thick * Math.exp(-dt * 1.2));
      this.speed = car.speed;
      this.open = Math.min(1, this.open + dt * 9);
      // The far end closes by itself: it follows at the length that stays open.
      const gap = this.tail.distanceTo(this.front);
      const stays = STAYS * car.speed;
      if (gap > stays) this.tail.lerp(this.front, 1 - stays / gap);
      forward.set(0, 0, -1).applyQuaternion(car.quaternion);
      this.egg.heading = Math.atan2(forward.x, -forward.z);
    } else this.open = Math.max(0, this.open - dt * CLOSES);
    this.burst = Math.max(0, this.burst - dt * 0.8);
    return entered;
  }

  write(air: Air, index: number): void {
    if (this.open <= 0) {
      air.setTear(index, null, 0);
      return;
    }
    const { egg, front, tail, open } = this;
    const ahead = AHEAD * (this.inside ? 1 : 0.5);
    const reach = front.distanceTo(tail) + ahead + 5;
    const sx = Math.sin(egg.heading);
    const sz = -Math.cos(egg.heading);
    egg.x = front.x + sx * (ahead - reach / 2);
    egg.z = front.z + sz * (ahead - reach / 2);
    egg.y = (front.y + tail.y) / 2;
    const wide = (2.4 + 0.045 * this.speed) * (1 + 0.9 * this.burst) * mix(0.55, 1, open);
    egg.length = reach / 2;
    egg.width = wide;
    egg.height = wide * 0.95;
    // More than the cloud holds: an egg takes away less towards its skin, and the middle has to be free.
    air.setTear(index, egg, 2.3 * this.thick * smoothstep(0, 0.55, open));
  }
}

/** Cars tear the clouds that stand on the road: a tunnel that closes slowly behind them, and rolling edges. */
export class TornClouds implements SessionFeature {
  private readonly tears = Array.from({ length: AIR_TEARS }, () => new Tear());
  private readonly pulses = this.tears.map(() => new Pulse());

  constructor(private readonly place: Place) {}

  start(): void {
    for (const tear of this.tears) tear.car = null;
  }

  onEvent(name: string, payload: unknown): void {
    if (name !== 'boost:level' && name !== 'respawn') return;
    const { vehicle, level } = payload as { vehicle: number; level?: number };
    for (const tear of this.tears) {
      if (tear.car?.id !== vehicle) continue;
      if (name === 'respawn') tear.begin(tear.car);
      else if (level === 3) tear.burst = 1;
    }
  }

  light(dt: number, { player, vehicles, reducedMotion }: EffectsFrame): void {
    const air = this.place.scene.fog as Air;
    this.choose(player, vehicles);
    for (let i = 0; i < this.tears.length; i++) {
      const tear = this.tears[i];
      const { car } = tear;
      if (!car) {
        air.setTear(i, null, 0);
        continue;
      }
      forward.set(0, 0, -1).applyQuaternion(car.quaternion);
      right.set(1, 0, 0).applyQuaternion(car.quaternion);
      if (dt > 0) {
        if (tear.follow(dt, air)) this.enter(car, tear.thick, reducedMotion);
        if (tear.inside) this.roll(dt, i, car, tear.thick);
      }
      if (tear.inside) this.lamps(car, tear.thick);
      tear.write(air, i);
    }
  }

  update(): void {
    // All of it happens in light().
  }

  dispose(): void {
    const air = this.place.scene.fog as Air | null;
    for (let i = 0; i < AIR_TEARS; i++) air?.setTear(i, null, 0);
  }

  /** The first place belongs to the player, the other to the rival next to him that is in a cloud or has just left one. */
  private choose(player: VehicleTelemetry, vehicles: readonly VehicleTelemetry[]): void {
    const [mine, other] = this.tears;
    if (mine.car !== player) mine.begin(player);
    if (other.car && (other.inside || other.open > 0.25) && vehicles.includes(other.car)) return;
    const air = this.place.scene.fog as Air;
    let best: VehicleTelemetry | null = null;
    let least = SEEN;
    for (const car of vehicles) {
      const far = Math.abs(car.s - player.s);
      if (car === player || far >= least || air.thickness(car.position.x, car.position.y + 1, car.position.z) <= CLOUD) continue;
      best = car;
      least = far;
    }
    if (best && best !== other.car) other.begin(best);
  }

  /** Nose into the cloud: it bursts outwards, and the driver feels and hears it. */
  private enter(car: VehicleTelemetry, thick: number, calm: boolean): void {
    const { effects, chase, events } = this.place;
    const force = smoothstep(18, 62, car.speed) * smoothstep(CLOUD, 0.03, thick);
    if (car.isPlayer && !calm) chase.kick(0.9 * force);
    if (force > 0.1) events.emit('moment', { vehicle: car.id, kind: 'cloud', force });
    const count = Math.round(26 * force * Math.min(1, effects.shared.amount));
    for (let i = 0; i < count; i++) this.puff(car, rnd(-2.5, 1), rnd(0, Math.PI), rnd(4, 11) * (0.4 + 0.6 * force), 0, 0.5 * force);
  }

  /** The air that the car pushes aside takes the edge of the cloud with it. */
  private roll(dt: number, index: number, car: VehicleTelemetry, thick: number): void {
    const force = clamp(thick / 0.05, 0, 1) * smoothstep(8, 40, car.speed);
    const { amount } = this.place.effects.shared;
    const pulse = this.pulses[index];
    pulse.start((14 + car.speed * 1.1) * force * Math.min(1, amount), dt);
    for (let f = pulse.next(); f >= 0; f = pulse.next()) this.puff(car, rnd(-0.5, 2.6), Math.random() < 0.5 ? rnd(0, 0.9) : Math.PI - rnd(0, 0.9), rnd(1.5, 5), (1 - f) * dt, 0.34 * force);
  }

  /** Tail lamps colour the walls. */
  private lamps(car: VehicleTelemetry, thick: number): void {
    const { glints } = this.place.effects.shared;
    const { dims } = car.spec;
    const red = (0.025 + 0.14 * car.brake) * clamp(thick / 0.05, 0, 1) * smoothstep(8, 40, car.speed);
    const back = (dims.setback ?? 0) + dims.length / 2 + 0.3;
    for (let side = -1; side < 2; side += 2) {
      const across = side * (dims.width / 2 + 0.25);
      glints.glow(
        car.position.x - forward.x * back + right.x * across, car.position.y + 0.85, car.position.z - forward.z * back + right.z * across,
        1.3, red, red * 0.07, red * 0.03,
      );
    }
  }

  /** `behind`: metres behind the middle of the car; `angle`: 0 to its right, half a turn to its left, in between over the roof. */
  private puff(car: VehicleTelemetry, behind: number, angle: number, push: number, age: number, opacity: number): void {
    const { puffs } = this.place.effects.shared;
    const n = puffs.next;
    const out = Math.cos(angle);
    const up = Math.sin(angle);
    const half = car.spec.dims.width / 2;
    n.ground = car.position.y;
    n.slopeX = n.slopeZ = 0;
    n.x = car.position.x - forward.x * behind + right.x * out * (half + 0.25);
    n.y = car.position.y + 0.45 + up * 1.1;
    n.z = car.position.z - forward.z * behind + right.z * out * (half + 0.25);
    const share = rnd(0.2, 0.42);
    n.vx = car.velocity.x * share + right.x * out * push;
    n.vy = car.velocity.y * share + up * push * 0.7 + 0.4;
    n.vz = car.velocity.z * share + right.z * out * push;
    n.size = rnd(0.35, 0.7);
    n.opacity = opacity;
    n.age = age;
    n.scale = rnd(0.8, 1.35);
    puffs.emit(PUFFS.cloud);
  }
}
