import type { BendDef } from '../../src/tracks/types';
import type { TrackDefinition } from '../../src/tracks/types';
import type { TerrainQuery } from '../../src/world/types';
import { RoadPath } from '../../src/world/RoadPath';
import { testTrack } from '../../tools/sim-kit';

/** Straight part between two hairpins, and the way round one of them. */
const LEG = 260;
const EASE = 24;
const RADIUS = 27;
const HAIRPIN = Math.PI * RADIUS + EASE;
const FIRST = 220;
export const LEGS = 7;

const bends: BendDef[] = Array.from({ length: LEGS - 1 }, (_, i) => {
  const from = FIRST + i * (LEG + HAIRPIN);
  return { from, to: from + HAIRPIN, dir: i % 2 ? 'R' : 'L', radius: RADIUS, ease: EASE };
});
const length = Math.round(FIRST + (LEGS - 1) * (LEG + HAIRPIN) + 60);
const zones: TrackDefinition['zones'] = [{ id: 'z', name: { en: 'z', vi: 'z' }, from: -140, to: length + 340, canopy: 0.4, mist: 0, wetness: 0, uphill: 'left' }];

/** An invented mountain road: seven legs in front of each other, 58 m apart, each up to 55 m below the last. */
export const STACK: TrackDefinition = testTrack({
  id: 'stack', length, half: 6.4, leadIn: 140, runOff: 340, startElevation: 260, bends, zones,
  grade: [[-140, 0], [60, 0], [120, -0.092], [length - 60, -0.092], [length + 60, 0]],
  checkpoints: [400, 800, 1200, 1600, 2000],
  barriers: (['left', 'right'] as const).map((side) => ({ side, from: -140, to: length + 340, kind: 'wbeam' as const })),
});
export const stackPath = new RoadPath(STACK);

/** Number of the leg a station lies on, hairpins counting half to each side. */
export const legOf = (s: number): number => Math.max(0, Math.min(LEGS - 1, Math.floor((s - FIRST + LEG + HAIRPIN / 2) / (LEG + HAIRPIN))));

/** The slope the legs are cut into: level across the road, and an even bank from one leg to the next. */
export const hillside: TerrainQuery = {
  heightAt(x, z) {
    // The two nearest legs, each at its closest point.
    const near: { y: number; dist: number; leg: number }[] = [];
    for (let i = 0; i < stackPath.count; i += 3) {
      const dist = Math.hypot(stackPath.x[i] - x, stackPath.z[i] - z);
      const leg = legOf(stackPath.sMin + i);
      const known = near.find((n) => n.leg === leg);
      if (!known) near.push({ y: stackPath.y[i], dist, leg });
      else if (dist < known.dist) Object.assign(known, { y: stackPath.y[i], dist });
    }
    near.sort((a, b) => a.dist - b.dist);
    const [a, b] = near;
    if (a.dist < 8) return a.y - 0.2;
    if (!b || b.dist > 90) return a.y - 0.2 - (a.leg === 0 ? -0.5 : 0.5) * Math.min(120, a.dist - 8);
    const u = (a.dist - 8) / Math.max(1, a.dist + b.dist - 16);
    return a.y + (b.y - a.y) * u - 0.2;
  },
  normalAt: (_x, _z, out) => out.set(0, 1, 0),
  masksAt: (_x, _z, out) => out,
};
