import type { Mesh, PerspectiveCamera, Vector3 } from 'three';
import {
  FRAGMENT_END,
  FRAGMENT_PARS,
  InstancedLayer,
  QUAD,
  STREAK_PARS,
  VERTEX_END,
  VERTEX_PARS,
  createFxMaterial,
  type FxUniforms,
} from './fx-common';

/** Small fast things that the eye sees as streaks. */
export interface GlintKind {
  life: number;
  gravity: number;
  drag: number;
  /** Speed kept when it hits the road; 0 ends there. */
  bounce: number;
  /** Radius, metres. */
  width: number;
  /** Exposure time that turns motion into length, seconds. */
  shutter: number;
  /** true: glows by itself and cools down. false: water, lit by sun and sky. */
  hot: boolean;
}

export const GLINTS = {
  spark: { life: 0.7, gravity: 11, drag: 0.8, bounce: 0.42, width: 0.0095, shutter: 1 / 58, hot: true },
  ember: { life: 0.42, gravity: 1.5, drag: 3.2, bounce: 0.3, width: 0.008, shutter: 1 / 80, hot: true },
  drop: { life: 0.55, gravity: 9.8, drag: 1.3, bounce: 0, width: 0.0105, shutter: 1 / 95, hot: false },
} as const satisfies Record<string, GlintKind>;

const KINDS: readonly GlintKind[] = Object.values(GLINTS);

export interface GlintSpawn {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  /** Multiplies width and brightness. */
  scale: number;
  life: number;
  ground: number;
  slopeX: number;
  slopeZ: number;
}

const MAX_GLOWS = 48;
const S = 14;
const [X, Y, Z, VX, VY, VZ, AGE, LIFE, SCALE, KIND, GROUND, SLOPE_X, SLOPE_Z, FLICK] = Array.from({ length: S }, (_, i) => i);

const VERTEX = /* glsl */ `
${VERTEX_PARS}
${STREAK_PARS}
attribute vec4 iPos;    // centre, radius
attribute vec4 iAxis;   // half the streak, shape: 0 hot streak, 1 round glow, 2 water
attribute vec4 iLight;  // radiance, cover for water
varying vec2 vQ;
varying vec4 vLight;
flat varying float vShape;

void main() {
  float dim;
  float dist;
  vec3 world = streakVertex( iPos.xyz, iAxis.xyz, iPos.w, position.xy, dim, dist );
  float near = smoothstep( 0.35, 1.3, dist );
  vQ = position.xy;
  vShape = iAxis.w;
  vLight = iLight * vec4( vec3( dim * near ), 1.0 );
  if ( iAxis.w > 1.5 ) {
    float into = pow( max( dot( iPos.xyz - cameraPosition, uSunDir ) / dist, 0.0 ), 5.0 );
    float sun = sunVisibility( iPos.xyz );
    // A drop shows the bright sky upside down, so it is never darker than the mist around it.
    vLight = vec4( 1.5, sun * ( 0.45 + 3.0 * into ), 0.0, iLight.a * dim * near );
  }
  ${VERTEX_END}
}
`;

const FRAGMENT = /* glsl */ `
${FRAGMENT_PARS}
varying vec2 vQ;
varying vec4 vLight;
flat varying float vShape;

void main() {
  if ( vShape > 0.5 && vShape < 1.5 ) {
    float r = dot( vQ, vQ );
    float body = max( 0.0, exp( - r * 5.0 ) - 0.0067 ) + 0.75 * exp( - r * 60.0 );
    light = vLight.rgb * body * uGlow;
    #ifdef TONE_MAPPING
      // There is no bloom on this path.
      light *= 2.2;
      // Amber is fire at the exhaust, red is a brake light.
      whiteHot = smoothstep( 0.25, 0.45, vLight.g / max( vLight.r, 1e-4 ) );
    #endif
  } else {
    float across = exp( - vQ.y * vQ.y * 4.5 );
    float along = smoothstep( - 1.0, 0.5, vQ.x ) * ( 1.0 - smoothstep( 0.8, 1.0, vQ.x ) );
    if ( vShape < 0.5 ) {
      // The middle of a spark is hotter than its rim.
      light = vLight.rgb * uGlow * across * along * mix( vec3( 1.0, 0.62, 0.35 ), vec3( 1.0 ), across * across );
    } else {
      color = uSkyLight * vLight.x + uSunLight * vLight.y;
      alpha = vLight.a * across * along;
    }
  }
  ${FRAGMENT_END}
}
`;

/** Sparks, embers and water drops with gravity and bounce, plus glows that live for a single frame. */
export class GlintSystem {
  readonly mesh: Mesh;
  readonly next: GlintSpawn = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 0, scale: 1, life: 1, ground: 0, slopeX: 0, slopeZ: 0 };
  drawn = 0;

  private readonly layer: InstancedLayer;
  private readonly capacity: number;
  private readonly p: Float32Array;
  private live = 0;
  private readonly glows = new Float32Array(MAX_GLOWS * 7);
  private glowCount = 0;

  constructor(capacity: number, uniforms: FxUniforms) {
    this.capacity = Math.max(16, Math.round(capacity));
    this.p = new Float32Array(this.capacity * S);
    this.layer = new InstancedLayer({
      name: 'fx-glints',
      capacity: this.capacity + MAX_GLOWS,
      layout: { iPos: 4, iAxis: 4, iLight: 4 },
      shape: QUAD,
      material: createFxMaterial({ name: 'fx-glints', shared: uniforms, vertex: VERTEX, fragment: FRAGMENT }),
      order: 14,
    });
    this.mesh = this.layer.mesh;
  }

  emit(kind: GlintKind): void {
    const n = this.next;
    const o = (this.live < this.capacity ? this.live++ : Math.floor(Math.random() * this.live)) * S;
    const p = this.p;
    const fall = kind.gravity * n.age;
    p[o + X] = n.x + n.vx * n.age;
    p[o + Y] = n.y + (n.vy - fall * 0.5) * n.age;
    p[o + Z] = n.z + n.vz * n.age;
    p[o + VX] = n.vx;
    p[o + VY] = n.vy - fall;
    p[o + VZ] = n.vz;
    p[o + AGE] = n.age;
    p[o + LIFE] = kind.life * n.life * (0.5 + Math.random());
    p[o + SCALE] = n.scale;
    p[o + KIND] = KINDS.indexOf(kind);
    p[o + GROUND] = n.ground + (n.slopeX * n.vx + n.slopeZ * n.vz) * n.age;
    p[o + SLOPE_X] = n.slopeX;
    p[o + SLOPE_Z] = n.slopeZ;
    p[o + FLICK] = 0.55 + Math.random() * 0.9;
  }

  /** A soft light for this frame only. Colour is radiance. */
  glow(x: number, y: number, z: number, radius: number, r: number, g: number, b: number): void {
    if (this.glowCount >= MAX_GLOWS) return;
    const a = this.glowCount++ * 7;
    this.glows[a] = x;
    this.glows[a + 1] = y;
    this.glows[a + 2] = z;
    this.glows[a + 3] = radius;
    this.glows[a + 4] = r;
    this.glows[a + 5] = g;
    this.glows[a + 6] = b;
  }

  update(dt: number, camera: PerspectiveCamera, cameraVelocity: Vector3): void {
    const p = this.p;
    const out = this.layer.data;
    const m = camera.matrixWorld.elements;
    let w = 0;
    let count = 0;
    for (let i = 0; i < this.live; ) {
      const o = i * S;
      const age = (p[o + AGE] += dt);
      const kind = KINDS[p[o + KIND]];
      let dead = age >= p[o + LIFE];
      if (!dead) {
        const keep = Math.exp(-kind.drag * dt);
        p[o + VX] *= keep;
        p[o + VY] = p[o + VY] * keep - kind.gravity * dt;
        p[o + VZ] *= keep;
        const dx = p[o + VX] * dt;
        const dz = p[o + VZ] * dt;
        p[o + X] += dx;
        p[o + Y] += p[o + VY] * dt;
        p[o + Z] += dz;
        const ground = (p[o + GROUND] += p[o + SLOPE_X] * dx + p[o + SLOPE_Z] * dz);
        if (p[o + Y] < ground + 0.01) {
          if (kind.bounce > 0) {
            p[o + Y] = ground + 0.01;
            p[o + VY] = Math.abs(p[o + VY]) * kind.bounce * (0.6 + Math.random() * 0.7);
            p[o + VX] = p[o + VX] * 0.78 + (Math.random() - 0.5) * 0.9;
            p[o + VZ] = p[o + VZ] * 0.78 + (Math.random() - 0.5) * 0.9;
          } else dead = true;
        }
      }
      if (dead) {
        this.live--;
        if (i < this.live) p.copyWithin(o, this.live * S, (this.live + 1) * S);
        continue;
      }
      i++;
      const depth = -((p[o + X] - m[12]) * m[8] + (p[o + Y] - m[13]) * m[9] + (p[o + Z] - m[14]) * m[10]);
      if (depth < 0.2 || depth > 180) continue;

      const t = age / p[o + LIFE];
      const scale = p[o + SCALE];
      const half = kind.shutter * 0.5;
      out[w] = p[o + X];
      out[w + 1] = p[o + Y];
      out[w + 2] = p[o + Z];
      out[w + 3] = kind.width * scale;
      // Length is the motion the camera sees while its shutter is open.
      out[w + 4] = (p[o + VX] - cameraVelocity.x) * half;
      out[w + 5] = (p[o + VY] - cameraVelocity.y) * half;
      out[w + 6] = (p[o + VZ] - cameraVelocity.z) * half;
      out[w + 7] = kind.hot ? 0 : 2;
      if (kind.hot) {
        const heat = 1 - t;
        const power = (1.2 + 17 * heat * heat) * scale * p[o + FLICK];
        out[w + 8] = power;
        out[w + 9] = power * (0.2 + 0.56 * heat);
        out[w + 10] = power * (0.015 + 0.36 * heat * heat * heat * heat);
        out[w + 11] = 0;
      } else {
        out[w + 11] = 0.72 * p[o + FLICK] * (1 - t * t);
      }
      w += 12;
      count++;
    }
    for (let g = 0; g < this.glowCount; g++, w += 12, count++) {
      const a = g * 7;
      out[w] = this.glows[a];
      out[w + 1] = this.glows[a + 1];
      out[w + 2] = this.glows[a + 2];
      out[w + 3] = this.glows[a + 3];
      out[w + 4] = out[w + 5] = out[w + 6] = 0;
      out[w + 7] = 1;
      out[w + 8] = this.glows[a + 4];
      out[w + 9] = this.glows[a + 5];
      out[w + 10] = this.glows[a + 6];
      out[w + 11] = 0;
    }
    this.glowCount = 0;
    this.drawn = count;
    this.layer.commit(count);
  }

  reset(): void {
    this.live = 0;
    this.glowCount = 0;
    this.drawn = 0;
    this.layer.commit(0);
  }

  dispose(): void {
    this.layer.dispose();
  }
}
