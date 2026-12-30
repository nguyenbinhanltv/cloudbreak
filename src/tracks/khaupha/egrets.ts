import { BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import type { Kit, Mover } from '../../world/landmarks/kit';
import { createRandom } from '../../world/road/noise';
import type { WorldView } from '../../world/types';

/**
 * Cattle egrets. They walk behind the buffaloes in a cut field beside the last straight; when the player comes near they go up
 * one after the other, cross the road in front of him and fly off down the brook. One draw call, moved here, asleep otherwise.
 */

/** Sections of a bird from the bill to the tail: height and distance ahead of its middle when it flies and when it stands, half width, half height, colour. */
const SPINE: readonly (readonly [flyY: number, flyZ: number, standY: number, standZ: number, w: number, h: number, tone: number])[] = [
  [0.012, 0.395, 0.6, 0.262, 0.003, 0.003, 1], [0.026, 0.318, 0.622, 0.186, 0.012, 0.014, 1], [0.034, 0.27, 0.63, 0.142, 0.026, 0.028, 0], [0.018, 0.215, 0.592, 0.094, 0.026, 0.028, 0],
  [-0.034, 0.165, 0.505, 0.098, 0.028, 0.034, 0], [-0.012, 0.1, 0.42, 0.092, 0.05, 0.055, 0], [0, 0.02, 0.352, 0.022, 0.075, 0.08, 0], [-0.002, -0.085, 0.292, -0.07, 0.07, 0.07, 0],
  [0.004, -0.185, 0.244, -0.156, 0.042, 0.034, 0], [0.004, -0.285, 0.198, -0.236, 0.05, 0.007, 0],
];
const SIDES = 6;
/** Right wing, leading and trailing edge by turns: x outwards, y, z, share of the beat. Folded it lies along the body. */
const WING: readonly (readonly [x: number, y: number, z: number, bend: number, foldX: number, foldY: number, foldZ: number])[] = [
  [0.045, 0.035, 0.085, 0, 0.05, 0.4, 0.05], [0.045, 0.02, -0.12, 0, 0.062, 0.31, 0.0], [0.19, 0.06, 0.125, 0.3, 0.07, 0.36, 0.0], [0.19, 0.04, -0.105, 0.3, 0.072, 0.27, -0.05],
  [0.335, 0.055, 0.07, 0.68, 0.062, 0.31, -0.09], [0.32, 0.04, -0.115, 0.66, 0.06, 0.24, -0.13], [0.455, 0.03, -0.02, 1, 0.03, 0.24, -0.2], [0.42, 0.03, -0.11, 0.95, 0.028, 0.215, -0.22],
];
const WING_FACES = [0, 1, 3, 0, 3, 2, 2, 3, 5, 2, 5, 4, 4, 5, 7, 4, 7, 6];
/** Two legs, each a thin blade of three corners more than it needs: hip, knee, foot. */
const LEG: readonly (readonly [flyY: number, flyZ: number, standY: number, standZ: number])[] = [[-0.03, -0.1, 0.27, -0.03], [-0.012, -0.3, 0.13, -0.045], [-0.006, -0.47, 0, -0.01]];
const CORNERS = SPINE.length * SIDES + WING.length * 2 + 2 * LEG.length * 2;
const TONES = [[0.84, 0.83, 0.79], [0.74, 0.43, 0.07], [0.05, 0.05, 0.05]] as const;

/** Where they feed, and the way they take: over the road, then down the valley. */
export const FIELD = { x: 991, z: -852, radius: 15 } as const;
export const WAY: readonly (readonly [x: number, up: number, z: number])[] = [[978, 7, -826], [955, 13, -790], [922, 19, -742], [884, 24, -670], [860, 30, -560], [842, 38, -420], [820, 48, -250]];
/** The player wakes them here. */
const WAKE = [2955, 3190] as const;
const COUNT = 13;
const SPEED = 10.5;
const GONE = 52;
const REACH = 460;

interface Egret {
  x: number; z: number; y: number;
  /** Direction it looks to while it feeds, its place in the flock, seconds it hesitates. */
  yaw: number; side: number; lift: number; back: number; wait: number; size: number; phase: number;
}

export class Egrets implements Mover {
  private readonly birds: Egret[] = [];
  private readonly mesh: Mesh<BufferGeometry, MeshStandardMaterial>;
  private readonly place: BufferAttribute;
  private readonly way: Vector3[];
  /** Seconds since the first one went up, or null while they feed. */
  private since: number | null = null;
  private drawn = '';
  private readonly here = new Vector3();
  private readonly next = new Vector3();
  private readonly ahead = new Vector3();
  private readonly right = new Vector3();
  private readonly up = new Vector3();

  constructor(kit: Kit) {
    const { site } = kit;
    const random = createRandom(3205);
    const height = (x: number, z: number): number => site.land(x, z, 20);
    this.way = WAY.map(([x, up, z]) => new Vector3(x, height(FIELD.x, FIELD.z) + up, z));
    const index: number[] = [];
    const color: number[] = [];
    for (let i = 0; i < COUNT; i++) {
      const a = i * 2.4 + random() * 0.8;
      const r = FIELD.radius * Math.sqrt((i + 0.6) / COUNT);
      const [x, z] = [FIELD.x + Math.cos(a) * r, FIELD.z + Math.sin(a) * r * 0.8];
      this.birds.push({
        x, z, y: height(x, z) + 0.02, yaw: random() * 6.28, side: (i % 2 ? 1 : -1) * (0.8 + 1.5 * Math.ceil(i / 2)) + (random() - 0.5) * 1.2, back: 1.5 * Math.ceil(i / 2) + random() * 1.6,
        lift: (random() - 0.5) * 2.2, wait: 0.15 * i + random() * 0.9, size: 1.06 + 0.16 * random(), phase: random() * 6.28,
      });
      const o = i * CORNERS;
      for (let k = 0; k + 1 < SPINE.length; k++) {
        for (let j = 0; j < SIDES; j++) {
          const [p, q] = [o + k * SIDES + j, o + k * SIDES + ((j + 1) % SIDES)];
          index.push(p, q, q + SIDES, p, q + SIDES, p + SIDES);
        }
      }
      const w = o + SPINE.length * SIDES;
      for (const side of [0, 1]) index.push(...WING_FACES.map((f) => w + side * WING.length + f));
      const l = w + WING.length * 2;
      for (const leg of [0, 1]) for (const k of [0, 1]) index.push(...[0, 1, 3, 0, 3, 2].map((f) => l + leg * LEG.length * 2 + k * 2 + f));
      for (const s of SPINE) for (let j = 0; j < SIDES; j++) color.push(...TONES[s[6]]);
      for (let k = 0; k < WING.length * 2; k++) color.push(...TONES[0]);
      for (let k = 0; k < LEG.length * 4; k++) color.push(...TONES[2]);
    }
    const g = new BufferGeometry();
    this.place = new BufferAttribute(new Float32Array(COUNT * CORNERS * 3), 3).setUsage(DynamicDrawUsage);
    g.setAttribute('position', this.place);
    g.setAttribute('color', new BufferAttribute(new Float32Array(color), 3));
    g.setIndex(index);
    // The low sun shines through their wings.
    this.mesh = new Mesh(g, new MeshStandardMaterial({ name: 'khaupha-egrets', vertexColors: true, roughness: 0.8, side: DoubleSide, emissive: 0xffe8c0, emissiveIntensity: 0.05 }));
    this.mesh.name = 'khaupha-egrets';
    this.mesh.frustumCulled = false;
    this.mesh.userData.moving = true;
    this.mesh.userData.alwaysVisible = true;
    kit.add(this.mesh);
    kit.animate(this);
  }

  reset(): void {
    this.since = null;
    this.drawn = '';
  }

  update(dt: number, { camera, playerS, time, night }: WorldView): void {
    if (night) {
      // They sleep in the trees along the brook.
      this.mesh.visible = false;
      return;
    }
    if (this.since === null && playerS > WAKE[0] && playerS < WAKE[1]) this.since = 0;
    else if (this.since !== null) this.since += dt;
    const eye = camera.position;
    const near = Math.hypot(FIELD.x - eye.x, FIELD.z - eye.z) < REACH;
    this.mesh.visible = near && (this.since ?? 0) < GONE;
    if (!this.mesh.visible) return;
    // While they feed only a head goes up now and then: four pictures a second are plenty.
    const key = this.since === null ? String(Math.floor(time * 4)) : '';
    if (key && key === this.drawn) return;
    this.drawn = key;
    this.birds.forEach((b, i) => this.pose(b, i * CORNERS, time));
    this.place.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
  }

  /** A place on the way of the flock, `along` metres from its start. */
  private sample(along: number, out: Vector3): Vector3 {
    let k = 0;
    let rest = along;
    for (; k < this.way.length - 2; k++) {
      const l = this.way[k].distanceTo(this.way[k + 1]);
      if (rest < l) break;
      rest -= l;
    }
    const l = this.way[k].distanceTo(this.way[k + 1]);
    const t = rest / l;
    const w = this.way;
    const [a, b, c, d] = [w[Math.max(0, k - 1)], w[k], w[k + 1], w[Math.min(w.length - 1, k + 2)]];
    const f = (p: number, q: number, r: number, s: number): number => 0.5 * (2 * q + (r - p) * t + (2 * p - 5 * q + 4 * r - s) * t * t + (3 * q - p - 3 * r + s) * t * t * t);
    return out.set(f(a.x, b.x, c.x, d.x), f(a.y, b.y, c.y, d.y), f(a.z, b.z, c.z, d.z));
  }

  /** Where the bird is `t` seconds after it left the ground. */
  private fly(b: Egret, t: number, out: Vector3): Vector3 {
    const { ahead, right } = this;
    const along = Math.max(0, t * SPEED - b.back - 9);
    this.sample(along + 2, ahead).sub(this.sample(along, out)).setY(0).normalize();
    right.set(-ahead.z, 0, ahead.x);
    out.addScaledVector(right, b.side + 0.5 * Math.sin(t * 0.7 + b.phase));
    out.y += b.lift + 0.5 * Math.sin(t * 0.9 + b.phase * 2);
    // The first seconds lead from its own spot into the line.
    const join = smooth(0, 4.2, t);
    out.x = b.x + (out.x - b.x) * join;
    out.z = b.z + (out.z - b.z) * join;
    out.y = b.y + 0.3 + (out.y - b.y - 0.3) * smooth(-0.2, 4.6, t);
    return out;
  }

  private pose(b: Egret, first: number, time: number): void {
    const { here, next, ahead, right, up, place } = this;
    const t = this.since === null ? -1 : this.since - b.wait;
    const air = smooth(0, 0.7, t);
    let bank = 0;
    if (t > 0) {
      this.fly(b, t, here);
      this.fly(b, t + 0.12, next);
      const later = this.fly(b, t + 0.5, up);
      const [ux, uz] = [later.x - next.x, later.z - next.z];
      ahead.subVectors(next, here).normalize();
      const l = Math.hypot(ux, uz) || 1;
      bank = Math.max(-0.7, Math.min(0.7, ((ahead.z * ux - ahead.x * uz) / l) * -3));
      ahead.y *= 0.8;
      ahead.normalize();
    } else {
      // It turns to another tuft now and then.
      const yaw = b.yaw + 0.8 * Math.sin(Math.floor(time * 0.21 + b.phase) * 2.7);
      here.set(b.x, b.y, b.z);
      ahead.set(Math.sin(yaw), 0, Math.cos(yaw));
    }
    right.set(-ahead.z, 0, ahead.x).normalize();
    up.crossVectors(right, ahead);
    const [c, s] = [Math.cos(bank), Math.sin(bank)];
    const [rx, ry, rz] = [right.x * c + up.x * s, right.y * c + up.y * s, right.z * c + up.z * s];
    const [vx, vy, vz] = [up.x * c - right.x * s, up.y * c - right.y * s, up.z * c - right.z * s];
    const rate = 6.4 * 2.8;
    const hard = t < 4 ? 1 : 0.62 + 0.3 * Math.sin(t * 0.8 + b.phase);
    const beat = air * (Math.sin(t * rate * 0.72 + b.phase) * 0.72 * hard + 0.1);
    const lag = air * Math.sin(t * rate * 0.72 + b.phase - 0.9) * 0.4 * hard;
    const heave = air * -0.03 * Math.sin(t * rate * 0.72 + b.phase);
    // Feeding: neck down to the stubble, up again to look round.
    const peck = (1 - air) * smooth(0.35, 0.8, Math.sin(time * 0.6 + b.phase * 3));
    let i = first;
    const put = (x: number, y: number, z: number): void => {
      x *= b.size; y = (y + heave) * b.size; z *= b.size;
      place.setXYZ(i++, here.x + rx * x + vx * y + ahead.x * z, here.y + ry * x + vy * y + ahead.y * z, here.z + rz * x + vz * y + ahead.z * z);
    };
    for (const [k, [fy, fz, gy, gz, w, h]] of SPINE.entries()) {
      const reach = peck * Math.max(0, 1 - k / 5);
      const y = mix(gy - reach * 0.5, fy, air);
      const z = mix(gz + reach * 0.13, fz, air);
      for (let j = 0; j < SIDES; j++) {
        const a = (j / SIDES) * Math.PI * 2;
        put(Math.cos(a) * w, y + Math.sin(a) * h, z + (1 - air) * Math.sin(a) * h * (k > 4 ? 0.7 : 0));
      }
    }
    for (const side of [1, -1]) {
      for (const [x, y, z, bend, ox, oy, oz] of WING) {
        put(side * mix(ox, x * (1 - 0.12 * Math.abs(beat) * bend), air), mix(oy, y + x * (beat + lag * bend) * Math.min(1, bend * 2.4), air), mix(oz, z, air));
      }
    }
    for (const side of [1, -1]) for (const [fy, fz, gy, gz] of LEG) for (const q of [-1, 1]) put(side * mix(0.032, 0.012, air) + q * 0.006, mix(gy, fy, air), mix(gz, fz, air));
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
