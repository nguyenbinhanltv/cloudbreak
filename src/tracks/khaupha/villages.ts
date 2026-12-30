import { Matrix4, Vector3 } from 'three';
import { lane, type ShapeBuilder, type Skin } from '../../world/landmarks/shapes';
import type { Area, Batch } from '../../world/landmarks/batch';
import type { Kit } from '../../world/landmarks/kit';
import type { Ground2, KeepClear } from '../../world/plans/flora';
import { createRandom } from '../../world/road/noise';

/** A house: model, where it stands, and the compass azimuth its front looks to. */
export type House = readonly [model: string, x: number, z: number, azimuth: number];

/** Thirteen Thái houses in two rows right above the start. */
export const NEP: readonly House[] = [
  ['thai_b', 9, 128, 258], ['thai_c', 11, 102, 269], ['thai_a_straw', 18, 75, 269], ['thai_b_tile', 20, 47, 269], ['thai_c_grey', 27, 18, 268],
  ['thai_a', 30, -16, 269], ['thai_c', 37, -49, 269], ['thai_a', 32, 118, 261], ['thai_b_tile', 39, 90, 265], ['thai_a_straw', 39, 61, 266],
  ['thai_b', 48, 33, 264], ['thai_c', 49, 1, 266], ['thai_a_straw', 58, -30, 265],
];
/** Six more on the far side of suối Tây. */
export const OVER_THE_BROOK: readonly House[] = [
  ['thai_b_tile', -186, 60, 103], ['thai_a_straw', -196, 92, 92], ['thai_c', -178, -10, 110], ['thai_b', -206, 24, 111], ['thai_a', -228, 70, 89], ['thai_a_straw', -190, -48, 110],
];
/** Bản Lìm on its spur above the left bend. */
export const LIM: readonly House[] = [
  ['thai_b_tile', 985, -1238, 220], ['thai_a_straw', 1008, -1244, 213], ['thai_c_grey', 1031, -1236, 206], ['thai_b', 1054, -1248, 204], ['thai_a', 992, -1264, 290],
  ['thai_b', 1016, -1268, 324], ['thai_a_straw', 1040, -1272, 337], ['thai_c', 1064, -1272, 336], ['thai_b_tile', 1002, -1290, 343], ['thai_a', 1028, -1296, 341],
  ['thai_b', 1086, -1254, 221], ['thai_c_grey', 1084, -1284, 337], ['thai_a', 1110, -1268, 300], ['thai_a_straw', 952, -1281, 301], ['thai_a', 953, -1262, 262],
  ['thai_a_straw', 953, -1246, 229], ['thai_a', 954, -1228, 229],
];
export const HAMLET_1: readonly House[] = [
  ['mong_a', 77, -1456, 151], ['mong_b', 100, -1489, 154], ['mong_a', 138, -1487, 154], ['mong_b', 162, -1519, 154], ['mong_b', 200, -1512, 154], ['mong_a', 111, -1519, 154], ['mong_a', 176, -1545, 154],
];
export const HAMLET_2: readonly House[] = [
  ['mong_a', 1196, -1246, 243], ['mong_b', 1214, -1268, 279], ['mong_a', 1232, -1250, 249], ['mong_b', 1240, -1282, 295], ['mong_a', 1256, -1262, 274], ['mong_b', 1274, -1244, 248],
  ['mong_a', 1282, -1276, 292], ['mong_b', 1300, -1258, 274],
];
export const HOUSES: readonly House[] = [...NEP, ...OVER_THE_BROOK, ...LIM, ...HAMLET_1, ...HAMLET_2];

/** Half the ground each house takes, eaves, deck and stairs included. */
const HALF: Readonly<Record<string, readonly [x: number, z: number]>> = { thai_a: [7.4, 4.3], thai_b: [8.8, 5.6], thai_c: [10.3, 5.6], mong_a: [7.4, 4.2], mong_b: [5.7, 3.9] };
const halfOf = (model: string): readonly [number, number] => HALF[model.slice(0, 6)] ?? [7, 5];

/** Radians round the vertical for a front that looks to a compass azimuth. */
export const facing = (azimuth: number): number => Math.PI - (azimuth * Math.PI) / 180;

/** The way up into Bản Lìm: from the road between the two rows of houses. */
export const LIM_PATH: readonly Ground2[] = [
  [942, -1181], [949, -1194], [960, -1209], [967, -1226], [970, -1244], [979, -1253.5], [995, -1256], [1012, -1257], [1026, -1259], [1040, -1257.5], [1059, -1260], [1074, -1266], [1094, -1269],
];

/** Fenced gardens: corners in order, the side between the last and the first stays open. */
const GARDENS: readonly (readonly Ground2[])[] = [
  [[5, 90.5], [5, 84.5], [15, 84.5], [15, 91]],
  [[27, 48], [36, 48], [36, 39], [28, 39]],
  [[19, 4.5], [19, -3.5], [28, -3.5], [28, 5]],
  [[43, -10], [54, -10], [54, -18], [43, -18]],
  [[994, -1229], [996, -1221], [1012, -1224], [1011, -1231]],
  [[1044, -1232], [1045, -1224], [1055, -1227], [1057, -1235]],
  [[1066, -1244], [1068, -1236], [1078, -1238], [1078, -1246]],
];

const EARTH: Skin = { surface: 'earth', tint: [0.6, 0.53, 0.42], shade: 0.95 };
const EDGE: Skin = { surface: 'fieldstone', tint: [0.95, 0.9, 0.82], moss: 0.3, shade: 0.75 };

export function buildVillages(kit: Kit): void {
  const { near, far, site } = kit;
  // The second row stands half hidden behind the first, and the grid is where everything is in the picture at once.
  village(kit, NEP, near, (house) => (house < 7 ? 0.42 : 0.2));
  village(kit, OVER_THE_BROOK, far, 0.5);
  const lim = village(kit, LIM, near, 0.55);
  village(kit, HAMLET_1, far, 0.6);
  village(kit, HAMLET_2, far, 0.5);

  // Concrete paths, as the communes pour them: two metres wide, a joint every four.
  const paths = kit.shape();
  const concrete: Skin = { surface: 'concrete', tint: [1.0, 0.97, 0.9], moss: 0.12, shade: 0.95 };
  const along: Ground2[] = [];
  const p = { x: 0, y: 0, z: 0 };
  for (let s = -130; s <= 60; s += 10) {
    kit.path.toWorld(s, 37, p);
    along.push([p.x, p.z]);
  }
  lane(paths, site, along, 2, concrete, { step: 3.8, lift: 0.1, designed: kit.path.lookup(kit.path.y, -40) + 3 });
  lane(paths, site, LIM_PATH, 1.9, concrete, { step: 3.2, lift: 0.1, designed: 38 });
  kit.raise('village-paths', paths, { area: kit.open, fade: 1 });

  // Bamboo fences: before the houses of the start, round the gardens, up the way into Bản Lìm.
  const front: Ground2[] = [];
  for (let s = -130; s <= 70; s += 8) {
    kit.path.toWorld(s, 16, p);
    front.push([p.x, p.z]);
  }
  const start = kit.areaAt(-30);
  fence(kit, front, start, (x, z) => gap(x, z, NEP, 12));
  for (const g of GARDENS) fence(kit, g, g[0][1] > -200 ? start : lim);
  for (const side of [-1, 1]) fence(kit, beside(LIM_PATH.slice(0, 5), side * 1.75), lim, (x, z) => gap(x, z, LIM, 5));

  // What a household has standing about.
  const things: readonly (readonly [model: string, x: number, z: number, azimuth: number])[] = [
    ['haystack_b', 57, 48, 0], ['haystack_b', 64, -13, 70], ['haystack_b', 1024, -1251, 30], ['haystack_b', 1046, -1262, 200], ['haystack_b', 995, -1250.5, 120],
    ['drying_mat', 11.8, 61, 82], ['drying_mat', 18.2, 14, 88], ['drying_mat', 1002, -1249.2, 112], ['drying_mat', 956.6, -1272, 172],
    ['motorbike_b', 13, 34, 200], ['motorbike_d', 14, 35.2, 215], ['motorbike_a', 1009, -1250.6, 160], ['motorbike_c', 3.6, 112.4, 250], ['motorbike_e', 1054, -1240.4, 130],
    ['clothesline', 23, 29.5, 178], ['clothesline', 1006, -1236.6, 213], ['coop', 13, 55, 240], ['coop', 974.5, -1277.5, 190], ['coop', 26.5, 1, 260],
    ['firewood', 24.5, 87.5, 268], ['firewood', 44.5, 19.5, 265], ['firewood', 1013.5, -1275, 200],
  ];
  for (const [model, x, z, azimuth] of things) {
    // Mats lie as the ground does; everything else stands.
    const m = model === 'drying_mat' && site.landed ? site.onSlope(x, site.land(x, z) + 0.06, z, facing(azimuth)) : site.onLand(x, z, facing(azimuth), 0.7, { designed: designed(kit, x, z) });
    near.place(model, m, { area: z > -200 ? start : lim, detail: 0.8, fade: 4 });
  }
}

/** The most level place within `reach` metres for something `half` metres in each direction: in the middle of a field, not across its bund. */
export function levelSpot(kit: Kit, x: number, z: number, half: number, reach = 3): Ground2 {
  const { site } = kit;
  if (!site.landed) return [x, z];
  let best: Ground2 = [x, z];
  let least = Infinity;
  for (let i = -3; i <= 3; i++) {
    for (let j = -3; j <= 3; j++) {
      const [a, b] = [x + (i / 3) * reach, z + (j / 3) * reach];
      let [low, high] = [Infinity, -Infinity];
      for (const [u, v] of [[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const y = site.land(a + u * half, b + v * half);
        low = Math.min(low, y);
        high = Math.max(high, y);
      }
      // Rather where the document has it than a hand's breadth more level.
      const cost = high - low + 0.05 * Math.hypot(i, j);
      if (cost < least) [least, best] = [cost, [a, b]];
    }
  }
  return best;
}

/** Height that stands in for the land on test pages without one. */
export function designed(kit: Kit, x: number, z: number): number {
  const n = kit.path.nearest(x, z, 900);
  return n ? kit.path.lookup(kit.path.y, n.s) + 1.5 : 30;
}

function village(kit: Kit, houses: readonly House[], batch: Batch, detail: number | ((house: number) => number)): Area {
  const { site } = kit;
  const ground = houses.map(([, x, z]) => level(kit, x, z));
  const area = kit.area(houses.map(([, x, z], i) => new Vector3(x, ground[i] + 6.5, z)));
  const yards = kit.shape();
  const random = createRandom(Math.round(houses[0][1] * 7 + houses[0][2]) >>> 0);
  houses.forEach(([model, x, z, azimuth], i) => {
    const turn = facing(azimuth + (random() - 0.5) * 5);
    yard(kit, yards, x, z, ground[i], turn, halfOf(model), i);
    batch.place(model, site.free(x, ground[i], z, turn, 0.97 + 0.06 * random()), { area, detail: typeof detail === 'number' ? detail : detail(i), fade: 1.6 });
  });
  kit.raise('village-yards', yards, { area, batch, fade: 1 });
  return area;
}

/** Height of a yard: that of the ground round its middle, a little filled up. */
function level(kit: Kit, x: number, z: number): number {
  let sum = 0;
  for (const [a, b] of [[0, 0], [3.5, 0], [-3.5, 0], [0, 3.5], [0, -3.5]]) sum += kit.site.land(x + a, z + b, designed(kit, x, z));
  return sum / 5 + 0.12;
}

/** Trodden earth round a house. Where the ground falls away an edge of field stones holds it; where it rises the earth runs into the slope. */
function yard(kit: Kit, out: ShapeBuilder, x: number, z: number, y: number, turn: number, half: readonly [number, number], seed: number): void {
  const n = 18;
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  const ring = Array.from({ length: n + 1 }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const r = 1 + 0.07 * Math.sin(3 * a + seed) + 0.05 * Math.sin(7 * a + seed * 2.1);
    const u = Math.sign(c) * Math.abs(c) ** 0.55 * (half[0] + 0.7) * r;
    const v = Math.sign(s) * Math.abs(s) ** 0.55 * (half[1] + 1.1) * r;
    return [x + u * cos + v * sin, z - u * sin + v * cos] as const;
  });
  for (let i = 0; i < n; i++) {
    const [a, b] = [ring[i], ring[i + 1]];
    const mid = (p: readonly [number, number]): [number, number, number] => [x + (p[0] - x) * 0.35, y + 0.01, z + (p[1] - z) * 0.35];
    // Angles run from +x to +z, clockwise from above.
    out.quad([b[0], y, b[1]], [a[0], y, a[1]], mid(a), mid(b), EARTH);
    if (i % 2 === 0) out.quad(mid(b), mid(a), [x, y + 0.01, z], [x, y + 0.01, z], EARTH);
    else out.quad(mid(b), mid(a), [x, y + 0.01, z], [x, y + 0.01, z], EARTH);
    const low = (p: readonly [number, number]): number => Math.min(kit.site.land(p[0], p[1], y - 0.3) - 0.35, y - 0.12);
    const [la, lb] = [low(a), low(b)];
    if (y - Math.max(la, lb) > 0.4 || y - Math.min(la, lb) > 0.5) out.quad([a[0], y, a[1]], [b[0], y, b[1]], [b[0], lb, b[1]], [a[0], la, a[1]], EDGE);
  }
}

/** Sets fence panels of three metres end to end along a line, each following the ground from post to post. */
export function fence(kit: Kit, line: readonly Ground2[], area: Area, leaveOut: (x: number, z: number) => boolean = () => false): void {
  const up = new Vector3();
  const along = new Vector3();
  const across = new Vector3();
  const y = (x: number, z: number): number => kit.site.land(x, z, designed(kit, x, z));
  for (let i = 0; i + 1 < line.length; i++) {
    const [[x0, z0], [x1, z1]] = [line[i], line[i + 1]];
    const length = Math.hypot(x1 - x0, z1 - z0);
    const n = Math.max(1, Math.round(length / 3));
    for (let k = 0; k < n; k++) {
      const a = new Vector3(x0 + ((x1 - x0) * k) / n, 0, z0 + ((z1 - z0) * k) / n);
      const b = new Vector3(x0 + ((x1 - x0) * (k + 1)) / n, 0, z0 + ((z1 - z0) * (k + 1)) / n);
      if (leaveOut((a.x + b.x) / 2, (a.z + b.z) / 2)) continue;
      a.y = y(a.x, a.z);
      b.y = y(b.x, b.z);
      along.subVectors(b, a);
      // Upright boards between slanting rails: the panel is sheared, not tipped.
      up.set(0, 1, 0);
      across.crossVectors(along, up).normalize();
      const m = new Matrix4().makeBasis(along.clone().divideScalar(3), up, across);
      m.setPosition((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
      kit.near.place('bamboo_fence', m, { area, detail: 0.62, fade: 5 });
    }
  }
}

/** The line that runs `off` metres to the right of another one. */
export function beside(line: readonly Ground2[], off: number): Ground2[] {
  return line.map(([x, z], i) => {
    const [a, b] = [line[Math.max(0, i - 1)], line[Math.min(line.length - 1, i + 1)]];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [x - ((b[1] - a[1]) / l) * off, z + ((b[0] - a[0]) / l) * off];
  });
}

/** Whether a point of the fence lies in front of the stairs of a house. */
function gap(x: number, z: number, houses: readonly House[], reach: number): boolean {
  return houses.some(([, hx, hz], i) => i % 3 === 0 && Math.abs(hz - 6 - z) < 1.6 && Math.abs(hx - x) < reach + 8);
}

/** No tree, bush or rice grows here. */
export const VILLAGE_GROUND: readonly KeepClear[] = [
  ...HOUSES.map(([model, x, z, azimuth]): KeepClear => {
    const [halfX, halfZ] = halfOf(model);
    return { shape: 'box', x, z, halfX: halfX + 0.8, halfZ: halfZ + 1.2, yaw: (facing(azimuth) * 180) / Math.PI };
  }),
  { shape: 'path', points: LIM_PATH, half: 1.8 },
  ...GARDENS.map((g): KeepClear => ({ shape: 'path', points: g, half: 0.5 })),
];
