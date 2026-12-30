import { Vector3 } from 'three';
import type { FloraKit, Ground2, KeepClear, Random } from '../../world/plans/flora';
import type { RoadPath } from '../../world/RoadPath';
import { lineDistance } from '../../world/shaders/foliageField';
import type { Side } from '../types';
import type { Plant } from './flora';

type Kit = FloraKit<Plant>;

// ------------------------------------------------------------------ what the plants go round

/** Fronts and depth of the six rows of houses, metres right of the road, and the lanes between their plots. */
const ROWS: readonly (readonly [front: number, back: number])[] = [[16, 29], [40, 52], [62, 73], [86, 97], [112, 123], [140, 151]];
const VILLAGE = { from: 4222, to: 4836 };
const LANES = [4330, 4450, 4570, 4690];

/** The ground of the houses. What the landmark plan knows better comes on top of it. */
function village(path: RoadPath): KeepClear {
  return {
    shape: 'where',
    covers(x, z, margin) {
      if (x < -290 || x > 420 || z < 3040 || z > 3680) return false;
      const n = path.nearest(x, z, 175);
      if (!n || n.d < 14 || n.s < VILLAGE.from || n.s > VILLAGE.to) return false;
      if (LANES.some((s) => Math.abs(n.s - s) < 2.5 + margin * 0.4)) return true;
      return ROWS.some(([front, back]) => n.d > front - margin && n.d < back + margin);
    },
  };
}

/** Things of the document that stand on ground where something would grow. */
export function keptFree(path: RoadPath): KeepClear[] {
  const p = { x: 0, y: 0, z: 0 };
  const at = (s: number, d: number, radius: number): KeepClear => {
    path.toWorld(s, d, p);
    return { shape: 'disc', x: p.x, z: p.z, radius };
  };
  return [
    village(path),
    // The viewpoint: benches with the round table, and the map.
    at(850, -13, 4.2), at(905, -13, 1.8),
    // Parasols, coracles, kiosk and the way down to them.
    { shape: 'path', points: [[-62, 1359], [-46, 1384], [-18, 1414]], half: 4 }, { shape: 'disc', x: -69, z: 1325, radius: 5 }, { shape: 'box', x: 21, z: 1430, halfX: 3, halfZ: 3.4 },
    // The shrine with its steps, and the brook in its gravel.
    { shape: 'box', x: -79, z: 2862, halfX: 7, halfZ: 8 }, { shape: 'path', points: [[-750, 3350], [-450, 3200], [-250, 3090], [-150, 3045], [-110, 3037], [-80, 3036], [-62, 3034]], half: 3.6 },
    // Quay: nets, racks, the ice house.
    { shape: 'path', points: [[-14, 3138], [130, 3261], [388, 3483]], half: 15 },
  ];
}

// ------------------------------------------------------------------ tools

/** The sea wind shears everything towards the south-west, inland. As the yaw at which the +x side of a plant points there. */
const LEE = Math.atan2(-0.68, -0.73);

const normal = new Vector3();

interface Place {
  yaw?: number;
  gap?: number;
  margin?: number;
  /** Share of the slope the plant follows. */
  hold?: number;
  /** Less than this share of the size is not planted at all. */
  least?: number;
  /** A place chosen by hand in a window that may have a few plants in it. */
  bold?: boolean;
  leanX?: number;
  leanZ?: number;
}

/** Sets a plant on the open ground away from the walls, with a heading of its own, as tall as the views allow. */
function stand(kit: Kit, kind: Plant, x: number, z: number, size: number, random: Random, o: Place = {}): boolean {
  if (!kit.clear(x, z, o.margin ?? 0.8) || kit.taken(x, z, o.gap ?? 1.6)) return false;
  const y = kit.terrain.heightAt(x, z);
  if (y < 1.4) return false;
  const free = o.bold ? 99 : kit.room(x, y, z, 1.2 * size);
  const fit = Math.min(size, free / kit.top(kind));
  if (fit < size * (o.least ?? 0.55)) return false;
  kit.terrain.normalAt(x, z, normal);
  const hold = o.hold ?? 0.7;
  kit.take(x, z);
  kit.put(kind, x, y - 0.1 * fit, z, fit, o.yaw ?? random() * 6.28, random, {
    slopeX: (-normal.x / normal.y) * hold, slopeZ: (-normal.z / normal.y) * hold, leanX: o.leanX, leanZ: o.leanZ, off: Math.max(0, kit.road(x, z).dist - 8),
  });
  return true;
}

/** Walks along a line of points, `step` metres at a time; `left` and `ahead` are the directions of the line there. */
function along(line: readonly Ground2[], step: () => number, visit: (x: number, z: number, leftX: number, leftZ: number) => void): void {
  let rest = 0;
  for (let i = 0; i + 1 < line.length; i++) {
    const [ax, az] = line[i];
    const dx = line[i + 1][0] - ax;
    const dz = line[i + 1][1] - az;
    const length = Math.hypot(dx, dz);
    for (; rest < length; rest += step()) visit(ax + (dx * rest) / length, az + (dz * rest) / length, dz / length, -dx / length);
    rest -= length;
  }
}

const between = (random: Random, a: number, b: number): number => a + random() * (b - a);

// ------------------------------------------------------------------ the beaches

/** Water lines of sand, with the land on their right-hand side. */
const COVE: readonly Ground2[] = [[56, 1256], [28, 1272], [-5, 1274], [-34, 1300], [-46, 1335], [-36, 1367], [-10, 1388], [28, 1393], [78, 1386]];
const SOUTH: readonly Ground2[] = [[430, 3540], [500, 3590], [600, 3618], [720, 3612], [850, 3570], [980, 3495]];
const MOUTH: readonly Ground2[] = [[-52, 2996], [-62, 3034], [-52, 3068]];
const SMALL: readonly (readonly Ground2[])[] = [[[405, 2234], [365, 2248], [325, 2262]], [[-14, 2543], [-50, 2609], [-60, 2689]]];

/** Coconut palms of the cove: three where the bend begins, four at the end of the car park. They lean out over the sand. */
function covePalms(kit: Kit): void {
  const random = kit.random(5201);
  const p = { x: 0, y: 0, z: 0 };
  for (const [s, d, size] of [[1586, -23, 0.84], [1590.5, -26.5, 0.98], [1595, -22.4, 0.72], [1829, -25, 0.9], [1833, -28.5, 0.76], [1837.5, -24, 1], [1842, -27.6, 0.82]] as const) {
    kit.path.toWorld(s, d, p);
    const q = { x: p.x, z: p.z };
    kit.path.toWorld(s, d - 10, p);
    const [ox, oz] = [(p.x - q.x) / 10, (p.z - q.z) / 10];
    const lean = between(random, 0.1, 0.24);
    stand(kit, 'palm_dua', q.x, q.z, size, random, { hold: 0, bold: true, gap: 2.4, leanX: ox * lean, leanZ: oz * lean });
  }
  // One almond tree gives the parked cars some shade.
  kit.path.toWorld(1752, -13.4, p);
  stand(kit, 'tree_bang', p.x, p.z, 0.86, random, { hold: 0, bold: true, gap: 4 });
}

/** Behind a beach: creepers over the dune, clumps of screw pine, agaves, straw where the sand ends. */
function dune(kit: Kit, line: readonly Ground2[], seed: number, sand: number, o: { pandan: number; vines: number; agave: number }): void {
  const random = kit.random(seed);
  // `along` gives the left side; the land is on the right.
  if (o.pandan > 0) {
    along(line, () => between(random, 3.2, 6), (x, z, lx, lz) => {
      if (kit.noise(x * 0.035 + 3, z * 0.035 + 8) < 1 - o.pandan) return;
      for (let i = 0; i < 2; i++) {
        const back = sand + between(random, 0, 7);
        stand(kit, 'dua_dai', x - lx * back + between(random, -1.5, 1.5), z - lz * back + between(random, -1.5, 1.5), between(random, 0.72, 1.14), random, { gap: 1.9, hold: 0.2 });
      }
    });
  }
  along(line, () => 1.25, (x, z, lx, lz) => {
    // The runners come out of the dune in tongues towards the water.
    const tongue = kit.noise(x * 0.09 + 11, z * 0.09 + 2);
    if (random() < o.vines * 1.5) {
      const back = sand - 7 * tongue + between(random, 0, 9);
      stand(kit, 'muong', x - lx * back, z - lz * back, between(random, 0.55, 1), random, { gap: 0.7, hold: 0.9, margin: 0.4 });
    }
    if (random() < 0.55) {
      const back = sand + between(random, 1, 12);
      stand(kit, 'grass_straw', x - lx * back, z - lz * back, between(random, 0.7, 1.25), random, { gap: 0.5, hold: 0.8, margin: 0.2 });
    }
  });
  if (o.agave > 0) along(line, () => between(random, 10, 22), (x, z, lx, lz) => {
    if (random() > o.agave) return;
    const back = sand + between(random, 0, 6);
    for (let i = 0; i < 3; i++) stand(kit, random() < 0.14 ? 'agave_mast' : 'agave', x - lx * back + between(random, -2, 2), z - lz * back + between(random, -2, 2), between(random, 0.6, 1.15), random, { gap: 1.1, hold: 0.4 });
  });
}

/** The grove behind the southern beach: groups that lean out to the water, their feet in shade and straw. */
function southernPalms(kit: Kit): void {
  const random = kit.random(5203);
  along(SOUTH, () => between(random, 26, 46), (x, z, lx, lz) => {
    const back = between(random, 25, 40);
    const many = 3 + Math.floor(random() * 4);
    for (let i = 0; i < many; i++) {
      const a = random() * 6.28;
      const r = 2.4 + random() * 6;
      const lean = between(random, 0.02, 0.26);
      kit.plant('palm_dua', x - lx * back + Math.cos(a) * r, z - lz * back + Math.sin(a) * r, between(random, 0.7, 1.06), random, { gap: 2.6, leanX: lx * lean + between(random, -0.04, 0.04), leanZ: lz * lean + between(random, -0.04, 0.04) });
    }
  });
}

export function beaches(kit: Kit): void {
  covePalms(kit);
  southernPalms(kit);
  dune(kit, COVE, 5210, 19, { pandan: 0.62, vines: 0.5, agave: 0.6 });
  dune(kit, SOUTH, 5212, 24, { pandan: 0.55, vines: 0.45, agave: 0.4 });
  dune(kit, MOUTH, 5214, 10, { pandan: 0.85, vines: 0.3, agave: 0 });
  for (const [i, line] of SMALL.entries()) dune(kit, line, 5216 + i, 12, { pandan: 0.4, vines: 0.35, agave: 0 });
}

// ------------------------------------------------------------------ the village

/** Palms and almond trees between the rows of houses, almond trees along the front and on the quay, bougainvillea at the walls. */
export function gardens(kit: Kit): void {
  const random = kit.random(5301);
  const p = { x: 0, y: 0, z: 0 };
  const at = (s: number, d: number): Ground2 => {
    kit.path.toWorld(s, d, p);
    return [p.x, p.z];
  };
  // In front of the first row, between the lamps and the doors.
  for (let s = 4242; s < 4836; s += between(random, 26, 44)) {
    const [x, z] = at(s, between(random, 12.6, 13.4));
    if (LANES.some((l) => Math.abs(l - s) < 6)) continue;
    stand(kit, 'tree_bang', x, z, between(random, 0.7, 0.92), random, { hold: 0, bold: true, gap: 6, margin: 0.6 });
  }
  // Two on the quay, their crowns no higher than the parapet and a man.
  for (const [s, d] of [[4562, -17.6], [4760, -17.4]] as const) stand(kit, 'tree_bang', ...at(s, d), 0.8, random, { hold: 0, gap: 4, margin: -20, least: 0.7 });
  // Backyards.
  const yards: readonly (readonly [number, number])[] = [[31.5, 37.5], [55, 59.5], [76.5, 83], [100, 109], [126, 137], [154, 172]];
  for (const [i, [a, b]] of yards.entries()) {
    for (let s = 4226 + random() * 14; s < 4850; s += between(random, 5, 12)) {
      const [x, z] = at(s, between(random, a, b));
      const r = random();
      if (r < 0.4) kit.plant('palm_dua', x, z, between(random, 0.68, 1), random, { gap: 3, leanX: between(random, -0.09, 0.09), leanZ: between(random, -0.09, 0.09) });
      else if (r < 0.56) stand(kit, 'tree_bang', x, z, between(random, 0.72, 0.98), random, { hold: 0, gap: 4 });
      else if (r < 0.72 && i > 2) stand(kit, 'tree_coc', x, z, between(random, 0.8, 1.05), random, { hold: 0, gap: 4 });
      else if (r < 0.86) stand(kit, 'bush_B', x, z, between(random, 0.7, 1.1), random, { gap: 1.4 });
      else stand(kit, 'scrub_thorn', x, z, between(random, 0.6, 0.95), random, { gap: 1.8 });
      for (let k = 0; k < 4; k++) stand(kit, random() < 0.5 ? 'weed' : 'grass_straw', x + between(random, -4, 4), z + between(random, -4, 4), between(random, 0.7, 1.2), random, { gap: 0.5, margin: 0.2 });
    }
  }
  // At the front walls: every fifth house or so, magenta twice as often as white.
  for (let s = 4234; s < 4830; s += between(random, 16, 46)) {
    if (LANES.some((l) => Math.abs(l - s) < 4)) continue;
    stand(kit, random() < 0.68 ? 'hoa_giay' : 'hoa_giay_white', ...at(s, 14.8), between(random, 0.62, 1.05), random, { hold: 0, bold: true, gap: 2.2, margin: 0.3 });
  }
  // Round the shrine on its rock: two old bushes at the steps, straw, cactus on the edge.
  for (const [x, z, kind, size] of [[-70.5, 2872, 'hoa_giay', 0.95], [-88, 2871.5, 'hoa_giay_white', 0.85], [-90, 2856, 'tree_wind', 0.8], [-76.2, 2849.6, 'cactus_pad', 0.95], [-79.4, 2848.2, 'cactus_low', 1.1], [-88.5, 2849, 'cactus_pad', 0.8]] as const) {
    stand(kit, kind, x, z, size, random, { yaw: LEE, margin: 0, gap: 1.2 });
  }
}

// ------------------------------------------------------------------ rock, crests, the climb

/** Stretches of wall and bank on the right whose edge carries cactus. */
const RIGHT_WALLS: readonly (readonly [from: number, to: number, share: number])[] = [[700, 1180, 0.7], [1180, 1480, 0.55], [2060, 2470, 1], [2530, 2900, 0.6], [2950, 3200, 0.75], [3430, 3640, 0.6], [3925, 4095, 0.7]];

/** Prickly pear: a ragged hedge up Dốc Xương Rồng on the right, clumps opposite, and groups on the edges of the walls. */
export function cactus(kit: Kit): void {
  const random = kit.random(5401);
  const clump = (s: number, side: Side, off: number, size: number): void => {
    kit.low('cactus_pad', s, side, kit.start(s, side) + off, size, random);
    if (random() < 0.7) kit.low('cactus_low', s + between(random, -1.6, 1.6), side, kit.start(s, side) + Math.max(0.2, off + between(random, -0.9, 1.2)), size * between(random, 0.65, 0.95), random);
  };
  for (let s = 1890; s < 2232; s += between(random, 2.1, 3.9)) {
    // The hedge has gaps where goats go through.
    if (kit.noise(s * 0.07, 4.4) < 0.24) continue;
    clump(s, 'right', between(random, 0.5, 2.1), between(random, 0.85, 1.3));
    if (random() < 0.45) kit.low('cactus_pad', s, 'right', kit.start(s, 'right') + between(random, 2.6, 5), between(random, 0.7, 1.15), random);
  }
  for (let s = 1896; s < 2210; s += between(random, 5, 11)) clump(s, 'left', between(random, 0.7, 3.4), between(random, 0.7, 1.05));
  for (const [from, to, share] of RIGHT_WALLS) {
    for (let s = from + 6; s < to - 4; s += between(random, 7, 19)) {
      if (random() > share) continue;
      const many = 1 + Math.floor(random() * 3);
      for (let i = 0; i < many; i++) clump(s + i * between(random, 1.1, 2.2), 'right', between(random, 0.15, 1.5), between(random, 0.7, 1.15));
    }
  }
  // Candelabra spurges: the group on the climb, one at each end of the walls.
  const p = { x: 0, y: 0, z: 0 };
  const tall = (s: number, d: number, size: number, bold = false): void => {
    kit.path.toWorld(s, d, p);
    stand(kit, 'cactus_tall', p.x, p.z, size, random, { hold: 0, gap: 1.2, bold, margin: bold ? 0.5 : undefined });
  };
  for (const [s, d, size] of [[2188, 14, 1.06], [2190.6, 15.8, 0.86], [2192.4, 13.6, 0.7], [1902, 15.4, 0.9], [2047, 14.8, 1], [2476, 13.6, 0.95], [2484, 16, 0.75], [1166, 15.6, 0.9], [3206, 13.8, 0.98], [3914, 15, 0.85], [692, 14, 0.9], [2226, -15, 0.8], [2262, -17, 0.95]] as const) tall(s, d, size);
  // Dốc Xương Rồng has its name from these: single ones against the sky beyond the rail and a loose row over the bank, all the way up.
  for (let s = 1906; s < 2200; s += between(random, 17, 31)) {
    const many = random() < 0.4 ? 2 : 1;
    for (let i = 0; i < many; i++) tall(s + i * 2.3, -between(random, 9.9, 12.4), between(random, 0.82, 1.24), true);
  }
  for (let s = 1898; s < 2056; s += between(random, 9, 19)) tall(s, between(random, 11.2, 15), between(random, 0.85, 1.3), true);
}

/** Dragon trees in the cracks of the rock: over the gap, on the last block before the bay, out on the headland. */
export function dragonTrees(kit: Kit): void {
  const random = kit.random(5501);
  for (const [s, side, off] of [
    [2548, 'left', 0.7], [2571, 'right', 0.4], [2618, 'left', 1.2], [2640, 'right', 0.6], [2693, 'left', 0.5], [2700, 'left', 1.7], [2741, 'right', 0.9], [2766, 'left', 0.8], [2797, 'right', 0.3], [2828, 'left', 0.6],
    [2846, 'right', 1.1], [2872, 'left', 0.9], [2893, 'right', 0.5], [2086, 'right', 0.6], [2322, 'right', 0.5], [2404, 'right', 0.9], [742, 'right', 0.8], [934, 'right', 0.5], [3118, 'right', 0.7],
  ] as const) kit.low('dracaena', s, side, kit.start(s, side) + off, between(random, 0.75, 1.12), random);
  // On top of the last block, 13 m above its foot. It is a model and not part of the land.
  const p = { x: 0, y: 0, z: 0 };
  const { path } = kit;
  path.toWorld(LAST_BLOCK.s, -(path.lookup(path.halfLeft, LAST_BLOCK.s) + path.def.shoulder + LAST_BLOCK.behind), p);
  kit.put('dracaena', p.x, LAST_BLOCK.top - 0.35, p.z, 0.92, 2.1, random, { off: 10 });
  // The crest of the headland, between the stacks.
  for (const [x, z] of [[452, 1765], [470, 1731], [493, 1681], [408, 1812], [371, 1868], [537, 1846], [606, 1908], [702, 1990], [789, 2046]] as const) {
    stand(kit, 'dracaena', x + between(random, -2, 2), z + between(random, -2, 2), between(random, 0.8, 1.15), random, { hold: 0, gap: 1.2 });
  }
}

/** The standing slab at whose edge the bay appears: `last_block` in rocks.ts, its foot at y 77. */
export const LAST_BLOCK = { s: 2926.4, behind: 7.5, top: 89.8 };

/** Agaves: the bed of the viewpoint, and escaped ones along the shoulder of the climb. Some have flowered and are dying. */
export function agaves(kit: Kit): void {
  const random = kit.random(5601);
  const p = { x: 0, y: 0, z: 0 };
  for (let i = 0; i < 9; i++) {
    kit.path.toWorld(872 + i * 2.6 + between(random, -0.6, 0.6), -13.4 + between(random, -1, 1), p);
    stand(kit, i === 4 ? 'agave_mast' : 'agave', p.x, p.z, between(random, 0.8, 1.15), random, { hold: 0.3, gap: 1.3 });
  }
  for (let s = 1884; s < 2060; s += between(random, 5, 13)) {
    const side: Side = random() < 0.6 ? 'left' : 'right';
    kit.low(random() < 0.16 ? 'agave_mast' : 'agave', s, side, kit.start(s, side) + between(random, 0.6, 2.4), between(random, 0.7, 1.15), random);
  }
}

// ------------------------------------------------------------------ what the wind has shaped

/** Backs of the spurs and the edge of the cut on which single wind-bent trees stand against the sky. */
const CRESTS: readonly (readonly Ground2[])[] = [
  [[-60, 765], [120, 775], [240, 788], [340, 795]], [[-150, 1555], [80, 1525], [260, 1495], [400, 1475]], [[170, 1797], [290, 1792]],
  [[505, 1668], [478, 1722], [440, 1772], [520, 1840], [600, 1912], [690, 1985], [785, 2050], [880, 2105]], [[440, 1772], [398, 1822], [362, 1880]], [[-350, 2232], [-80, 2208], [80, 2202], [160, 2210]],
  [[-420, 2930], [-240, 2915], [-140, 2911]], [[-480, 215], [-260, 232], [-110, 242]],
];

/** Combed trees. By hand: the one on the notch the driver sees when he leaves the tightest bend, and the one on the massif. */
export function windTrees(kit: Kit): void {
  const random = kit.random(5701);
  const comb = (): number => LEE + between(random, -0.3, 0.3);
  stand(kit, 'tree_wind', 447, 1765, 1.12, random, { yaw: LEE, hold: 0, bold: true, gap: 2 });
  for (const [s, off, size] of [[2458, 1.4, 1.02], [2437, 2.2, 0.8], [2338, 1.6, 0.9], [2074, 1.8, 0.95], [1012, 1.8, 0.86], [806, 1.7, 0.94], [3024, 1.8, 0.9], [3168, 1.6, 0.8]] as const) {
    // At the edge of a cut the ground beside the road is not that of the land, so the engine sets it, lee side away from the sea.
    const a = kit.path.lookup(kit.path.heading, s);
    const facing = Math.atan2(-Math.sin(a), -Math.cos(a));
    kit.tree('tree_wind', s, 'right', kit.start(s, 'right') + off, size, random, { turn: LEE - facing, gap: 1.6 });
  }
  for (const line of CRESTS) {
    along(line, () => between(random, 16, 38), (x, z, lx, lz) => {
      const o = between(random, -7, 7);
      stand(kit, 'tree_wind', x + lx * o, z + lz * o, between(random, 0.72, 1.14), random, { yaw: comb(), hold: 0, gap: 3 });
    });
  }
}

/** The seaward slope below 60 m: shrubs sheared by the wind, in clumps, every one of them rising inland. */
export async function shorn(kit: Kit): Promise<void> {
  const random = kit.random(5801);
  const { path } = kit;
  const p = { x: 0, y: 0, z: 0 };
  for (let s = path.sMin + 2; s < 4090; s += 3.3) {
    // In the gap there is no slope, and on the beach another growth.
    if (s > 2505 && s < 2925) continue;
    const sand = s > 1490 && s < 1890;
    const edge = path.lookup(path.halfLeft, s) + path.def.shoulder;
    for (let off = 5; off < 150; off += off < 50 ? 3.4 : 4.4) {
      if (random() > 0.62) continue;
      path.toWorld(s + between(random, -1.6, 1.6), -(edge + off + between(random, -1.6, 1.6)), p);
      const { x, z } = p;
      const clump = kit.noise(x * 0.085 + 17, z * 0.085 + 5) * 0.6 + kit.noise(x * 0.021 + 1, z * 0.021 + 30) * 0.4;
      if (clump < 0.5 || Math.abs(kit.road(x, z).s - s) > 12) continue;
      const y = kit.terrain.heightAt(x, z);
      if (y > 62 || y < 3) continue;
      const m = kit.terrain.masksAt(x, z, MASKS);
      if (random() < m.rock * 1.3 + m.sand * 1.2) continue;
      // Nothing taller than a metre below the road along the bay.
      const low = s > 2920 && s < 3530 && off < 60;
      if ((low && off < 34) || (sand && off < 64)) continue;
      const size = low ? between(random, 0.42, 0.6) : (0.55 + 0.75 * Math.min(1, (clump - 0.5) * 4)) * between(random, 0.8, 1.15);
      stand(kit, 'scrub_wind', x, z, size, random, { yaw: LEE + between(random, -0.35, 0.35), gap: 1.5, least: 0.4 });
    }
  }
}
const MASKS = { forest: 0, rock: 0, sand: 0, flow: 0 };

/** Dry gullies: metres to the nearest bed. */
const GULLIES: readonly (readonly Ground2[])[] = [
  [[-800, 440], [-420, 470], [-150, 500], [40, 520], [130, 522]], [[180, 505], [220, 475], [262, 440]], [[-600, 1320], [-350, 1325], [-220, 1335], [-118, 1340]],
  [[-600, 2080], [-200, 2045], [60, 2050], [180, 2058], [232, 2062]], [[-900, 2720], [-550, 2660], [-300, 2625], [-180, 2606], [-124, 2598]], [[-1150, 3480], [-750, 3350], [-450, 3200], [-250, 3090]],
];
export const toGully = (x: number, z: number): number => Math.min(...GULLIES.map((line) => lineDistance(line, x, z)));
