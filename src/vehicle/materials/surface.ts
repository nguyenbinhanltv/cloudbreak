import { Matrix4, ShaderChunk, Vector2, Vector3, Vector4, type MeshStandardMaterial } from 'three';
import { AIR_NOISE } from '../../world/shaders/air';

/**
 * What the road does to a car: it is mirrored in the lacquer, rain stands and runs on it, dust settles on it. Everything is
 * computed in the materials the car has anyway. All numbers in metres, in the frame of the road: x to the right of its middle,
 * y up, z backwards.
 */
export interface CarSurface {
  /** Share of the surroundings in the lacquer, 0..1. 0: only the sky, as in the garage. */
  near: { value: number };
  /** From the eye to the car. Whoever draws it sets it, for every camera anew. */
  view: { value: Matrix4 };
  /** Metres right of the middle of the road, cosine and sine of the angle by which the car points left of it, station. */
  at: { value: Vector4 };
  /** Left and right: distance of the face from the middle, height of the wall, lower and upper edge of a rail. */
  sides: { value: [Vector4, Vector4] };
  /** Colour of what stands there; w 1: single blocks or posts. */
  hues: { value: [Vector4, Vector4] };
  /** Colour of the road, half its width. */
  road: { value: Vector4 };
  /** Leaves overhead 0..1, share of the fine pattern that the eye still follows, half width and half length of the car. */
  over: { value: Vector4 };
  /** Rain on the body 0..1, metres the water has run, share of the wind. */
  rain: { value: Vector3 };
  /** Colour of the dust, amount 0..1. */
  dust: { value: Vector4 };
  /** z of both axles. */
  axles: { value: Vector2 };
}

export function createSurface(): CarSurface {
  const side = (): Vector4 => new Vector4(6, 0, 0, 0);
  return {
    near: { value: 0 }, view: { value: new Matrix4() }, at: { value: new Vector4(0, 1, 0, 0) },
    sides: { value: [side(), side()] }, hues: { value: [new Vector4(0.2, 0.2, 0.2, 0), new Vector4(0.2, 0.2, 0.2, 0)] },
    road: { value: new Vector4(0.08, 0.08, 0.08, 5) }, over: { value: new Vector4(0, 1, 0.97, 2.2) },
    rain: { value: new Vector3() }, dust: { value: new Vector4(0.3, 0.25, 0.2, 0) }, axles: { value: new Vector2(-1.35, 1.35) },
  };
}

const VERTEX_PARS = /* glsl */ `
uniform mat4 uCarView;
varying vec3 vNear;
varying vec3 vNearNormal;
`;

const FRAGMENT_PARS = /* glsl */ `
#if ! defined( USE_FOG ) && ! defined( OWN_NOISE )
#define OWN_NOISE
${AIR_NOISE}
#endif
varying vec3 vNear;
varying vec3 vNearNormal;
uniform mat4 uCarView;
uniform float uNear;
uniform vec4 uNearAt;
uniform vec4 uNearSides[ 2 ];
uniform vec4 uNearHues[ 2 ];
uniform vec4 uNearRoad;
uniform vec4 uNearOver;
#ifdef WEATHERED
	uniform vec3 uRain;
	uniform vec4 uDust;
	uniform vec2 uAxles;
#endif

/** From the eye to the frame of the road. */
vec3 nearWay( vec3 eye ) {
	vec3 v = mat3( uCarView ) * eye;
	return vec3( v.x * uNearAt.y + v.z * uNearAt.z, v.y, v.z * uNearAt.y - v.x * uNearAt.z );
}

/** Light and dark along the road. What is finer than the eye can follow at this speed fades. */
float nearGrain( vec2 q ) {
	#ifdef WEATHERED
		return 0.55 + 0.9 * ( airNoise( q * vec2( 0.13, 0.7 ) ) * 0.6 + mix( 0.5, airNoise( q * vec2( 0.62, 1.7 ) + 3.1 ), uNearOver.y ) * 0.4 );
	#else
		return 1.0;
	#endif
}

/** What a ray meets that leaves the car at p along r: its colour under the given light, and how much of the sky it hides. */
vec4 nearSeen( vec3 p, vec3 r, float blur, vec3 shade, vec3 sun, vec3 sunAt ) {
	int side = r.x > 0.0 ? 1 : 0;
	float sx = r.x > 0.0 ? 1.0 : -1.0;
	vec4 face = uNearSides[ side ];
	vec4 hue = uNearHues[ side ];
	vec4 seen = vec4( 0.0 );
	#ifdef WEATHERED
		// Branches over the road
		if ( uNearOver.x > 0.01 && r.y > 0.05 ) {
			vec3 leaf = p + r * ( ( 7.5 - p.y ) / r.y );
			float crown = airNoise( leaf.xz * vec2( 0.34, 0.2 ) ) * 0.65 + airNoise( leaf.xz * 1.1 + 5.0 ) * 0.35;
			float open = 1.0 - uNearOver.x * 0.8;
			seen = vec4( vec3( 0.045, 0.07, 0.022 ) * ( shade * 0.5 + sun * 0.25 ), smoothstep( open - 0.1 - blur, open + 0.12 + blur, crown ) * smoothstep( 0.05, 0.3, r.y ) * 0.85 );
		}
	#endif
	// The wall or the rail beside the road
	float far = ( face.x - sx * p.x ) / max( abs( r.x ), 0.02 );
	vec3 w = p + r * far;
	float soft = 0.03 + blur * far * 0.5;
	float here = 1.0 - smoothstep( 22.0, 60.0, far );
	float wall = face.y > 0.1 ? 1.0 - smoothstep( face.y - soft, face.y + soft, w.y + 0.45 * airNoise( vec2( w.z * 0.4, sx ) ) ) : 0.0;
	float rail = smoothstep( face.z - soft, face.z + soft, w.y ) * ( 1.0 - smoothstep( face.w - soft, face.w + soft, w.y ) );
	float gaps = mix( 1.0, mix( 0.72, smoothstep( 0.3, 0.4, abs( fract( w.z / 3.2 ) - 0.5 ) ), uNearOver.y ), hue.w );
	float lit = max( - sx * sunAt.x, 0.0 );
	float stands = max( wall, rail * gaps ) * here;
	seen = mix( seen, vec4( hue.rgb * nearGrain( w.zy ) * ( shade * 0.6 + sun * lit ), 1.0 ), stands );
	// The road, dark where the car itself keeps the light from it
	float under = smoothstep( 0.0, 0.05 + blur * 0.3, - r.y );
	vec3 g = p + r * ( p.y / max( - r.y, 1e-3 ) );
	float before = 1.0 - smoothstep( face.x - 0.2, face.x + 0.3 + blur * 2.0, sx * g.x );
	vec2 away = abs( vec2( g.x - uNearAt.x, g.z + uNearAt.w ) ) - uNearOver.zw;
	float clear = smoothstep( - 0.25, 1.1, max( away.x, away.y ) );
	vec3 ground = uNearRoad.rgb * nearGrain( g.zx );
	#ifdef WEATHERED
		float middle = smoothstep( 0.13 + blur, 0.05, abs( g.x ) ) * mix( 0.5, step( 0.5, fract( g.z / 8.0 ) ), uNearOver.y );
		ground = mix( ground, vec3( 0.42, 0.27, 0.04 ), middle * 0.8 );
	#endif
	ground = mix( hue.rgb * 0.7, ground, 1.0 - smoothstep( uNearRoad.w - 0.1, uNearRoad.w + 0.4, abs( g.x ) ) );
	seen = mix( seen, vec4( ground * ( shade * mix( 0.25, 0.9, clear ) + sun * max( sunAt.y, 0.0 ) * clear ), 1.0 ), under * before );
	return seen;
}

#ifdef WEATHERED
/** Slopes of the water on a panel in xy, how much of it is covered in z. Drops stand still on a slow car and run in strings on a fast one. */
vec3 rainOn( vec2 q, float wind, float run, float amount ) {
	vec3 wet = vec3( 0.0 );
	float pixel = max( fwidth( q.x ), fwidth( q.y ) );
	float seen = 1.0 - smoothstep( 0.25, 0.7, pixel / 0.016 );
	if ( seen > 0.0 ) {
		vec2 g = q / 0.016;
		vec2 cell = floor( g );
		float luck = airHash( cell );
		vec2 c = vec2( airHash( cell + 17.3 ), airHash( cell + 41.9 ) ) * 0.5 + 0.25;
		vec2 f = ( g - cell - c ) / ( 0.12 + 0.2 * airHash( cell + 7.7 ) );
		float in_ = 1.0 - smoothstep( 0.7, 1.0, length( f ) );
		wet += vec3( f * in_, in_ ) * step( 1.0 - 0.62 * amount, luck ) * ( 1.0 - wind ) * seen;
	}
	// Strings of water
	vec2 lane = vec2( q.x / 0.03, ( q.y - run ) / 0.34 );
	float column = floor( lane.x );
	lane.y += airHash( vec2( column, 3.7 ) ) * 9.0;
	float bead = airHash( vec2( column, floor( lane.y ) ) );
	float along = fract( lane.y );
	float wander = 0.5 + 0.22 * sin( lane.y * 5.0 + column * 2.4 );
	float thin = ( fract( lane.x ) - wander ) / ( 0.1 + 0.12 * along );
	float string = ( 1.0 - smoothstep( 0.55, 1.0, abs( thin ) ) ) * smoothstep( 0.0, 0.25, along ) * ( 1.0 - smoothstep( 0.9, 1.0, along ) );
	string *= step( 1.0 - 0.75 * amount, bead ) * ( 1.0 - smoothstep( 0.3, 0.9, pixel / 0.03 ) );
	wet += vec3( thin * string, - 0.3 * string, string ) * ( 0.25 + 0.75 * wind );
	// The film between them shivers
	vec2 wave = vec2( airNoise( vec2( q.x * 16.0, ( q.y - run * 0.7 ) * 2.6 ) ), airNoise( vec2( q.x * 16.0 + 9.0, ( q.y - run * 0.7 ) * 2.6 ) ) ) - 0.5;
	wet.xy += wave * ( 0.14 + 0.3 * wind ) * amount;
	return wet;
}

/** Where a point lies across and along the way the water takes, and both directions as the eye sees them: back over the roof and the flanks, down the nose and the tail. */
vec2 rainWay( out vec3 across, out vec3 along ) {
	vec3 right = vec3( uCarView[ 0 ].x, uCarView[ 1 ].x, uCarView[ 2 ].x );
	vec3 up = vec3( uCarView[ 0 ].y, uCarView[ 1 ].y, uCarView[ 2 ].y );
	vec3 back = vec3( uCarView[ 0 ].z, uCarView[ 1 ].z, uCarView[ 2 ].z );
	vec3 a = abs( vNearNormal );
	if ( a.y > max( a.x, a.z ) * 0.8 ) { across = right; along = back; return vNear.xz; }
	if ( a.x > a.z ) { across = up; along = back; return vNear.yz; }
	across = right;
	along = - up;
	return vec2( vNear.x, - vNear.y );
}
#endif
`;

/** The part of the lighting that mirrors the surroundings, just before three.js adds up the reflections. */
function mirrored(clearcoat: boolean): string {
  const end = ShaderChunk.lights_fragment_end;
  const at = end.lastIndexOf('#if defined( RE_IndirectDiffuse )');
  const ray = (normal: string): string => `nearWay( reflect( - geometryViewDir, ${normal} ) )`;
  return `${end.slice(0, at)}
#if defined( RE_IndirectSpecular ) && defined( RE_IndirectDiffuse )
	if ( uNear > 0.0 ) {
		vec3 nearSun = vec3( 0.0 );
		vec3 nearSunAt = vec3( 0.0, 1.0, 0.0 );
		#if NUM_DIR_LIGHTS > 0
			nearSun = directionalLights[ 0 ].color * RECIPROCAL_PI;
			nearSunAt = nearWay( directionalLights[ 0 ].direction );
			// Little of the sun comes through the leaves.
			nearSun *= 1.0 - 0.6 * uNearOver.x;
			#ifdef AIR_READY
				nearSun *= vAirSun;
				#ifdef FOG_EXP2
					nearSun *= airLandHere;
				#endif
			#endif
		#endif
		vec3 nearShade = irradiance * RECIPROCAL_PI;
		vec3 nearP = vec3( uNearAt.x + vNear.x * uNearAt.y + vNear.z * uNearAt.z, max( vNear.y, 0.03 ), vNear.z * uNearAt.y - vNear.x * uNearAt.z - uNearAt.w );
		// Lacquer and base coat look almost the same way: one ray for both, which the base blurs by lying deeper.
		${clearcoat
    ? `vec4 near = nearSeen( nearP, ${ray('geometryClearcoatNormal')}, material.clearcoatRoughness, nearShade, nearSun, nearSunAt );
		clearcoatRadiance = mix( clearcoatRadiance, near.rgb, near.a * uNear );
		#ifdef NEAR_BASE
			radiance = mix( radiance, near.rgb, near.a * uNear * 0.8 );
		#endif`
    : `vec4 near = nearSeen( nearP, ${ray('geometryNormal')}, material.roughness * 0.6, nearShade, nearSun, nearSunAt );
		radiance = mix( radiance, near.rgb, near.a * uNear );`}
	}
#endif
${end.slice(at)}`;
}

/** Slopes of the water, given to a normal. */
const wetNormal = (normal: string, strength: number, bare: string): string => /* glsl */ `
#ifdef WEATHERED
	vec3 rained = vec3( 0.0 );
	if ( uRain.x > 0.01 && ! ( ${bare} ) ) {
		vec3 across, along;
		vec2 way = rainWay( across, along );
		rained = rainOn( way, uRain.z, uRain.y, uRain.x );
		${normal} = normalize( ${normal} + ( across * rained.x + along * rained.y ) * ${strength.toFixed(2)} );
	}
#endif`;

/** `kind` decides what sticks to it. `bare`: parts without dust, in terms of the shader. `rich`: with rain, dust and a pattern on what is mirrored. */
export function weather(material: MeshStandardMaterial, s: CarSurface, kind: 'paint' | 'parts' | 'glass', rich: boolean, bare = 'false'): void {
  const { onBeforeCompile } = material;
  const key = material.customProgramCacheKey();
  material.defines = { ...material.defines, ...(rich ? { WEATHERED: '' } : {}), ...(rich || kind === 'glass' ? { NEAR_BASE: '' } : {}) };
  material.onBeforeCompile = (shader, renderer) => {
    onBeforeCompile.call(material, shader, renderer);
    Object.assign(shader.uniforms, {
      uNear: s.near, uCarView: s.view, uNearAt: s.at, uNearSides: s.sides, uNearHues: s.hues, uNearRoad: s.road, uNearOver: s.over,
      uRain: s.rain, uDust: s.dust, uAxles: s.axles,
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERTEX_PARS}`)
      .replace('#include <project_vertex>', '#include <project_vertex>\nvNear = ( uCarView * mvPosition ).xyz;\nvNearNormal = mat3( uCarView ) * transformedNormal;');
    let f = shader.fragmentShader
      .replace('#include <clipping_planes_pars_fragment>', `#include <clipping_planes_pars_fragment>\n${FRAGMENT_PARS}`)
      .replace('#include <lights_fragment_end>', mirrored(kind !== 'glass'));
    if (kind === 'glass') {
      f = f.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${wetNormal('normal', 0.5, 'vLook > 1.5')}`);
    } else {
      f = f.replace('#include <clearcoat_normal_fragment_maps>', `#include <clearcoat_normal_fragment_maps>\n${wetNormal('clearcoatNormal', 0.42, bare)}`).replace(
        '#include <lights_physical_fragment>',
        /* glsl */ `
#ifdef WEATHERED
	float dusty = 0.0;
	if ( uDust.w > 0.005 && ! ( ${bare} ) ) {
		// From below, behind the wheels, and on the tail, where the air the car drags along drops what it carries.
		float low = 1.0 - smoothstep( 0.08, 0.66, vNear.y );
		vec2 behind = ( vNear.zz - uAxles.xy - 0.5 ) / 0.3;
		float thrown = exp( - behind.x * behind.x ) + exp( - behind.y * behind.y );
		float tail = smoothstep( 0.3, 0.9, vNearNormal.z ) * step( 1.2, vNear.z ) * ( 1.0 - smoothstep( 0.45, 0.95, vNear.y ) );
		float lies = clamp( low * low * 0.55 + thrown * ( 1.0 - smoothstep( 0.2, 0.85, vNear.y ) ) * 0.5 + tail * 0.5, 0.0, 1.0 );
		// Long drawn clouds, blown back, and specks that flew further up than the rest.
		float cloud = airNoise( vec2( vNear.z * 1.9 + vNear.x * 2.0, vNear.y * 7.0 ) ) * 0.5 + airNoise( vec2( vNear.z * 6.0, vNear.y * 21.0 + vNear.x * 9.0 ) ) * 0.5;
		float speck = airNoise( vec2( vNear.z * 55.0, vNear.y * 75.0 + vNear.x * 60.0 ) );
		dusty = uDust.w * clamp( lies * smoothstep( 0.05, 0.85, cloud + lies * 0.35 ) + smoothstep( 0.72, 0.84, speck ) * sqrt( lies ) * 0.5, 0.0, 0.9 );
		${kind === 'parts' ? '// Nets and black trim hold less of it, and show it more.\n		dusty *= 0.45;' : ''}
		diffuseColor.rgb = mix( diffuseColor.rgb, uDust.rgb, dusty );
		roughnessFactor = mix( roughnessFactor, 0.95, dusty );
		metalnessFactor *= 1.0 - dusty;
	}
	diffuseColor.rgb *= 1.0 - 0.1 * uRain.x;
#endif
#include <lights_physical_fragment>`,
      ).replace(
        '#include <lights_fragment_begin>',
        /* glsl */ `
#if defined( WEATHERED ) && defined( USE_CLEARCOAT )
	material.clearcoat *= 1.0 - 0.9 * dusty;
	// Drops too small to be seen one by one leave the lacquer a little blunt.
	material.clearcoatRoughness = clamp( material.clearcoatRoughness + 0.07 * uRain.x * ( 1.0 - rained.z ), 0.02, 1.0 );
#endif
#include <lights_fragment_begin>`,
      );
    }
    shader.fragmentShader = f;
  };
  material.customProgramCacheKey = () => `${key}-road-${kind}-${rich}`;
}
