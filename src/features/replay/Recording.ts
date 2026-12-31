import { GameLoop } from '../../core/GameLoop';
import type { GameEventMap, GameEventName, VehicleTelemetry } from '../../core/types';
import { FLOATS, pack, SHORTS, unpack } from './PoseCodec';

/** One picture of all cars after so many steps of the physics: thirty a second. */
const EVERY = 4;
export const APART = EVERY * GameLoop.STEP;
/** A slow race loses its beginning rather than the memory its end. */
const LONGEST = 240;
const ROWS = Math.ceil(LONGEST / APART);
/** Far more than a race has. */
const MOST_EVENTS = 6000;

/** What is seen or heard at the moment it happens and cannot be told from the cars. */
const KEPT: readonly GameEventName[] = ['collision', 'land', 'jump', 'gear', 'boost:start', 'boost:level', 'boost:end', 'drift:start', 'drift:end', 'respawn'];

export interface Moment<K extends GameEventName = GameEventName> {
  time: number;
  name: K;
  payload: GameEventMap[K];
}

/**
 * The race as it was driven, in memory taken once: about a megabyte for each car. The next race on the same track writes over
 * it.
 */
export class Recording {
  readonly moments: Moment[] = [];
  private floats = new Float32Array(0);
  private shorts = new Int16Array(0);
  private cars = 0;
  /** Rows written since the start, also those that are lost again. */
  private rows = 0;
  private begun = 0;
  private step = 0;
  private open = false;
  /** Cars that were put back on the road since the last row, one bit for each id. */
  private moved = 0;

  /** `cars`: how many take part, 0 for a race that nobody will want to see again. */
  start(cars: number): void {
    this.moments.length = 0;
    this.rows = this.step = this.moved = 0;
    this.cars = cars;
    this.open = cars > 0;
    if (this.floats.length >= cars * ROWS * FLOATS) return;
    this.floats = new Float32Array(cars * ROWS * FLOATS);
    this.shorts = new Int16Array(cars * ROWS * SHORTS);
  }

  /** After every step of the physics. `time` counts from the start signal. */
  sample(time: number, cars: readonly VehicleTelemetry[]): void {
    if (!this.open || time < 0 || this.step++ % EVERY !== 0) return;
    if (this.rows === 0) this.begun = time;
    const row = (this.rows++ % ROWS) * this.cars;
    for (let i = 0; i < this.cars; i++) pack(cars[i], (this.moved & (1 << cars[i].id)) !== 0, this.floats, this.shorts, row + i);
    this.moved = 0;
  }

  note<K extends GameEventName>(time: number, name: K, payload: GameEventMap[K]): void {
    if (!this.open || time < 0 || !KEPT.includes(name) || this.moments.length >= MOST_EVENTS) return;
    if (name === 'respawn') this.moved |= 1 << (payload as GameEventMap['respawn']).vehicle;
    // A car leaps half-way between two pictures, and the cameras have to cut right after that.
    const leap = name === 'respawn' && this.rows > 0;
    this.moments.push({ time: leap ? this.begun + (this.rows - 0.49) * APART : time, name, payload });
  }

  /** The race leaps from here on, or is over. */
  close(): void {
    this.open = false;
  }

  /** Race time of the first picture that is still there and of the last one. */
  get from(): number {
    return this.begun + Math.max(0, this.rows - ROWS) * APART;
  }

  get to(): number {
    return this.begun + Math.max(0, this.rows - 1) * APART;
  }

  /** Whether there is anything worth looking at. */
  get ready(): boolean {
    return this.to - this.from > 5;
  }

  /** Puts the cars where they were at that time. */
  show(time: number, cars: readonly VehicleTelemetry[]): void {
    const at = Math.min(Math.max(time, this.from), this.to) - this.begun;
    const row = Math.min(this.rows - 1, Math.floor(at / APART + 1e-6));
    const next = Math.min(this.rows - 1, row + 1);
    const u = Math.min(1, Math.max(0, at / APART - row));
    for (let i = 0; i < this.cars; i++) unpack(this.floats, this.shorts, (row % ROWS) * this.cars + i, (next % ROWS) * this.cars + i, u, APART, cars[i]);
  }
}
