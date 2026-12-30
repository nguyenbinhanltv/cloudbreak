import {
  DataTexture,
  DoubleSide,
  MeshDepthMaterial,
  MeshStandardMaterial,
  NearestFilter,
  RGBAIntegerFormat,
  UnsignedIntType,
  Vector3,
  Vector4,
  type IUniform,
  type Texture,
} from 'three';

/** Instances per row of the plant table; every instance takes two texels of four 32-bit words. */
export const PLANTS_PER_ROW = 1024;
export const WORDS_PER_PLANT = 8;
/** An instance attribute holds the number of the plant in its low bits and how far it has come or gone in the high ones. */
export const ID_BITS = 21;

export interface FoliageUniforms {
  [name: string]: IUniform;
  uPlants: IUniform<DataTexture | null>;
  /** xy: direction (world x, z), z: strength 0..1, w: seconds. */
  uWind: IUniform<Vector4>;
  /** xyz: the car, w: strength of the air it drags along. */
  uGust: IUniform<Vector4>;
  /** xy: driving direction (world x, z). */
  uGustDir: IUniform<Vector4>;
  uSunDir: IUniform<Vector3>;
}

export function createFoliageUniforms(): FoliageUniforms {
  return {
    uPlants: { value: null },
    uWind: { value: new Vector4(-0.8, 0.6, 0.6, 0) },
    uGust: { value: new Vector4(0, -999, 0, 0) },
    uGustDir: { value: new Vector4(0, -1, 0, 0) },
    uSunDir: { value: new Vector3(0, 1, 0) },
  };
}

/** Table of all plants, read by the vertex shaders. Layout: see `writePlant`. */
export function createPlantTable(count: number): { data: Uint32Array<ArrayBuffer>; floats: Float32Array; texture: DataTexture } {
  const rows = Math.max(1, Math.ceil(count / PLANTS_PER_ROW));
  const buffer = new ArrayBuffer(rows * PLANTS_PER_ROW * WORDS_PER_PLANT * 4);
  const data = new Uint32Array(buffer);
  const texture = new DataTexture(data, PLANTS_PER_ROW * 2, rows, RGBAIntegerFormat, UnsignedIntType);
  texture.internalFormat = 'RGBA32UI';
  texture.minFilter = texture.magFilter = NearestFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return { data, floats: new Float32Array(buffer), texture };
}

export interface PlantRecord {
  x: number;
  y: number;
  z: number;
  scale: number;
  /** Radians. */
  yaw: number;
  /** Height factor on top of the scale, 0.75..1.25. */
  stretch: number;
  /** 0..1 share of direct sun that reaches this place past hills and neighbours. */
  sun: number;
  /** 0..1 share of the sky that lights this place. */
  sky: number;
  /** Colour factors, 0..2. */
  r: number;
  g: number;
  b: number;
  /** 0..1 random. */
  phase: number;
  /** Rise of the ground per metre in x and z. */
  slopeX: number;
  slopeZ: number;
  /** Sideways shift per metre of height. */
  leanX: number;
  leanZ: number;
  /** Row of the impostor atlas, or 255. */
  variant: number;
  /** Metres of the plant that are under the ground, 0..15. */
  ground: number;
}

const byte = (v: number): number => Math.max(0, Math.min(255, Math.round(v * 255)));
const signed = (v: number): number => Math.max(-127, Math.min(127, Math.round(v * 127))) & 255;

export function writePlant(data: Uint32Array, floats: Float32Array, id: number, p: PlantRecord): void {
  const o = id * WORDS_PER_PLANT;
  floats[o] = p.x;
  floats[o + 1] = p.y;
  floats[o + 2] = p.z;
  floats[o + 3] = p.scale;
  const turn = Math.round(((p.yaw / (Math.PI * 2)) % 1) * 65536) & 0xffff;
  data[o + 4] = (turn | (byte((p.stretch - 0.75) * 2) << 16) | (byte(p.sun) << 24)) >>> 0;
  data[o + 5] = (byte(p.r / 2) | (byte(p.g / 2) << 8) | (byte(p.b / 2) << 16) | (byte(p.phase) << 24)) >>> 0;
  data[o + 6] = (signed(p.slopeX / 1.5) | (signed(p.slopeZ / 1.5) << 8) | (signed(p.leanX / 0.6) << 16) | (signed(p.leanZ / 0.6) << 24)) >>> 0;
  data[o + 7] = (byte(p.sky) | ((p.variant & 255) << 8) | (byte(p.ground / 16) << 16)) >>> 0;
}

/** Vertex side: reads the table and places, sways and shades one vertex. Needs `aPlant` per instance. */
export const PLANT_TABLE = /* glsl */ `
uniform highp usampler2D uPlants;
attribute uint aPlant;

struct Plant { vec3 at; float scale; float yaw; float stretch; float sun; float sky; vec3 tint; float phase; vec2 slope; vec2 lean; int variant; float ground; };

Plant readPlant() {
	int id = int( aPlant & ${((1 << ID_BITS) >>> 0) - 1}u );
	ivec2 cell = ivec2( ( id & ${PLANTS_PER_ROW - 1} ) * 2, id / ${PLANTS_PER_ROW} );
	uvec4 a = texelFetch( uPlants, cell, 0 );
	uvec4 b = texelFetch( uPlants, cell + ivec2( 1, 0 ), 0 );
	Plant p;
	p.at = uintBitsToFloat( a.xyz );
	p.scale = uintBitsToFloat( a.w );
	p.yaw = float( b.x & 65535u ) * 9.58738e-5;
	p.stretch = 0.75 + float( ( b.x >> 16 ) & 255u ) * 0.00196078;
	p.sun = float( b.x >> 24 ) * 0.00392157;
	p.tint = vec3( uvec3( b.y, b.y >> 8, b.y >> 16 ) & 255u ) * 0.00784314;
	p.phase = float( b.y >> 24 ) * 0.00392157;
	ivec4 s = ivec4( b.z << 24, b.z << 16, b.z << 8, b.z ) >> 24;
	p.slope = vec2( s.xy ) * 0.011811;
	p.lean = vec2( s.zw ) * 0.00472441;
	p.sky = float( b.w & 255u ) * 0.00392157;
	p.variant = int( ( b.w >> 8 ) & 255u );
	p.ground = float( ( b.w >> 16 ) & 255u ) * 0.0627451;
	return p;
}

/** Share of the open sky at a height above the foot of the plant: crowns are free, everything below them stands in their shade. */
float plantLight( Plant plant, float height ) {
	return mix( plant.sky, 1.0, smoothstep( 1.5, 10.5, height - plant.ground ) );
}

/**
 * How much of the plant shows, 0..1. The top bit tells whether it comes or goes. The new level is complete before the old
 * one starts to leave, so nothing ever shines through in between.
 */
float readFade() {
	uint f = aPlant >> ${ID_BITS};
	float t = float( f & 1023u ) / 1023.0;
	return clamp( f > 1023u ? 2.0 - 2.0 * t : 2.0 * t, 0.0, 1.0 );
}
`;

const PLANT_MOTION = /* glsl */ `
uniform vec4 uWind;
uniform vec4 uGust;
uniform vec4 uGustDir;

vec3 plantMotion( vec3 p, Plant plant, vec4 shade ) {
	float w = shade.g;
	float t = uWind.w;
	float place = dot( plant.at.xz, vec2( 0.043, 0.061 ) );
	float slow = 0.45 + 0.4 * sin( t * 0.83 + place ) + 0.25 * sin( t * 1.9 + plant.phase * 6.28 + place * 2.3 );
	float reach = w * w * plant.scale;
	p.xz += uWind.xy * ( slow * uWind.z * reach * 0.55 );
	float beat = t * ( 3.4 + 2.2 * plant.phase ) + shade.b * 40.0 + dot( p, vec3( 0.9, 1.3, 0.7 ) );
	float shake = w * uWind.z * 0.045 * ( 0.5 + slow );
	p += vec3( sin( beat ), sin( beat * 1.31 + 1.7 ) * 0.7, cos( beat * 0.87 ) ) * shake;
	#ifdef CAR_GUST
		// Air torn along by the car: a wake that opens behind it and hits both edges of the road.
		vec3 d = p - uGust.xyz;
		float ahead = dot( d.xz, uGustDir.xy );
		vec2 across = d.xz - uGustDir.xy * ahead;
		float wake = smoothstep( 3.0, - 1.5, ahead ) * smoothstep( - 26.0, - 5.0, ahead ) * exp( - dot( across, across ) * 0.028 - max( d.y - 1.0, 0.0 ) * 0.22 );
		float kick = uGust.w * wake * min( w * 1.6, 1.0 );
		p.xz += ( uGustDir.xy * 0.75 + across * 0.09 ) * kick * ( 0.75 + 0.35 * sin( t * 19.0 + shade.b * 30.0 + ahead ) );
		p.y -= kick * 0.16;
	#endif
	return p;
}
`;

const VERTEX_PARS = /* glsl */ `
${PLANT_TABLE}
${PLANT_MOTION}
attribute vec4 aShade;
uniform vec3 uSunDir;
varying vec2 vLeafUv;
varying vec3 vTint;
varying vec4 vShade;
varying float vLeafSun;
varying float vOwnShade;
flat varying float vFade;
`;

const PLACE_VERTEX = /* glsl */ `
	Plant plant = readPlant();
	float turnC = cos( plant.yaw ), turnS = sin( plant.yaw );
	mat3 turn = mat3( turnC, 0.0, - turnS, 0.0, 1.0, 0.0, turnS, 0.0, turnC );
`;

const LOCAL_TO_WORLD = /* glsl */ `
	vec3 transformed = turn * ( position * vec3( 1.0, plant.stretch, 1.0 ) * plant.scale );
	transformed.xz += plant.lean * transformed.y;
	transformed.y += dot( transformed.xz, plant.slope );
	transformed = plantMotion( transformed + plant.at, plant, aShade );
`;

/** Leaves high up in the light are younger and yellower, those inside stay dark and cool. `shade` is the vertex colour. */
export const LEAF_AGE = /* glsl */ `
vec3 leafAge( vec4 shade ) {
	return mix( vec3( 0.7, 0.9, 1.3 ), vec3( 0.93, 1.05, 1.26 ), shade.a ) * ( 0.84 + 0.34 * shade.b );
}
`;

/** Colour of the light that passes through a leaf of this colour. */
export const LEAF_GLOW = 'sqrt( diffuseColor.rgb ) * diffuseColor.rgb * vec3( 2.8, 3.5, 1.7 )';

/** Snow on what has just been worked out. `normal` is in the space of the camera. */
export const leafCover = (normal: string): string => /* glsl */ `
	#ifdef SNOW
	#define SNOW_OWN
	{
		float lies = leafSnow( cameraPosition + vAirRay, transformDirectionByInverseViewMatrix( ${normal}, viewMatrix ).y, leafOcclusion );
		diffuseColor.rgb = mix( diffuseColor.rgb, SNOW_WHITE * ( 0.86 + 0.14 * leafOcclusion ), lies );
		roughnessFactor = mix( roughnessFactor, 0.9, lies );
		leafThrough *= 1.0 - lies;
	}
	#endif
`;

/** What the leaf lighting below reads; set by the texture stage of each material. */
export const LEAF_PARS = /* glsl */ `
float leafOcclusion;
float leafSunlight;
/** Sunlight that is left where no shadow map reaches. */
float leafOwnShade;
vec3 leafThrough;

/** Evenly spread grain that softens level changes. */
float foliageGrain( vec2 p ) {
	return fract( 52.9829189 * fract( dot( floor( p ), vec2( 0.06711056, 0.00583715 ) ) ) );
}
`;

const FRAGMENT_PARS = /* glsl */ `
uniform sampler2D uAlbedo;
uniform sampler2D uSurface;
varying vec2 vLeafUv;
varying vec3 vTint;
varying vec4 vShade;
varying float vLeafSun;
varying float vOwnShade;
flat varying float vFade;
${LEAF_AGE}
${LEAF_PARS}
`;

const ALPHA = /* glsl */ `
	vec2 texelX = dFdx( vLeafUv ) * vec2( textureSize( uAlbedo, 0 ) );
	vec2 texelY = dFdy( vLeafUv ) * vec2( textureSize( uAlbedo, 0 ) );
	float leafMip = 0.25 * log2( max( dot( texelX, texelX ) * dot( texelY, texelY ), 1e-8 ) );
	vec4 leaf = texture2D( uAlbedo, vLeafUv );
	vec3 faceNormal = cross( dFdx( - vViewPosition ), dFdy( - vViewPosition ) );
	faceNormal *= inversesqrt( max( dot( faceNormal, faceNormal ), 1e-20 ) );
	bool isWood = vShade.b > 0.95;
	float cover = leaf.a * ( 1.0 + 0.09 * clamp( leafMip - 3.5, 0.0, 4.0 ) );
	// Cards seen from the side would show as lines.
	if ( ! isWood ) cover *= smoothstep( 0.03, 0.22, abs( dot( faceNormal, normalize( vViewPosition ) ) ) );
	#ifdef ALPHA_TO_COVERAGE
		cover = clamp( ( cover - 0.5 ) / max( fwidth( cover ), 0.04 ) + 0.5, 0.0, 1.0 );
		if ( vFade < 1.0 ) cover *= clamp( vFade + ( foliageGrain( gl_FragCoord.xy ) - 0.5 ) * 0.25, 0.0, 1.0 );
		if ( cover < 0.04 ) discard;
		diffuseColor.a = cover;
	#else
		if ( cover < 0.5 || foliageGrain( gl_FragCoord.xy ) >= vFade + 0.001 ) discard;
	#endif
	diffuseColor.rgb = leaf.rgb * ( isWood ? mix( vec3( 1.0 ), vTint, 0.3 ) : vTint * leafAge( vShade ) );
`;

const NORMAL = /* glsl */ `
	vec4 surface = texture2D( uSurface, vLeafUv );
	vec3 q0 = dFdx( - vViewPosition ), q1 = dFdy( - vViewPosition );
	vec2 st0 = dFdx( vLeafUv ), st1 = dFdy( vLeafUv );
	vec3 q1perp = cross( q1, faceNormal ), q0perp = cross( faceNormal, q0 );
	vec3 tangent = q1perp * st0.x + q0perp * st1.x;
	vec3 upward = - ( q1perp * st0.y + q0perp * st1.y );
	float frame = inversesqrt( max( max( dot( tangent, tangent ), dot( upward, upward ) ), 1e-20 ) );
	vec2 relief = surface.xy * 2.0 - 1.0;
	float detail = 1.0 - smoothstep( 3.0, 6.0, leafMip );
	vec3 normal = normalize( normalize( vNormal ) + ( tangent * relief.x + upward * relief.y ) * frame * ( isWood ? 1.0 : 0.85 ) * detail );
	vec3 nonPerturbedNormal = normal;
	float roughnessFactor = clamp( mix( 0.72, surface.b, 0.35 + 0.65 * detail ) * roughness, 0.2, 1.0 );
	float metalnessFactor = 0.0;
	leafOcclusion = vShade.r;
	leafSunlight = vLeafSun * ( isWood ? 1.0 : ( 0.2 + 0.8 * smoothstep( 0.05, 0.6, vShade.r ) ) * smoothstep( 0.0, 0.12, vShade.r ) );
	leafOwnShade = vOwnShade;
	float thin = isWood ? 0.0 : clamp( ( surface.a - 0.35 ) * 1.5385, 0.0, 1.0 );
	leafThrough = ${LEAF_GLOW} * thin;
${leafCover('normal')}`;

/** Light on leaves, used by the plants and by their distant pictures. */
export const LEAF_LIGHTING = /* glsl */ `
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
	/** One filtered tap: foliage covers many layers and hides the difference. */
	float foliageShadow( sampler2DShadow map, vec2 size, float intensity, float bias, float radius, vec4 coord ) {
		vec3 c = coord.xyz / coord.w;
		vec2 rim = abs( c.xy * 2.0 - 1.0 );
		float fade = 1.0 - smoothstep( 0.78, 0.98, max( rim.x, rim.y ) );
		if ( fade <= 0.0 || c.z > 1.0 || c.z < 0.0 ) return leafOwnShade;
		#ifdef USE_REVERSED_DEPTH_BUFFER
			c.z -= bias;
		#else
			c.z += bias;
		#endif
		return mix( leafOwnShade, mix( 1.0, texture( map, c ), intensity ), fade );
	}
	#define getShadow foliageShadow
#endif

/** Sun on leaves: soft wrap on the lit side, warm glow through the blade when looking towards the light, wet gloss. */
void RE_Direct_Leaf( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
	vec3 light = directLight.color * leafSunlight;
	float ndl = dot( geometryNormal, directLight.direction );
	float front = clamp( ( ndl + 0.3 ) / 1.3, 0.0, 1.0 );
	front *= 0.35 + 0.65 * front;
	float towards = clamp( - dot( geometryViewDir, directLight.direction ), 0.0, 1.0 );
	float through = clamp( ( 0.45 - ndl ) / 1.45, 0.0, 1.0 ) * 0.4 + 1.1 * towards * towards * towards * ( 0.35 + 0.65 * clamp( 0.6 - ndl, 0.0, 1.0 ) );
	reflectedLight.directDiffuse += light * RECIPROCAL_PI * ( front * material.diffuseColor + through * leafThrough );
	vec3 h = normalize( directLight.direction + geometryViewDir );
	float a = material.roughness * material.roughness;
	float nh = clamp( dot( geometryNormal, h ), 0.0, 1.0 );
	float q = nh * nh * ( a * a - 1.0 ) + 1.0;
	float vh = 1.0 - clamp( dot( geometryViewDir, h ), 0.0, 1.0 );
	float fresnel = 0.04 + 0.96 * vh * vh * vh * vh * vh;
	float shape = a * a * RECIPROCAL_PI / ( q * q ) * 0.25 / max( 0.25, mix( 1.0, clamp( dot( geometryNormal, geometryViewDir ), 0.0, 1.0 ), 0.7 ) );
	reflectedLight.directSpecular += light * ( min( shape, 6.0 ) * fresnel * clamp( ndl * 1.5, 0.0, 1.0 ) );
}

void RE_IndirectDiffuse_Leaf( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
	reflectedLight.indirectDiffuse += irradiance * RECIPROCAL_PI * ( material.diffuseColor + leafThrough * 0.3 ) * leafOcclusion;
}

void RE_IndirectSpecular_Leaf( const in vec3 radiance, const in vec3 clearcoatRadiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
	// Bent normals often look away from the camera; that must not count as a grazing view.
	float edge = 1.0 - clamp( dot( geometryNormal, geometryViewDir ), 0.35, 1.0 );
	edge *= edge;
	float gloss = 1.0 - material.roughness;
	reflectedLight.indirectSpecular += radiance * ( 0.035 + 0.4 * edge * edge * gloss ) * leafOcclusion * leafOcclusion;
}
#undef RE_Direct
#undef RE_IndirectDiffuse
#undef RE_IndirectSpecular
#define RE_Direct RE_Direct_Leaf
#define RE_IndirectDiffuse RE_IndirectDiffuse_Leaf
#define RE_IndirectSpecular RE_IndirectSpecular_Leaf
`;

/** Replaces a piece of a three.js shader and complains when it is not there any more. */
export const swap = (source: string, find: string, by: string): string => {
  if (!source.includes(find)) throw new Error(`foliage: three.js no longer contains "${find.slice(0, 60)}"`);
  return source.replace(find, () => by);
};

export interface FoliageOptions {
  albedo: Texture;
  surface: Texture;
  /** Multisampled target: edges are resolved by coverage instead of being cut. */
  smoothEdges: boolean;
  /** Leaves near the road move when a car passes. */
  gust: boolean;
}

/** Leaves, bark and vines of one atlas. All plants of the atlas share this material. */
export function createFoliageMaterial(uniforms: FoliageUniforms, options: FoliageOptions): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ side: DoubleSide, roughness: 0.88, metalness: 0 });
  material.name = 'foliage';
  material.alphaToCoverage = options.smoothEdges;
  material.defines = { ...material.defines, LAND_BY_VERTEX: '', ...(options.gust ? { CAR_GUST: '' } : null) };
  const own = { ...uniforms, uAlbedo: { value: options.albedo }, uSurface: { value: options.surface } };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, own);
    let v = shader.vertexShader;
    v = swap(v, '#include <common>', `#include <common>\n${VERTEX_PARS}`);
    v = swap(v, '#include <beginnormal_vertex>', `${PLACE_VERTEX}\n\tvec3 objectNormal = turn * normal;`);
    v = swap(v, '#include <begin_vertex>', `${LOCAL_TO_WORLD}
	vLeafUv = uv;
	vTint = plant.tint;
	float open = plantLight( plant, transformed.y - plant.at.y );
	vShade = vec4( aShade.r * open, aShade.gba );
	vLeafSun = plant.sun;
	// Without a shadow map: leaves on the far side of the crown and everything below the canopy are in shade.
	vOwnShade = ( 0.25 + 0.75 * open ) * mix( smoothstep( - 0.35, 0.45, dot( objectNormal, uSunDir ) ), 1.0, 0.2 * aShade.a );
	vFade = readFade();`);
    v = swap(v, '#include <worldpos_vertex>', `#include <worldpos_vertex>
	#ifdef USE_SHADOWMAP
		// Look for shadow a little towards the sun: the cheap casters do not match the leaves exactly.
		worldPosition.xyz += uSunDir * 0.35;
	#endif`);
    shader.vertexShader = v;
    let f = shader.fragmentShader;
    f = swap(f, '#include <common>', `#include <common>\n${FRAGMENT_PARS}`);
    f = swap(f, '#include <map_fragment>', ALPHA);
    f = swap(f, '#include <roughnessmap_fragment>', '');
    f = swap(f, '#include <metalnessmap_fragment>', '');
    f = swap(f, '#include <normal_fragment_begin>', NORMAL);
    f = swap(f, '#include <normal_fragment_maps>', '');
    f = swap(f, '#include <shadowmap_pars_fragment>', `#include <shadowmap_pars_fragment>\n${LEAF_LIGHTING}`);
    shader.fragmentShader = f;
  };
  material.customProgramCacheKey = () => `foliage${options.gust ? 1 : 0}${options.smoothEdges ? 1 : 0}`;
  return material;
}

/** The same plants as seen by the sun: only the outline counts. */
export function createFoliageShadowMaterial(uniforms: FoliageUniforms, albedo: Texture): MeshDepthMaterial {
  const material = new MeshDepthMaterial({ side: DoubleSide });
  material.name = 'foliage-shadow';
  const own = { ...uniforms, uAlbedo: { value: albedo } };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, own);
    let v = shader.vertexShader;
    v = swap(v, '#include <common>', `#include <common>\n${PLANT_TABLE}\n${PLANT_MOTION}\nattribute vec4 aShade;\nvarying vec2 vLeafUv;`);
    v = swap(v, '#include <begin_vertex>', `${PLACE_VERTEX}${LOCAL_TO_WORLD}\n\tvLeafUv = uv;`);
    shader.vertexShader = v;
    let f = shader.fragmentShader;
    f = swap(f, '#include <common>', '#include <common>\nuniform sampler2D uAlbedo;\nvarying vec2 vLeafUv;');
    f = swap(f, '#include <map_fragment>', 'if ( texture2D( uAlbedo, vLeafUv ).a < 0.42 ) discard;');
    shader.fragmentShader = f;
  };
  material.customProgramCacheKey = () => 'foliage-shadow';
  return material;
}
