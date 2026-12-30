import { Color, Matrix4, Vector3 } from 'three';
import type { Area } from '../../world/landmarks/batch';
import type { Kit } from '../../world/landmarks/kit';
import { createRandom } from '../../world/road/noise';
import { ALONG, APART, KNEES, onLine, pipeSlope, pipeY, plan, STAND, TRESTLES, UNDER_ROAD, type Knee } from './pipes';

/** Length of the modelled pieces, metres (blender/environments/landmarks/places/ngoanmuc/pipes.py). */
const BAY = 12;
const STEPS = { run: 6, rise: 2.04 };
/** From the axis of the pipes down to the underside of their shoes, square to the slope. */
const SHOE = 1.46;
const PANEL = 3;
/** Metres of pipe that a block, a wall or a bend takes on each side of the knee. */
const TAKES = { block: 1.5, wall: -0.6, bend: 1.6 } as const;
const PIPES = ['pipe_a', 'pipe_b', 'pipe_c', 'pipe_d'];

/** A piece that lies in a slope: +Z of the model runs downhill, X to the east. `long` stretches it along the line. */
function sloped(x: number, y: number, z: number, slope: number, long = 1): Matrix4 {
  const [c, s] = [Math.cos(slope), Math.sin(slope)];
  const down = new Vector3(ALONG[0] * c, -s, ALONG[1] * c);
  const east = new Vector3(ALONG[1], 0, -ALONG[0]);
  const up = new Vector3().crossVectors(down, east);
  return new Matrix4().makeBasis(east, up, down.multiplyScalar(long)).setPosition(x, y, z);
}

/** An upright piece whose front looks down the line; `rise` and `run` stretch a flight of steps. */
function upright(x: number, y: number, z: number, rise = 1, run = 1): Matrix4 {
  return new Matrix4().makeBasis(new Vector3(ALONG[1], 0, -ALONG[0]), new Vector3(0, rise, 0), new Vector3(ALONG[0] * run, 0, ALONG[1] * run)).setPosition(x, y, z);
}

/** The two pipes from the valve house to the machine hall with everything that carries them and what lies beside them. */
export function buildPenstocks(kit: Kit): void {
  const { near, terrain, site } = kit;
  const random = createRandom(4117);
  const ground = (u: number, v: number): number => {
    const [x, z] = plan(u, v);
    return site.landed ? terrain.heightAt(x, z) : pipeY(u) - STAND;
  };
  const tone = (least: number, most: number): Color => new Color().setScalar(least + (most - least) * random());
  /** White paint against the copper light: a little cooler than the cream of the picture, so that the shaded undersides stay white too. */
  const white = (): Color => tone(1.0, 1.08).multiply(new Color(1, 1.03, 1.14));

  for (let i = 0; i + 1 < KNEES.length; i++) {
    const [a, b] = [KNEES[i], KNEES[i + 1]];
    const slope = Math.atan2(a.y - b.y, b.u - a.u);
    const cos = Math.cos(slope);
    // The crown of the pipes every 15 m is what a hill has to hide before the piece is left out.
    const crown: Vector3[] = [];
    for (let u = a.u; u < b.u + 7; u += 15) {
      const [x, z] = plan(Math.min(u, b.u), 0);
      crown.push(new Vector3(x, pipeY(Math.min(u, b.u)) + 1.2, z));
    }
    const area = kit.area(crown);
    if (a.kind === 'block') block(kit, a, area);

    const from = a.u + TAKES[a.kind] * (a.kind === 'bend' ? cos : 1);
    const to = b.u - TAKES[b.kind] * (b.kind === 'bend' ? cos : 1);
    const towers = TRESTLES.filter((u) => u > a.u && u < b.u);
    const free = a.kind === 'block' && b.kind === 'bend';
    // Where a bay ends stands a ring support: on trestles, on both sides of a bridge, else every 12 m.
    const cut = (u0: number, u1: number): number[] => {
      const n = Math.max(1, Math.round((u1 - u0) / cos / BAY));
      return Array.from({ length: n }, (_, k) => u0 + ((u1 - u0) * k) / n);
    };
    const under = UNDER_ROAD.find(([u]) => u > a.u && u < b.u);
    const cuts = towers.length ? [from, ...towers.filter((u) => u - from > 4), to] : under ? [...cut(from, under[0]), ...cut(...under), ...cut(under[1], to), to] : [...cut(from, to), to];
    for (let k = 0; k + 1 < cuts.length; k++) {
      const [u0, u1] = [cuts[k], cuts[k + 1]];
      const long = (u1 - u0) / cos / BAY;
      for (const v of [-APART, APART]) {
        const [x, z] = plan(u1, v);
        near.place(PIPES[Math.floor(random() * PIPES.length)], sloped(x, pipeY(u1), z, slope, long), { area, tint: white() });
      }
    }
    if (a.kind === 'block' && !free) {
      const u = a.u + 4.6 * cos;
      for (const v of [-APART, APART]) {
        const [x, z] = plan(u, v);
        near.place('sleeve', sloped(x, pipeY(u), z, slope), { area, tint: white() });
      }
    }

    const saddle = (u: number): void => {
      const [x, z] = plan(u, 0);
      near.place('saddle', sloped(x, pipeY(u), z, slope), { area, detail: 0.8 });
    };
    if (towers.length) {
      for (const u of towers) {
        saddle(u);
        trestle(u, area);
      }
    } else if (!free) {
      for (const joint of cuts.slice(1, -1)) {
        if (under && joint > under[0] + 0.1 && joint < under[1] - 0.1) continue;
        // A step above the flanges.
        const u = joint - 0.75;
        saddle(u);
        const [x, z] = plan(u - SHOE * Math.sin(slope), 0);
        near.place('sill', upright(x, pipeY(u) - SHOE * cos + 0.03, z), { area, detail: 0.7, tint: tone(0.86, 1.06) });
      }
    }
    if (!free && !towers.length) strips(a, b, slope, area);
    if (a.kind === 'bend') {
      const n = KNEES.slice(0, i).filter((k) => k.kind === 'bend').length + 1;
      for (const v of [-APART, APART]) {
        const [x, z] = plan(a.u, v);
        near.place(`bend_${n}`, upright(x, a.y, z), { area, tint: white() });
      }
    }
  }

  function trestle(u: number, area: Area): void {
    const y = pipeY(u);
    const [x, z] = plan(u, 0);
    near.place('trestle_head', upright(x, y, z), { area });
    let low = Infinity;
    for (const du of [-1.25, 1.25]) {
      for (const v of [-3.55, 3.55]) {
        const [fx, fz] = plan(u + du, v);
        const g = ground(u + du, v);
        low = Math.min(low, g);
        near.place('trestle_foot', upright(fx, g, fz), { area, tint: tone(0.86, 1.04) });
      }
    }
    for (let top = y - 2.6; top > low + 0.3; top -= PANEL) near.place('trestle_panel', upright(x, top, z), { area });
  }

  /** Drains, cable duct, steps and lamps between two knees. */
  function strips(a: Knee, b: Knee, slope: number, area: Area): void {
    // The chamber in front of the valve house takes the first metres.
    const start = a.kind === 'wall' ? a.u + 8.7 : a.u;
    const end = Math.min(b.u, 712);
    const n = Math.max(1, Math.round((end - start) / Math.cos(slope) / BAY));
    const step = (end - start) / n;
    // Laid on the land as it is, a hand above it.
    const level = (u: number): number => Math.max(pipeY(u) - STAND, Math.min(pipeY(u) - STAND + 0.5, Math.max(ground(u, -6.4), ground(u, 6.4)))) + 0.03;
    for (let k = 0; k < n; k++) {
      const [u0, u1] = [start + step * k, start + step * (k + 1)];
      const [y0, y1] = [level(u0), level(u1)];
      const own = Math.atan2(y0 - y1, step);
      const [x, z] = plan(u1, 0);
      near.place('strip', sloped(x, y1, z, own, step / Math.cos(own) / BAY), { area, detail: 0.6, tint: tone(0.88, 1.04) });
      if (k % 5 === 2) {
        const [lx, lz] = plan(u0, -7.35);
        // Not on a road, nor inside its parapet.
        const spot = kit.path.nearest(lx, lz, 30);
        if (spot && Math.abs(spot.d) < site.edge(spot.s, spot.d < 0 ? -1 : 1) + 2.2) continue;
        near.place('strip_lamp', upright(lx, ground(u0, -7.35), lz), { area, detail: 0.7 });
      }
    }
    if (slope < 0.1) return;
    const flights = Math.max(1, Math.round((a.y - pipeY(end)) / STEPS.rise));
    for (let k = 0; k < flights; k++) {
      const u = a.u + ((end - a.u) * k) / flights;
      const next = a.u + ((end - a.u) * (k + 1)) / flights;
      const [x, z] = plan(u, -5.32);
      const [y0, y1] = [level(u), level(next)];
      near.place('stair', upright(x, y0 + 0.05, z, (y0 - y1) / STEPS.rise, (next - u) / STEPS.run), { area, detail: 0.7, tint: tone(0.9, 1.06) });
    }
  }
}

function block(kit: Kit, knee: Knee, area: Area): void {
  const [x, z] = plan(knee.u, 0);
  kit.near.place(`mn${knee.mn}`, upright(x, knee.y, z), { area });
}

/** Bar and height board below the free spans, on the side from which the cars come (west). */
export function buildOverhead(kit: Kit): void {
  const { near, path, library } = kit;
  for (const [s, board] of [[1417, 'cao398'], [3210, 'cao243']] as const) {
    const p = { x: 0, y: 0, z: 0 };
    path.toWorld(s, 0, p);
    const { u } = onLine(p.x, p.z);
    const slope = pipeSlope(u);
    const at = (du: number, v: number): [number, number, number] => {
      const [x, z] = plan(u + du, v);
      return [x, pipeY(u + du), z];
    };
    near.place('gauge', sloped(...at(0, APART + 1.35), slope), { area: kit.areaAt(s) });
    const [x, y, z] = at(2.4, APART + 1.05 + 0.5);
    near.place(library.variant('height_hung', { board }), kit.site.free(x, y, z, Math.atan2(-ALONG[1], ALONG[0])), { area: kit.areaAt(s), detail: 1.5 });
  }
}
