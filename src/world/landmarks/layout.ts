import type { BarrierKind, Side } from '../../tracks/types';
import type { CurveBoards, FlagRow, PoleSpot, PostRun, RoadsideSet, RoadSpot, Run, SignSpot, StoneSpot } from '../plans/landmarks';
import type { RoadPath } from '../RoadPath';
import { across, boardStations, tallWall } from './verge';

/** A bend as the driver meets it: neighbouring curves of the track that turn the same way count as one. */
export interface Bend {
  from: number;
  to: number;
  dir: 'L' | 'R';
  /** Smallest radius in metres, and where it is. */
  radius: number;
  apex: number;
  /** Degrees it turns altogether. */
  turn: number;
}

export interface RoadRules {
  /** Lists that stay empty. */
  without?: readonly (keyof RoadsideSet)[];
  /** Stretches where nothing is set up: lay-bys, bridges, a place that is composed by hand. Without `side` on both sides. */
  spare?: readonly { from: number; to: number; side?: Side }[];
  /** A kilometre stone at `s`, and whether the numbers grow (1) or fall (-1) along the track. Its picture on the print sheet is `km<number>`. */
  stones?: { s: number; km: number; count: 1 | -1 };
  /** The power line: names of the poles, and metres between them on a straight road (default 42). */
  line?: {
    /** Taken in turn. Default: `pole_a`. */
    models?: readonly string[];
    /** At the ends and at crossings. Default: `pole_c`, which has a lamp and a stay. */
    end?: string;
    /** Stands in for every so-many-th pole. Default: `pole_b` with a transformer, every 9th. */
    every?: readonly [model: string, n: number];
    step?: number;
  };
  /** Picture of the plate under the sign before a hairpin. Default: none. */
  hairpinPlate?: string;
  /** Model of the posts behind blocks, field-stone walls and fences. Default: `reflector`, from the shared file `signs`. */
  post?: string;
  /** Pictures on the gantries by name of the picture they replace. The sheet of the place already replaces common ones. */
  gantry?: Readonly<Record<string, string>>;
  /** Flags at start and finish, taken in turn. Default: the three tall flags of the race. */
  flags?: readonly string[];
}

/** Metres between a warning sign and what it announces, and the least distance between two signs. */
const AHEAD = 90;
const APART = 35;

/**
 * A good set of road furniture, derived from the track alone: bends, slopes, barriers, zones and views.
 * The result is plain data of the caller: change, add or remove whatever the place wants differently.
 */
export function layOutRoadside(path: RoadPath, rules: RoadRules = {}): RoadsideSet {
  const { def } = path;
  const bends = findBends(path);
  const curves = curveBoards(path, bends);
  const lines = powerLine(path, rules.line ?? {});
  const set: RoadsideSet = {
    signs: warnings(path, bends, rules),
    curves,
    posts: posts(path, bends, rules),
    stones: rules.stones ? stones(path, rules.stones) : [],
    mirrors: mirrors(path, bends, curves, rules.without?.includes('lines') ? [] : lines.flat()),
    ramps: def.ramps.map((r) => r.from),
    grates: grates(path),
    lines,
    pylons: [],
    things: [],
    flags: flags(path, rules.flags),
    bunting: [{ side: 'right', from: 64, to: 120 }, { side: 'right', from: def.length + 76, to: def.length + 132 }],
    gantries: [{ model: 'gantry_start', s: 0, pictures: rules.gantry }, { model: 'gantry_finish', s: def.length, pictures: rules.gantry }],
  };
  for (const part of rules.without ?? []) set[part].length = 0;
  for (const spare of rules.spare ?? []) clearStretch(set, spare);
  return set;
}

/** Takes everything out of a stretch; runs that reach into it are cut. Gantries stay. */
export function clearStretch(set: RoadsideSet, { from, to, side }: { from: number; to: number; side?: Side }): void {
  const spared = (it: { s: number; side?: Side }): boolean => it.s >= from && it.s <= to && (!side || (it.side ?? 'right') === side);
  const keep = <T extends { s: number; side?: Side }>(list: T[]): T[] => list.filter((it) => !spared(it));
  const cut = <T extends { side: Side; from: number; to: number }>(list: T[]): T[] =>
    list.flatMap((run) => {
      if ((side && run.side !== side) || run.to < from || run.from > to) return [run];
      return [{ ...run, to: Math.min(run.to, from - 1) }, { ...run, from: Math.max(run.from, to + 1) }].filter((r) => r.to > r.from);
    });
  set.signs = keep(set.signs);
  set.stones = keep(set.stones);
  set.mirrors = keep(set.mirrors);
  set.things = keep(set.things);
  set.curves = cut(set.curves);
  set.posts = cut(set.posts);
  set.grates = cut(set.grates);
  set.flags = cut(set.flags);
  set.bunting = cut(set.bunting);
  set.lines = set.lines.flatMap((line) => {
    const parts: PoleSpot[][] = [[]];
    for (const pole of line) if (spared(pole)) parts.push([]);
    else parts[parts.length - 1].push(pole);
    return parts.filter((p) => p.length > 1);
  });
}

/** The entry of a list that is nearest to a station, to change or replace it. */
export function nearestTo<T extends { s: number }>(list: readonly T[], s: number): T | undefined {
  return list.reduce<T | undefined>((a, b) => (!a || Math.abs(b.s - s) < Math.abs(a.s - s) ? b : a), undefined);
}

// ---------------------------------------------------------------- the road

export function findBends(path: RoadPath): Bend[] {
  const out: Bend[] = [];
  for (const b of [...path.def.bends].sort((p, q) => p.from - q.from)) {
    const last = out[out.length - 1];
    if (last && last.dir === b.dir && b.from - last.to < 25) last.to = b.to;
    else out.push({ from: b.from, to: b.to, dir: b.dir, radius: Infinity, apex: 0, turn: 0 });
  }
  for (const b of out) {
    let most = 0;
    let sum = 0;
    let weight = 0;
    for (let s = b.from; s <= b.to; s++) most = Math.max(most, Math.abs(path.curvatureAt(s)));
    for (let s = b.from; s <= b.to; s++) if (Math.abs(path.curvatureAt(s)) > most * 0.9) (sum += s), weight++;
    b.radius = 1 / most;
    b.apex = sum / weight;
    b.turn = (Math.abs(path.lookup(path.heading, b.to) - path.lookup(path.heading, b.from)) * 180) / Math.PI;
  }
  return out;
}

const isHairpin = (b: Bend): boolean => b.turn > 110 && b.radius < 62;

/** Stretches of one kind of barrier, or of several that count as the same. */
function barrierRuns(path: RoadPath, side: Side, kinds: readonly BarrierKind[]): { from: number; to: number }[] {
  const out: { from: number; to: number }[] = [];
  let open: { from: number; to: number } | null = null;
  for (let s = path.sMin; s <= path.sMax; s += 2) {
    if (kinds.includes(path.barrierAt(s, side))) {
      if (!open) out.push((open = { from: s, to: s }));
      open.to = s;
    } else open = null;
  }
  return out;
}

// ---------------------------------------------------------------- signs

/** Warning signs on the right, in the order of their weight: the first ones take their place, later ones make way or stay out. */
function warnings(path: RoadPath, bends: readonly Bend[], rules: RoadRules): SignSpot[] {
  const { def } = path;
  const out: SignSpot[] = [];
  const add = (sign: string, s: number, plate?: string, room = 45): boolean => {
    // Rather earlier than in front of a high wall, but never so early that it is forgotten.
    for (const wall of [false, true]) {
      for (let back = 0; back <= room; back += 5) {
        const at = s - back;
        if (at < path.sMin + 30 || tallWall(path, at, 'right') !== wall) continue;
        if (out.every((o) => Math.abs(o.s - at) >= APART)) return out.push(plate ? { sign, s: at, plate } : { sign, s: at }), true;
      }
    }
    return false;
  };
  const letter = (b: Bend): string => (b.dir === 'L' ? 'a' : 'b');
  const notable = bends.filter((b) => b.radius < 260 && b.turn > 14 && b.from < def.length + 60);

  // Three or more in a row are announced together, the hard ones among them once more.
  const series: Bend[][] = [];
  for (const b of notable) {
    const row = series[series.length - 1];
    if (row && b.from - row[row.length - 1].to < 70) row.push(b);
    else series.push([b]);
  }
  for (const b of notable) if (isHairpin(b)) add(`w201${letter(b)}`, b.from - AHEAD, rules.hairpinPlate);
  for (const row of series) if (row.length >= 3 && !isHairpin(row[0])) add(`w202${letter(row[0])}`, row[0].from - AHEAD);
  for (const row of series) {
    row.forEach((b, i) => {
      if (isHairpin(b) || b.radius > 130 || (row.length >= 3 && i === 0)) return;
      add(`w201${letter(b)}`, b.from - AHEAD + 10);
    });
  }

  // Steep slopes of some length; a long descent is announced again.
  for (const [sign, steep] of [['w219', (g: number) => g < -0.066], ['w220', (g: number) => g > 0.08]] as const) {
    let from: number | null = null;
    let last = -Infinity;
    for (let s = path.sMin; s <= def.length; s += 5) {
      const on = steep(path.lookup(path.grade, s));
      if (on) from ??= s;
      if ((!on || s + 5 > def.length) && from !== null) {
        for (let q: number = from; s - q > 180; q += 1300) if (q - last > 700 && add(sign, Math.max(path.sMin + 60, q - 60))) last = q;
        from = null;
      }
    }
  }

  // Falling rocks before the long cuts, not at every one of them.
  const cuts = (['left', 'right'] as const).flatMap((side) => barrierRuns(path, side, ['rockcut']).map((r) => ({ ...r, side }))).sort((a, b) => a.from - b.from);
  let last = -Infinity;
  for (const cut of cuts) {
    if (cut.to - cut.from < 60) continue;
    for (let s = cut.from; s < Math.min(cut.to - 50, def.length); s += 850) {
      if (s - last < 420 || !add(cut.side === 'left' ? 'w228a' : 'w228b', Math.max(path.sMin + 40, s - 50))) continue;
      last = s;
    }
  }
  return out.sort((a, b) => a.s - b.s);
}

/** Arrows on the outside of every bend that needs them, red where it gets serious. */
function curveBoards(path: RoadPath, bends: readonly Bend[]): CurveBoards[] {
  const out: CurveBoards[] = [];
  for (const b of bends) {
    if (b.radius > 200 || b.turn < 25 || b.from > path.def.length + 40) continue;
    // Where the road really turns: not along the transition curves, nor where a tight bend runs out into a wide one.
    const least = Math.max(1 / 280, Math.min(0.6 / b.radius, 1 / 100));
    let { from, to } = b;
    while (Math.abs(path.curvatureAt(from)) < least) from++;
    while (Math.abs(path.curvatureAt(to)) < least * 0.6) to--;
    const boards: CurveBoards = { side: b.dir === 'L' ? 'right' : 'left', from, to, step: Math.max(8.5, Math.min(20, 6 + 0.07 * b.radius)) };
    if (b.radius < 90) boards.red = true;
    out.push(boards);
  }
  return out;
}

/** Convex mirrors where the mountain hides the way out of a tight bend: outside, at the apex, between two boards. */
function mirrors(path: RoadPath, bends: readonly Bend[], curves: readonly CurveBoards[], poles: readonly PoleSpot[]): RoadSpot[] {
  const out: RoadSpot[] = [];
  for (const b of bends) {
    const inside: Side = b.dir === 'L' ? 'left' : 'right';
    if (b.radius > 125 || b.turn < 40 || path.wallHeight(b.apex, inside) < 1.4) continue;
    const side = across(inside);
    const row = curves.find((c) => c.side === side && b.apex >= c.from && b.apex <= c.to);
    const at = row ? boardStations(row) : [];
    const gaps = at.slice(1).map((s, i) => (s + at[i]) / 2).filter((s) => poles.every((p) => p.side !== side || Math.abs(p.s - s) > 4));
    const best = gaps.reduce((a, s) => (Math.abs(s - b.apex) < Math.abs(a - b.apex) ? s : a), gaps[0] ?? b.apex);
    out.push({ s: Math.round(best * 2) / 2, side });
  }
  return out;
}

// ---------------------------------------------------------------- small things in rows

/** Red and white posts behind steel rails; slimmer ones with a red reflector where blocks, stones or a fence are all there is. */
function posts(path: RoadPath, bends: readonly Bend[], rules: RoadRules): PostRun[] {
  const out: PostRun[] = [];
  const last = path.def.length + 60;
  const add = (run: PostRun): void => {
    // A wall next to it runs out along the first metres.
    while (path.wallHeight(run.from, run.side) > 1 && run.from < run.to) run.from++;
    while (path.wallHeight(run.to, run.side) > 1 && run.from < run.to) run.to--;
    if (run.to - run.from > 24) out.push(run);
  };
  for (const side of ['left', 'right'] as const) {
    for (const r of barrierRuns(path, side, ['wbeam'])) if (r.from < last) add({ side, from: r.from + 4, to: Math.min(r.to, last) - 4, step: 17 });
    // Blocks and stones show the edge on a straight road by themselves.
    for (const r of barrierRuns(path, side, ['blocks', 'stoneparapet', 'fence'])) {
      let next = r.from + 3;
      for (const b of bends) {
        if (b.radius >= 260) continue;
        const step = b.radius < 70 ? 12 : 20;
        const to = Math.min(r.to, b.to + 10, last) - 3;
        add({ side, from: Math.max(next, b.from - 17), to, step, model: rules.post ?? 'reflector' });
        next = Math.max(next, to + step);
      }
    }
  }
  return out;
}

/** Kilometre stones and the hundreds between them, on the right unless a high wall stands there. */
function stones(path: RoadPath, { s: s0, km, count }: NonNullable<RoadRules['stones']>): StoneSpot[] {
  const out: StoneSpot[] = [];
  // Not among the flags of the start, nor at the feet of the gantry over the finish.
  const first = Math.ceil((70 - s0) / 100);
  const last = Math.floor((path.sMax - 40 - s0) / 100);
  for (let i = first; i <= last; i++) {
    const s = s0 + i * 100;
    if (Math.abs(s - path.def.length) < 15) continue;
    const side = (['right', 'left'] as const).find((k) => path.wallHeight(s, k) < 0.4) ?? (['right', 'left'] as const).find((k) => path.wallHeight(s, k) <= 2.4);
    if (!side) continue;
    const metres = km * 1000 + count * i * 100;
    const hundred = Math.round((((metres % 1000) + 1000) % 1000) / 100);
    if (hundred === 0) out.push({ s, side, km: Math.round(metres / 1000) });
    else out.push({ s, side, hundred });
  }
  return out;
}

/** The channel runs at the foot of walls and cuts. */
function grates(path: RoadPath): Run[] {
  return (['left', 'right'] as const).flatMap((side) =>
    barrierRuns(path, side, ['stonewall', 'rockcut', 'concretewall']).filter((r) => r.to - r.from > 20).map((r) => ({ side, from: r.from + 6, to: r.to, step: 38 })),
  );
}

function flags(path: RoadPath, models?: readonly string[]): FlagRow[] {
  const end = path.def.length;
  const row = (side: Side, from: number, to: number): FlagRow => (models ? { side, from, to, step: 12, models } : { side, from, to, step: 12 });
  return [
    row('right', -34, 62), row('left', -30, -6), row('left', 14, 62),
    row('right', end - 60, end - 12), row('right', end + 12, end + 72), row('left', end - 64, end - 16), row('left', end + 12, end + 60),
    // Everybody shall see where a ramp begins.
    ...path.def.ramps.flatMap((r) => (['left', 'right'] as const).map((side): FlagRow => ({ side, from: r.from - 12, to: r.from - 12, step: 12, models: ['feather_red'] }))),
  ];
}

// ---------------------------------------------------------------- the power line

/**
 * Poles on the side of the mountain, crossing to the other side only where a view would suffer otherwise and where no
 * view lies beyond the wires. Where both sides are open the line takes another way over the hill and comes back later.
 */
export function powerLine(path: RoadPath, { models = ['pole_a'], end = 'pole_c', every = ['pole_b', 9], step = 42 }: NonNullable<RoadRules['line']>): PoleSpot[][] {
  const spots: number[] = [];
  for (let s = path.sMin + 12; s < path.sMax - 60; ) {
    spots.push(Math.round(s));
    // In tight bends the wires would cut across the road: closer poles keep them beside it.
    let k = 0;
    for (let q = s; q < s + step; q += 6) k = Math.max(k, Math.abs(path.curvatureAt(q)));
    s += Math.min(step, Math.max(24, Math.sqrt(21 / Math.max(k, 1e-4))));
  }
  const views = path.def.views ?? [];
  const inView = (s: number, side: Side): boolean => views.some((v) => v.side === side && s > v.from - 25 && s < v.to + 25);
  /** 0 = left, 1 = right, 2 = no line. */
  const cost = (i: number, state: number): number => {
    if (state === 2) return 4;
    const s = spots[i];
    const side: Side = state ? 'right' : 'left';
    const { uphill } = path.zoneAt(s);
    // At bends that turn away from the pole the wires hang over the inside of the road.
    const outside = path.curvatureAt(s) * (state ? 1 : -1);
    return (uphill === side || uphill === 'both' ? 0 : 2.5) + (inView(s, side) ? 60 : 0) + (outside > 1 / 60 ? 1.5 : 0);
  };
  const change = (i: number, a: number, b: number): number => {
    if (a === b) return 0;
    if (a === 2 || b === 2) return 7;
    const open = inView(spots[i], 'left') || inView(spots[i], 'right') || inView(spots[i - 1], 'left') || inView(spots[i - 1], 'right');
    return 11 + (open ? 25 : 0);
  };
  let best = [cost(0, 0), cost(0, 1), cost(0, 2)];
  const from: number[][] = [[0, 1, 2]];
  for (let i = 1; i < spots.length; i++) {
    const next: number[] = [];
    from.push([]);
    for (let b = 0; b < 3; b++) {
      const total = best.map((c, a) => c + change(i, a, b));
      const a = total.indexOf(Math.min(...total));
      next.push(total[a] + cost(i, b));
      from[i].push(a);
    }
    best = next;
  }
  const states: number[] = [];
  for (let i = spots.length - 1, b = best.indexOf(Math.min(...best)); i >= 0; b = from[i][b], i--) states[i] = b;

  const lines: PoleSpot[][] = [];
  states.forEach((state, i) => {
    if (state === 2) return;
    if (i === 0 || states[i - 1] === 2) lines.push([]);
    const line = lines[lines.length - 1];
    const n = line.length;
    const turning = i === 0 || i === states.length - 1 || states[i - 1] !== state || states[i + 1] !== state;
    line.push({ s: spots[i], side: state ? 'right' : 'left', model: turning ? end : n % every[1] === every[1] - 2 ? every[0] : models[n % models.length] });
  });
  return lines.filter((l) => l.length > 2);
}
