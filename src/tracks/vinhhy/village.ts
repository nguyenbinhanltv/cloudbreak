import { Color, Vector3 } from 'three';
import type { Area } from '../../world/landmarks/batch';
import type { Kit } from '../../world/landmarks/kit';
import { lane, wallAlong, type Point, type ShapeBuilder, type Skin } from '../../world/landmarks/shapes';
import { createRandom } from '../../world/road/noise';
import { BEHIND, facing, LANE_END, LANES, PUBLIC, VILLAGE, type House, type Yard } from './layout';

const PAVED: Skin = { surface: 'render', tint: [0.7, 0.655, 0.565] };
const TRODDEN: Skin = { surface: 'earth', tint: [1.35, 1.36, 1.3] };
/** Whitewash and the paint left over from the house behind it. */
const PAINTS: readonly (readonly [number, number, number])[] = [[1.02, 0.98, 0.88], [0.98, 0.84, 0.6], [0.6, 0.78, 0.86], [0.66, 0.82, 0.68], [0.94, 0.62, 0.5], [1.02, 0.96, 0.84]];
const GATE: Skin = { surface: 'tin', tint: [0.24, 0.46, 0.62] };
const GATE_GREEN: Skin = { surface: 'tin', tint: [0.3, 0.52, 0.42] };

/** The houses of Làng Chài with their pavement, yards and lanes, and everything that stands in front of the doors. */
export function placeVillage(kit: Kit, taps: readonly Vector3[]): void {
  const parts = cutVillage(kit);
  for (const { from, to, area } of parts) {
    const houses = VILLAGE.houses.filter((h) => h.s >= from && h.s < to);
    placeHouses(kit, houses, area);
    connect(kit, houses, taps);
    const yards = VILLAGE.yards.filter((y) => y.from >= from && y.from < to);
    placeYards(kit, yards, area, from);
    fence(kit, houses, area, from);
    pave(kit, from, Math.min(to, 4836), area);
  }
  placeForecourts(kit, parts);
  const { site } = kit;
  const p = new Vector3();
  const at = (s: number, d: number): readonly [number, number] => {
    kit.path.toWorld(s, d, p);
    return [p.x, p.z];
  };
  for (const s of LANES) {
    const out = kit.shape();
    lane(out, site, [at(s, 17), at(s, LANE_END)], 4.4, PAVED, { step: 11, lift: 0.1, designed: 8.4 });
    kit.raise(`vinhhy~lane${s}`, out, { batch: kit.far, area: area(parts, s) });
  }
  // Trodden paths along the backs of the first and the third row.
  for (const d of [36.6, 82.4]) {
    const out = kit.shape();
    lane(out, site, Array.from({ length: 13 }, (_, i) => at(4236 + i * 49, d + (i % 2 ? 0.8 : -0.8))), 2.6, TRODDEN, { step: 16, lift: 0.08, designed: 8.6 });
    kit.raise(`vinhhy~path${d}`, out, { batch: kit.far, area: area(parts, 4500) });
  }
}

interface Part {
  from: number;
  to: number;
  area: Area;
}

const area = (parts: readonly Part[], s: number): Area => (parts.find((p) => s < p.to) ?? parts[parts.length - 1]).area;

/** Three pieces, each hidden as a whole while a hill stands before it. */
function cutVillage({ path, site, area: make }: Kit): Part[] {
  const p = new Vector3();
  return ([[4215, 4452], [4452, 4692], [4692, 4900]] as const).map(([from, to]) => {
    const points: Vector3[] = [];
    for (const s of [from + 10, (from + to) / 2, Math.min(4835, to - 10)]) {
      for (const d of [16, 86, 140]) {
        path.toWorld(s, d, p);
        points.push(new Vector3(p.x, site.land(p.x, p.z, 8.5) + 7.5, p.z));
      }
    }
    return { from, to, area: make(points, BEHIND) };
  });
}

function placeHouses(kit: Kit, houses: readonly House[], where: Area): void {
  const { path, site, near, far } = kit;
  const p = new Vector3();
  const q = new Vector3();
  for (const { model, s, d, yaw, row, tone } of houses) {
    const turn = facing(path, s, yaw);
    path.toWorld(s, d, p);
    // Its floor lies level, a hand above the ground in front of the door, and higher only where the yard behind climbs.
    let y = -Infinity;
    for (const [across, back, less] of [[-2, 0.2, 0], [2, 0.2, 0], [0, 5, 0.25], [-2, 9, 0.5], [2, 9, 0.5]]) {
      q.set(p.x + Math.cos(turn) * across - Math.sin(turn) * back, 0, p.z - Math.sin(turn) * across - Math.cos(turn) * back);
      y = Math.max(y, site.land(q.x, q.z, 8.4) - less);
    }
    // Salt air and sun do not fade every wall alike.
    const [light, hue] = tone;
    // The fronts look at the sea and the morning sun: bright, or the village is a brown line from across the bay.
    const base = 1.5 + 0.16 * light;
    const tint = new Color(base * (1 + 0.12 * hue), base, base * (1.04 - 0.2 * hue));
    (row <= 3 ? near : far).place(model, site.free(p.x, y + 0.03, p.z, turn), { tint, area: where, detail: row === 1 ? 0.75 : 0.45, fade: 2.6 });
  }
}

/** Service cables from the poles to the eaves: two or three from every pole. */
function connect(kit: Kit, houses: readonly House[], taps: readonly Vector3[]): void {
  const { path, site, cables } = kit;
  const eaves = houses.filter((h) => h.row === 1 && h.model !== 'public').map((h) => {
    const p = new Vector3();
    path.toWorld(h.s, h.d - 0.05, p);
    p.y = site.land(p.x, p.z, 8.4) + (h.model.startsWith('tube') ? 6.3 : 3.55);
    return p;
  });
  for (const to of eaves) {
    const from = taps.reduce<Vector3 | null>((best, t) => (!best || t.distanceToSquared(to) < best.distanceToSquared(to) ? t : best), null);
    if (!from || from.distanceTo(to) > 24) continue;
    cables.add(from, to, 0.35 + 0.02 * from.distanceTo(to), 0.016);
  }
}

/** Concrete between the stones beside the road and the doors, poured in bays that never have quite the same colour. */
function pave(kit: Kit, from: number, to: number, where: Area): void {
  const { path, site } = kit;
  const out = kit.shape();
  const random = createRandom(from);
  const p = new Vector3();
  const across = [1.0, 3.2, 5.2, 8.6];
  const row = (s: number): Point[] => across.map((o) => {
    const d = site.edge(s, 1) + o;
    path.toWorld(s, d, p);
    return [p.x, site.ground(s, d) + 0.06, p.z];
  });
  let before = row(from);
  for (let s = from; s < to; ) {
    s = Math.min(to, s + 6 + random() * 3);
    const now = row(s);
    const bay = 0.86 + random() * 0.2;
    for (let i = 0; i + 1 < now.length; i++) {
      const light = bay * (i === 2 ? 1.04 : 1);
      out.quad(before[i], before[i + 1], now[i + 1], now[i], { ...PAVED, tint: [0.7 * light, 0.655 * light, 0.565 * light] });
    }
    before = now;
  }
  kit.raise(`vinhhy~pavement${from}`, out, { area: where });
}

const BLOCK: Skin = { surface: 'render', tint: [0.6, 0.565, 0.5] };

/** Behind the first row every house has its plot: a wall as high as a man's chest in front of it and down one side, open where one walks in. */
function fence(kit: Kit, houses: readonly House[], where: Area, seed: number): void {
  const { path, site } = kit;
  const random = createRandom(seed + 11);
  const out = kit.shape();
  const a = new Vector3();
  const b = new Vector3();
  const p = new Vector3();
  for (const { s, d, yaw, row } of houses) {
    if (row < 2 || row > 5 || random() < 0.16) continue;
    const turn = facing(path, s, yaw);
    path.toWorld(s, d, p);
    /** `across` to the right as seen from the house, `front` metres before its door. */
    const at = (across: number, front: number, v: Vector3): Vector3 => v.set(p.x + Math.cos(turn) * across + Math.sin(turn) * front, 0, p.z - Math.sin(turn) * across + Math.cos(turn) * front);
    const paint = PAINTS[Math.floor(random() * PAINTS.length)];
    const skin: Skin = random() < 0.45 ? BLOCK : { surface: 'render', tint: paint };
    const [l, r] = [-3.6 - random() * 1.6, 3.6 + random() * 1.6];
    const front = 3 + random() * 1.4;
    const high = 0.95 + random() * 0.5;
    const gate = l + 1 + random() * (r - l - 3.4);
    const deep = -(4 + random() * 7);
    const piece = (x0: number, z0: number, x1: number, z1: number): void => {
      at(x0, z0, a);
      at(x1, z1, b);
      const y = Math.max(site.land(a.x, a.z, 8.4), site.land(b.x, b.z, 8.4));
      wallAlong(out, a, b, 0.07, y - 0.6, y + high, skin, skin, true);
    };
    piece(l, front, gate, front);
    piece(gate + 1.5, front, r, front);
    if (random() < 0.7) piece(l, front, l, deep);
    if (random() < 0.7) piece(r, front, r, deep);
  }
  kit.raise(`vinhhy~plots${seed}`, out, { batch: kit.far, area: where, detail: 0.8 });
}

/** Low painted walls with a gate, washing and gear behind them. */
function placeYards(kit: Kit, yards: readonly Yard[], where: Area, seed: number): void {
  const { path, site, near } = kit;
  const random = createRandom(seed + 3);
  const out = kit.shape();
  const a = new Vector3();
  const b = new Vector3();
  const place = (model: string, s: number, d: number, turn = 0, detail = 0.55): void => {
    path.toWorld(s, d, a);
    near.place(model, site.free(a.x, site.land(a.x, a.z, 8.4) + 0.02, a.z, facing(path, s, turn)), { area: where, detail, fade: 5 });
  };
  for (const { from, to, kind } of yards) {
    const wide = to - from;
    const paint = PAINTS[Math.floor(random() * PAINTS.length)];
    if (wide > 3.2 && kind < 0.8) wall(out, kit, a, b, from, to, paint, random);
    const mid = (from + to) / 2;
    if (kind < 0.38 && wide > 4.5) place('clothesline', mid, 19.6, (random() - 0.5) * 0.3);
    else if (kind < 0.62) place(random() < 0.5 ? 'coracle_a' : 'coracle_c', mid + 0.6, 18.4, random() * 6);
    else if (kind < 0.8) place('drums', mid, 18.6, random() * 6, 0.4);
    // Open to the road: a place to mend nets.
    else {
      place(random() < 0.5 ? 'nets_a' : 'nets_b', mid - 0.6, 16.8, random() * 6, 0.5);
      place('boxes', mid + 1.6, 18, random() * 0.6, 0.4);
    }
    if (wide > 8.5) place(random() < 0.5 ? 'coracle_b' : 'boxes', from + 1.8, 21, random() * 6, 0.4);
  }
  // The low building has a wall of its own in the model; beside it the garden stays open.
  kit.raise(`vinhhy~yards${seed}`, out, { area: where });
}

function wall(out: ShapeBuilder, { path, site }: Kit, a: Vector3, b: Vector3, from: number, to: number, paint: readonly [number, number, number], random: () => number): void {
  const D = 16.6;
  const side: Skin = { surface: 'render', tint: paint };
  const cap: Skin = { surface: 'render', tint: [0.78, 0.74, 0.66] };
  const piece = (s0: number, s1: number, half: number, low: number, high: number, skin: Skin, top: Skin, ends: boolean): void => {
    path.toWorld(s0, D, a);
    path.toWorld(s1, D, b);
    const y = Math.max(site.land(a.x, a.z, 8.4), site.land(b.x, b.z, 8.4));
    wallAlong(out, a, b, half, y + low, y + high, skin, top, ends);
  };
  const high = 1.15 + random() * 0.45;
  const gate = to - from > 5 ? from + 1.4 + random() * (to - from - 4.4) : NaN;
  const runs = Number.isNaN(gate) ? [[from, to]] : [[from, gate], [gate + 1.9, to]];
  for (const [s0, s1] of runs) {
    piece(s0, s1, 0.08, -0.5, high, side, cap, false);
    piece(s0, s1, 0.13, high, high + 0.07, cap, cap, true);
  }
  if (Number.isNaN(gate)) return;
  for (const s of [gate, gate + 1.9]) {
    piece(s - 0.17, s + 0.17, 0.17, -0.5, high + 0.42, side, cap, true);
    piece(s - 0.23, s + 0.23, 0.23, high + 0.42, high + 0.52, cap, cap, true);
  }
  const leaf = random() < 0.5 ? GATE : GATE_GREEN;
  piece(gate + 0.19, gate + 1.71, 0.025, 0.08, high + 0.2, leaf, leaf, true);
}

/** Tables under the awnings, motorbikes at the doors, crates and nets on the pavement. Nothing stands closer than a metre behind the stones. */
function placeForecourts(kit: Kit, parts: readonly Part[]): void {
  const { site, near } = kit;
  const random = createRandom(97);
  const bikes = ['motorbike_a', 'motorbike_c', 'motorbike_b', 'motorbike_d', 'motorbike_e'];
  let n = 0;
  const place = (model: string, s: number, d: number, turn: number, detail: number): void => {
    near.place(model, site.beside(s, d, { lift: 0.07, turn: turn - Math.PI / 2 }), { area: area(parts, s), detail, fade: 6 });
  };
  for (const { model, s, d, row } of VILLAGE.houses) {
    if (row !== 1 || model === 'public') continue;
    const luck = random();
    if (model.startsWith('cafe')) {
      place('chairs_table', s - 1.5, d - 2.6, random() * 6, 0.46);
      place('chairs_table', s + 1.7, d - 3.1, random() * 6, 0.46);
      place(bikes[n++ % 5], s + 3.1, d - 1.6, Math.PI + 0.3, 0.36);
    } else if (model === 'workshop') {
      place('drums', s + 3.4, d - 1.3, 0.4, 0.45);
      place(bikes[n++ % 5], s - 1.8, d - 2, 0.7, 0.45);
    } else if (luck < 0.34) {
      // Leaning on their stands, side by side.
      place(bikes[n++ % 5], s - 1.3, d - 1.5, Math.PI + 0.25 + random() * 0.3, 0.45);
      if (luck < 0.12) place(bikes[n++ % 5], s - 0.4, d - 1.55, Math.PI + 0.3, 0.45);
    } else if (luck < 0.48) place('boxes', s + 1.6, d - 1.3, random() * 0.5, 0.42);
    else if (luck < 0.58) place('chairs_table', s, d - 2.4, random() * 6, 0.5);
    else if (luck < 0.66) place(random() < 0.65 ? 'boxes' : 'nets_b', s + 1, d - 1.9, random() * 6, 0.36);
    else if (luck < 0.72) place('coracle_b', s + 1.2, d - 1.7, random() * 6, 0.45);
  }
  // Under the flag of the low building.
  place('seat', PUBLIC.s - 5.5, PUBLIC.d - 6.2, 0, 0.6);
  place('seat', PUBLIC.s + 5.5, PUBLIC.d - 6.2, 0, 0.6);
}
