import { Color, Vector3 } from 'three';
import type { Area } from '../../world/landmarks/batch';
import type { Kit } from '../../world/landmarks/kit';
import { lane, walk, type Point, type ShapeBuilder } from '../../world/landmarks/shapes';
import type { Site } from '../../world/landmarks/site';
import type { Ground2 } from '../../world/plans/flora';
import { createRandom } from '../../world/road/noise';
import { river } from './boats';
import { findWay } from './footpath';
import { FOOTPATH, HAMLETS, JETTY, LAY_BY, MEMORIAL, overCanyon, type Hamlet } from './layout';
import type { Plume } from './smoke';
import { DRY, hold, Mason, type RunOptions } from './stonework';

const GRAVEL = { surface: 'track', tint: [1.12, 1.12, 1.1] as const };
/** Lime dust, trodden pale: one sees it from the other side of the canyon. */
const PALE = { surface: 'track', tint: [1.7, 1.6, 1.42] as const };

/** Everything that stands by itself: memorial, lay-by, hamlets beyond the canyon, the way to the water and the landing. */
export function placeSites(kit: Kit): Plume[] {
  placeMemorial(kit);
  placeLayBy(kit);
  const plumes = HAMLETS.flatMap((h, i) => placeHamlet(kit, h, i));
  placeLanding(kit);
  return plumes;
}

/**
 * The stone for those who built the road, facing it from its niche in the cut. Without a niche in the rock the slab leans
 * against the face, and only the shelf with the bowl stands out from it.
 */
function placeMemorial(kit: Kit): void {
  const { path, site } = kit;
  const { s, d } = MEMORIAL;
  const road = path.sampleAt(s).y;
  const edge = site.edge(s, 1);
  const niche = site.ground(s, edge + 3) < road + 1.6;
  const at = niche ? Math.min(d, edge + 3.2) : edge + 0.30;
  const m = site.beside(s, at, { turn: -Math.PI / 2 });
  m.elements[13] = niche ? site.ground(s, at) + 0.05 : road + 0.02;
  kit.near.place('memorial', m, { area: kit.areaAt(s), detail: 1.4 });
}

/** Gravel, a low wall, a bench and two motorbikes on the tip of the nose. */
function placeLayBy(kit: Kit): void {
  const { site, near } = kit;
  const { x, z, y, half, bearing } = LAY_BY;
  const angle = (bearing * Math.PI) / 180;
  // Along the long side, and outwards over the void: away from the road.
  const e: Ground2 = [Math.sin(angle), -Math.cos(angle)];
  const road = kit.path.nearest(x, z, 60);
  const p = new Vector3();
  if (road) kit.path.toWorld(road.s, 0, p);
  const sign = road && (x - p.x) * -e[1] + (z - p.z) * e[0] < 0 ? -1 : 1;
  const out: Ground2 = [-e[1] * sign, e[0] * sign];
  const at = (u: number, v: number): Ground2 => [x + e[0] * u + out[0] * v, z + e[1] * u + out[1] * v];
  let level = -Infinity;
  for (const u of [-0.8, 0, 0.8]) for (const v of [-0.7, 0, 0.7]) level = Math.max(level, Math.min(y + 0.6, site.land(...at(u * half[0], v * half[1]), y)));
  const area = kit.area([new Vector3(...[at(0, 0)].map(([a, b]) => [a, level + 1, b] as const)[0])]);
  const shape = kit.shape();
  // Rounded towards the void, in a fan of gravel.
  const rim: Ground2[] = [];
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * (i / 10);
    rim.push(at(-Math.cos(a) * half[0] * (1 - 0.06 * Math.sin(2 * a)), -half[1] + Math.sin(a) ** 0.6 * 2 * half[1]));
  }
  const q = ([a, b]: Ground2): Point => [a, level + 0.03, b];
  const middle = at(0, -half[1]);
  for (let i = 0; i < 10; i += 1) {
    const [a, b] = sign > 0 ? [rim[i], rim[i + 1]] : [rim[i + 1], rim[i]];
    shape.quad(q(middle), q(b), q(a), q(middle), GRAVEL);
  }
  const mason = new Mason(kit, createRandom(174));
  const options: RunOptions = { area, detail: 0.7, height: 0.62 };
  for (let i = 0; i < 10; i++) {
    const [a, b] = [rim[i], rim[i + 1]];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    let n: Ground2 = [(b[1] - a[1]) / l, -(b[0] - a[0]) / l];
    if (n[0] * (a[0] - x) + n[1] * (a[1] - z) < 0) n = [-n[0], -n[1]];
    hold(shape, kit, a, b, level, n, 4);
    if (i > 0 && i < 9) mason.run('row', a, b, () => level, options);
  }
  kit.raise('mapileng-lay-by', shape, { area });
  const look = Math.atan2(out[0], out[1]);
  const put = (model: string, u: number, v: number, turn: number): void => {
    const [a, b] = at(u, v);
    near.place(model, site.free(a, level + 0.04, b, turn), { area, detail: 0.9 });
  };
  put('slab_bench', 1.6, half[1] * 0.35, look);
  put('motorbike_a', -4.3, -half[1] * 0.28, look + 0.9);
  put('motorbike_c', -5.7, -half[1] * 0.18, look + 1.05);
}

/** Houses over the canyon: a few pixels each, there to give the walls their size. */
function placeHamlet(kit: Kit, h: Hamlet, index: number): Plume[] {
  const { site, far } = kit;
  const turn = overCanyon(h.bearing);
  const at = (u: number, v: number): Ground2 => [h.x + Math.cos(turn) * u + Math.sin(turn) * v, h.z - Math.sin(turn) * u + Math.cos(turn) * v];
  const area: Area = kit.area(h.houses.map(([, u, v]) => new Vector3(at(u, v)[0], site.land(...at(u, v), h.y) + 5, at(u, v)[1])));
  const random = createRandom(800 + index);
  const options = { area, detail: 0.9, fade: 1.2 };
  for (const [model, u, v, askew] of h.houses) {
    const [x, z] = at(u, v);
    const shade = 1.0 + random() * 0.2;
    far.place(model, site.onLand(x, z, turn + askew, 4, { designed: h.y, lift: 0.7 }), { ...options, tint: new Color(shade, shade, shade) });
  }
  const shape = kit.shape();
  // The path runs along the doors and out over both ends of the shelf.
  const doors = h.houses.map(([, u, v]): Ground2 => at(u, v + 7));
  lane(shape, site, [at(-64, 6), ...doors, at(66, 4)], 1.8, PALE, { step: 7, lift: 0.16, designed: h.y });
  const [fu, fv, hu, hv] = h.field;
  const beds = 3;
  for (let i = 0; i < 6; i++) {
    for (let k = 0; k < beds; k++) {
      const corner = (a: number, b: number): Point => {
        const [x, z] = at(fu - hu + (a / 6) * 2 * hu, fv - hv + (b / beds) * 2 * hv + 1.2 * Math.sin(a * 1.3));
        return [x, site.land(x, z, h.y) + 0.22, z];
      };
      const tone = 0.92 + 0.16 * random();
      shape.quad(corner(i, k), corner(i, k + 1), corner(i + 1, k + 1), corner(i + 1, k), { surface: 'straw', tint: [0.72 * tone, 0.6 * tone, 0.5 * tone] });
    }
  }
  kit.raise(`mapileng-hamlet-${index}`, shape, { ...options, batch: far });
  if (h.smoke === undefined) return [];
  const [, u, v] = h.houses[h.smoke];
  const [x, z] = at(u, v);
  return [{ x, y: site.land(x, z, h.y) + 5, z, height: 46 }];
}

/** The floating jetty on the right bank, its boats, and the path that comes down to it from the fields. */
function placeLanding(kit: Kit): void {
  const { site, far } = kit;
  if (!river) return;
  // The nearest place on the river, and from there to the right bank until the water ends.
  let best = 0;
  let least = Infinity;
  for (let i = 0; i < river.x.length; i++) {
    const q = (river.x[i] - JETTY[0]) ** 2 + (river.z[i] - JETTY[1]) ** 2;
    if (q < least) [least, best] = [q, i];
  }
  const c = river.at((best / (river.x.length - 1)) * river.length, 0, { x: 0, z: 0, dx: 1, dz: 0 });
  // To the right of the current.
  const r: Ground2 = [-c.dz, c.dx];
  let shore = 34;
  while (shore < 90 && site.land(c.x + r[0] * shore, c.z + r[1] * shore, shore < 41 ? -4 : 3) < -0.7) shore += 0.5;
  const off = shore - 3.4;
  const at = (u: number, v: number): Ground2 => [c.x + c.dx * u + r[0] * (off - v), c.z + c.dz * u + r[1] * (off - v)];
  const turn = Math.atan2(-r[0], -r[1]);
  const [x, z] = at(0, 0);
  const area = kit.area([new Vector3(x, 3, z), new Vector3(at(12, 8)[0], 3, at(12, 8)[1])]);
  const options = { area, detail: 1.2, fade: 1.2 };
  far.place('jetty', site.free(x, 0, z, turn), options);
  const random = createRandom(31);
  // Boats lie with their bows to the jetty, the kayaks in two bundles at its ends.
  for (let i = 0; i < 6; i++) {
    const [bx, bz] = at(-10.2 + i * 4.05 + (random() - 0.5) * 0.4, 8.4 + random() * 0.5);
    far.place('tour_boat_m', site.free(bx, 0, bz, turn + (random() - 0.5) * 0.12), options);
  }
  for (let i = 0; i < 8; i++) {
    const end = i < 4 ? -1 : 1;
    const [kx, kz] = at(end * (13.4 + (i % 4) * 1.05), 0.4 + random() * 0.8);
    far.place(i % 3 === 1 ? 'kayak_b' : 'kayak_a', site.free(kx, 0, kz, turn + (random() - 0.5) * 0.2), options);
  }

  if (!site.landed) return;
  const landing = at(2.3, -9.6);
  const way = findWay(site, [...FOOTPATH, landing]);
  const shape = kit.shape();
  trail(shape, site, way, 1.5);
  const seen = way.filter((_, i) => i % 12 === 0).map(([a, b]) => new Vector3(a, site.land(a, b) + 1, b));
  kit.raise('mapileng-footpath', shape, { batch: far, area: kit.area(seen), fade: 0.5 });
}

/** A path cut into a steep slope: a level tread of trodden lime, held on its lower side by laid stones. */
function trail(out: ShapeBuilder, site: Site, way: readonly Ground2[], width: number): void {
  let before: { tread: [Point, Point]; feet: [Point, Point] } | null = null;
  for (const p of walk(way, 4)) {
    const at = (k: number, y: number | null): Point => {
      const [x, z] = [p.x - p.dz * k * width, p.z + p.dx * k * width];
      return [x, y ?? site.land(x, z) - 0.8, z];
    };
    const y = Math.max(site.land(p.x, p.z), site.land(p.x - p.dz * 0.8, p.z + p.dx * 0.8), site.land(p.x + p.dz * 0.8, p.z - p.dx * 0.8)) + 0.3;
    const now = { tread: [at(-0.5, y), at(0.5, y)] as [Point, Point], feet: [at(-0.75, null), at(0.75, null)] as [Point, Point] };
    if (before) {
      out.quad(before.tread[0], before.tread[1], now.tread[1], now.tread[0], PALE);
      out.quad(now.feet[0], before.feet[0], before.tread[0], now.tread[0], DRY, [0.7, 0.7, 1, 1]);
      out.quad(before.feet[1], now.feet[1], now.tread[1], before.tread[1], DRY, [0.7, 0.7, 1, 1]);
    }
    before = now;
  }
}
