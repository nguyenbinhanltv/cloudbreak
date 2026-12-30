import type { Mesh, Vector3 } from 'three';
import { FRAGMENT_END, FRAGMENT_PARS, InstancedLayer, VERTEX_END, VERTEX_PARS, createFxMaterial, type FxUniforms } from './fx-common';

/** x 0..1 along the flame, y and z -1..1 across it. Only the faces turned to the camera are drawn. */
const BOX = {
  position: [0, -1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 1, -1, -1, 1, 1, -1, 1, 1, 1, 1, -1, 1],
  index: [0, 3, 2, 0, 2, 1, 4, 5, 6, 4, 6, 7, 0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5, 0, 1, 5, 0, 5, 4, 3, 7, 6, 3, 6, 2],
};

const VERTEX = /* glsl */ `
${VERTEX_PARS}
attribute vec4 iPos;    // nozzle, length
attribute vec4 iAxis;   // unit direction of the jet, nozzle radius
attribute vec4 iFlame;  // brightness, distance between shock diamonds, seed, raggedness
varying vec3 vLocal;
flat varying vec3 vEye;
flat varying vec4 vSize; // length, radius, half width of the box, seed
flat varying vec3 vFlame;

void main() {
  vec3 a = iAxis.xyz;
  vec3 b = normalize( cross( vec3( 0.0, 1.0, 0.0 ), a ) );
  vec3 c = cross( a, b );
  float wide = iAxis.w * 2.1;
  vLocal = vec3( mix( - 0.03, iPos.w * 1.02, position.x ), position.yz * wide );
  vec3 world = iPos.xyz + a * vLocal.x + b * vLocal.y + c * vLocal.z;
  vec3 eye = cameraPosition - iPos.xyz;
  vEye = vec3( dot( eye, a ), dot( eye, b ), dot( eye, c ) );
  vSize = vec4( iPos.w, iAxis.w, wide, iFlame.z );
  vFlame = iFlame.xyw;
  ${VERTEX_END}
}
`;

const FRAGMENT = /* glsl */ `
${FRAGMENT_PARS}
varying vec3 vLocal;
flat varying vec3 vEye;
flat varying vec4 vSize;
flat varying vec3 vFlame;

// Light given off per metre at a point of the jet: a torn amber envelope around a chain of white-hot shock cells.
vec3 burn( vec3 p ) {
  float x = p.x / vSize.x;
  if ( x < - 0.02 || x > 1.0 ) return vec3( 0.0 );
  float r = length( p.yz ) / vSize.y;
  float turn = atan( p.z, p.y ) * 0.159155;
  float n = textureLod( uNoise, vec2( turn + vSize.w, p.x * 0.75 - uTime * 6.3 ), 1.0 ).r;
  float m = textureLod( uNoise, vec2( turn * 2.0 - vSize.w, p.x * 1.9 - uTime * 9.7 ), 0.0 ).g;
  float ragged = ( n * 0.6 + m * 0.4 - 0.5 ) * vFlame.z;
  float start = smoothstep( - 0.02, 0.02, x );

  // Swells behind the nozzle, then tapers to a torn tip.
  float shape = mix( 0.7, 1.25, smoothstep( 0.0, 0.2, x ) ) * pow( max( 0.0, 1.0 - x ), 0.6 );
  float q = r / max( 0.04, shape * ( 1.0 + ragged * ( 0.5 + 1.7 * x ) ) );
  float body = max( 0.0, 1.0 - q * q );
  float envelope = body * ( 0.25 + 1.5 * n * n + 0.5 * m ) * start;

  // Every cell opens behind one shock and closes at the next, which makes the chain of diamonds.
  float u = p.x / vFlame.y;
  float open = 1.0 - abs( fract( u ) * 2.0 - 1.0 );
  float rim = ( 0.17 + 0.36 * open ) * ( 1.0 - 0.5 * x );
  float core = ( 1.0 - smoothstep( rim * 0.35, rim, r ) ) * exp( - floor( u ) * 0.16 ) * ( 1.0 - smoothstep( 0.55, 0.98, x ) ) * start;

  return vec3( 1.0, 0.27, 0.025 ) * envelope * 17.0 + mix( vec3( 1.0, 0.56, 0.15 ), vec3( 1.0, 0.82, 0.52 ), open ) * core * ( 14.0 + 17.0 * open * open );
}

void main() {
  vec3 dir = normalize( vLocal - vEye );
  vec3 lo = ( vec3( - 0.03, - vSize.zz ) - vEye ) / dir;
  vec3 hi = ( vec3( vSize.x * 1.02, vSize.zz ) - vEye ) / dir;
  vec3 a = min( lo, hi );
  vec3 b = max( lo, hi );
  float from = max( max3( a ), 0.0 );
  float to = min( min( b.x, b.y ), b.z );
  if ( to <= from ) discard;
  const int STEPS = 16;
  float stride = ( to - from ) / float( STEPS );
  float jitter = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
  for ( int i = 0; i < STEPS; i ++ ) light += burn( vEye + dir * ( from + ( float( i ) + jitter ) * stride ) );
  light *= stride * vFlame.x * uGlow;
  whiteHot = 1.0;
  ${FRAGMENT_END}
}
`;

/** Boost flames: small volumes marched in the shader, so they look right from the side and from straight behind. */
export class FlameSystem {
  readonly mesh: Mesh;
  private readonly layer: InstancedLayer;
  private count = 0;

  constructor(uniforms: FxUniforms, capacity = 16) {
    this.layer = new InstancedLayer({
      name: 'fx-flames',
      capacity,
      layout: { iPos: 4, iAxis: 4, iFlame: 4 },
      shape: BOX,
      material: createFxMaterial({ name: 'fx-flames', shared: uniforms, vertex: VERTEX, fragment: FRAGMENT }),
      order: 13,
    });
    this.mesh = this.layer.mesh;
  }

  /** `axis` is the unit direction of the jet. `diamonds` is the distance between shock diamonds in metres. */
  add(at: Vector3, axis: Vector3, length: number, radius: number, brightness: number, diamonds: number, seed: number, ragged: number): void {
    if (this.count >= this.layer.capacity || length < 0.05 || brightness < 0.01) return;
    const d = this.layer.data;
    const w = this.count++ * this.layer.stride;
    d[w] = at.x;
    d[w + 1] = at.y;
    d[w + 2] = at.z;
    d[w + 3] = length;
    d[w + 4] = axis.x;
    d[w + 5] = axis.y;
    d[w + 6] = axis.z;
    d[w + 7] = radius;
    d[w + 8] = brightness;
    d[w + 9] = diamonds;
    d[w + 10] = seed;
    d[w + 11] = ragged;
  }

  commit(): void {
    this.layer.commit(this.count);
    this.count = 0;
  }

  dispose(): void {
    this.layer.dispose();
  }
}
