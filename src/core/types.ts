/**
 * Contracts between systems. Physics, rendering, UI, audio and effects only meet through these types.
 *
 * Signs, used everywhere:
 *  - heading / yaw: 0 looks along -Z, positive turns LEFT (three.js rotation.y).
 *  - steer: -1..1, positive steers RIGHT.
 *  - d, lateral values: positive is to the RIGHT.
 */
import type { BoardPage } from '../host/Host';
import type { Quaternion, Vector3 } from 'three';
import type { VehicleSpec } from '../config/VehicleConfig';
import type { CarStart, Worn } from '../features/service/Service';
import type { CarSetup } from '../features/setup/setup';
import type { Language, LocalText } from '../i18n';
import type { DayTask } from '../racing/dayTasks';
import type { HatId } from '../racing/hats';
import type { SnowKind } from '../racing/snowKinds';

export type VehicleId = number;

/** Driver intent for one physics step, from the player's devices or from an AI driver. */
export interface DriverInput {
  /** 0..1 */
  throttle: number;
  /** 0..1. Brakes while rolling forward, reverses once stopped. */
  brake: number;
  /** -1..1, positive = right. */
  steer: number;
  drift: boolean;
  /** Held down. The boost level climbs while it stays held (see NitroSystem). */
  nitro: boolean;
}

export type SurfaceKind = 'asphalt' | 'shoulder' | 'ramp' | 'air';
export type BoostLevel = 0 | 1 | 2 | 3;

export interface WheelTelemetry {
  /** Contact patch, world space (ground under the wheel, also while airborne). */
  readonly position: Vector3;
  /** Accumulated rolling angle, radians. */
  spin: number;
  /** Metres of compression from the ride height, positive = compressed. */
  suspension: number;
  /** 0..1 how much the tyre is sliding or spinning. Drives smoke, marks and screech. */
  slip: number;
  contact: boolean;
}

/** Read-only view of one car, interpolated for rendering. Order of wheels: FL, FR, RL, RR. */
export interface VehicleTelemetry {
  /** Which car it is: its size decides where its wheels, shadow, flames and cameras are. */
  readonly spec: VehicleSpec;
  readonly id: VehicleId;
  readonly isPlayer: boolean;
  /** Ground-level reference point under the middle of the wheelbase. */
  readonly position: Vector3;
  /** Attitude of the chassis on the road (follows slope and bank). Body lean is separate, below. */
  readonly quaternion: Quaternion;
  readonly velocity: Vector3;
  s: number;
  d: number;
  /** m/s */
  speed: number;
  forwardSpeed: number;
  /** m/s, positive = sliding to the car's right. */
  lateralSpeed: number;
  /** Heading minus direction of travel, radians. Positive = nose points left of travel. */
  slipAngle: number;
  yawRate: number;
  /** Front wheel angle, radians, positive = right. */
  steerAngle: number;
  /** m/s², car frame, smoothed. longAccel positive = accelerating, latAccel positive = pushed to the right. */
  longAccel: number;
  latAccel: number;
  throttle: number;
  brake: number;
  /** 0..1 between idle and red line. */
  rpm: number;
  /** -1 reverse, 0 neutral, 1..7 */
  gear: number;
  grounded: boolean;
  /** Seconds in the current jump, 0 on the ground. */
  airTime: number;
  drifting: boolean;
  /** Metres slid in the current drift. */
  driftDistance: number;
  /** 0..100 */
  energy: number;
  boostLevel: BoostLevel;
  /** Body lean relative to `quaternion`, radians and metres, from the suspension. */
  bodyRoll: number;
  bodyPitch: number;
  bodyHeave: number;
  /** Rear wing deployment 0..1 (rises under braking, trims under boost). */
  aero: number;
  /** 0..1 contact with a barrier this frame. */
  scraping: number;
  /** The spot of the body that touches it, or touched it last: metres ahead of `position` and to the right of it. */
  rubAhead: number;
  rubRight: number;
  surface: SurfaceKind;
  /** 0..1 water on the road under the car. */
  wetness: number;
  readonly wheels: readonly [WheelTelemetry, WheelTelemetry, WheelTelemetry, WheelTelemetry];
}

export type RewardKind = 'drift' | 'cleanExit' | 'overtake' | 'nearMiss' | 'landing' | 'cleanLine' | 'slipstream';

/** What a heap of snow in the snow mode can hide. */
export type PileKind = 'gift' | 'gold' | 'boost' | 'ice' | 'rock';

export interface GameEventMap {
  countdown: { value: 3 | 2 | 1 | 0 };
  'race:start': { time: number };
  checkpoint: { index: number; total: number; time: number; /** Against the personal best, seconds. */ delta: number | null };
  zone: { id: string; name: LocalText };
  /** The first drops of a rain that comes up during the race; `time` of the race clock. */
  rain: { time: number };
  position: { position: number; previous: number };
  wrongWay: { active: boolean };
  finish: { vehicle: VehicleId; time: number; position: number };
  'drift:start': { vehicle: VehicleId };
  'drift:end': { vehicle: VehicleId; distance: number; duration: number; maxAngle: number; energy: number; clean: boolean };
  'boost:start': { vehicle: VehicleId; level: BoostLevel };
  /** Emitted when a running boost climbs to the next level. */
  'boost:level': { vehicle: VehicleId; level: BoostLevel };
  'boost:end': { vehicle: VehicleId };
  /** Boost energy was granted. `value` is metres, seconds or km/h depending on the kind, for the HUD line. */
  reward: { vehicle: VehicleId; kind: RewardKind; energy: number; value: number };
  collision: { vehicle: VehicleId; other: VehicleId | null; kind: 'barrier' | 'vehicle'; /** m/s into the surface. */ impact: number; point: Vector3; normal: Vector3 };
  jump: { vehicle: VehicleId };
  land: { vehicle: VehicleId; airTime: number; distance: number; /** m/s vertical. */ impact: number; clean: boolean };
  gear: { vehicle: VehicleId; gear: number; up: boolean };
  /** Something that only the picture knows, told for the ears: a car goes into a cloud, paper flies at the finish. `force` 0..1. */
  moment: { vehicle: VehicleId; kind: 'cloud' | 'paper'; force: number };
  respawn: { vehicle: VehicleId };
  /** Snow mode: the car went through a heap. `points` already holds the multiplier. */
  'snow:pile': { vehicle: VehicleId; kind: PileKind; find: string | null; points: number; multiplier: number; s: number; d: number };
  /** The end of a trail of hoofprints, followed or lost. */
  /** The snowman was knocked over, and a little later his hat sits on the car. */
  'snow:man': { phase: 'hit' | 'worn'; hat: HatId; points: number; multiplier: number };
  /** What another player has buried: it comes into sight, and the car has gone through it. */
  'snow:gift': { phase: 'near' | 'dug'; id: string; thing: string; by: string; s: number; d: number };
  'snow:trail': { vehicle: VehicleId; trail: number; found: boolean; points: number; multiplier: number; trails: number; needed: number };
  /** `gap`: metres behind the car, or how close it came. */
  'snow:avalanche': { phase: 'start' | 'escaped' | 'close' | 'buried'; gap: number; points: number; /** Not the first one of this run. */ again?: boolean };
  /** Under the avalanche: a swing of the wheel shook some snow off, or the car is free. `kept`: the multiplier saved by being quick. */
  'snow:dig': { phase: 'swing' | 'free'; side: number; kept: number };
  /** Before the avalanche: the birds leave, something breaks. */
  'snow:omen': { phase: 'birds' | 'crack' };
  'snow:slide': { phase: 'loose' | 'hit' | 'dodged'; index: number; /** One of the small ones before the avalanche. */ early: boolean; s: number; points: number };
  /** One of the day has been done for the first time. */
  'snow:task': { task: DayTask };
  /** The silver pheasant, and the feathers it loses. */
  'snow:bird': { phase: 'rises' | 'feather' | 'followed' | 'left'; caught: number; of: number; points: number; s: number; d: number };
  'snow:saola': { phase: 'glimpse' | 'met'; points: number };
  /** What sleeps under the snow: it comes up beside the road, leaps over it, the car was under it in time or not, it flies off, its scale is caught. */
  'snow:dragon': { phase: 'swims' | 'leaps' | 'gate' | 'missed' | 'leaves' | 'scale'; points: number; s: number; d: number };
}

export type GameEventName = keyof GameEventMap;
export interface EventSink {
  emit<K extends GameEventName>(name: K, payload: GameEventMap[K]): void;
}

export type GameMode = 'quick' | 'timeTrial' | 'drift' | 'snow' | 'free' | 'championship';
export type Difficulty = 'easy' | 'normal' | 'hard' | 'expert';
export type QualityLevel = 'low' | 'medium' | 'high' | 'ultra';

export interface RaceConfig {
  mode: GameMode;
  trackId: string;
  weatherId: string;
  vehicleId: string;
  paintId: string;
  /** On the roof of the player's car. */
  hat?: HatId | null;
  /** How many scales of the dragon make the cloud that follows the player's car, 0 for none. */
  wake?: number;
  /** What the player has set up in the garage. */
  setup?: CarSetup;
  difficulty: Difficulty;
  opponents: number;
  /** Number of the draw for the rivals: the same one brings the same drivers in the same order, also when the race is driven again. */
  draw?: number;
  /** Snow mode only: the day (YYYY-MM-DD) whose snow this is. Everybody meets the same heaps on that day. */
  daily?: string;
  /** Snow mode only: days since the first day of Tết, in the week around it. */
  tet?: number | null;
  /** Snow mode only: what this snow is like. */
  kind?: SnowKind;
  /** Snow mode only: the points of a friend on this same snow, and those at every mark of the road where the link told them. */
  duel?: { points: number; marks: readonly number[] | null };
  /** Championship only: the field is known by name. Other races draw theirs. */
  season?: SeasonEntry;
}

/** One race of a season. */
export interface SeasonEntry {
  /** 1 to `rounds`. */
  round: number;
  rounds: number;
  /** The rivals, pole position first; the player starts behind them. `driver` is the id of a personality. */
  field: readonly { driver: string; vehicleId: string; paintHex: string }[];
  seed: number;
  /** How the cars come to the grid, by driver, 'player' among them. Missing: like new. */
  cars?: Readonly<Record<string, CarStart>>;
}

export type RacePhase = 'intro' | 'countdown' | 'racing' | 'finished';

/** One dot on the minimap and one row of the standings. */
export interface RacerSnapshot {
  id: VehicleId;
  name: string;
  isPlayer: boolean;
  colorHex: string;
  x: number;
  z: number;
  heading: number;
  /** Metres along the track, clamped to the finish. */
  distance: number;
  position: number;
  finishTime: number | null;
}

/** What the HUD shows of the snow mode. */
export interface HuntSnapshot {
  points: number;
  multiplier: number;
  /** Good things collected; a mistake takes those of one step away. */
  chain: number;
  /** Trails followed to their end, trails it takes to meet the saola, and trails still ahead. */
  trails: number;
  needed: number;
  left: number;
  /** Metres between the avalanche and the car, null while none is coming. */
  gap: number | null;
  /** Metres to an avalanche that the car has got away from, until it lies still. Null otherwise. */
  fled: number | null;
  /** 0..1 how close the one that comes is. */
  danger: number;
  /** The car is under the snow, and 0..1 how far it is out again. */
  buried: boolean;
  dug: number;
  /** Points more than the best run of the day had at the last mark, null without one. */
  lead: number | null;
  /** Points of a friend to get past, null without one. */
  goal: number | null;
  /** The dragon is in the air over the road, and the car not yet under it: nothing else is to be read now. */
  leaps: boolean;
  /** Metres to the next heap of a kind that shows what it is, and to the next trail; Infinity while none is in sight. */
  ahead: Record<'gift' | 'rock' | 'ice' | 'trail', number>;
}

/** One run of the snow mode, counted up. */
export interface HuntResults {
  kind: SnowKind;
  points: number;
  timeBonus: number;
  /** What others had buried and this run has dug out, and the points for that and for the own ones that were found. */
  gifts: readonly { id: string; thing: string; by: string }[];
  giftBonus: number;
  medal: 'gold' | 'silver' | 'bronze' | null;
  opened: number;
  heaps: number;
  stones: number;
  /** Heaps with something precious. */
  treasures: number;
  /** Trails followed to their end, of all there were. */
  trails: number;
  laid: number;
  dodged: number;
  slides: number;
  avalanche: 'escaped' | 'buried' | 'none';
  /** How many the car has got away from. */
  escapes: number;
  /** Metres. */
  closest: number | null;
  saola: boolean;
  /** Driven under the dragon, and caught what it left. */
  gate: boolean;
  scale: boolean;
  multiplier: number;
  /** Ids from src/racing/finds.ts, each one once. */
  finds: readonly string[];
  /** Points at every mark of the road. */
  marks: readonly number[];
  /** Those among them that the album did not have yet. */
  fresh?: readonly string[];
  /** The scales of the dragon in the garage by now, and whether this run has brought one. */
  scales?: { count: number; today: boolean; fresh: boolean };
  /** The points of the friend who sent this snow. */
  duel?: number;
  /** The best moment of the run, for a postcard. */
  card?: Postcard | null;
  /** Snow of the day: the best run on it before this one, null for the first. */
  today?: { day: string; best: number | null; board?: Promise<BoardPage | null>; /** What had been done before this run, and what is now. */ before: DayLog; log: DayLog };
}

/** A picture taken while driving. */
export interface Postcard {
  moment: 'saola' | 'dragon' | 'escaped' | 'treasure' | 'buried';
  picture: HTMLCanvasElement;
}

/** How the player's car is doing under the rules of src/features. All 0..1. */
export interface CarCondition {
  /** How deep it is in the wake of another car. */
  tow: number;
  /** Heat of the tyres in the order of the wheels, and how worn they are on average. */
  readonly heat: Float32Array;
  wear: number;
  damage: number;
}

/** Everything the HUD draws, refreshed every frame. */
export interface RaceSnapshot {
  phase: RacePhase;
  mode: GameMode;
  /** Seconds since the start signal. */
  time: number;
  bestTime: number | null;
  position: number;
  racers: readonly RacerSnapshot[];
  /** 0..1 */
  progress: number;
  distance: number;
  length: number;
  speedKmh: number;
  gear: number;
  rpm: number;
  energy: number;
  boostLevel: BoostLevel;
  /** Highest level the stored energy would reach right now. */
  boostReady: BoostLevel;
  drifting: boolean;
  driftDistance: number;
  /** Degrees. */
  driftAngle: number;
  driftScore: number;
  driftTarget: number | null;
  /** Snow mode only. */
  hunt: HuntSnapshot | null;
  /** Null where these rules do not count. */
  condition: CarCondition | null;
  /** Time trial: seconds behind the best run at this place of the road, negative when ahead. Null while there is nothing to compare with. */
  delta: number | null;
  wrongWay: boolean;
}

export interface RaceResults {
  config: RaceConfig;
  trackName: string;
  position: number;
  time: number;
  previousBest: number | null;
  isRecord: boolean;
  medal: 'gold' | 'silver' | 'bronze' | null;
  topSpeedKmh: number;
  driftMeters: number;
  airTime: number;
  overtakes: number;
  collisions: number;
  driftScore: number;
  driftTarget: number | null;
  /** Best score so far in the drift challenge, null before the first run and in other modes. */
  previousDriftScore: number | null;
  /** Snow mode only, with the best score so far. */
  hunt: HuntResults | null;
  previousPoints: number | null;
  standings: readonly {
    /** Id of the personality, or 'player'. */
    driver: string;
    name: string;
    isPlayer: boolean;
    colorHex: string;
    time: number | null;
    /** Seconds from the last checkpoint to the finish line. */
    sprint: number | null;
    vehicleName: string;
    /** What the race has done to the car, where that counts. */
    worn?: Worn;
  }[];
}

export type RacingLineHelp = 'off' | 'brake' | 'full';

export interface Settings {
  language: Language;
  quality: QualityLevel | 'auto';
  volume: { master: number; engine: number; effects: number; ambience: number };
  camera: {
    /** Multipliers around 1. */
    distance: number;
    height: number;
    fov: number;
    /** 0..1 */
    shake: number;
  };
  /** null: as the operating system says. Everything that moves asks `motion.reduced` in src/ui/motion.ts. */
  reducedMotion: boolean | null;
  /** Lines that explain something while driving, until it is known. */
  lessons: boolean;
  /** The quick line painted on the road ahead: only where to brake, all of it, or nothing. */
  racingLine: RacingLineHelp;
  /** Pedals, wheel, revs and forces on the race display. */
  telemetry: boolean;
  /** Gamepads and phones shake with what happens. */
  vibration: boolean;
  controls: {
    autoAccelerate: boolean;
    /** 0..1 steering help near the road edge; never takes over. */
    steerAssist: number;
    touchOpacity: number;
    /** Force the touch layout on or off; null decides by device. */
    touch: boolean | null;
  };
}

/** What the devices say, before smoothing. Built by InputManager, turned into DriverInput by VehicleController. */
export interface RawInput {
  throttle: number;
  brake: number;
  /** -1..1, positive = right. Keys and touch buttons give -1, 0 or 1. */
  steer: number;
  /** True when `steer` comes from a stick and needs no ramping. */
  analogSteer: boolean;
  drift: boolean;
  nitro: boolean;
}

export interface VehicleCard {
  id: string;
  name: string;
  tagline: LocalText;
  /** 0..100 for the bars. */
  stats: { speed: number; acceleration: number; handling: number; boost: number };
  topSpeedKmh: number;
  zeroToHundred: number;
  /** The paint it wears until the player chooses another. */
  paintId: string;
}

export interface PaintCard {
  id: string;
  name: LocalText;
  hex: string;
  /** A pearl: what the colour turns into where one looks along the body. */
  edge?: string;
  /** So many times the saola of the snow mode has to have been met first. */
  saola?: number;
}

export interface TrackCard {
  id: string;
  name: string;
  subtitle: LocalText;
  region: string;
  description: LocalText;
  /** 1 to 5. */
  difficulty: number;
  /** Metres. */
  length: number;
  available: boolean;
  /** Normalised plan of the road, 0..1 in both axes, y down. Empty when not available. */
  outline: readonly (readonly [number, number])[];
  medals: { gold: number; silver: number; bronze: number };
  /** The weather the track was made for. */
  weather: string;
  /** Advice for this road, shown while it loads. */
  tips: readonly LocalText[];
}

/** Names are in the language files, by id. */
export interface WeatherCard {
  id: string;
  /** The tracks that have it. Missing: all of them. */
  only?: readonly string[];
}

export interface GameCatalog {
  vehicles: readonly VehicleCard[];
  paints: readonly PaintCard[];
  tracks: readonly TrackCard[];
  weathers: readonly WeatherCard[];
}

/** One personal best. */
export interface TrackRecord {
  time: number;
  /** Seconds at each checkpoint. */
  splits: number[];
  vehicleId: string;
  /** ISO date. */
  date: string;
  /** Drift challenge only. There the points decide which run is the record. */
  driftScore?: number;
  /** Snow mode only, and as decisive there. */
  points?: number;
  /** Time trial only: the run itself, from GhostRecorder. */
  ghost?: string;
}

/** What a day has seen so far. */
export interface DayLog {
  day: string;
  /** Keys of the tasks done, see src/racing/dayTasks.ts. */
  done: readonly string[];
  /** Days with a run on their snow. One without takes one away. */
  streak: number;
}

/** The best run on the snow of a day, to be driven against. */
export interface DayRun {
  vehicleId: string;
  /** From GhostRecorder. */
  ghost: string;
  /** Points it had at every mark of the road, see SnowHunt. */
  marks: number[];
}
