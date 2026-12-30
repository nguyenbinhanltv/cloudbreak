import { BufferAttribute, BufferGeometry, Color, DoubleSide, Mesh, ShaderMaterial, UniformsLib, UniformsUtils } from 'three';
import type { Kit, Mover } from '../../world/landmarks/kit';
import type { WorldView } from '../../world/types';

/** Where something burns, how high its smoke can be followed, half its width at the foot and at the top, and how thick it is (0..1). */
export interface Plume {
  x: number;
  y: number;
  z: number;
  height: number;
  foot: number;
  head: number;
  thick: number;
}

const VERTEX = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
// x across -1..1, y share of the height, z height in metres, w a number of its own
attribute vec4 aPlume;
// half width at the foot and at the top, thickness
attribute vec3 aShape;
varying float vThick;
uniform float uTime;
varying vec4 vPlume;
void main() {
  float t = aPlume.y;
  float up = t * aPlume.z;
  // The evening wind blows from the south-west up to the mountain and leans the column over, more with the height.
  float lean = aPlume.z * ( 0.10 * t + 0.26 * t * t );
  vec3 world = position + vec3( 0.0, up, 0.0 ) + vec3( 0.707, 0.0, -0.707 ) * lean;
  float sway = sin( up * 0.045 - uTime * 0.32 + aPlume.w * 40.0 ) + 0.5 * sin( up * 0.11 - uTime * 0.6 + aPlume.w * 91.0 );
  world += vec3( 0.707, 0.0, 0.707 ) * sway * aShape.y * 0.12 * t;
  vec3 toEye = cameraPosition - world;
  vec3 along = normalize( vec3( 0.707 * ( 0.10 + 0.52 * t ), 1.0, -0.707 * ( 0.10 + 0.52 * t ) ) );
  vec3 side = normalize( cross( along, toEye ) );
  float width = mix( aShape.x, aShape.y, pow( t, 0.8 ) );
  vThick = aShape.z;
  // Never thinner than a pixel and a half from afar: it fades instead.
  float least = length( toEye ) * 0.0011;
  vPlume = vec4( aPlume.x, up / width, t, aPlume.w );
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
varying float vThick;
float hash( vec2 p ) { p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); }
float noise( vec2 p ) {
  vec2 i = floor( p ), f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( hash( i ), hash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( hash( i + vec2( 0.0, 1.0 ) ), hash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}
void main() {
  float t = vPlume.z;
  // The puffs are about as large as the column is wide and rise slowly.
  vec2 q = vec2( vPlume.x * 1.1 + vPlume.w * 17.0, vPlume.y * 0.9 - uTime * 0.16 );
  float n = 0.6 * noise( q ) + 0.28 * noise( q * 2.3 + 5.0 ) + 0.12 * noise( q * 5.1 + 11.0 );
  float body = 1.0 - smoothstep( 0.25, 1.0, abs( vPlume.x + ( n - 0.5 ) * 1.3 * ( 0.25 + 0.75 * t ) ) );
  float alpha = body * smoothstep( 0.20, 0.72, n + 0.32 * ( 1.0 - t ) );
  // At its upper edge the share of the height comes out a little above 1: the power of that would be no number, a black dot.
  alpha *= smoothstep( 0.0, 0.05, t ) * pow( max( 1.0 - t, 0.0 ), 1.25 ) * vThick;
  // Grey-brown at the foot, a little warmer where the low sun gets into it.
  vec3 color = mix( uShade, uSunny, clamp( 0.10 + 0.45 * t + 0.7 * ( n - 0.5 ), 0.0, 1.0 ) );
  gl_FragColor = vec4( color, alpha );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

/** The burning field and the kitchens of the farms, in one draw call. */
export class Smoke implements Mover {
  private readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly time = { value: 0 };

  constructor(kit: Kit, plumes: readonly Plume[]) {
    const ROWS = 22;
    const position: number[] = [];
    const plume: number[] = [];
    const shape: number[] = [];
    const index: number[] = [];
    plumes.forEach(({ x, y, z, height, foot, head, thick }, k) => {
      for (let i = 0; i <= ROWS; i++) {
        for (const side of [-1, 1]) {
          position.push(x, y, z);
          plume.push(side, i / ROWS, height, (k * 0.618) % 1);
          shape.push(foot, head, thick);
        }
        const o = position.length / 3 - 2;
        if (i < ROWS) index.push(o, o + 1, o + 3, o, o + 3, o + 2);
      }
    });
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
    geometry.setAttribute('aPlume', new BufferAttribute(new Float32Array(plume), 4));
    geometry.setAttribute('aShape', new BufferAttribute(new Float32Array(shape), 3));
    geometry.setIndex(index);
    const material = new ShaderMaterial({
      name: 'ngoanmuc-smoke',
      uniforms: { ...UniformsUtils.clone(UniformsLib.fog), uTime: this.time, uShade: { value: new Color(0.27, 0.25, 0.25) }, uSunny: { value: new Color(0.62, 0.50, 0.40) } },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      fog: true,
    });
    this.mesh = new Mesh(geometry, material);
    this.mesh.name = 'ngoanmuc-smoke';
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
