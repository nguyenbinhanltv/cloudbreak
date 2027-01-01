import { DoubleSide, type Mesh, type Vector3 } from 'three';
import {
  FRAGMENT_END,
  FRAGMENT_PARS,
  InstancedLayer,
  QUAD,
  VERTEX_END,
  VERTEX_PARS,
  createFxMaterial,
  type FxUniforms,
} from './fx-common';

const VERTEX = /* glsl */ `
${VERTEX_PARS}
attribute vec4 iA;   // one end, half width
attribute vec4 iB;   // other end, half width
attribute vec4 iTA;  // tangent and brightness at A
attribute vec4 iTB;
attribute vec3 iColor;
varying float vSide;
varying vec3 vLight;

void main() {
  // Neighbouring pieces share their end point and tangent, so the ribbon has no cracks and no doubled joints.
  float t = position.x * 0.5 + 0.5;
  vec4 p = mix( iA, iB, t );
  vec4 tangent = mix( iTA, iTB, t );
  vec3 toEye = cameraPosition - p.xyz;
  float dist = length( toEye );
  vec3 side = normalize( cross( tangent.xyz, toEye ) );
  float width = max( p.w, uPixel * dist * 1.1 );
  float near = smoothstep( 1.9, 4.2, dist );
  vLight = iColor * tangent.w * near * ( p.w / width );
  vSide = position.y;
  vec3 world = p.xyz + side * position.y * width;
  ${VERTEX_END}
}
`;

const FRAGMENT = /* glsl */ `
${FRAGMENT_PARS}
varying float vSide;
varying vec3 vLight;

void main() {
  float y = vSide * vSide;
  float body = max( 0.0, exp( - y * 4.0 ) - 0.0183 ) * 0.7 + 0.4 * exp( - y * 22.0 );
  light = vLight * body * uGlow;
  ${FRAGMENT_END}
}
`;

/** Lamps that can leave a trail: tail lights left and right, exhausts left and right. */
export const ANCHORS = 4;
const POINTS = 28;
const SPACING = 0.32;

/** Where the lamps of one car were over the last metres. */
export class TrailHistory {
  /** Slot 0 follows the car, the others are fixed in the world, newest first. */
  readonly points = new Float32Array(POINTS * ANCHORS * 3);
  /** Metres from slot i - 1 to slot i. */
  readonly gap = new Float32Array(POINTS);
  count = 0;

  clear(): void {
    this.count = 0;
  }

  /** Call once per frame with the current lamp positions. */
  record(lamps: readonly Vector3[]): void {
    const p = this.points;
    if (this.count >= 2) {
      const moved = Math.hypot(lamps[0].x - p[ANCHORS * 3], lamps[0].y - p[ANCHORS * 3 + 1], lamps[0].z - p[ANCHORS * 3 + 2]);
      if (moved >= SPACING) {
        // Freeze the live point and start a new one.
        p.copyWithin(ANCHORS * 3, 0, (POINTS - 1) * ANCHORS * 3);
        this.gap.copyWithin(1, 0, POINTS - 1);
        this.count = Math.min(POINTS, this.count + 1);
      }
    } else if (this.count === 1) {
      p.copyWithin(ANCHORS * 3, 0, ANCHORS * 3);
      this.count = 2;
    } else this.count = 1;
    for (let a = 0; a < ANCHORS; a++) {
      p[a * 3] = lamps[a].x;
      p[a * 3 + 1] = lamps[a].y;
      p[a * 3 + 2] = lamps[a].z;
    }
    if (this.count >= 2) {
      this.gap[1] = Math.hypot(p[0] - p[ANCHORS * 3], p[1] - p[ANCHORS * 3 + 1], p[2] - p[ANCHORS * 3 + 2]);
    }
  }
}

/** Thin glowing ribbons behind lamps and exhausts, all in one draw call. */
export class LightTrails {
  readonly mesh: Mesh;
  private readonly layer: InstancedLayer;
  private count = 0;

  constructor(uniforms: FxUniforms, capacity: number) {
    this.layer = new InstancedLayer({
      name: 'fx-trails',
      capacity,
      layout: { iA: 4, iB: 4, iTA: 4, iTB: 4, iColor: 3 },
      shape: QUAD,
      material: createFxMaterial({ name: 'fx-trails', shared: uniforms, vertex: VERTEX, fragment: FRAGMENT, side: DoubleSide }),
      order: 10,
    });
    this.mesh = this.layer.mesh;
  }

  /** Draws the last `length` metres behind one lamp. `r, g, b` is radiance at the lamp; it fades to nothing. `spread`: how much wider it gets on the way. */
  add(history: TrailHistory, anchor: number, length: number, width: number, r: number, g: number, b: number, spread = -0.6): void {
    if (length < 0.05 || r + g + b < 0.004) return;
    const { points, gap, count } = history;
    const d = this.layer.data;
    let done = 0;
    for (let i = 0; i < count - 1 && done < length && this.count < this.layer.capacity; i++) {
      const step = gap[i + 1];
      if (step < 1e-3) continue;
      const share = Math.min(1, (length - done) / step);
      const a = (i * ANCHORS + anchor) * 3;
      const c = a + ANCHORS * 3;
      const w = this.count++ * this.layer.stride;
      const u0 = done / length;
      const u1 = (done + step * share) / length;
      d[w] = points[a];
      d[w + 1] = points[a + 1];
      d[w + 2] = points[a + 2];
      d[w + 3] = width * (1 + spread * u0);
      d[w + 4] = points[a] + (points[c] - points[a]) * share;
      d[w + 5] = points[a + 1] + (points[c + 1] - points[a + 1]) * share;
      d[w + 6] = points[a + 2] + (points[c + 2] - points[a + 2]) * share;
      d[w + 7] = width * (1 + spread * u1);
      this.tangent(points, i, count, anchor, w + 8);
      d[w + 11] = (1 - u0) * (1 - u0);
      this.tangent(points, i + 1, count, anchor, w + 12);
      d[w + 15] = (1 - u1) * (1 - u1);
      d[w + 16] = r;
      d[w + 17] = g;
      d[w + 18] = b;
      done += step;
    }
  }

  private tangent(points: Float32Array, i: number, count: number, anchor: number, w: number): void {
    const a = (Math.max(0, i - 1) * ANCHORS + anchor) * 3;
    const b = (Math.min(count - 1, i + 1) * ANCHORS + anchor) * 3;
    const x = points[a] - points[b];
    const y = points[a + 1] - points[b + 1];
    const z = points[a + 2] - points[b + 2];
    const l = 1 / (Math.hypot(x, y, z) || 1);
    this.layer.data[w] = x * l;
    this.layer.data[w + 1] = y * l;
    this.layer.data[w + 2] = z * l;
  }

  commit(): void {
    this.layer.commit(this.count);
    this.count = 0;
  }

  dispose(): void {
    this.layer.dispose();
  }
}
