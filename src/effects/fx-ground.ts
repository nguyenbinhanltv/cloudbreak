import { BufferAttribute, BufferGeometry, DynamicDrawUsage, InterleavedBuffer, InterleavedBufferAttribute, Mesh, type ShaderMaterial, type Vector3 } from 'three';
import type { RoadCoord, RoadPath } from '../world/RoadPath';
import { AMBER, FRAGMENT_END, FRAGMENT_PARS, UploadRange, VERTEX_END, VERTEX_PARS, createFxMaterial, type FxUniforms } from './fx-common';

/** Metres above the road mesh. The deck of a ramp is built a little higher than the road. */
export const DECAL_LIFT = 0.012;
const RAMP_LIFT = 0.045;

/** Height for something painted on the road at (s, d). */
export function decalHeight(path: RoadPath, s: number, d: number): number {
  return path.surfaceY(s, d) + DECAL_LIFT + (path.rampHeight(s, d) > 0.002 ? RAMP_LIFT : 0);
}

const COLS = 5;
const ROWS = 8;
const STRIDE = 13;

const VERTEX = /* glsl */ `
${VERTEX_PARS}
attribute vec3 aLocal;  // right, back (metres), height of the light; for a shadow -1 and less by the setback of the body
attribute vec4 aShape;  // shadow: half width, half length, softness, darkness. light: strength, length, half spacing, wetness
attribute vec3 aEye;    // shadow: half track, half wheelbase, weight on the wheels. light: camera seen from the decal
varying vec3 vLocal;
flat varying vec4 vShape;
varying vec3 vEye;

void main() {
  vLocal = aLocal;
  vShape = aShape;
  vEye = aEye;
  vec3 world = position;
  ${VERTEX_END}
}
`;

const FRAGMENT = /* glsl */ `
${FRAGMENT_PARS}
varying vec3 vLocal;
flat varying vec4 vShape;
varying vec3 vEye;

// How much of a blurred bar |x| < h covers this point.
float bar( float x, float h, float soft ) {
  vec2 t = clamp( vec2( h - x, h + x ) / soft, - 1.6, 1.6 );
  t = t * ( 1.0 - t * t * 0.13 );
  return clamp( 0.5 * ( t.x + t.y ) * 0.937, 0.0, 1.0 );
}

void main() {
  vec2 p = vLocal.xy;
  if ( vLocal.z < - 0.5 ) {
    float body = bar( p.x, vShape.x, vShape.z ) * bar( p.y + 1.0 + vLocal.z, vShape.y, vShape.z * 1.25 );
    vec2 w = ( abs( p ) - vEye.xy ) / vec2( 0.2, 0.3 );
    float wheels = exp( - dot( w, w ) ) * vEye.z;
    alpha = clamp( body * 0.74 + wheels * 0.55 * ( 1.0 - body * 0.5 ), 0.0, 0.93 ) * vShape.w;
  } else {
    // The flames as six small lamps over the road: matt light, plus their stretched reflection where it is wet.
    float strength = vShape.x;
    float matt = 0.0;
    float gloss = 0.0;
    vec3 view = normalize( vEye - vec3( p.x, 0.0, p.y ) );
    float tight = mix( 26.0, 190.0, vShape.w );
    for ( int i = 0; i < 6; i ++ ) {
      float along = ( float( i / 2 ) + 0.35 ) / 3.0;
      vec3 l = vec3( ( i % 2 == 0 ? - 1.0 : 1.0 ) * vShape.z - p.x, vLocal.z, along * vShape.y - p.y );
      float d2 = dot( l, l );
      float power = 1.0 - 0.55 * along;
      l *= inversesqrt( d2 );
      matt += power * l.y / d2;
      gloss += power * pow( max( normalize( l + view ).y, 0.0 ), tight ) / ( 0.25 + d2 );
    }
    float grain = 0.75 + 0.5 * texture2D( uNoise, p * 0.55 ).g;
    light = vec3( ${AMBER.join(', ')} ) * strength * uGlow * grain * ( matt * mix( 0.013, 0.008, vShape.w ) + gloss * vShape.w * 0.12 );
    // The decal has an end, the light must not show it.
    light *= 1.0 - smoothstep( 0.55, 1.0, max( abs( p.x ) / 2.6, abs( p.y - 1.0 ) / 3.7 ) );
  }
  ${FRAGMENT_END}
}
`;

/** Contact shadows and boost light, painted on the road on small grids that follow its shape, ramps included. */
export class GroundDecals {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly data: Float32Array;
  private readonly upload: UploadRange;
  private readonly capacity: number;
  private readonly coord: RoadCoord = { s: 0, d: 0 };
  private count = 0;

  constructor(
    private readonly path: RoadPath,
    uniforms: FxUniforms,
    capacity = 20,
  ) {
    this.capacity = capacity;
    const perDecal = (COLS + 1) * (ROWS + 1);
    this.data = new Float32Array(capacity * perDecal * STRIDE);
    const buffer = new InterleavedBuffer(this.data, STRIDE).setUsage(DynamicDrawUsage);
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new InterleavedBufferAttribute(buffer, 3, 0));
    geometry.setAttribute('aLocal', new InterleavedBufferAttribute(buffer, 3, 3));
    geometry.setAttribute('aShape', new InterleavedBufferAttribute(buffer, 4, 6));
    geometry.setAttribute('aEye', new InterleavedBufferAttribute(buffer, 3, 10));
    const index = new Uint16Array(capacity * COLS * ROWS * 6);
    let i = 0;
    for (let k = 0; k < capacity; k++) {
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          const a = k * perDecal + r * (COLS + 1) + c;
          const b = a + COLS + 1;
          index.set([a, b, b + 1, a, b + 1, a + 1], i);
          i += 6;
        }
      }
    }
    geometry.setIndex(new BufferAttribute(index, 1));
    this.upload = new UploadRange(buffer);
    this.mesh = new Mesh(geometry, createFxMaterial({ name: 'fx-ground', shared: uniforms, vertex: VERTEX, fragment: FRAGMENT, decal: true }));
    this.mesh.name = 'fx-ground';
    this.mesh.renderOrder = 3;
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
  }

  /**
   * Lays a grid on the road. `right` and `back` are the car's axes; the grid spans -halfWidth..halfWidth and
   * front..rear along them.
   */
  private lay(at: Vector3, s: number, right: Vector3, back: Vector3, halfWidth: number, front: number, rear: number, height: number): number {
    if (this.count >= this.capacity) return -1;
    const perDecal = (COLS + 1) * (ROWS + 1);
    const start = this.count++ * perDecal * STRIDE;
    const rl = 1 / (Math.hypot(right.x, right.z) || 1);
    const bl = 1 / (Math.hypot(back.x, back.z) || 1);
    let w = start;
    let hint = s;
    for (let r = 0; r <= ROWS; r++) {
      const v = front + ((rear - front) * r) / ROWS;
      for (let c = 0; c <= COLS; c++) {
        const u = -halfWidth + (2 * halfWidth * c) / COLS;
        const x = at.x + right.x * rl * u + back.x * bl * v;
        const z = at.z + right.z * rl * u + back.z * bl * v;
        const q = this.path.project(x, z, hint, this.coord);
        hint = q.s;
        this.data[w] = x;
        this.data[w + 1] = decalHeight(this.path, q.s, q.d);
        this.data[w + 2] = z;
        this.data[w + 3] = u;
        this.data[w + 4] = v;
        this.data[w + 5] = height;
        w += STRIDE;
      }
    }
    return start;
  }

  private fill(start: number, a: number, b: number, c: number, d: number, x: number, y: number, z: number): void {
    const perDecal = (COLS + 1) * (ROWS + 1);
    for (let i = 0, w = start + 6; i < perDecal; i++, w += STRIDE) {
      this.data[w] = a;
      this.data[w + 1] = b;
      this.data[w + 2] = c;
      this.data[w + 3] = d;
      this.data[w + 4] = x;
      this.data[w + 5] = y;
      this.data[w + 6] = z;
    }
  }

  /**
   * `height` is how far the car is off the ground: the shadow shrinks, softens and fades with it. `setback` is how far the
   * middle of the body lies behind `at`, the middle between the wheels.
   */
  shadow(at: Vector3, s: number, right: Vector3, back: Vector3, halfWidth: number, halfLength: number, halfTrack: number, halfBase: number, height: number, setback = 0): void {
    const h = Math.max(0, height);
    const shrink = 1 / (1 + h * 0.14);
    const soft = 0.24 + h * 0.09;
    const a = halfWidth * shrink;
    const b = halfLength * shrink;
    const start = this.lay(at, s, right, back, a + soft * 1.6, setback - b - soft * 2, setback + b + soft * 2, -1 - setback);
    if (start >= 0) this.fill(start, a, b, soft, 1 / (1 + h * 0.1), halfTrack, halfBase, 1 / (1 + h * 14));
  }

  /** Light of two flames of a given length, whose nozzles sit `spacing` either side of `at`, `height` over the road. */
  light(at: Vector3, s: number, right: Vector3, back: Vector3, eye: Vector3, strength: number, length: number, spacing: number, wetness: number, height: number): void {
    const start = this.lay(at, s, right, back, 2.6, -2.7, 4.7, Math.max(0.12, height));
    if (start < 0) return;
    const ex = eye.x - at.x;
    const ey = eye.y - at.y + height;
    const ez = eye.z - at.z;
    this.fill(start, strength, length, spacing, wetness, ex * right.x + ez * right.z, ey, ex * back.x + ez * back.z);
  }

  commit(): void {
    const perDecal = (COLS + 1) * (ROWS + 1);
    this.mesh.visible = this.count > 0;
    this.mesh.geometry.setDrawRange(0, this.count * COLS * ROWS * 6);
    this.upload.add(0, this.count * perDecal * STRIDE);
    this.count = 0;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
