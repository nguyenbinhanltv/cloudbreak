import type { FloraKit, Ground2 } from '../../world/plans/flora';
import type { Side } from '../types';
import type { Plant } from './flora';
import { streams } from './streams';
import { facing, inField, rise, world } from './floraPlaces';

/** What grows on and between the rock: tufts out of cracks, shrubs on ledges, crooked trees on the edge, the damp bed of Khe Lạnh. */

type Kit = FloraKit<Plant>;

/** The trees of the cliffs beside the road. Three of them stand where the document wants them, whatever the views say. */
export async function cragTrees(kit: Kit): Promise<void> {
  const random = kit.random(5701);
  const { path } = kit;
  /** On the edge above or below the road, leaning out over it or over the void. */
  const edge = (kind: Plant, s: number, side: Side, off: number, size: number, away: boolean): void => {
    const sign = side === 'right' ? 1 : -1;
    const half = path.lookup(sign < 0 ? path.halfLeft : path.halfRight, s) + path.def.shoulder;
    const [x, z] = world(kit, s, sign * (half + off));
    const a = path.lookup(path.heading, s);
    const out = away ? sign : -sign;
    kit.take(x, z);
    kit.put(kind, x, kit.terrain.heightAt(x, z) - 0.12, z, size, facing(Math.cos(a) * out, -Math.sin(a) * out) + (random() - 0.5) * 0.3, random, { colour: kit.hue(random, 0) });
  };
  edge('crag_tree', 1352, 'right', kit.start(1352, 'right') + 0.8, 1.05, false);
  edge('crag_tree', 2050, 'left', 1.7, 1, true);
  edge('crag_tree2', 2443, 'left', 2.6, 1.05, true);

  // On the crests of the cuts and walls, about one in 25 m, more where the road runs into shade.
  await kit.walk(5703, (from, side, random) => {
    const step = 15 + 20 * random();
    const s = from + step;
    const { open, wall } = kit.at(s, side);
    if (open > 0.3 || wall < 3 || random() < 0.18) return step;
    const kind: Plant = random() < 0.55 ? 'crag_tree' : 'crag_tree2';
    kit.tree(kind, s, side, kit.start(s, side) + 0.35 + 2.4 * random() ** 2, 0.62 + 0.45 * random(), random, { gap: 6 });
    return step;
  });
}

/** Metres from the road up to which single tufts and shrubs are worth their triangles, and the grids they are looked for on. */
const BANDS = [{ from: 7, to: 46, step: 1.9 }, { from: 46, to: 170, step: 3.7 }] as const;

/**
 * Growth on steep rock. A crack or a ledge is where the wall turns: the land itself is asked for its edges, so that the green follows
 * the beds of the stone, and whole plates stay clean.
 */
export async function ledges(kit: Kit): Promise<void> {
  const { path, terrain, noise, smooth } = kit;
  const masks = { forest: 0, rock: 0, sand: 0, flow: 0 };
  const h = terrain.heightAt.bind(terrain);
  const thin = 0.35 + 0.65 * Math.min(1, kit.density);
  for (const [b, band] of BANDS.entries()) {
    const random = kit.random(5801 + b);
    const { step } = band;
    // Every place belongs to the nearest station, so that bends are not planted twice.
    for (let s = path.sMin + step; s < path.sMax - step; s += step) {
      for (const sign of [-1, 1]) {
        for (let d = band.from + step * random(); d < band.to; d += step) {
          const [x, z] = world(kit, s + (random() - 0.5) * step, sign * d);
          const chance = random();
          const road = kit.road(x, z);
          if (Math.abs(road.dist - d) > 1.5 || Math.abs(road.s - s) > 8) continue;
          const [sx, sz] = rise(kit, x, z, 1.4);
          const steep = Math.hypot(sx, sz);
          terrain.masksAt(x, z, masks);
          const rock = Math.max(masks.rock, smooth(0.95, 1.5, steep));
          if (rock < 0.25 || inField(road.s, road.d, 2)) continue;
          const y = h(x, z);
          // Along the fall line: a step in the wall shows as a bend of the profile.
          const [ux, uz] = steep > 0.05 ? [-sx / steep, -sz / steep] : [1, 0];
          const lip = 2 * y - h(x + ux * 1.7, z + uz * 1.7) - h(x - ux * 1.7, z - uz * 1.7);
          const ledge = smooth(0.35, 1.6, Math.abs(lip)) * (1 - 0.5 * smooth(1.2, 3, steep)) + 0.35 * (1 - smooth(0.7, 1.4, steep));
          // Whole plates stay bare; water and dust gather in others.
          const plate = noise(x * 0.05 + 17, z * 0.05 + y * 0.03) * 0.6 + noise(x * 0.16 + 3, z * 0.16 + y * 0.09 + 40) * 0.4;
          const holds = smooth(0.34, 0.62, plate + 0.3 * masks.flow) * rock * (0.25 + ledge);
          // There is more wall above a square metre of map the steeper it stands.
          const area = step * step * Math.min(2.6, Math.hypot(1, steep));
          const r = random();
          const down = facing(ux, uz) + (random() - 0.5) * 0.7;
          const off = Math.max(0, d - 14);
          if (steep > 0.8 && b === 0 && chance < holds * (area / 5) * 0.62 * thin) {
            // Its root is in the crack: pushed a hand deep into the wall, blades over the edge.
            const size = 0.75 + 0.75 * r;
            if (kit.room(x, y, z, 0.6) > -0.2 && kit.clear(x, z, 0)) kit.put('crag_tuft', x - ux * 0.05, y + 0.04, z - uz * 0.05, size, down, random, { off });
            continue;
          }
          const every = 12 + 48 * smooth(20, 140, d);
          if (chance < holds * (area / every) * 1.1 * thin) {
            const tree = r < 0.05 && steep > 0.9 && kit.room(x, y, z, 2) > 5 && !kit.taken(x, z, 9);
            if (tree) {
              if (!kit.clear(x, z, 3)) continue;
              kit.take(x, z);
              kit.put('crag_tree', x, y - 0.1, z, 0.6 + 0.4 * random(), down, random, { off, colour: kit.hue(random, 0) });
            } else {
              const size = (0.5 + 0.62 * random()) * (b ? 1.25 : 1);
              // Its crown stays behind the blocks: they stand on the first metre beyond the asphalt.
              const free = road.dist - path.lookup(road.d < 0 ? path.halfLeft : path.halfRight, road.s) - 1.1;
              if (free > 1.5 * size && size * 1.3 < kit.room(x, y, z, 1) && kit.clear(x, z, 0.6)) kit.put('crag_shrub', x, y - 0.18 * size, z, size, random() * 6.283, random, { off, slopeX: Math.max(-0.7, Math.min(0.7, sx * 0.45)), slopeZ: Math.max(-0.7, Math.min(0.7, sz * 0.45)), vary: 0.36 });
            }
          }
        }
      }
      if ((Math.round(s / step) & 63) === 0) await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }
}

/** Khe Lạnh: the only place where water runs in October. Ferns and broad leaves along the thread of water, from the gully above the road to the brink. */
export function coldRavine(kit: Kit): void {
  const random = kit.random(5901);
  const course = streams.streams[0].course.map(([x, z]): Ground2 => [x, z]);
  for (let k = 1; k < course.length; k++) {
    const [ax, az] = course[k - 1];
    const [bx, bz] = course[k];
    const l = Math.hypot(bx - ax, bz - az);
    const [nx, nz] = [-(bz - az) / l, (bx - ax) / l];
    for (let i = 0; i < l * 2.6 * Math.min(1, kit.density); i++) {
      const t = random();
      const away = (random() < 0.5 ? -1 : 1) * (1.9 + 13 * random() ** 2);
      const [x, z] = [ax + (bx - ax) * t + nx * away, az + (bz - az) * t + nz * away];
      const [sx, sz] = rise(kit, x, z, 1.5);
      if (Math.hypot(sx, sz) > 1.6) continue;
      const near = Math.abs(away) < 5;
      const r = random();
      const kind: Plant = near ? (r < 0.6 ? 'fern_bush' : r < 0.8 ? 'reed_B' : 'bush_B') : r < 0.34 ? 'bush_A' : r < 0.62 ? 'bush_B' : r < 0.82 ? 'fern_bush' : 'crag_shrub';
      kit.plant(kind, x, z, (kind === 'reed_B' ? 0.62 : 0.8) * (0.75 + 0.5 * random()), random);
    }
  }
}
