import type { FloraKit, Ground2, KeepClear, Stretch } from '../../world/plans/flora';
import { lineDistance } from '../../world/shaders/foliageField';
import type { Plant } from './flora';

/** Gaps in the first forest where the low sun reaches the road. */
export const SUN_GAPS: readonly Stretch[] = [
  ...([[-96, -84], [-22, -8], [60, 76], [148, 164], [236, 250], [320, 338], [408, 422]] as const).map(([from, to]): Stretch => ({ side: 'right', from, to })),
  ...([[112, 122], [280, 292], [372, 380]] as const).map(([from, to]): Stretch => ({ side: 'left', from, to })),
];

/** The fort on the saddle. */
const FORT = { x: -236.5, z: -1386 };

/** From the gate of the fort down to the court beside the road. */
const FORT_PATH: readonly Ground2[] = [
  [-236.5, -1373.4], [-236.8, -1362], [-239, -1357.4], [-244, -1354.6], [-252, -1354], [-259, -1356], [-264.5, -1360], [-267.8, -1366], [-269.5, -1373], [-270, -1380],
];

/** Pylons of the high-voltage line. */
const PYLONS: readonly Ground2[] = [
  [-455, 40], [-470, -270], [-520, -590], [-500, -900], [-452, -1210], [-520, -1480], [-640, -1770], [-760, -2060], [-880, -2360], [-1130, -2590],
];

/** Everything the plants go round. The numbers belong to the buildings and signs in landmarks. */
export const KEEP_CLEAR: readonly KeepClear[] = [
  { shape: 'box', ...FORT, halfX: 17, halfZ: 13 },
  { shape: 'where', covers: (x, z, margin) => x > -276 && x < -230 && z > -1384 && z < -1350 && lineDistance(FORT_PATH, x, z) < 2.6 + margin * 0.6 },
  { shape: 'verge', side: 'right', from: 1901, to: 1948, near: 0.3, far: 12.5 },
  // The stall above the wall.
  { shape: 'verge', side: 'left', from: 1711, to: 1756, far: 10 },
  // Railway: the mouths of both tunnels and the viaduct between them.
  { shape: 'disc', x: 60, z: -2060, radius: 15 }, { shape: 'disc', x: -205, z: -2250, radius: 15 },
  { shape: 'span', points: [[35, -2075], [-75, -2140], [-180, -2225]], trees: 9, half: 26, y: 126 },
  ...PYLONS.map(([x, z]): KeepClear => ({ shape: 'box', x, z, halfX: 4, halfZ: 4 })),
  // Curve boards.
  ...([
    ['left', 524, 640, 16.5], ['right', 702, 822, 15], ['left', 872, 988, 11.5], ['right', 1036, 1136, 14], ['left', 1202, 1282, 13], ['right', 1326, 1462, 8.5], ['left', 1570, 1702, 9.4],
    ['right', 2030, 2150, 20], ['left', 2216, 2336, 17], ['right', 2400, 2536, 17], ['right', 3192, 3372, 18],
  ] as const).map(([side, from, to, step]): KeepClear => ({ shape: 'sign', side, from, to, step })),
  // Traffic signs, mirrors and kilometre stones.
  ...[408, 500, 596, 648, 739.5, 768, 1206, 1389.8, 1476, 1500, 1744, 1772, 2128, 2334, 2500, 3074, 3134, 3272, 3500].map((from): KeepClear => ({ shape: 'sign', side: 'right', from })),
  ...[936, 1640, 2276].map((from): KeepClear => ({ shape: 'sign', side: 'left', from })),
];

/** Columns of casuarina near the summit and at the lower bends, and a loose half ring behind the gate of the fort. */
export function casuarinas(kit: FloraKit<Plant>): void {
  const random = kit.random(4242);
  const row = (side: 'left' | 'right', from: number, to: number, step: number, off: readonly [number, number], size: readonly [number, number]): void => {
    for (let s = from; s < to; s += step * (0.7 + random() * 0.6)) {
      kit.tree('tree_phi', s, side, kit.start(s, side) + off[0] + random() * (off[1] - off[0]), size[0] + random() * (size[1] - size[0]), random, { turn: random() * 6.28, lean: -0.02 + random() * 0.05, gap: 2.8 });
    }
  };
  row('right', 1712, 1786, 5.5, [0.6, 5], [0.78, 1.02]);
  row('left', 1764, 1792, 5, [1, 6], [0.8, 1.05]);
  row('left', 1900, 1962, 9, [1.5, 7], [0.66, 0.9]);
  row('left', 3190, 3330, 15, [1.5, 7], [0.7, 0.95]);
  row('left', 2706, 2790, 17, [2, 7], [0.65, 0.85]);
  for (let i = 0; i < 26; i++) {
    const a = -2.2 + (i / 25) * 3.6 + (random() - 0.5) * 0.1;
    const r = 21 + random() * 13;
    const x = FORT.x + Math.cos(a) * r * 1.2;
    const z = FORT.z - Math.sin(a) * r;
    const y = kit.terrain.heightAt(x, z);
    const away = Math.abs(kit.road(x, z).d);
    if (away < 13 || !kit.clear(x, z, 2) || kit.taken(x, z, 3)) continue;
    const size = 0.66 + random() * 0.34;
    if (kit.room(x, y, z, 1.5) < 14 * size) continue;
    kit.take(x, z);
    kit.put('tree_phi', x, y - 0.1, z, size, random() * 6.28, random, { off: away - 7 });
  }
}

/** Lăng Cô: casuarinas behind the beach, coconut palms and gardens around the village. Seen from a kilometre and more. */
export function sandbar(kit: FloraKit<Plant>): void {
  const sea: readonly Ground2[] = [[-1700, -3460], [-1950, -3640], [-2250, -3980], [-2520, -4500], [-2680, -5200], [-2740, -6200]];
  const random = kit.random(3131);
  let run = 0;
  for (let i = 0; i < sea.length - 1; i++) {
    const [ax, az] = sea[i];
    const [bx, bz] = sea[i + 1];
    const l = Math.hypot(bx - ax, bz - az);
    // Inland is to the right of the way south to north along the beach.
    const nx = (bz - az) / l;
    const nz = -(bx - ax) / l;
    const count = Math.round(l * (i < 3 ? 1.5 : 0.7));
    for (let q = 0; q < count; q++) {
      const t = random();
      const r = random();
      const village = run + t * l < 1500;
      const back = r < 0.42 ? 45 + random() * 45 : 70 + random() * 330;
      const x = ax + (bx - ax) * t + nx * back;
      const z = az + (bz - az) * t + nz * back;
      const y = kit.terrain.heightAt(x, z);
      if (y < 1.4 || y > 24) continue;
      const kind: Plant = r < 0.42 ? 'tree_phi' : r < (village ? 0.82 : 0.58) ? 'palm_dua' : r < 0.9 ? 'tree_soi' : 'tree_deo';
      kit.put(kind, x, y - 0.1, z, 0.75 + random() * 0.5, random() * 6.28, random, { off: 900, colour: kit.hue(random, 0) });
    }
    run += l;
  }
}
