import type { FloraKit, Ground2, KeepClear } from '../../world/plans/flora';
import { terraceGround } from './terraceGround';
import { SUN_GAPS, VAULT } from './vault';
import type { Plant } from './flora';

/** Where single things stand. All numbers from docs/WORLD_KHAUPHA.md, sections 3 and 5; heights come from the land. */

type Kit = FloraKit<Plant>;

/** Metres to the edge of the terraced ground, positive inside; -8 far from any field and where no terraces have been made. */
export function fieldRoom(x: number, z: number): number {
  const { map } = terraceGround;
  if (!map) return -8;
  const u = (x - map.x0) / map.cell;
  const v = (z - map.z0) / map.cell;
  if (!(u >= 0 && v >= 0 && u < map.nx - 1 && v < map.nz - 1)) return -8;
  const i = Math.floor(u);
  const k = Math.floor(v) * map.nx + i;
  const a = u - i;
  const b = v - Math.floor(v);
  const { room, nx } = map;
  return ((room[k] * (1 - a) + room[k + 1] * a) * (1 - b) + (room[k + nx] * (1 - a) + room[k + nx + 1] * a) * b - 128) / 16;
}

/** Nothing of the wild grows in the fields. Their own plants come from `cropPlan.ts`. */
export const FIELDS: KeepClear = { shape: 'where', covers: (x, z, margin) => fieldRoom(x, z) > -Math.min(margin, 4) };

// ------------------------------------------------------------------ bamboo

/** Bamboo on both sides over the climb to the saddle: clumps that arch over the road, tall ones behind them, slender stems between. */
export function vault(kit: Kit): void {
  const random = kit.random(1008);
  const { path } = kit;
  /** Metres behind the barrier for a distance from the middle of the road. */
  const off = (s: number, side: 'left' | 'right', d: number): number => d - path.lookup(side === 'left' ? path.halfLeft : path.halfRight, s) - path.def.shoulder;
  const gap = (s: number, side: string, more: number): boolean => side === 'left' && SUN_GAPS.some((g) => s > g.from - more && s < g.to + more);
  const rows = [
    { side: 'left', d: 13.6, step: 7.6, from: VAULT.from, shift: 0 }, { side: 'right', d: 13.9, step: 7.6, from: VAULT.from, shift: 0.5 },
    { side: 'left', d: 20, step: 8.5, from: VAULT.from - 4, shift: 0.5 }, { side: 'right', d: 20.5, step: 8.5, from: VAULT.from - 4, shift: 0 },
    { side: 'left', d: 27.5, step: 9, from: VAULT.from + 6, shift: 0.1 }, { side: 'right', d: 28, step: 9, from: VAULT.from + 6, shift: 0.6 },
    { side: 'left', d: 36, step: 10, from: VAULT.third, shift: 0.3 }, { side: 'right', d: 37, step: 10, from: VAULT.third, shift: 0.8 },
  ] as const;
  let n = 0;
  const spot = { x: 0, y: 0, z: 0 };
  for (const { side, d, step, from, shift } of rows) {
    const front = d < 16;
    for (let s = from + shift * step; s < VAULT.to - 2; s += step) {
      const at = s + (random() - 0.5) * (front ? 1.8 : 3);
      const out = d + (random() - 0.5) * (front ? 1.1 : 2.4);
      n++;
      // The light needs a lane through all rows: the sun stands low.
      if (gap(at, side, front ? 1.8 : 0)) continue;
      const kind: Plant = front ? 'tre_vom' : n % 5 === 1 || n % 5 === 3 ? 'tre_B' : 'tre_A';
      const size = front ? 0.98 + random() * 0.12 : kind === 'tre_B' ? 1.05 + random() * 0.3 : 0.98 + random() * 0.24;
      const stance = { turn: (random() - 0.5) * (front ? 0.36 : 6), lean: front ? 0.03 + random() * 0.05 : 0.02, gap: 2.6 };
      if (!front) {
        kit.tree(kind, at, side, off(at, side, out), size, random, stance);
        continue;
      }
      // Below the level of the road only a taller clump that stands further back comes over it high enough.
      path.toWorld(at, side === 'left' ? -out : out, spot);
      const drop = Math.max(0, spot.y + 1 - kit.terrain.heightAt(spot.x, spot.z));
      for (let t = 0; t < 5; t++) if (kit.tree(kind, at, side, off(at, side, out + drop * 0.5 + t * 0.9), size + drop * 0.07 + t * 0.03, random, stance)) break;
    }
  }
  // Slender stems fill the rows behind the first, and the edge of the grove.
  for (let s = VAULT.from - 6; s < VAULT.to; s += 1.2) {
    for (const side of ['left', 'right'] as const) {
      if (random() > 0.76) continue;
      const d = 16 + random() * (s > VAULT.third ? 19 : 11);
      const at = s + random();
      if (gap(at, side, 1)) continue;
      kit.tree('truc_A', at, side, off(at, side, d), 0.8 + random() * 0.32, random, { turn: random() * 6.28, lean: (random() - 0.3) * 0.05, gap: 1.5 });
    }
  }
}

/** Bamboo lets nothing else grow up: no other tree stands among it. */
export const inGrove = (s: number, dist: number): boolean => s > VAULT.from - 14 && s < VAULT.to + 2 && dist < 46;

/** One clump of three with shrubs and a small tree between them, on whatever ground is free round a place. */
function clump(kit: Kit, x: number, z: number, seed: number, most: number, reach = 13): void {
  const random = kit.random(seed);
  const set = (kind: Plant, size: () => number, count: number, from: number, to: number, gap: number): void => {
    for (let i = 0, tries = 0; i < count && tries < 60; tries++) {
      const a = random() * Math.PI * 2;
      const r = from + (to - from) * random() * (0.4 + 0.6 * (tries / 60));
      if (kit.plant(kind, x + Math.cos(a) * r, z + Math.sin(a) * r, size(), random, { gap, sky: 0.8 })) i++;
    }
  };
  set('tre_A', () => (most / 14) * (0.88 + random() * 0.14), 1, 0, 8, 3);
  set('tre_B', () => Math.min(most / 9, 1.02) * (0.86 + random() * 0.2), 2, 2, reach, 3.2);
  set('tree_soi', () => 0.6 + random() * 0.25, 1, 4, reach + 3, 3);
  set('bush_A', () => 0.7 + random() * 0.5, 5, 2, reach + 3, 1.2);
  set('reed_B', () => 0.8 + random() * 0.3, 4, 1, reach, 0);
}

/** The brooks are drawn on the land by their bamboo. */
const BROOKS: readonly Ground2[] = [
  // Suối Tây.
  [-104, -95], [-112, -20], [-92, -215], [-104, 110], [-116, 190],
  // Suối Lìm.
  [884, -1096], [890, -1010], [872, -905], [862, -800], [842, -690], [848, -560], [872, -440], [888, -330], [900, -200], [910, -60],
];
/** Its ravine behind the knoll. */
const RAVINE: readonly Ground2[] = [[1050, -1402], [1074, -1432], [1098, -1500], [1006, -1392], [905, -1398], [860, -1392], [834, -1420]];

export function bambooOfTheBrooks(kit: Kit): void {
  BROOKS.forEach(([x, z], i) => clump(kit, x, z, 5100 + i * 17, 12));
  RAVINE.forEach(([x, z], i) => clump(kit, x, z, 5600 + i * 17, 13, 10));
}

/** Rows beside the first bridge and behind the houses of Nếp. */
export function bambooOfTheVillages(kit: Kit): void {
  const random = kit.random(604);
  const at = { x: 0, y: 0, z: 0 };
  const row = (from: number, to: number, step: number, d: number, size: number): void => {
    for (let s = from; s <= to; s += step) {
      const kind: Plant = random() < 0.6 ? 'tre_A' : 'tre_B';
      const here = s + (random() - 0.5) * step * 0.4;
      for (let t = 0; t < 4; t++) {
        kit.path.toWorld(here + (random() - 0.5) * t * 3, d + (random() - 0.5) * (2 + t * 2), at);
        if (kit.plant(kind, at.x, at.z, size * (0.88 + random() * 0.2) * (kind === 'tre_B' ? 1.15 : 1), random, { gap: 3, sky: 0.75 })) break;
      }
    }
  };
  row(596, 612, 9, -15, 0.92);
  row(634, 652, 9, -15, 0.92);
  row(598, 652, 12, -24, 0.95);
  row(590, 640, 11, 24, 0.92);
  row(594, 640, 12, 33, 0.95);
  row(-120, 70, 24, 74, 0.95);
}

// ------------------------------------------------------------------ single trees, gardens, plots

/** Big trees with clear ground round them, each seen from far away. */
const SINGLES: readonly Ground2[] = [[26, 101], [706, -1385], [1190, -1290], [560, -1075], [1075, -560]];

export function singleTrees(kit: Kit): void {
  const random = kit.random(26);
  for (const [x, z] of SINGLES) {
    for (let t = 0; t < 40; t++) {
      const a = random() * Math.PI * 2;
      const r = t * 0.35;
      if (kit.plant('tree_de', x + Math.cos(a) * r, z + Math.sin(a) * r, 0.84 + random() * 0.05, random, { gap: 5, sky: 1 })) break;
    }
  }
}

/** Two to four bananas beside a house of the Thái, out of the way of its front. */
export function bananas(kit: Kit, houses: readonly Ground2[]): void {
  const random = kit.random(37);
  for (const [x, z] of houses) {
    const many = 2 + Math.floor(random() * 3);
    const side = random() * Math.PI * 2;
    for (let i = 0, t = 0; i < many && t < 24; t++) {
      const a = side + (random() - 0.5) * (0.7 + t * 0.12);
      const r = 8 + random() * 5;
      if (kit.plant(random() < 0.6 ? 'banana_A' : 'banana_B', x + Math.cos(a) * r, z + Math.sin(a) * r, 0.72 + random() * 0.32, random, { gap: 1.4 })) i++;
    }
  }
}

/** Hawthorn in the gardens of the Hmông, and loose rows of it on the edge above the highest fields. */
export function hawthorns(kit: Kit, houses: readonly Ground2[]): void {
  const random = kit.random(116);
  for (const [x, z] of houses) {
    for (let i = 0, t = 0; i < 3 && t < 26; t++) {
      const a = random() * Math.PI * 2;
      const r = 8 + random() * 9;
      if (kit.plant('son_tra', x + Math.cos(a) * r, z + Math.sin(a) * r, 0.78 + random() * 0.4, random, { gap: 3 })) i++;
    }
  }
  const above: readonly (readonly Ground2[])[] = [
    [[-60, -1480], [10, -1590], [120, -1690], [240, -1765]], [[1300, -1795], [1440, -1805], [1525, -1650], [1500, -1440], [1525, -1250], [1565, -1040]],
  ];
  for (const line of above) {
    for (let i = 0; i + 1 < line.length; i++) {
      const [ax, az] = line[i];
      const [bx, bz] = line[i + 1];
      const n = Math.round(Math.hypot(bx - ax, bz - az) / 9);
      for (let k = 0; k < n; k++) {
        if (random() < 0.35) continue;
        const t = (k + random()) / n;
        kit.plant('son_tra', ax + (bx - ax) * t + (random() - 0.5) * 22, az + (bz - az) * t + (random() - 0.5) * 22, 0.85 + random() * 0.45, random, { gap: 3.5 });
      }
    }
  }
}

/** Dry plots of maize, their rows level along the slope. */
const MAIZE: readonly { at: Ground2; half: Ground2; turn: number }[] = [
  { at: [54, -1478], half: [13, 9], turn: 0.4 }, { at: [122, -1466], half: [11, 7], turn: 0.5 }, { at: [220, -1536], half: [15, 9], turn: 0.3 },
  { at: [1222, -1228], half: [14, 8], turn: -0.2 }, { at: [1262, -1300], half: [15, 8], turn: -0.3 },
  { at: [300, 150], half: [20, 13], turn: 0.2 }, { at: [560, 120], half: [18, 14], turn: 0.1 },
];

export async function maize(kit: Kit): Promise<void> {
  for (const [i, { at: [x, z], half: [a, b], turn }] of MAIZE.entries()) {
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    // Not quite a rectangle: people clear what is not too steep.
    const outline = ([[-1, -0.8], [-0.2, -1.05], [0.9, -0.9], [1.05, 0.3], [0.6, 1], [-0.7, 0.9], [-1.1, 0.2]] as const).map(([u, v]): Ground2 => [x + c * u * a - s * v * b, z + s * u * a + c * v * b]);
    await kit.field({
      outline, kind: (px, pz, random) => (random() < 0.06 || !kit.clear(px, pz, 1) ? null : 'ngo'), rows: 1.5, every: 1.25, size: [0.78, 1.08], loose: 0.35, seed: 300 + i,
    });
  }
}

/** Plumes on the fresh slips and on the noses above the road. */
export const SLIPS: readonly { at: Ground2; radius: number }[] = [{ at: [560, -1880], radius: 42 }, { at: [870, -1950], radius: 30 }, { at: [1500, -480], radius: 36 }];
