import { Color, Matrix4, Vector3 } from 'three';
import type { Kit } from '../../world/landmarks/kit';
import { runPylons } from '../../world/landmarks/roadside';
import type { Ground2, KeepClear } from '../../world/plans/flora';
import { createRandom } from '../../world/road/noise';
import { POWER_LINE } from './roadside';
import { Smoke } from './smoke';
import { designed, facing, levelSpot } from './villages';

/** What stands and works in the fields: huts, threshing places, buffaloes, footbridges, water pipes, the flying meadow, the power line. */

/** Huts for the days of the harvest; the front looks downhill. */
const HUTS: readonly Ground2[] = [
  [-60, -120], [-48, 60], [-250, -200], [200, -120], [252, -770], [260, -640], [160, -1330], [300, -1330], [440, -1380], [590, -1390], [720, -1390], [520, -1130], [700, -1160], [1180, -1500],
  [1240, -1700], [1390, -1640], [1330, -980], [1180, -900], [1090, -700], [1080, -330], [910, -860], [905, -700], [925, -440], [760, -900], [700, -500], [640, -200], [957, -1462],
  // Close to the fence of the last straight, where nothing else shows how fast the car is.
  [968, -782], [929, -608], [982.4, -466],
];

/** Threshing boxes with mats and sheaves. People are at work only where they are small in the picture. */
const THRESHING: readonly (readonly [x: number, z: number, azimuth: number, people: boolean])[] = [
  [-3, -167, 250, false], [983, -871, 200, false], [926, -754, 80, false], [994, -419, 230, false], [250, -1330, 60, true], [640, -1230, 100, true],
];

/** Straw stacks in the open fields; those of the villages stand in villages.ts. */
const STACKS: readonly (readonly [x: number, z: number, azimuth: number])[] = [[987, -846, 20], [1010, -391, 140], [917, -736, 250], [980, -174, 80],
  // Beside the last straight, alone and in pairs.
  [980.1, -960, 30], [941, -817, 200], [937.6, -811, 90], [957.1, -678, 310], [959.8, -670, 150], [935.5, -581, 20], [971.2, -511, 240], [956.4, -434, 70], [953, -428, 180]];

/** Buffaloes: pose, place, compass azimuth of the head, size. The first of a group is the cow, small ones are calves. */
const HERDS: readonly (readonly [pose: 'graze' | 'stand' | 'lie', x: number, z: number, azimuth: number, scale: number, shade: number])[] = [
  ['graze', 995, -865, 305, 1.02, 1], ['stand', 999.6, -861.4, 250, 0.98, 0.86], ['lie', 993.2, -858.6, 200, 0.96, 1.08],
  ['graze', 1003, -426, 340, 1, 0.94], ['lie', 1007.4, -422.8, 235, 1.02, 1.05],
  ['graze', 905, -1120, 60, 1.03, 1], ['graze', 909.4, -1116.4, 110, 0.72, 1.3],
  ['stand', -88, -160, 75, 1, 0.92],
];

const SCARECROWS: readonly (readonly [x: number, z: number, azimuth: number])[] = [[-22, -88, 80], [949, -905, 90], [990, -640, 260], [935, -560, 80], [1003, -302, 260], [300, -1352, 340]];
/** Half culms that lead water to the next field: middle, azimuth of the fall. */
const PIPES: readonly (readonly [x: number, z: number, azimuth: number])[] = [[205, -652, 285], [613, -1488, 165], [1063, -761, 270]];

/** Over suối Lìm, and over suối Tây: middle, half the length, height of the deck in the document. */
const SUSPENSION = { x: 852, z: -602, half: 16, y: 14.6 } as const;
const BAMBOO = { x: -104, z: -90, half: 4.5, y: 31.6 } as const;

/** Where the pilots take off: a green shoulder beside the saddle. */
export const MEADOW = { x: -6, z: -1259, y: 97.5 } as const;

export function buildFields(kit: Kit): void {
  const { near, far, site, areaAt, library } = kit;
  const random = createRandom(4101);
  const y = (x: number, z: number): number => site.land(x, z, designed(kit, x, z));
  const area = (x: number, z: number, up = 3) => {
    const n = kit.path.nearest(x, z, 45);
    return n ? areaAt(n.s) : kit.area([new Vector3(x, y(x, z) + up, z)]);
  };
  /** Compass azimuth in which the land falls. */
  const downhill = (x: number, z: number): number => {
    const [dx, dz] = [y(x - 6, z) - y(x + 6, z), y(x, z - 6) - y(x, z + 6)];
    return Math.abs(dx) + Math.abs(dz) < 0.2 ? random() * 360 : (Math.atan2(dx, -dz) * 180) / Math.PI;
  };

  for (const [i, [hx, hz]] of HUTS.entries()) {
    const [x, z] = levelSpot(kit, hx, hz, 1.6);
    const m = site.free(x, middle(kit, x, z, 1.4) + 0.05, z, facing(downhill(x, z) + (random() - 0.5) * 30), 0.95 + 0.12 * random());
    const model = i % 2 ? 'field_hut_tin' : 'field_hut';
    const at = kit.path.nearest(x, z, 160);
    (at ? near : far).place(model, m, { area: area(x, z, 4), detail: 0.8, fade: 1.8 });
  }

  const workers: number[] = [];
  let working = true;
  kit.animate({
    update: (_, { night, rain }) => {
      const now = !night && !((rain ?? 0) > 0.2);
      if (now === working) return;
      working = now;
      for (const handle of workers) near.show(handle, now);
    },
  });
  for (const [bx, bz, azimuth, people] of THRESHING) {
    const [x, z] = levelSpot(kit, bx, bz, 2.4, 4);
    const turn = facing(azimuth);
    const a = area(x, z);
    const local = (u: number, v: number): Ground2 => [x + u * Math.cos(turn) + v * Math.sin(turn), z - u * Math.sin(turn) + v * Math.cos(turn)];
    near.place('threshing_box', site.onLand(x, z, turn, 0.8, { designed: designed(kit, x, z) }), { area: a, detail: 0.9 });
    // Sheaves that wait to be beaten; the crops stand the others in the stubble.
    for (const [k, [u, v]] of [[-3.4, 0.4], [-3.1, 1.9], [-4.5, 1.3], [-4.7, -0.3], [-3.9, -1.3], [2.7, 2.2], [3.6, 1.2]].entries()) {
      const [px, pz] = local(u + (random() - 0.5) * 0.4, v + (random() - 0.5) * 0.4);
      near.place(k % 2 ? 'sheaves_a' : 'sheaves_b', site.onLand(px, pz, random() * 6.28, 0.35, { designed: designed(kit, px, pz) }), { area: a, detail: 0.8, fade: 4 });
    }
    if (!people) continue;
    // Two beat, three cut in a row, everybody at a different moment of the work.
    const crew: readonly (readonly [string, number, number, number])[] = [['harvester_beat', -0.5, 1.35, Math.PI], ['harvester_beat', 1.45, -0.1, -1.6], ['harvester_cut', 7.5, 3.4, 0.2], ['harvester_cut', 9.4, 3.9, -0.15], ['harvester_cut', 11.6, 3.2, 0.4]];
    for (const [k, [model, u, v, look]] of crew.entries()) {
      const [px, pz] = local(u, v);
      workers.push(near.place(model, site.free(px, y(px, pz), pz, turn + look, 0.95 + 0.08 * random()), { area: a, detail: 0.9, fade: 4, tint: new Color(...COATS[k % COATS.length]) }));
    }
  }
  for (const [sx, sz, azimuth] of STACKS) {
    const [x, z] = levelSpot(kit, sx, sz, 1.4);
    near.place('haystack_b', site.onLand(x, z, facing(azimuth), 0.9, { designed: designed(kit, x, z), scale: 0.94 + 0.1 * random() }), { area: area(x, z) });
  }
  for (const [pose, bx, bz, azimuth, scale, shade] of HERDS) {
    const [x, z] = levelSpot(kit, bx, bz, 1.1, 1.5);
    near.place(`buffalo_${pose}`, site.onLand(x, z, facing(azimuth), 0.5, { designed: designed(kit, x, z), scale, lift: -0.02 }), { area: area(x, z), detail: 1.7, tint: new Color(shade, shade * 0.98, shade * 0.95) });
  }
  for (const [x, z, azimuth] of SCARECROWS) near.place('scarecrow', site.free(x, y(x, z), z, facing(azimuth)), { area: area(x, z), fade: 5 });
  for (const [x, z, azimuth] of PIPES) near.place('bamboo_pipe', site.free(x, middle(kit, x, z, 2), z, facing(azimuth) - Math.PI / 2), { area: area(x, z), fade: 4 });

  // Footbridges run from bank to bank: sheared, so that their posts stay upright.
  for (const [model, at] of [['suspension_bridge', SUSPENSION], ['bamboo_bridge', BAMBOO]] as const) {
    const banks = [site.land(at.x - at.half, at.z, at.y - 0.2), site.land(at.x + at.half, at.z, at.y - 0.2)];
    const deck = (banks[0] + banks[1]) / 2 + 0.2;
    const slope = Math.max(-0.12, Math.min(0.12, (banks[1] - banks[0]) / (2 * at.half)));
    near.place(model, new Matrix4().makeBasis(new Vector3(1, slope, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)).setPosition(at.x, deck, at.z), { area: kit.area([new Vector3(at.x, deck + 4, at.z), new Vector3(at.x - at.half, deck + 4, at.z)]), detail: 0.8, fade: 2 });
  }

  // A stall before the first houses of Bản Lìm: rice from the new harvest, a table, somebody's motorbike.
  const stall = areaAt(2912);
  near.place(library.has('stall_tarp') ? 'stall_tarp' : 'shelter', site.onLand(959, -1162, facing(238), 1.6, { designed: 26 }), { area: stall });
  near.place('chairs_table', site.onLand(961.6, -1158, facing(250), 0.5, { designed: 26 }), { area: stall, fade: 5 });
  near.place('motorbike_d', site.onLand(956.8, -1167.2, facing(200), 0.4, { designed: 26 }), { area: stall, fade: 5 });

  meadow(kit);
  if (site.landed) {
    runPylons(kit, POWER_LINE, 'pole_a');
    const kitchen = (x: number, z: number, up: number): Vector3 => new Vector3(x, y(x, z) + up, z);
    new Smoke(kit, [{ foot: kitchen(1016, -1268, 6.6), height: 26 }, { foot: kitchen(1054, -1248, 6.9), height: 22 }, { foot: kitchen(690, -420, 0.4), height: 60 }]);
  }
}

/** Faded indigo, brick, green, wine, grey: cotton that has seen many harvests. */
const COATS: readonly (readonly [number, number, number])[] = [[1, 1, 1], [1.25, 0.72, 0.66], [0.8, 1.05, 0.82], [1.15, 0.7, 0.85], [1.05, 1, 0.92]];

/** Height of the ground, taken from its middle and corners so that a step between two fields does not tip it. */
function middle(kit: Kit, x: number, z: number, half: number): number {
  const h = [[0, 0], [-half, -half], [half, -half], [half, half], [-half, half]].map(([a, b]) => kit.site.land(x + a, z + b, designed(kit, x, z))).sort((a, b) => a - b);
  return (h[2] + h[3]) / 2;
}

/** Two wings laid out on the grass, a windsock, a tarpaulin with the packs. */
function meadow(kit: Kit): void {
  const { near, site, library } = kit;
  const area = kit.area([new Vector3(MEADOW.x, site.land(MEADOW.x, MEADOW.z, MEADOW.y) + 4, MEADOW.z)]);
  const put = (model: string, dx: number, dz: number, turn: number, o: { slope?: boolean; detail?: number } = {}): void => {
    const [x, z] = [MEADOW.x + dx, MEADOW.z + dz];
    const y = site.land(x, z, MEADOW.y);
    near.place(model, o.slope && site.landed ? site.onSlope(x, y + 0.03, z, turn) : site.free(x, y, z, turn), { area, detail: o.detail ?? 1 });
  };
  put(library.variant('glider_spread', { wing: 'wing_red' }), 5.5, -4, facing(265), { slope: true });
  put(library.variant('glider_spread', { wing: 'wing_blue' }), -3.5, 5.5, facing(250), { slope: true });
  put('windsock', 12, 2.5, 0);
  put('shelter', -9.5, -5.5, facing(120));
}

/** No plants on trodden ground, under huts, where the buffaloes stand. */
export const FIELD_GROUND: readonly KeepClear[] = [
  { shape: 'box', x: MEADOW.x, z: MEADOW.z, halfX: 14, halfZ: 9, yaw: 0 },
  ...HUTS.map(([x, z]): KeepClear => ({ shape: 'disc', x, z, radius: 2.4 })),
  ...THRESHING.map(([x, z]): KeepClear => ({ shape: 'disc', x, z, radius: 6 })),
  ...STACKS.map(([x, z]): KeepClear => ({ shape: 'disc', x, z, radius: 2.2 })),
  ...HERDS.map(([, x, z]): KeepClear => ({ shape: 'disc', x, z, radius: 2.2 })),
  ...SCARECROWS.map(([x, z]): KeepClear => ({ shape: 'disc', x, z, radius: 0.6 })),
  ...PIPES.map(([x, z]): KeepClear => ({ shape: 'disc', x, z, radius: 3 })),
  { shape: 'box', x: SUSPENSION.x, z: SUSPENSION.z, halfX: 24, halfZ: 2.2, yaw: 0 },
  { shape: 'box', x: BAMBOO.x, z: BAMBOO.z, halfX: 6.5, halfZ: 1.6, yaw: 0 },
  { shape: 'disc', x: 959, z: -1162, radius: 4.5 },
  ...POWER_LINE.map(([x, z]): KeepClear => ({ shape: 'disc', x, z, radius: 1.2 })),
];
