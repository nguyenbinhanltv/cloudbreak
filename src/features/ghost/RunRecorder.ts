import type { Quaternion, Vector3 } from 'three';
import type { VehicleTelemetry } from '../../core/types';
import { pack, unpack } from './pack';

/** Seconds between two poses, and those of the longest run that is kept. */
export const STEP = 0.1;
const MOST = 600 / STEP + 1;

/** Columns: place in centimetres, attitude, steering angle of the wheels, and what is switched on. */
const COLUMNS = 9;
const ORDERS = [1, 1, 1, 1, 1, 1, 1, 0, 0] as const;
const CENTIMETRES = 100;
const TURN = 8191;
/** Steps in one radian of steering. */
const STEER = 60;

const BRAKES = 1;
const DRIFTS = 8;
/** Pedal from which on the lamps light up. */
const PRESSED = 0.1;

/** What a car does besides being somewhere. */
export interface Doings {
  /** Radians, as in the telemetry. */
  steerAngle: number;
  brake: boolean;
  boostLevel: number;
  drifting: boolean;
}

/** Writes a run down ten times a second. The room for the longest one is there from the beginning, for all runs of a session. */
export class RunRecorder {
  private readonly rows = new Int32Array(MOST * COLUMNS);
  private readonly turn = [0, 0, 0, 1];
  private count = 0;

  start(): void {
    this.count = 0;
  }

  /** Call after every simulation step with the race clock. */
  sample(time: number, position: Vector3, quaternion: Quaternion, car: VehicleTelemetry): void {
    const { rows, turn, count } = this;
    if (time < count * STEP - 1e-6 || count >= MOST) return;
    const at = count * COLUMNS;
    rows[at] = Math.round(position.x * CENTIMETRES);
    rows[at + 1] = Math.round(position.y * CENTIMETRES);
    rows[at + 2] = Math.round(position.z * CENTIMETRES);
    quaternion.toArray(turn);
    // An attitude can be written in two ways. Always the one that is closer to the last: a jump would cost room.
    let same = 0;
    if (count > 0) for (let i = 0; i < 4; i++) same += turn[i] * rows[at - COLUMNS + 3 + i];
    const sign = same < 0 ? -TURN : TURN;
    for (let i = 0; i < 4; i++) rows[at + 3 + i] = Math.round(turn[i] * sign);
    rows[at + 7] = Math.round(car.steerAngle * STEER);
    rows[at + 8] = (car.brake > PRESSED ? BRAKES : 0) + (car.boostLevel << 1) + (car.drifting ? DRIFTS : 0);
    this.count++;
  }

  encode(): string {
    return pack(this.rows, this.count, ORDERS);
  }
}

/** A run as it was written down. */
export interface Recording {
  readonly count: number;
  place(i: number, out: Vector3): Vector3;
  attitude(i: number, out: Quaternion): Quaternion;
  /** Missing in recordings of older versions of the game. */
  doings?(i: number, out: Doings): void;
}

/** Null when the text comes from somewhere else, or is damaged. */
export function readRun(text: string): Recording | null {
  const run = unpack(text, ORDERS, MOST);
  if (!run || run.count < 4) return null;
  const { rows, count } = run;
  return {
    count,
    place: (i, out) => out.set(rows[i * COLUMNS], rows[i * COLUMNS + 1], rows[i * COLUMNS + 2]).divideScalar(CENTIMETRES),
    attitude: (i, out) => out.set(rows[i * COLUMNS + 3], rows[i * COLUMNS + 4], rows[i * COLUMNS + 5], rows[i * COLUMNS + 6]).normalize(),
    doings: (i, out) => {
      const flags = rows[i * COLUMNS + 8];
      out.steerAngle = rows[i * COLUMNS + 7] / STEER;
      out.brake = (flags & BRAKES) !== 0;
      out.boostLevel = (flags >> 1) & 3;
      out.drifting = (flags & DRIFTS) !== 0;
    },
  };
}
