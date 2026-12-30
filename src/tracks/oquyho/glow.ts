import { AdditiveBlending, BufferAttribute, BufferGeometry, Points, ShaderMaterial, UniformsLib, UniformsUtils, Vector3 } from 'three';
import type { Kit, Mover } from '../../world/landmarks/kit';
import type { WorldView } from '../../world/types';

/**
 * Lights in the morning fog: lamps that burn by day, and reflectors that send the light of the cars back. One draw call.
 * The shared lamps (landmarks/lamps.ts) burn at night only; these take over while they are out.
 */

/** How a light behaves: steady, the slow blinking of a warning lamp, the glow of charcoal. */
export const STEADY = 0;
export const BLINK = 1;
export const EMBER = 2;
const REFLECTOR = -1;

type Rgb = readonly [number, number, number];

const VERTEX = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
attribute vec3 aColor;
/** x = radius of the halo in metres, y = how it behaves, -1 = a reflector. */
attribute vec2 aKind;
/** Where a reflector looks; nothing for lamps. */
attribute vec3 aFace;
uniform float uPixels;
uniform float uTime;
uniform float uLamp;
uniform float uDay;
/** Lamps of the car: place, direction, strength. */
uniform vec3 uCar;
uniform vec3 uAhead;
uniform float uBeam;
varying vec3 vGlow;
varying float vSoft;
void main() {
  vec3 world = ( modelMatrix * vec4( position, 1.0 ) ).xyz;
  vec4 mvPosition = viewMatrix * vec4( world, 1.0 );
  gl_Position = projectionMatrix * mvPosition;
  float dist = length( mvPosition.xyz );
  float through = 1.0;
  #ifdef USE_FOG
    // The way back to the eye only; the first metres of the mist are clear, as for everything else.
    float mist = fogNear[ 5 ].w * max( 0.0, dist - fogNear[ 7 ].y );
    through = exp( - dist * fogNear[ 1 ].w - 0.8 * mist );
  #endif
  float power = uDay;
  if ( aKind.y < - 0.5 ) {
    vec3 to = world - uCar;
    float far = max( length( to ), 0.5 );
    to /= far;
    vec3 eye = normalize( cameraPosition - world );
    float lit = smoothstep( 0.82, 0.985, dot( to, uAhead ) );
    float open = smoothstep( 0.1, 0.55, - dot( to, aFace ) );
    // It sends the light back to where it came from: seen from elsewhere it is a piece of red plastic.
    float back = smoothstep( 0.9, 0.985, - dot( to, eye ) );
    power = uBeam * lit * open * back * ( 0.35 + 0.65 * smoothstep( 6.0, 40.0, far ) );
  } else if ( aKind.y > 1.5 ) power *= 0.75 + 0.25 * sin( uTime * 5.3 + position.x ) * sin( uTime * 2.1 );
  else if ( aKind.y > 0.5 ) power *= smoothstep( 0.0, 0.18, sin( uTime * 5.4 ) ) * 1.3 + 0.03;
  // Fog spreads the light: a wider halo that is softer in its middle.
  vSoft = 1.0 - through;
  float size = 2.0 * aKind.x * ( 1.0 + 1.6 * vSoft ) * uPixels / max( 1.0, - mvPosition.z );
  float drawn = clamp( size, 3.4, 110.0 );
  gl_PointSize = drawn;
  vGlow = aColor * power * uLamp * through * pow( min( 1.0, size / drawn ), 0.5 );
  if ( dot( vGlow, vec3( 1.0 ) ) < 0.002 ) gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );
  #include <fog_vertex>
}
`;

const FRAGMENT = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
varying vec3 vGlow;
varying float vSoft;
// Its own dimming is done above.
#define AIR_DONE
void main() {
  float d = length( gl_PointCoord - 0.5 ) * 2.0;
  if ( d >= 1.0 ) discard;
  float light = 1.0 - d;
  float core = smoothstep( 0.34, 0.0, d );
  gl_FragColor = vec4( vGlow * ( light * light * mix( 0.3, 0.55, vSoft ) + 2.2 * core ), 1.0 );
  #if defined( USE_FOG ) && defined( FOG_EXP2 )
    gl_FragColor.rgb *= airCloudsBefore( vAirRay ).a;
  #endif
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export class Glow implements Mover {
  private readonly place: number[] = [];
  private readonly color: number[] = [];
  private readonly kind: number[] = [];
  private readonly face: number[] = [];
  private readonly uniforms = {
    ...UniformsUtils.clone(UniformsLib.fog),
    uPixels: { value: 900 }, uTime: { value: 0 }, uLamp: { value: 1 }, uDay: { value: 1 }, uBeam: { value: 1 },
    uCar: { value: new Vector3() }, uAhead: { value: new Vector3(0, 0, -1) },
  };
  private points: Points<BufferGeometry, ShaderMaterial> | null = null;

  constructor(private readonly kit: Kit) {}

  lamp(p: Vector3, color: Rgb, radius: number, behaviour = STEADY): void {
    this.push(p, color, radius, behaviour, 0, 0, 0);
  }

  /** `face` is the direction the reflector looks. */
  reflector(p: Vector3, face: Vector3, color: Rgb, radius: number): void {
    this.push(p, color, radius, REFLECTOR, face.x, face.y, face.z);
  }

  private push(p: Vector3, color: Rgb, radius: number, behaviour: number, x: number, y: number, z: number): void {
    this.place.push(p.x, p.y, p.z);
    this.color.push(...color);
    this.kind.push(radius, behaviour);
    this.face.push(x, y, z);
  }

  /** Once all lights are known. */
  light(): void {
    if (!this.place.length) return;
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.place), 3));
    g.setAttribute('aColor', new BufferAttribute(new Float32Array(this.color), 3));
    g.setAttribute('aKind', new BufferAttribute(new Float32Array(this.kind), 2));
    g.setAttribute('aFace', new BufferAttribute(new Float32Array(this.face), 3));
    const material = new ShaderMaterial({
      vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: this.uniforms, fog: true, transparent: true, depthWrite: false, blending: AdditiveBlending,
    });
    this.points = new Points(g, material);
    this.points.name = 'oquyho-glow';
    this.points.frustumCulled = false;
    this.points.renderOrder = 6;
    this.kit.add(this.points);
    this.kit.animate(this);
  }

  update(_dt: number, view: WorldView): void {
    if (!this.points) return;
    const { uniforms: u, kit } = this;
    const { ctx, path, site } = kit;
    u.uTime.value = view.time;
    u.uPixels.value = view.pixels / 2 / Math.tan((view.camera.fov * Math.PI) / 360);
    u.uLamp.value = 1 / ctx.renderer.toneMappingExposure;
    // At night the shared lamps burn as well.
    u.uDay.value = ctx.sunDirection.y < 0.05 ? 0.25 : 1;
    // The beam follows the road ahead of the car. In the open the sun outshines it.
    const heading = site.heading(view.playerS);
    u.uAhead.value.set(-Math.sin(heading), path.lookup(path.grade, view.playerS), -Math.cos(heading)).normalize();
    u.uCar.value.copy(view.playerPosition).addScaledVector(u.uAhead.value, 1.6);
    u.uCar.value.y += 0.7;
    const mist = path.lookup(path.mist, view.playerS);
    u.uBeam.value = 1.5 + 3.2 * mist;
  }

  dispose(): void {
    this.points?.geometry.dispose();
    this.points?.material.dispose();
  }
}
