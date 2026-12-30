/**
 * Contracts between systems. Physics, rendering, UI, audio and effects only meet through these types.
 *
 * Signs, used everywhere:
 *  - heading / yaw: 0 looks along -Z, positive turns LEFT (three.js rotation.y).
 *  - steer: -1..1, positive steers RIGHT.
 *  - d, lateral values: positive is to the RIGHT.
 */
import type { Quaternion, Vector3 } from 'three';
import type { VehicleSpec } from '../config/VehicleConfig';
import type { Language, LocalText } from '../i18n';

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
  surface: SurfaceKind;
  /** 0..1 water on the road under the car. */
  wetness: number;
  readonly wheels: readonly [WheelTelemetry, WheelTelemetry, WheelTelemetry, WheelTelemetry];
}

export type RewardKind = 'drift' | 'cleanExit' | 'overtake' | 'nearMiss' | 'landing' | 'cleanLine';

export interface GameEventMap {
  countdown: { value: 3 | 2 | 1 | 0 };
  'race:start': { time: number };
  checkpoint: { index: number; total: number; time: number; /** Against the personal best, seconds. */ delta: number | null };
  zone: { id: string; name: LocalText };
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
  respawn: { vehicle: VehicleId };
}

export type GameEventName = keyof GameEventMap;
export interface EventSink {
  emit<K extends GameEventName>(name: K, payload: GameEventMap[K]): void;
}

export type GameMode = 'quick' | 'timeTrial' | 'drift' | 'free' | 'championship';
export type Difficulty = 'easy' | 'normal' | 'hard' | 'expert';
export type QualityLevel = 'low' | 'medium' | 'high' | 'ultra';

export interface RaceConfig {
  mode: GameMode;
  trackId: string;
  weatherId: string;
  vehicleId: string;
  paintId: string;
  difficulty: Difficulty;
  opponents: number;
  /** Number of the draw for the rivals: the same one brings the same drivers in the same order, also when the race is driven again. */
  draw?: number;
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
  }[];
}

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
  /** Time trial only: the run itself, from GhostRecorder. */
  ghost?: string;
}
