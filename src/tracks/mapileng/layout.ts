import type { Ground2, KeepClear } from '../../world/plans/flora';

/**
 * Where people built at Mã Pì Lèng, after docs/WORLD_MAPILENG.md ("Buildings and things"). Everything beside the road is
 * given as station and metres to the right of its middle, and turned into world coordinates here: both villages lie on
 * straights. The yards are the ones that blender/environments/terrain/places/mapileng.py levels (YARDS there).
 */

/** A straight piece of road: a point on it and the direction in which one drives. */
export interface Street {
  /** Station of the point. */
  s: number;
  x: number;
  z: number;
  fx: number;
  fz: number;
}

export const STONE_VILLAGE: Street = { s: 0, x: 0, z: 0, fx: 0.848048, fz: -0.529919 };
/** The ridge above the canyon: nobody lives here, one bed lies between its rocks. */
export const RIDGE: Street = { s: 1490, x: 762.58, z: -509.46, fx: 0.681122, fz: 0.73217 };
export const STONE_FIELDS: Street = { s: 3200, x: 1502.377, z: 535.153, fx: 0.544639, fz: 0.838671 };

/** World x and z of a place beside the road. */
export function beside({ s: s0, x, z, fx, fz }: Street, s: number, d: number): Ground2 {
  return [x + fx * (s - s0) - fz * d, z + fz * (s - s0) + fx * d];
}

/** A house with its yard and the fence round it. */
export interface Plot {
  street: Street;
  s: number;
  d: number;
  /** Half the length along the road, half the depth. */
  half: readonly [along: number, deep: number];
  /** Height of the yard above the road at that station, as designed. */
  rise: number;
  house: string;
  /** Radians by which the house stands askew. */
  askew: number;
  /** Metres by which the house is moved along the yard, so that there is room beside it. */
  shift: number;
  /** Where the gate is: metres along the side that looks to the road, or on the end of the yard. */
  gate: number | 'end';
  /** Stairs from the gate down to the road. */
  stairs?: boolean;
  /** What stands in the yard: model, metres along it, metres from the middle towards the road, degrees. */
  things: readonly (readonly [model: string, along: number, front: number, turn: number])[];
  /** Metres to the kitchen fire along the house; smoke comes through the tiles there. */
  smoke?: number;
}

const ROW_1 = [9.3, 7.3] as const;
const ROW_2 = [8.8, 6.8] as const;

const village = (s: number, d: number, rise: number, house: string, askew: number, shift: number, gate: Plot['gate'], things: Plot['things'], more: Partial<Plot> = {}): Plot => ({
  street: STONE_VILLAGE, s, d, rise, half: rise === 4 ? ROW_1 : ROW_2, house, askew, shift, gate, things, ...more,
});
const fields = (s: number, d: number, rise: number, house: string, askew: number, shift: number, gate: Plot['gate'], things: Plot['things'], more: Partial<Plot> = {}): Plot => ({
  street: STONE_FIELDS, s, d, rise, half: ROW_2, house, askew, shift, gate, things, ...more,
});

export const PLOTS: readonly Plot[] = [
  // Bản Đá, left: the first row over the road.
  village(-105, -24, 4, 'house_b', 0.05, -0.8, 3.2, [['pigsty', 7.2, 4.6, 94], ['jars', -7.4, 3.6, 20]], { stairs: true }),
  village(-62, -27, 4, 'house_c', -0.09, 0.9, -2.6, [['washing', -5.4, 5.2, 8], ['firewood', 7.4, -4.4, 90]], { stairs: true }),
  village(-18, -24, 4, 'house_a', 0.04, 0.8, 2.4, [['hens', -5.6, 5.0, 40], ['pigsty', -7.0, 2.9, 88]], { stairs: true, smoke: -3.2 }),
  village(34, -26, 4, 'house_b_m', -0.06, 0.7, -3.4, [['washing', 4.4, 5.2, -6], ['mill', -7.4, 4.0, 0]], { stairs: true }),
  village(84, -23, 4, 'house_a_m', 0.10, -0.9, 1.6, [['firewood', 7.6, 1.0, -90], ['jars', -5.8, 4.9, -15]], { stairs: true }),
  village(140, -28, 4, 'house_c_m', -0.04, -0.6, -1.8, [['pigsty', 7.0, 3.4, 92], ['hens', -4.2, 5.2, 10]], { stairs: true, smoke: 3.0 }),
  // The second row; its lanes come down between the yards of the first.
  village(-84, -52, 13, 'house_a_m', -0.08, 0.6, 2.0, [['jars', -7.0, 3.4, 0]], { smoke: 2.6 }),
  village(-34, -56, 13, 'house_b', 0.12, -0.7, -3.0, [['washing', 4.6, 4.6, 12]]),
  village(20, -54, 13, 'house_c', 0.06, 0.6, 1.4, [['firewood', -7.2, -3.0, 90]]),
  village(74, -57, 13, 'house_a', -0.11, -0.6, -2.2, [['pigsty', 6.9, 3.2, 88]], { smoke: -2.4 }),
  village(122, -60, 13, 'house_b_m', 0.07, 0.8, 3.0, [['mill', -6.8, 3.6, 0]]),
  // Below the road: one looks down on their roofs.
  village(-118, 24, -5, 'house_c_m', 0.10, 0.6, 'end', [['firewood', -7.2, 0.0, 90]]),
  village(-50, 27, -5, 'house_a', -0.05, -0.7, 'end', [['washing', 4.4, 4.4, 0]]),
  village(26, 25, -5, 'house_b', 0.08, -0.5, 'end', [['jars', -6.6, 4.0, 30]], { smoke: 4.6 }),
  village(96, 28, -5, 'house_a_m', -0.12, 0.6, 'end', [['hens', 3.0, 4.6, 0]]),
  // Nương Đá, right of the finish.
  fields(3236, 27, 1, 'house_a', 0.06, 0.6, 2.6, [['pigsty', -6.9, 3.4, 90], ['hens', 5.2, 4.4, 60]], { smoke: 3.0 }),
  fields(3282, 34, 2.2, 'house_b_m', -0.08, 0.5, -2.4, [['washing', 4.2, 4.6, -8]]),
  fields(3334, 28, 1, 'house_c', 0.09, -0.6, 1.8, [['firewood', 7.2, 0.4, -90], ['jars', -6.2, 4.2, 0]]),
  fields(3386, 36, 2.4, 'house_a_m', -0.05, -0.6, -2.0, [['mill', 6.8, 3.6, 0]]),
  fields(3262, 66, 6, 'house_b', 0.11, -0.5, 2.2, [['firewood', -7.2, -2.0, 90]]),
  fields(3352, 70, 6.4, 'house_a', -0.10, 0.6, -2.8, [['jars', -6.4, 4.0, 0]], { smoke: -2.6 }),
];

/** Direction in which the front of a house looks: across its yard to the road. 0 = south, a quarter turn = east. */
export function facing({ street: { fx, fz }, d }: Plot): number {
  const k = d < 0 ? 1 : -1;
  return Math.atan2(-fz * k, fx * k);
}

/** World place of a point in a yard: metres along it, metres from its middle towards the road. */
export function inYard(plot: Plot, along: number, front: number): Ground2 {
  const [x, z] = beside(plot.street, plot.s, plot.d);
  const turn = facing(plot);
  return [x + Math.cos(turn) * along + Math.sin(turn) * front, z - Math.sin(turn) * along + Math.cos(turn) * front];
}

/** Stone rows at the edges of the fields: along the road at a distance, and across. */
export interface FieldEdges {
  street: Street;
  from: number;
  to: number;
  rows: readonly number[];
  /** Stations of the walls across. */
  across: readonly number[];
  /** Openings: station, distance, half the width. */
  gaps: readonly (readonly [s: number, d: number, half: number])[];
}

export const FIELD_EDGES: readonly FieldEdges[] = [
  { street: STONE_VILLAGE, from: -140, to: 230, rows: [14, 48], across: [-140, -92, -20, 58, 128, 170, 230], gaps: [[196, 14, 8], [-86, 14, 2], [62, 14, 2.4], [-30, 48, 2.4], [140, 48, 2.4]] },
  { street: RIDGE, from: 1444, to: 1536, rows: [13, 35], across: [1444, 1490, 1536], gaps: [[1470, 13, 2], [1536, 35, 5], [1512, 35, 3]] },
  { street: STONE_FIELDS, from: 3066, to: 3430, rows: [13, 45, 85], across: [3066, 3112, 3158, 3208, 3310, 3362, 3412], gaps: [[3096, 13, 9], [3160, 13, 2], [3222, 13, 2.2], [3300, 13, 2.2], [3130, 45, 2.4], [3222, 45, 2.4], [3404, 45, 2.4]] },
];

/** Altar under the old tree at the end of the village, station and d. */
export const ALTAR: Ground2 = [174, -92];
/** Beside the road: station and metres to the right of its middle. */
export const MEMORIAL = { s: 2474, d: 12.4 } as const;
export const STALL = { s: 3096, d: 12 } as const;
/** Lay-by on the nose: middle, half sizes, and the direction of its long side as an angle like that of a house. */
export const LAY_BY = { x: 901, z: -341, y: 647.9, half: [9, 5.5], bearing: 171 } as const;

/** Villages on the other side of the canyon: the middle of the shelf, its height, the bearing of its long side. */
export interface Hamlet {
  x: number;
  z: number;
  y: number;
  bearing: number;
  /** Houses: model, metres along the shelf, metres towards the canyon, radians askew. */
  houses: readonly (readonly [model: string, along: number, front: number, askew: number])[];
  /** Light patch: along, front, half sizes. */
  field: readonly [along: number, front: number, halfAlong: number, halfFront: number];
  smoke?: number;
}
export const HAMLETS: readonly Hamlet[] = [
  { x: 1530, z: -880, y: 660, bearing: 118, houses: [['house_a', -44, -4, 0.1], ['house_c', -20, -10, -0.15], ['house_b', 4, -5, 0.2], ['house_a_m', 26, -11, -0.05], ['house_b_m', 47, 3, 0.3]], field: [-14, 14, 25, 7], smoke: 2 },
  { x: 2480, z: -920, y: 512, bearing: 95, houses: [['house_b', -46, -9, -0.2], ['house_a', -22, -3, 0.12], ['house_a_m', -2, -12, 0], ['house_c', 22, -5, 0.22], ['house_b_m', 44, -10, -0.1], ['house_a', 58, 8, 0.4]], field: [6, 14, 28, 7], smoke: 1 },
  { x: 3080, z: -900, y: 650, bearing: 125, houses: [['house_a', -38, -8, 0.05], ['house_b_m', -12, -4, -0.18], ['house_c_m', 14, -10, 0.1], ['house_b', 40, -2, 0.28]], field: [-6, 15, 24, 6] },
];
/** Direction in which the houses of a shelf look: over the canyon, towards the road. */
export const overCanyon = (bearing: number): number => Math.PI - ((bearing + 90) * Math.PI) / 180;

/** The footpath to the water: places it has to touch. Between them it finds its own way down. */
export const FOOTPATH: readonly Ground2[] = [[1560, 150], [1640, 20], [1700, -120]];
export const JETTY: Ground2 = [1690, -385];

/** Poles of the low-voltage line: along the village, then over the rise behind the hummock; and beside the run-off. */
export const POLES: readonly (readonly Ground2[])[] = [
  [...[-130, -90, -50, -10, 30, 70, 110, 150, 190, 228].map((s) => beside(STONE_VILLAGE, s, -14.6)), [206, -176], [222, -232], [232, -290], [250, -380], [262, -440]],
  [3080, 3118, 3158, 3198, 3238, 3278, 3318, 3358, 3398, 3438, 3480, 3520, 3540].map((s) => beside(STONE_FIELDS, s, 16)),
];

/** Lanes trodden between the yards, from the gates of the second row down to the road. */
export const LANES: readonly { street: Street; points: readonly Ground2[] }[] = [
  { street: STONE_VILLAGE, points: [[-82, -44.4], [-83, -34], [-84, -22], [-82, -8.6]] },
  { street: STONE_VILLAGE, points: [[-37, -48.4], [-40, -37], [-40, -20], [-41, -8.6]] },
  { street: STONE_VILLAGE, points: [[21.4, -46.4], [14, -39], [9, -24], [8, -8.6]] },
  { street: STONE_VILLAGE, points: [[71.8, -49.4], [62, -39], [59, -22], [58, -8.6]] },
  { street: STONE_VILLAGE, points: [[125, -52.4], [116, -42], [112, -26], [111, -8.6]] },
  { street: STONE_FIELDS, points: [[3233.4, 19.4], [3231, 13], [3230, 7.6]] },
  { street: STONE_FIELDS, points: [[3284.4, 26.4], [3285, 16], [3283, 7.6]] },
  { street: STONE_FIELDS, points: [[3332.2, 20.4], [3331, 13], [3331, 7.6]] },
  { street: STONE_FIELDS, points: [[3388, 28.4], [3387, 16], [3389, 7.6]] },
  { street: STONE_FIELDS, points: [[3259.8, 58.4], [3261, 46], [3259, 30], [3258, 7.6]] },
  { street: STONE_FIELDS, points: [[3354.8, 62.4], [3360, 48], [3360, 30], [3359, 7.6]] },
];

/** What is left of a row of stones between its wide openings; a tree stands in one of them. */
function stretches(from: number, to: number, gaps: FieldEdges['gaps']): [number, number][] {
  const out: [number, number][] = [];
  for (const [s, , half] of gaps.filter((g) => g[2] > 4).sort((a, b) => a[0] - b[0])) {
    if (s - half > from) out.push([from, s - half]);
    from = s + half;
  }
  if (to > from) out.push([from, to]);
  return out;
}

/** Ground that belongs to what stands here, for the plants. */
export const keepClear: readonly KeepClear[] = [
  ...PLOTS.map((p): KeepClear => {
    const [x, z] = beside(p.street, p.s, p.d);
    return { shape: 'box', x, z, halfX: p.half[0] + 1.2, halfZ: p.half[1] + 1.2, yaw: (facing(p) * 180) / Math.PI };
  }),
  ...FIELD_EDGES.flatMap(({ street, from, to, rows, across, gaps }): KeepClear[] => [
    ...rows.flatMap((d) => stretches(from, to, gaps.filter((g) => g[1] === d)).map(([a, b]): KeepClear => ({ shape: 'path', points: [beside(street, a, d), beside(street, b, d)], half: 0.9 }))),
    ...across.map((s): KeepClear => ({ shape: 'path', points: [beside(street, s, rows[0]), beside(street, s, rows[rows.length - 1])], half: 0.9 })),
  ]),
  ...LANES.map(({ street, points }): KeepClear => ({ shape: 'path', points: points.map(([s, d]) => beside(street, s, d)), half: 1 })),
  ...PLOTS.filter((p) => p.stairs).map((p): KeepClear => ({ shape: 'path', points: [inYard(p, Number(p.gate), p.half[1]), inYard(p, Number(p.gate), Math.abs(p.d) - 7)], half: 1.2 })),
  ...POLES.flat().map(([x, z]): KeepClear => ({ shape: 'disc', x, z, radius: 0.8 })),
  // The tree itself stands beside the altar.
  { shape: 'disc', x: ALTAR[0], z: ALTAR[1], radius: 1.1 },
  { shape: 'box', x: beside(STONE_FIELDS, STALL.s, STALL.d)[0], z: beside(STONE_FIELDS, STALL.s, STALL.d)[1], halfX: 3.4, halfZ: 3.4, yaw: 57 },
  { shape: 'box', x: LAY_BY.x, z: LAY_BY.z, halfX: LAY_BY.half[0] + 1, halfZ: LAY_BY.half[1] + 1, yaw: 90 - LAY_BY.bearing },
  ...HAMLETS.flatMap((h): KeepClear[] => {
    const turn = overCanyon(h.bearing);
    const at = (u: number, v: number): Ground2 => [h.x + Math.cos(turn) * u + Math.sin(turn) * v, h.z - Math.sin(turn) * u + Math.cos(turn) * v];
    return h.houses.map(([, u, v]): KeepClear => ({ shape: 'disc', x: at(u, v)[0], z: at(u, v)[1], radius: 9 }));
  }),
  { shape: 'disc', x: JETTY[0], z: JETTY[1], radius: 14 },
];
