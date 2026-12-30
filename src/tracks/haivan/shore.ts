import { Color, Matrix4, Vector3 } from 'three';
import type { Area, Batch } from '../../world/landmarks/batch';
import type { Kit } from '../../world/landmarks/kit';
import { lane, wallAlong, type ShapeBuilder } from '../../world/landmarks/shapes';
import type { Site } from '../../world/landmarks/site';
import type { Ground2 as Flat } from '../../world/plans/flora';
import { createRandom } from '../../world/road/noise';
import type { TerrainMasks } from '../../world/types';

/** The sandbar of Lang Co from its tip to the north: a point on the lagoon side and the one across on the sea side. */
const BAR: readonly (readonly [lagoon: Flat, sea: Flat])[] = [
  [[-1800, -3458], [-1745, -3470]],
  [[-1900, -3488], [-1820, -3540]],
  [[-2060, -3580], [-1950, -3640]],
  [[-2250, -3720], [-2110, -3800]],
  [[-2480, -3920], [-2250, -3980]],
  [[-2700, -4150], [-2400, -4220]],
  [[-2860, -4400], [-2520, -4500]],
  [[-3000, -4700], [-2615, -4840]],
  [[-3080, -4980], [-2680, -5200]],
];

/** Place on the bar: `t` counts along the table above, `w` runs from the lagoon (0) to the sea (1). */
function bar(t: number, w: number): Flat {
  const i = Math.max(0, Math.min(BAR.length - 2, Math.floor(t)));
  const f = t - i;
  const mix = (a: Flat, b: Flat, k: number): Flat => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
  return mix(mix(BAR[i][0], BAR[i + 1][0], f), mix(BAR[i][1], BAR[i + 1][1], f), w);
}

const width = (t: number): number => {
  const a = bar(t, 0);
  const b = bar(t, 1);
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
};

/** The places that make the village recognisable. `turn` is where the front looks: 0 = south, positive = east. */
const CHURCH = { at: bar(2.5, 0.42), turn: -0.62 };
const PAGODA = { at: bar(4.35, 0.3), turn: -0.85 };
const VILLA = { at: bar(1.35, 0.3), turn: -0.9 };
const MASTS: readonly Flat[] = [bar(3.3, 0.55), bar(5.4, 0.62)];
const LIGHTHOUSE: Flat = [709, -1507];

/** Share of each house and how long its side along the lane is; the tall tube houses keep to the high street. */
const HOUSES: readonly (readonly [name: string, share: number, front: number, street: number])[] = [
  ['house_f', 0.22, 10.6, 0.12], ['house_h', 0.17, 10.6, 0.08], ['house_g', 0.1, 10.6, 0.06], ['house_a', 0.17, 9.8, 0.13], ['house_b', 0.13, 9.8, 0.1],
  ['house_c', 0.06, 5.2, 0.17], ['house_d', 0.03, 5.2, 0.24], ['house_e', 0, 5.2, 0.08], ['house_i', 0.07, 8, 0.01], ['house_j', 0.05, 8, 0.01],
];
/** Lime wash and sun: what the instance colour does to the pale walls. */
const WASH = [[1.04, 1.02, 0.97], [1.05, 0.98, 0.82], [0.88, 0.98, 1.04], [0.9, 1.02, 0.9], [1.05, 0.9, 0.86], [1, 1, 1], [0.97, 0.93, 0.86]] as const;

const ASPHALT = { surface: 'render', tint: [0.3, 0.3, 0.3] as const };
const SAND_LANE = { surface: 'render', tint: [0.78, 0.7, 0.58] as const };
const QUAY = { surface: 'masonry', moss: 0.2 };

export function placeVillage(kit: Kit): void {
  const { site, far: batch } = kit;
  const area = kit.area(villageCrown(site));
  const random = createRandom(4711);
  const taken: { x: number; z: number; r: number }[] = [];
  const free = (x: number, z: number, r: number): boolean => taken.every((q) => (q.x - x) ** 2 + (q.z - z) ** 2 > (q.r + r) ** 2);
  const stand = (name: string, at: Flat, turn: number, r: number, scale = 1): void => {
    taken.push({ x: at[0], z: at[1], r });
    batch.place(name, site.onLand(at[0], at[1], turn, Math.min(6, r * 0.5), { scale }), { area, detail: 1.5, fade: 1.5 });
  };
  stand('church', CHURCH.at, CHURCH.turn, 21, 1.12);
  stand('pagoda', PAGODA.at, PAGODA.turn, 17, 1.1);
  stand('villa', VILLA.at, VILLA.turn, 11);
  for (const m of MASTS) stand('mast', m, 0.4, 4);

  const lanes = kit.shape();
  const road = bridge(site, batch, lanes, area);
  // The high street carries on from the bridge; the smaller lanes keep their distance from the lagoon.
  const street: Flat[] = [road];
  for (let t = 1.35; t <= 8; t += 0.25) street.push(bar(t, 0.47 + 0.03 * Math.sin(t * 2.1)));
  lane(lanes, site, street, 7.5, ASPHALT, { lift: 0.4, step: 14 });
  const masks: TerrainMasks = { forest: 0, rock: 0, sand: 0, flow: 0 };
  const rows: { offset: number; from: number; to: number; street?: boolean }[] = [
    { offset: 17, from: 1.3, to: 5.4 },
    { offset: 0, from: 1.7, to: 7.4, street: true },
    { offset: 66, from: 2.9, to: 7 },
    { offset: 116, from: 3.9, to: 7.2 },
    { offset: 172, from: 3.7, to: 6.9 },
    { offset: 222, from: 4.7, to: 7 },
  ];
  const tint = new Color();
  for (const r of rows) {
    const across = (t: number): number => (r.street ? 0.47 + 0.03 * Math.sin(t * 2.1) : r.offset / width(t));
    if (!r.street) {
      const line: Flat[] = [];
      for (let t = r.from; t <= r.to; t += 0.25) if (across(t) < 0.76) line.push(bar(t, across(t)));
      if (line.length > 1) lane(lanes, site, line, 3.6, SAND_LANE, { lift: 0.35, step: 14 });
    }
    for (const side of [-1, 1]) {
      let last = '';
      for (let t = r.from + random() * 0.05; t < r.to; ) {
        const metres = Math.hypot(bar(t + 0.01, across(t))[0] - bar(t, across(t))[0], bar(t + 0.01, across(t))[1] - bar(t, across(t))[1]) / 0.01;
        // Further from the bridge the village thins out into gardens.
        const empty = 0.16 + 0.055 * Math.max(0, t - 2.5) + (r.offset > 150 ? 0.12 : 0);
        let pick = random();
        let chosen = HOUSES[0];
        for (const h of HOUSES) {
          chosen = h;
          if ((pick -= h[r.street ? 3 : 1]) <= 0) break;
        }
        if (chosen[0] === last && random() < 0.7) chosen = HOUSES[Math.floor(random() * 5)];
        const [name, , front] = chosen;
        const plot = front + 1.2 + random() * 4.5;
        t += plot / metres;
        const w = across(t);
        if (w > 0.8 || random() < empty) continue;
        const [x0, z0] = bar(t, w);
        const ahead = bar(t + 0.02, across(t + 0.02));
        const dx = ahead[0] - x0;
        const dz = ahead[1] - z0;
        const l = Math.hypot(dx, dz);
        const back = (r.street ? 12.5 : 9.5) + random() * 2.2;
        const x = x0 + (-dz / l) * side * back;
        const z = z0 + (dx / l) * side * back;
        const deep = site.land(x, z, 3);
        if (deep < 0.9 || deep > 9 || !free(x, z, front * 0.42)) continue;
        if (site.landed && site.terrain.masksAt(x, z, masks).forest > 0.65 && random() < 0.55) continue;
        // The front looks back to the lane, never quite straight.
        const turn = Math.atan2((dz / l) * side, (-dx / l) * side) + (random() - 0.5) * 0.16;
        const shade = 1.02 + random() * 0.26;
        const wash = WASH[Math.floor(random() * WASH.length)];
        tint.setRGB(shade * wash[0], shade * wash[1], shade * wash[2]);
        taken.push({ x, z, r: front * 0.42 });
        batch.place(name, site.onLand(x, z, turn, 2.5, { scale: 0.9 + random() * 0.22 }), { area, tint: tint.clone(), detail: 0.8, fade: 2.6 });
        if (random() < 0.3) {
          const gx = x + (-dz / l) * side * (front < 6 ? 13 : 11);
          const gz = z + (dx / l) * side * (front < 6 ? 13 : 11);
          if (site.land(gx, gz, 3) > 0.8 && free(gx, gz, 4.4)) {
            taken.push({ x: gx, z: gz, r: 4.4 });
            batch.place(random() < 0.5 ? 'garden_a' : 'garden_b', site.onLand(gx, gz, turn, 3), { area, detail: 0.6, fade: 4 });
          }
        }
        last = name;
      }
    }
  }
  // Paths between the houses, down to the beach and the lagoon.
  for (let t = 2.1; t < 7; t += 0.33 + random() * 0.18) {
    const line: Flat[] = [];
    for (let w = 0.07; w <= 0.83; w += 0.19) line.push(bar(t + 0.03 * Math.sin(w * 9 + t), w));
    lane(lanes, site, line, 2.8, SAND_LANE, { lift: 0.32, step: 16 });
  }
  kit.raise('village-lanes', lanes, { batch, area });
  waterside(site, batch, area, random);
}

/** The road bridge over the mouth of the lagoon; returns where it meets the bar. */
function bridge(site: Site, batch: Batch, out: ShapeBuilder, area: Area): Flat {
  const south: Flat = [-1612, -3288];
  const north: Flat = [-1826, -3503];
  const ya = Math.max(9, site.land(south[0], south[1], 13) + 0.5);
  const yb = Math.max(3.2, site.land(north[0], north[1], 2) + 1.4);
  const n = 10;
  const point = (t: number, p: Vector3): Vector3 => {
    const bow = 17 * 4 * t * (1 - t);
    return p.set(south[0] + (north[0] - south[0]) * t + bow * 0.71, ya + (yb - ya) * t + 3.4 * Math.sin(Math.PI * t), south[1] + (north[1] - south[1]) * t - bow * 0.71);
  };
  const a = new Vector3();
  const b = new Vector3();
  const x = new Vector3();
  const y = new Vector3();
  const z = new Vector3();
  const look = { area, detail: 1.6, fade: 1.5 };
  for (let i = 0; i < n; i++) {
    point(i / n, a);
    point((i + 1) / n, b);
    const length = a.distanceTo(b);
    x.subVectors(b, a).divideScalar(length);
    z.set(-x.z, 0, x.x).normalize();
    y.crossVectors(z, x);
    const m = new Matrix4().makeBasis(x.clone().multiplyScalar((length + 0.15) / 30), y, z).setPosition(a.x + (b.x - a.x) / 2, (a.y + b.y) / 2, a.z + (b.z - a.z) / 2);
    batch.place('bridge_span', m, look);
    if (i > 0) batch.place('bridge_pier', site.free(a.x, a.y, a.z, Math.atan2(-x.z, x.x)), look);
  }
  // Ramps of masonry at both ends.
  for (const [end, before] of [[0, 1 / n], [1, 1 - 1 / n]]) {
    point(end, a);
    point(before, b);
    x.subVectors(a, b).setY(0).normalize();
    b.copy(a).addScaledVector(x, 24);
    a.addScaledVector(x, -1.5);
    wallAlong(out, a, b, 5.4, a.y - 11, a.y - 0.25, QUAY, ASPHALT);
  }
  point(1, a);
  return [a.x, a.z];
}

/** Jetties, restaurants on posts, oyster racks and watch huts in the lagoon. */
function waterside(site: Site, batch: Batch, area: Area, random: () => number): void {
  /** Walks from the bar into the lagoon until the ground lies under water. */
  const shore = (t: number): { x: number; z: number; ox: number; oz: number } | null => {
    const a = bar(t, 0.3);
    const b = bar(t, 0);
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const ox = (b[0] - a[0]) / l;
    const oz = (b[1] - a[1]) / l;
    for (let k = 0; k < 160; k += 2) {
      const x = a[0] + ox * k;
      const z = a[1] + oz * k;
      if (site.land(x, z, k < l ? 2 : -1) < 0.15) return { x, z, ox, oz };
    }
    return null;
  };
  for (const [t, length] of [[1.25, 3], [1.62, 4], [2.18, 3], [2.85, 4], [3.6, 5], [4.6, 4]] as const) {
    const q = shore(t);
    if (!q) continue;
    for (let i = 0; i < length; i++) batch.place('jetty', site.free(q.x + q.ox * (i * 7.9 + 1), 0, q.z + q.oz * (i * 7.9 + 1), Math.atan2(q.ox, q.oz)), { area, fade: 2.5 });
  }
  for (const t of [1.46, 1.95, 2.45, 3.2]) {
    const q = shore(t);
    if (q) batch.place('eatery', site.free(q.x + q.ox * 5, 0, q.z + q.oz * 5, Math.atan2(q.ox, q.oz)), { area, fade: 2 });
  }
  const fields: readonly (readonly [x: number, z: number, turn: number, nx: number, nz: number])[] = [
    [-2010, -3455, 0.5, 4, 2], [-2160, -3560, 0.62, 3, 3], [-2390, -3700, 0.7, 4, 2], [-2140, -3400, 0.45, 3, 2], [-2560, -3860, 0.8, 3, 2],
  ];
  for (const [x, z, turn, nx, nz] of fields) {
    const c = Math.cos(turn);
    const s = Math.sin(turn);
    for (let i = 0; i < nx; i++) {
      for (let k = 0; k < nz; k++) {
        const u = (i - (nx - 1) / 2) * 17.5 + (random() - 0.5) * 2;
        const v = (k - (nz - 1) / 2) * 14 + (random() - 0.5) * 2;
        const px = x + u * c + v * s;
        const pz = z - u * s + v * c;
        if (site.land(px, pz, -2) < -0.35) batch.place('rack', site.free(px, 0, pz, turn), { area, detail: 0.6, fade: 5 });
      }
    }
    if (site.land(x + 30, z + 26, -2) < -0.35) batch.place('stilt', site.free(x + 30, 0, z + 26, turn + random() * 3), { area, fade: 2.5 });
  }
}

/** Beacon on the headland below the gate. */
export function placeLighthouse(kit: Kit): void {
  const [x, z] = LIGHTHOUSE;
  const area = kit.area([new Vector3(x, 82, z), new Vector3(x, 70, z)]);
  kit.far.place('lighthouse', kit.site.onLand(x, z, 1.9, 2.2, { scale: 1.3, designed: 61, lift: 0.9 }), { area, detail: 2, fade: 1.2 });
}

/** Da Nang far to the south: blocks that only need to read as a city through the haze. */
export function placeCity(kit: Kit): void {
  const { site } = kit;
  const random = createRandom(1306);
  const shore: readonly Flat[] = [[0, 5100], [250, 5900], [800, 6600], [1500, 7030], [2150, 7130], [2760, 7060], [3300, 7300]];
  const out = kit.shape();
  const roof = { surface: 'render', tint: [0.62, 0.6, 0.57] as const };
  const a = new Vector3();
  const b = new Vector3();
  for (let i = 0; i < 118; i++) {
    const t = random() * (shore.length - 1);
    const k = Math.min(shore.length - 2, Math.floor(t));
    const x0 = shore[k][0] + (shore[k + 1][0] - shore[k][0]) * (t - k);
    const z0 = shore[k][1] + (shore[k + 1][1] - shore[k][1]) * (t - k);
    const inland = 70 + 900 * random() ** 1.7;
    const x = x0 - inland * 0.62;
    const z = z0 + inland * 0.78;
    const ground = site.land(x, z, 3);
    if (ground < 0.5) continue;
    // A few towers near the river, everything else low.
    const tall = random();
    const height = tall > 0.93 ? 95 + 60 * random() : tall > 0.7 ? 42 + 34 * random() : 14 + 18 * random();
    const half = height > 60 ? 13 + 6 * random() : 16 + 26 * random();
    const turn = 0.5 * Math.round(random() * 3) + 0.2;
    const l = height > 60 ? half : half * (0.7 + random());
    a.set(x - Math.sin(turn) * l, 0, z - Math.cos(turn) * l);
    b.set(x + Math.sin(turn) * l, 0, z + Math.cos(turn) * l);
    const c = 0.72 + 0.28 * random();
    wallAlong(out, a, b, half, ground - 3, ground + height, { surface: 'render', tint: [c, c * (0.95 + 0.05 * random()), c * (0.88 + 0.12 * random())] }, roof);
  }
  kit.raise('city', out, { batch: kit.far, fade: 3 });
}

/** Points that show first, for the sight table of the village. */
function villageCrown(site: Site): Vector3[] {
  const at = ([x, z]: Flat, up: number): Vector3 => new Vector3(x, site.land(x, z, 3) + up, z);
  return [at(CHURCH.at, 26), at(MASTS[0], 50), at(MASTS[1], 50), at(bar(1, 0.5), 10), at(bar(4, 0.5), 12), at(bar(5.5, 0.4), 12), at(bar(7, 0.5), 12), new Vector3(-1720, 14, -3400)];
}
