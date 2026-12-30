import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, Mesh, ShaderMaterial, Vector3, type DirectionalLight } from 'three';
import type { Kit, Mover } from '../../world/landmarks/kit';
import type { WorldView } from '../../world/types';
import { SUN_GAPS, VAULT } from './vault';

/** Height of the roof of leaves the light comes through, and the longest piece of a ray that is worth drawing, metres. */
const ROOF = 11.5;
const LONGEST = 27;

const VERTEX = /* glsl */ `
attribute vec4 aRay; // side -1..1, share of the way down, width, seed
attribute float aForce;
uniform vec3 uSun;
uniform float uLength;
varying vec2 vAt;
varying float vSeed;
varying float vForce;
void main() {
  // position = where the ray meets the ground.
  vec3 world = position + uSun * ( uLength * ( 1.0 - aRay.y ) );
  vec3 toEye = cameraPosition - world;
  vec3 side = cross( uSun, toEye );
  // Distance from the eye to the ray: nobody drives through a wall of light, and nobody looks along one.
  float beside = length( side );
  side /= max( beside, 0.001 );
  // Rays open a little on their way.
  world += side * aRay.x * aRay.z * ( 0.8 + 0.35 * aRay.y );
  vAt = vec2( aRay.x, aRay.y );
  vSeed = aRay.w;
  float far = length( toEye );
  vForce = aForce * smoothstep( 1.5, 9.0, beside ) * ( 1.0 - smoothstep( 130.0, 210.0, far ) );
  gl_Position = projectionMatrix * viewMatrix * vec4( world, 1.0 );
  if ( vForce < 0.004 ) gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );
}
`;

const FRAGMENT = /* glsl */ `
#define SHADE vec3( 0.05, 0.055, 0.035 )
uniform vec3 uColor;
uniform float uTime;
uniform float uLength;
varying vec2 vAt;
varying float vSeed;
varying float vForce;
float hash( float n ) { return fract( sin( n * 91.7 ) * 43758.5453 ); }
float noise( float x ) { float i = floor( x ), f = fract( x ); f = f * f * ( 3.0 - 2.0 * f ); return mix( hash( i ), hash( i + 1.0 ), f ); }
void main() {
  float side = 1.0 - vAt.x * vAt.x;
  float down = vAt.y * uLength;
  // Leaves move above: the beam breathes, and dust drifts through it.
  float leaves = 0.55 + 0.45 * noise( uTime * 0.35 + vSeed * 57.0 );
  float dust = 0.72 + 0.28 * noise( down * 0.55 - uTime * 0.5 + vSeed * 31.0 + vAt.x * 1.7 );
  float ends = smoothstep( 0.0, 0.34, vAt.y ) * ( 1.0 - smoothstep( 0.9, 1.0, vAt.y ) );
  gl_FragColor = vec4( uColor * ( side * side * leaves * dust * ends * vForce ), 1.0 );
  #ifdef TONE_MAPPING
  // Without post processing the picture is finished already: add what this light would do to the shade under the leaves.
  vec3 light = gl_FragColor.rgb;
  vec3 before;
  {
    gl_FragColor = vec4( SHADE, 1.0 );
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    before = gl_FragColor.rgb;
  }
  {
    gl_FragColor = vec4( SHADE + light, 1.0 );
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    gl_FragColor.rgb = max( gl_FragColor.rgb - before, 0.0 );
  }
  #else
  #include <colorspace_fragment>
  #endif
}
`;

/** Sun in the haze under the bamboo: broad beams where the rows have a gap, thin ones wherever the roof leaks. One draw call. */
export class SunShafts implements Mover {
  private readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly time = { value: 0 };
  private readonly color = { value: new Color(0, 0, 0) };
  private light: DirectionalLight | null = null;

  constructor(private readonly kit: Kit) {
    const { path, ctx: { sunDirection } } = kit;
    let seed = 1322;
    const random = (): number => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const position: number[] = [];
    const ray: number[] = [];
    const force: number[] = [];
    const index: number[] = [];
    const p = new Vector3();
    const add = (s: number, d: number, width: number, strength: number): void => {
      path.toWorld(s, d, p);
      const o = position.length / 3;
      const own = random();
      for (const t of [0, 1]) {
        for (const side of [-1, 1]) {
          position.push(p.x, p.y - 0.1, p.z);
          ray.push(side, t, width, own);
          force.push(strength);
        }
      }
      index.push(o, o + 1, o + 3, o, o + 3, o + 2);
    };
    for (const { from, to } of SUN_GAPS) {
      // Few and unequal, with dark air between them: single beams, not a curtain.
      for (let i = 0; i < 6; i++) add(from - 0.5 + ((to - from + 1) * (i + 0.2 + 0.6 * random())) / 6, -6 + random() * 15, i % 3 ? 0.22 + random() * 0.35 : 0.7 + random() * 0.7, i % 3 ? 0.9 : 0.5 + random() * 0.4);
    }
    for (let s = VAULT.from + 14; s < VAULT.to - 4; s += 3.5 + random() * 5) add(s, -5 + random() * 12, 0.12 + random() * 0.3, 0.25 + random() * 0.4);
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
    g.setAttribute('aRay', new BufferAttribute(new Float32Array(ray), 4));
    g.setAttribute('aForce', new BufferAttribute(new Float32Array(force), 1));
    g.setIndex(index);
    this.mesh = new Mesh(g, new ShaderMaterial({
      name: 'khaupha-shafts',
      uniforms: { uSun: { value: sunDirection }, uLength: { value: Math.min(LONGEST, ROOF / Math.max(0.12, sunDirection.y)) }, uColor: this.color, uTime: this.time },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: 2,
    }));
    this.mesh.name = 'khaupha-shafts';
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.renderOrder = 6;
    this.mesh.userData.alwaysVisible = true;
    kit.add(this.mesh);
    kit.animate(this);
  }

  update(_dt: number, { time, playerS }: WorldView): void {
    this.mesh.visible = playerS > VAULT.from - 190 && playerS < VAULT.to + 60;
    if (!this.mesh.visible) return;
    this.time.value = time;
    this.light ??= this.kit.ctx.scene.getObjectsByProperty('isDirectionalLight', true)[0] as DirectionalLight | undefined ?? null;
    // As bright as the light itself, a little of it scattered in every metre of air. No sun, no shafts.
    // Haze scatters the pale part of the light, not only its gold.
    if (this.light) this.color.value.copy(this.light.color).lerp(WHITE, 0.45).multiplyScalar(this.light.intensity * STRENGTH);
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

/** Share of the sun that a beam sends to the eye. */
const STRENGTH = 0.02;
const WHITE = new Color(1, 0.96, 0.88);
