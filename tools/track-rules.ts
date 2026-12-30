/**
 * What every circuit has to keep, whoever drew it. Used by the tests and by tools/check-track.ts.
 * Returns one line per broken rule; an empty list means that the road can be built and driven.
 */
import type { TrackDefinition } from '../src/tracks/types';
import { RoadPath } from '../src/world/RoadPath';

export function trackProblems(def: TrackDefinition, path = new RoadPath(def)): string[] {
  const out: string[] = [];
  const at = (values: ArrayLike<number>, s: number): number => path.lookup(values as Parameters<RoadPath['lookup']>[0], s);
  /** Reports only the worst place of a rule. */
  const worst = (rule: string, limit: number, value: (s: number) => number, from = path.sMin, to = path.sMax - 1, step = 1): void => {
    let most = -Infinity;
    let where = 0;
    for (let s = from; s < to; s += step) {
      const v = value(s);
      if (v > most) [most, where] = [v, s];
    }
    if (most > limit) out.push(`${rule}: ${most.toFixed(4)} at s=${where.toFixed(0)}, limit ${limit}`);
  };
  const change = (a: ArrayLike<number>) => (s: number): number => Math.abs(at(a, s + 1) - at(a, s));
  worst('one metre of station is not one metre on the plan', 0.003, (s) => Math.abs(Math.hypot(at(path.x, s + 1) - at(path.x, s), at(path.z, s + 1) - at(path.z, s)) - 1));
  worst('bend tighter than 23 m', 1 / 22.9, change(path.heading));
  worst('curvature jumps (longer ease needed)', 0.003, change(path.curvature));
  worst('steeper than 10.5 %', 0.105, change(path.y));
  worst('grade changes too fast (crest or dip too sharp)', 0.0022, change(path.grade));
  worst('width changes too fast', 0.04, (s) => Math.max(change(path.halfLeft)(s), change(path.halfRight)(s)));
  worst('banked by more than 5 degrees', (5.01 * Math.PI) / 180, (s) => Math.abs(at(path.bank, s)));
  worst('narrower than 10 m', -9.9, (s) => -(at(path.halfLeft, s) + at(path.halfRight, s)));
  worst('wider than 17 m', 17, (s) => at(path.halfLeft, s) + at(path.halfRight, s));

  // Two legs of a hairpin stack need room for two walls, a slope and some green between them.
  let gap = Infinity;
  let pair = '';
  for (let a = path.sMin; a < path.sMax; a += 4) {
    for (let b = a + 100; b < path.sMax; b += 4) {
      const q = Math.hypot(at(path.x, a) - at(path.x, b), at(path.z, a) - at(path.z, b));
      if (q < gap) [gap, pair] = [q, `s=${a} and s=${b}`];
    }
  }
  if (gap < 36) out.push(`two legs of the road come within ${gap.toFixed(0)} m of each other (${pair}), limit 36 m`);

  const world = { x: 0, y: 0, z: 0 };
  const road = { s: 0, d: 0 };
  worst('a place on the road does not find its way back to s and d', 0.05, (s) => {
    let e = 0;
    for (const share of [-0.95, 0, 0.95]) {
      const d = share * at(share < 0 ? path.halfLeft : path.halfRight, s);
      path.toWorld(s, d, world);
      path.project(world.x, world.z, s + 4 * Math.sin(s), road);
      e = Math.max(e, Math.abs(road.s - s), Math.abs(road.d - d));
    }
    return e;
  }, path.sMin + 6, path.sMax - 6, 7);

  for (const side of ['left', 'right'] as const) {
    const runs = def.barriers.filter((b) => b.side === side).sort((a, b) => a.from - b.from);
    if (!runs.length || runs[0].from > path.sMin || runs[runs.length - 1].to < path.sMax) out.push(`barriers on the ${side} do not reach both ends`);
    for (let i = 1; i < runs.length; i++) if (runs[i].from !== runs[i - 1].to) out.push(`gap or overlap in the barriers on the ${side} at s=${runs[i].from}`);
  }
  const { zones, checkpoints, ramps } = def;
  if (zones[0]?.from !== path.sMin || zones[zones.length - 1]?.to !== path.sMax) out.push('zones do not cover the whole road');
  for (let i = 1; i < zones.length; i++) if (zones[i].from !== zones[i - 1].to) out.push(`zones do not join at s=${zones[i].from}`);
  for (let i = 0; i < checkpoints.length; i++) {
    const before = i ? checkpoints[i - 1] : 0;
    if (checkpoints[i] - before < 250 || checkpoints[i] > def.length - 250) out.push(`checkpoint at s=${checkpoints[i]} is too close to its neighbour`);
  }
  for (const r of ramps) {
    const right = at(path.halfRight, r.from) + def.shoulder;
    if (Math.abs(r.dMax + r.flare - right) > 1e-3) out.push(`ramp ${r.id}: dMax + flare must be ${right.toFixed(2)}, the face of the barrier`);
    if (r.dMin - r.flare + at(path.halfLeft, r.from) < 7) out.push(`ramp ${r.id} leaves less than 7 m of free road beside it`);
    if (Math.abs(at(path.curvature, r.from)) > 1 / 400 || Math.abs(at(path.curvature, r.to + 45)) > 1 / 300) out.push(`ramp ${r.id} does not lie on a straight, or lands in a bend`);
  }
  return out;
}
