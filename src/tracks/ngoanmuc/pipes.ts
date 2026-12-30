/**
 * The line of the two pipes: the one place in the game that holds these numbers. The land has the same ones as PIPE in
 * blender/environments/terrain/places/ngoanmuc.py (a test compares them), the Blender models read them from here.
 *
 * One dead straight line in plan. `u` runs down along it in metres, 0 at AT. Two pipes, one on each side of the line.
 */
export const AT = [-452.7, -191.2] as const;
/** Direction in which the water runs, compass 206 degrees. */
export const ALONG = [-0.4375, 0.8992] as const;
/** Metres from the line to the middle of a pipe, and outer radius of a pipe. */
export const APART = 2.6;
export const RADIUS = 1.05;
/** From the middle of the pipes down to the ground where they stand on saddles. */
export const STAND = 1.95;

/** What stands where the slope changes: the wall of a house, an anchor block with its number, or a bend on a trestle. */
export type KneeKind = 'wall' | 'block' | 'bend';
export interface Knee {
  u: number;
  /** Middle of the pipes. */
  y: number;
  kind: KneeKind;
  /** Number of an anchor block, counted downhill. */
  mn?: number;
}

export const KNEES: readonly Knee[] = [
  { u: -135, y: 331, kind: 'wall' },
  { u: -20, y: 272, kind: 'block', mn: 1 },
  { u: 18, y: 259, kind: 'block', mn: 2 },
  { u: 137, y: 209.8, kind: 'block', mn: 3 },
  { u: 161.5, y: 205, kind: 'bend' },
  { u: 214, y: 170.9, kind: 'block', mn: 4 },
  { u: 252, y: 159.5, kind: 'block', mn: 5 },
  { u: 306, y: 143.4, kind: 'block', mn: 6 },
  { u: 343, y: 132.2, kind: 'block', mn: 7 },
  { u: 414, y: 114, kind: 'block', mn: 8 },
  { u: 452, y: 103, kind: 'block', mn: 9 },
  { u: 585, y: 54.3, kind: 'block', mn: 10 },
  { u: 608.8, y: 49.6, kind: 'bend' },
  { u: 640, y: 31.5, kind: 'block', mn: 11 },
  { u: 690, y: 19.5, kind: 'block', mn: 12 },
  { u: 790, y: 15.5, kind: 'wall' },
];

/** Steel trestles that carry the free spans on their way back to the ground. The first of each row stands below the bend. */
export const TRESTLES: readonly number[] = [163.5, 174, 184.5, 195, 205.5, 610.8, 620, 630];

/** Where the pipes cross the road: station, overhead or below a bridge, and the height boards show (metres above the sea). */
export const MEETINGS = [
  { s: 495, over: false, board: 473 },
  { s: 1417, over: true, board: 398 },
  { s: 1739, over: false, board: 370 },
  { s: 2064, over: false, board: 343 },
  { s: 2406, over: false, board: 314 },
  { s: 3210, over: true, board: 243 },
] as const;

/** A point of the ground plan: `u` metres down the line, `v` metres to its west (right, looking uphill is left). */
export function plan(u: number, v = 0): [x: number, z: number] {
  // West of a line that runs to the south-south-west lies on the right hand of somebody who walks down.
  return [AT[0] + ALONG[0] * u - ALONG[1] * v, AT[1] + ALONG[1] * u + ALONG[0] * v];
}

/** The other way round: how far down the line, and how far to its west. */
export function onLine(x: number, z: number): { u: number; v: number } {
  const dx = x - AT[0];
  const dz = z - AT[1];
  return { u: dx * ALONG[0] + dz * ALONG[1], v: -dx * ALONG[1] + dz * ALONG[0] };
}

/** Height of the middle of the pipes. */
export function pipeY(u: number): number {
  let i = 0;
  while (i < KNEES.length - 2 && KNEES[i + 1].u < u) i++;
  const a = KNEES[i];
  const b = KNEES[i + 1];
  return a.y + ((b.y - a.y) * (u - a.u)) / (b.u - a.u);
}

/** Slope at `u` in radians, positive downhill. At a knee: that of the piece below. */
export function pipeSlope(u: number): number {
  let i = 0;
  while (i < KNEES.length - 2 && KNEES[i + 1].u <= u) i++;
  return Math.atan2(KNEES[i].y - KNEES[i + 1].y, KNEES[i + 1].u - KNEES[i].u);
}

/** Where the pipes pass under a bridge of the road, from edge to edge: there is no room for a ring support below the slab. */
export const UNDER_ROAD: readonly (readonly [from: number, to: number])[] = [[-9.8, 9.6], [224, 242.4], [315.8, 334], [424, 442]];
