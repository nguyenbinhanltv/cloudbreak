import { DoubleSide, type Mesh, type Vector3 } from 'three';
import { FRAGMENT_END, FRAGMENT_PARS, InstancedLayer, VERTEX_END, VERTEX_PARS, createFxMaterial, type FxUniforms } from './fx-common';

const ROUND = 14;
const RINGS = 2;

/** The wall of a tube: x runs round it, y along it, both 0..1. */
const TUBE = ((): { position: number[]; index: number[] } => {
  const position: number[] = [];
  const index: number[] = [];
  for (let r = 0; r <= RINGS; r++) for (let i = 0; i <= ROUND; i++) position.push(i / ROUND, r / RINGS, 0);
  for (let r = 0; r < RINGS; r++) {
    for (let i = 0; i < ROUND; i++) {
      const a = r * (ROUND + 1) + i;
      const b = a + ROUND + 1;
      index.push(a, a + 1, b + 1, a, b + 1, b);
    }
  }
  return { position, index };
})();

const VERTEX = /* glsl */ `
${VERTEX_PARS}
attribute vec4 iFrom;   // one end, radius there
attribute vec4 iTo;     // other end, radius there
attribute vec4 iLight;  // light of a beam, or cover of vapour in w
attribute vec3 iRest;   // random number, height of the road, how flat
varying vec3 vAt;       // round, along, height above the road
varying vec3 vSide;
varying vec3 vEye;
varying float vSun;
flat varying vec4 vLight;
flat varying float vSeed;

void main() {
  vec3 way = normalize( iTo.xyz - iFrom.xyz );
  vec3 right = normalize( cross( way, vec3( 0.0, 1.0, 0.0 ) ) );
  vec3 up = cross( right, way );
  float angle = position.x * PI2;
  vec3 side = right * cos( angle ) + up * sin( angle );
  float radius = mix( iFrom.w, iTo.w, position.y );
  vec3 world = mix( iFrom.xyz, iTo.xyz, position.y ) + ( right * cos( angle ) + up * sin( angle ) * iRest.z ) * radius;
  vAt = vec3( position.x, position.y, world.y - iRest.y );
  vSide = side;
  vEye = cameraPosition - world;
  vLight = iLight;
  vSeed = iRest.x;
  vSun = iLight.w > 0.0 ? sunVisibility( world ) : 1.0;
  ${VERTEX_END}
}
`;

const FRAGMENT = /* glsl */ `
${FRAGMENT_PARS}
varying vec3 vAt;
varying vec3 vSide;
varying vec3 vEye;
varying float vSun;
flat varying vec4 vLight;
flat varying float vSeed;

void main() {
  float dist = length( vEye );
  // 0 where the wall is seen along itself, 1 where it is seen straight on.
  float facing = abs( dot( normalize( vSide ), vEye / dist ) );
  float near = smoothstep( 0.6, 3.5, dist );
  if ( vLight.w > 0.0 ) {
    // Vapour: streaks that lead outwards, thick where one looks along the wall.
    float streak = texture2D( uNoise, vec2( vAt.x * 1.0 + vSeed, vAt.y * 0.16 + vSeed * 3.1 ) ).r * 0.6 + texture2D( uNoise, vec2( vAt.x * 3.0 - vSeed, vAt.y * 0.4 + vSeed ) ).g * 0.4;
    float ends = smoothstep( 0.0, 0.3, vAt.y ) * ( 1.0 - smoothstep( 0.35, 1.0, vAt.y ) );
    alpha = vLight.w * near * ends * smoothstep( 0.28, 0.72, streak ) * mix( 1.0, 0.45, facing ) * smoothstep( 0.0, 0.35, vAt.z );
    color = uSunLight * 0.75 * vSun + mix( vec3( luminance( uSkyLight ) ), uSkyLight, 0.5 ) * 1.5;
  } else {
    // A beam is brightest in its middle, which is where its wall is seen straight on.
    float drift = 0.55 + 0.9 * texture2D( uNoise, vec2( vAt.y * 0.35 - uTime * 0.05 + vSeed, vAt.z * 0.12 + vSeed ) ).r;
    float along = ( 1.0 - vAt.y ) * ( 1.0 - vAt.y ) * smoothstep( 0.0, 0.05, vAt.y );
    light = vLight.rgb * facing * facing * along * drift * near * smoothstep( 0.0, 0.5, vAt.z ) * uGlow;
  }
  ${FRAGMENT_END}
}
`;

/** Hollow cones of light or vapour, all in one draw call. What is added lives for one picture. */
export class ShellSystem {
  readonly mesh: Mesh;
  private readonly layer: InstancedLayer;
  private count = 0;

  constructor(uniforms: FxUniforms, capacity: number) {
    this.layer = new InstancedLayer({
      name: 'fx-shells',
      capacity,
      layout: { iFrom: 4, iTo: 4, iLight: 4, iRest: 3 },
      shape: TUBE,
      material: createFxMaterial({ name: 'fx-shells', shared: uniforms, vertex: VERTEX, fragment: FRAGMENT, side: DoubleSide }),
      order: 11,
    });
    this.mesh = this.layer.mesh;
  }

  /** A beam from a lamp. `r, g, b` is radiance, `ground` the height of the road below it. */
  beam(from: Vector3, to: Vector3, wide: number, r: number, g: number, b: number, seed: number, ground: number): void {
    this.add(from, to, 0.1, wide, r, g, b, 0, seed, ground, 0.55);
  }

  /** A cone of vapour that covers what is behind it by `cover`. */
  vapour(from: Vector3, to: Vector3, r0: number, r1: number, cover: number, seed: number, ground: number): void {
    this.add(from, to, r0, r1, 0, 0, 0, cover, seed, ground, 0.86);
  }

  private add(from: Vector3, to: Vector3, r0: number, r1: number, r: number, g: number, b: number, cover: number, seed: number, ground: number, flat: number): void {
    if (this.count >= this.layer.capacity) return;
    const d = this.layer.data;
    let w = this.count++ * this.layer.stride;
    d[w++] = from.x; d[w++] = from.y; d[w++] = from.z; d[w++] = r0;
    d[w++] = to.x; d[w++] = to.y; d[w++] = to.z; d[w++] = r1;
    d[w++] = r; d[w++] = g; d[w++] = b; d[w++] = cover;
    d[w++] = seed; d[w++] = ground; d[w++] = flat;
  }

  commit(): void {
    this.layer.commit(this.count);
    this.count = 0;
  }

  dispose(): void {
    this.layer.dispose();
  }
}
