import type { Pile, Trail } from './SnowHunt';

/**
 * A silver pheasant bursts out of a heap where the pass is quietest and flies ahead of the car, low over the road, from one
 * good heap to the next and along the prints. The feathers it loses on its way can be caught. Where it flies follows from
 * the snow alone, so the snow of a day stays as it was.
 */
export const BIRD = { from: 1805, to: 2262, seen: 46, share: 0.5 } as const;
/** Metres between two feathers at least, and between a feather and the next heap. */
const APART = 34;
const CLEAR = 9;
/** Metres before and behind a heap over which it flies straight. */
const HOLD = 3;
/** Metres it takes from a row of heaps to the prints behind it, and metres to the side that are easy for every metre of road. */
const TURN = 24;
const EASY = 0.11;

export interface Feather {
  readonly s: number;
  readonly d: number;
  /** Time of the race when the car caught it, -1 while it lies there. */
  caught: number;
  passed: boolean;
}

export interface Flight {
  /** Where it comes out of the snow. */
  readonly from: number;
  readonly to: number;
  readonly feathers: readonly Feather[];
  /** Offset over the road at a station. */
  at(s: number): number;
}

const GOOD: Partial<Record<Pile['kind'], number>> = { gold: 3, gift: 1.2, boost: 1 };

export function flightOf(piles: readonly Pile[], trails: readonly Trail[]): Flight {
  const near = piles.filter((p) => p.s > BIRD.from - 8 && p.s < BIRD.to + 8);
  const nodes: { s: number; d: number }[] = [];
  // Heaps in rows, prints one after the other: whatever comes first along the road.
  const rows: Pile[][] = [];
  for (const p of near) {
    const last = rows[rows.length - 1];
    if (last && p.s - last[0].s < 20) last.push(p);
    else rows.push([p]);
  }
  const stops = [
    ...rows.map((row) => ({ s: row[0].s, row, prints: null })),
    ...trails.filter((t) => t.to > BIRD.from && t.from < BIRD.to).map((t) => ({ s: Math.max(BIRD.from, t.from), row: null, prints: t.prints })),
  ].sort((a, b) => a.s - b.s);
  for (const [i, { row, prints }] of stops.entries()) {
    const last = nodes[nodes.length - 1];
    if (prints) {
      nodes.push(...prints.filter((p, k) => k % 5 === 0 && p.s > (last ? last.s + TURN : BIRD.from)).map(({ s, d }) => ({ s, d })));
      continue;
    }
    const from = Math.min(...row.map((p) => p.s)) - HOLD;
    const to = Math.max(...row.map((p) => p.s)) + HOLD;
    const before = last?.d ?? 0;
    const next = stops[i + 1]?.prints?.find((p) => p.s > to + TURN)?.d ?? null;
    // Metres to the side for which there is hardly time.
    const leap = (d: number, other: number, room: number): number => 0.25 * Math.abs(d - other) + 1.6 * Math.max(0, Math.abs(d - other) - EASY * room);
    // Rather a present less than a leap across the road, and never into a stone.
    const worth = (d: number, good: number): number => good - (last ? leap(d, before, from - last.s) : 0) - (next === null ? 0 : leap(d, next, TURN))
      - row.reduce((sum, p) => sum + (GOOD[p.kind] ? 0 : (p.kind === 'rock' ? 40 : 12) * Math.max(0, 1 - Math.abs(p.d - d) / 2.4)), 0);
    const ways = [{ d: before, good: 0 }, ...row.filter((p) => GOOD[p.kind]).map((p) => ({ d: p.d, good: GOOD[p.kind]! }))];
    const { d } = ways.reduce((x, y) => (worth(y.d, y.good) > worth(x.d, x.good) ? y : x));
    nodes.push({ s: from, d }, { s: to, d });
  }
  const at = (s: number): number => {
    const i = nodes.findIndex((n) => n.s > s);
    if (i <= 0) return (i ? nodes[nodes.length - 1] : nodes[0])?.d ?? 0;
    const [a, b] = [nodes[i - 1], nodes[i]];
    const u = Math.max(0, (s - a.s) / (b.s - a.s));
    return a.d + (b.d - a.d) * u * u * (3 - 2 * u);
  };
  const feathers: Feather[] = [];
  for (let s = BIRD.from + 12; s < BIRD.to; s++) {
    if (near.some((p) => Math.abs(p.s - s) < CLEAR)) continue;
    feathers.push({ s, d: at(s), caught: -1, passed: false });
    s += APART;
  }
  return { from: BIRD.from, to: BIRD.to, feathers, at };
}
