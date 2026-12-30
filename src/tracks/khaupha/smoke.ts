import { BufferAttribute, BufferGeometry, Color, Mesh, NormalBlending, ShaderMaterial, UniformsLib, UniformsUtils, type Vector3 } from 'three';
import type { Kit, Mover } from '../../world/landmarks/kit';
import type { WorldView } from '../../world/types';

const VERTEX = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
attribute vec3 aFoot;
attribute vec4 aPlume; // side -1..1, share of the height, height, seed
uniform float uTime;
varying vec2 vAt;
varying float vRise;
varying float vSeed;
void main() {
  float t = aPlume.y;
  float up = t * aPlume.z;
  // It rises straight at first, then the west wind takes it.
  vec3 world = aFoot + vec3( up * ( 0.12 + 0.85 * t ), up * ( 1.0 - 0.18 * t ), up * 0.10 * t );
  float swing = sin( up * 0.13 - uTime * 0.55 + aPlume.w * 6.0 ) * t * 1.7 + sin( up * 0.31 - uTime * 0.9 + aPlume.w * 11.0 ) * t * 0.6;
  world += vec3( 0.35, 0.0, 0.9 ) * swing;
  float width = 0.5 + aPlume.z * ( 0.05 * t + 0.2 * t * t );
  vec3 toEye = cameraPosition - world;
  vec3 side = normalize( cross( vec3( 0.0, 1.0, 0.0 ), toEye ) );
  world += side * aPlume.x * width;
  vAt = vec2( aPlume.x, up );
  vRise = t;
  vSeed = aPlume.w;
  vec4 mvPosition = viewMatrix * vec4( world, 1.0 );
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const FRAGMENT = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
uniform vec3 uColor;
uniform float uTime;
varying vec2 vAt;
varying float vRise;
varying float vSeed;
float hash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
float noise( vec2 p ) {
  vec2 i = floor( p ), f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( hash( i ), hash( i + vec2( 1, 0 ) ), f.x ), mix( hash( i + vec2( 0, 1 ) ), hash( i + vec2( 1, 1 ) ), f.x ), f.y );
}
void main() {
  vec2 q = vec2( vAt.x * ( 0.9 + vRise ) + vSeed * 9.0, vAt.y * mix( 0.42, 0.16, vRise ) - uTime * 0.42 );
  float n = 0.62 * noise( q * 1.3 ) + 0.38 * noise( q * 3.1 + 7.0 );
  float body = smoothstep( 1.0, 0.15, abs( vAt.x + ( n - 0.5 ) * 0.9 ) );
  float alpha = body * smoothstep( 0.24, 0.72, n + 0.22 * ( 1.0 - vRise ) );
  // At its upper edge the share of the height comes out a little above 1: the power of that would be no number, a black dot.
  alpha *= smoothstep( 0.0, 0.03, vRise ) * pow( max( 1.0 - vRise, 0.0 ), 1.9 ) * 0.34;
  gl_FragColor = vec4( uColor, alpha );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

/** Thin blue threads of smoke over kitchens and a heap of straw. One draw call for all of them. */
export class Smoke implements Mover {
  private readonly material: ShaderMaterial;
  private readonly mesh: Mesh;
  private readonly time = { value: 0 };

  /** `plumes`: foot and height in metres. */
  constructor(kit: Kit, plumes: readonly { foot: Vector3; height: number }[]) {
    const rows = 26;
    const foot: number[] = [];
    const plume: number[] = [];
    const index: number[] = [];
    plumes.forEach(({ foot: p, height }, k) => {
      for (let i = 0; i <= rows; i++) {
        for (const side of [-1, 1]) {
          foot.push(p.x, p.y, p.z);
          plume.push(side, i / rows, height, (k * 0.377) % 1);
        }
        const o = foot.length / 3 - 2;
        if (i < rows) index.push(o, o + 1, o + 3, o, o + 3, o + 2);
      }
    });
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(foot), 3));
    g.setAttribute('aFoot', new BufferAttribute(new Float32Array(foot), 3));
    g.setAttribute('aPlume', new BufferAttribute(new Float32Array(plume), 4));
    g.setIndex(index);
    this.material = new ShaderMaterial({
      name: 'khaupha-smoke',
      uniforms: { ...UniformsUtils.clone(UniformsLib.fog), uTime: this.time, uColor: { value: new Color(0.25, 0.27, 0.32) } },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: NormalBlending,
      side: 2,
      fog: true,
    });
    this.mesh = new Mesh(g, this.material);
    this.mesh.name = 'khaupha-smoke';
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
    this.material.dispose();
  }
}
