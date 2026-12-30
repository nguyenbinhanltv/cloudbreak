import { Color, Matrix4, Quaternion, Vector3 } from 'three';
import type { Area, Batch } from '../../world/landmarks/batch';
import { Fleet } from '../../world/landmarks/fleet';
import type { Kit, Mover } from '../../world/landmarks/kit';
import { createRandom } from '../../world/road/noise';
import type { WorldView } from '../../world/types';
import { BEHIND, PIER } from './layout';

const UP = new Vector3(0, 1, 0);
const X = new Vector3(1, 0, 0);
const Z = new Vector3(0, 0, 1);
const RAD = Math.PI / 180;

interface Moored {
  handle: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  size: number;
  roll: number;
  heave: number;
  /** Radians the bow swings to each side of its anchor line. */
  swing: number;
  phase: number;
}

/** Everything at anchor. In the shelter of the heads the swell only breathes: hulls nod, coracles bob, rafts hardly stir. */
class Moorings implements Mover {
  private readonly things: Moored[] = [];
  private readonly batch: Batch;
  private turn = 0;
  private readonly p = new Vector3();
  private readonly q = new Quaternion();
  private readonly tilt = new Quaternion();
  private readonly size = new Vector3();
  private readonly m = new Matrix4();

  constructor(
    private readonly kit: Kit,
    private readonly random: () => number,
  ) {
    this.batch = kit.moving('vinhhy-moored');
  }

  /** `course` in degrees: 0 = bow to the north, 90 = west. */
  moor(model: string, x: number, z: number, course: number, o: { area?: Area; roll?: number; heave?: number; swing?: number; y?: number; detail?: number; fade?: number; tint?: Color; size?: number } = {}): void {
    const { site } = this.kit;
    if (site.landed && site.terrain.heightAt(x, z) > -0.55) return;
    const yaw = course * RAD;
    const y = o.y ?? 0;
    const size = o.size ?? 1;
    const handle = this.batch.place(model, this.m.compose(this.p.set(x, y, z), this.q.setFromAxisAngle(UP, yaw), this.size.setScalar(size)), { area: o.area, detail: o.detail ?? 0.45, fade: o.fade ?? 1.6, tint: o.tint });
    if (handle < 0) return;
    this.things.push({ handle, x, y, z, yaw, size, roll: o.roll ?? 0.028, heave: o.heave ?? 0.05, swing: o.swing ?? 0.05, phase: this.random() * 6.28 });
  }

  update(_dt: number, { time, camera }: WorldView): void {
    // Near ones move in every picture, the rest in turns: nobody sees a hull nod at half a kilometre.
    this.turn = (this.turn + 1) % 12;
    const { x: ex, z: ez } = camera.position;
    for (let i = 0; i < this.things.length; i++) {
      const b = this.things[i];
      const far = (b.x - ex) ** 2 + (b.z - ez) ** 2;
      if (far > 260 * 260 && (i + this.turn) % (far > 700 * 700 ? 12 : 4)) continue;
      const w = time * 0.9 + b.phase;
      this.p.set(b.x, b.y + b.heave * Math.sin(w * 0.86), b.z);
      this.q.setFromAxisAngle(UP, b.yaw + b.swing * Math.sin(w * 0.17 + 1));
      this.q.multiply(this.tilt.setFromAxisAngle(Z, b.roll * (Math.sin(w) + 0.4 * Math.sin(w * 1.71 + 1))));
      this.q.multiply(this.tilt.setFromAxisAngle(X, b.roll * 0.4 * Math.sin(w * 0.73 + 2)));
      this.batch.move(b.handle, this.m.compose(this.p, this.q, this.size.setScalar(b.size)));
    }
  }
}

/** Hulls fade each in its own way. */
const worn = (random: () => number): Color => {
  const light = 1.34 + 0.32 * random();
  const warm = (random() - 0.5) * 0.08;
  return new Color(light * (1 + warm), light, light * (1 - warm));
};

/** Everything afloat between the heads: boats and coracles before the quay, fish farms, the restaurant on its raft, two boats under way. */
export function placeBay(kit: Kit): void {
  const random = createRandom(3301);
  const moorings = new Moorings(kit, random);
  anchor(kit, moorings, random);
  for (const farm of FARMS) placeFarm(kit, moorings, farm);
  placeBeacons(kit);
  sail(kit);
  kit.animate(moorings);
}

function anchor(kit: Kit, moorings: Moorings, random: () => number): void {
  const { path } = kit;
  const p = new Vector3();
  const spread = (a: number, b: number): number => a + random() * (b - a);
  const half = (from: number, to: number): Area => {
    const points = [from, (from + to) / 2, to].map((s) => {
      path.toWorld(s, -66, p);
      return p.clone().setY(3.5);
    });
    return kit.area(points, BEHIND);
  };
  const west = half(4330, 4540);
  const east = half(4590, 4800);
  // Two loose rows, bows to the open water. The largest lie where it is deepest.
  const big = ['fisher_a', 'fisher_b', 'fisher_c', 'fisher_a', 'fisher_d', 'fisher_b', 'fisher_c'];
  let n = 0;
  for (const [from, to, d, count, area] of [[4332, 4538, -55, 6, west], [4344, 4534, -80, 7, west], [4592, 4800, -55, 6, east], [4600, 4806, -80, 7, east]] as const) {
    for (let i = 0; i < count; i++) {
      path.toWorld(from + ((to - from) * (i + 0.5)) / count + spread(-7, 7), d + spread(-6.5, 6.5), p);
      moorings.moor(big[n % 7], p.x, p.z, -45 + spread(-17, 17), { area, tint: worn(random), detail: 0.45 });
      // Every second boat has its coracle on a line astern, a little to one side.
      const c = -45 * RAD;
      if (n % 2) moorings.moor(['coracle_a', 'coracle_b', 'coracle_c'][n % 3], p.x + Math.sin(c) * -9.5 + spread(-1.5, 1.5) - 0.5, p.z + Math.cos(c) * 9.5 + spread(-1.5, 1.5), random() * 360, { area, roll: 0.05, heave: 0.06, swing: 0.3, tint: worn(random) });
      n++;
    }
  }
  // Coracles between them and at the quay wall; two men are on their way out.
  for (let i = 0; i < 18; i++) {
    const s = i < 9 ? spread(4326, 4545) : spread(4585, 4812);
    path.toWorld(s, -spread(33, 92), p);
    moorings.moor(['coracle_a', 'coracle_c', 'coracle_b'][i % 3], p.x, p.z, random() * 360, { area: i < 9 ? west : east, roll: 0.055, heave: 0.06, swing: 0.4, tint: worn(random) });
  }
  for (const [s, d, course] of [[4374, -41, 20], [4526, -96, -70], [4668, -44, -10], [4098, -60, 40]] as const) {
    path.toWorld(s, d, p);
    moorings.moor('sculler', p.x, p.z, course, { area: s < 4560 ? west : east, roll: 0.05, heave: 0.05, swing: 0.2 });
  }
  // Two tour boats on each side of the pier, bows to the land.
  const [ax, az] = PIER.from;
  const [bx, bz] = PIER.to;
  const l = Math.hypot(bx - ax, bz - az);
  const [dx, dz] = [(bx - ax) / l, (bz - az) / l];
  const out = Math.atan2(-dx, -dz) / RAD;
  const pier = kit.area([new Vector3((ax + bx) / 2, 3.5, (az + bz) / 2)], BEHIND);
  for (const [t, side] of [[31, -1], [47, -1], [38, 1], [55, 1]] as const) {
    moorings.moor('tour', ax + dx * t - dz * side * 4.15, az + dz * t + dx * side * 4.15, out + (side > 0 ? 180 : 0), { area: pier, roll: 0.02, heave: 0.05, swing: 0.012, detail: 0.6 });
  }

  // The mouth of the brook: eight coracles in the shallows, where the harbour begins.
  const mouth = kit.area([new Vector3(-48, 2.5, 3036), new Vector3(-20, 2.5, 3070)], BEHIND);
  for (const [i, [x, z]] of ([[-45, 3027], [-42.5, 3031], [-40, 3046], [-33, 3052], [-36, 3022], [-27, 3063], [-24, 3040], [-15, 3078]] as const).entries()) {
    moorings.moor(['coracle_a', 'coracle_b', 'coracle_c'][i % 3], x, z, random() * 360, { area: mouth, roll: 0.04, heave: 0.04, swing: 0.5, tint: worn(random) });
  }
  for (const [x, z, model] of [[2, 3022, 'fisher_d'], [22, 3098, 'fisher_c'], [-8, 2966, 'fisher_c']] as const) moorings.moor(model, x, z, -50 + spread(-20, 20), { area: mouth, tint: worn(random), detail: 0.45 });
  // Halfway round the bay, below the wide bend.
  const below = kit.area([new Vector3(30, 3, 2700), new Vector3(60, 3, 2620)], BEHIND);
  for (const [x, z, model] of [[14, 2688, 'fisher_a'], [36, 2742, 'fisher_d'], [66, 2634, 'fisher_b'], [96, 2706, 'fisher_c'], [128, 2596, 'fisher_a']] as const) moorings.moor(model, x, z, -60 + spread(-25, 25), { area: below, tint: worn(random), detail: 0.45 });

  // The large boats that stay out for weeks: twenty metres, at anchor where the driver sees them over the blocks, six when the bay
  // appears and five from the wide bend round its head.
  for (const [x, z, model, size, course] of [
    [452, 2498, 'fisher_b', 1.75, -78], [508, 2584, 'fisher_a', 1.8, -44], [424, 2590, 'fisher_c', 1.7, -96], [560, 2668, 'fisher_b', 1.8, -60], [372, 2726, 'fisher_a', 1.65, -70], [566, 2742, 'fisher_c', 1.75, -30],
    [18, 2842, 'fisher_a', 1.7, -118], [118, 2890, 'fisher_b', 1.75, -88], [0, 2730, 'fisher_c', 1.55, -60], [236, 2946, 'fisher_a', 1.8, -132], [40, 2944, 'fisher_b', 1.5, -104],
  ] as const) {
    moorings.moor(model, x, z, course, { area: kit.area([new Vector3(x, 6, z)], BEHIND), tint: worn(random), size, detail: 0.8, fade: 2.4, roll: 0.018, heave: 0.05, swing: 0.03 });
  }

  // Out on the open water below the point where the bay appears.
  const open = kit.area([new Vector3(300, 3, 2480), new Vector3(500, 3, 2560), new Vector3(640, 3, 2740)], BEHIND);
  const far: readonly (readonly [number, number])[] = [[372, 2462], [398, 2494], [252, 2478], [520, 2516], [548, 2552], [236, 2628], [352, 2662], [508, 2686], [672, 2716], [706, 2868], [684, 2902], [260, 2884], [770, 2650]];
  for (const [i, [x, z]] of far.entries()) {
    moorings.moor(big[(i * 3 + 1) % 7], x, z, -52 + spread(-26, 26), { area: open, tint: worn(random), detail: 0.4 });
    if (i % 3 === 0) moorings.moor('coracle_b', x + spread(6, 11), z + spread(-9, 9), random() * 360, { area: open, roll: 0.05, heave: 0.05, swing: 0.5, tint: worn(random) });
  }

  // Restaurant on its raft, two boats made fast to it.
  const raft = kit.area([new Vector3(60, 5, 3060)], BEHIND);
  moorings.moor('raft_restaurant', 60, 3060, -132, { area: raft, roll: 0.003, heave: 0.02, swing: 0.004, detail: 0.7 });
  moorings.moor('tour', 68.6, 3071, -132, { area: raft, roll: 0.02, swing: 0.01, detail: 0.6 });
  moorings.moor('fisher_d', 52.6, 3047, 48, { area: raft, roll: 0.02, swing: 0.01, detail: 0.5 });

  // Three boats that seem to hang in the air over the sand of the white cove.
  const cove = kit.areaAt(1500);
  for (const [x, z, model] of [[40, 1322, 'fisher_b'], [74, 1330, 'fisher_d'], [112, 1312, 'fisher_a']] as const) moorings.moor(model, x, z, -78 + spread(-14, 14), { area: cove, heave: 0.07, roll: 0.04, detail: 0.6 });
}

interface Farm {
  x: number;
  z: number;
  turn: number;
  /** Modules of 12.6 x 8.4 m: along the raft, across it, c = the small one of 8.4 m. */
  modules: readonly (readonly [u: number, v: number, kind: 'a' | 'b' | 'c'])[];
  huts: readonly (readonly [u: number, v: number, turn: number])[];
}

/** Long rafts of frames with their huts, in groups with a channel between them. */
const FARMS: readonly Farm[] = [
  { x: 300, z: 2760, turn: 20, modules: [[0, 0, 'a'], [12.8, 0, 'b'], [25.6, 0.3, 'a'], [2, 13, 'b'], [14.8, 13, 'a'], [27.8, 13.2, 'c']], huts: [[-9.2, 0.6, 90], [-7.4, 12.6, 90], [35, 0, -90], [35.2, 13.4, -90], [15, 21, 0]] },
  {
    x: 420, z: 2880, turn: 20,
    modules: [[0, 0, 'b'], [12.8, 0, 'a'], [25.6, 0, 'b'], [38.6, 0.4, 'a'], [-2, 13.4, 'a'], [10.8, 13.4, 'b'], [23.8, 13, 'c'], [6, -15.4, 'a'], [18.8, -15.4, 'b']],
    huts: [[-9.2, 0, 90], [-11.4, 13.8, 90], [48, 0.2, -90], [31, 13.4, -90], [-3.3, -15, 90], [28.2, -15.6, -90], [12, 6.9, 0]],
  },
  { x: 330, z: 3060, turn: 24, modules: [[0, 0, 'a'], [12.8, 0, 'b'], [2.4, 13, 'b'], [15.4, 13, 'c'], [26, 1, 'a']], huts: [[-9.2, 0.4, 90], [35.3, 0.8, -90], [-7, 13.2, 90], [23, 13, -90]] },
  { x: 600, z: 3200, turn: 16, modules: [[0, 0, 'a'], [12.8, 0, 'a'], [25.6, 0, 'b'], [0.5, 13.2, 'b'], [13.4, 13.2, 'a'], [26, 13.6, 'c'], [6, -14.6, 'b']], huts: [[-9.2, 0, 90], [35, 0.4, -90], [-8.8, 13.6, 90], [33.4, 13.8, -90], [15.4, -14.4, -90], [-3.4, -14.8, 90]] },
  // Smaller ones that fill the water below the point where the bay opens.
  { x: 452, z: 2616, turn: 28, modules: [[0, 0, 'b'], [12.8, 0, 'a'], [3, 13.2, 'c']], huts: [[-9.2, 0.3, 90], [22, 0.2, -90]] },
  { x: 300, z: 2560, turn: 12, modules: [[0, 0, 'a'], [12.8, 0.2, 'b'], [25.4, 0, 'c']], huts: [[-9.3, 0, 90], [32.6, 0.3, -90]] },
  { x: 592, z: 2838, turn: 34, modules: [[0, 0, 'a'], [12.8, 0, 'b'], [1, 13.4, 'a'], [13.8, 13.4, 'b']], huts: [[-9.2, 0, 90], [22.4, 0, -90], [22.8, 13.6, -90]] },
  { x: 196, z: 2716, turn: 8, modules: [[0, 0, 'b'], [12.8, 0, 'c']], huts: [[-9.2, 0, 90]] },
  { x: 770, z: 3010, turn: 22, modules: [[0, 0, 'a'], [12.8, 0, 'b'], [25.6, 0, 'a'], [6, 13.4, 'b']], huts: [[-9.2, 0, 90], [35, 0, -90], [15.6, 13.4, -90]] },
];

function placeFarm(kit: Kit, moorings: Moorings, farm: Farm): void {
  const { site, far } = kit;
  const random = createRandom(Math.round(farm.x * 7 + farm.z));
  const a = farm.turn * RAD;
  const area = kit.area([new Vector3(farm.x, 3.5, farm.z), new Vector3(farm.x + Math.cos(a) * 30, 3.5, farm.z - Math.sin(a) * 30)], BEHIND);
  const at = (u: number, v: number): readonly [number, number] => [farm.x + Math.cos(a) * u + Math.sin(a) * v, farm.z - Math.sin(a) * u + Math.cos(a) * v];
  for (const [u, v, kind] of farm.modules) {
    const [x, z] = at(u, v);
    // Rafts are lashed together, so they never lie quite straight.
    const turn = a + (random() - 0.5) * 0.045 + (random() < 0.5 ? Math.PI : 0);
    far.place(`cage_${kind}`, site.free(x, 0, z, turn), { area, detail: 0.5, fade: 1.4, tint: worn(random) });
  }
  farm.huts.forEach(([u, v, turn], i) => {
    const [x, z] = at(u, v);
    far.place(`hut_${'abcd'[(i + Math.round(farm.x)) % 4]}`, site.free(x, 0, z, a + turn * RAD + (random() - 0.5) * 0.08), { area, detail: 0.6, fade: 1.4, tint: worn(random) });
  });
  // The boat that brings the feed, and the coracles between the frames.
  const [bx, bz] = at(farm.modules[farm.modules.length - 1][0] + 4, -10.5 - (farm.modules.some((m) => m[1] < -9) ? 14 : 0));
  moorings.moor(['fisher_c', 'fisher_d', 'fisher_b'][Math.round(farm.x) % 3], bx, bz, farm.turn - 90 + (random() - 0.5) * 16, { area, tint: worn(random), detail: 0.45 });
  for (let i = 0; i < 2; i++) {
    const [cx, cz] = at(-15 + 44 * i + random() * 5, -4 + random() * 12);
    moorings.moor(i ? 'coracle_b' : 'coracle_c', cx, cz, random() * 360, { area, roll: 0.05, heave: 0.05, swing: 0.5, tint: worn(random) });
  }
}

function placeBeacons({ site, far, lamps, area }: Kit): void {
  const p = new Vector3();
  for (const [x, z, y, color] of [[1180, 2560, 24, [0.35, 1, 0.45]], [640, 690, 6, [1, 0.95, 0.85]], [1343, 3134, 28, [1, 0.13, 0.05]]] as const) {
    const ground = site.land(x, z, y) - 0.25;
    far.place('beacon', site.free(x, ground, z, 0.7), { area: area([p.clone().set(x, ground + 8, z)], z > 2000 ? BEHIND : []), detail: 1.4, fade: 1.6 });
    lamps.add(p.set(x, ground + 8.4, z), color, 3.4, 2);
  }
}

/** Two boats that come and go past the farms, each with its white wake. */
function sail(kit: Kit): void {
  const fleet = new Fleet(kit, createRandom(77), 'vinhhy-under-way');
  fleet.float('fisher_a', 0, 0, 0, { roll: 0.03, heave: 0.07, speed: 4.6, wake: 1.05, route: [[520, 2700], [650, 2640], [900, 2560], [1010, 2590], [980, 2660], [800, 2700], [640, 2730], [500, 2790], [440, 2770], [455, 2718]] });
  fleet.float('fisher_b', 0, 0, 0, { roll: 0.03, heave: 0.07, speed: 3.7, wake: 0.9, route: [[190, 2850], [250, 2890], [400, 2990], [560, 3070], [700, 3110], [860, 3080], [900, 2960], [760, 2900], [560, 2950], [400, 3010], [240, 2960], [170, 2900]] });
  fleet.float('tour', 0, 0, 0, { roll: 0.02, heave: 0.05, speed: 5.4, wake: 0.8, route: [[250, 3170], [340, 3110], [500, 3040], [620, 3080], [650, 3150], [540, 3140], [440, 3190], [330, 3240], [262, 3222]] });
  // Two that cross the picture just when the bay appears, their wakes drawn long over the blue.
  fleet.float('tour', 0, 0, 0, { roll: 0.02, heave: 0.05, speed: 7.5, wake: 1.5, route: [[420, 2440], [500, 2470], [600, 2560], [650, 2680], [600, 2790], [500, 2790], [420, 2700], [380, 2560]] });
  fleet.float('tour', 0, 0, 0, { roll: 0.02, heave: 0.05, speed: 6.5, wake: 1.4, route: [[90, 2760], [150, 2800], [200, 2870], [185, 2940], [120, 2985], [70, 2890], [60, 2810]] });
  fleet.launch();
}
