import type { RoadPath } from '../../world/RoadPath';

/** A place beside the road where somebody could stand with a camera. */
export interface Post {
  s: number;
  d: number;
  /** Metres above the road. */
  up: number;
  /** The car can be seen from here until it reaches this station. */
  until: number;
}

/** Metres ahead of the car at which places are looked for, and between the cars that are tried. */
const NEAREST = 28;
const FURTHEST = 150;
const STRIDE = 11;
const LOOK = 9;
/** Metres that a post follows a car that has passed it. */
const AFTER = 75;
/** Points of a line of sight that are looked at. */
const POINTS = 7;
/** A lens above the rail and inside the wall. */
const INSIDE = 0.4;
const HEIGHTS = [1.35, 2.3, 1.7] as const;
const HEAD = 0.75;

const eye = { x: 0, y: 0, z: 0 };
const car = { x: 0, y: 0, z: 0 };
const coord = { s: 0, d: 0 };

const edge = (path: RoadPath, s: number, side: number): number => path.lookup(side > 0 ? path.halfRight : path.halfLeft, s) + path.def.shoulder;

/** Whether nothing stands between the eye and the middle of the road at `s`: the line stays over the road, where nothing grows and no rock is. */
function clear(path: RoadPath, post: number, s: number): boolean {
  path.toWorld(s, 0, car);
  car.y += HEAD;
  for (let i = 1; i < POINTS; i++) {
    const f = i / POINTS;
    path.project(eye.x + (car.x - eye.x) * f, eye.z + (car.z - eye.z) * f, post + (s - post) * f, coord);
    if (coord.d > edge(path, coord.s, 1) || coord.d < -edge(path, coord.s, -1)) return false;
    if (eye.y + (car.y - eye.y) * f < path.surfaceY(coord.s, coord.d) + 0.25) return false;
  }
  return true;
}

/**
 * The place ahead of `s` that keeps the car in sight for the longest stretch, written into `out`. False where the road turns
 * so much that no place is worth it: less than `least` metres. `turn` counts the posts so far; it changes how high they are.
 */
export function findPost(path: RoadPath, s: number, turn: number, least: number, out: Post): boolean {
  const last = path.sMax - 5;
  let best = 0;
  const up = HEIGHTS[turn % HEIGHTS.length];
  for (let at = s + NEAREST; at <= Math.min(last, s + FURTHEST); at += STRIDE) {
    for (let side = -1; side <= 1; side += 2) {
      const d = side * (edge(path, at, side) - INSIDE);
      path.toWorld(at, d, eye);
      eye.y += up;
      let seen = s;
      while (seen < Math.min(last, at + AFTER) && clear(path, at, seen)) seen += LOOK;
      // Whoever stands on the other side than before shows the other flank.
      const worth = seen - s + ((side > 0) === (turn % 2 === 0) ? 6 : 0);
      if (seen - s < least || worth <= best) continue;
      best = worth;
      out.s = at;
      out.d = d;
      out.up = up;
      out.until = seen;
    }
  }
  return best > 0;
}
