import { Matrix4, Quaternion, Vector3 } from 'three';
import type { Area } from '../../world/landmarks/batch';
import type { Kit } from '../../world/landmarks/kit';
import { wallAlong, type Point, type Skin } from '../../world/landmarks/shapes';
import { createRandom } from '../../world/road/noise';
import { BEHIND, facing, PIER, QUAY, quayEdge } from './layout';

/** Sun-bleached concrete, the band the tide keeps dark, and the rubble that holds the bank below the road. */
const DECK: Skin = { surface: 'render', tint: [0.72, 0.68, 0.59] };
const FACE: Skin = { surface: 'render', tint: [0.86, 0.82, 0.72] };
const WET: Skin = { surface: 'concrete', tint: [0.62, 0.6, 0.46] };
const COPING: Skin = { surface: 'render', tint: [1.0, 0.96, 0.86] };
const RUBBLE: Skin = { surface: 'fieldstone', tint: [4.6, 4.25, 3.5] };
const SOIL: Skin = { surface: 'earth', tint: [1.75, 2.1, 2.3] };
const RIB: Skin = { surface: 'render', tint: [0.98, 0.94, 0.84] };

const Y = QUAY.level;
/** Pieces that are hidden and culled on their own. */
const CUTS = [QUAY.from, 4430, 4560, 4700, QUAY.to] as const;

/** The quay below the road: deck, edge and pitched bank, and everything that lies about on it. */
export function placeHarbour(kit: Kit): void {
  const areas = CUTS.slice(0, -1).map((from, i) => ({ from, to: CUTS[i + 1], area: sight(kit, from, CUTS[i + 1]) }));
  for (const { from, to, area } of areas) {
    layQuay(kit, from, to, area);
    layBank(kit, from, to, area);
  }
  const at = (s: number): Area => (areas.find((a) => s < a.to) ?? areas[areas.length - 1]).area;
  furnish(kit, at);
  placePier(kit);
}

function sight({ path, area }: Kit, from: number, to: number): Area {
  const points: Vector3[] = [];
  for (const s of [from + 4, (from + to) / 2, to - 4]) {
    const p = new Vector3();
    path.toWorld(s, -quayEdge(s), p);
    points.push(p.setY(4));
  }
  return area(points, BEHIND);
}

/** Bays of six metres and a half, none quite as pale as the next. */
function layQuay(kit: Kit, from: number, to: number, area: Area): void {
  const { path } = kit;
  const random = createRandom(from * 3 + 1);
  const p = new Vector3();
  const at = (s: number, d: number, y: number): Point => {
    path.toWorld(s, -d, p);
    return [p.x, y, p.z];
  };
  const out = kit.shape();
  const n = Math.round((to - from) / 6.5);
  for (let i = 0; i < n; i++) {
    const s0 = from + ((to - from) * i) / n;
    const s1 = from + ((to - from) * (i + 1)) / n;
    const [e0, e1] = [quayEdge(s0), quayEdge(s1)];
    const [f0, f1] = [foot(s0), foot(s1)];
    // Two slabs across, the seaward one more worn and stained.
    for (const [a, b, k] of [[0, 0.52, 1.03], [0.52, 1, 0.94]] as const) {
      const light = k * (0.88 + 0.2 * random());
      const d = (e: number, f: number, t: number): number => f + (e - 0.36 - f) * t;
      const slab: Skin = { ...DECK, tint: [DECK.tint![0] * light, DECK.tint![1] * light, DECK.tint![2] * light] };
      out.quad(at(s1, d(e1, f1, a), Y), at(s1, d(e1, f1, b), Y), at(s0, d(e0, f0, b), Y), at(s0, d(e0, f0, a), Y), slab, a ? [1, 0.86, 0.86, 1] : [0.8, 1, 1, 0.8]);
    }
    // A low kerb along the edge, limewashed once a year.
    const K = Y + 0.14;
    out.quad(at(s1, e1 - 0.36, Y), at(s1, e1 - 0.36, K), at(s0, e0 - 0.36, K), at(s0, e0 - 0.36, Y), COPING);
    out.quad(at(s1, e1 - 0.36, K), at(s1, e1, K), at(s0, e0, K), at(s0, e0 - 0.36, K), COPING);
    const face = 0.9 + 0.16 * random();
    out.quad(at(s1, e1, K), at(s1, e1, 0.34), at(s0, e0, 0.34), at(s0, e0, K), { ...FACE, tint: [FACE.tint![0] * face, FACE.tint![1] * face, FACE.tint![2] * face] }, [1, 0.74, 0.74, 1]);
    out.quad(at(s1, e1, 0.34), at(s1, e1, -4), at(s0, e0, -4), at(s0, e0, 0.34), WET, [1, 0.7, 0.7, 1]);
  }
  // The ends turn back to the land.
  for (const [s, k] of [[from, -1], [to, 1]] as const) {
    if (s !== QUAY.from && s !== QUAY.to) continue;
    const e = quayEdge(s);
    const f = foot(s) - 3;
    const corner = [at(s, e, Y + 0.14), at(s, f, Y + 0.14), at(s, f, -4), at(s, e, -4)] as const;
    if (k < 0) out.quad(corner[0], corner[3], corner[2], corner[1], FACE);
    else out.quad(corner[0], corner[1], corner[2], corner[3], FACE);
  }
  kit.raise(`vinhhy~quay${from}`, out, { area });
}

/** Where the deck meets the bank, metres left of the road. Where the quay begins the road is still turning away from it. */
const foot = (s: number): number => QUAY.foot + 2.6 * Math.max(0, 1 - (s - QUAY.from) / 30) ** 1.4;

/** Rubble set in mortar, from behind the parapet down to the deck, with ribs of concrete and a sill at its foot. */
function layBank(kit: Kit, from: number, to: number, area: Area): void {
  const { path, site } = kit;
  const p = new Vector3();
  const out = kit.shape();
  const crest = (s: number): number => site.edge(s, -1) + 0.62;
  /** Along the slope: 0 behind the parapet, 1 at the edge of a narrow berm, 2 on the deck. The slope bellies out a little, over the land it holds. */
  const at = (s: number, t: number, lift = 0): Point => {
    const c = crest(s);
    const berm = c + 2.1;
    const low = foot(s) + 0.1;
    const d = t < 1 ? c + (berm - c) * t : berm + (low - berm) * (t - 1);
    path.toWorld(s, -c, p);
    const top = p.y - 0.1;
    path.toWorld(s, -d, p);
    const u = t - 1;
    let y = t < 1 ? top - 0.5 * t : top - 0.5 + (Y - top + 0.5) * u ** 1.25;
    // The mesh of the land is coarser than its heights: keep a hand's breadth above both.
    if (site.landed && t < 1.95) y = Math.max(y, site.land(p.x, p.z, y) + (t < 0.2 ? 0.05 : 0.45), t < 1.3 ? site.ground(s, -d) + 0.16 : -9);
    return [p.x, y + lift, p.z];
  };
  const steps = [0, 0.5, 1, 1.25, 1.5, 1.75, 2];
  const n = Math.round((to - from) / 6.2);
  for (let i = 0; i < n; i++) {
    const s0 = from + ((to - from) * i) / n;
    const s1 = from + ((to - from) * (i + 1)) / n;
    for (let k = 0; k + 1 < steps.length; k++) {
      const [a, b] = [steps[k], steps[k + 1]];
      out.quad(at(s1, a), at(s1, b), at(s0, b), at(s0, a), k > 1 ? RUBBLE : k ? RIB : SOIL, k === 5 ? [1, 0.72, 0.72, 1] : undefined);
    }
    if (i % 3 === 1) {
      const w = 0.17;
      for (let k = 2; k + 1 < steps.length; k++) {
        const [a, b] = [steps[k], steps[k + 1]];
        out.quad(at(s0 + w, a, 0.1), at(s0 + w, b, 0.1), at(s0 - w, b, 0.1), at(s0 - w, a, 0.1), RIB);
        out.quad(at(s0 + w, a, -0.1), at(s0 + w, b, -0.1), at(s0 + w, b, 0.1), at(s0 + w, a, 0.1), RIB);
        out.quad(at(s0 - w, a, 0.1), at(s0 - w, b, 0.1), at(s0 - w, b, -0.1), at(s0 - w, a, -0.1), RIB);
      }
    }
  }
  const a = new Vector3();
  const b = new Vector3();
  for (let i = 0; i < n; i++) {
    path.toWorld(from + ((to - from) * i) / n, -foot(from + ((to - from) * i) / n), a);
    path.toWorld(from + ((to - from) * (i + 1)) / n, -foot(from + ((to - from) * (i + 1)) / n), b);
    wallAlong(out, a, b, 0.2, Y - 0.2, Y + 0.26, RIB, RIB, false);
  }
  kit.raise(`vinhhy~bank${from}`, out, { area });
}

function furnish(kit: Kit, area: (s: number) => Area): void {
  const { path, site, near } = kit;
  const random = createRandom(6071);
  const p = new Vector3();
  /** `turn` 0 looks to the water. */
  const place = (model: string, s: number, d: number, turn: number, detail = 0.5, lift = 0): void => {
    path.toWorld(s, -d, p);
    near.place(model, site.free(p.x, Y + lift, p.z, facing(path, s, turn)), { area: area(s), detail, fade: 3 });
  };
  for (let s = 4318; s < QUAY.to; s += 12) place('bollard', s, quayEdge(s) - 0.82, random() * 6, 0.4, 0);
  place('ice_house', 4660, 21.4, 0, 1);

  // Anchovies in the sun: three rows of racks with aisles between them, all lying the same way.
  for (let i = 0; i < 24; i++) {
    const s = 4392 + Math.floor(i / 3) * 11.4 + (i % 3 === 1 ? 1.1 : 0) + (random() - 0.5) * 0.5;
    place(i % 7 === 3 ? 'rack_b' : 'rack_a', s, 18.6 + (i % 3) * 3.0 + (random() - 0.5) * 0.4, (random() - 0.5) * 0.14, 0.42);
  }

  const heaps: readonly (readonly [model: string, s: number, d: number])[] = [
    ['nets_a', 4329, 22.4], ['drums', 4337, 18.6], ['nets_b', 4352, 24], ['boxes', 4365, 19.4], ['nets_a', 4377, 23.5], ['boxes', 4497, 20.4], ['nets_b', 4507, 23.6], ['nets_a', 4519, 20.2], ['drums', 4530, 18.4],
    ['boxes', 4546, 24], ['nets_b', 4575, 21], ['drums', 4588, 18.3], ['nets_a', 4602, 23.8], ['nets_b', 4616, 20.6], ['boxes', 4648, 24.6], ['boxes', 4668.5, 22.5], ['nets_a', 4684, 23], ['drums', 4697, 18.6],
    ['nets_b', 4722, 22.6], ['boxes', 4735, 24], ['nets_a', 4752, 21.4], ['drums', 4778, 18.8], ['nets_b', 4793, 23.4], ['nets_a', 4815, 21.8],
  ];
  for (const [model, s, d] of heaps) place(model, s, d, random() * 6.28, 0.36);

  // Coracles: some turned over on the deck, most of them stood up against the bank to dry.
  const q = new Quaternion();
  const tilt = new Quaternion();
  const kinds = ['coracle_a', 'coracle_b', 'coracle_c'];
  let n = 0;
  for (const [from, count] of [[4343, 4], [4486, 3], [4553, 3], [4630, 5], [4706, 4], [4764, 3]] as const) {
    for (let i = 0; i < count; i++) {
      const s = from + i * 2.35 + (random() - 0.5) * 0.3;
      path.toWorld(s, -(foot(s) + 0.62), p);
      const turn = facing(path, s, 0);
      q.setFromAxisAngle(new Vector3(0, 1, 0), turn);
      // Its opening looks to the water, its rim rests on the stones.
      tilt.setFromAxisAngle(new Vector3(1, 0, 0), 1.02 + 0.12 * random());
      q.multiply(tilt).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), random() * 6.28));
      near.place(kinds[n++ % 3], new Matrix4().compose(new Vector3(p.x, Y + 0.78, p.z), q.clone(), new Vector3(1, 1, 1)), { area: area(s), detail: 0.6, fade: 3 });
    }
  }
  for (const [s, d] of [[4471, 25.2], [4541, 19.2], [4611, 25], [4746, 25.4], [4801, 19]] as const) place(kinds[n++ % 3], s, d, random() * 6, 0.5, 0.3);
  // Whoever works down here has come on two wheels.
  for (const [model, s, d, turn] of [['motorbike_b', 4653.4, 18, 0.3], ['motorbike_d', 4654.6, 17.8, 0.2], ['motorbike_a', 4386, 17.4, 1.2], ['motorbike_c', 4523, 17.2, 0.1], ['motorbike_e', 4727, 17.5, 0.5]] as const) place(model, s, d, turn, 0.4);
}

function placePier(kit: Kit): void {
  const { site, near } = kit;
  const [ax, az] = PIER.from;
  const [bx, bz] = PIER.to;
  const l = Math.hypot(bx - ax, bz - az);
  const [dx, dz] = [(bx - ax) / l, (bz - az) / l];
  const area = kit.area([new Vector3(ax, 4, az), new Vector3((ax + bx) / 2, 4, (az + bz) / 2), new Vector3(bx, 6, bz)], BEHIND);
  // The far end of a bay is its back.
  const turn = Math.atan2(-dx, -dz);
  for (let i = 0; i < PIER.bays; i++) {
    const t = 1.2 + i * 6;
    near.place(i === PIER.bays - 1 ? 'pier_end' : 'pier_bay', site.free(ax + dx * t, Y - 2.03, az + dz * t, turn), { area, detail: 0.6 });
  }
}
