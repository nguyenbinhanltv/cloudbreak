import { PAINTS, VEHICLES, type VehicleSpec } from '../config/VehicleConfig';
import { soakOf } from '../config/WeatherPresets';
import { RoadWeather } from '../features/dynamic-weather/RoadWeather';
import { createRandom } from '../world/road/noise';
import type { EventBus } from '../core/EventBus';
import type {
  DriverInput,
  EventSink,
  GameEventMap,
  GameEventName,
  RaceConfig,
  RacePhase,
  RaceResults,
  RaceSnapshot,
  RacerSnapshot,
  RawInput,
  Settings,
  TrackRecord,
} from '../core/types';
import { FEATURE_FLAGS } from '../features/flags';
import type { Dash } from '../features/telemetry/TelemetryPanel';
import { RaceRules } from '../features/RaceRules';
import { Band } from '../features/rivals/Band';
import { Temper } from '../features/rivals/Temper';
import { FULL_START } from '../features/service/Service';
import { counts, STEPS, tuned } from '../features/setup/setup';
import { paceOn } from '../features/tyres/Tyres';
import { overlaps, resolveVehicleCollisions, Vehicle } from '../vehicle/Vehicle';
import { VehicleController } from '../vehicle/VehicleController';
import type { RoadPath } from '../world/RoadPath';
import { headingOf } from '../camera/ChaseCamera';
import { CheckpointSystem } from './CheckpointSystem';
import { OpponentAI, PERSONALITIES } from './OpponentAI';
import { carFor, mixField } from './field';
import { OvertakeSystem } from './OvertakeSystem';
import { lineOf } from './RacingLine';
import { SnowHunt } from './SnowHunt';

const COUNTDOWN = 3;
const GRID_GAP = 7.5;
/** Metres before the end of the run-off: where the winner stops, and where a free drive goes back to the start. */
const STOP_BEFORE_END = 75;
const TURN_BEFORE_END = 130;
/** Share of the best possible speed at which the avalanche of the snow mode comes down the road. */
export const FAIR = 0.78;
const DEG = 180 / Math.PI;

interface Entry {
  vehicle: Vehicle;
  /** Id of the personality, or 'player'. */
  driver: string;
  name: string;
  paintHex: string;
  ai: OpponentAI | null;
  finishTime: number | null;
  /** When the car first passed the last checkpoint: the final sector begins there. */
  sprintFrom: number | null;
  position: number;
  /** Seconds during which the car passes through others: after a respawn, and when a rival cannot get past somebody. */
  ghost: number;
  row: RacerSnapshot;
}

/** Forwards to the bus unless the race is being played out silently after the player has finished. */
class Gate implements EventSink {
  muted = false;
  constructor(private readonly bus: EventBus) {}
  emit<K extends GameEventName>(name: K, payload: GameEventMap[K]): void {
    if (!this.muted) this.bus.emit(name, payload);
  }
}

function shuffled<T>(list: readonly T[], random: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Runs one race from the grid to the results: cars, drivers, clock, order, checkpoints, finish and respawns. */
export class RaceManager {
  phase: RacePhase = 'intro';
  /** Seconds since the start signal; negative during the countdown. */
  time = 0;
  readonly entries: Entry[] = [];
  /** Where the player's car stands on the grid. */
  private readonly slot: number;
  readonly player: Vehicle;
  /** The computer drives the player's car (tests, demo). */
  autoDrive = false;
  readonly snapshot: RaceSnapshot;
  /** The snow mode: heaps, trails and the avalanche. */
  readonly hunt: SnowHunt | null;
  /** What src/features adds to the driving, null where nobody else drives. */
  readonly rules: RaceRules | null;
  private readonly band: Band | null;

  private readonly gate: Gate;
  private readonly controller: VehicleController;
  /** What the player's hands and car do, for the race display. */
  readonly dash: Dash;
  private readonly checkpoints: CheckpointSystem;
  private readonly overtakes: OvertakeSystem;
  private readonly cars: Vehicle[];
  private readonly colliding: Vehicle[] = [];
  /** Null while the road stays as wet as it is. */
  readonly weather: RoadWeather | null;
  private readonly autopilot: OpponentAI;
  private readonly hold: DriverInput = { throttle: 0, brake: 1, steer: 0, drift: false, nitro: false };
  private readonly unsubscribe: (() => void)[] = [];
  private lastBeep = COUNTDOWN + 1;
  private playerPosition = 0;
  private stats = { topSpeed: 0, drift: 0, air: 0, overtakes: 0, collisions: 0, score: 0 };
  private liveDrift = 0;
  /** The furthest station so far. Only new road pays drift points, or one bend driven up and down again and again would win. */
  private furthest = 0;

  constructor(
    private readonly path: RoadPath,
    events: EventBus,
    readonly config: RaceConfig,
    private settings: Settings,
    best: TrackRecord | null,
    /** How wet the weather makes this road; a place may have its own idea of rain. */
    soak = soakOf(config.weatherId),
  ) {
    this.gate = new Gate(events);
    const spec = VEHICLES.find((v) => v.id === config.vehicleId) ?? VEHICLES[0];
    const solo = config.mode !== 'quick' && config.mode !== 'championship';
    const known = config.season?.field;
    const rivals = known?.length ?? (solo ? 0 : Math.max(0, Math.min(PERSONALITIES.length, config.opponents)));
    // The line and its speeds are found for the road as it is at the start.
    this.weather = RoadWeather.of(config, path, soak);
    const { weather } = this;
    const wetnessAt = weather ? (s: number): number => weather.wetnessAt(s) : (s: number): number => Math.min(1, path.lookup(path.wetness, s) * soak);
    const make = (id: number, isPlayer: boolean, s: VehicleSpec): Vehicle =>
      new Vehicle({ id, isPlayer, spec: s, path, events: this.gate, wetnessAt });

    // Another road or another draw brings other company in another order. The difficulty has no say in it: it makes
    // the same drivers faster.
    const draw = config.season?.seed ?? [...path.def.id].reduce((n, c) => Math.imul(n, 31) + c.charCodeAt(0), config.draw ?? 0) >>> 0;
    const random = createRandom(draw);
    const car = counts(config.mode) ? tuned(spec, config.setup) : spec;
    const line = lineOf(path, car, soak);
    // The player starts at the back of the grid: the race is about coming through.
    this.player = make(0, true, car);
    const playerPaint = PAINTS.find((p) => p.id === config.paintId) ?? PAINTS[0];
    const free = PAINTS.filter((p) => p.id !== playerPaint.id && !p.saola);
    const drivers = mixField(shuffled(PERSONALITIES, random), spec);
    const forms = shuffled([...Array(rivals).keys()], random);
    const tempers: { vehicle: Vehicle; temper: Temper }[] = [];
    for (let i = 0; i < rivals; i++) {
      const rival = known?.[i];
      const personality = PERSONALITIES.find((p) => p.id === rival?.driver) ?? drivers[i];
      // Everybody drives what suits him.
      const rivalSpec = (rival && VEHICLES.find((v) => v.id === rival.vehicleId)) ?? carFor(personality.id, spec);
      const vehicle = make(i + 1, false, rivalSpec);
      const temper = Temper.of(personality, config.difficulty, path, draw + i * 77);
      if (temper) tempers.push({ vehicle, temper });
      const ai = new OpponentAI({
        vehicle, path, line: lineOf(path, rivalSpec, soak), difficulty: config.difficulty, seed: draw + i * 77, temper,
        personality, form: forms[i] / Math.max(1, rivals - 1),
      });
      this.place(vehicle, i);
      this.entries.push(this.entry(vehicle, ai.name, rival?.paintHex ?? free[i % free.length].hex, ai));
    }
    this.place(this.player, rivals);
    this.slot = this.player.physics.s;
    this.entries.push(this.entry(this.player, 'Player', playerPaint.hex, null));
    this.cars = this.entries.map((e) => e.vehicle);
    this.autopilot = new OpponentAI({
      vehicle: this.player, path, line, personality: PERSONALITIES[0], difficulty: 'easy', seed: 5,
    });
    this.controller = new VehicleController(this.player, path);
    this.dash = { car: this.player.telemetry, hands: 0 };
    // The record of a drift challenge is the run with the most points; its times are no measure for this one.
    const reference = config.mode === 'drift' || config.mode === 'snow' ? null : best;
    this.checkpoints = new CheckpointSystem(path, this.gate, reference);
    this.overtakes = new OvertakeSystem(this.gate);
    this.rules = RaceRules.of(this.gate, this.cars.length);
    if (config.setup && car !== spec) this.rules?.tyres?.fit(this.player.id, config.setup.tyres / STEPS);
    for (const { vehicle, driver, ai } of this.entries) {
      const car = config.season?.cars?.[driver];
      if (!car) continue;
      this.rules?.prepare(vehicle.id, car);
      vehicle.setEnergy(car.energy);
      if (ai) ai.tires = paceOn(car.wear);
    }
    this.band = FEATURE_FLAGS.F04B_RUBBER_BAND && config.mode === 'quick' && tempers.length > 0 ? new Band(tempers, this.player, path.def.length) : null;
    this.hunt = config.mode === 'snow' ? new SnowHunt(path, this.gate, this.player, config.draw ?? 0, (s) => line.speedAt(s) * FAIR, Math.random, config.kind) : null;
    if (this.hunt) this.hunt.tet = typeof config.tet === 'number';
    this.snapshot = {
      phase: 'intro', mode: config.mode, time: 0, bestTime: reference?.time ?? null, position: rivals + 1,
      racers: this.entries.map((e) => e.row), progress: 0, distance: 0, length: path.def.length, speedKmh: 0, gear: 1, rpm: 0,
      energy: this.player.nitro.energy, boostLevel: 0, boostReady: 0, drifting: false, driftDistance: 0, driftAngle: 0, driftScore: 0,
      driftTarget: config.mode === 'drift' ? path.def.driftTarget : null, hunt: this.hunt?.snapshot ?? null,
      condition: this.rules?.condition() ?? null, delta: null, wrongWay: false,
    };
    this.watch(events);
    this.rank(false);
  }

  private entry(vehicle: Vehicle, name: string, paintHex: string, ai: OpponentAI | null): Entry {
    vehicle.setEnergy(FULL_START);
    return {
      vehicle, driver: ai?.personality.id ?? 'player', name, paintHex, ai, finishTime: null, sprintFrom: null, position: 1, ghost: 0,
      row: { id: vehicle.id, name, isPlayer: vehicle.isPlayer, colorHex: paintHex, x: 0, z: 0, heading: 0, distance: 0, position: 1, finishTime: null },
    };
  }

  /** Two columns, staggered; slot 0 is pole position. */
  private place(vehicle: Vehicle, slot: number): void {
    vehicle.reset(-5.5 - slot * GRID_GAP, slot % 2 ? 2.9 : -2.9, 0);
    vehicle.interpolate(1);
  }

  private watch(events: EventBus): void {
    const me = this.player.id;
    this.unsubscribe.push(
      events.on('drift:end', (e) => {
        if (e.vehicle !== me) return;
        this.stats.drift += e.distance;
        this.closeDrift(e.clean);
      }),
      events.on('land', (e) => {
        if (e.vehicle === me) this.stats.air += e.airTime;
      }),
      // Places gained, not rewards: a pass after a touch pays no boost, but the results still count it.
      events.on('position', (e) => {
        this.stats.overtakes += Math.max(0, e.previous - e.position);
      }),
      events.on('collision', (e) => {
        if (e.vehicle !== me) return;
        if (e.impact > 2.5) this.stats.collisions++;
        this.hunt?.bumped(e.impact);
      }),
    );
  }

  setSettings(settings: Settings): void {
    this.settings = settings;
  }

  /** Points become final with the end of a slide: more for a clean one, less after a wall. */
  private closeDrift(clean: boolean): void {
    this.stats.score += this.liveDrift * (clean ? 1.25 : 0.6);
    this.liveDrift = 0;
  }

  startCountdown(): void {
    this.phase = 'countdown';
    this.time = -COUNTDOWN - 0.4;
  }

  /** One fixed simulation step. */
  fixed(dt: number, raw: RawInput): void {
    if (this.phase === 'countdown' || this.phase === 'racing' || this.phase === 'finished') this.time += dt;
    if (this.phase === 'countdown') this.countdown();
    if (this.weather?.update(this.time, this.entries)) this.gate.emit('rain', { time: this.time });
    const racing = this.phase === 'racing' || this.phase === 'finished';
    const input = this.controller.update(dt, raw, this.settings.controls);
    this.colliding.length = 0;
    for (const e of this.entries) {
      // The protection does not end inside another car: they would fly apart.
      if (e.ghost > dt || !this.cars.some((other) => other !== e.vehicle && overlaps(e.vehicle.physics, other.physics))) e.ghost = Math.max(0, e.ghost - dt);
      if (e.ai?.jammed) e.ghost = Math.max(e.ghost, 0.5);
      let drive: DriverInput;
      if (!racing) {
        // Revving on the grid: the engine answers, the brakes hold the car.
        this.hold.throttle = e.ai ? 0.35 + 0.3 * Math.sin(this.time * 5 + e.vehicle.id * 2) : input.throttle;
        drive = this.hold;
      } else if (e.finishTime !== null) drive = this.coolDown(dt, e);
      else if (e.ai) drive = e.ai.update(dt, this.cars);
      else drive = this.autoDrive ? this.autopilot.update(dt, this.cars) : input;
      if (e.vehicle === this.player) this.dash.hands = drive.steer;
      e.vehicle.step(dt, drive);
      if (e.ghost === 0) this.colliding.push(e.vehicle);
    }
    resolveVehicleCollisions(this.colliding, this.gate);
    if (!racing) return;
    this.rules?.update(dt, this.cars, this.colliding, this.phase === 'racing');
    this.band?.update(dt, this.phase === 'racing');

    const { length, checkpoints } = this.path.def;
    const sprint = checkpoints[checkpoints.length - 1] ?? 0;
    for (const e of this.entries) {
      e.vehicle.interpolate(1);
      const t = e.vehicle.telemetry;
      if (e.sprintFrom === null && t.s >= sprint) e.sprintFrom = this.time - (t.s - sprint) / Math.max(1, t.forwardSpeed);
      if (e.finishTime === null && t.s >= length && this.config.mode !== 'free') {
        // Time at the line itself, not at the end of the step that crossed it.
        e.finishTime = this.time - (t.s - length) / Math.max(1, t.forwardSpeed);
        this.rank(false);
        this.gate.emit('finish', { vehicle: e.vehicle.id, time: e.finishTime, position: e.position });
        if (e.vehicle === this.player) this.phase = 'finished';
      }
    }
    const p = this.player.telemetry;
    if (this.phase === 'racing') {
      this.overtakes.update(dt, this.cars);
      this.checkpoints.update(dt, p, this.time);
      this.hunt?.update(dt, this.time);
      this.stats.topSpeed = Math.max(this.stats.topSpeed, p.speed * 3.6);
      if (p.drifting && p.s > this.furthest) this.liveDrift += p.speed * dt * (0.4 + Math.min(1.4, (Math.abs(p.slipAngle) * DEG) / 18));
      this.furthest = Math.max(this.furthest, p.s);
      if (this.config.mode === 'free' && p.s > this.path.sMax - TURN_BEFORE_END) this.respawn(this.player, 0, 0);
    }
    this.rank(true);
  }

  private countdown(): void {
    const left = Math.ceil(-this.time);
    if (left < this.lastBeep && left <= COUNTDOWN && left > 0) {
      this.lastBeep = left;
      this.gate.emit('countdown', { value: left as 1 | 2 | 3 });
    }
    if (this.time >= 0) {
      this.phase = 'racing';
      this.gate.emit('countdown', { value: 0 });
      this.gate.emit('race:start', { time: 0 });
    }
  }

  /** After the line: keep to the road and brake to a stop well inside the run-off. */
  private coolDown(dt: number, e: Entry): DriverInput {
    const drive = (e.ai ?? this.autopilot).update(dt, this.cars);
    const t = e.vehicle.telemetry;
    const stop = this.path.sMax - STOP_BEFORE_END - e.position * 15;
    const room = Math.max(1, stop - t.s);
    const need = (t.speed * t.speed) / (2 * room);
    drive.nitro = false;
    drive.drift = false;
    drive.throttle = need < 1.5 && t.speed < 24 && room > 30 ? 0.35 : 0;
    drive.brake = t.speed < 0.6 ? 0 : Math.min(1, need / 15);
    if (room <= 2) {
      drive.brake = t.forwardSpeed > 0.3 ? 1 : 0;
      drive.throttle = 0;
    }
    return drive;
  }

  private rank(announce: boolean): void {
    const order = [...this.entries].sort((a, b) => {
      if (a.finishTime !== null || b.finishTime !== null) return (a.finishTime ?? Infinity) - (b.finishTime ?? Infinity);
      return b.vehicle.telemetry.s - a.vehicle.telemetry.s;
    });
    order.forEach((e, i) => (e.position = i + 1));
    const mine = this.entries[this.entries.length - 1].position;
    if (announce && this.playerPosition && mine !== this.playerPosition && this.phase === 'racing' && this.time > 1.5) {
      this.gate.emit('position', { position: mine, previous: this.playerPosition });
    }
    this.playerPosition = mine;
  }

  respawnPlayer(): void {
    if (this.phase !== 'racing') return;
    const { safeS } = this.checkpoints;
    // Around the start the car comes back at rest and behind its place: for a moment it passes through others, and a reset must not
    // be a better start.
    const start = safeS < 15;
    // Slowly enough that even the tightest hairpin is quicker on the brakes than with this key.
    this.respawn(this.player, start ? Math.max(safeS, this.slot) - 3 : safeS - 4, start ? 0 : 6);
    // The slide it breaks off has no end of its own.
    this.closeDrift(false);
    this.checkpoints.turnedRound();
  }

  private respawn(vehicle: Vehicle, s: number, speed: number): void {
    // Not onto a ramp, and not into the back of a rival.
    for (const r of this.path.def.ramps) if (s > r.from - 26 && s < r.to + 3) s = r.from - 28;
    vehicle.reset(s, 0, speed);
    vehicle.interpolate(1);
    this.entries.find((e) => e.vehicle === vehicle)!.ghost = 2.2;
    this.controller.reset();
    this.gate.emit('respawn', { vehicle: vehicle.id });
  }

  /** Interpolates every car and refreshes the HUD snapshot. */
  frame(alpha: number): void {
    for (const e of this.entries) {
      e.vehicle.interpolate(alpha);
      const t = e.vehicle.telemetry;
      const r = e.row as RacerSnapshot;
      r.x = t.position.x;
      r.z = t.position.z;
      r.heading = headingOf(t.quaternion);
      r.distance = Math.max(0, Math.min(this.path.def.length, t.s));
      r.position = e.position;
      r.finishTime = e.finishTime;
    }
    const t = this.player.telemetry;
    const me = this.entries[this.entries.length - 1];
    const s = this.snapshot;
    s.phase = this.phase;
    s.time = Math.max(0, me.finishTime ?? this.time);
    s.position = me.position;
    s.distance = me.row.distance;
    s.progress = s.distance / s.length;
    s.speedKmh = t.speed * 3.6;
    s.gear = t.gear;
    s.rpm = t.rpm;
    s.energy = t.energy;
    s.boostLevel = t.boostLevel;
    s.boostReady = this.player.nitro.ready(t.energy);
    s.drifting = t.drifting;
    s.driftDistance = t.driftDistance;
    s.driftAngle = Math.abs(t.slipAngle) * DEG;
    s.driftScore = Math.round(this.stats.score + this.liveDrift);
    s.wrongWay = this.checkpoints.wrongWay;
    if (s.condition) this.rules!.report(this.player.id, s.condition);
  }

  /** Plays the rest of the race without showing it, so that every rival gets a real finishing time. */
  settle(maxSeconds = 90): void {
    this.gate.muted = true;
    const idle: RawInput = { throttle: 0, brake: 0, steer: 0, analogSteer: false, drift: false, nitro: false };
    // Nobody sees it, so twice the usual step will do: the picture stands still for half as long.
    for (let i = 0; i < maxSeconds * 60 && this.entries.some((e) => e.finishTime === null); i++) this.fixed(1 / 60, idle);
    this.gate.muted = false;
  }

  results(previous: TrackRecord | null, isRecord: boolean): RaceResults {
    const me = this.entries[this.entries.length - 1];
    const time = me.finishTime ?? this.time;
    const m = this.path.def.medals;
    const hunt = this.hunt?.results(time) ?? null;
    const order = [...this.entries].sort((a, b) => a.position - b.position);
    return {
      config: this.config,
      trackName: this.path.def.name,
      position: me.position,
      time,
      previousBest: previous?.time ?? null,
      isRecord,
      medal: hunt ? hunt.medal : this.config.mode === 'drift' ? null : time <= m.gold ? 'gold' : time <= m.silver ? 'silver' : time <= m.bronze ? 'bronze' : null,
      topSpeedKmh: this.stats.topSpeed,
      driftMeters: this.stats.drift,
      airTime: this.stats.air,
      overtakes: this.stats.overtakes,
      collisions: this.stats.collisions,
      driftScore: Math.round(this.stats.score + this.liveDrift),
      driftTarget: this.config.mode === 'drift' ? this.path.def.driftTarget : null,
      previousDriftScore: this.config.mode === 'drift' ? (previous?.driftScore ?? null) : null,
      hunt,
      previousPoints: hunt ? (previous?.points ?? null) : null,
      standings: order.map((e) => ({
        driver: e.driver, name: e.name, isPlayer: e.vehicle.isPlayer, colorHex: e.paintHex, time: e.finishTime, vehicleName: e.vehicle.spec.name,
        sprint: e.finishTime === null || e.sprintFrom === null ? null : e.finishTime - e.sprintFrom,
        ...(this.rules?.damage && { worn: this.rules.wornOf(e.vehicle.id) }),
      })),
    };
  }

  /** The player's own time, null until the line is crossed. */
  get finishTime(): number | null {
    return this.entries[this.entries.length - 1].finishTime;
  }

  get splits(): readonly number[] {
    return this.checkpoints.splits;
  }

  dispose(): void {
    for (const off of this.unsubscribe) off();
  }
}
