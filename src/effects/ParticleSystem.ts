import type { Mesh, PerspectiveCamera } from 'three';
import { MIST_VARIANTS, PUFF_VARIANTS } from './fx-atlas';
import {
  DISC,
  FRAGMENT_END,
  FRAGMENT_PARS,
  InstancedLayer,
  MAX_BODIES,
  VERTEX_END,
  VERTEX_PARS,
  clamp,
  createFxMaterial,
  smoothstep,
  type FxUniforms,
} from './fx-common';

/** How one sort of soft particle behaves. Rates are per second, sizes are metres of radius. */
export interface PuffKind {
  /** 0 = thick smoke with baked self-shadowing, 1 = thin water mist. */
  style: 0 | 1;
  albedo: readonly [number, number, number];
  life: number;
  /** Radius gained over the whole life, and how early that happens. */
  grow: number;
  growRate: number;
  drag: number;
  /** Upward acceleration: buoyancy, or weight when negative. */
  lift: number;
  /** How strongly growth thins the puff: 0 not at all, 2 like a real dilution. */
  thin: number;
  /** Share of the density eaten away at the end of life. */
  erode: number;
  /** Seconds of its own motion smeared into the sprite. */
  smear: number;
}

export const PUFFS = {
  /** Hot rubber smoke. */
  smoke: { style: 0, albedo: [0.86, 0.85, 0.84], life: 1.35, grow: 1.55, growRate: 3.1, drag: 2.5, lift: 1.25, thin: 0.62, erode: 0.62, smear: 0.034 },
  /** Water thrown up by a tyre: hangs for a moment, then falls out. */
  spray: { style: 1, albedo: [0.92, 0.95, 1], life: 0.62, grow: 1.05, growRate: 4.2, drag: 3.4, lift: -1.6, thin: 0.72, erode: 0.3, smear: 0.05 },
  dust: { style: 0, albedo: [0.44, 0.36, 0.26], life: 1.25, grow: 1.35, growRate: 2.6, drag: 2.6, lift: 0.35, thin: 0.75, erode: 0.7, smear: 0.03 },
  /** Loose snow behind a wheel: a bright cloud that sinks back on the road. */
  powder: { style: 0, albedo: [1.12, 1.09, 1.03], life: 0.95, grow: 1.35, growRate: 3.4, drag: 2.9, lift: -0.9, thin: 0.8, erode: 0.6, smear: 0.04 },
  /** The cloud over an avalanche, and the wind before it. */
  avalanche: { style: 0, albedo: [1.12, 1.1, 1.07], life: 1.9, grow: 3.4, growRate: 2.4, drag: 0.8, lift: 0.4, thin: 0.3, erode: 0.55, smear: 0.02 },
  gust: { style: 0, albedo: [1.12, 1.1, 1.05], life: 1.1, grow: 1.6, growRate: 2.6, drag: 0.5, lift: -0.3, thin: 0.7, erode: 0.7, smear: 0.05 },
  /** Torn from a cloud that stands on the road: rolls out to the side and hangs there. */
  cloud: { style: 1, albedo: [1, 1, 1.02], life: 1.5, grow: 2.7, growRate: 2.4, drag: 1.9, lift: 0.1, thin: 0.35, erode: 0.35, smear: 0.03 },
  /** Powdered concrete from a barrier. */
  chalk: { style: 0, albedo: [0.62, 0.59, 0.54], life: 0.85, grow: 0.95, growRate: 3.6, drag: 3.4, lift: -0.4, thin: 0.8, erode: 0.7, smear: 0.03 },
} as const satisfies Record<string, PuffKind>;

const KINDS: readonly PuffKind[] = Object.values(PUFFS);

/** Fill this in and call `emit`. Reused for every particle. */
export interface PuffSpawn {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  /** 0..1 */
  opacity: number;
  /** Seconds since it was born: particles of one frame are spread over that frame. */
  age: number;
  /** Multiplies life and final size. */
  scale: number;
  /** Road plane under the particle: height at x, z and its slopes. */
  ground: number;
  slopeX: number;
  slopeZ: number;
}

// Layout of one simulated particle.
const S = 21;
const [X, Y, Z, VX, VY, VZ, AGE, LIFE, SIZE0, GROW, ROT, SPIN, OPACITY, GROUND, SLOPE_X, SLOPE_Z, TILE, KIND, SEED, SIZE, DEPTH] = Array.from(
  { length: S },
  (_, i) => i,
);

const VERTEX = /* glsl */ `
${VERTEX_PARS}
attribute vec4 iPos;     // centre, radius
attribute vec4 iSmear;   // world vector the sprite is stretched along, rotation
attribute vec4 iLook;    // albedo, opacity
attribute vec4 iShape;   // tile, erosion, height above the road, seed
attribute vec4 iPlane;   // slope x, slope z, style, -
uniform vec4 uFire[ 2 ];
uniform mat4 uBodies[ ${MAX_BODIES} ];
uniform int uBodyCount;
varying vec2 vQ;
varying vec4 vLook;
varying vec3 vSun;
varying vec3 vUp;
varying vec4 vFade;      // erosion, height above the road, softness, sunlight
varying vec3 vFireLight;
varying vec3 vBody;      // seen from the middle of the nearest car
flat varying vec3 vTile; // tile, style, seed

void main() {
  vec3 centre = iPos.xyz;
  float size = iPos.w;
  vec3 toEye = cameraPosition - centre;
  float dist = length( toEye );
  vec3 n = toEye / dist;
  vec3 right = normalize( cross( vec3( viewMatrix[ 0 ][ 1 ], viewMatrix[ 1 ][ 1 ], viewMatrix[ 2 ][ 1 ] ), n ) );
  vec3 up = cross( n, right );

  // Smoke in front of the lens thins out before it can hide the road.
  float near = smoothstep( 0.55 * size + 0.5, 1.7 * size + 1.5, dist );
  float opacity = iLook.a * near;

  vec3 offset = right * position.x + up * position.y;
  vec3 smear = iSmear.xyz - n * dot( iSmear.xyz, n );
  float len = length( smear );
  if ( len > 1e-4 ) offset += ( smear / len ) * dot( offset, smear / len ) * ( len / size );
  vec3 world = centre + offset * ( opacity < 0.002 ? 0.0 : size );

  float c = cos( iSmear.w );
  float s = sin( iSmear.w );
  mat2 turn = mat2( c, s, - s, c );
  vQ = turn * position.xy;
  vSun = vec3( turn * vec2( dot( uSunDir, right ), dot( uSunDir, up ) ), dot( uSunDir, n ) );
  vUp = vec3( turn * vec2( right.y, up.y ), n.y );
  vLook = vec4( iLook.rgb, opacity );
  vTile = vec3( iShape.x, iPlane.z, iShape.w );

  vec3 d = world - centre;
  float height = iShape.z + d.y - dot( iPlane.xy, d.xz );
  vFade = vec4( iShape.y, height, 0.1 + 0.32 * size, sunVisibility( world ) );

  vFireLight = vec3( 0.0 );
  for ( int i = 0; i < 2; i ++ ) {
    vec3 f = uFire[ i ].xyz - world;
    vFireLight += uFire[ i ].w / ( 0.25 + dot( f, f ) );
  }
  vBody = vec3( 9.0 );
  float closest = 30.0;
  for ( int i = 0; i < uBodyCount; i ++ ) {
    vec3 c = ( uBodies[ i ] * vec4( centre, 1.0 ) ).xyz;
    if ( dot( c, c ) < closest ) {
      closest = dot( c, c );
      vBody = ( uBodies[ i ] * vec4( world, 1.0 ) ).xyz;
    }
  }
  ${VERTEX_END}
}
`;

const FRAGMENT = /* glsl */ `
${FRAGMENT_PARS}
varying vec2 vQ;
varying vec4 vLook;
varying vec3 vSun;
varying vec3 vUp;
varying vec4 vFade;
varying vec3 vFireLight;
varying vec3 vBody;
flat varying vec3 vTile;

// Light reaching the visible side of the puff from direction l, from the six baked directions.
float litFrom( vec3 l, vec4 side, vec2 frontBack ) {
  vec3 w = l * l;
  return w.x * ( l.x > 0.0 ? side.r : side.b ) + w.y * ( l.y > 0.0 ? side.g : side.a ) + w.z * ( l.z > 0.0 ? frontBack.x : frontBack.y );
}

void main() {
  vec2 q = clamp( vQ, -0.985, 0.985 ) * 0.5 + 0.5;
  vec2 shift = vec2( vTile.z * 7.13, vTile.z * 3.71 );
  // Looking into the sun, light comes through the thin parts.
  float into = pow( max( - vSun.z, 0.0 ), 3.0 );
  if ( vTile.y < 0.5 ) {
    vec2 uv = vec2( ( vTile.x + q.x ) * 0.25, q.y * 0.25 );
    vec4 side = texture2D( uAtlas, uv );
    vec4 body = texture2D( uAtlas, uv + vec2( 0.0, 0.25 ) );
    float wisp = texture2D( uNoise, vQ * 0.21 + shift ).r * 0.6 + texture2D( uNoise, vQ * 0.47 - shift.yx + uTime * 0.06 ).g * 0.4;
    float cut = vFade.x + ( 0.52 - wisp ) * ( 0.35 + vFade.x * 1.1 );
    alpha = smoothstep( cut, cut + 0.5, body.b ) * smoothstep( 0.0, 0.12, body.b );
    float crease = mix( 0.72, 1.22, body.a );
    float sun = litFrom( vSun, side, body.rg ) * ( 1.0 + 1.6 * into );
    float sky = litFrom( vUp, side, body.rg );
    float ground = litFrom( - vUp, side, body.rg );
    color = vLook.rgb * crease * ( uSunLight * sun * vFade.w + uSkyLight * ( 0.25 + 0.85 * sky ) + uGroundLight * ground + vFireLight * uGlow * vec3( 1.0, 0.42, 0.07 ) );
  } else {
    float tile = floor( vTile.x * 0.25 );
    vec4 m = texture2D( uAtlas, vec2( ( tile + q.x ) * 0.25, 0.5 + q.y * 0.25 ) );
    float channel = vTile.x - tile * 4.0;
    float mist = channel < 0.5 ? m.r : channel < 1.5 ? m.g : channel < 2.5 ? m.b : m.a;
    float wisp = texture2D( uNoise, vQ * 0.3 + shift ).g;
    alpha = max( 0.0, mist * ( 0.55 + 0.9 * wisp ) - vFade.x * 0.35 ) * 1.5;
    float phase = 0.42 + 2.6 * into;
    // Drops mix the light of the whole sky, so mist is paler than smoke.
    vec3 sky = mix( vec3( luminance( uSkyLight ) ), uSkyLight, 0.55 );
    color = vLook.rgb * ( uSunLight * phase * vFade.w + sky * 1.1 + vFireLight * uGlow * vec3( 1.0, 0.42, 0.07 ) );
  }
  // Thins out towards the road and around bodywork (a box with round edges), so neither cuts a sprite in two.
  vec3 box = abs( vBody ) - vec3( 0.68, 0.06, 1.9 );
  float gap = length( max( box, 0.0 ) ) - 0.3;
  alpha = min( 1.0, alpha ) * vLook.a * smoothstep( 0.0, vFade.z, vFade.y ) * smoothstep( 0.0, 0.26, gap );
  ${FRAGMENT_END}
}
`;

/**
 * Soft, sunlit particles: tyre smoke, water spray, dust. Simulated on the CPU (a few hundred to a couple of
 * thousand), sorted back to front and drawn in one call.
 */
export class ParticleSystem {
  readonly mesh: Mesh;
  readonly next: PuffSpawn = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, size: 0.4, opacity: 0.5, age: 0, scale: 1, ground: 0, slopeX: 0, slopeZ: 0 };
  /** Metres per second the air moves. */
  windX = 0;
  windZ = 0;
  /** Particles drawn in the last frame, for the performance panel. */
  drawn = 0;

  private readonly layer: InstancedLayer;
  private readonly capacity: number;
  private readonly p: Float32Array;
  private live = 0;
  private readonly keys: Uint16Array;
  private order: Uint16Array;
  private scratch: Uint16Array;
  private readonly buckets = new Uint32Array(256);
  private readonly dragNow = new Float32Array(KINDS.length);

  constructor(capacity: number, uniforms: FxUniforms) {
    this.capacity = Math.min(65535, Math.max(16, Math.round(capacity)));
    this.p = new Float32Array(this.capacity * S);
    this.keys = new Uint16Array(this.capacity);
    this.order = new Uint16Array(this.capacity);
    this.scratch = new Uint16Array(this.capacity);
    this.layer = new InstancedLayer({
      name: 'fx-puffs',
      capacity: this.capacity,
      layout: { iPos: 4, iSmear: 4, iLook: 4, iShape: 4, iPlane: 4 },
      shape: DISC,
      material: createFxMaterial({ name: 'fx-puffs', shared: uniforms, vertex: VERTEX, fragment: FRAGMENT }),
      order: 12,
    });
    this.mesh = this.layer.mesh;
  }

  /** Births `next`. When the pool is full the particle closest to its end makes room. */
  emit(kind: PuffKind): void {
    const n = this.next;
    if (n.opacity < 0.01) return;
    const p = this.p;
    let o: number;
    if (this.live < this.capacity) o = this.live++ * S;
    else {
      // A look at a few candidates is enough and keeps bursts cheap.
      let worst = -1;
      o = 0;
      for (let i = 0; i < 6; i++) {
        const c = Math.floor(Math.random() * this.live) * S;
        const spent = p[c + AGE] / p[c + LIFE];
        if (spent > worst) {
          worst = spent;
          o = c;
        }
      }
    }
    const vary = 0.75 + Math.random() * 0.5;
    p[o + X] = n.x + n.vx * n.age;
    p[o + Y] = n.y + n.vy * n.age;
    p[o + Z] = n.z + n.vz * n.age;
    p[o + VX] = n.vx;
    p[o + VY] = n.vy;
    p[o + VZ] = n.vz;
    p[o + AGE] = n.age;
    p[o + LIFE] = kind.life * vary * n.scale;
    p[o + SIZE0] = n.size;
    p[o + GROW] = kind.grow * n.scale * (0.8 + Math.random() * 0.4);
    p[o + ROT] = Math.random() * Math.PI * 2;
    p[o + SPIN] = (Math.random() - 0.5) * 1.7;
    p[o + OPACITY] = n.opacity;
    p[o + GROUND] = n.ground + n.slopeX * n.vx * n.age + n.slopeZ * n.vz * n.age;
    p[o + SLOPE_X] = n.slopeX;
    p[o + SLOPE_Z] = n.slopeZ;
    p[o + TILE] = Math.floor(Math.random() * (kind.style ? MIST_VARIANTS * 4 : PUFF_VARIANTS));
    p[o + KIND] = KINDS.indexOf(kind);
    p[o + SEED] = Math.random();
    p[o + SIZE] = n.size;
  }

  /** `mirror`: a second camera that looks the other way, for which the particles behind this one are drawn as well. */
  update(dt: number, camera: PerspectiveCamera, mirror: PerspectiveCamera | null = null): void {
    const p = this.p;
    for (let k = 0; k < KINDS.length; k++) this.dragNow[k] = 1 - Math.exp(-KINDS[k].drag * dt);

    let visible = 0;

    for (let i = 0; i < this.live; ) {
      const o = i * S;
      const age = (p[o + AGE] += dt);
      if (age >= p[o + LIFE]) {
        // The last one takes its place.
        this.live--;
        if (i < this.live) p.copyWithin(o, this.live * S, (this.live + 1) * S);
        continue;
      }
      const kind = KINDS[p[o + KIND]];
      const k = this.dragNow[p[o + KIND]];
      p[o + VX] += (this.windX - p[o + VX]) * k;
      p[o + VY] += -p[o + VY] * k + kind.lift * dt;
      p[o + VZ] += (this.windZ - p[o + VZ]) * k;
      const dx = p[o + VX] * dt;
      const dz = p[o + VZ] * dt;
      p[o + X] += dx;
      p[o + Z] += dz;
      p[o + Y] += p[o + VY] * dt;
      p[o + GROUND] += p[o + SLOPE_X] * dx + p[o + SLOPE_Z] * dz;
      const t = age / p[o + LIFE];
      const size = (p[o + SIZE] = p[o + SIZE0] + p[o + GROW] * (1 - Math.exp(-kind.growRate * t)));
      // Rolls along the road instead of sinking into it.
      const floor = p[o + GROUND] + size * 0.3;
      if (p[o + Y] < floor) {
        p[o + Y] += (floor - p[o + Y]) * Math.min(1, dt * 14);
        if (p[o + VY] < 0) p[o + VY] = 0;
      }
      p[o + ROT] += p[o + SPIN] * dt * (1 - t);

      const depth = this.depthIn(camera, o, size * 1.6) || (mirror && this.depthIn(mirror, o, size * 1.6));
      if (depth) {
        p[o + DEPTH] = depth;
        this.keys[i] = 65535 - Math.min(65535, depth * 250);
        this.order[visible++] = i;
      }
      i++;
    }

    this.sort(visible);
    this.write(visible);
    this.drawn = visible;
    this.layer.commit(visible);
  }

  /** Metres in front of a camera, 0 when it does not see the particle. */
  private depthIn(camera: PerspectiveCamera, o: number, reach: number): number {
    const { p } = this;
    const m = camera.matrixWorld.elements;
    const lens = camera.projectionMatrix.elements;
    const rx = p[o + X] - m[12];
    const ry = p[o + Y] - m[13];
    const rz = p[o + Z] - m[14];
    const depth = -(rx * m[8] + ry * m[9] + rz * m[10]);
    if (depth <= 0.45 || depth >= 260) return 0;
    return Math.abs(rx * m[0] + ry * m[1] + rz * m[2]) < depth / lens[0] + reach && Math.abs(rx * m[4] + ry * m[5] + rz * m[6]) < depth / lens[5] + reach ? depth : 0;
  }

  private write(count: number): void {
    const p = this.p;
    const out = this.layer.data;
    for (let j = 0, w = 0; j < count; j++, w += 20) {
      const o = this.order[j] * S;
      const kind = KINDS[p[o + KIND]];
      const age = p[o + AGE];
      const t = age / p[o + LIFE];
      const size = p[o + SIZE];
      const thin = Math.pow(p[o + SIZE0] / size, kind.thin);
      const fade = Math.min(1, age * 34) * (1 - smoothstep(0.45, 1, t));
      const smear = kind.smear * (1 - t);
      out[w] = p[o + X];
      out[w + 1] = p[o + Y];
      out[w + 2] = p[o + Z];
      out[w + 3] = size;
      out[w + 4] = p[o + VX] * smear;
      out[w + 5] = p[o + VY] * smear;
      out[w + 6] = p[o + VZ] * smear;
      out[w + 7] = p[o + ROT];
      out[w + 8] = kind.albedo[0];
      out[w + 9] = kind.albedo[1];
      out[w + 10] = kind.albedo[2];
      out[w + 11] = clamp(p[o + OPACITY] * thin * fade, 0, 1);
      out[w + 12] = p[o + TILE];
      out[w + 13] = kind.erode * t;
      out[w + 14] = p[o + Y] - p[o + GROUND];
      out[w + 15] = p[o + SEED];
      out[w + 16] = p[o + SLOPE_X];
      out[w + 17] = p[o + SLOPE_Z];
      out[w + 18] = kind.style;
      out[w + 19] = 0;
    }
  }

  /** Two radix passes over 16-bit depth keys: far to near, about 15 µs for a thousand particles. */
  private sort(count: number): void {
    for (let shift = 0; shift < 16; shift += 8) {
      const { keys, order, scratch, buckets } = this;
      buckets.fill(0);
      for (let i = 0; i < count; i++) buckets[(keys[order[i]] >> shift) & 255]++;
      let sum = 0;
      for (let b = 0; b < 256; b++) {
        const c = buckets[b];
        buckets[b] = sum;
        sum += c;
      }
      for (let i = 0; i < count; i++) {
        const id = order[i];
        scratch[buckets[(keys[id] >> shift) & 255]++] = id;
      }
      this.order = scratch;
      this.scratch = order;
    }
  }

  reset(): void {
    this.live = 0;
    this.drawn = 0;
    this.layer.commit(0);
  }

  dispose(): void {
    this.layer.dispose();
  }
}
