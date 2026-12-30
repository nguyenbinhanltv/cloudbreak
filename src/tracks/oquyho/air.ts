import { Matrix4, Vector3 } from 'three';
import { crest, runStations, signOf } from '../../world/landmarks/verge';
import type { Kit } from '../../world/landmarks/kit';
import type { RoadsideSet } from '../../world/plans/landmarks';
import type { Yard } from './ground';
import { local } from './ground';
import { BLINK, EMBER, Glow } from './glow';
import { HEARTHS, HOMES } from './hamlet';
import { wallMarks } from './roadside';
import { Smoke, type Plume } from './smoke';

/** What glows, smokes and drifts: lights in the fog, reflectors, the breath of kettles and hearths, clouds over the road. */

const WARM = [1, 0.56, 0.2] as const;
const AMBER = [1, 0.36, 0.03] as const;
const RED = [1, 0.035, 0.02] as const;
const COALS = [1, 0.2, 0.03] as const;

type Model = readonly [name: string, act: (toWorld: Matrix4) => void];

/** Calls back for every model of a name that stands in the near batch. */
function eachOf(kit: Kit, models: readonly Model[]): void {
  kit.near.forEach((asset, matrix) => {
    const name = asset.name.split('|')[0];
    for (const [wanted, act] of models) if (wanted === name) act(matrix);
  });
}

export function placeLights(kit: Kit, set: RoadsideSet): void {
  const { path, site } = kit;
  const glow = new Glow(kit);
  const p = new Vector3();
  const lamp = (m: Matrix4, x: number, y: number, z: number, color: readonly [number, number, number], radius: number, behaviour?: number): void => glow.lamp(p.set(x, y, z).applyMatrix4(m), color, radius, behaviour);
  eachOf(kit, [
    // Two lamps of the start burn in the fog, one on each side of the road.
    ['gantry_start', (m) => { lamp(m, -4.4, 8.5, 1.14, WARM, 1.5); lamp(m, 4.4, 8.5, 1.14, WARM, 1.5); }],
    ['fog_board', (m) => lamp(m, 0, 3.12, 0.06, AMBER, 0.62, BLINK)],
    ['stall_grill', (m) => {
      lamp(m, -0.3, 1.86, 0.55, WARM, 0.85);
      for (const x of [-1.05, -0.45, 0.15]) lamp(m, x, 0.8, 1.04, COALS, 0.3, EMBER);
    }],
    ['stall_tea', (m) => lamp(m, 0.1, 1.88, 0.35, WARM, 0.8)],
    ['ranger', (m) => lamp(m, 2.1, 1.95, 2.95, WARM.map((c) => c * 0.3) as [number, number, number], 1.5)],
    // The hamlet is awake: a bulb under the eaves on both sides of every door.
    ...['mong_a', 'mong_b', 'mong_c'].map((name): Model => [name, (m) => { lamp(m, -1.5, 1.9, 2.9, WARM, 0.75); lamp(m, 2, 1.9, 2.9, WARM, 0.75); }]),
  ]);

  // The reflectors look towards the arriving car, turned a little to the road.
  const face = new Vector3();
  const look = (s: number, side: number, turn: number): Vector3 => {
    const h = site.heading(s) + side * turn;
    return face.set(Math.sin(h), 0, Math.cos(h));
  };
  for (const run of set.posts) {
    if (run.model !== 'fog_post') continue;
    const side = signOf(run.side);
    for (const s of runStations(run)) {
      const c = crest(path, s, run.side);
      const d = side * (site.edge(s, side) + c.out + 0.04);
      path.toWorld(s, d, p);
      p.y = site.ground(s, d) + (c.wall ? -0.1 : 0.3) + 0.89;
      const f = look(s, side, 0.12);
      p.addScaledVector(f, 0.12);
      glow.reflector(p, f, RED, 0.2);
    }
  }
  for (const { s, side: name, post } of wallMarks(path)) {
    const side = signOf(name);
    const d = side * (site.edge(s, side) + (post ? -0.22 : path.wallHeight(s, name) * 0.03 - 0.02));
    path.toWorld(s, d, p);
    const m = site.beside(s, d, { turn: post ? 0 : (-side * Math.PI) / 2 });
    if (post) kit.near.place('fog_post', m.setPosition(p.x, p.y - 0.02, p.z), { area: kit.areaAt(s), fade: 5 });
    else kit.near.place('wall_eye', m.setPosition(p.x, p.y + 0.9, p.z), { area: kit.areaAt(s), fade: 7, detail: 0.7 });
    const f = look(s, side, post ? 0.12 : 0.3);
    p.y += post ? 0.87 : 0.9;
    p.addScaledVector(f, 0.11);
    glow.reflector(p, f, RED, post ? 0.2 : 0.17);
  }
  glow.light();
}

/** Where clouds creep over the asphalt: beside the full bowl behind the notch, and along the shore at the end. */
const RAGS = [1548, 1571, 1592, 1618, 1647, 3722, 3751, 3778, 3806, 3829, 3858, 3884, 3899, 3917, 3936, 3961] as const;

const SMOKE = [0.62, 0.6, 0.58] as const;
const STEAM = [0.92, 0.93, 0.94] as const;

export function placeSmoke(kit: Kit, yards: readonly Yard[]): void {
  const { path, library } = kit;
  const smoke = new Smoke(kit);
  const p = new Vector3();
  const from = (m: Matrix4, x: number, y: number, z: number, plume: Omit<Plume, 'at'>): void => smoke.add({ ...plume, at: p.set(x, y, z).applyMatrix4(m).clone() });
  eachOf(kit, [
    ['stall_grill', (m) => {
      from(m, -0.45, 0.95, 1.02, { rise: 3.2, drift: 0.5, size: [0.55, 0.6], grow: 4.2, life: 6.5, count: 15, dense: 0.34, tint: SMOKE });
    }],
    ['stall_tea', (m) => {
      for (const x of [-1.2, 0.75]) from(m, x, 1.4, -0.55, { rise: 1.2, drift: 0.35, size: [0.22, 0.34], grow: 3.4, life: 2.6, count: 8, dense: 0.4, tint: STEAM });
    }],
    ['ranger', (m) => {
      const [x, y, z] = library.get('ranger')!.extras.smoke as readonly number[];
      from(m, x, y, z, { rise: 4, drift: 0.7, size: [0.4, 0.5], grow: 6, life: 9, count: 13, dense: 0.24, tint: SMOKE });
    }],
  ]);
  // Three hearths of the hamlet: the smoke seeps through the shingles under the ridge and drifts off over the clouds.
  for (const i of HEARTHS) {
    const home = HOMES[i];
    const extras = library.get(home.model)?.extras.smoke as readonly number[] | undefined;
    if (!extras || !yards[i]) continue;
    const [x, z] = local(yards[i], extras[0] * home.scale[0], extras[2] * home.scale[2] - home.back);
    smoke.add({ at: p.set(x, yards[i].y + extras[1] * home.scale[1], z).clone(), rise: 7, drift: 0.85, size: [1.2, 1], grow: 6.5, life: 14, count: 26, dense: 0.24, tint: STEAM });
  }
  // Rags of cloud creep over the road, knee-high, one every few seconds; none hides what comes.
  const wind = kit.ctx.world.wind ?? { x: 1.6, z: 0.7 };
  const speed = 1.7;
  const life = 15;
  const l = Math.hypot(wind.x, wind.z);
  for (const [i, s] of RAGS.entries()) {
    path.toWorld(s, 0.6 + 1.5 * Math.sin(i * 2.4), p);
    const { x, y, z } = p;
    // They reach the middle of the road at the middle of their life.
    p.x -= (wind.x / l) * speed * life * 0.5;
    p.z -= (wind.z / l) * speed * life * 0.5;
    // They follow grade and camber: where the road cut through a rag one would see a straight edge.
    const between = (s0: number, d0: number, s1: number, d1: number): Vector3 => {
      const [from, to] = [new Vector3(), new Vector3()];
      path.toWorld(s0, d0, from);
      path.toWorld(s1, d1, to);
      return to.sub(from);
    };
    const along = between(s - 6, 0, s + 6, 0);
    const across = between(s, -5, s, 5);
    const det = along.x * across.z - along.z * across.x;
    const slope = [(along.y * across.z - along.z * across.y) / det, (along.x * across.y - along.y * across.x) / det] as const;
    p.y = y + 0.05 + slope[0] * (p.x - x) + slope[1] * (p.z - z);
    // From the barrier line on one side to that on the other: beyond it stand banks and walls.
    const { shoulder } = path.def;
    const [left, right] = [new Vector3(), new Vector3()];
    path.toWorld(s, -path.lookup(path.halfLeft, s) - shoulder, left);
    path.toWorld(s, path.lookup(path.halfRight, s) + shoulder, right);
    const wide = Math.hypot(right.x - left.x, right.z - left.z);
    const way = [(right.x - left.x) / wide, (right.z - left.z) / wide] as const;
    const strip = { across: way, middle: ((left.x + right.x) * way[0] + (left.z + right.z) * way[1]) / 2, half: wide / 2 };
    smoke.add({ at: p.clone(), rise: 0, drift: speed, size: [10, 2.1], grow: 1.5, life, count: 2, dense: 0.34, tint: STEAM, spread: 7, slope, strip });
  }
  smoke.light();
}

