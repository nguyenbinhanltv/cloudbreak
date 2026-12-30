import { Vector3 } from 'three';
import type { FloraKit, Ground2, KeepClear, Random, Sight, Stretch } from '../../world/plans/flora';
import type { Side } from '../types';
import type { Plant } from './flora';
import { NORTH, NORTH_UP, SOUTH } from './stairs';

type Kit = FloraKit<Plant>;

/** The prevailing wind bends everything on the ridge towards the south-west: the turn that lets a plant's +x side face there. */
const LEE = -2.36;

/** The ridge is planted piece by piece, on squares of this many metres. */
const TILE = 24;
const COLUMNS = 45;
const ROWS = 26;

/** Things the driver must see from the road. */
export const SIGHTS: readonly Sight[] = [
  // Thác Bạc: its lip, the ledge in the middle, the pool, the footbridge before it.
  { from: 2480, to: 2976, x: 98, y: 376, z: -858, radius: 9 },
  { from: 2760, to: 2990, x: 128, y: 331, z: -873, radius: 10 },
  { from: 2760, to: 2990, x: 158, y: 283, z: -903, radius: 9 },
  // The second fall.
  { from: 3080, to: 3250, x: 170, y: 324, z: -655, radius: 7 },
  { from: 3226, to: 3258, x: 212, y: 268, z: -655, radius: 7 },
  // The saw of Ngũ Chỉ Sơn, from the whole ridge.
  { from: 1880, to: 2330, x: 2560, y: 700, z: -3950, radius: 420 },
  { from: 1880, to: 2330, x: 1960, y: 600, z: -4460, radius: 240 },
  // The hamlet of the Mông above the last straight: roofs and yards, from the moment it comes round the slope.
  { from: 3850, to: 4035, x: 487, y: 228.8, z: 49, radius: 11 },
  { from: 3880, to: 4064, x: 511, y: 229.8, z: 89, radius: 11 },
  { from: 3930, to: 4096, x: 535, y: 231, z: 130, radius: 9 },
  { from: 3900, to: 4096, x: 483, y: 235, z: 80, radius: 9 },
  { from: 3930, to: 4096, x: 510, y: 235.4, z: 120, radius: 9 },
  // The first sight of the clouds out of the notch.
  { from: 1480, to: 1620, x: 420, y: 300, z: -930, radius: 60 },
  { from: 1480, to: 1620, x: 300, y: 300, z: -1160, radius: 50 },
];

/** Paths and steps, as they are walked. */
const TO_PAVILION: readonly Ground2[] = [[-283, -1071], [-277, -1081], [-268, -1092], [-262, -1103], [-256, -1112], [-250, -1118]];

/** Curve boards: outer side of the bends, a board every 14 m or so. */
const BOARDS: readonly (readonly [Side, number, number])[] = [
  ['left', 640, 760], ['left', 780, 900], ['left', 925, 1030], ['left', 1070, 1310], ['left', 2340, 2470], ['left', 2565, 2700], ['left', 2715, 2840], ['left', 2925, 3040], ['left', 3055, 3135],
];

/** What the plants go round besides the ground of the landmarks and the beds of the streams. */
export const KEEP_CLEAR: readonly KeepClear[] = [
  // Ranger house, the stalls before the start, stele, pavilion.
  { shape: 'box', x: 42, z: 60, halfX: 7.5, halfZ: 6.5, yaw: 18 },
  { shape: 'disc', x: 33, z: 57, radius: 5 },
  { shape: 'verge', side: 'left', from: -44, to: -4, near: 0, far: 12 },
  { shape: 'disc', x: -313, z: -1063, radius: 4.5 },
  { shape: 'verge', side: 'left', from: 1505, to: 1519, far: 8 },
  { shape: 'box', x: -250, z: -1121, halfX: 3.4, halfZ: 3.4 },
  { shape: 'path', points: TO_PAVILION, half: 1.2 },
  // Falls: both flights of steps, the slab over the brook, the footbridge up in the air, the arch bridge and its pool.
  { shape: 'path', points: [...NORTH, ...NORTH_UP], half: 1.3 },
  { shape: 'path', points: SOUTH, half: 1.3 },
  { shape: 'span', points: [[123.8, -878.6], [132.2, -867.4]], trees: 6, half: 14, y: 333 },
  { shape: 'verge', side: 'right', from: 2956, to: 2996, far: 13 },
  { shape: 'verge', side: 'left', from: 2958, to: 2994, far: 9 },
  { shape: 'disc', x: 158, z: -903, radius: 15 },
  // Beds of the streams where the road crosses them.
  ...([[-243, -650, 5], [-256, -648, 4], [-434, -817, 5], [-448, -803, 4], [350, -1200, 4], [229, -656, 6], [246, -661, 5], [394, -151, 4], [128, -873, 7], [118, -868, 7]] as const).map(([x, z, radius]): KeepClear => ({ shape: 'disc', x, z, radius })),
  // Culvert heads.
  ...[690, 965, 2628, 3250, 3800].map((s): KeepClear => ({ shape: 'verge', side: 'right', from: s - 2, to: s + 2, far: 4 })),
  // The hamlet and its yards.
  ...([[487, 49, 5.5, 3.3], [483, 80, 5, 3], [511, 89, 6, 3.5], [510, 120, 4.5, 2.8], [535, 130, 4, 2.5], [486, 26, 5.6, 3.3], [558, 142, 5, 3]] as const).map(([x, z, halfX, halfZ]): KeepClear => ({ shape: 'box', x, z, halfX: halfX + 1, halfZ: halfZ + 2, yaw: 31 })),
  // The scar of the landslide below the road, and the small one above the wall.
  { shape: 'verge', side: 'left', from: 3560, to: 3590, near: 3, far: 60 },
  { shape: 'verge', side: 'right', from: 2666, to: 2678, near: 1, far: 16 },
  // Gantries.
  ...[0, 4200].flatMap((s) => (['left', 'right'] as const).map((side): KeepClear => ({ shape: 'verge', side, from: s - 2, to: s + 2, near: 0, far: 3 }))),
  // Curve boards, signs, mirrors and kilometre stones.
  ...BOARDS.map(([side, from, to]): KeepClear => ({ shape: 'sign', side, from, to, step: 14 })),
  ...[180, 440, 520, 690, 830, 950, 1440, 2230, 2280, 2440, 2470, 2600, 2840, 2950, 3060, 3090, 3440].map((from): KeepClear => ({ shape: 'sign', side: 'right', from })),
  ...[-118, 690, 840, 2398].map((from): KeepClear => ({ shape: 'sign', side: 'left', from })),
];

/** Low poles stand on the uphill side of the first forest: no crowns in their wires. */
export function poles(kit: Kit): KeepClear[] {
  const p = { x: 0, y: 0, z: 0 };
  const line: Ground2[] = [];
  for (let s = -120; s <= 560; s += 40) {
    kit.path.toWorld(s, 11.5, p);
    line.push([p.x, p.z]);
  }
  return line.map(([x, z]) => ({ shape: 'disc', x, z, radius: 0.8 }));
}

/** Gaps between the crowns through which the pale light of the fog falls on the road. */
export const LIGHT_GAPS: readonly Stretch[] = [
  { side: 'left', from: 96, to: 108 }, { side: 'left', from: 214, to: 228 }, { side: 'left', from: 330, to: 342 }, { side: 'left', from: 468, to: 482 },
  { side: 'right', from: 150, to: 158 }, { side: 'right', from: 402, to: 412 },
];

/** One in five is in flower. */
export const rhododendron = (random: Random): Plant => (random() < 0.2 ? 'do_quyen_red' : 'do_quyen_tree');

/** The trees one remembers. They come first, so that everything else goes round them. */
export function landmarksTrees(kit: Kit): void {
  const { terrain } = kit;
  const random = kit.random(2611);

  // Mossy oaks that bow over the road in the bends.
  for (const [s, size] of [[720, 1.02], [880, 0.96], [1010, 1.05], [1210, 0.92], [1345, 0.72]] as const) {
    for (const [ds, off] of [[0, 0.6], [3, 0.9], [-3, 0.9], [6, 1.6], [-6, 1.6]] as const) {
      if (kit.tree('oak_moss_B', s + ds, 'right', kit.start(s + ds, 'right') + off, size, random, { turn: (random() - 0.5) * 0.3, gap: 4 })) break;
    }
  }

  // The tunnel of the fog forest and of the mossiest bends: oaks with long limbs reach over the road from both sides and meet.
  for (const [from, to, step] of [[58, 574, 11], [908, 1024, 15], [1284, 1340, 17]] as const) {
    for (const side of ['right', 'left'] as const) {
      for (let s = from + (side === 'left' ? step / 2 : 0); s < to; s += step * (0.78 + random() * 0.44)) {
        if (LIGHT_GAPS.some((g) => g.side === side && s > g.from && s < g.to)) continue;
        const size = (0.86 + random() * 0.26) * (1 - 0.25 * kit.smooth(1270, 1340, s));
        // Down on the valley side the foot stands below the road: the tree is as much taller as it has to be to clear it.
        const grown = side === 'left' ? [1.08, 1.3, 1.52] : [1];
        grow: for (const more of grown) {
          for (const [ds, off] of [[0, 0.3], [1.5, 0.8], [-1.5, 0.8], [3, 0.5], [-3, 1.3], [0, 2]] as const) {
            if (kit.tree('oak_vault', s + ds, side, kit.start(s + ds, side) + off + random() * 0.5, size * more, random, { turn: (random() - 0.5) * 0.7, lean: random() * 0.03, gap: 4 })) break grow;
          }
        }
      }
    }
  }

  // Dark spires between the oaks: a conifer every 30 to 45 m, 8 to 20 m from the road.
  for (let s = -126, i = 0; s < 1290; s += 30 + random() * 15, i++) {
    const side: Side = (i % 5 === 1 || i % 5 === 3 ? 'left' : 'right');
    const kind: Plant = random() < 0.55 ? 'pomu' : 'tsuga';
    const size = (kind === 'pomu' ? 0.8 + random() * 0.32 : 0.72 + random() * 0.28) * (1 - 0.3 * kit.smooth(1100, 1300, s));
    for (let k = 0; k < 4; k++) {
      if (kit.tree(kind, s + k * 2.5, side, 3 + random() * 11, size, random, { turn: random() * 6.28, gap: 4 })) break;
    }
  }

  // Tree ferns crowd round the two brooks.
  for (const [x0, z0, dx, dz] of [[-243, -650, 0.9, -0.44], [-430, -818, 0.98, -0.2]] as const) {
    for (let i = 0, n = 0; i < 40 && n < 9; i++) {
      const along = 2 + random() * 24;
      const across = (random() < 0.5 ? -1 : 1) * (4.2 + random() * 7);
      const x = x0 + dx * along - dz * across;
      const z = z0 + dz * along + dx * across;
      if (kit.plant('fern_tree', x, z, 0.75 + random() * 0.6, random, { gap: 2.2, sky: 0.6 })) n++;
    }
  }

  // Ferns and bushes hold on beside the stairs of the falls.
  for (const line of [NORTH_UP, SOUTH]) {
    for (let k = 0; k + 1 < line.length; k++) {
      const [[ax, az], [bx, bz]] = [line[k], line[k + 1]];
      const l = Math.hypot(bx - ax, bz - az);
      for (let t = random() * 2; t < l; t += 1.5 + random() * 2) {
        const off = (random() < 0.62 ? 1 : -1) * (1.7 + random() * 1.5);
        const [dx, dz] = [(bx - ax) / l, (bz - az) / l];
        kit.plant(random() < 0.6 ? 'fern_bush' : random() < 0.7 ? 'bush_A' : 'fern_tree', ax + dx * t - dz * off, az + dz * t + dx * off, 0.6 + random() * 0.5, random, { gap: 1.2 });
      }
    }
  }

  // Silver snags: the sign that the crest is near.
  for (const [x, z, size, yaw] of [[-386, -1061, 1, 0.6], [-271, -1094, 0.86, 2.4], [-420, -1007, 0.92, 4.1]] as const) single(kit, 'snag', x, z, size, yaw, random);

  // Beside the stele a wild peach and a grove of tree rhododendrons.
  single(kit, 'dao_rung', -297, -1071, 0.98, 1.1, random);
  for (const [x, z, size, red] of [[-326, -1075, 0.95, 0], [-331, -1083, 0.8, 1], [-319, -1088, 0.72, 0], [-286, -1086, 0.7, 0], [-303, -1090, 0.62, 0], [-345, -1078, 0.85, 0], [-246, -1108, 0.6, 1]] as const) {
    kit.plant(red ? 'do_quyen_red' : 'do_quyen_tree', x, z, size, random, { gap: 2 });
  }

  // The old hemlock on the foot of the Tooth: crooked, the sign of the hairpin.
  const y = terrain.heightAt(495, -1384);
  kit.take(495, -1384);
  kit.put('tsuga', 495, y - 0.4, -1384, 0.76, 3.9, random, { stretch: 0.92, leanX: -0.07, leanZ: 0.08, sky: 1 });

  // Hemlocks in threes on the noses that stand out of the clouds.
  for (const [x, z, yaw] of [[477, -117, 0.4], [614, 118, 2.2], [717, 282, 5]] as const) {
    for (const [dx, dz, size] of [[0, 0, 1], [6.5, 3.5, 0.78], [-2.5, 7.5, 0.62]] as const) {
      const [px, pz] = [x + dx, z + dz];
      const h = terrain.heightAt(px, pz);
      kit.take(px, pz);
      kit.put('tsuga', px, h - 0.3, pz, size, yaw + dx, random, { sky: 1, off: 10 });
    }
  }

  const p = { x: 0, y: 0, z: 0 };
  for (const [s, d, above, which] of BELOW_DRIFT) {
    kit.path.toWorld(s, -d, p);
    const [px, road, pz] = [p.x, p.y, p.z];
    const kind = (['pomu', 'tsuga', 'oak_moss_A'] as const)[which];
    const foot = terrain.heightAt(px, pz) - 0.5;
    const size = Math.min(1.7, (road + above - foot) / kit.top(kind));
    if (size < 0.5) continue;
    kit.take(px, pz);
    kit.put(kind, px, foot, pz, size, random() * 6.28, random, { sky: 0.9, off: d - 7 });
  }

  // Set before the houses on purpose: a car that passes looks from one blossom to the next roof.
  for (const [s, d] of AVENUE) {
    kit.path.toWorld(s, d, p);
    if (!kit.clear(p.x, p.z, 0.8)) continue;
    kit.take(p.x, p.z);
    kit.put('dao_rung', p.x, terrain.heightAt(p.x, p.z) - 0.15, p.z, 0.86 + random() * 0.34, random() * 6.28, random, { sky: 1, off: d - 8 });
  }

  // Peach blossom round the hamlet, most of it between the houses and the road.
  let left = 9;
  for (const [x, z, size] of [
    [499, 40, 1], [498, 63, 0.92], [474, 62, 0.8], [495, 77, 1.02], [522, 77, 0.95], [526, 97, 1.05], [495, 104, 0.85], [523, 116, 0.92], [546, 122, 1], [543, 141, 0.84], [520, 137, 0.9], [471, 40, 0.86], [505, 50, 0.95], [474, 94, 0.9], [531, 84, 1], [556, 134, 0.96],
    // Beside and above the houses, out of the lines from the road.
    [468, 72, 0.9], [497, 109, 0.86], [476, 34, 0.94], [551, 146, 0.92], [470, 90, 0.84], [534, 146, 0.9], [466, 52, 0.88],
  ] as const) if (left > 0 && kit.plant('dao_rung', x, z, size, random, { gap: 3 })) left--;
}

/** Peach trees in blossom on the bank of the last straight, between the first and the last house: station and metres from the middle. */
const AVENUE = [[3966, 11.4], [4006, 11.2], [4019, 13.6], [4035, 11.4], [4049, 14], [4064, 11.2], [4078, 13.4], [4093, 11.5], [4108, 13.8], [4146, 11.4], [4159, 14.2], [4176, 11.6]] as const;

/**
 * Trees that stand on the steep slope below the long drift and reach with their upper third over its parapet: dark shapes
 * one behind the other in the fog, where there was nothing but grey.
 */
const BELOW_DRIFT = [
  [1076, 15, 8, 0], [1090, 27, 7, 1], [1103, 18, 9.5, 1], [1121, 34, 9, 0], [1134, 16, 6.5, 0], [1147, 44, 12, 1], [1161, 22, 10, 0], [1178, 30, 7.5, 1], [1190, 17, 8.5, 1], [1207, 40, 11, 0],
  [1221, 19, 7, 0], [1236, 28, 10.5, 1], [1254, 16, 8, 0], [1268, 33, 9, 1], [1286, 20, 9.5, 0],
  // Crowns of oaks between them, 2.
  [1083, 14, 4.6, 2], [1096, 20, 6.4, 2], [1127, 17, 5.6, 2], [1141, 24, 7.6, 2], [1168, 15, 4.8, 2], [1184, 21, 6.6, 2], [1213, 16, 5.4, 2], [1229, 22, 7, 2], [1262, 17, 5.6, 2], [1277, 25, 7.4, 2],
] as const;

/** One tree at a place of its own; it steps aside a little when something is in the way. */
function single(kit: Kit, kind: Plant, x: number, z: number, size: number, yaw: number, random: Random): void {
  for (const [dx, dz] of [[0, 0], [2, 1], [-2, 2], [1, -3], [-3, -2], [4, 3]]) {
    if (!kit.clear(x + dx, z + dz, 1.5) || kit.taken(x + dx, z + dz, 3)) continue;
    const y = kit.terrain.heightAt(x + dx, z + dz);
    if (kit.room(x + dx, y, z + dz, 1.5) < kit.top(kind) * size) continue;
    kit.take(x + dx, z + dz);
    kit.put(kind, x + dx, y - 0.2, z + dz, size, yaw, random, { off: Math.max(0, kit.road(x + dx, z + dz).dist - 8) });
    return;
  }
}

/**
 * The carpet of the ridge: dwarf bamboo on the lee, sedge and dry grass on the crown, rhododendron cushions in the rock.
 * All of it is combed one way by the wind, so it is set by hand and not by the tools, which turn every plant differently.
 */
export async function windswept(kit: Kit): Promise<void> {
  const { path, terrain, noise, smooth } = kit;
  const mask = { forest: 0, rock: 0, sand: 0, flow: 0 };
  const n = new Vector3();
  const p = { x: 0, y: 0, z: 0 };
  const edge = (s: number, d: number): number => path.lookup(d < 0 ? path.halfLeft : path.halfRight, s) + path.def.shoulder;
  // Near the road the ground is the strip the road builds, not yet the land.
  const height = (s: number, d: number, off: number, x: number, z: number): number => {
    const land = terrain.heightAt(x, z);
    const wall = path.wallHeight(s, d < 0 ? 'left' : 'right');
    if (off > 4.9 || wall > 0.4) return land;
    path.toWorld(s, Math.sign(d) * edge(s, d), p);
    const r = Math.max(0, off - 0.3);
    const t = Math.min(1, r / 4.6);
    const near = p.y - 0.05 - 0.03 * r;
    return near + (land - near) * t * t * (3 - 2 * t);
  };
  const wide = Math.sqrt(Math.min(1.1, 0.3 + 0.7 * kit.density));
  for (const [from, to, step, size] of [[0, 26, 0.92, 1], [26, 74, 1.7, 1.45], [74, 200, 3.4, 2.1]] as const) {
    const random = kit.random(8800 + from);
    const d = step / wide;
    const across = Math.round(TILE / d);
    for (let tile = 0; tile < COLUMNS * ROWS; tile++) {
      const x0 = -480 + (tile % COLUMNS) * TILE;
      const z0 = -1510 + Math.floor(tile / COLUMNS) * TILE;
      const middle = kit.road(x0 + TILE / 2, z0 + TILE / 2);
      if (middle.dist > to + TILE * 0.71 || middle.dist < from - TILE * 0.71 || middle.s < 1384 - TILE || middle.s > 2560 + TILE) continue;
      for (let cell = 0; cell < across * across; cell++) {
        const px = x0 + (((cell % across) + random()) / across) * TILE;
        const pz = z0 + ((Math.floor(cell / across) + random()) / across) * TILE;
        const pick = random();
        const vary = random();
        const f = kit.road(px, pz);
        const { s, dist } = f;
        if (dist < from || dist >= to || s < 1384 || s > 2560) continue;
        const beside = Math.abs(Math.abs(f.d) - dist) < 1.5;
        const off = beside ? Math.abs(f.d) - edge(s, f.d) : dist - 8;
        if (off < kit.start(s, f.d < 0 ? 'left' : 'right') + 0.25 || kit.taken(px, pz, 1.4) || !kit.clear(px, pz, 0.3)) continue;
        const m = terrain.masksAt(px, pz, mask);
        // Nothing holds on bare faces; woods have their own floor.
        const world = terrain.normalAt(px, pz, n);
        const rock = smooth(0.25, 0.7, m.rock);
        if (world.y < 0.6 || random() < m.forest * 0.9 + rock * 0.75) continue;
        const [a, b] = [noise(px * 0.045 + 7, pz * 0.045 + 31), noise(px * 0.16 + 60, pz * 0.16 + 11)];
        // The side away from the wind: south of the crest, where the ground falls to the south-west.
        const lee = 0.5 + 0.9 * (world.z * 0.75 - world.x * 0.5);
        const bamboo = smooth(0.52, 0.66, a * 0.62 + b * 0.38 + (lee - 0.5) * 0.55 + m.flow * 0.15 - rock * 0.3);
        const bush = smooth(0.68, 0.8, noise(px * 0.09 + 23, pz * 0.09 + 4) * 0.7 + b * 0.3 + rock * 0.3 + m.flow * 0.1);
        const y = height(s, f.d, off, px, pz);
        const free = kit.room(px, y, pz, 0.8);
        const low = off < 1.2 ? 0.72 : 1;
        const put = (kind: Plant, scale: number, spread: number): void => {
          const k = Math.min(scale, Math.max(0.3, free) / kit.top(kind));
          if (k < scale * 0.4) return;
          kit.put(kind, px, y - 0.04, pz, k, LEE + (random() - 0.5) * spread, random, {
            slopeX: (-world.x / world.y) * 0.85, slopeZ: (-world.z / world.y) * 0.85, off: Math.max(0, dist - 8), vary: 0.3, sky: 1,
          });
        };
        if (pick < bush * (from > 26 ? 0.34 : 0.2)) put('do_quyen_wind', (0.55 + 0.6 * vary) * Math.min(1.4, size) * low, 0.5);
        else if (pick < bamboo * 0.94) put('truc_low', (0.72 + 0.5 * vary) * size * low, 0.7);
        else if (from < 74 && pick > 0.3) put('sedge', (0.7 + 0.75 * vary) * (from ? 1.5 : 1), 0.9);
        else if (from >= 74 && pick > 0.62) put('truc_low', (0.6 + 0.4 * vary) * size, 0.7);
      }
      if ((tile & 31) === 0) await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }
}
