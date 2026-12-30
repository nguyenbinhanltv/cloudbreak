import { BufferAttribute, BufferGeometry, Group, Mesh, MeshStandardMaterial, type Object3D } from 'three';
import { HaiVan } from '../../src/tracks/HaiVan';
import type { TrackDefinition } from '../../src/tracks/types';
import type { FloraPlan, Lane } from '../../src/world/plans/flora';
import { valueNoise } from '../../src/world/road/noise';
import type { RoadPath } from '../../src/world/RoadPath';
import { RoadField } from '../../src/world/shaders/foliageField';
import { pine } from '../../src/world/shaders/foliageSets/pine';
import type { TerrainQuery } from '../../src/world/types';

/**
 * A piece of invented highland with a complete flora plan: the worked example of plans/flora.ts, the subject of
 * pineHill.test.ts, and the place where /dev/flora.html?plan=/tests/flora/pineHill.ts judges plants as a player sees them.
 */

/** 1.1 km along a slope that rises to the left; across the valley another wooded hillside. */
export const track: TrackDefinition = {
  ...HaiVan,
  id: 'pine-hill', length: 1100, leadIn: 60, runOff: 60, startHeadingDeg: 0, startElevation: 300,
  bends: [
    { from: 120, to: 260, dir: 'L', radius: 90 }, { from: 300, to: 460, dir: 'R', radius: 80 }, { from: 560, to: 700, dir: 'R', radius: 110 }, { from: 760, to: 940, dir: 'L', radius: 85 },
  ],
  grade: [[-60, 0.03], [400, 0.06], [1160, 0.045]],
  width: [{ s: -60, left: 4.2, right: 4.2 }],
  zones: [{ id: 'pines', name: { en: 'Pines', vi: 'Rừng thông' }, from: -60, to: 1160, canopy: 0.25, mist: 0, wetness: 0, uphill: 'left' }],
  barriers: [{ side: 'left', from: -60, to: 1160, kind: 'stonewall' }, { side: 'right', from: -60, to: 1160, kind: 'parapet' }],
  views: [{ side: 'right', from: 470, to: 620, drop: 6 }],
  ramps: [], checkpoints: [], props: [], tips: [], intro: [],
};
export const start = 60;

type Plant = (typeof pine)[number]['name'];

const ROADSIDE: Lane<Plant>['beds'] = {
  straw: [{ kind: 'straw', every: 0.75, o: [0, 0.9], size: [0.8, 1.4] }, { kind: 'tussock', every: 0.7, o: [0, 0.4], size: [0.8, 1.4] }],
  tall: [{ kind: 'straw_tall', every: 0.9, o: [0.2, 1.4], size: [0.75, 1.2] }, { kind: 'straw', every: 0.9, o: [0, 0.6], size: [0.8, 1.2] }],
  bracken: [{ kind: 'bracken', every: 1.1, o: [0.4, 1.7], size: [0.8, 1.2] }, { kind: 'bracken_low', every: 1.2, o: [0, 0.8], size: [0.8, 1.2] }, { kind: 'tussock', every: 1.3, o: [0, 0.3], size: [0.8, 1.2] }],
  litter: [{ kind: 'needles', every: 1.5, o: [0.2, 1.6], size: [0.7, 1.1] }, { kind: 'tussock', every: 1.2, o: [0, 0.6], size: [0.7, 1.1] }],
};
const BEHIND: Lane<Plant>['beds'] = {
  bracken: [{ kind: 'bracken', every: 1, o: [1.4, 5], size: [0.9, 1.35] }, { kind: 'needles', every: 2.2, o: [1.5, 5], size: [0.8, 1.3] }],
  tall: [{ kind: 'straw_tall', every: 0.8, o: [1.2, 5], size: [0.85, 1.3] }, { kind: 'heath', every: 5, o: [1.8, 4.5], size: [0.7, 1.1] }],
  litter: [{ kind: 'needles', every: 1, o: [1.2, 5.5], size: [0.8, 1.3] }, { kind: 'bracken_low', every: 2, o: [1.2, 5], size: [0.8, 1.2] }],
};

export const flora: FloraPlan<Plant> = {
  plants: pine,
  hues: [
    { share: 0.34, colour: [1, 1, 0.94] }, { share: 0.26, colour: [0.86, 0.94, 0.96] }, { share: 0.2, colour: [1.1, 1.04, 0.82] }, { share: 0.17, colour: [0.78, 0.86, 0.86] },
    // Dying of drought or beetles.
    { share: 0.012, colour: [1.7, 1.0, 0.6], rare: true }, { share: 1, colour: [1, 1, 1] },
  ],
  async compose(kit) {
    /** 0..1: old stands, and the clearings between them. */
    const stand = (x: number, z: number): number => kit.noise(x * 0.009 + 3, z * 0.009 + 11) * 0.65 + kit.noise(x * 0.03 + 5, z * 0.03 + 7) * 0.35;

    // Single old pines lean over the road.
    await kit.walk(7001, (from, side, random) => {
      const step = 7 + random() * 9;
      const s = from + step;
      if (kit.at(s, side).open > 0.5 || random() < 0.25) return step;
      const r = random();
      kit.tree(r < 0.4 ? 'pine_old' : r < 0.7 ? 'pine_tall' : r < 0.96 ? 'pine_mid' : 'pine_dead', s, side, kit.start(s, side) + 0.8 + random() * 4.5, 0.82 + random() * 0.3, random, { lean: random() * 0.05, gap: 3.4 });
      return step;
    });
    await kit.slopes({
      // Pines stand apart: light falls between them down to the grass.
      cover: (p) => 0.78 * kit.smooth(0.3, 0.5, stand(p.x, p.z)) + 0.05,
      species(p) {
        const age = stand(p.x, p.z);
        const r = p.pick;
        const kind: Plant = r < 0.012 ? 'pine_dead' : age > 0.56 ? (r < 0.5 ? 'pine_old' : r < 0.86 ? 'pine_tall' : 'pine_mid') : age > 0.42 ? (r < 0.2 ? 'pine_old' : r < 0.5 ? 'pine_tall' : r < 0.93 ? 'pine_mid' : 'pine_young') : r < 0.45 ? 'pine_mid' : 'pine_young';
        // Their feet stay visible, so they are hardly sunk.
        return { kind, size: (0.78 + 0.42 * p.vary) * (p.grow > 1.2 ? 1.12 : 1), sink: 0.03, sky: 1 - 0.3 * p.forest };
      },
      under: (p, free) => (free > 2.5 && p.pick < 0.5 ? 'pine_young' : null),
      spacing: 1.08,
    });
    await kit.scrub({
      // Dry grass everywhere, not thickets with meadow between them.
      closed: (p) => 0.35 + 0.65 * kit.smooth(0.3, 0.6, kit.noise(p.x * 0.06 + 23, p.z * 0.06 + 2)),
      spacing: 0.9,
      shrub(p, far) {
        const mix = kit.noise(p.x * 0.05 + 5, p.z * 0.05 + 19);
        // Only kinds with a picture are seen this far away.
        if (far) return mix > 0.62 ? 'heath' : 'straw_tall';
        return mix > 0.6 ? 'bracken' : mix > 0.5 ? (p.pick < 0.7 ? 'bracken_low' : 'heath') : p.pick < 0.75 ? 'straw_tall' : 'needles';
      },
      tuft: (p) => ({ kind: p.pick < 0.45 ? 'straw' : p.pick < 0.8 ? 'needles' : 'bracken_low', size: 0.8 + 0.6 * p.vary }),
    });
    await kit.verges({
      lanes: [
        { beds: ROADSIDE, length: [4, 12], weights: ({ open }) => ({ straw: 1 + open, tall: 0.8, bracken: 0.7 - 0.4 * open, litter: 0.7 - 0.5 * open }) },
        { beds: BEHIND, length: [6, 16], weights: ({ open }) => ({ bracken: 1 - 0.5 * open, tall: 0.9 + open, litter: 0.9 - 0.6 * open }) },
      ],
    });
  },
};

const smooth = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function createTerrain(path: RoadPath): TerrainQuery {
  const field = new RoadField(path, 900);
  const land = (x: number, z: number): number => {
    const side = x + 60 * valueNoise(z * 0.004 + 9, 2);
    const hill = 330 - z * 0.05 + 150 * smooth(-40, -520, side) - 130 * smooth(20, 330, side) + 300 * smooth(360, 900, side);
    return hill + (valueNoise(x * 0.006 + 40, z * 0.006 + 40) - 0.5) * 90 + (valueNoise(x * 0.021 + 7, z * 0.021 + 90) - 0.5) * 22;
  };
  const heightAt = (x: number, z: number): number => {
    const { s, d, dist } = field.find(x, z);
    const i = Math.min(path.count - 1, Math.max(0, Math.round(s - path.sMin)));
    const off = Math.max(0, Math.abs(d) - 5.4);
    const cut = path.y[i] + (d < 0 ? path.wallHeight(s, 'left') + off * 0.55 : -0.1 - off * 0.5);
    const k = smooth(8, 120, dist);
    return cut * (1 - k) + land(x, z) * k;
  };
  return {
    heightAt,
    normalAt: (x, z, out) => out.set(heightAt(x - 2, z) - heightAt(x + 2, z), 4, heightAt(x, z - 2) - heightAt(x, z + 2)).normalize(),
    masksAt: (x, z, out) => Object.assign(out, { forest: 0.55 + 0.45 * smooth(0.25, 0.5, valueNoise(x * 0.008 + 60, z * 0.008 + 60)), rock: smooth(0.78, 0.9, valueNoise(x * 0.03 + 1, z * 0.03 + 3)), sand: 0, flow: smooth(0.6, 0.9, valueNoise(x * 0.02 + 70, z * 0.02)) }),
  };
}

/** Plain ground in the colours of dry grass and fallen needles, and a strip of asphalt. */
export function createGround(path: RoadPath, terrain: TerrainQuery): Object3D {
  const cell = 5;
  const [x0, x1, z0, z1] = [-900, 1300, -1700, 700];
  const w = Math.round((x1 - x0) / cell);
  const h = Math.round((z1 - z0) / cell);
  const position = new Float32Array((w + 1) * (h + 1) * 3);
  const colour = new Float32Array(position.length);
  const index: number[] = [];
  const mask = { forest: 0, rock: 0, sand: 0, flow: 0 };
  for (let k = 0, q = 0; k <= h; k++) {
    for (let i = 0; i <= w; i++, q += 3) {
      const x = x0 + i * cell;
      const z = z0 + k * cell;
      const near = path.nearest(x, z, 40);
      position.set([x, terrain.heightAt(x, z) - (near && Math.abs(near.d) < 9 ? 1.2 : 0), z], q);
      const m = terrain.masksAt(x, z, mask);
      const t = Math.min(1, 0.75 * m.forest * valueNoise(x * 0.05, z * 0.05) + 0.3 * valueNoise(x * 0.4, z * 0.4));
      colour.set([0.19 * (1 - t) + 0.085 * t, 0.145 * (1 - t) + 0.052 * t, 0.058 * (1 - t) + 0.026 * t], q);
      if (i < w && k < h) {
        const a = k * (w + 1) + i;
        index.push(a, a + w + 1, a + 1, a + 1, a + w + 1, a + w + 2);
      }
    }
  }
  const land = new BufferGeometry();
  land.setAttribute('position', new BufferAttribute(position, 3));
  land.setAttribute('color', new BufferAttribute(colour, 3));
  land.setIndex(index);
  land.computeVertexNormals();
  const road: number[] = [];
  const strip: number[] = [];
  const at = { x: 0, y: 0, z: 0, set(x: number, y: number, z: number) { this.x = x; this.y = y; this.z = z; return this; } };
  // Asphalt, then on the left the wall and the bank above it, on the right the shoulder that falls away.
  const across: readonly (readonly [number, number])[] = [[-14, 6.4], [-5.9, 2.1], [-5.0, 0], [-4.4, 0], [4.4, 0], [5.0, 0], [5.4, -0.1], [14, -4.2]];
  for (let i = 0; i < path.count; i++) {
    const s = path.sMin + i;
    for (const [d, y] of across) {
      path.toWorld(s, d, at as never);
      const wall = path.wallHeight(s, 'left');
      road.push(at.x, at.y + (d < -5.5 ? y - 2.1 + wall : y), at.z);
    }
    if (i) for (let q = 0; q < across.length - 1; q++) {
      const a = (i - 1) * across.length + q;
      strip.push(a, a + 1, a + across.length, a + 1, a + across.length + 1, a + across.length);
    }
  }
  const lane = new BufferGeometry();
  lane.setAttribute('position', new BufferAttribute(new Float32Array(road), 3));
  lane.setAttribute('color', new BufferAttribute(new Float32Array(road.map((_, i) => {
    const q = Math.floor(i / 3) % across.length;
    const tint = q > 1 && q < 6 ? [0.05, 0.05, 0.052] : [0.15, 0.11, 0.05];
    return tint[i % 3];
  })), 3));
  lane.setIndex(strip);
  lane.computeVertexNormals();
  const group = new Group();
  for (const [name, geometry] of [['land', land], ['road', lane]] as const) {
    const mesh = new Mesh(geometry, new MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: 2 }));
    mesh.name = name;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}
