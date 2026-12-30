import { Vector3 } from 'three';
import type { FloraKit, Ground2, KeepClear, Sight } from '../../world/plans/flora';
import type { Plant } from './flora';

type Kit = FloraKit<Plant>;

// ------------------------------------------------------------------ the pipes

/** Straight line of the two pipes: a point of it, its direction in x and z, and the middle of the pipes along it. */
const AT: Ground2 = [-452.7, -191.2];
const DIR: Ground2 = [-0.4375, 0.8992];
const HEIGHT: readonly Ground2[] = [
  [-135, 331], [-20, 272], [18, 259], [137, 209.8], [161.5, 205], [214, 170.9], [252, 159.5], [306, 143.4], [343, 132.2], [414, 114], [452, 103], [585, 54.3], [608.8, 49.6], [640, 31.5],
  [690, 19.5], [790, 15.5],
];

/** Metres down the pipes and across them, positive to the east. */
export function toPipes(x: number, z: number): { u: number; v: number } {
  const [dx, dz] = [x - AT[0], z - AT[1]];
  return { u: dx * DIR[0] + dz * DIR[1], v: dx * DIR[1] - dz * DIR[0] };
}

const pipe = (u: number): Ground2 => [AT[0] + DIR[0] * u, AT[1] + DIR[1] * u];
function pipeHeight(u: number): number {
  const i = Math.max(1, HEIGHT.findIndex(([a]) => a >= u));
  const [a, b] = [HEIGHT[i - 1], HEIGHT[i]];
  return a[1] + ((u - a[0]) / (b[0] - a[0])) * (b[1] - a[1]);
}

/** The white lines on the slope, seen across the bowl, and what else must not hide behind a crown. */
export const SIGHTS: readonly Sight[] = [
  ...[-135, -108, -80, -55, -30].map((u) => sightOf(u, 1060, 1320)),
  ...[15, 40, 65, 90, 115, 140, 165, 195].map((u) => sightOf(u, 1060, 1400)),
  // The piers of the old railway from the braking zone, the lone mountain over the second hairpin and over the finish.
  { from: 1430, to: 1600, x: -361, y: 197, z: 10, radius: 7 }, { from: 1430, to: 1600, x: -331, y: 192, z: 36, radius: 7 },
  { from: 1340, to: 1520, x: 3580, y: 330, z: 2640, radius: 420 }, { from: 2900, to: 3400, x: 3580, y: 300, z: 2640, radius: 380 },
  { from: 2850, to: 3100, x: -806, y: 22, z: 536, radius: 26 },
  // The white line again: the free span over the second hairpin, and the last fall down to the power station.
  ...[134, 152, 170, 188].map((u) => sightOf(u, 1604, 1702)),
  ...[450, 490, 530, 570, 605, 640, 700, 760].map((u) => sightOf(u, 2850, 3172)),
  // The legs above, by the coping of the walls that carry them: they must not vanish behind the crowns between two levels.
  ...legs(1618, 1786, [[-819, 228, -106], [-782, 224, -112], [-747, 221, -118], [-711, 217, -124], [-677, 214, -127], [-645, 210, -123], [-615, 207, -109], [-586, 204, -89], [-558, 201, -68], [-529, 197, -46], [-500, 194, -25]]),
  ...legs(1955, 2045, [[-486, 178, 73], [-507, 175, 60], [-527, 173, 48], [-548, 171, 35]]),
  ...legs(2385, 2505, [[-692, 153, 47], [-666, 150, 66], [-641, 147, 83], [-841, 229, -109], [-796, 226, -109], [-756, 222, -116], [-717, 218, -123]]),
  ...legs(2845, 2990, [[-627, 115, 218], [-659, 112, 200], [-686, 109, 180], [-714, 105, 159], [-741, 102, 140], [-769, 98, 124], [-800, 95, 114], [-832, 92, 107]]),
];

/** Points of a leg above that stay free from a stretch of the road below. */
function legs(from: number, to: number, points: readonly (readonly [number, number, number])[]): Sight[] {
  return points.map(([x, y, z]) => ({ from, to, x, y, z, radius: 5 }));
}

function sightOf(u: number, from: number, to: number): Sight {
  const [x, z] = pipe(u);
  return { from, to, x, y: pipeHeight(u), z, radius: 5 };
}

/** Ground of buildings and lines, by the numbers of the document. */
export const KEPT_FREE: readonly KeepClear[] = [
  // The mown strip, with the stair and the drains on both sides.
  { shape: 'path', points: [pipe(-140), pipe(745)], half: 7.8 },
  { shape: 'box', x: -389, z: -323, halfX: 13, halfZ: 11 },
  { shape: 'box', x: -900, z: -184, halfX: 11, halfZ: 9 },
  { shape: 'box', x: -806, z: 536, halfX: 47, halfZ: 32, yaw: -26 },
  { shape: 'box', x: -880, z: 556, halfX: 34, halfZ: 24 },
  { shape: 'box', x: -640, z: 470, halfX: 21, halfZ: 11, yaw: -20 },
  { shape: 'box', x: -600, z: 478, halfX: 4, halfZ: 4 },
  // Old viaduct: abutment, piers, mouth of the tunnel.
  { shape: 'path', points: [[-440, -56], [-420, -40]], half: 3.5 },
  ...([[-380, -6], [-361, 10], [-341, 27], [-321, 44], [-301, 61]] as const).map(([x, z]) => ({ shape: 'disc', x, z, radius: 4 }) as const),
  { shape: 'path', points: [[-282, 76], [-262, 93]], half: 5 },
  // Stalls and the first houses of the hamlet.
  { shape: 'verge', side: 'right', from: 3462, to: 3565, near: 0.2, far: 16 },
  { shape: 'verge', side: 'right', from: 3568, to: 3742, near: 7, far: 42 },
  { shape: 'verge', side: 'left', from: 3286, to: 3392, near: 0.3, far: 2 },
];

// ------------------------------------------------------------------ single plants

/** Exactly here, on the ground, whatever the view windows say. */
function stand(kit: Kit, kind: Plant, x: number, z: number, scale: number, seed: number, yaw?: number, lean: Ground2 = [0, 0]): void {
  const random = kit.random(seed);
  kit.put(kind, x, kit.terrain.heightAt(x, z) - 0.15, z, scale, yaw ?? random() * 6.28, random, { colour: kit.hue(random, 0), sky: 0.8, leanX: lean[0], leanZ: lean[1] });
  kit.take(x, z);
}

/** +x of a model turned to the north-east, where the wind of the plain goes. */
const LEE = Math.PI / 4;

export function singles(kit: Kit): void {
  // The gate of the reveal: between these two bare trunks and the wall of the bend the view opens.
  stand(kit, 'pine_old', -878, -137, 1.08, 11);
  stand(kit, 'pine_old', -879, -126.5, 1.03, 12);
  // Inside the first hairpin: they hide the bowl until the last moment.
  for (const [i, [x, z, size]] of ([[-836, -158, 1.02], [-829, -151, 0.95], [-838, -147, 1.06], [-831, -142, 0.98], [-826, -159, 0.9]] as const).entries()) stand(kit, i % 2 ? 'pine_tall' : 'pine_old', x, z, size, 21 + i);
  // Before the sky, beside the old abutment.
  for (const [i, [x, z, size]] of ([[-400, -27, 0.86], [-404, -20, 0.78], [-396, -21, 0.7]] as const).entries()) stand(kit, i ? 'pine_tall' : 'pine_old', x, z, size, 31 + i);
  // On the earth between the walls of the abutment itself, 6.6 m over its foot.
  kit.put('pine_edge', -431.4, 206 + 6.5, -49, 0.62, LEE + 0.3, kit.random(35), { sky: 0.9 });
  stand(kit, 'pine_dead', -615, 40, 1.05, 41);
  // The last one, alone over the dry forest.
  stand(kit, 'pine_old', -905, 40, 0.8, 42);
  // Bent by the wind, on the edges of the spurs.
  const bent = [[-920, -120, 0.8], [-935, -45, 0.72], [-455, -60, 0.7], [-38, 96, 0.78], [-64, 146, 0.7], [-92, 203, 0.66], [-22, 44, 0.74], [-204, 48, 0.72], [-226, 104, 0.76], [-246, 152, 0.64]] as const;
  for (const [i, [x, z, size]] of bent.entries()) stand(kit, 'pine_edge', x, z, size, 51 + i, LEE + (i % 3) * 0.25 - 0.25);
  fallen(kit);
}

/** A trunk that a storm threw onto the bank, its torn roots towards the arriving driver. */
function fallen(kit: Kit): void {
  const { path } = kit;
  const s = 143;
  const p = { x: 0, y: 0, z: 0 };
  const foot = { x: 0, y: 0, z: 0 };
  const top = { x: 0, y: 0, z: 0 };
  const e = path.lookup(path.halfRight, s) + path.def.shoulder;
  path.toWorld(s, e + 3.4, foot);
  path.toWorld(s + 11, e + 5.6, top);
  p.x = foot.x; p.z = foot.z;
  const [dx, dz] = [top.x - foot.x, top.z - foot.z];
  const y0 = kit.terrain.heightAt(foot.x, foot.z);
  const y1 = kit.terrain.heightAt(top.x, top.z);
  const n = Math.hypot(dx, dz);
  // Along +z of the model; the slope is given in world x and z.
  const yaw = Math.atan2(dx, dz);
  const rise = (y1 - y0) / n;
  const random = kit.random(61);
  kit.put('pine_fallen', p.x, y0 - 0.12, p.z, 1, yaw, random, { slopeX: (dx / n) * rise, slopeZ: (dz / n) * rise, sky: 0.6, stretch: 1 });
  for (let i = 0; i <= 5; i++) kit.take(foot.x + (dx * i) / 5, foot.z + (dz * i) / 5);
}

/** Copper grass on the cuts where the road crosses the pipes: there the forest is open and the ground would show. */
export function banks(kit: Kit): void {
  const { path, noise } = kit;
  const random = kit.random(8001);
  const n = new Vector3();
  const p = { x: 0, y: 0, z: 0 };
  for (const s0 of [495, 1739, 2064, 2406]) {
    path.toWorld(s0, 0, p);
    const middle = toPipes(p.x, p.z).u;
    for (let u = middle - 48; u < middle + 48; u += 1.45) {
      for (let v = -34; v < 26; v += 1.45) {
        const [a, b] = [u + (random() - 0.5) * 1.3, v + (random() - 0.5) * 1.3];
        const x = AT[0] + DIR[0] * a + DIR[1] * b;
        const z = AT[1] + DIR[1] * a - DIR[0] * b;
        const { s, d, dist } = kit.road(x, z);
        const side = d < 0 ? 'left' : 'right';
        const off = Math.abs(d) - path.lookup(d < 0 ? path.halfLeft : path.halfRight, s) - path.def.shoulder;
        const [pick, vary] = [random(), random()];
        if (Math.abs(b) < 7.9 || off < kit.start(s, side) + 0.7 || dist > 46 || pick > 0.35 + 0.6 * noise(x * 0.13 + 3, z * 0.13 + 8) || !kit.clear(x, z, 0.4) || kit.taken(x, z, 1)) continue;
        const kind = vary < 0.55 ? 'straw_tall' : vary < 0.86 ? 'straw' : 'tussock';
        const size = 0.75 + 0.5 * random();
        if (off < 9) kit.low(kind, s, side, off, size, random);
        else {
          kit.terrain.normalAt(x, z, n);
          if (n.y > 0.5) kit.put(kind, x, kit.terrain.heightAt(x, z) - 0.06, z, size, random() * 6.28, random, { slopeX: (-n.x / n.y) * 0.8, slopeZ: (-n.z / n.y) * 0.8, sky: 0.9 });
        }
      }
    }
  }
  // The banks above the walls are seen edge-on, where bare ground smears: grass in every quality.
  for (let s = 1004; s < 3400; s += 1.7) {
    for (const side of ['left', 'right'] as const) {
      if (kit.at(s, side).wall < 0.4) continue;
      const edge = path.lookup(side === 'left' ? path.halfLeft : path.halfRight, s) + path.def.shoulder;
      for (let off = kit.start(s, side) + 4; off < 22; off += 1.8) {
        const [along, out, pick, vary] = [s + (random() - 0.5) * 1.6, off + (random() - 0.5) * 1.7, random(), random()];
        path.toWorld(along, (side === 'left' ? -1 : 1) * (edge + out), p);
        kit.terrain.normalAt(p.x, p.z, n);
        if (n.y > 0.87 || n.y < 0.42 || pick > 0.45) continue;
        kit.low(vary < 0.7 ? 'straw_tall' : vary < 0.92 ? 'straw' : 'scrub_low', along, side, out, 0.75 + 0.5 * random(), random);
      }
    }
  }
}

// ------------------------------------------------------------------ bamboo, palms, orchards

/** Beds of the ravines below the pines, and the foot of the mountain. */
const WET: readonly (readonly Ground2[])[] = [
  [[-343, 9], [-339, 53], [-363, 123], [-378, 179], [-407, 246], [-432, 316], [-450, 371], [-455, 415]],
  [[-690, -95], [-728, -45], [-750, 20], [-762, 75], [-778, 165], [-800, 215], [-838, 264], [-858, 300], [-900, 385]],
  [[-1060, -120], [-1090, 20], [-1130, 150], [-1180, 300]],
  [[-184, 214], [-218, 300], [-252, 385], [-284, 460]],
  [[-985, 380], [-930, 415]], [[-560, 535], [-470, 565], [-350, 600], [-240, 635]],
];

export function bamboo(kit: Kit): void {
  const random = kit.random(8101);
  for (const line of WET) {
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1], line[i]];
      const n = Math.hypot(b[0] - a[0], b[1] - a[1]);
      // Groups of one to three with long gaps between them.
      for (let t = random() * 26; t < n; t += 22 + random() * 34) {
        const side = random() < 0.5 ? -1 : 1;
        const group = 1 + Math.floor(random() * 2.6);
        for (let k = 0; k < group; k++) {
          const along = t + (random() - 0.5) * 9;
          const off = side * (5.5 + random() * 8);
          const x = a[0] + ((b[0] - a[0]) * along - (b[1] - a[1]) * off) / n;
          const z = a[1] + ((b[1] - a[1]) * along + (b[0] - a[0]) * off) / n;
          kit.plant('bamboo_dry', x, z, 0.7 + random() * 0.4, random, { gap: 3.4 });
        }
      }
    }
  }
}

/** Middle and spread of the hamlets on the plain, with their palms. */
const HAMLETS = [[-120, 760, 46, 20], [470, 1010, 54, 16], [-1500, 860, 60, 12]] as const;

export function palms(kit: Kit): void {
  const random = kit.random(8201);
  for (const [x, z, r, count] of HAMLETS) {
    for (let i = 0; i < count; i++) {
      const a = random() * 6.28;
      const q = r * Math.sqrt(random());
      kit.plant('palm_dua', x + Math.cos(a) * q, z + Math.sin(a) * q * 0.7, 0.8 + random() * 0.35, random, { gap: 3 });
    }
  }
  // Behind the stalls and between the first houses: the first palms of the drive.
  const p = { x: 0, y: 0, z: 0 };
  for (const [s, d, size] of [[3468, 27, 1], [3486, 29, 0.86], [3497, 26, 1.08], [3519, 28, 0.94], [3533, 30, 1.05], [3556, 27, 0.9], [3590, 57, 1], [3634, 60, 0.92], [3662, 56, 1.06], [3707, 58, 0.96]] as const) {
    kit.path.toWorld(s, d, p);
    kit.plant('palm_dua', p.x, p.z, size, random, { gap: 3 });
  }
  // One here and there along the canal.
  const canal = [[-690, 581], [-480, 640], [-330, 740], [-200, 800], [0, 850], [200, 900], [420, 960]] as const;
  for (let i = 1; i < canal.length; i++) {
    for (const t of [0.2 + random() * 0.2, 0.65 + random() * 0.2]) {
      const [a, b] = [canal[i - 1], canal[i]];
      kit.plant('palm_dua', a[0] + (b[0] - a[0]) * t + 4, a[1] + (b[1] - a[1]) * t + 5, 0.75 + random() * 0.35, random, { gap: 3 });
    }
  }
}

/** Middle and size of the plantations, long side along the canal. The same squares as in the bake of the land. */
const ORCHARDS = [[-430, 585, 120, 70], [-190, 655, 120, 80], [-330, 660, 100, 70], [-1050, 520, 150, 110], [150, 800, 180, 100]] as const;

export async function orchards(kit: Kit): Promise<void> {
  for (const [i, [x, z, a, b]] of ORCHARDS.entries()) {
    const corner = (u: number, v: number): Ground2 => [x + 0.947 * u * a - 0.321 * v * b, z + 0.321 * u * a + 0.947 * v * b];
    await kit.field({
      outline: [corner(-0.5, -0.5), corner(0.5, -0.5), corner(0.5, 0.5), corner(-0.5, 0.5)],
      kind: (_x, _z, random) => (random() < 0.94 ? 'orchard_tree' : null),
      rows: 8, every: 8, size: [0.74, 1.05], heading: -108.7, loose: 0.12, seed: 8301 + i,
    });
  }
}
