import { Vector3, type Matrix4 } from 'three';
import type { Side } from '../../tracks/types';
import type { FlagRow, PoleSpot, RoadsideSet, RoadThing } from '../plans/landmarks';
import type { Ground2 } from '../plans/flora';
import type { Asset } from './library';
import type { Kit } from './kit';
import { boardStations, crest, FOOT, poleOut, RAMP_BOARDS, runStations, signOf, tallWall } from './verge';

/** Pixels below which the smallest things disappear. */
const SMALL = 5;
const FAINT = 9;

/** Insulators of a pole that carry the same kind of wire: how many, their sag per square metre of span, thickness in metres. */
interface WireGroup {
  count: number;
  sag: number;
  widths: readonly number[];
}

/** For models without `groups` in their extras, by the beginning of their name: power and low voltage with a telephone cable. */
const WIRES: Readonly<Record<string, readonly WireGroup[]>> = {
  pole: [{ count: 3, sag: 0.00046, widths: [0.016] }, { count: 2, sag: 0.0006, widths: [0.03, 0.022] }],
  pylon: [{ count: 5, sag: 0.0001, widths: [0.035] }],
};

const FLAGS = ['feather_red', 'feather_white', 'feather_dark'];
const QUARTER = Math.PI / 2;

interface Look {
  lift?: number;
  turn?: number;
  scale?: number;
  /** Turns a board towards the driver who is still that many metres away. */
  look?: number;
  fade?: number;
  detail?: number;
}

/** Everything small that stands along the road. */
export function placeRoadside(kit: Kit, set: RoadsideSet): void {
  const { path, site, near, library, areaAt } = kit;
  const put = (model: string, s: number, side: Side, out: number, o: Look = {}): void => {
    const turn = (o.turn ?? 0) + (o.look ? site.heading(s - o.look) - site.heading(s) : 0);
    near.place(model, site.beside(s, signOf(side) * (site.edge(s, signOf(side)) + out), { lift: o.lift, turn, scale: o.scale }), { area: areaAt(s), fade: o.fade, detail: o.detail });
  };

  for (const { sign, s, side = 'right', out, plate } of set.signs) {
    const c = crest(path, s, side);
    if (out === undefined && tallWall(path, s, side)) put(signModel(kit, sign, plate), s, side, FOOT, { look: 30 });
    else put(signModel(kit, sign, plate), s, side, out ?? Math.max(0.9, c.out), { lift: c.lift, look: 30 });
  }
  const boards: [number, Side][] = [];
  for (const b of set.curves) {
    // The arrow points into the bend: away from the side the board stands on.
    const model = `chevron${b.red ? '_red' : ''}_${b.side === 'right' ? 'l' : 'r'}`;
    const stations = boardStations(b);
    const tall = stations.some((s) => tallWall(path, s, b.side));
    for (const s of stations) {
      const c = crest(path, s, b.side);
      const tight = Math.min(26, 7 / Math.sqrt(Math.abs(path.curvatureAt(s)) + 0.02) + 8);
      // On brackets, turned out of the wall towards the road.
      if (tall && c.wall) put(`wall_${model}`, s, b.side, FOOT, { lift: 0.25, look: tight, turn: signOf(b.side) * 0.6 });
      else put(model, s, b.side, c.out, { lift: c.wall ? -0.42 : 0.1, look: tight });
      boards.push([s, b.side]);
    }
  }
  for (const p of set.posts) {
    for (const s of runStations(p)) {
      if (boards.some(([b, side]) => side === p.side && Math.abs(b - s) < 4)) continue;
      const c = crest(path, s, p.side);
      put(p.model ?? 'guidepost', s, p.side, c.out + 0.04, { lift: c.wall ? -0.1 : 0.3, fade: SMALL });
    }
  }
  for (const stone of set.stones) {
    const { s, side = 'right' } = stone;
    const c = crest(path, s, side);
    if ('km' in stone) put(stoneModel(kit, stone.km), s, side, 0.85, { lift: 0.34, scale: 1.1 });
    // Nobody carries a stone up a rock face.
    else if (c.wall <= 2.4) put(`h${stone.hundred}`, s, side, Math.max(0.66, c.out), { lift: c.wall ? 0 : 0.48, scale: 1.35, fade: SMALL });
  }
  for (const { s, side, out } of set.mirrors) put('mirror', s, side, out ?? (tallWall(path, s, side) ? FOOT : crest(path, s, side).out + 0.1), { look: 34, lift: -0.05 });
  for (const s of set.ramps) for (const far of RAMP_BOARDS) put(`ramp${far}`, s - far, 'right', 1.0, { lift: 0.25, look: 26 });

  // Grates over the channel at the foot of the walls.
  for (const { side, from, to, step } of set.grates) {
    const k = signOf(side);
    for (let s = from; s < to; s += step) {
      if (path.wallHeight(s, side) < 1.4 || path.wallHeight(s + 1, side) < 1.4) continue;
      near.place('grate', site.beside(s, k * (site.edge(s, k) - 0.42), { lift: 0.018, banked: true }), { area: areaAt(s), fade: FAINT });
    }
  }

  for (const line of set.lines) runLine(kit, line);
  for (const line of set.pylons) runPylons(kit, line);
  for (const thing of set.things) putThing(kit, thing);
  for (const row of set.flags) flagRow(kit, row);
  for (const { side, from, to } of set.bunting) {
    for (let s = from; s < to; s += 8) put('bunting', s, side, 0.8, { turn: QUARTER, lift: 0.2 });
  }
  const c = new Vector3();
  for (const { model, s, pictures } of set.gantries) {
    path.toWorld(s, 0, c);
    near.place(pictures ? library.variant(model, pictures) : model, site.free(c.x, c.y, c.z, site.heading(s)), { area: areaAt(s), detail: 0.8 });
  }
}

/** Signs are printed on a blank of the right shape, or have a model of their own. */
function signModel({ library }: Kit, sign: string, plate?: string): string {
  const shape = sign.startsWith('w') ? 'triangle' : sign.startsWith('p') ? 'round' : 'board';
  // Without a sheet of the place's own the common sign for either hand has to do: w202 for w202a and w202b.
  const known = [sign, sign.replace(/[a-z]$/, '')].find((n) => library.hasPicture(n)) ?? sign;
  if (plate && library.has(`sign_${shape}_plate`)) return library.variant(`sign_${shape}_plate`, { face: known, plate });
  if (library.has(known)) return known;
  return library.has(`sign_${shape}`) ? library.variant(`sign_${shape}`, { face: known }) : sign.replace(/[a-z]$/, '');
}

function stoneModel({ library }: Kit, km: number): string {
  return library.has(`km${km}`) ? `km${km}` : library.variant('milestone', { km: `km${km}` });
}

/** Puts a single thing beside the road. */
export function putThing(kit: Kit, thing: RoadThing): number {
  const { path, site, near, library } = kit;
  const { s, side, model, scale, detail } = thing;
  // Street lamps reach out over the road from either side.
  const turn = thing.turn ?? (side === 'left' && library.get(model)?.extras.overRoad ? Math.PI : undefined);
  const k = signOf(side);
  const out = thing.out ?? crest(path, s, side).out;
  const d = k * (site.edge(s, k) + out);
  let lift = thing.lift ?? 0;
  if (thing.pad) {
    const [half, front, back] = thing.pad;
    let top = -Infinity;
    for (let a = -half; a <= half; a += 2) for (let b = -front; b <= back; b += 2) top = Math.max(top, site.ground(s + a, d + k * b));
    lift += top - site.ground(s, d) - 0.04;
  }
  return near.place(thing.pictures ? library.variant(model, thing.pictures) : model, site.beside(s, d, { lift, turn, scale }), { area: kit.areaAt(s), detail });
}

function flagRow(kit: Kit, { side, from, to, step, models = FLAGS, out, lift, turn }: FlagRow): void {
  runStations({ side, from, to, step }).forEach((s, i) => {
    const wall = kit.path.wallHeight(s, side) > 0.4;
    putThing(kit, { model: models[i % models.length], s, side, out: out ?? (wall ? 1.25 : 0.95), lift: lift ?? (wall ? -0.1 : 0.15), turn: turn ?? (side === 'left' ? 0.35 : -0.35) });
  });
}

/** Sets up poles beside the road and hangs the wires between them. */
export function runLine(kit: Kit, line: readonly PoleSpot[]): void {
  const { path, site } = kit;
  const spots = line.map((pole) => {
    const { s, side } = pole;
    const d = signOf(side) * (site.edge(s, signOf(side)) + (pole.out ?? poleOut(path, s, side)));
    const p = new Vector3();
    path.toWorld(s, d, p);
    p.y = site.ground(s, d) - 0.12;
    return { ...pole, p };
  });
  string(kit, spots.map(({ model, p, side, s }) => {
    // Lamps reach out over the road.
    const asset = kit.library.get(model);
    const lamp = asset && kit.lamps.of(asset)[0];
    return { model, x: p.x, z: p.z, flip: !!lamp && lamp[0] * signOf(side) > 0.3, stand: (turn: number) => site.free(p.x, p.y, p.z, turn), place: { area: kit.areaAt(s), detail: 1.6 } };
  }));
}

/** High-voltage line across the land, world x and z of its pylons. */
export function runPylons(kit: Kit, line: readonly Ground2[], model = 'pylon'): void {
  if (!kit.site.landed) return;
  string(kit, line.map(([x, z]) => ({ model, x, z, stand: (turn: number) => kit.site.onLand(x, z, turn, 2.3, { lift: 0.25 }), place: { area: kit.open, detail: 0.8 } })));
}

interface Support {
  model: string;
  x: number;
  z: number;
  flip?: boolean;
  stand(turn: number): Matrix4;
  place: { area: Kit['open']; detail: number };
}

function string(kit: Kit, line: readonly Support[]): void {
  let previous: Vector3[] | null = null;
  line.forEach((it, i) => {
    const before = line[i - 1] ?? it;
    const after = line[i + 1] ?? it;
    const dx = after.x - before.x;
    const dz = after.z - before.z;
    // Front (+Z) looks back along the line, so -Z runs forward.
    const m = it.stand(Math.atan2(-dx, -dz) + (it.flip ? Math.PI : 0));
    kit.near.place(it.model, m, it.place);
    const asset = kit.library.get(it.model);
    if (!asset) return;
    const groups = wireGroups(asset);
    const wires = wirePoints(asset, groups, m, dx, dz);
    let k = 0;
    for (const { count, sag, widths } of groups) {
      for (let j = 0; j < count; j++, k++) {
        const from = previous?.[k];
        const to = wires[k];
        if (from && to) kit.cables.add(from, to, sag * from.distanceToSquared(to), widths[Math.min(j, widths.length - 1)]);
      }
    }
    previous = wires;
  });
}

function wireGroups(asset: Asset): readonly WireGroup[] {
  return (asset.extras.groups as WireGroup[] | undefined) ?? WIRES[asset.name.split('_')[0]] ?? [];
}

/** World positions of the insulators, sorted from left to right as seen along the line, group by group. */
function wirePoints(asset: Asset, groups: readonly WireGroup[], m: Matrix4, dx: number, dz: number): Vector3[] {
  const raw = (asset.extras.wires ?? []) as number[][];
  const points = raw.map((w) => new Vector3(w[0], w[1], w[2]).applyMatrix4(m));
  const across = (p: Vector3): number => -p.x * dz + p.z * dx;
  const out: Vector3[] = [];
  let from = 0;
  for (const { count } of groups) {
    out.push(...points.slice(from, from + count).sort((a, b) => across(a) - across(b)));
    from += count;
  }
  return out;
}
