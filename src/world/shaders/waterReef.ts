import {
  AddEquation, BufferAttribute, BufferGeometry, Camera, CustomBlending, DoubleSide, LinearFilter, LinearMipmapLinearFilter, Mesh, OneFactor, RepeatWrapping,
  ShaderMaterial, WebGL3DRenderTarget, type Texture, type WebGLRenderer,
} from 'three';
import type { ReefPlan, SeaPlan } from '../plans/water';
import { WAVE_RANGE } from './waterBake';
import { num, vec } from './waterCommon';

/** Metres of one tile of the light net; it takes the time of a wave tile of this size. */
export const CAUSTIC_SIZE = 7.4;
/** Brightness stored as 1. */
const CAUSTIC_RANGE = 5;

/** Parts of the sea shader that let the eye look at the ground. */
export function reefParts(reef: ReefPlan, bed: SeaPlan['bed']): { pars: string; body: string; veil: string } {
  const cover = reef.cover ?? 0.4;
  return {
    pars: /* glsl */ `
uniform highp sampler3D uCaustics;
uniform float uDance;         // phase of the light net

/** The net of light that the waves throw on the ground, 1 on average. Two of them hide that each one repeats. */
float lightNet( vec2 q, float foot ) {
	float lod = max( 0.0, log2( foot * float( textureSize( uCaustics, 0 ).x ) / ${num(CAUSTIC_SIZE)} ) );
	float a = textureLod( uCaustics, vec3( q / ${num(CAUSTIC_SIZE)}, uDance ), lod ).r;
	float b = textureLod( uCaustics, vec3( vec2( q.y * 0.8 - q.x * 0.6, q.x * 0.8 + q.y * 0.6 ) / ${num(CAUSTIC_SIZE * 1.37)}, uDance + 0.37 ), lod ).r;
	return ${num(CAUSTIC_RANGE * 0.5)} * ( a + b );
}

/** What lies on the bottom: sand with ripple marks, meadows of seagrass, heads of coral. \`rise\` is how far it stands up. */
vec3 reefFloor( vec2 q, float deep, float sandy, out float rise ) {
	vec4 wide = foamAt( q + 31.0, 230.0 ), mid = foamAt( q.yx * vec2( 1.0, - 1.0 ) + 17.0, 53.0 ), fine = foamAt( q + 5.0, 13.0 ), grain = foamAt( q.yx, 4.3 );
	vec3 ground = mix( ${vec(bed.rock)}, ${vec(bed.sand)}, clamp( sandy + ( 1.0 - sandy ) * smoothstep( 0.35, 0.75, wide.g * 0.6 + mid.g * 0.4 ), 0.0, 1.0 ) );
	ground *= 0.86 + 0.2 * fine.g + 0.1 * grain.a;
	// Meadows keep to calm sandy ground; their edge is torn by the current.
	float meadow = wide.b * 0.62 + mid.g * 0.26 + fine.g * 0.12;
	float grass = smoothstep( ${num(1.02 - 0.62 * cover)}, ${num(1.1 - 0.62 * cover)}, meadow ) * smoothstep( 1.4, 2.6, deep ) * smoothstep( 15.0, 9.0, deep );
	// Coral gathers in patches, a patch falls apart into heads.
	float patches = ( 1.0 - wide.g ) * 0.5 + wide.b * 0.2 + ( 1.0 - sandy ) * 0.22;
	float heads = mid.g * 0.4 + fine.g * 0.38 + ( 1.0 - fine.r ) * 0.22;
	float reef = smoothstep( ${num(1.12 - 0.8 * cover)}, ${num(1.34 - 0.8 * cover)}, patches + heads * 0.62 ) * smoothstep( 0.9, 2.2, deep );
	ground = mix( ground, ${vec(reef.seagrass)} * ( 0.6 + 0.9 * fine.r ) * ( 0.75 + 0.5 * grain.g ), grass * 0.92 );
	ground = mix( ground, ${vec(reef.coral)} * ( 0.45 + 1.1 * heads ) * mix( vec3( 1.15, 0.95, 0.8 ), vec3( 0.85, 1.0, 1.1 ), mid.b ), reef );
	rise = reef * ( 0.4 + 1.1 * heads ) + grass * 0.25;
	return ground;
}
`,
    body: /* glsl */ `
	// The ground is seen where the bent ray meets it: it slides past below the surface and trembles with the waves.
	float net = 1.0;
	if ( through.b > 0.004 ) {
		vec3 down = refract( dir, normalize( vec3( - slope.x, 1.0, - slope.y ) * vec3( 0.7, 1.0, 0.7 ) ), 0.75 );
		vec2 run = down.xz / max( - down.y, 0.35 );
		vec4 under = bed;
		float deep = depth;
		if ( inside >= 1.0 ) for ( int i = 0; i < 2; i ++ ) {
			under = texture( uNear, near + run * deep * uNearArea.zw );
			deep = mix( deep, clamp( - under.x, 0.0, depth * 2.0 + 1.0 ), 0.7 );
		}
		// Far from the shore it no longer matters which piece of coast is the nearest.
		float sandy = mix( 0.75, under.z, smoothstep( 150.0, 25.0, under.y ) ), rise;
		vec3 ground = reefFloor( p + run * deep, deep, sandy, rise );
		deep = max( deep - rise, deep * 0.4 );
		net = mix( 1.0, lightNet( p + run * deep, foot ), ${num(reef.caustics ?? 1)} * smoothstep( 0.0, 0.7, deep ) * exp( - deep * 0.13 ) );
		through = exp( - k * deep * ( 1.05 + 1.0 / max( - down.y, 0.35 ) ) );
		body = RECIPROCAL_PI * ( sunlight * sunHeight * net + skylight ) * ground * through + light * uDeep * ( 0.85 + 0.3 * broad.g ) * ( 1.0 - through );
	}
`,
    veil: /* glsl */ `
	// Close to the shore the real ground and its boulders show through; the surface only adds what it mirrors.
	float veil = smoothstep( 0.0, ${num(reef.window ?? 1.2)}, depth );
	float skin = smoothstep( 0.0, 0.22, depth );
	float clear = ( 1.0 - fresnel ) * ( 1.0 - veil * 0.98 );
	color -= body * clear;
	color += light * 0.16 * clear * max( net - 1.0, 0.0 ) * sand;
	veil = skin * ( 1.0 - clear );
	color = color * skin / max( veil, 0.004 );
`,
  };
}

const NET_VERTEX = /* glsl */ `
uniform highp sampler3D uWaves;
uniform float uPhase;
uniform float uFocus;
varying vec2 vOld;
varying vec2 vNew;
void main() {
	// A little more than one tile, so that light from the neighbours falls into this one.
	vOld = position.xy;
	vec2 slope = ( textureLod( uWaves, vec3( vOld, uPhase ), 2.0 ).xy * 2.0 - 1.0 ) * ${WAVE_RANGE.toFixed(1)};
	vNew = vOld - slope * uFocus;
	gl_Position = vec4( vNew * 2.0 - 1.0, 0.0, 1.0 );
}
`;

const NET_FRAGMENT = /* glsl */ `
varying vec2 vOld;
varying vec2 vNew;
void main() {
	// Light keeps its amount: where the bent rays crowd together it is brighter.
	vec2 ax = dFdx( vOld ), ay = dFdy( vOld ), bx = dFdx( vNew ), by = dFdy( vNew );
	float before = abs( ax.x * ay.y - ax.y * ay.x ), after = abs( bx.x * by.y - bx.y * by.x );
	gl_FragColor = vec4( vec3( min( before / max( after, 1e-9 ), 30.0 ) / ${CAUSTIC_RANGE.toFixed(1)} ), 1.0 );
}
`;

/** The light that a tile of waves throws on the ground, for every phase of its loop: a grid of rays, bent and added up. */
export function bakeCaustics(renderer: WebGLRenderer, waves: Texture, size: number): WebGL3DRenderTarget {
  const depth = 32;
  const target = new WebGL3DRenderTarget(size, size, depth, {
    depthBuffer: false, generateMipmaps: true, magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter, wrapS: RepeatWrapping, wrapT: RepeatWrapping,
  });
  target.texture.wrapR = RepeatWrapping;
  const n = 168;
  const margin = 0.16;
  const position = new Float32Array((n + 1) * (n + 1) * 3);
  const index = new Uint32Array(n * n * 6);
  for (let j = 0, k = 0; j <= n; j++) {
    for (let i = 0; i <= n; i++) {
      const o = j * (n + 1) + i;
      position[o * 3] = -margin + (i / n) * (1 + 2 * margin);
      position[o * 3 + 1] = -margin + (j / n) * (1 + 2 * margin);
      if (i === n || j === n) continue;
      index.set([o, o + 1, o + n + 1, o + 1, o + n + 2, o + n + 1], k);
      k += 6;
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setIndex(new BufferAttribute(index, 1));
  const phase = { value: 0 };
  const material = new ShaderMaterial({
    vertexShader: NET_VERTEX, fragmentShader: NET_FRAGMENT, uniforms: { uWaves: { value: waves }, uPhase: phase, uFocus: { value: 0.03 } },
    side: DoubleSide, depthTest: false, depthWrite: false, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneFactor, transparent: true,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  const camera = new Camera();
  const outer = renderer.getRenderTarget();
  target.texture.mipmapsAutoUpdate = false;
  for (let i = 0; i < depth; i++) {
    phase.value = (i + 0.5) / depth;
    if (i === depth - 1) target.texture.mipmapsAutoUpdate = true;
    renderer.setRenderTarget(target, i);
    renderer.clear();
    renderer.render(mesh, camera);
  }
  renderer.setRenderTarget(outer);
  geometry.dispose();
  material.dispose();
  return target;
}
