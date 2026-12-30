import type { Side } from '../../tracks/types';
import type { CurveBoards, PostRun, RoadThing, Run } from '../plans/landmarks';
import type { RoadPath } from '../RoadPath';

/** Rules about the strip beside the barrier. Plain functions of the road, so that the plants and the tests can use them too. */

export type SideSign = -1 | 1;

export const signOf = (side: Side): SideSign => (side === 'left' ? -1 : 1);
export const across = (side: Side): Side => (side === 'left' ? 'right' : 'left');

/** Distance from the centreline to the barrier face. */
export function edgeAt(path: RoadPath, s: number, side: Side): number {
  return path.lookup(side === 'left' ? path.halfLeft : path.halfRight, s) + path.def.shoulder;
}

/** On a wall things stand on its coping, behind a parapet they are lifted so that they show above it. */
export function crest(path: RoadPath, s: number, side: Side): { out: number; lift: number; wall: number } {
  const wall = path.wallHeight(s, side);
  return wall > 0.4 ? { out: Math.max(0.55, wall * 0.1 + 0.32), lift: -0.12, wall } : { out: 0.72, lift: 0.22, wall: 0 };
}

/** Metres. What a driver has to read cannot stand on top of a taller wall: it stands in front of its foot. */
const TOO_TALL = 3.6;
/** Metres outwards from the face for things in front of a wall. */
export const FOOT = -0.2;

export function tallWall(path: RoadPath, s: number, side: Side): boolean {
  return path.wallHeight(s, side) > TOO_TALL;
}

/** Metres outwards from the barrier at which a power pole has firm ground. */
export function poleOut(path: RoadPath, s: number, side: Side): number {
  const wall = path.wallHeight(s, side);
  const cut = path.barrierAt(s, side) === 'rockcut';
  return wall > 0.4 ? (cut ? wall * 0.16 + 1.9 : wall * 0.1 + 1.15) : 1.15;
}

/** Stations of a row of curve boards: the first and the last stand exactly at its ends. */
export function boardStations({ from, to, step }: CurveBoards): number[] {
  const n = Math.round((to - from) / step);
  return Array.from({ length: n + 1 }, (_, i) => (n ? from + ((to - from) * i) / n : from));
}

/** Stations of things at equal distances. */
export function runStations({ from, to, step }: Run | PostRun): number[] {
  const out: number[] = [];
  for (let s = from; s <= to; s += step) out.push(s);
  return out;
}

/** Distances of the boards that announce a ramp. */
export const RAMP_BOARDS = [150, 100, 50] as const;

/** Half the length along the road that a thing with a floor of its own takes, and how far it reaches from and to. */
export function footprint(thing: RoadThing): { half: number; near: number; far: number } | null {
  if (!thing.pad || thing.out === undefined) return null;
  const [half, front, back] = thing.pad;
  return { half, near: thing.out - front, far: thing.out + back };
}
