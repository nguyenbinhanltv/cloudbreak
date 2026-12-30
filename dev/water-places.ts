/** Invented land that shows what the water can do. No place of the game. */
import type { Color, Vector3 } from 'three';
import type { WaterPlan } from '../src/world/plans/water';
import { RiverCourse } from '../src/world/shaders/waterCourse';
import { hash, layers, noise, smooth, toLine } from './water-kit';

export interface Place {
  heightAt(x: number, z: number): number;
  paint(x: number, z: number, y: number, normal: Vector3, out: Color): void;
  plan: WaterPlan;
  /** The road the fine map of a sea lies round. */
  road: [number, number][];
  patches: [cx: number, cz: number, reach: number, n: number, stretch: number][];
  start: [x: number, y: number, z: number, azimuth: number, pitch: number];
  weather: string;
}

// ---- a bay with white sand, granite boulders and a drop-off; the sea lies in the east
const SHORE = [[-300, -3000], [120, -1500], [330, -900], [260, -620], [60, -480], [-60, -300], [-110, -60], [-60, 190], [70, 330], [250, 420], [300, 560], [160, 900], [380, 1500], [0, 3200]];
const BOULDERS = Array.from({ length: 90 }, (_, i) => {
  const headland = i % 2 ? [300, -800, 230] : [250, 470, 150];
  return [headland[0] + (hash(i, 1) - 0.35) * headland[2], headland[1] + (hash(i, 2) - 0.5) * headland[2] * 1.6, 1.5 + 7 * hash(i, 3) ** 2, 0.6 + 0.5 * hash(i, 4)];
});
const beach = (z: number): number => smooth(-560, -470, z) * smooth(330, 260, z);

const coast: Place = {
  heightAt(x, z) {
    const { d, side } = toLine(SHORE, x, z);
    const soft = beach(z);
    let out = d * -side + (layers(x / 34, z / 34) - 0.5) * 26 * (1 - soft * 0.8);
    // An island off the bay.
    const isle = Math.hypot((x - 900) * 0.8, z + 420) - 120 + (layers(x / 40, z / 40) - 0.5) * 90;
    out = Math.min(out, isle);
    let y: number;
    if (out > 0) {
      const sand = 0.045 * Math.min(out, 60) + 0.055 * Math.max(0, Math.min(out, 110) - 60);
      const rock = 0.5 * Math.min(out, 6) + 0.09 * Math.max(0, Math.min(out, 110) - 6);
      y = -(rock + (sand - rock) * soft) - 17 * smooth(80, 190, out) - 0.02 * Math.max(0, out - 190);
      y += (noise(x / 13, z / 13) - 0.5) * smooth(3, 30, out) * 0.9;
    } else {
      const steep = Math.min(-out * 0.75, 30 - out * 0.2) + 16 * smooth(0, 70, -out) * layers(x / 45, z / 45);
      y = steep + (Math.min(-out, 45) * 0.08 + Math.max(0, -out - 45) * 0.45 - steep) * soft;
    }
    for (const [bx, bz, r, h] of BOULDERS) {
      const q = Math.hypot(x - bx, z - bz) / r;
      if (q < 1) y = Math.max(y, y * 0.2 + r * h * Math.sqrt(1 - q * q) - 0.6);
    }
    return y;
  },
  paint(x, z, y, n, out) {
    const m = layers(x / 5, z / 5);
    if (y < 5.5 && beach(z) > 0.4 && n.y > 0.9) out.setRGB(0.72, 0.66, 0.52).multiplyScalar((y < 0.5 ? 0.72 : 1) * (0.92 + 0.12 * m));
    else if (n.y < 0.86 || y < 3) out.setRGB(0.42, 0.3, 0.19).multiplyScalar(0.55 + 0.75 * m);
    else out.setRGB(0.2, 0.17, 0.08).multiplyScalar(0.6 + 0.8 * m);
  },
  plan: {
    kind: 'sea',
    deep: [0.002, 0.024, 0.1],
    clear: [0.36, 0.045, 0.024],
    bed: { rock: [0.2, 0.17, 0.11], sand: [0.72, 0.68, 0.56] },
    wind: 0.6,
    towards: 285,
    surf: { sand: [3, 11], rock: 0.3 },
    glitter: 0.95,
    mirror: [0.72, 0.93, 1.1],
    reef: { coral: [0.11, 0.085, 0.045], seagrass: [0.035, 0.06, 0.028] },
  },
  road: [[-160, -600], [-160, 500]],
  patches: [[60, -150, 9000, 900, 5.6]],
  start: [-90, 7, 60, 60, -9],
  weather: 'tropical-noon',
};

// ---- a canyon of grey limestone, six hundred metres deep, with a river that winds
const RIVER: [number, number][] = [
  [-2600, -2500], [-2250, -2150], [-1700, -2050], [-1250, -1800], [-1150, -1350], [-900, -980], [-420, -880], [-60, -640], [-90, -260], [-380, 40], [-420, 420],
  [-120, 700], [330, 780], [560, 1080], [500, 1480], [760, 1800], [1240, 1880], [1600, 2200], [1700, 2700],
];
const course = new RiverCourse(RIVER);
const BED = Array.from(course.x, (x, i) => [x, course.z[i]]).filter((_, i) => i % 7 === 0);
const canyon: Place = {
  heightAt(x, z) {
    const { d, s, side } = toLine(BED, x, z);
    const half = 27 + 9 * Math.sin(s / 210) + 8 * (noise(s / 90, side * 3) - 0.5);
    const o = d - half;
    if (o < 0) return -Math.min(5, 0.25 + -o * 0.45);
    // Banks of gravel inside the bends, bare walls outside them, terraces between the walls.
    const rough = layers(x / 120, z / 120) - 0.5;
    const e = Math.max(0, o - 26 * smooth(0.55, 0.75, noise(s / 260 + side * 9, 4)) + rough * 26);
    const towers = 300 * smooth(320, 900, e) * smooth(0.42, 0.72, layers(x / 520 + 3, z / 520));
    const wall = 130 * smooth(0, 95, e) + 0.75 * Math.min(e, 420) + 170 * smooth(300, 460, e + rough * 160) + towers;
    return 0.06 * Math.min(o, 30) + wall * (0.85 + 0.35 * noise(x / 700, z / 700 + 5)) + (layers(x / 21, z / 21) - 0.5) * 22 * smooth(0, 40, e);
  },
  paint(x, z, y, n, out) {
    const m = layers(x / 23, z / 23 + y / 17);
    if (y < 1.6 && n.y > 0.8) out.setRGB(0.34, 0.32, 0.27).multiplyScalar(0.7 + 0.5 * m);
    else {
      const green = smooth(0.62, 0.84, n.y + 0.2 * (m - 0.5));
      out.setRGB(0.25 + (0.075 - 0.25) * green, 0.25 + (0.1 - 0.25) * green, 0.24 + (0.035 - 0.24) * green).multiplyScalar(0.55 + 0.9 * m);
    }
  },
  plan: {
    kind: 'river',
    course: RIVER,
    width: 80,
    body: [0.032, 0.24, 0.175],
    clear: [1.3, 0.55, 0.7],
    bed: [0.3, 0.29, 0.2],
    walls: { rock: [0.24, 0.24, 0.23], green: [0.07, 0.095, 0.035] },
    boats: [{ from: 3300, to: 4300, speed: 4 }, { from: 3900, to: 3000, speed: 3.2, offset: 9 }],
  },
  road: [[-900, -900], [900, 1500]],
  patches: [[-150, 100, 7000, 1000, 3.4]],
  start: [-640, 560, 760, 22, -34],
  weather: 'golden-hour',
};

export const PLACES: Record<string, Place> = { coast, canyon };
