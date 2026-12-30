import type { RockKit, RockPlan } from '../../world/plans/rocks';
import { BLOCKY_CUTS, ROUNDED_BLOCKS } from '../../world/rocks/models';
import { COURSES } from './courses';

/**
 * Rhyolite: light grey with rust, in blocks, red-brown soil over its edge. It shows in the two cuts above the bowl and
 * nowhere else. In the brooks lie rounded pale stones, and five of them were left standing in the fields.
 */

const SMALL = ['boulder_a', 'boulder_b'];
const MIDDLE = ['boulder_c', 'boulder_d'];

/** Stones along a brook: one every `each` metres of it, in the bed, at its edges and on the banks. */
function bed(kit: RockKit, name: keyof typeof COURSES, each: number, size: number, from = 0): void {
  const line = COURSES[name];
  let next = each * kit.random();
  for (let i = 1; i < line.length; i++) {
    const [ax, az, w] = line[i - 1];
    const [bx, bz] = line[i];
    const long = Math.hypot(bx - ax, bz - az);
    for (; next < long; next += each * (0.35 + 1.3 * kit.random())) {
      const t = next / long;
      // Most of them at the edge of the water, where a flood drops them.
      const o = (kit.random() < 0.5 ? -1 : 1) * (w / 2) * (0.35 + 1.1 * kit.random());
      const x = ax + (bx - ax) * t - ((bz - az) / long) * o;
      const z = az + (bz - az) * t + ((bx - ax) / long) * o;
      if (z < from) continue;
      const big = kit.random() < 0.3;
      const names = big ? MIDDLE : SMALL;
      kit.lay(names[Math.floor(kit.random() * names.length)], x, z, { scale: size * (big ? 0.5 + 0.35 * kit.random() : 0.55 + 0.7 * kit.random()), sink: 0.3 + 0.15 * kit.random() });
    }
    next -= long;
  }
}

export const rocks: RockPlan = {
  look: {
    surface: 'granite',
    // The set is a dark granite; the stone here is light, a little rosy.
    tint: [[1.5, 1.52, 1.56], [2.4, 2.4, 2.4]],
    rust: { tint: [1.14, 0.84, 0.64], amount: 0.45 },
    streaks: 0.35,
    soil: { colour: [0.2, 0.105, 0.058], amount: 0.9 },
  },
  cuts: BLOCKY_CUTS,
  loose: {
    models: ROUNDED_BLOCKS,
    slopes: null,
    compose(kit) {
      for (const [x, z, scale] of [[330, -1290, 0.95], [505, -1330, 0.8], [585, -1180, 1], [745, -1300, 0.75], [800, -1210, 0.9]]) kit.lay('boulder_d', x, z, { scale, sink: 0.35 });
      // The step in the bed of khe Giữa, seen over the wall at s 1975.
      for (const [name, x, z, scale, yaw] of [
        ['slab_a', 518.4, -1584.5, 0.55, 0.2], ['slab_b', 526, -1585, 0.5, -0.3], ['boulder_c', 517.5, -1580, 0.8, 1], ['boulder_d', 526.6, -1579.6, 0.85, 2.2],
        ['boulder_b', 520, -1575.4, 1, 0.4], ['boulder_a', 524.4, -1574.6, 1.1, 3],
      ] as const) kit.lay(name, x, z, { scale, yaw, sink: 0.3 });
      bed(kit, 'suoi_tay', 4, 1);
      bed(kit, 'suoi_lim', 3, 1.05, -1900);
      bed(kit, 'khe_giua', 9, 0.7);
      for (const name of ['khe_nho', 'khe_2', 'khe_dong_1', 'khe_dong_2', 'khe_dong_3'] as const) bed(kit, name, 14, 0.65);
    },
  },
};
