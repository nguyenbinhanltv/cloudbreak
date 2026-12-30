import { Color, Matrix4, Vector3 } from 'three';
import type { Kit } from '../../world/landmarks/kit';
import { runPylons } from '../../world/landmarks/roadside';
import type { Area } from '../../world/landmarks/batch';
import type { KeepClear } from '../../world/plans/flora';
import { RoadPath } from '../../world/RoadPath';
import { VinhHy } from '../VinhHy';
import { TOWERS } from './layout';

/** A pole beside the road (s, metres right of the middle), or on the land (x, z). */
type Spot = { s: number; d: number; model: string } | { x: number; z: number };

/** Salt and sun have bleached the poles beside the harbour. */
const BLEACHED = new Color(1.5, 1.46, 1.36);
const STEP = 40;
/** No span over the hills is longer than this; more poles stand in between. */
const REACH = 58;

function along(from: number, to: number, d: number, model = 'pole_line'): Spot[] {
  const n = Math.round((to - from) / STEP);
  return Array.from({ length: n + 1 }, (_, i) => ({ s: from + ((to - from) * i) / n, d, model: i === 0 || i === n ? model.replace('line', 'stay') : model }));
}

const over = (...points: readonly (readonly [number, number])[]): Spot[] => points.map(([x, z]) => ({ x, z }));

/** One line from the start to the village, always on the mountain side. Three times it takes the short way over a hill. */
const LINE: readonly Spot[] = [
  ...along(-132, 690, 13),
  ...over([262, 700], [240, 780], [214, 870], [206, 940]),
  ...along(1190, 2060, 14),
  ...over([330, 1570], [280, 1690], [160, 1900], [170, 2010]),
  ...along(3090, 3910, 14.5),
  ...over([-150, 2870], [-150, 2960]),
  // Along the harbour: concrete poles full of cables, a street lamp on every second one.
  ...Array.from({ length: 16 }, (_, i): Spot => ({ s: 4218 + i * 40, d: 10.8, model: i % 2 ? 'pole_coast_lamp' : i % 6 === 2 ? 'pole_coast_b' : 'pole_coast_a' })),
];

/** What the plants leave free: a metre round every pole, and the feet of the lattice towers. */
export function poleGround(): KeepClear[] {
  const path = new RoadPath(VinhHy);
  const p = { x: 0, y: 0, z: 0 };
  const discs = LINE.map((spot): KeepClear => {
    if ('x' in spot) return { shape: 'disc', x: spot.x, z: spot.z, radius: 0.9 };
    path.toWorld(spot.s, spot.d, p);
    return { shape: 'disc', x: p.x, z: p.z, radius: 0.9 };
  });
  return [...discs, ...TOWERS.map(([x, z]): KeepClear => ({ shape: 'disc', x, z, radius: 5 }))];
}

interface Pole {
  model: string;
  x: number;
  y: number;
  z: number;
  area: Area;
}

interface WireGroup {
  count: number;
  sag: number;
  widths: readonly number[];
}

/** World positions of the insulators, group by group, from left to right as seen along the line. */
function insulators(kit: Kit, model: string, m: Matrix4, dx: number, dz: number): Vector3[][] {
  const { wires = [], groups = [] } = (kit.library.get(model)?.extras ?? {}) as { wires?: number[][]; groups?: WireGroup[] };
  // Wires that hang above each other keep their order from top to bottom.
  const points = wires.map(([x, y, z]) => new Vector3(x, y, z).applyMatrix4(m));
  let from = 0;
  return groups.map(({ count }) => points.slice(from, (from += count)).sort((a, b) => Math.round(((a.z - b.z) * dx - (a.x - b.x) * dz) * 0.5) || b.y - a.y));
}

/** Sets up the power line and hangs its wires. Returns where the poles of the village carry theirs, for the houses. */
export function placePoles(kit: Kit): Vector3[] {
  const { path, site, near, library, cables } = kit;
  const poles: Pole[] = [];
  const p = new Vector3();
  const add = (x: number, z: number, model: string): void => {
    const s = path.nearest(x, z, 400)?.s;
    poles.push({ model, x, z, y: site.land(x, z, 3) - 0.15, area: s === undefined ? kit.open : kit.areaAt(s) });
  };
  let flying = false;
  for (const spot of LINE) {
    const land = 'x' in spot;
    if (land && !site.landed) continue;
    if (land) p.set(spot.x, 0, spot.z);
    else path.toWorld(spot.s, spot.d, p);
    const last = poles[poles.length - 1];
    if (last && (land || flying)) {
      const n = Math.ceil(Math.hypot(p.x - last.x, p.z - last.z) / REACH);
      for (let i = 1; i < n; i++) add(last.x + ((p.x - last.x) * i) / n, last.z + ((p.z - last.z) * i) / n, 'pole_line');
    }
    if (land) add(p.x, p.z, 'pole_stay');
    else poles.push({ model: spot.model, x: p.x, z: p.z, y: site.ground(spot.s, spot.d) - 0.12, area: kit.areaAt(spot.s) });
    flying = land;
  }

  const taps: Vector3[] = [];
  let before: Vector3[][] | null = null;
  poles.forEach((pole, i) => {
    const a = poles[i - 1] ?? pole;
    const b = poles[i + 1] ?? pole;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    // Lamps reach out over the road, which lies left of the line.
    const asset = library.get(pole.model);
    const lamp = asset && kit.lamps.of(asset)[0];
    const m = site.free(pole.x, pole.y, pole.z, Math.atan2(-dx, -dz) + (lamp && lamp[0] > 0 ? Math.PI : 0));
    near.place(pole.model, m, { area: pole.area, detail: 1.3, tint: pole.model.startsWith('pole_coast') ? BLEACHED : undefined });
    const wires = insulators(kit, pole.model, m, dx, dz);
    const groups = (asset?.extras.groups ?? []) as WireGroup[];
    if (before) {
      wires.forEach((points, g) => points.forEach((to, k) => {
        const from = before![g]?.[k];
        if (!from) return;
        const length = from.distanceTo(to);
        cables.add(from, to, Math.min(groups[g].sag * length * length, length * 0.03), groups[g].widths[Math.min(k, groups[g].widths.length - 1)]);
      }));
    }
    if (pole.model.startsWith('pole_coast') && wires[2]) taps.push(wires[2][0]);
    before = wires;
  });
  runPylons(kit, TOWERS);
  return taps;
}
