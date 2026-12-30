import type { Ground2, KeepClear } from '../../world/plans/flora';
import { haltsClear } from './halts';
import { ALONG, plan } from './pipes';
import { wallsClear } from './roadwalls';

/** Where the buildings of the place stand: world x and z in metres, heights only where the land does not give them. docs/WORLD_NGOANMUC.md. */

/** `turn` of a model whose front looks to a compass bearing. */
export const facing = (bearing: number): number => Math.PI - (bearing * Math.PI) / 180;

/** Down the line of the pipes. */
export const DOWNHILL = Math.atan2(ALONG[0], ALONG[1]);

/** A point `right` metres to the west of the line and `down` metres down from its zero. */
export { plan };

/** Front wall of the valve house, where the pipes begin. */
export const VALVES = { at: plan(-135), y: 331 } as const;
/** Middle of the machine hall: its back wall stands where the pipes end. */
export const HALL = { at: plan(799), y: 13 } as const;

export const YARD = { at: [-880, 556] as Ground2, y: 12, halfW: 30, halfD: 20, turn: DOWNHILL } as const;

/** The old viaduct: a straight line, compass 130, falling 12 % towards the tunnel. */
export const VIADUCT = {
  bearing: 130,
  piers: [
    { at: [-380, -6], foot: 190 },
    { at: [-361, 10], foot: 183 },
    { at: [-341, 27], foot: 174 },
    { at: [-321, 44], foot: 178 },
    { at: [-301, 61], foot: 184 },
  ] as readonly { at: Ground2; foot: number }[],
  /** Middle of the face towards the first pier. */
  abutment: { at: [-424.5, -43.2] as Ground2, foot: 206 },
  tunnel: { at: [-262, 93] as Ground2, y: 189.85 },
} as const;

export const STATION = { at: [-640, 470] as Ground2, y: 20, bearing: 23 } as const;
export const TOWER: Ground2 = [-600, 478];
/** The bed of the old line past the station, x, z and height. */
export const OLD_LINE: readonly (readonly [number, number, number])[] = [[-735, 458, 19], [-690, 471, 20], [-640, 482, 21], [-600, 494, 19.5], [-560, 508, 17], [-500, 528, 16]];

export const TERRACE: Ground2 = [-900, -184];

/** Stalls beside the road at the foot, on the right. */
export const STALLS = [{ s: 3480, d: 15.5 }, { s: 3510, d: 15.2 }, { s: 3540, d: 15.8 }] as const;

export interface HomeSpot {
  s: number;
  d: number;
  model: string;
  /** Away from facing the road, radians. */
  turn: number;
  tint?: readonly [number, number, number];
}

/** The first houses of the hamlet: two loose rows, no two neighbours alike. */
export const HOMES: readonly HomeSpot[] = [
  { s: 3578, d: 25.5, model: 'shop_a', turn: 0.04 },
  { s: 3588, d: 27, model: 'home_b', turn: -0.05 },
  { s: 3600, d: 30, model: 'home_c', turn: 0.12, tint: [1, 0.97, 0.92] },
  { s: 3613, d: 25.5, model: 'home_a', turn: -0.03 },
  { s: 3624, d: 26.5, model: 'home_b', turn: 0.06, tint: [1.0, 0.93, 0.8] },
  { s: 3639, d: 25, model: 'shop_b', turn: 0 },
  { s: 3650, d: 28.5, model: 'home_a', turn: 0.1, tint: [0.88, 0.95, 0.98] },
  { s: 3663, d: 30.5, model: 'home_c', turn: -0.1 },
  { s: 3677, d: 26, model: 'home_b', turn: 0.03, tint: [0.98, 1, 0.94] },
  { s: 3690, d: 27, model: 'home_a', turn: -0.06, tint: [1, 0.9, 0.78] },
  { s: 3594, d: 45, model: 'home_a', turn: 0.2, tint: [0.97, 0.93, 0.86] },
  { s: 3631, d: 46, model: 'home_c', turn: -0.16, tint: [0.95, 0.98, 1] },
  { s: 3668, d: 47, model: 'home_b', turn: 0.18 },
  { s: 3707, d: 33, model: 'home_c', turn: 0.3 },
];

/** Farms far out on the plain: only their roofs and pale walls are seen. */
export const HAMLETS: readonly { at: Ground2; model: string; turn: number }[] = [
  { at: [-120, 760], model: 'hamlet_1', turn: 0.4 },
  { at: [470, 1010], model: 'hamlet_2', turn: 1.1 },
  { at: [560, 1060], model: 'hamlet_3', turn: 2.4 },
  { at: [1250, 1500], model: 'hamlet_3', turn: 0.2 },
  { at: [1330, 1450], model: 'hamlet_1', turn: 1.7 },
  { at: [2100, 2050], model: 'hamlet_2', turn: 2.9 },
  { at: [2190, 2110], model: 'hamlet_3', turn: 0.9 },
  { at: [-1500, 860], model: 'hamlet_1', turn: 2.2 },
  { at: [-1580, 900], model: 'hamlet_2', turn: 0.3 },
  { at: [180, 1500], model: 'hamlet_3', turn: 1.4 },
  { at: [-760, 1180], model: 'hamlet_2', turn: 1.9 },
];

/** Bridge of the highway over the river: middle, direction, half its length. */
export const RIVER_BRIDGE = { at: [-60, 1000] as Ground2, along: [-0.21, 0.978] as const, half: 48 } as const;

/** The highway behind the last house and beyond the river, x and z. */
export const FAR_ROAD: readonly (readonly Ground2[])[] = [
  [[-205, 548], [-150, 575], [-95, 625], [-72, 690], [-70, 760], [-66, 850], [-52, 920], [-47.5, 942]],
  [[-72.5, 1058], [-80, 1120], [-60, 1240], [30, 1400], [210, 1560], [520, 1760], [900, 1960], [1400, 2230], [2000, 2620]],
];

/** Columns of smoke: the field fire of the document, and thinner ones over the farms. */
export const SMOKE: readonly { at: Ground2; height: number; lift: number; foot: number; head: number; thick: number }[] = [
  { at: [900, 1500], height: 170, lift: 0, foot: 9, head: 62, thick: 0.4 },
  { at: [480, 1020], height: 48, lift: 4, foot: 0.8, head: 11, thick: 0.3 },
  { at: [-1510, 870], height: 42, lift: 4, foot: 0.8, head: 10, thick: 0.3 },
];

const deg = (turn: number): number => (turn * 180) / Math.PI;

/** Ground that the plants leave free. */
export const keepClear: readonly KeepClear[] = [
  { shape: 'path', points: [plan(-150), plan(131)], half: 8 },
  { shape: 'path', points: [plan(209), plan(579)], half: 8 },
  { shape: 'path', points: [plan(637), plan(790)], half: 8 },
  // Below the free spans grass may grow, but no trees.
  { shape: 'span', points: [plan(128), plan(212)], trees: 9, half: 7, y: 165 },
  { shape: 'span', points: [plan(576), plan(640)], trees: 9, half: 7, y: 28 },
  { shape: 'box', x: plan(-139.5)[0], z: plan(-139.5)[1], halfX: 10, halfZ: 8, yaw: deg(DOWNHILL) },
  { shape: 'box', x: HALL.at[0], z: HALL.at[1], halfX: 40, halfZ: 26, yaw: deg(DOWNHILL) },
  // Flume from the basin to the canal.
  { shape: 'path', points: [[-790.2, 547.8], [-748, 568.4]], half: 4 },
  { shape: 'box', x: YARD.at[0], z: YARD.at[1], halfX: YARD.halfW + 2, halfZ: YARD.halfD + 2, yaw: deg(YARD.turn) },
  { shape: 'box', x: STATION.at[0], z: STATION.at[1], halfX: 15, halfZ: 8.5, yaw: deg(facing(STATION.bearing)) },
  { shape: 'disc', x: TOWER[0], z: TOWER[1], radius: 5 },
  { shape: 'path', points: OLD_LINE.map(([x, z]) => [x, z] as const), half: 3 },
  ...VIADUCT.piers.map(({ at: [x, z] }) => ({ shape: 'disc', x, z, radius: 5 }) as const),
  { shape: 'path', points: [[-424.5, -43.2], [-434, -51]], half: 5 },
  { shape: 'path', points: [[-280, 78], [-262, 93]], half: 5 },
  { shape: 'disc', x: TERRACE[0], z: TERRACE[1], radius: 9.5 },
  { shape: 'verge', side: 'right', from: 3466, to: 3556, near: 1, far: 14 },
  { shape: 'verge', side: 'right', from: 3568, to: 3722, near: 10, far: 46 },
  ...wallsClear,
  ...haltsClear,
];
