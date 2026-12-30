import type { FloraKit, Ground2, KeepClear, Random, Sight, Stance } from '../../world/plans/flora';
import type { RoadPath } from '../../world/RoadPath';
import type { Side } from '../types';
import type { Plant } from './flora';

/** Where things stand on the land of Mã Pì Lèng, in the numbers of docs/WORLD_MAPILENG.md. */

type Kit = FloraKit<Plant>;

// ------------------------------------------------------------------ what people built

/** Yards of the houses: station, metres to the right. The same list levels the ground in blender/environments/terrain/places/mapileng.py. */
const YARDS: Record<'first' | 'second' | 'below' | 'finish', readonly Ground2[]> = {
  first: [[-105, -24], [-62, -27], [-18, -24], [34, -26], [84, -23], [140, -28]],
  second: [[-84, -52], [-34, -56], [20, -54], [74, -57], [122, -60]],
  below: [[-118, 24], [-50, 27], [26, 25], [96, 28]],
  finish: [[3236, 27], [3282, 34], [3334, 28], [3386, 36], [3262, 66], [3352, 70]],
};
const HOUSES: readonly Ground2[] = Object.values(YARDS).flat();

/** Hamlets on shelves across the river: middle of the shelf. */
const HAMLETS: readonly Ground2[] = [[1530, -880], [2480, -920], [3080, -900]];

const ALTAR: Ground2 = [174, -92];

/** Side, first and last board, metres between two. */
const CURVE_BOARDS: readonly (readonly [Side, number, number, number])[] = [
  ['left', 748, 872, 9], ['right', 1004, 1124, 9], ['left', 1672, 1776, 8], ['right', 1872, 2006, 9], ['left', 2778, 2882, 8], ['left', 2080, 2180, 16], ['right', 2920, 3044, 14],
];
const SIGNS = [-60, 190, 480, 676, 936, 1352, 1480, 1540, 1808, 2040, 2056, 2470, 2480, 2660, 2872, 3480];

const steps = (from: number, to: number, step: number): number[] => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);

/**
 * Ground that belongs to houses, fences, signs and paths, as the document places them. Once the landmark plan exists, put its own
 * list in front of this one: `[...keepClear(landmarks, path), ...builtGround(path)]`.
 */
export function builtGround(path: RoadPath): KeepClear[] {
  const p = { x: 0, y: 0, z: 0 };
  const at = (s: number, d: number): { x: number; z: number } => {
    path.toWorld(s, d, p);
    return { x: p.x, z: p.z };
  };
  const line = (side: number, from: number, to: number): Ground2[] => steps(from, to, 6).map((s) => {
    const { x, z } = at(s, side);
    return [x, z];
  });
  return [
    ...HOUSES.map(([s, d]): KeepClear => ({ shape: 'box', ...at(s, d), halfX: 5, halfZ: 8, yaw: (path.sampleAt(s).heading * 180) / Math.PI })),
    // Dry stone walls along the fields.
    ...([[14, -136, 188], [14, 204, 230], [48, -136, 230], [13, 3066, 3430], [45, 3066, 3430], [85, 3066, 3430]] as const).map(([d, from, to]): KeepClear => ({ shape: 'path', points: line(d, from, to), half: 0.35 })),
    { shape: 'disc', x: ALTAR[0], z: ALTAR[1], radius: 1.2 },
    // The lay-by on the nose, the stall before the finish, the memorial in its niche.
    { shape: 'verge', side: 'left', from: 1688, to: 1712, near: 0, far: 14 },
    { shape: 'verge', side: 'right', from: 3092, to: 3100, near: 0, far: 9 },
    { shape: 'verge', side: 'right', from: 2470, to: 2478, near: 0, far: 6 },
    // The zigzag down to the boats.
    { shape: 'path', points: [[1560, 150], [1600, 96], [1590, 60], [1640, 20], [1652, -30], [1690, -70], [1700, -120], [1672, -180], [1700, -240], [1676, -300], [1690, -372]], half: 0.9 },
    // Poles, gantries and flags.
    ...[...steps(-130, 230, 40).map((s) => at(s, -16)), ...steps(3080, 3540, 40).map((s) => at(s, 16))].map(({ x, z }): KeepClear => ({ shape: 'disc', x, z, radius: 0.9 })),
    ...[0, 3200].flatMap((s) => (['left', 'right'] as const).map((side): KeepClear => ({ shape: 'verge', side, from: s - 2, to: s + 2, near: 0, far: 3 }))),
    { shape: 'verge', side: 'right', from: -121, to: -19, near: 0.4, far: 1.8 },
    { shape: 'verge', side: 'left', from: 3079, to: 3191, near: 0.4, far: 1.8 },
    ...CURVE_BOARDS.map(([side, from, to, step]): KeepClear => ({ shape: 'sign', side, from, to, step })),
    ...SIGNS.map((from): KeepClear => ({ shape: 'sign', side: 'right', from })),
    ...([['left', 812], ['right', 1064], ['right', 1940]] as const).map(([side, from]): KeepClear => ({ shape: 'sign', side, from })),
  ];
}

export const SIGHTS: readonly Sight[] = [
  // Trụ Cổng, the north post of the gate, from the grid on.
  { from: -140, to: 230, x: 590, y: 748, z: -702, radius: 34 },
  // The long reach of the river that catches the light, and the great bend at its end.
  { from: 1400, to: 1640, x: 3671, y: 0, z: 4, radius: 170 },
  { from: 1400, to: 1640, x: 4277, y: 0, z: 946, radius: 180 },
  // Ngọn Bút, down to where it leaves the scree.
  { from: 2100, to: 2370, x: 1165, y: 560, z: -108, radius: 36 },
  // Back from the first hairpin over the parapet to the roofs of the village.
  { from: 944, to: 976, x: -40, y: 612, z: -36, radius: 24 },
];

// ------------------------------------------------------------------ setting single plants

const v = { x: 0, y: 0, z: 0 };
/** World place of a point in road coordinates. */
export function world(kit: Kit, s: number, d: number): Ground2 {
  kit.path.toWorld(s, d, v);
  return [v.x, v.z];
}

/** The turn at which the +x side of a plant looks along (x, z). */
export const facing = (x: number, z: number): number => Math.atan2(-z, x);

/** The lowest ground under a trunk: on a slope the foot must not hang in the air on the valley side. */
export const foot = (kit: Kit, x: number, z: number, r: number): number => Math.min(...[[r, 0], [-r, 0], [0, r], [0, -r]].map(([a, b]) => kit.terrain.heightAt(x + a, z + b)));

/** Like `kit.plant`, for things with a front: puts the plant down turned by `yaw` if the place is free and it leaves the views open. */
export function setDown(kit: Kit, kind: Plant, x: number, z: number, scale: number, yaw: number, random: Random, o: Stance & { margin?: number; least?: number } = {}): boolean {
  const { margin = 0, least = 0.6, ...stance } = o;
  if (!kit.clear(x, z, margin)) return false;
  const y = kit.terrain.heightAt(x, z);
  const { s, d, dist } = kit.road(x, z);
  const side: Side = d < 0 ? 'left' : 'right';
  const half = kit.path.lookup(d < 0 ? kit.path.halfLeft : kit.path.halfRight, s) + kit.path.def.shoulder;
  if (Math.abs(Math.abs(d) - dist) < 1.5 ? Math.abs(d) - half < kit.start(s, side) + 1 : dist < 16) return false;
  const size = Math.min(scale, kit.room(x, y, z, scale) / kit.top(kind));
  if (size < scale * least) return false;
  kit.put(kind, x, y - 0.05, z, size, yaw, random, { off: Math.max(0, dist - 8), ...stance });
  return true;
}

/** Rise of the ground per metre towards x and z, over `reach` metres to each side: with a wide reach terraces count as the slope they follow. */
export function rise(kit: Kit, x: number, z: number, reach: number): Ground2 {
  const h = kit.terrain.heightAt.bind(kit.terrain);
  return [(h(x + reach, z) - h(x - reach, z)) / (2 * reach), (h(x, z + reach) - h(x, z - reach)) / (2 * reach)];
}

// ------------------------------------------------------------------ villages

/** Firs, each a little out of line, now and then one missing. */
function firs(kit: Kit, random: Random, points: readonly Ground2[], count: number): void {
  const length = points.slice(1).reduce((sum, [x, z], i) => sum + Math.hypot(x - points[i][0], z - points[i][1]), 0);
  for (let i = 0; i < count; i++) {
    let go = ((i + 0.15 + 0.7 * random()) / count) * length;
    const missing = random() < 0.12;
    for (let k = 1; k < points.length; k++) {
      const [ax, az] = points[k - 1];
      const [bx, bz] = points[k];
      const l = Math.hypot(bx - ax, bz - az);
      if (go > l && k < points.length - 1) {
        go -= l;
        continue;
      }
      const x = ax + ((bx - ax) * go) / l + (random() - 0.5) * 2.4;
      const z = az + ((bz - az) * go) / l + (random() - 0.5) * 2.4;
      // Planted in one year, but not all grew alike.
      if (!missing) kit.plant(random() < 0.56 ? 'sa_moc' : 'sa_moc2', x, z, 0.68 + 0.42 * random(), random, { gap: 1.7 });
      break;
    }
  }
}

export function villages(kit: Kit): void {
  const random = kit.random(5201);
  const row = (count: number, ...stations: readonly Ground2[]): void => firs(kit, random, stations.map(([s, d]) => world(kit, s, d)), count);
  // Behind the houses, where they break the north wind; the document's own row above the fields.
  row(14, [-128, -74], [-60, -78], [-22, -76]);
  row(11, [8, -76], [70, -79], [118, -80]);
  row(8, [138, -50], [172, -62], [196, -74]);
  row(8, [-138, -40], [-130, -62]);
  firs(kit, random, [[-150, 120], [-60, 170], [60, 230]], 14);
  row(9, [44, 44], [88, 47], [120, 45]);
  // Above the second hamlet, two loose rows and a corner between the houses.
  row(14, [3236, 96], [3300, 104], [3372, 98]);
  row(11, [3290, 122], [3360, 127], [3424, 116]);
  row(6, [3400, 52], [3420, 66], [3424, 82]);

  // A plum or a peach at the corner of a yard, fourteen in all.
  for (const [i, [s, d]] of HOUSES.entries()) {
    if (i % 3 === 2) continue;
    const along = (random() < 0.5 ? -1 : 1) * (9.6 + random() * 1.6);
    const [x, z] = world(kit, s + along, d + Math.sign(d) * (random() * 6 - 4));
    kit.plant('plum_autumn', x, z, 0.8 + 0.32 * random(), random, { gap: 3 });
  }
  // Old stone oaks: one over the altar, the others where people sit in summer.
  // The first is the landmark of the village and may stand before the basin.
  const [ox, oz] = [ALTAR[0] + 2.6, ALTAR[1] - 2.2];
  kit.take(ox, oz);
  kit.put('stone_oak', ox, foot(kit, ox, oz, 0.6) - 0.1, oz, 1.12, random() * 6.283, random, { colour: kit.hue(random, 0), off: 6 });
  for (const [s, d, size] of [[-128, -46, 0.9], [54, -41, 1], [3222, 47, 0.95], [3310, 52, 1.08]]) kit.plant('stone_oak', ...world(kit, s, d), size, random, { gap: 4 });

  // Mugwort and tall grass round the yards, where nobody mows.
  for (const [s, d] of HOUSES) {
    for (let i = 0; i < 26 * Math.min(1, kit.density); i++) {
      const a = random() * 6.283;
      const [x, z] = world(kit, s + Math.cos(a) * (9.4 + random() * 3), d + Math.sin(a) * (6.6 + random() * 3));
      kit.plant(random() < 0.55 ? 'wormwood' : 'dry_grass', x, z, 0.75 + 0.5 * random(), random);
    }
  }
  // Across the river a few dark strokes beside the roofs give the size of the wall.
  for (const [i, [cx, cz]] of HAMLETS.entries()) {
    for (let k = 0; k < 9; k++) {
      const a = 0.6 + i * 1.3 + k * 0.23;
      const r = 24 + random() * 9;
      const [x, z] = [cx + Math.cos(a) * r * 1.6, cz + Math.sin(a) * r * 0.75];
      kit.put(k < 7 ? 'sa_moc' : 'stone_oak', x, kit.terrain.heightAt(x, z) - 0.2, z, 0.8 + 0.4 * random(), random() * 6.283, random, { off: 900, colour: kit.hue(random, 0) });
    }
  }
}

// ------------------------------------------------------------------ fields

interface Field {
  crop: 'maize' | 'buckwheat';
  side: Side;
  from: number;
  to: number;
  /** Metres from the middle of the road. */
  near: number;
  far: number;
}
/** The same list paints the ground in blender/environments/terrain/places/mapileng.py. */
export const FIELDS: readonly Field[] = [
  { crop: 'maize', side: 'right', from: -134, to: 62, near: 15, far: 66 },
  { crop: 'buckwheat', side: 'right', from: 70, to: 232, near: 15, far: 58 },
  // One small bed in the sun on the ridge, where somebody carried earth up between the rocks.
  { crop: 'buckwheat', side: 'right', from: 1448, to: 1532, near: 14, far: 34 },
  { crop: 'buckwheat', side: 'right', from: 3062, to: 3180, near: 14, far: 86 },
  { crop: 'maize', side: 'right', from: 3180, to: 3300, near: 14, far: 88 },
  { crop: 'buckwheat', side: 'right', from: 3300, to: 3424, near: 14, far: 88 },
  { crop: 'buckwheat', side: 'left', from: 3078, to: 3172, near: 10, far: 50 },
  { crop: 'maize', side: 'left', from: 3172, to: 3530, near: 10, far: 76 },
];

/** Beds sown in different weeks: buds and red stems, full bloom, nearly white, going to seed. */
const BLOOM: readonly (readonly [number, number, number])[] = [[1.02, 0.86, 0.9], [1.04, 0.95, 0.98], [1, 1, 1], [1.05, 1.08, 1.06], [0.98, 0.82, 0.78]];

interface Bed {
  /** Radius that is free of steps, 0 where nothing can be sown. */
  r: number;
  slopeX: number;
  slopeZ: number;
}
const bed: Bed = { r: 0, slopeX: 0, slopeZ: 0 };
const ring = Array.from({ length: 6 }, (_, k): Ground2 => [Math.cos(k * 1.0472), Math.sin(k * 1.0472)]);
/** The largest piece of one terrace around a place, at most `most` metres in radius. A gentle slope is fine, the wall between two terraces is not. */
function terrace(kit: Kit, x: number, z: number, most: number): Bed {
  const y = kit.terrain.heightAt(x, z);
  const rim = [0, 0, 0, 0, 0, 0];
  for (let r = most; r > 0.45; r *= 0.72) {
    let [sx, sz] = [0, 0];
    for (const [k, [c, s]] of ring.entries()) {
      rim[k] = kit.terrain.heightAt(x + c * r, z + s * r) - y;
      sx += (rim[k] * c) / (3 * r);
      sz += (rim[k] * s) / (3 * r);
    }
    const worst = ring.reduce((w, [c, s], k) => Math.max(w, Math.abs(rim[k] - (sx * c + sz * s) * r)), 0);
    if (worst < 0.1 + 0.07 * r && Math.hypot(sx, sz) < 0.42) return Object.assign(bed, { r, slopeX: sx, slopeZ: sz });
  }
  return Object.assign(bed, { r: 0, slopeX: 0, slopeZ: 0 });
}

/**
 * One field: whole pieces of the bed as wide as the terrace has room for, singles in the strips beside the stones. The pieces are what
 * is seen across the valley; nobody counts plants there.
 */
async function plantField(kit: Kit, field: Field, seed: number): Promise<void> {
  const random = kit.random(seed);
  const sign = field.side === 'right' ? 1 : -1;
  const buckwheat = field.crop === 'buckwheat';
  const step = buckwheat ? 2.35 : 3.45;
  // Weak machines get wider pieces, not bare ground.
  const wide = 1 + 0.16 * (1 - Math.min(1, kit.density));
  const singles = Math.min(1, kit.density);
  for (let d = field.near + step * 0.5, k = 0; d < field.far - 1; d += step * wide * (buckwheat ? 0.87 : 1), k++) {
    for (let s = field.from + step * (0.5 + 0.5 * (k & 1)); s < field.to; s += step * wide) {
      const loose = buckwheat ? 0.5 : 0.12;
      const [x, z] = world(kit, s + (random() - 0.5) * loose * step, sign * (d + (random() - 0.5) * loose * step));
      const { dist } = kit.road(x, z);
      if (Math.abs(dist - d) > 3) continue;
      // Some 38 m long, one terrace deep, like the painting of the ground.
      const plot = Math.floor((x * 0.84 + z * 0.54) / 38);
      const storey = Math.floor(kit.terrain.heightAt(x, z) / 1.4);
      const own = kit.random(plot * 91 + storey * 7 + 40);
      const state = own();
      // Ragged at the lower edge.
      if (d > field.far - 9 * kit.noise(s * 0.09, field.from) - 1) continue;
      const { r: free, slopeX, slopeZ } = terrace(kit, x, z, buckwheat ? 1.7 : 2);
      if (buckwheat) {
        const colour = BLOOM[Math.floor(state * BLOOM.length)];
        // Thin spots over stones, now and then a plot already cut.
        const thin = kit.noise(x * 0.16 + 3, z * 0.16 + 9);
        if (thin > 0.86) continue;
        if (free > 0.85) {
          setDown(kit, 'buckwheat_bed', x, z, (free / 1.7) * wide * (0.94 + 0.16 * random()), random() * 6.283, random, { slopeX, slopeZ, colour, vary: 0.16, stretch: 0.86 + 0.3 * (1 - thin) });
        }
        if (free < 1.5) {
          for (let i = 0; i < 3; i++) {
            if (random() > singles) continue;
            const [px, pz] = [x + (random() - 0.5) * step, z + (random() - 0.5) * step];
            if (terrace(kit, px, pz, 0.55).r > 0) kit.plant('buckwheat', px, pz, 0.8 + 0.4 * random(), random, { colour });
          }
        }
        continue;
      }
      // Maize: a third of the plots is cut, the stalks set up to dry; poor corners stand thinner.
      const cut = state < 0.36;
      const poor = kit.noise(x * 0.05 + 13, z * 0.05 + 5);
      if (cut) {
        // One tent for sixty square metres; what is left of the row at the edge.
        if (random() < (step * step) / 60 && free > 0.6) setDown(kit, 'corn_stook', x, z, 0.88 + 0.26 * random(), random() * 6.283, random, { margin: 0.6 });
        else if (random() < 0.1 * singles && free > 0) kit.plant('corn_dry', x, z, 0.75 + 0.2 * random(), random);
        else if (random() < 0.4 * singles) kit.plant(random() < 0.7 ? 'dry_grass' : 'wormwood', x, z, 0.6 + 0.4 * random(), random);
        continue;
      }
      if (poor > 0.8) continue;
      const [sx, sz] = rise(kit, x, z, 5);
      // Rows follow the terrace. A piece may stand either way round.
      const along = Math.hypot(sx, sz) > 0.03 ? facing(-sz, sx) : facing(...roadside(kit, s, sign));
      const yaw = along + (random() < 0.5 ? Math.PI : 0) + (random() - 0.5) * 0.08;
      if (free > 1) setDown(kit, poor > 0.52 ? 'corn_bed2' : 'corn_bed', x, z, Math.max(0.8, Math.min(1, free / 2)) * (0.92 + 0.14 * random()), yaw, random, { slopeX, slopeZ, vary: 0.3 });
      else {
        for (let i = 0; i < 5; i++) {
          if (random() > 0.62 * singles) continue;
          const [px, pz] = [x + (random() - 0.5) * step, z + (random() - 0.5) * step];
          if (terrace(kit, px, pz, 0.5).r > 0) kit.plant('corn_dry', px, pz, 0.8 + 0.28 * random(), random);
        }
      }
    }
    await Promise.resolve();
  }
}

/** Along the road, where the ground has no slope of its own. */
function roadside(kit: Kit, s: number, sign: number): Ground2 {
  const a = kit.path.lookup(kit.path.heading, s);
  return [-Math.sin(a) * sign, -Math.cos(a) * sign];
}

export async function fields(kit: Kit): Promise<void> {
  for (const [i, field] of FIELDS.entries()) await plantField(kit, field, 5301 + i * 17);
}

/** 0..1 where a field lies, a few metres of its edge included. */
export function inField(s: number, d: number, edge = 0): boolean {
  return FIELDS.some((f) => s > f.from - edge && s < f.to + edge && (f.side === 'right' ? d : -d) > f.near - edge && (f.side === 'right' ? d : -d) < f.far + edge);
}

// ------------------------------------------------------------------ dark trees in the clefts and on the skyline

export function copses(kit: Kit): void {
  const random = kit.random(5401);
  // Middle, radius, how many; 1 = they are the group of trees that stands in an open view.
  for (const [x, z, radius, count, inView] of [[600, -250, 26, 9], [672, -284, 32, 12], [1290, 330, 30, 10], [-60, 60, 17, 6, 1], [748, 352, 44, 11], [872, 236, 38, 8], [1068, 300, 30, 6]]) {
    for (let i = 0, set = 0; i < count * 6 && set < count; i++) {
      const a = random() * 6.283;
      const r = radius * Math.sqrt(random());
      const [px, pz] = [x + Math.cos(a) * r, z + Math.sin(a) * r];
      const [sx, sz] = rise(kit, px, pz, 5);
      // They hold where earth gathers, not on the bare wall.
      if (Math.hypot(sx, sz) > 1.5 || kit.taken(px, pz, 5.2) || !kit.clear(px, pz, 2)) continue;
      const kind: Plant = random() < 0.86 ? 'nghien' : 'stone_oak';
      const size = 0.74 + 0.4 * random();
      const y = foot(kit, px, pz, 0.5 * size);
      const { dist } = kit.road(px, pz);
      if (dist < 14 || (!inView && kit.room(px, y, pz, 6) < kit.top(kind) * size)) continue;
      kit.take(px, pz);
      kit.put(kind, px, y, pz, size, random() * 6.283, random, { colour: kit.hue(random, 0), off: dist - 8, leanX: -0.06 * sx, leanZ: -0.06 * sz });
      set++;
    }
  }
}

/** Flat-topped hemlocks, always single, where a ridge stands against the sky. The ridges are found on the land itself. */
export function skyline(kit: Kit): void {
  const random = kit.random(5501);
  const h = kit.terrain.heightAt.bind(kit.terrain);
  const spots: { x: number; z: number; rank: number }[] = [];
  const { path } = kit;
  let [x0, x1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (let i = 0; i < path.count; i += 20) {
    x0 = Math.min(x0, path.x[i] - 520); x1 = Math.max(x1, path.x[i] + 520);
    z0 = Math.min(z0, path.z[i] - 520); z1 = Math.max(z1, path.z[i] + 520);
  }
  for (let z = z0; z < z1; z += 13) {
    for (let x = x0; x < x1; x += 13) {
      const px = x + random() * 13;
      const pz = z + random() * 13;
      const y = h(px, pz);
      if (y < 790) continue;
      let crest = 0;
      for (const [ux, uz] of [[1, 0], [0.707, 0.707], [0, 1], [-0.707, 0.707]]) crest = Math.max(crest, Math.min(y - h(px + ux * 22, pz + uz * 22), y - h(px - ux * 22, pz - uz * 22)));
      const [sx, sz] = rise(kit, px, pz, 2.5);
      if (crest < 5 || Math.hypot(sx, sz) > 1.1) continue;
      const { dist } = kit.road(px, pz);
      if (dist > 700 || dist < 40) continue;
      spots.push({ x: px, z: pz, rank: crest - dist * 0.012 + random() * 6 });
    }
  }
  spots.sort((a, b) => b.rank - a.rank);
  const kept: Ground2[] = [];
  for (const { x, z } of spots) {
    if (kept.length >= 34) break;
    if (kept.some(([a, b]) => Math.hypot(a - x, b - z) < 30)) continue;
    // Bent the way the wind blows, up the canyon.
    if (hemlock(kit, x, z, 0.62 + 0.42 * random(), random)) kept.push([x, z]);
  }
  // Trụ Cổng, the north post of the gate, wears three.
  for (const [x, z, size] of [[586, -706, 0.8], [601, -694, 0.62], [574, -690, 0.55]]) hemlock(kit, x, z, size, random);
}

function hemlock(kit: Kit, x: number, z: number, size: number, random: Random): boolean {
  if (!kit.clear(x, z, 4) || kit.taken(x, z, 6)) return false;
  kit.take(x, z);
  // The long limbs point down the wind, to the north-east.
  // The mesh of the land cuts the points off sharp crests by a metre or two: deep enough in the rock not to hang over it.
  kit.put('hemlock', x, foot(kit, x, z, 3.2) - 1.3 * size, z, size, facing(0.707, -0.707) + (random() - 0.5) * 0.9, random, { off: 60, colour: kit.hue(random, 0), leanX: 0.03, leanZ: -0.03 });
  return true;
}

// ------------------------------------------------------------------ silver grass

/** Groups of five to twenty, most of them where one looks at them against the light. */
export function silver(kit: Kit): void {
  const random = kit.random(5601);
  const stretches: readonly (readonly [Side, number, number, number, number, number])[] = [
    // Side, from, to, nearest and farthest metres behind the barrier, groups.
    ['right', 1396, 1650, 6, 24, 11], ['right', 1800, 1876, 1, 9, 6], ['left', 1796, 1880, 2, 13, 6], ['left', 2890, 3074, 2, 15, 9], ['right', 2900, 3066, 1, 11, 9],
    ['left', 410, 550, 3, 14, 5], ['right', 236, 420, 4, 18, 6], ['left', 690, 890, 4, 16, 4],
  ];
  for (const [side, from, to, near, far, groups] of stretches) {
    for (let g = 0; g < groups; g++) {
      const s = from + ((g + 0.2 + 0.6 * random()) / groups) * (to - from);
      const count = Math.round((5 + 13 * random() * random()) * (0.45 + 0.55 * Math.min(1, kit.density)));
      const off = near + random() * (far - near - 3);
      const sign = side === 'right' ? 1 : -1;
      for (let i = 0; i < count; i++) {
        const a = i * 2.4 + random();
        const r = 0.75 * Math.sqrt(i);
        // Longer along the slope than across it.
        const q = s + Math.cos(a) * r * 1.5;
        const o = off + Math.sin(a) * r;
        if (o < near * 0.6) continue;
        const size = (0.72 + 0.4 * random()) * (1 - 0.1 * Math.min(3, r));
        const start = kit.start(q, side);
        if (o + start < 11) kit.low('silver_grass', q, side, start + o, size, random);
        else {
          const half = kit.path.lookup(sign < 0 ? kit.path.halfLeft : kit.path.halfRight, q) + kit.path.def.shoulder;
          kit.plant('silver_grass', ...world(kit, q, sign * (half + start + o)), size, random);
        }
      }
    }
  }
}
