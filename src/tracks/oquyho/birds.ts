import { BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import type { Kit, Mover } from '../../world/landmarks/kit';
import { createRandom } from '../../world/road/noise';
import type { WorldView } from '../../world/types';

/**
 * Two buzzards that circle over the bowl without a wingbeat, and a flock of swifts that hunts along the edge of the clouds.
 * A few hundred corners in one draw call, moved here.
 */

/** A bird from beak to tail (z forward) and out along one wing (x). `bend` 0..1 = how much a corner follows the wingbeat. */
interface Plan {
  body: readonly (readonly [x: number, y: number, z: number])[];
  bodyFaces: readonly number[];
  /** Right wing; the left one mirrors it. */
  wing: readonly (readonly [x: number, y: number, z: number, bend: number])[];
  wingFaces: readonly number[];
  dark: readonly [number, number, number];
  pale: readonly [number, number, number];
}

/** Broad wings held in a shallow V, five open fingers, a rounded fan of a tail. Wing span 1.36 m. */
const BUZZARD: Plan = {
  body: [
    [0, 0.01, 0.27], [0.034, 0.02, 0.2], [0.062, 0, 0.1], [0.055, 0, -0.08], [0.035, 0, -0.2], [0.115, 0, -0.38], [0.05, 0, -0.42], [0, 0, -0.43],
    [-0.05, 0, -0.42], [-0.115, 0, -0.38], [-0.035, 0, -0.2], [-0.055, 0, -0.08], [-0.062, 0, 0.1], [-0.034, 0.02, 0.2], [0, 0.055, 0.05], [0, -0.07, 0.04],
  ],
  bodyFaces: [
    0, 14, 1, 1, 14, 2, 2, 14, 3, 3, 14, 4, 4, 14, 10, 10, 14, 11, 11, 14, 12, 12, 14, 13, 13, 14, 0,
    0, 1, 15, 1, 2, 15, 2, 3, 15, 3, 4, 15, 4, 10, 15, 10, 11, 15, 11, 12, 15, 12, 13, 15, 13, 0, 15, 4, 5, 6, 4, 6, 7, 4, 7, 10, 10, 7, 8, 10, 8, 9,
  ],
  wing: [
    [0.05, 0.01, 0.13, 0], [0.05, 0, -0.12, 0], [0.24, 0.04, 0.185, 0.3], [0.24, 0.03, -0.13, 0.3], [0.43, 0.075, 0.15, 0.65], [0.44, 0.06, -0.1, 0.65],
    [0.56, 0.1, 0.12, 0.85], [0.555, 0.09, -0.05, 0.85],
    // Fingers: tips and the notches between them.
    [0.685, 0.15, 0.085, 1], [0.6, 0.11, 0.06, 0.9], [0.69, 0.155, 0.035, 1], [0.6, 0.105, 0.02, 0.9], [0.675, 0.15, -0.02, 1], [0.59, 0.1, -0.015, 0.9], [0.64, 0.13, -0.07, 0.95],
  ],
  wingFaces: [0, 1, 3, 0, 3, 2, 2, 3, 5, 2, 5, 4, 4, 5, 7, 4, 7, 6, 6, 9, 8, 6, 11, 9, 9, 11, 10, 6, 7, 11, 11, 13, 12, 11, 7, 13, 13, 7, 14],
  dark: [0.035, 0.024, 0.016],
  pale: [0.2, 0.155, 0.11],
};

/** Long sickles on a small dark body. Wing span 0.42 m. */
const SWIFT: Plan = {
  body: [[0, 0, 0.09], [0.016, 0, 0.02], [0, 0.014, 0.02], [-0.016, 0, 0.02], [0.018, 0, -0.11], [0, 0, -0.075], [-0.018, 0, -0.11]],
  bodyFaces: [0, 2, 1, 0, 3, 2, 1, 2, 5, 3, 5, 2, 1, 5, 4, 3, 6, 5],
  wing: [[0.012, 0.004, 0.045, 0], [0.012, 0, -0.02, 0], [0.1, 0.018, 0.05, 0.5], [0.1, 0.014, 0.012, 0.5], [0.21, 0.026, -0.03, 1]],
  wingFaces: [0, 1, 3, 0, 3, 2, 2, 3, 4],
  dark: [0.018, 0.016, 0.016],
  pale: [0.03, 0.027, 0.026],
};

interface Bird {
  plan: Plan;
  size: number;
  first: number;
  phase: number;
  /** Place in its flock, in metres. */
  own: Vector3;
  flock: Flock;
}

interface Flock {
  /** Where its middle is at a moment. */
  at(t: number, out: Vector3): Vector3;
  /** Metres from the camera beyond which nobody sees it. */
  reach: number;
  soars: boolean;
}

export class Birds implements Mover {
  private readonly birds: Bird[] = [];
  private readonly mesh: Mesh<BufferGeometry, MeshStandardMaterial>;
  private readonly place: BufferAttribute;
  private readonly a = new Vector3();
  private readonly b = new Vector3();
  private readonly ahead = new Vector3();
  private readonly right = new Vector3();
  private readonly up = new Vector3();

  constructor(kit: Kit) {
    const random = createRandom(4107);
    // Over the bowl, a little above the ridge road, where the slope in the morning sun begins to breathe.
    const circle = (x: number, y: number, z: number, r: number, period: number, turn: number): Flock => ({
      soars: true,
      reach: 520,
      at: (t, out) => {
        const u = turn + (t / period) * Math.PI * 2;
        return out.set(x + Math.cos(u) * r + Math.sin(t * 0.031) * 14, y + Math.sin(t * 0.09 + turn) * 5, z + Math.sin(u) * r * 0.86 + Math.sin(t * 0.023) * 10);
      },
    });
    const count = [
      { flock: circle(24, 372, -1098, 27, 19, 0), n: 1, plan: BUZZARD },
      { flock: circle(66, 384, -1064, 34, 23, 2.6), n: 1, plan: BUZZARD },
      // Along the northern edge of the ridge, over the clouds, in long loops.
      {
        flock: {
          soars: false,
          reach: 420,
          at: (t: number, out: Vector3) => out.set(190 + Math.sin(t * 0.075) * 170, 318 + Math.sin(t * 0.21) * 15, -1452 + Math.sin(t * 0.15) * 46 - Math.sin(t * 0.075) * 40),
        },
        n: 34, plan: SWIFT,
      },
    ];
    const index: number[] = [];
    const color: number[] = [];
    let first = 0;
    for (const { flock, n, plan } of count) {
      for (let i = 0; i < n; i++) {
        const own = flock.soars ? new Vector3() : new Vector3((random() - 0.5) * 34, (random() - 0.5) * 11, (random() - 0.5) * 20);
        this.birds.push({ plan, size: flock.soars ? 1.06 : 0.92 + random() * 0.2, first, phase: random() * 40, own, flock });
        const wing = plan.wing.length;
        const body = plan.body.length;
        index.push(...plan.bodyFaces.map((k) => first + k), ...plan.wingFaces.map((k) => first + body + k), ...plan.wingFaces.map((k) => first + body + wing + k));
        plan.body.forEach(([, y]) => color.push(...(y < 0 ? plan.pale : plan.dark)));
        for (let side = 0; side < 2; side++) plan.wing.forEach(([x, , z], k) => color.push(...(z < 0.03 && x < 0.56 && k > 1 && plan === BUZZARD ? plan.pale : plan.dark)));
        first += body + wing * 2;
      }
    }
    const g = new BufferGeometry();
    this.place = new BufferAttribute(new Float32Array(first * 3), 3).setUsage(DynamicDrawUsage);
    g.setAttribute('position', this.place);
    g.setAttribute('color', new BufferAttribute(new Float32Array(color), 3));
    g.setIndex(index);
    this.mesh = new Mesh(g, new MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: DoubleSide, flatShading: true }));
    this.mesh.name = 'oquyho-birds';
    this.mesh.material.userData.snowless = true;
    this.mesh.frustumCulled = false;
    kit.add(this.mesh);
    kit.animate(this);
  }

  update(_dt: number, view: WorldView): void {
    const { a, b, ahead, right, up, place } = this;
    const eye = view.camera.position;
    let any = false;
    const flocks = new Map<Flock, boolean>();
    for (const bird of this.birds) {
      const { plan, flock, own, phase, size, first } = bird;
      const t = view.time + (flock.soars ? 0 : 0.04 * phase);
      let seen = flocks.get(flock);
      if (seen === undefined) flocks.set(flock, (seen = flock.at(t, a).distanceToSquared(eye) < flock.reach ** 2));
      if (!seen) {
        if (place.getY(first) > -500) for (let i = 0; i < plan.body.length + plan.wing.length * 2; i++) place.setXYZ(first + i, 0, -1000, 0);
        continue;
      }
      any = true;
      // Each bird of the flock swings about its place, so that the cloud of them turns itself inside out.
      const where = (time: number, out: Vector3): Vector3 => {
        flock.at(time, out);
        if (flock.soars) return out;
        const w = 0.55 + 0.012 * phase;
        out.x += own.x * Math.cos(time * w * 0.4 + phase) + Math.sin(time * w + phase) * 4;
        out.y += own.y + Math.sin(time * w * 1.3 + phase * 2) * 2.2;
        out.z += own.z * Math.sin(time * w * 0.4 + phase) + Math.cos(time * w * 0.8 + phase) * 4;
        return out;
      };
      where(t, a);
      where(t + 0.12, b);
      ahead.subVectors(b, a).normalize();
      // It leans into its turn: the change of direction tells how far.
      where(t + 0.24, up);
      up.sub(b).normalize();
      const lean = Math.max(-0.9, Math.min(0.9, (ahead.z * up.x - ahead.x * up.z) * (flock.soars ? 13 : 5)));
      right.set(-ahead.z, 0, ahead.x).normalize();
      up.crossVectors(right, ahead).normalize();
      const c = Math.cos(lean);
      const s = Math.sin(lean);
      const [rx, ry, rz] = [right.x * c + up.x * s, right.y * c + up.y * s, right.z * c + up.z * s];
      const [ux, uy, uz] = [up.x * c - right.x * s, up.y * c - right.y * s, up.z * c - right.z * s];
      // Buzzards beat their wings three times in half a minute; swifts flutter and glide in turns.
      const rest = flock.soars ? Math.max(0, Math.sin(t * 0.21 + phase) * 8 - 7.2) / 0.8 : Math.max(0, Math.min(1, Math.sin(t * 0.8 + phase) * 2 + 0.7));
      const beat = Math.sin(t * (flock.soars ? 11 : 46) + phase) * rest * (flock.soars ? 0.34 : 0.62);
      const put = (i: number, x: number, y: number, z: number): void => {
        x *= size;
        y *= size;
        z *= size;
        place.setXYZ(i, a.x + rx * x + ux * y + ahead.x * z, a.y + ry * x + uy * y + ahead.y * z, a.z + rz * x + uz * y + ahead.z * z);
      };
      let i = first;
      for (const [x, y, z] of plan.body) put(i++, x, y, z);
      for (const side of [1, -1]) for (const [x, y, z, bend] of plan.wing) put(i++, side * x * (1 - 0.08 * Math.abs(beat) * bend), y + x * beat * bend * 1.6, z);
    }
    this.mesh.visible = any;
    if (any) place.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
