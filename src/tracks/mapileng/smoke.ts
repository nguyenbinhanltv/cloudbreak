import { BufferAttribute, BufferGeometry, Color, DoubleSide, Mesh, ShaderMaterial, UniformsLib, UniformsUtils } from 'three';
import type { Kit, Mover } from '../../world/landmarks/kit';
import type { WorldView } from '../../world/types';

/** Where smoke comes through a roof, and how high it can be followed. */
export interface Plume {
  x: number;
  y: number;
  z: number;
  height: number;
}

const VERTEX = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
// x across -1..1, y share of the height, z height in metres, w a number of its own
attribute vec4 aPlume;
uniform float uTime;
varying vec4 vPlume;
void main() {
  float t = aPlume.y;
  float up = t * aPlume.z;
  // Warm at the roof it climbs steeply; then the wind of the canyon lays it over to the north-east.
  vec3 world = position + vec3( 0.0, up * ( 1.0 - 0.16 * t ), 0.0 ) + vec3( 0.707, 0.0, -0.707 ) * aPlume.z * ( 0.10 * t + 0.34 * t * t );
  float sway = sin( up * 0.21 - uTime * 0.62 + aPlume.w * 40.0 ) + 0.5 * sin( up * 0.47 - uTime * 1.05 + aPlume.w * 91.0 );
  world += vec3( 0.707, 0.0, 0.707 ) * sway * 0.95 * t;
  vec3 toEye = cameraPosition - world;
  vec3 along = normalize( vec3( 0.707 * ( 0.1 + 0.68 * t ), 1.0 - 0.32 * t, -0.707 * ( 0.1 + 0.68 * t ) ) );
  vec3 side = normalize( cross( along, toEye ) );
  float width = 0.24 + aPlume.z * ( 0.024 * t + 0.075 * t * t );
  // Never thinner than a pixel and a half from afar: it fades instead.
  float least = length( toEye ) * 0.0011;
  vPlume = vec4( aPlume.x, up, t, aPlume.w );
  world += side * aPlume.x * max( width, least );
  vec4 mvPosition = viewMatrix * vec4( world, 1.0 );
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const FRAGMENT = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
uniform vec3 uShade;
uniform vec3 uSunny;
uniform float uTime;
varying vec4 vPlume;
float hash( vec2 p ) { p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); }
float noise( vec2 p ) {
  vec2 i = floor( p ), f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( hash( i ), hash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( hash( i + vec2( 0.0, 1.0 ) ), hash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}
void main() {
  float t = vPlume.z;
  vec2 q = vec2( vPlume.x * ( 0.8 + 1.4 * t ) + vPlume.w * 17.0, vPlume.y * mix( 0.62, 0.20, t ) - uTime * mix( 0.75, 0.34, t ) );
  float n = 0.6 * noise( q ) + 0.28 * noise( q * 2.3 + 5.0 ) + 0.12 * noise( q * 5.1 + 11.0 );
  float body = 1.0 - smoothstep( 0.25, 1.0, abs( vPlume.x + ( n - 0.5 ) * 1.1 * t ) );
  float alpha = body * smoothstep( 0.20, 0.72, n + 0.32 * ( 1.0 - t ) );
  // At its upper edge the share of the height comes out a little above 1: the power of that would be no number, a black dot.
  alpha *= smoothstep( 0.0, 0.04, t ) * pow( max( 1.0 - t, 0.0 ), 1.7 ) * 0.19;
  // Bluish against the slope, warm where the low sun gets into it.
  vec3 color = mix( uShade, uSunny, clamp( 0.25 + 0.45 * t + 0.5 * ( n - 0.5 ), 0.0, 1.0 ) );
  gl_FragColor = vec4( color, alpha );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

/** Threads of smoke over the kitchens, in one draw call. */
export class Smoke implements Mover {
  private readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly time = { value: 0 };

  constructor(kit: Kit, plumes: readonly Plume[]) {
    const ROWS = 22;
    const position: number[] = [];
    const plume: number[] = [];
    const index: number[] = [];
    plumes.forEach(({ x, y, z, height }, k) => {
      for (let i = 0; i <= ROWS; i++) {
        for (const side of [-1, 1]) {
          position.push(x, y, z);
          plume.push(side, i / ROWS, height, (k * 0.618) % 1);
        }
        const o = position.length / 3 - 2;
        if (i < ROWS) index.push(o, o + 1, o + 3, o, o + 3, o + 2);
      }
    });
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
    geometry.setAttribute('aPlume', new BufferAttribute(new Float32Array(plume), 4));
    geometry.setIndex(index);
    const material = new ShaderMaterial({
      name: 'mapileng-smoke',
      uniforms: { ...UniformsUtils.clone(UniformsLib.fog), uTime: this.time, uShade: { value: new Color(0.30, 0.35, 0.44) }, uSunny: { value: new Color(0.92, 0.74, 0.55) } },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      fog: true,
    });
    this.mesh = new Mesh(geometry, material);
    this.mesh.name = 'mapileng-smoke';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    this.mesh.userData.alwaysVisible = true;
    kit.add(this.mesh);
    kit.animate(this);
  }

  update(_dt: number, { time }: WorldView): void {
    this.time.value = time;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
