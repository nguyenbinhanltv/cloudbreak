import type { KeepClear } from '../plans/flora';
import type { LandmarkPlan, RoadsideSet } from '../plans/landmarks';
import type { StreamsPlan } from '../plans/streams';
import type { RoadPath } from '../RoadPath';
import { edgeAt, footprint, poleOut, RAMP_BOARDS, signOf } from './verge';

/** The roadside of a plan as data, whether it was written down or is laid out by a function. */
export function roadsideOf(plan: LandmarkPlan, path: RoadPath): RoadsideSet | null {
  return (typeof plan.roadside === 'function' ? plan.roadside(path) : plan.roadside) ?? null;
}

/** Metres beside the water of a brook that stay free. */
const BANK = 1.5;

/** The beds of brooks and channels. Crowns may close over them. */
export function brookBeds({ streams }: StreamsPlan): KeepClear[] {
  return streams.map(({ course, kind, width = kind === 'channel' ? 0.6 : 3 }) => ({
    shape: 'path', points: course.map(([x, z]) => [x, z] as const), half: Math.max(...course.map((p) => p[2] ?? width)) / 2 + BANK,
  }));
}

/**
 * Ground that is not free for plants because of what people built: in front of signs only low growth, nothing where poles,
 * flags and stalls stand, and whatever the plan adds for its buildings. Needs nothing but the track.
 */
export function keepClear(plan: LandmarkPlan, path: RoadPath): KeepClear[] {
  const out: KeepClear[] = [...(plan.keepClear ?? [])];
  const set = roadsideOf(plan, path);
  if (!set) return out;
  for (const { s, side = 'right' } of set.signs) out.push({ shape: 'sign', side, from: s });
  for (const { side, from, to, step } of set.curves) out.push({ shape: 'sign', side, from, to, step });
  for (const { s, side } of set.mirrors) out.push({ shape: 'sign', side, from: s });
  for (const s of set.ramps) for (const far of RAMP_BOARDS) out.push({ shape: 'sign', side: 'right', from: s - far });
  for (const stone of set.stones) if ('km' in stone) out.push({ shape: 'sign', side: stone.side ?? 'right', from: stone.s });

  const p = { x: 0, y: 0, z: 0 };
  for (const { s, side, out: o } of set.lines.flat()) {
    path.toWorld(s, signOf(side) * (edgeAt(path, s, side) + (o ?? poleOut(path, s, side))), p);
    out.push({ shape: 'disc', x: p.x, z: p.z, radius: 0.9 });
  }
  for (const [x, z] of set.pylons.flat()) out.push({ shape: 'disc', x, z, radius: 5 });

  for (const thing of set.things) {
    const f = footprint(thing);
    if (f) out.push({ shape: 'verge', side: thing.side, from: thing.s - f.half - 1, to: thing.s + f.half + 1, near: Math.max(0, f.near), far: f.far });
  }
  for (const { side, from, to } of set.flags) out.push({ shape: 'verge', side, from: from - 1, to: to + 1, near: 0.4, far: 1.8 });
  for (const { side, from, to } of set.bunting) out.push({ shape: 'verge', side, from, to, near: 0.3, far: 1.5 });
  for (const { s } of set.gantries) for (const side of ['left', 'right'] as const) out.push({ shape: 'verge', side, from: s - 2, to: s + 2, near: 0, far: 3 });
  return out;
}
