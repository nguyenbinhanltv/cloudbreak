import { BufferAttribute, BufferGeometry, CatmullRomCurve3, DataTexture, InstancedMesh, LinearFilter, LinearMipmapLinearFilter, Matrix4, MeshStandardMaterial, Quaternion, RGBAFormat, Vector3 } from 'three';
import type { Ground2 } from '../plans/flora';
import { createRandom } from '../road/noise';
import type { WorldView } from '../types';
import type { Batch } from './batch';
import type { Kit, Mover } from './kit';
import type { LampSpec } from './lamps';

const UP = new Vector3(0, 1, 0);
const X = new Vector3(1, 0, 0);
const Z = new Vector3(0, 0, 1);
const RAD = Math.PI / 180;

export interface FloatOptions {
  /** Radians it rolls to each side, and metres it rises and falls. Default: a fishing boat in the bay. */
  roll?: number;
  heave?: number;
  /** Metres per second: it draws a wake on a wide circle to the left of its course, or round its `route`. */
  speed?: number;
  /** A closed round that it follows for ever, such as up and down a river. Its place and course then say nothing. */
  route?: readonly Ground2[];
  /** Width of the wake, 1 = that of a fishing boat of eleven metres. */
  wake?: number;
}

interface Floating {
  handle: number;
  x: number;
  z: number;
  course: number;
  /** Radians per second along a wide circle and its radius, or rounds per second on a route, for boats under way. */
  turn: number;
  circle: number;
  route: CatmullRomCurve3 | null;
  phase: number;
  roll: number;
  heave: number;
  wake: number;
  width: number;
}

/** Things afloat at y = 0: they roll on the swell, and some are under way and draw a wake. */
export class Fleet implements Mover {
  private wakes: InstancedMesh | null = null;
  private readonly floating: Floating[] = [];
  private readonly batch: Batch;
  private readonly p = new Vector3();
  private readonly ahead = new Vector3();
  private readonly size = new Vector3();
  private readonly q = new Quaternion();
  private readonly tilt = new Quaternion();
  private readonly one = new Vector3(1, 1, 1);
  private readonly m = new Matrix4();

  /** `random` gives every boat its own rhythm. */
  constructor(
    private readonly kit: Kit,
    private readonly random: () => number,
    name = 'boats',
  ) {
    this.batch = kit.moving(name);
  }

  /** Sets a boat on the water; `course` in degrees as for the road (0 = north, 90 = west). Returns its number, or -1 over dry land. */
  float(model: string, x: number, z: number, course: number, { roll = 0.055, heave = 0.16, speed = 0, route, wake = 1 }: FloatOptions = {}): number {
    const { site } = this.kit;
    if (site.landed && site.terrain.heightAt(x, z) > -0.5) return -1;
    const circle = 420;
    const handle = this.batch.place(model, this.m.identity(), { detail: 1.7, fade: 1.6 });
    if (handle < 0) return -1;
    const round = route ? new CatmullRomCurve3(route.map(([rx, rz]) => new Vector3(rx, 0, rz)), true) : null;
    this.floating.push({
      handle, x, z, course: course * RAD, turn: speed / (round?.getLength() ?? circle), circle, route: round, phase: this.random() * 6.28, roll, heave,
      wake: speed && wake ? this.floating.filter((b) => b.wake >= 0).length : -1, width: wake,
    });
    return this.floating.length - 1;
  }

  /** Lamps on a boat at anchor, in its own coordinates. */
  light(boat: number, lamps: readonly LampSpec[]): void {
    const { x, z, course } = this.floating[boat];
    const p = new Vector3();
    for (const [lx, ly, lz, color, size, flash] of lamps) {
      p.set(x + Math.cos(course) * lx + Math.sin(course) * lz, ly, z - Math.sin(course) * lx + Math.cos(course) * lz);
      this.kit.lamps.add(p, color, size, flash);
    }
  }

  /** Call once after the last boat: lays the wakes and sets everything in motion. */
  launch(): void {
    this.kit.animate(this);
    const count = this.floating.filter((b) => b.wake >= 0).length;
    if (!count) return;
    const rows = 14;
    const g = new BufferGeometry();
    const position = new Float32Array((rows + 1) * 3 * 3);
    const normal = new Float32Array(position.length);
    const uv = new Float32Array((rows + 1) * 3 * 2);
    const index: number[] = [];
    for (let i = 0; i <= rows; i++) {
      const v = i / rows;
      for (let k = 0; k < 3; k++) {
        const o = i * 3 + k;
        // From the bow backwards, opening like every ship's wave.
        position.set([(k - 1) * (1.6 + 13.5 * v), 0.1, -5.5 + v * 78], o * 3);
        normal.set([0, 1, 0], o * 3);
        uv.set([k / 2, v], o * 2);
        if (i < rows && k < 2) index.push(o, o + 3, o + 1, o + 1, o + 3, o + 4);
      }
    }
    g.setAttribute('position', new BufferAttribute(position, 3));
    g.setAttribute('normal', new BufferAttribute(normal, 3));
    g.setAttribute('uv', new BufferAttribute(uv, 2));
    g.setIndex(index);
    const material = new MeshStandardMaterial({ name: 'landmark-wake', color: 0xe4ecee, roughness: 0.95, metalness: 0, map: wakeTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.wakes = new InstancedMesh(g, material, count);
    this.wakes.name = 'landmark-wakes';
    this.wakes.frustumCulled = false;
    this.wakes.userData.moving = true;
    this.wakes.renderOrder = 2;
    this.wakes.receiveShadow = false;
    this.kit.add(this.wakes);
  }

  update(_dt: number, { time, camera }: WorldView): void {
    const { batch, wakes } = this;
    for (const b of this.floating) {
      let { x, z, course } = b;
      if (b.route) {
        b.route.getPointAt((time * b.turn) % 1, this.p);
        b.route.getTangentAt((time * b.turn) % 1, this.ahead);
        x = this.p.x;
        z = this.p.z;
        course = Math.atan2(-this.ahead.x, -this.ahead.z);
      } else if (b.turn) {
        const a = course + b.turn * time;
        // The circle lies to the left of the starting course.
        x += b.circle * (Math.cos(a) - Math.cos(course));
        z -= b.circle * (Math.sin(a) - Math.sin(course));
        course = a;
      } else if ((x - camera.position.x) ** 2 + (z - camera.position.z) ** 2 > 2600 * 2600 && b.phase >= 0 && time > 2) continue;
      const w = time * (b.heave > 0.1 ? 1.05 : 1.35) + b.phase;
      this.p.set(x, b.heave * Math.sin(w * 0.8), z);
      this.q.setFromAxisAngle(UP, course + 0.03 * Math.sin(w * 0.23));
      this.tilt.setFromAxisAngle(Z, b.roll * (Math.sin(w) + 0.4 * Math.sin(w * 1.73 + 1)));
      this.q.multiply(this.tilt);
      this.tilt.setFromAxisAngle(X, b.roll * 0.45 * Math.sin(w * 0.71 + 2) + (b.turn ? 0.025 : 0));
      this.q.multiply(this.tilt);
      this.m.compose(this.p, this.q, this.one);
      batch.move(b.handle, this.m);
      if (b.wake >= 0 && wakes) {
        this.p.y = 0;
        this.m.compose(this.p, this.q.setFromAxisAngle(UP, course), this.size.setScalar(b.width));
        wakes.setMatrixAt(b.wake, this.m);
      }
    }
    if (wakes) wakes.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    if (!this.wakes) return;
    this.wakes.removeFromParent();
    this.wakes.geometry.dispose();
    const material = this.wakes.material as MeshStandardMaterial;
    material.map?.dispose();
    material.dispose();
    this.wakes.dispose();
  }
}

/** White foam whose alpha draws the two arms of the bow wave and the churned water between them. */
function wakeTexture(): DataTexture {
  const w = 64;
  const h = 256;
  const data = new Uint8Array(w * h * 4);
  const random = createRandom(31);
  const grain = Float32Array.from({ length: 17 * 65 }, () => random());
  const noise = (x: number, y: number): number => {
    const i = Math.floor(x);
    const j = Math.floor(y);
    const fx = x - i;
    const fy = y - j;
    const at = (a: number, b: number): number => grain[(b % 64) * 17 + (a % 16)];
    return (at(i, j) * (1 - fx) + at(i + 1, j) * fx) * (1 - fy) + (at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx) * fy;
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const v = y / (h - 1);
      const u = Math.abs((x + 0.5) / w - 0.5) * 2;
      const n = 0.6 * noise((x / w) * 9, v * 34) + 0.4 * noise((x / w) * 15, v * 60);
      const arm = Math.exp(-(((u - 0.82) / (0.05 + 0.1 * v)) ** 2)) * (1 - v) ** 1.3;
      const churn = Math.exp(-((u / (0.5 - 0.3 * v)) ** 2)) * (1 - v) ** 2 * (v > 0.12 ? 1 : v / 0.12);
      const a = Math.max(arm * 0.8, churn * 0.85) * Math.min(1, Math.max(0, n * 2.3 - 0.45));
      const o = (y * w + x) * 4;
      data[o] = data[o + 1] = data[o + 2] = 255;
      data[o + 3] = Math.round(Math.min(1, a) * 235);
    }
  }
  const t = new DataTexture(data, w, h, RGBAFormat);
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}
