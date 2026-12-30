import { Vector3 } from 'three';
import { Fleet } from '../../world/landmarks/fleet';
import type { Kit } from '../../world/landmarks/kit';
import { WARM, type LampSpec } from '../../world/landmarks/lamps';
import { createRandom } from '../../world/road/noise';

/** Boats at sea: x, z, course in degrees (0 = north, 90 = west as for the road), and speed for those under way. */
const SEA: readonly (readonly [name: string, x: number, z: number, course: number, speed?: number])[] = [
  ['boat_blue', 760, -470, 150],
  ['boat_red', 980, -790, 200],
  ['boat_green', 690, -1010, 80],
  ['boat_blue', 1180, -1290, 30],
  ['boat_red', 520, -2300, 215],
  ['boat_blue', 640, -2700, 60, 3.4],
  ['boat_green', 330, -2850, 250],
  ['boat_blue', 1060, -2330, 170],
  ['boat_green', 20, -3230, 110],
  ['boat_red', -190, -3560, 75, 3.8],
  ['boat_blue', -470, -3390, 20],
  ['boat_blue', -720, -3880, 300],
  ['boat_red', -1130, -3700, 140],
  ['boat_blue', -1290, -4060, 40, 3.2],
  ['boat_green', -1560, -3830, 200],
  ['boat_blue', -1500, -4420, 95],
];

/** Smaller ones at anchor: in the lagoon side by side, and off the coves. */
const COAST: readonly (readonly [name: string, x: number, z: number, course: number])[] = [
  ['coaster_a', 150, -2400, 40], ['coaster_b', 172, -2440, 55], ['coaster_a', 430, -590, 120], ['coaster_b', 405, -1100, 60],
  ['coaster_a', -205, -2965, 20], ['coaster_b', -800, -3262, 340], ['coaster_a', -1640, -3560, 10], ['coaster_b', -1690, -3620, 300],
];

/** Beaches where baskets and black boats lie: centre and how many of each. */
const BEACHES: readonly (readonly [x: number, z: number, radius: number, baskets: number, boats: number])[] = [
  [322, -560, 46, 3, 1], [301, -1084, 40, 2, 0], [58, -2386, 60, 4, 2], [-262, -2902, 50, 3, 1], [-855, -3182, 60, 4, 1],
  [-1890, -3596, 50, 5, 2], [-2030, -3722, 60, 5, 2], [-2180, -3890, 70, 4, 2], [-2330, -4110, 70, 3, 1],
];

/** Lamps for catching squid on both sides of the big boats, a lantern on the small ones. */
const SQUID: readonly LampSpec[] = [-1.35, 1.35].map((x) => [x, 3.6, 0, [0.8, 1, 0.86], 2.4]);
const LANTERN: readonly LampSpec[] = [[0, 2, 0, WARM, 0.8]];

/** Fishing boats at sea and in the lagoon, three of them under way, and what lies on the beaches. */
export function placeBoats(kit: Kit): void {
  const { site, far } = kit;
  const random = createRandom(905);
  const fleet = new Fleet(kit, random);
  const anchored: [boat: number, large: boolean][] = [];
  const float = (name: string, x: number, z: number, course: number, roll: number, heave: number, speed = 0): void => {
    const boat = fleet.float(name, x, z, course, { roll, heave, speed });
    if (boat >= 0 && !speed) anchored.push([boat, name.startsWith('boat_')]);
  };
  for (const [name, x, z, course, speed] of SEA) {
    float(name, x, z, course, 0.055, 0.16, speed);
    if (!speed && random() < 0.6) float(random() < 0.7 ? 'basket_a' : 'basket_b', x + 5 + random() * 3, z + (random() - 0.5) * 9, random() * 360, 0.09, 0.12);
  }
  for (const [name, x, z, course] of COAST) float(name, x, z, course, 0.06, 0.09);
  // The raft in the lee of the bar: blue boats side by side, bows to the shore.
  for (const [x0, z0, n, course] of [[-1905, -3440, 9, 205], [-1990, -3496, 8, 212], [-2215, -3650, 6, 220]] as const) {
    for (let i = 0; i < n; i++) {
      const a = (course - 90) * (Math.PI / 180);
      const u = i * 2.75 + (random() - 0.5) * 0.4;
      const v = (random() - 0.5) * 2.2;
      float(random() < 0.62 ? 'coaster_a' : 'coaster_b', x0 - Math.sin(a) * u + Math.cos(a) * v, z0 - Math.cos(a) * u - Math.sin(a) * v, course + (random() - 0.5) * 9, 0.02, 0.03);
    }
  }
  for (const [x, z, radius, baskets, boats] of BEACHES) {
    const spots: Vector3[] = [];
    for (let k = 0; k < 400 && spots.length < baskets + boats; k++) {
      const px = x + (random() - 0.5) * 2 * radius;
      const pz = z + (random() - 0.5) * 2 * radius;
      const y = site.land(px, pz, -1);
      if (y < 0.7 || y > 2.3 || spots.some((s) => Math.hypot(s.x - px, s.z - pz) < 3.4)) continue;
      spots.push(new Vector3(px, y, pz));
    }
    spots.forEach((s, i) => {
      const boat = i < boats;
      const name = boat ? (random() < 0.5 ? 'beachboat_a' : 'beachboat_b') : ['basket_a', 'basket_a', 'basket_b', 'basket_c'][Math.floor(random() * 4)];
      // They lie as the sand slopes.
      far.place(name, site.onSlope(s.x, s.y + (boat ? 0.2 : 0.14), s.z, random() * 6.28), { fade: 2.4 });
    });
  }
  // The big boats work at night with their lamps on.
  for (const [boat, large] of anchored) if (large || boat % 5 === 0) fleet.light(boat, large ? SQUID : LANTERN);
  fleet.launch();
}
