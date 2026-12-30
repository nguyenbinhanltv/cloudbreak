import { Vector3 } from 'three';
import type { Kit } from '../../world/landmarks/kit';
import type { Ground2 } from '../../world/plans/flora';
import { EARTH, facing, FIELD, FLAGS, local, seenGround, stair, terrace, yardAt, type Yard } from './ground';

/** Bản Mông above Bến Mây: five houses on two shelves of the slope, two more right above the road, their yards, and the path that joins them. */

/** Thing in a yard: model, metres along the front (towards the left hand of who looks out) and to the front, turn, size. */
type Prop = readonly [model: string, a: number, b: number, turn?: number, scale?: number];

interface Home {
  model: string;
  x: number;
  z: number;
  y: number;
  /** Size compared with the model: length, height, depth. */
  scale: readonly [number, number, number];
  /** Compass bearing of the front. The document says 59; neighbours never build quite alike. */
  bearing: number;
  yard: readonly [halfW: number, halfD: number];
  /** The house stands back in its yard by this much. */
  back: number;
  props: readonly Prop[];
  /** Fences: from, to in yard coordinates. */
  fences?: readonly (readonly [Ground2, Ground2])[];
}

const Q = Math.PI / 2;

export const HOMES: readonly Home[] = [
  {
    model: 'mong_a', x: 487, z: 49, y: 227.3, scale: [1, 1, 1], bearing: 57, yard: [7.6, 6.2], back: 1.9,
    props: [['maize_rack', 5.6, 3.4, 0.4], ['firewood', -6.3, -0.6, Q], ['motorbike_b', 2.6, 2.7, 0.8], ['clothesline', 3.6, 5, 0.05], ['veg_bed', -4.7, 4.9], ['veg_bed', -4.5, 3.4, 0.03]],
    fences: [[[-7.4, 5.9], [-1.4, 5.9]], [[1.6, 5.9], [7.4, 5.9]], [[7.4, 5.9], [7.4, 0.2]]],
  },
  {
    model: 'mong_b', x: 483, z: 80, y: 233.2, scale: [1, 1, 1], bearing: 62, yard: [7.4, 5.8], back: 1.6,
    props: [['firewood', 6.4, 1.4, -Q], ['haystack_b', -6, 3.8, 0, 0.72], ['maize_rack', 2.6, 4.2, -0.3]],
    fences: [[[-7.2, 5.5], [1.2, 5.5]], [[3.8, 5.5], [7.2, 5.5]]],
  },
  {
    model: 'mong_a', x: 511, z: 89, y: 228.2, scale: [1.09, 1.03, 1.08], bearing: 59, yard: [8, 6.4], back: 1.9,
    props: [['firewood', 6.9, -1.4, -Q], ['coop', -6.4, 3.9, 0.5], ['maize_rack', -3.4, 3.6, 0.2], ['motorbike_e', 1.4, 3.3, 2.4], ['veg_bed', 5.2, 5.2], ['veg_bed', 5.1, 3.8, -0.04]],
    fences: [[[-7.8, 6.1], [-4.6, 6.1]], [[-1.8, 6.1], [7.8, 6.1]], [[-7.8, 6.1], [-7.8, 0]]],
  },
  {
    model: 'mong_b', x: 510, z: 120, y: 233.6, scale: [0.9, 0.98, 0.92], bearing: 54, yard: [6.8, 5.4], back: 1.5,
    props: [['firewood', -5.6, 0.4, Q], ['clothesline', 2.4, 3.8, 0.1]],
    fences: [[[-6.6, 5.1], [6.6, 5.1]]],
  },
  {
    model: 'mong_c', x: 535, z: 130, y: 229.4, scale: [1, 1, 1], bearing: 61, yard: [6, 5.2], back: 1.3,
    props: [['haystack_a', 4.6, 3.1, 0, 0.66], ['firewood', -4.9, -0.8, Q], ['veg_bed', -3.2, 3.9]],
    fences: [[[-5.8, 4.9], [0.4, 4.9]], [[3, 4.9], [5.8, 4.9]]],
  },
  // Beside the road, where the driver passes them: the first and the last house of the hamlet.
  {
    model: 'mong_a', x: 486, z: 26, y: 224.3, scale: [1.04, 1.08, 1], bearing: 47, yard: [7.4, 5.6], back: 1.3,
    props: [['maize_rack', 5.4, 3.6, 0.3], ['maize_rack', -5.2, 3.4, -0.4], ['firewood', 6.5, -0.8, -Q], ['clothesline', 1.2, 4.7, 0.05], ['motorbike_a', -2, 2.9, 1.1]],
    fences: [[[-7.2, 5.3], [-1, 5.3]], [[2.4, 5.3], [7.2, 5.3]]],
  },
  {
    model: 'mong_b', x: 558, z: 142, y: 226.4, scale: [1, 1.06, 1], bearing: 47, yard: [6.6, 5.2], back: 1.2,
    props: [['maize_rack', 4.4, 3.3, 0.2], ['haystack_a', -5, 3.2, 0, 0.66], ['clothesline', -0.6, 4.4, 0.05]],
    fences: [[[-6.4, 4.9], [-0.8, 4.9]], [[2.4, 4.9], [6.4, 4.9]]],
  },
];

/** From the road to the yards. The lower shelf is reached first, two stairs climb on to the upper one. */
export const PATHS: readonly (readonly Ground2[])[] = [
  [[518.5, 61], [511, 62.5], [505, 66], [500.5, 63.5], [496.6, 58]],
  [[505, 66], [508.5, 73.5], [512.5, 80.6], [517, 83.6]],
  [[500.5, 63.5], [493, 68.5], [489.8, 74.8]],
  [[527, 96], [530, 106], [534, 116], [538.8, 124.6]],
  [[523, 104], [516.5, 109], [514.5, 114.6]],
];

/** Places of the smoke in the coordinates of the houses come with the models: only three hearths burn. */
export const HEARTHS = [0, 1, 5] as const;

export function placeHamlet(kit: Kit): Yard[] {
  const { site, near, library } = kit;
  const yards: Yard[] = [];
  const roofs: Vector3[] = [];
  const size = new Vector3();
  const base = kit.shape();
  for (const home of HOMES) {
    const [halfW, halfD] = home.yard;
    const yard = yardAt(site, home.x, home.z, halfW, halfD, facing(home.bearing), home.y);
    yards.push(yard);
    const [hx, hz] = local(yard, 0, -home.back);
    roofs.push(new Vector3(hx, yard.y + 5, hz));
    terrace(base, site, yard, { top: EARTH, wall: { ...FIELD, moss: 0.24 }, rim: 0.03, open: [-1.6, 1.6] });
  }
  const area = kit.area(roofs);
  HOMES.forEach((home, i) => {
    const yard = yards[i];
    const at = (a: number, b: number): [number, number, number] => {
      const [x, z] = local(yard, a, b);
      return [x, yard.y, z];
    };
    near.place(home.model, site.free(...at(0, -home.back), yard.turn, size.set(...home.scale).clone()), { area, detail: 0.9, fade: 2 });
    for (const [model, a, b, turn = 0, scale = 1] of home.props) near.place(model, site.free(...at(a, b), yard.turn + turn, scale), { area });
    for (const [from, to] of home.fences ?? []) {
      const long = Math.hypot(to[0] - from[0], to[1] - from[1]);
      const n = Math.max(1, Math.round(long / 3));
      const angle = Math.atan2(-(to[1] - from[1]), to[0] - from[0]);
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) / n;
        const [x, y, z] = at(from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t);
        near.place('fence_split', site.free(x, y - 0.05, z, yard.turn + angle, new Vector3(long / n / 3, 0.94 + 0.1 * Math.sin(k * 2.3 + i), 1)), { area });
      }
    }
  });

  // Water runs from the slope to the trough beside the third house.
  if (library.has('flume')) {
    const [x, z] = local(yards[2], 6.8, -5.4);
    near.place('flume', site.free(x, yards[2].y + 0.1, z, yards[2].turn + Q), { area });
  }
  kit.raise('hamlet:yards', base, { area });

  const steps = kit.shape();
  const ground = seenGround(site);
  for (const line of PATHS) stair(steps, site, line, { width: 1, ground, side: { ...EARTH, moss: 0.5 }, tread: { ...FLAGS, moss: 0.2 } });
  kit.raise('hamlet:paths', steps, { area });
  return yards;
}
