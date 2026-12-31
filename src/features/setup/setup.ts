import { airDrag, type VehicleSpec, type VehicleTuning } from '../../config/VehicleConfig';
import type { GameMode } from '../../core/types';
import { FEATURE_FLAGS } from '../flags';

/** The four things that change how a car drives, each from -2 to 2. 0 is the car as it left the works. */
export const DIALS = ['gears', 'tyres', 'brakes', 'springs'] as const;
export type Dial = (typeof DIALS)[number];
export const STEPS = 2;

/** Null: the dark rims, and no livery, that every car comes with. */
export const RIMS = { silver: '#c9ccd1', gold: '#c08a3a', white: '#e9e6df', black: '#101114', red: '#a81d14' } as const;
export type RimId = keyof typeof RIMS;
export const LIVERIES = ['stripes', 'wedge', 'split'] as const;
export type LiveryId = (typeof LIVERIES)[number];
export const TRIMS = { white: '#ece9e2', black: '#0d0e10', red: '#b3201a', yellow: '#eda81c', blue: '#1d4f9c' } as const;
export type TrimId = keyof typeof TRIMS;

export interface CarLooks {
  rims: RimId | null;
  livery: LiveryId | null;
  /** Colour of the livery. */
  trim: TrimId;
}

/**
 * What the player has set up in the garage: long gears (+) or short ones, soft tyres (+) or hard ones, brakes to the front (+)
 * or to the rear, stiff springs (+) or soft ones, and the looks.
 */
export type CarSetup = Readonly<Record<Dial, number> & CarLooks>;

export const NEUTRAL: CarSetup = { gears: 0, tyres: 0, brakes: 0, springs: 0, rims: null, livery: null, trim: 'white' };

export const dialled = (setup: CarSetup): boolean => DIALS.some((dial) => setup[dial] !== 0);

/** The snow is the same for everybody, day by day, so there the cars are as well. */
export const counts = (mode: GameMode): boolean => FEATURE_FLAGS.F07_SETUP && mode !== 'snow';

/**
 * Small steps on purpose, measured with four cars on six roads: a dial at its end moves a lap by less than one per cent either
 * way, less than the choice of the car, so records and medals stay what they are. And the brakes still beat the walls.
 */
function retune(t: VehicleTuning, setup: CarSetup): VehicleTuning {
  const [g, y, b, k] = DIALS.map((dial) => setup[dial] / STEPS);
  const { engine, brakes, grip, steering, body } = t;
  return {
    ...t,
    engine: {
      ...engine,
      topSpeed: engine.topSpeed * (1 + 0.021 * g) * (1 - 0.007 * y),
      gears: engine.gears.map((v) => v * (1 + 0.021 * g)),
      launch: engine.launch * (1 - 0.035 * g),
      rolling: engine.rolling * (1 + 0.49 * y),
    },
    brakes: { ...brakes, decel: brakes.decel * (1 + 0.03 * b) },
    grip: {
      ...grip,
      base: grip.base * (1 + 0.014 * y) * (1 - 0.004 * k),
      scrub: grip.scrub * (1 + 0.14 * y),
      brakeShare: grip.brakeShare * (1 + 0.12 * b),
      shoulderLoss: grip.shoulderLoss * (1 + 0.5 * k),
    },
    steering: { ...steering, responseLow: steering.responseLow * (1 - 0.1 * k), responseHigh: steering.responseHigh * (1 - 0.1 * k), settle: steering.settle * (1 - 0.1 * k) },
    body: {
      ...body,
      roll: body.roll * (1 - 0.25 * k), pitch: body.pitch * (1 - 0.25 * k),
      rollRate: body.rollRate * (1 + 0.2 * k), pitchRate: body.pitchRate * (1 + 0.2 * k), heaveRate: body.heaveRate * (1 + 0.2 * k),
    },
  };
}

/** The last setup of each car, so that a race that is driven again finds its racing line done. */
const made = new Map<string, { key: string; spec: VehicleSpec }>();

/** The car with this setup. Without one, or with every dial at 0, it is the very same object. */
export function tuned(spec: VehicleSpec, setup: CarSetup | undefined): VehicleSpec {
  if (!setup || !dialled(setup)) return spec;
  const key = DIALS.map((dial) => setup[dial]).join();
  let last = made.get(spec.id);
  if (last?.key !== key || last.spec.stock !== spec) made.set(spec.id, (last = { key, spec: { ...spec, stock: spec, tuning: retune(spec.tuning, setup) } }));
  return last.spec;
}

/** Seconds from a standstill to 100 km/h, without the shifts. */
function sprint({ engine }: VehicleTuning): number {
  const drag = airDrag(engine);
  const step = 0.1;
  let time = 0;
  for (let v = step / 2; v < 100 / 3.6; v += step) time += step / (Math.min(engine.launch, engine.power / v) - engine.rolling - drag * v * v);
  return time;
}

/** What the card of the car says with this setup. */
export function figures(spec: VehicleSpec, setup: CarSetup): { topSpeedKmh: number; zeroToHundred: number } {
  const car = tuned(spec, setup);
  return { topSpeedKmh: Math.round(car.tuning.engine.topSpeed * 3.6), zeroToHundred: spec.zeroToHundred * (sprint(car.tuning) / sprint(spec.tuning)) };
}

/** Reads what was stored. Whatever makes no sense is as it left the works. */
export function goodSetup(stored: unknown): CarSetup {
  const s = (typeof stored === 'object' && stored !== null ? stored : {}) as Partial<Record<keyof CarSetup, unknown>>;
  const dial = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? Math.min(STEPS, Math.max(-STEPS, Math.round(value))) || 0 : 0);
  const key = <T extends object>(table: T, value: unknown): keyof T | null => (typeof value === 'string' && Object.hasOwn(table, value) ? (value as keyof T) : null);
  return {
    gears: dial(s.gears), tyres: dial(s.tyres), brakes: dial(s.brakes), springs: dial(s.springs),
    rims: key(RIMS, s.rims), livery: LIVERIES.find((id) => id === s.livery) ?? null, trim: key(TRIMS, s.trim) ?? 'white',
  };
}
