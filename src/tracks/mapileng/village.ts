import { Color, Vector3 } from 'three';
import type { Area } from '../../world/landmarks/batch';
import type { Kit } from '../../world/landmarks/kit';
import { lane, steps, type Point, type ShapeBuilder } from '../../world/landmarks/shapes';
import type { Ground2 } from '../../world/plans/flora';
import { createRandom } from '../../world/road/noise';
import { ALTAR, beside, facing, FIELD_EDGES, inYard, LANES, PLOTS, POLES, RIDGE, STALL, STONE_FIELDS, STONE_VILLAGE, type Plot, type Street } from './layout';
import type { Plume } from './smoke';
import { COPING, DRY, hold, Mason, TRODDEN, type RunOptions } from './stonework';

/** Half the opening of a gate. */
const GATE = 1.25;
/** The houses stand this far behind the middle of their yards. */
const BACK = -1.3;

/** Bản Đá and the hamlet of Nương Đá: houses, yards, fences, fields, the line that brings them light. Returns where smoke rises. */
export function placeVillages(kit: Kit): Plume[] {
  const random = createRandom(1959);
  const mason = new Mason(kit, random);
  const plumes: Plume[] = [];
  const levels = PLOTS.map((plot) => levelOf(kit, plot));
  const ground: ShapeBuilder = kit.shape();
  PLOTS.forEach((plot, i) => {
    const plume = placePlot(kit, mason, random, plot, levels[i], ground);
    if (plume) plumes.push(plume);
  });
  const shared = [STONE_VILLAGE, STONE_FIELDS, RIDGE].map((street) => {
    const at = (s: number, d: number, up: number): Vector3 => {
      const [x, z] = beside(street, s, d);
      return new Vector3(x, kit.site.land(x, z, roadHeight(kit, s)) + up, z);
    };
    if (street === RIDGE) return kit.area([at(1446, 13, 1), at(1490, 14, 1), at(1534, 13, 1), at(1490, 34, 1)]);
    return kit.area(street === STONE_VILLAGE ? [at(-100, 14, 2), at(0, 14, 2), at(100, 14, 2), at(220, 14, 2), at(60, -40, 6)] : [at(3080, 13, 2), at(3200, 13, 2), at(3400, 13, 2), at(3300, 60, 6)]);
  });
  for (const { street, points } of LANES) lane(ground, kit.site, points.map(([s, d]) => beside(street, s, d)), 1.5, TRODDEN, { step: 2.5, lift: 0.07, designed: roadHeight(kit, points[0][0]) });
  kit.raise('mapileng-yards', ground, { area: kit.open });

  // Edges of the fields.
  const taken = (x: number, z: number): boolean => PLOTS.some((p) => {
    const [cx, cz] = beside(p.street, p.s, p.d);
    const { fx, fz } = p.street;
    return Math.abs((x - cx) * fx + (z - cz) * fz) < p.half[0] + 1.6 && Math.abs(-(x - cx) * fz + (z - cz) * fx) < p.half[1] + 1.2;
  });
  // Where people walk there is a gap, too.
  const trodden = (street: Street, s: number, d: number): boolean => LANES.some((lane) => lane.street === street && lane.points.slice(1).some(([s1, d1], i) => {
    const [s0, d0] = lane.points[i];
    const t = Math.min(1, Math.max(0, ((s - s0) * (s1 - s0) + (d - d0) * (d1 - d0)) / ((s1 - s0) ** 2 + (d1 - d0) ** 2)));
    return Math.hypot(s0 + (s1 - s0) * t - s, d0 + (d1 - d0) * t - d) < 1.9;
  }));
  FIELD_EDGES.forEach(({ street, from, to, rows, across, gaps }) => {
    const foot = (x: number, z: number): number => kit.site.land(x, z, roadHeight(kit, stationOn(street, x, z)) - 0.5);
    const options: RunOptions = {
      area: shared[street === STONE_VILLAGE ? 0 : street === STONE_FIELDS ? 1 : 2], detail: 0.42,
      open: (x, z) => {
        const s = stationOn(street, x, z);
        const d = -(x - street.x) * street.fz + (z - street.z) * street.fx;
        return taken(x, z) || trodden(street, s, d) || gaps.some(([gs, gd, half]) => Math.abs(d - gd) < 3 && Math.abs(s - gs) < half);
      },
    };
    // Old edges wander: no row is a straight line.
    const bow = (s: number, d: number): Ground2 => beside(street, s, d + (d > 20 ? 1.8 : 0.35) * Math.sin(s * 0.047 + d));
    for (const d of rows) for (let s = from; s < to; s += 14) mason.run('row', bow(s, d), bow(Math.min(to, s + 14), d), foot, options);
    for (const s of across) {
      const [near, far] = [rows[0], rows[rows.length - 1]];
      const lean = (random() - 0.5) * 5;
      const at = (d: number): Ground2 => beside(street, s + (lean * (d - near)) / (far - near), d);
      for (let d = near + 0.6; d < far - 4; d += 12) mason.run('row', at(d), at(Math.min(far - 0.6, d + 12)), foot, options);
    }
  });

  for (const line of POLES) powerLine(kit, line);

  const altar = kit.site.onLand(ALTAR[0], ALTAR[1], facingRoad(STONE_VILLAGE, 1) - 0.5, 0.5, { designed: roadHeight(kit, 196) - 1, lift: 0.12 });
  kit.near.place('altar', altar, { area: kit.areaAt(196) });
  placeStall(kit);
  return plumes;
}

const roadHeight = (kit: Kit, s: number): number => {
  const p = { x: 0, y: 0, z: 0 };
  kit.path.toWorld(s, 0, p);
  return p.y;
};
const stationOn = ({ s, x: x0, z: z0, fx, fz }: Street, x: number, z: number): number => s + (x - x0) * fx + (z - z0) * fz;
/** Angle of something that looks to the road from one side of it. */
const facingRoad = ({ fx, fz }: Street, side: 1 | -1): number => Math.atan2(fz * side, -fx * side);

/** The yard lies where the land was levelled for it. */
function levelOf(kit: Kit, plot: Plot): number {
  const designed = roadHeight(kit, plot.s) + plot.rise;
  let sum = 0;
  const spots = [[0, 0], [-4, 0], [4, 0], [0, -3], [0, 3]] as const;
  for (const [u, v] of spots) {
    const [x, z] = inYard(plot, u, v);
    sum += kit.site.land(x, z, designed);
  }
  return sum / spots.length;
}

function placePlot(kit: Kit, mason: Mason, random: () => number, plot: Plot, level: number, ground: ShapeBuilder): Plume | null {
  const { near, site } = kit;
  const turn = facing(plot);
  const [hu, hv] = plot.half;
  const ridge = (u: number): Vector3 => {
    const [x, z] = inYard(plot, plot.shift + u, BACK);
    return new Vector3(x, level + 5.2, z);
  };
  const area: Area = kit.area([ridge(-6), ridge(0), ridge(6)]);
  const shade = 0.94 + random() * 0.16;
  const [hx, hz] = inYard(plot, plot.shift, BACK);
  near.place(plot.house, site.free(hx, level + 0.02, hz, turn + plot.askew), { area, detail: 0.55, tint: new Color(shade * (1 + random() * 0.05), shade, shade * (0.95 + random() * 0.05)) });
  for (const [model, u, v, degrees] of plot.things) {
    const [x, z] = inYard(plot, u, v);
    near.place(model, site.free(x, level + 0.02, z, turn + (degrees * Math.PI) / 180), { area, detail: 0.7 });
  }

  // The four corners of the yard, none of them quite where a surveyor would put it.
  const bend = (): number => (random() - 0.6) * 0.7;
  const corners: Ground2[] = ([[-1, 1], [1, 1], [1, -1], [-1, -1]] as const).map(([a, b]) => inYard(plot, a * (hu + bend()), b * (hv + bend())));
  const [front, end, back, start] = [0, 1, 2, 3].map((i) => [corners[i], corners[(i + 1) % 4]] as const);
  const f: Ground2 = [Math.sin(turn), Math.cos(turn)];
  const e: Ground2 = [Math.cos(turn), -Math.sin(turn)];
  const sides: [readonly [Ground2, Ground2], Ground2][] = [[front, f], [end, e], [back, [-f[0], -f[1]]], [start, [-e[0], -e[1]]]];
  const options: RunOptions = { area, detail: 0.5, broken: 0.07 };
  const drops = sides.map(([[a, b], out]) => hold(ground, kit, a, b, level, out));
  const gateSide = plot.gate === 'end' ? 1 : 0;
  sides.forEach(([[a, b], out], i) => {
    // A slope that stands above the yard is its own fence; only towards the road one runs along the rim.
    const cut = drops[i] < -0.5;
    if (cut && i !== 0) return;
    const rim = (x: number, z: number): number => (cut ? site.land(x, z, level + 0.6) : level);
    const shift = cut ? 1.1 : 0;
    const at = (t: number): Ground2 => [a[0] + (b[0] - a[0]) * t + out[0] * shift, a[1] + (b[1] - a[1]) * t + out[1] * shift];
    if (i !== gateSide) {
      mason.run('fence', at(0), at(1), rim, options);
      return;
    }
    const way = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const t = plot.gate === 'end' ? 0.3 : 0.5 + Number(plot.gate) / way;
    const [l, r] = [t - GATE / way, t + GATE / way];
    mason.run('fence', at(0), at(l), rim, options);
    mason.run('fence', at(r), at(1), rim, options);
    mason.pier(at(l - 0.2 / way), level, options);
    mason.pier(at(r + 0.2 / way), level, options);
    const g = at(t);
    near.place('gate_plot', site.free(g[0], level + 0.04, g[1], Math.atan2(out[0], out[1])), { area, detail: 0.8 });
    // Trodden ground from the gate to the door.
    if (plot.gate !== 'end') path(ground, [g, inYard(plot, plot.shift * 0.4 + Number(plot.gate) * 0.6, 2.2)], 1.3, level + 0.06);
  });
  corners.forEach((c, i) => {
    if (drops[i] > -0.5 && drops[(i + 3) % 4] > -0.5) mason.pier(c, level, options);
  });
  if (plot.stairs) stairs(kit, plot, level, area);
  if (plot.smoke === undefined) return null;
  const [sx, sz] = inYard(plot, plot.shift + plot.smoke, BACK - 0.6);
  return { x: sx, y: level + 4.7, z: sz, height: 24 + random() * 12 };
}

/** A flat strip of trodden earth. */
function path(shape: ShapeBuilder, [a, b]: readonly [Ground2, Ground2], width: number, y: number): void {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const [ox, oz] = [((-(b[1] - a[1]) / l) * width) / 2, (((b[0] - a[0]) / l) * width) / 2];
  const p = ([x, z]: Ground2, k: number): Point => [x + ox * k, y, z + oz * k];
  shape.quad(p(a, -1), p(a, 1), p(b, 1), p(b, -1), TRODDEN);
}

/** From the gate down to the road: a flight against the terrace wall, then as the ground goes. */
function stairs(kit: Kit, plot: Plot, level: number, area: Area): void {
  const shape = kit.shape();
  const u = Number(plot.gate);
  const from = inYard(plot, u, plot.half[1] + 0.15);
  const to = inYard(plot, u + 0.8, Math.abs(plot.d) - 7.6);
  const y = roadHeight(kit, plot.s);
  const way = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const least = (x: number, z: number): number => level - 0.05 - 0.62 * Math.max(0, Math.hypot(x - from[0], z - from[1]) - 0.5);
  steps(shape, kit.site, [from, to], 1.35, COPING, { ...DRY, shade: 0.8 }, DRY, (x, z) => y + 0.3 + ((level - y - 1.2) * Math.max(0, way - Math.hypot(x - from[0], z - from[1]))) / way, least);
  kit.raise(`mapileng-stairs-${plot.s}`, shape, { area });
}

/** Short poles over the fields with one bundle of cable; every third carries a box, and a stay holds the line where it begins, turns and ends. */
function powerLine(kit: Kit, line: readonly Ground2[]): void {
  const { site, library, cables, near } = kit;
  let before: Vector3[] | null = null;
  line.forEach(([x, z], i) => {
    const a = line[Math.max(0, i - 1)];
    const b = line[Math.min(line.length - 1, i + 1)];
    const end = i === 0 || i === line.length - 1;
    // The front looks back along the line, at the first pole forwards, so that the stay pulls against it.
    const turn = Math.atan2(a[0] - b[0], a[1] - b[1]) + (i === 0 ? Math.PI : 0);
    const model = end ? 'pole_lv_end' : i % 3 === 1 ? 'pole_lv_b' : 'pole_lv_a';
    const m = site.onLand(x, z, turn, 0.3, { designed: 607 });
    near.place(model, m, { area: kit.open, detail: 0.8, fade: 6 });
    const { wires = [], groups = [] } = (library.get(model)?.extras ?? {}) as { wires?: [number, number, number][]; groups?: { sag: number; widths: number[] }[] };
    const points = wires.map(([wx, wy, wz]) => new Vector3(i === 0 ? -wx : wx, wy, wz).applyMatrix4(m));
    points.forEach((p, k) => {
      const from = before?.[k];
      if (from) cables.add(from, p, groups[k].sag * from.distanceToSquared(p), groups[k].widths[0]);
    });
    before = points;
  });
}

/** Where the road leaves the canyon somebody sells honey. */
function placeStall(kit: Kit): void {
  const { site } = kit;
  const { s, d } = STALL;
  const [cx, cz] = beside(STONE_FIELDS, s, d);
  const turn = facingRoad(STONE_FIELDS, 1);
  const at = (u: number, v: number): Ground2 => [cx + Math.cos(turn) * u + Math.sin(turn) * v, cz - Math.sin(turn) * u + Math.cos(turn) * v];
  // A small floor of stones, level with the highest ground under it.
  let level = -Infinity;
  for (const u of [-2.4, 0, 2.4]) for (const v of [-1.9, 0, 1.9]) level = Math.max(level, site.land(...at(u, v), roadHeight(kit, s)));
  const shape = kit.shape();
  const c = [at(-2.6, 2.6), at(2.6, 2.6), at(2.6, -2), at(-2.6, -2)];
  const f: Ground2 = [Math.sin(turn), Math.cos(turn)];
  const e: Ground2 = [Math.cos(turn), -Math.sin(turn)];
  hold(shape, kit, c[0], c[1], level, f, 3);
  hold(shape, kit, c[1], c[2], level, e, 3);
  hold(shape, kit, c[2], c[3], level, [-f[0], -f[1]], 3);
  hold(shape, kit, c[3], c[0], level, [-e[0], -e[1]], 3);
  const q = (p: Ground2): Point => [p[0], level + 0.05, p[1]];
  shape.quad(q(c[0]), q(c[1]), q(c[2]), q(c[3]), { surface: 'track', tint: [0.95, 0.93, 0.9] });
  kit.raise('mapileng-stall-floor', shape, { area: kit.areaAt(s) });
  kit.near.place('stall_honey', site.free(cx, level + 0.05, cz, turn + 0.06), { area: kit.areaAt(s), detail: 0.8 });
}
