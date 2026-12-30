import { BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import type { Kit, Mover } from '../../world/landmarks/kit';
import { createRandom } from '../../world/road/noise';
import type { WorldView } from '../../world/types';

/**
 * Crested terns: white, grey on the back, a black cap, long narrow wings and a forked tail. Each flies loops of its own
 * over the water, beats its wings slowly and deep, and glides where it turns. One draw call, moved here.
 */

type Row = readonly [x: number, y: number, z: number, tone: number];
const WHITE = [0.86, 0.87, 0.87];
const GREY = [0.36, 0.39, 0.42];
const BLACK = [0.02, 0.02, 0.022];
const BILL = [0.72, 0.42, 0.04];
const TONES = [WHITE, GREY, BLACK, BILL] as const;

/** Beak to tail, z forward, in metres; the last number is the colour. */
const BODY: readonly Row[] = [
  [0, 0, 0.27, 3], [0, 0.012, 0.2, 3], [0.026, 0.005, 0.17, 2], [0, 0.04, 0.15, 2], [-0.026, 0.005, 0.17, 2], [0, -0.022, 0.16, 0],
  [0.042, 0, 0.05, 0], [0, 0.042, 0.04, 1], [-0.042, 0, 0.05, 0], [0, -0.045, 0.03, 0], [0.024, 0.005, -0.12, 0], [0, 0.022, -0.12, 1], [-0.024, 0.005, -0.12, 0], [0, -0.014, -0.12, 0],
  [0.075, 0.004, -0.31, 0], [0, 0.004, -0.2, 1], [-0.075, 0.004, -0.31, 0],
];
const BODY_FACES = [
  0, 1, 2, 0, 4, 1, 0, 2, 5, 0, 5, 4, 1, 3, 2, 1, 4, 3, 2, 3, 7, 2, 7, 6, 3, 4, 8, 3, 8, 7, 4, 5, 9, 4, 9, 8, 5, 2, 6, 5, 6, 9,
  6, 7, 11, 6, 11, 10, 7, 8, 12, 7, 12, 11, 8, 9, 13, 8, 13, 12, 9, 6, 10, 9, 10, 13, 10, 11, 15, 10, 15, 14, 11, 12, 16, 11, 16, 15,
];
/** Right wing from the shoulder: `bend` = how much a corner follows the beat; the hand trails the arm. */
const WING: readonly (readonly [x: number, y: number, z: number, bend: number, tone: number])[] = [
  [0.03, 0.02, 0.09, 0, 1], [0.03, 0.012, -0.05, 0, 0], [0.24, 0.045, 0.14, 0.34, 1], [0.24, 0.035, 0.015, 0.34, 0], [0.42, 0.04, 0.07, 0.72, 1], [0.43, 0.035, -0.02, 0.72, 0], [0.62, 0.01, -0.11, 1, 1],
];
const WING_FACES = [0, 1, 3, 0, 3, 2, 2, 3, 5, 2, 5, 4, 4, 5, 6];

interface Tern {
  first: number;
  size: number;
  x: number;
  y: number;
  z: number;
  /** Half length and width of its loops, and the heading of their long side. */
  a: number;
  b: number;
  turn: number;
  speed: number;
  phase: number;
}

/** Middle of the loops, how many birds, how wide they range. */
const PLACES: readonly (readonly [x: number, y: number, z: number, count: number, range: number])[] = [
  [70, 15, 3130, 6, 60], [190, 13, 3230, 4, 55], [60, 13, 2990, 3, 42], [30, 25, 2560, 3, 46], [330, 34, 2150, 2, 48],
  // One that hangs in the wind before the cape, on the level of the driver's eyes; two over the cove.
  [418, 40, 850, 1, 34], [60, 17, 1290, 2, 44],
];
const REACH = 420;

export class Terns implements Mover {
  private readonly birds: Tern[] = [];
  private readonly mesh: Mesh<BufferGeometry, MeshStandardMaterial>;
  private readonly place: BufferAttribute;
  private readonly here = new Vector3();
  private readonly next = new Vector3();
  private readonly later = new Vector3();
  private readonly right = new Vector3();
  private readonly up = new Vector3();

  constructor(kit: Kit) {
    const random = createRandom(913);
    const index: number[] = [];
    const color: number[] = [];
    let first = 0;
    for (const [x, y, z, count, range] of PLACES) {
      for (let i = 0; i < count; i++) {
        const k = 0.6 + 0.6 * random();
        this.birds.push({
          first, size: 0.98 + 0.16 * random(), x: x + (random() - 0.5) * range, y: y + (random() - 0.3) * 7, z: z + (random() - 0.5) * range,
          a: range * k, b: range * k * (0.35 + 0.3 * random()), turn: random() * 6.28, speed: (8 + 3 * random()) / (range * k), phase: random() * 40,
        });
        const [b, w] = [BODY.length, WING.length];
        index.push(...BODY_FACES.map((q) => first + q), ...WING_FACES.map((q) => first + b + q), ...WING_FACES.map((q) => first + b + w + q));
        for (const [, , , tone] of BODY) color.push(...TONES[tone]);
        for (let side = 0; side < 2; side++) for (const [, , , , tone] of WING) color.push(...TONES[tone]);
        first += b + w * 2;
      }
    }
    const g = new BufferGeometry();
    this.place = new BufferAttribute(new Float32Array(first * 3).fill(-1000), 3).setUsage(DynamicDrawUsage);
    g.setAttribute('position', this.place);
    g.setAttribute('color', new BufferAttribute(new Float32Array(color), 3));
    g.setIndex(index);
    // Sun shines through the feathers from above.
    this.mesh = new Mesh(g, new MeshStandardMaterial({ name: 'vinhhy-terns', vertexColors: true, roughness: 0.75, side: DoubleSide, flatShading: true, emissive: 0xffffff, emissiveIntensity: 0.06 }));
    this.mesh.name = 'vinhhy-terns';
    this.mesh.frustumCulled = false;
    this.mesh.userData.moving = true;
    kit.add(this.mesh);
    kit.animate(this);
  }

  /** A figure of eight whose waist wanders, so that no two rounds are the same. */
  private at({ x, y, z, a, b, turn, speed, phase }: Tern, t: number, out: Vector3): Vector3 {
    const w = t * speed + phase;
    const heading = turn + 0.5 * Math.sin(w * 0.13);
    const u = a * Math.sin(w * 0.7);
    const v = b * Math.sin(w * 1.4 + 0.4 * Math.sin(w * 0.31));
    const c = Math.cos(heading);
    const s = Math.sin(heading);
    return out.set(x + c * u + s * v, y + 2.4 * Math.sin(w * 0.9 + 1) + 1.3 * Math.sin(w * 2.1), z - s * u + c * v);
  }

  update(_dt: number, view: WorldView): void {
    const { here, next, later, right, up, place } = this;
    const eye = view.camera.position;
    let any = false;
    for (const bird of this.birds) {
      const { first, size, phase } = bird;
      const t = view.time;
      if ((bird.x - eye.x) ** 2 + (bird.z - eye.z) ** 2 > REACH ** 2) {
        if (place.getY(first) > -500) for (let i = 0; i < BODY.length + WING.length * 2; i++) place.setXYZ(first + i, 0, -1000, 0);
        continue;
      }
      any = true;
      this.at(bird, t, here);
      this.at(bird, t + 0.15, next);
      this.at(bird, t + 0.3, later);
      const ahead = later.sub(next).normalize();
      const [ax, ay, az] = [ahead.x, ahead.y, ahead.z];
      next.sub(here).normalize();
      const curve = Math.max(-1, Math.min(1, (next.z * ax - next.x * az) * 9));
      right.set(-az, 0, ax).normalize();
      up.set(right.y * az - right.z * ay, right.z * ax - right.x * az, right.x * ay - right.y * ax);
      const c = Math.cos(curve);
      const s = Math.sin(curve);
      const rx = right.x * c + up.x * s, ry = right.y * c + up.y * s, rz = right.z * c + up.z * s;
      const ux = up.x * c - right.x * s, uy = up.y * c - right.y * s, uz = up.z * c - right.z * s;
      // Glides into the bends, works on the straights and uphill.
      const work = Math.max(0.05, Math.min(1, 0.55 + 0.9 * Math.sin(t * 0.43 + phase) - 0.7 * Math.abs(curve) + 2 * ay));
      const beat = Math.sin(t * 13 + phase * 3) * work * 0.62 + 0.1;
      const lag = Math.sin(t * 13 + phase * 3 - 0.8) * work * 0.35;
      let i = first;
      const put = (x: number, y: number, z: number): void => {
        x *= size;
        y *= size;
        z *= size;
        place.setXYZ(i++, here.x + rx * x + ux * y + ax * z, here.y + ry * x + uy * y + ay * z, here.z + rz * x + uz * y + az * z);
      };
      for (const [x, y, z] of BODY) put(x, y, z);
      for (const side of [1, -1]) for (const [x, y, z, bend] of WING) put(side * x * (1 - 0.1 * Math.abs(beat) * bend), y + x * (beat + lag * bend) * Math.min(1, bend * 2.2), z);
    }
    this.mesh.visible = any;
    if (any) place.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
