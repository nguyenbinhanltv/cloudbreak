/** Shared pieces of the headless driving simulations: test tracks, an event recorder and small helpers. */
import { VEHICLES, type VehicleSpec } from '../src/config/VehicleConfig';
import { soakOf } from '../src/config/WeatherPresets';
import type { Difficulty, DriverInput, EventSink, GameEventMap, GameEventName, RawInput } from '../src/core/types';
import { RaceRules } from '../src/features/RaceRules';
import { Temper } from '../src/features/rivals/Temper';
import { OpponentAI, PERSONALITIES } from '../src/racing/OpponentAI';
import { OvertakeSystem } from '../src/racing/OvertakeSystem';
import { RacingLine } from '../src/racing/RacingLine';
import { HaiVan } from '../src/tracks/HaiVan';
import type { TrackDefinition } from '../src/tracks/types';
import { resolveVehicleCollisions, Vehicle } from '../src/vehicle/Vehicle';
import { VehicleController } from '../src/vehicle/VehicleController';
import { RoadPath } from '../src/world/RoadPath';

export const DT = 1 / 120;
export const KMH = 3.6;
export const DEG = 180 / Math.PI;
export const NEUTRAL: Readonly<DriverInput> = { throttle: 0, brake: 0, steer: 0, drift: false, nitro: false };

/** A dry, level road with nothing on it unless `o` says otherwise. */
export function testTrack(o: Partial<TrackDefinition> & { half?: number } = {}): TrackDefinition {
  const length = o.length ?? 4000;
  const half = o.half ?? 7;
  return {
    ...HaiVan, id: 'test', length, leadIn: 100, runOff: 400, startHeadingDeg: 0, startElevation: 0,
    bends: [], grade: [[0, 0]], width: [{ s: 0, left: half, right: half }], ramps: [], checkpoints: [], barriers: [], props: [],
    zones: [{ id: 'z', name: { en: 'z', vi: 'z' }, from: -100, to: length + 400, canopy: 0, mist: 0, wetness: 0, uphill: 'left' }],
    ...o,
  };
}

/** A constant-radius bend that goes on for as long as a test needs. */
export function circleTrack(radius: number, dir: 'L' | 'R' = 'L', half = 7): TrackDefinition {
  return testTrack({ length: 6000, half, bends: [{ from: 60, to: 6300, dir, radius, ease: 60 }] });
}

export type RecordedEvent = { [K in GameEventName]: { name: K; time: number; data: GameEventMap[K] } }[GameEventName];

export class Recorder implements EventSink {
  time = 0;
  readonly log: RecordedEvent[] = [];
  emit<K extends GameEventName>(name: K, payload: GameEventMap[K]): void {
    this.log.push({ name, time: this.time, data: payload } as RecordedEvent);
  }
  of<K extends GameEventName>(name: K): { time: number; data: GameEventMap[K] }[] {
    return this.log.filter((e) => e.name === name) as unknown as { time: number; data: GameEventMap[K] }[];
  }
}

export interface Bench {
  path: RoadPath;
  car: Vehicle;
  events: Recorder;
  /** Steps the car for `seconds`; stops early when `each` returns false. Returns the simulated time. */
  run(seconds: number, input: (t: number) => Partial<DriverInput>, each?: (t: number) => boolean | void): number;
}

/** One car on one road, the SAO LA unless another is named. */
export function bench(def: TrackDefinition, start: { s?: number; d?: number; speed?: number; energy?: number; spec?: VehicleSpec } = {}, wet = 0): Bench {
  const path = new RoadPath(def);
  const events = new Recorder();
  const car = new Vehicle({ id: 0, isPlayer: true, spec: start.spec ?? VEHICLES[0], path, events, wetnessAt: () => wet });
  car.reset(start.s ?? 0, start.d ?? 0, start.speed ?? 0);
  car.setEnergy(start.energy ?? 0);
  const drive: DriverInput = { ...NEUTRAL };
  return {
    path, car, events,
    run(seconds, input, each) {
      const steps = Math.round(seconds / DT);
      for (let i = 0; i < steps; i++) {
        events.time += DT;
        car.step(DT, Object.assign(drive, NEUTRAL, input(i * DT)));
        if (each?.((i + 1) * DT) === false) return (i + 1) * DT;
      }
      return steps * DT;
    },
  };
}

/** Sends a car off at an angle to where it points, degrees, positive = left. */
export function launch(car: Vehicle, degrees: number, speed: number): void {
  const p = car.physics;
  p.yaw += degrees / DEG;
  p.vx = -Math.sin(p.yaw) * speed;
  p.vz = -Math.cos(p.yaw) * speed;
  // The chassis lies on the road as before, seen from the new heading.
  const { slopeF, slopeR } = p;
  const turn = degrees / DEG;
  p.slopeF = slopeF * Math.cos(turn) - slopeR * Math.sin(turn);
  p.slopeR = slopeR * Math.cos(turn) + slopeF * Math.sin(turn);
  p.vy = p.slopeF * speed;
  p.resync();
}

/** Puts back the speed that a manoeuvre costs, so that a measurement sees one speed only. */
export function keepSpeed(car: Vehicle, speed: number): void {
  const p = car.physics;
  const k = speed / p.speed;
  p.vx *= k;
  p.vz *= k;
  p.derive();
}

/** Largest distance of any body corner beyond the barrier faces, metres. */
export function overshoot(path: RoadPath, car: Vehicle): number {
  const p = car.physics;
  const c = { s: 0, d: 0 };
  let worst = -Infinity;
  for (const f of [-1, 1]) {
    for (const r of [-1, 1]) {
      const a = f * p.halfLength - p.setback;
      const b = r * p.halfWidth;
      path.project(p.x - Math.sin(p.yaw) * a + Math.cos(p.yaw) * b, p.z - Math.cos(p.yaw) * a - Math.sin(p.yaw) * b, p.s + a, c);
      const e = path.def.shoulder;
      worst = Math.max(worst, c.d - path.lookup(path.halfRight, c.s) - e, -c.d - path.lookup(path.halfLeft, c.s) - e);
    }
  }
  return worst;
}

export const pad = (v: number | string, width = 7, digits = 1): string => (typeof v === 'number' ? v.toFixed(digits) : v).padStart(width);

/** What a keyboard human trusts a slide to hold, against plain grip. */
const SLIDE = 1.08;

/**
 * A person at a keyboard: sees the car as it was 180 ms ago, steers with three positions only, holds and releases keys
 * for at least 60 ms, brakes and boosts with on/off keys, drifts the tight bends. Knows the road, not the exact line.
 * Goes round slower cars on the nearer side and lifts when it is boxed in.
 */
export class KeyboardHuman {
  readonly controller: VehicleController;
  private readonly raw: RawInput = { throttle: 0, brake: 0, steer: 0, analogSteer: false, drift: false, nitro: false };
  private readonly limits: Float64Array;
  private readonly memory: { s: number; d: number; course: number; rate: number; v: number }[] = [];
  private keyTime = 1;
  private readonly controls = { autoAccelerate: false, steerAssist: 0, touchOpacity: 1, touch: null };

  constructor(
    private readonly car: Vehicle,
    private readonly path: RoadPath,
    private readonly line: RacingLine,
    private readonly o: { corner: number; brake: number; drift: boolean; assist?: number; reaction?: number; /** Has never found the brake: foot down all the way, and no drifting. */ flat?: boolean },
  ) {
    this.controller = new VehicleController(car, path);
    this.controls.steerAssist = o.assist ?? 0;
    // Whoever drifts knows that a slide holds more than plain grip.
    const tight = path.def.bends.filter((b) => Math.min(b.radius, b.radiusEnd ?? b.radius) < 130);
    this.limits = line.limits({ corner: o.corner, brake: o.brake, cornerAt: (s) => (o.drift && tight.some((b) => s > b.from && s < b.to) ? SLIDE : 1) });
  }

  update(dt: number, cars: readonly Vehicle[] = []): DriverInput {
    const { car, line, raw, path } = this;
    const p = car.physics;
    this.memory.push({ s: p.s, d: p.d, course: p.roadAngle - p.slip, rate: p.yawRate, v: p.speed });
    const delay = Math.round((this.o.reaction ?? 0.18) / dt);
    const seen = this.memory[Math.max(0, this.memory.length - 1 - delay)];
    if (this.memory.length > delay + 1) this.memory.shift();
    const { v } = seen;

    // Where the car will be when the hands have moved, and the point on the road the eyes are on.
    const lead = this.o.reaction ?? 0.18;
    const s = seen.s + v * lead;
    const turned = (seen.rate - v * path.curvatureAt(seen.s)) * lead;
    const course = seen.course + turned;
    const d = seen.d - v * Math.sin(seen.course + turned / 2) * lead;
    const reach = Math.max(9, v * 0.62);
    const eye = { x: 0, y: 0, z: 0 };
    const spot = { x: 0, y: 0, z: 0 };
    path.toWorld(s, d, eye);
    let target = line.offsetAt(s + reach) * 0.92;
    let held = Infinity;
    for (const other of cars) {
      const o = other.physics;
      const gap = o.s - p.s;
      if (other === car || gap < -5 || gap > 10 + v * 0.8 || Math.abs(target - o.d) > 2.5) continue;
      const free = path.lookup(path.halfRight, o.s) - 1.2;
      const right = o.d + 2.7 > free || (o.d - 2.7 > -free && d < o.d) ? -1 : 1;
      target = o.d + right * 2.7;
      if (Math.abs(o.d - p.d) < 2.1 && gap > 2) held = Math.min(held, o.speed + Math.max(0, gap - 6) * 1.2);
    }
    path.toWorld(s + reach, target, spot);
    const heading = path.lookup(path.heading, s) + course;
    const right = (spot.x - eye.x) * Math.cos(heading) - (spot.z - eye.z) * Math.sin(heading);
    const need = (2 * right) / (reach * reach);
    let want = need / p.steerLimit(Math.max(v, 6), -Math.sign(need));
    if (car.drift.blend > 0.4) {
      const { cornering, neutralPull } = car.spec.tuning.drift;
      const share = (-need * car.drift.turn * v * v) / (p.grip * cornering);
      want = -Math.max(-1, Math.min(1, (share - neutralPull) / (1 - neutralPull))) * car.drift.turn;
    }

    // The thumb: press while the wheel is short of what the eyes ask for, let go when it is past.
    this.keyTime += dt;
    if (this.keyTime > 0.06) {
      const wheel = this.wheel;
      let key = 0;
      if (want > 0.08 && want > wheel + (raw.steer > 0 ? -0.05 : 0.1)) key = 1;
      else if (want < -0.08 && want < wheel - (raw.steer < 0 ? -0.05 : 0.1)) key = -1;
      if (key !== raw.steer) {
        raw.steer = key;
        this.keyTime = 0;
      }
    }

    const limit = Math.min(held, line.read(this.limits, s + v * 0.1));
    raw.brake = v > limit + (raw.brake ? -0.5 : 1.2) ? 1 : 0;
    raw.throttle = raw.brake || (v > limit - 0.3 && !car.drift.active) ? 0 : 1;
    if (this.o.flat) [raw.throttle, raw.brake] = [1, 0];

    // Drift the tight bends: button down at turn-in, up when the nose looks out of the bend.
    let left = 0;
    for (let q = s; q < s + 160; q += 5) {
      const k = path.curvatureAt(q);
      if (q > s + 25 && Math.abs(k) < 0.002) break;
      left += Math.abs(k) * 5;
    }
    const tight = Math.abs(path.curvatureAt(s + v * 0.15)) > 1 / 130;
    const { minSpeed, dropSpeed } = car.spec.tuning.drift;
    raw.drift = this.o.drift && !this.o.flat && (car.drift.active ? left > 0.2 && v > dropSpeed + 3.5 : tight && left > 0.7 && v > minSpeed + 2.55 && Math.abs(this.wheel) > 0.3);

    let open = 0;
    while (open < 3 && line.read(this.limits, s + (v + 4) * open) > v + 3) open += 0.25;
    raw.nitro = car.nitro.level > 0 ? open > 0.4 && held > v : car.nitro.energy > (s > this.path.def.length - 600 ? 14 : car.spec.tuning.boost.need[1] + 1) && open > 1.8 && !raw.drift && Math.abs(want) < 0.7 && held > v + 5;
    return this.controller.update(dt, raw, this.controls);
  }

  private get wheel(): number {
    return this.car.physics.steer;
  }
}

/** Keyboard humans of different skill: shares of grip and brakes they use. */
export const HUMANS = {
  beginner: { corner: 0.62, brake: 0.5, drift: false },
  average: { corner: 0.74, brake: 0.6, drift: true },
  good: { corner: 0.84, brake: 0.7, drift: true },
  excellent: { corner: 0.92, brake: 0.8, drift: true },
};

export interface RaceSetup {
  difficulty: Difficulty;
  /** Indices into PERSONALITIES, pole position first. */
  drivers: readonly number[];
  seed?: number;
  /** Puts a keyboard human at the back of the grid. */
  human?: ConstructorParameters<typeof KeyboardHuman>[3];
  path?: RoadPath;
  /** The line of the first car of VEHICLES, when it exists already. */
  line?: RacingLine;
  /** What each of the drivers sits in, and the human: the SAO LA when missing. */
  cars?: readonly VehicleSpec[];
  humanCar?: VehicleSpec;
  /** Lines that exist already, by car. */
  lines?: readonly (readonly [VehicleSpec, RacingLine])[];
  /** Wetness of the day, see soakOf(): that of the first weather when missing. */
  soak?: number;
}

export interface RaceEntry {
  name: string;
  car: Vehicle;
  drive: (dt: number) => DriverInput;
  /** Seconds at the finish line, NaN before. */
  time: number;
  /** Longest standstill, seconds below 3 m/s after the first seconds. */
  still: number;
  top: number;
}

/** A race on the grid, in the order and with the rules of RaceManager, without anything to look at. */
export class HeadlessRace {
  readonly events = new Recorder();
  readonly entries: RaceEntry[] = [];
  readonly path: RoadPath;
  time = 0;
  private readonly cars: Vehicle[];
  private readonly overtakes: OvertakeSystem;
  readonly rules: RaceRules | null;
  private readonly waiting: number[] = [];
  /** Where each car comes to rest after the finish line. */
  private readonly stops: number[] = [];
  private finished = 0;

  constructor({ difficulty, drivers, seed = 0, human, path = new RoadPath(HaiVan), line, lines: known = [], cars = [], humanCar = VEHICLES[0], soak = 1 }: RaceSetup) {
    this.path = path;
    const { events } = this;
    const lines = new Map([...known, ...(line ? [[VEHICLES[0], line] as const] : [])]);
    const lineOf = (spec: VehicleSpec): RacingLine => {
      if (!lines.has(spec)) lines.set(spec, new RacingLine(path, spec, soak));
      return lines.get(spec)!;
    };
    const make = (id: number, slot: number, spec: VehicleSpec): Vehicle => {
      const car = new Vehicle({ id, isPlayer: id === 0, spec, path, events, wetnessAt: (s) => Math.min(1, path.lookup(path.wetness, s) * soak) });
      car.reset(-5.5 - slot * 7.5, slot % 2 ? 2.9 : -2.9);
      car.setEnergy(30);
      return car;
    };
    const add = (name: string, car: Vehicle, drive: RaceEntry['drive']): void => {
      this.entries.push({ name, car, drive, time: NaN, still: 0, top: 0 });
      this.waiting.push(0);
    };
    drivers.forEach((p, i) => {
      const car = make(i + 1, i, cars[i] ?? VEHICLES[0]);
      const ai = new OpponentAI({ vehicle: car, path, line: lineOf(car.spec), personality: PERSONALITIES[p], difficulty, seed: 1000 + i * 77 + seed * 7919, temper: Temper.of(PERSONALITIES[p], difficulty, path, 1000 + i * 77 + seed * 7919) });
      add(ai.name, car, (dt) => ai.update(dt, this.cars));
    });
    if (human) {
      const car = make(0, drivers.length, humanCar);
      const bot = new KeyboardHuman(car, path, lineOf(humanCar), human);
      add('Bàn phím', car, (dt) => bot.update(dt, this.cars));
    }
    this.cars = this.entries.map((e) => e.car);
    this.overtakes = new OvertakeSystem(events);
    this.rules = RaceRules.of(events, this.cars.length);
  }

  /** Runs until everybody has finished or `limit` seconds are over. */
  run(limit = 200, each?: (race: HeadlessRace) => void): this {
    while (this.time < limit && this.entries.some((e) => Number.isNaN(e.time))) {
      this.step();
      each?.(this);
    }
    return this;
  }

  step(): void {
    this.time += DT;
    this.events.time = this.time;
    this.entries.forEach((e, i) => {
      const input = e.drive(DT);
      if (!Number.isNaN(e.time)) {
        // Over the line everybody rolls out to a place of his own, as in RaceManager.
        const { s, speed } = e.car.physics;
        input.throttle = 0;
        input.brake = speed > 0.6 ? Math.min(1, speed ** 2 / (30 * Math.max(1, this.stops[i] - s))) : 0;
        input.drift = input.nitro = false;
      }
      e.car.step(DT, input);
    });
    resolveVehicleCollisions(this.cars, this.events);
    this.rules?.update(DT, this.cars, this.cars);
    this.overtakes.update(DT, this.cars);
    this.entries.forEach((e, i) => {
      const { s, speed } = e.car.physics;
      e.top = Math.max(e.top, speed);
      if (!Number.isNaN(e.time)) return;
      this.waiting[i] = speed < 3 && this.time > 3 ? this.waiting[i] + DT : 0;
      e.still = Math.max(e.still, this.waiting[i]);
      if (s < this.path.def.length) return;
      e.time = this.time;
      this.stops[i] = this.path.sMax - 75 - 15 * ++this.finished;
    });
  }
}

/** One lap alone at the keyboard from the back of the grid, seconds. */
export function soloLap(path: RoadPath, spec: VehicleSpec, human: NonNullable<RaceSetup['human']>, soak = soakOf(path.def.weather), line = new RacingLine(path, spec, soak)): number {
  return new HeadlessRace({ difficulty: 'normal', drivers: [], human, humanCar: spec, path, soak, lines: [[spec, line]] }).run(path.def.length / 20).entries[0].time;
}

export interface BestLap {
  /** The quickest of all laps, of those at the keyboard, and of the computer drivers, seconds. */
  best: number;
  human: number;
  computer: number;
  /** Mean of the twelve quickest: hardly any luck in it. */
  typical: number;
  all: { who: string; time: number }[];
}

/**
 * What a car can do on a road in its own weather: alone from the back of the grid, driven by keyboard players who each react a little
 * differently and by all computer drivers. One driver alone says little, the best of many repeats to about half a percent.
 */
export function bestLap(path: RoadPath, spec: VehicleSpec, { soak = soakOf(path.def.weather), seeds = 3 } = {}): BestLap {
  const line = new RacingLine(path, spec, soak);
  const all: BestLap['all'] = [];
  const limit = path.def.length / 20;
  for (const skill of ['good', 'excellent'] as const) {
    for (let i = -2; i <= 2; i++) {
      const human = { ...HUMANS[skill], corner: HUMANS[skill].corner + i * 0.015, reaction: 0.18 + i * 0.008 };
      all.push({ who: skill, time: soloLap(path, spec, human, soak, line) });
    }
  }
  const human = Math.min(...all.map((l) => l.time));
  const drivers: number[] = [];
  for (let seed = 0; seed < seeds; seed++) {
    PERSONALITIES.forEach((p, who) => {
      const [e] = new HeadlessRace({ difficulty: 'expert', drivers: [who], seed, cars: [spec], path, soak, lines: [[spec, line]] }).run(limit).entries;
      drivers.push(e.time);
      all.push({ who: p.id, time: e.time });
    });
  }
  const computer = Math.min(...drivers);
  const quick = all.map((l) => l.time).sort((a, b) => a - b).slice(0, 12);
  return { best: Math.min(human, computer), human, computer, typical: quick.reduce((a, b) => a + b, 0) / quick.length, all };
}
