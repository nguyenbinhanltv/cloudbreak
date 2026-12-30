import {
  BufferAttribute, Color, type DirectionalLight, type HemisphereLight, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NormalBlending, ShaderMaterial, UniformsLib,
  UniformsUtils, Vector3,
} from 'three';
import type { Kit, Mover } from '../../world/landmarks/kit';
import type { WorldView } from '../../world/types';

/**
 * Smoke of the charcoal, steam of the kettles, hearth smoke that seeps through shingles, and rags of cloud that creep over
 * the road: soft pictures that turn towards the eye, all of them in one draw call. The wind of the place carries them.
 */

export interface Plume {
  at: Vector3;
  /** Metres it rises in its life before it only drifts. */
  rise: number;
  /** Metres per second with the wind. */
  drift: number;
  /** Width and height at birth, and how many times larger at the end. */
  size: readonly [width: number, height: number];
  grow: number;
  /** Seconds. */
  life: number;
  /** Pieces in the air at a time. */
  count: number;
  /** 0..1 at its densest. */
  dense: number;
  /** Warm and brown (smoke) or white (steam, cloud): linear reflectance. */
  tint: readonly [number, number, number];
  /** Lies on the ground and slides along: pieces start spread over this many metres across the wind. */
  spread?: number;
  /** Rise of the ground per metre of x and of z, for what slides along it. */
  slope?: readonly [number, number];
  /** Free ground it lies on: the way across it (x, z), its middle along that way, half its width. It thins out before both edges. */
  strip?: { across: readonly [x: number, z: number]; middle: number; half: number };
}

const VERTEX = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
attribute vec3 aAt;
/** Rise, drift, growth, life. */
attribute vec4 aMove;
/** Width, height, phase 0..1, random number. */
attribute vec4 aShape;
/** Reflectance and density. */
attribute vec4 aLook;
/** Rise of the ground towards +x and +z. */
attribute vec2 aSlope;
/** The strip of free ground: way across it, its middle along that way, 1 / half its width. */
attribute vec4 aStrip;
uniform float uTime;
uniform vec3 uWind;
varying vec2 vAt;
varying float vDense;
varying float vSeed;
varying vec3 vTint;
varying float vAge;
varying float vSide;
varying float vStrip;
void main() {
  float age = fract( uTime / aMove.w + aShape.z );
  float turn = floor( uTime / aMove.w + aShape.z );
  float seed = fract( aShape.w * 7.31 + turn * 0.618 );
  float t = age * aMove.w;
  float low = step( aMove.x, 0.001 );
  vec3 world = aAt;
  // Rises fast at first, then bends over with the wind.
  world.y += aMove.x * ( 1.0 - pow( 1.0 - age, 2.2 ) );
  world += uWind * aMove.y * t * mix( 0.25 + 0.75 * age, 1.0, low );
  world.xz += ( 1.0 - low ) * vec2( sin( t * 0.9 + seed * 6.3 ), cos( t * 0.7 + seed * 9.1 ) ) * 0.16 * aShape.x * ( 1.0 + 2.0 * age );
  float grow = mix( 1.0, aMove.z, pow( age, 0.7 ) );
  vec2 size = aShape.xy * grow * ( 0.8 + 0.4 * seed );
  vec3 to = cameraPosition - world;
  vec2 flat2 = normalize( to.xz + vec2( 1e-4, 0.0 ) );
  vec3 right = vec3( flat2.y, 0.0, - flat2.x );
  world += right * position.x * size.x;
  world.y += ( position.y + 0.5 * low ) * size.y + dot( aSlope, world.xz - aAt.xz );
  vec4 mvPosition = viewMatrix * vec4( world, 1.0 );
  gl_Position = projectionMatrix * mvPosition;
  vAt = position.xy + 0.5;
  vSeed = seed;
  vAge = age;
  vTint = aLook.rgb;
  vSide = low;
  vStrip = ( dot( world.xz, aStrip.xy ) - aStrip.z ) * aStrip.w;
  // Rags are as wide as the road: they have to be gone long before the eye passes through them.
  float near = mix( smoothstep( 0.6, 3.0, - mvPosition.z ), smoothstep( 3.0, 13.0, - mvPosition.z ), low );
  vDense = aLook.a * near * smoothstep( 0.0, mix( 0.12, 0.3, low ), age ) * pow( 1.0 - age, mix( 1.4, 0.8, low ) );
  #include <fog_vertex>
}
`;

const FRAGMENT = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
uniform float uTime;
uniform vec3 uSky;
uniform vec3 uSun;
varying vec2 vAt;
varying float vDense;
varying float vSeed;
varying float vAge;
varying vec3 vTint;
varying float vSide;
varying float vStrip;
float puffHash( vec2 p ) {
  return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 );
}
float puffNoise( vec2 p ) {
  vec2 i = floor( p ), f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( puffHash( i ), puffHash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( puffHash( i + vec2( 0.0, 1.0 ) ), puffHash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}
void main() {
  vec2 p = vAt * 2.0 - 1.0;
  vec2 q = vAt * vec2( mix( 2.4, 5.0, vSide ), 2.4 ) + vSeed * 37.0 + vec2( 0.0, - uTime * 0.12 );
  float n = puffNoise( q ) * 0.55 + puffNoise( q * 2.1 + 5.0 ) * 0.3 + puffNoise( q * 4.3 + 11.0 ) * 0.15;
  // Round for smoke. Rags of cloud thin out towards their top and end on the road without a seam.
  float ball = 1.0 - smoothstep( 0.15, 1.0, length( p ) + ( n - 0.5 ) * 0.9 );
  float rag = ( 1.0 - smoothstep( 0.35, 1.0, abs( p.x ) + ( n - 0.5 ) * 0.5 ) ) * smoothstep( 0.0, 0.32, vAt.y ) * ( 1.0 - smoothstep( 0.25, 1.0, vAt.y + ( n - 0.5 ) * 0.9 ) );
  float a = vDense * mix( ball * ( 0.55 + 0.75 * n ), rag * ( 0.35 + n ), vSide );
  // Nothing is left at the rim of the picture, whatever the noise says, nor where the rag would run into a bank or a wall.
  vec2 rim = smoothstep( vec2( 1.0 ), vec2( 0.72 ), abs( p ) );
  a *= rim.x * mix( rim.y, smoothstep( 1.0, 0.72, p.y ), vSide ) * smoothstep( 1.0, 0.6, abs( vStrip ) );
  if ( a < 0.004 ) discard;
  vec3 dir = normalize( vAirRay );
  float lit = vAirSun;
  #ifdef FOG_EXP2
    lit *= airLandSun( cameraPosition + vAirRay, 0.0 );
  #endif
  // The sky all around lights it from every side: about as bright as the horizon. Against the sun thin smoke shines.
  vec3 sky = uSky + 0.5 * ( airHaze( dir, 0.0 ) + airHaze( - dir, 0.0 ) );
  vec3 color = vTint * ( sky * ( 0.72 + 0.4 * n ) + uSun * lit * ( 0.12 + 0.3 * n + 1.2 * airGlow( dir ) ) );
  gl_FragColor = vec4( color, min( a, 0.92 ) );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

export class Smoke implements Mover {
  private readonly plumes: Plume[] = [];
  private mesh: Mesh<InstancedBufferGeometry, ShaderMaterial> | null = null;
  private readonly uniforms = {
    ...UniformsUtils.clone(UniformsLib.fog),
    uTime: { value: 0 }, uWind: { value: new Vector3(1, 0, 0) }, uSky: { value: new Color() }, uSun: { value: new Color() },
  };
  private fill: HemisphereLight | null = null;
  private sun: DirectionalLight | null = null;

  constructor(private readonly kit: Kit) {}

  add(plume: Plume): void {
    this.plumes.push(plume);
  }

  light(): void {
    if (!this.plumes.length) return;
    const { scene, world } = this.kit.ctx;
    this.fill = (scene.getObjectsByProperty('isHemisphereLight', true)[0] as HemisphereLight | undefined) ?? null;
    this.sun = (scene.getObjectsByProperty('isDirectionalLight', true)[0] as DirectionalLight | undefined) ?? null;
    const wind = world.wind ?? { x: 1.6, z: 0.7 };
    this.uniforms.uWind.value.set(wind.x, 0, wind.z).normalize();
    const { x: wx, z: wz } = this.uniforms.uWind.value;

    const at: number[] = [];
    const move: number[] = [];
    const shape: number[] = [];
    const look: number[] = [];
    const slope: number[] = [];
    const strip: number[] = [];
    this.plumes.forEach((plume, k) => {
      for (let i = 0; i < plume.count; i++) {
        const seed = ((i * 0.7548776 + k * 0.369) % 1 + 1) % 1;
        const across = plume.spread ? (seed - 0.5) * plume.spread : 0;
        at.push(plume.at.x - wz * across, plume.at.y, plume.at.z + wx * across);
        move.push(plume.rise, plume.drift, plume.grow, plume.life * (0.9 + 0.2 * seed));
        shape.push(plume.size[0], plume.size[1], (i + 0.35 * seed) / plume.count, seed);
        look.push(...plume.tint, plume.dense);
        const [gx, gz] = plume.slope ?? [0, 0];
        slope.push(gx, gz);
        const { across: way = [0, 0], middle = 0, half = 1 } = plume.strip ?? {};
        strip.push(way[0], way[1], middle, 1 / half);
        at[at.length - 2] += gz * wx * across - gx * wz * across;
      }
    });
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('aAt', new InstancedBufferAttribute(new Float32Array(at), 3));
    g.setAttribute('aMove', new InstancedBufferAttribute(new Float32Array(move), 4));
    g.setAttribute('aShape', new InstancedBufferAttribute(new Float32Array(shape), 4));
    g.setAttribute('aSlope', new InstancedBufferAttribute(new Float32Array(slope), 2));
    g.setAttribute('aStrip', new InstancedBufferAttribute(new Float32Array(strip), 4));
    g.setAttribute('aLook', new InstancedBufferAttribute(new Float32Array(look), 4));
    g.instanceCount = at.length / 3;
    this.mesh = new Mesh(g, new ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: this.uniforms, fog: true, transparent: true, depthWrite: false, blending: NormalBlending }));
    this.mesh.name = 'oquyho-smoke';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    this.kit.add(this.mesh);
    this.kit.animate(this);
  }

  update(_dt: number, view: WorldView): void {
    const { mesh, uniforms: u, fill, sun } = this;
    if (!mesh) return;
    const eye = view.camera.position;
    mesh.visible = this.plumes.some((plume) => plume.at.distanceToSquared(eye) < 420 * 420);
    if (!mesh.visible) return;
    u.uTime.value = view.time;
    if (fill) u.uSky.value.copy(fill.color).lerp(fill.groundColor, 0.25).multiplyScalar(fill.intensity / Math.PI);
    if (sun) u.uSun.value.copy(sun.color).multiplyScalar(sun.intensity / Math.PI);
  }

  dispose(): void {
    this.mesh?.geometry.dispose();
    this.mesh?.material.dispose();
  }
}
