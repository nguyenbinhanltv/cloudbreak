import {
  DataTexture, DoubleSide, LinearFilter, LinearMipmapLinearFilter, MeshDepthMaterial, MeshStandardMaterial, NearestFilter, NoColorSpace, RGBAFormat, SRGBColorSpace, ShaderChunk, UnsignedByteType, Vector4,
  type IUniform, type Texture,
} from 'three';
import type { LandSnippets } from '../../world/plans/terrain';
import { CROP_GUST, createCropWind } from './cropWind';
import { CROP_HEIGHT, LEAN, UP_UNIT, type TerraceMap } from './terraceData';

/**
 * How the terraces are drawn. Close to the road they are meshes with two materials, one for bunds and faces and one for the crop.
 * Everything further away stays the smooth land, and its shader works out for every pixel which step the line of sight would
 * really meet: the crop on a level, the green bund and face below it, or the shade that the step above throws.
 * Colours come from the same functions, so the two ways to draw a field agree.
 */

/** One wind for the plants, the crop skin and the drawn fields. */
export const cropWind = createCropWind();
// Until somebody plants the near fields their skin stands as high as everywhere.
cropWind.uCropRise.value.set(1, 30, 62, 1);

const blank = (): DataTexture => {
  const t = new DataTexture(new Uint8Array(4), 1, 1);
  t.needsUpdate = true;
  return t;
};

/** Values shared by all shaders that know the terraces. */
export const terraceUniforms: Record<string, IUniform> = {
  uTerraceA: { value: blank() },
  uTerraceB: { value: blank() },
  uTerraceMean: { value: blank() },
  /** North-west corner, samples per metre, 1 when there are terraces. */
  uTerraceFrame: { value: new Vector4(0, 0, 0.5, 0) },
  uCropWind: cropWind.uCropWind,
  /** Metres from the camera at which the shadow map ends. */
  uTerraceShadow: { value: 120 },
};

/** Colours of the crop from above by state, linear: ripe, half ripe, green, stubble. */
const CROP = [[0.61, 0.415, 0.068], [0.44, 0.38, 0.066], [0.2, 0.3, 0.052], [0.47, 0.375, 0.215]] as const;

/** Puts the maps on the graphics card. `modelled` tells which fields exist as meshes. */
export function shareMaps(map: TerraceMap, modelled: (field: number) => boolean): void {
  const { nx, nz, field } = map;
  const a = new Uint8Array(nx * nz * 4);
  const b = new Uint8Array(nx * nz * 4);
  const solid = Uint8Array.from({ length: map.count + 1 }, (_, i) => (modelled(i) ? 8 : 0));
  for (let k = 0, q = 0; k < nx * nz; k++, q += 4) {
    a[q] = map.level[k] & 255;
    a[q + 1] = map.level[k] >> 8;
    a[q + 2] = map.pinch[k];
    a[q + 3] = map.room[k];
    const f = field[k];
    if (!f) continue;
    b[q] = (map.state[f] << 6) | ((map.index[f] & 3) << 4) | solid[f] | 1;
    b[q + 1] = map.shade[f];
    b[q + 2] = Math.min(255, map.step[f] * 100);
    b[q + 3] = map.bund[k] * 17;
  }
  const texture = (data: Uint8Array): DataTexture => {
    const t = new DataTexture(data as Uint8Array<ArrayBuffer>, nx, nz, RGBAFormat, UnsignedByteType);
    t.minFilter = t.magFilter = NearestFilter;
    t.colorSpace = NoColorSpace;
    t.generateMipmaps = false;
    t.needsUpdate = true;
    return t;
  };
  // Mean colour of the crop in squares of 8 m, for fields smaller than a pixel.
  const [w, h] = [nx >> 2, nz >> 2];
  const mean = new Uint8Array(w * h * 4);
  const srgb = (v: number): number => 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const c = [0, 0, 0];
      let n = 0;
      for (let v = 0; v < 4; v++) {
        for (let u = 0; u < 4; u++) {
          const f = field[(j * 4 + v) * nx + i * 4 + u];
          if (!f) continue;
          n++;
          const tone = 0.9 + (map.shade[f] / 255) * 0.2;
          for (let k = 0; k < 3; k++) c[k] += CROP[map.state[f]][k] * tone;
        }
      }
      const q = (j * w + i) * 4;
      for (let k = 0; k < 3; k++) mean[q + k] = srgb(n ? c[k] / n : CROP[0][k]);
      mean[q + 3] = 255;
    }
  }
  const m = new DataTexture(mean, w, h, RGBAFormat, UnsignedByteType);
  m.colorSpace = SRGBColorSpace;
  m.minFilter = LinearMipmapLinearFilter;
  m.magFilter = LinearFilter;
  m.generateMipmaps = true;
  m.needsUpdate = true;
  releaseMaps();
  terraceUniforms.uTerraceA.value = texture(a);
  terraceUniforms.uTerraceB.value = texture(b);
  terraceUniforms.uTerraceMean.value = m;
  (terraceUniforms.uTerraceFrame.value as Vector4).set(map.x0, map.z0, 1 / map.cell, 1);
}

/** Leaves the shaders without terraces. */
export function releaseMaps(): void {
  for (const key of ['uTerraceA', 'uTerraceB', 'uTerraceMean']) {
    (terraceUniforms[key].value as Texture).dispose();
    terraceUniforms[key].value = blank();
  }
  (terraceUniforms.uTerraceFrame.value as Vector4).set(0, 0, 0.5, 0);
}

const v3 = (c: readonly number[]): string => `vec3( ${c.map((v) => v.toFixed(4)).join(', ')} )`;

/** Colours that meshes and drawn steps share. */
const TONES = /* glsl */ `
/** Rice from above. "shade" is the field's own, "spot" a slow noise, both 0..1. */
vec3 terraceCrop( float state, float shade, float spot ) {
	vec3 c = state < 0.5 ? ${v3(CROP[0])} : state < 1.5 ? ${v3(CROP[1])} : state < 2.5 ? ${v3(CROP[2])} : ${v3(CROP[3])};
	// Half ripe fields turn from their drier side, patch by patch; in ripe ones some green is left.
	float turn = smoothstep( 0.35, 0.68, spot );
	if ( state > 0.5 && state < 1.5 ) c = mix( ${v3([0.3, 0.33, 0.05])}, ${v3([0.6, 0.39, 0.055])}, turn );
	else if ( state < 0.5 ) {
		// No two families sow on the same day: one field is still a little green, the next one pale as straw.
		float day = fract( shade * 7.3 );
		c *= mix( vec3( 0.8, 1.0, 0.92 ), vec3( 1.06, 1.06, 1.45 ), smoothstep( 0.08, 0.95, day ) );
		c = mix( c * vec3( 0.86, 0.98, 0.95 ), c * vec3( 1.05, 1.0, 0.96 ), turn );
	}
	c *= 0.8 + 0.36 * shade;
	return c * ( 0.88 + 0.24 * spot );
}
/** Grass of bunds and faces; "dry" 0..1. */
vec3 terraceGrass( float dry ) {
	return mix( ${v3([0.054, 0.118, 0.017])}, ${v3([0.135, 0.165, 0.034])}, dry );
}
/** Water that was left standing on some of the harvested fields, 0..1. "a", "b": two slow noises. */
float terracePool( float state, float shade, float a, float b ) {
	return state > 2.5 && shade > 0.74 ? smoothstep( 0.4, 0.52, a * 0.55 + b * 0.45 + 0.6 * ( shade - 0.84 ) ) : 0.0;
}
const vec3 TERRACE_EARTH = ${v3([0.15, 0.094, 0.05])};
`;

const LOOKUP = /* glsl */ `
uniform sampler2D uTerraceA;
uniform sampler2D uTerraceB;
uniform sampler2D uTerraceMean;
uniform vec4 uTerraceFrame;

/** x: level in steps, y: pinch, z: metres to the edge of the terraced ground. "grad": steps per metre. */
vec3 terraceAt( vec2 p, out vec2 grad ) {
	vec2 q = ( p - uTerraceFrame.xy ) * uTerraceFrame.z;
	ivec2 i = ivec2( floor( q ) );
	vec2 f = q - vec2( i );
	grad = vec2( 0.0 );
	ivec2 size = textureSize( uTerraceA, 0 );
	if ( i.x < 0 || i.y < 0 || i.x > size.x - 2 || i.y > size.y - 2 ) return vec3( 0.0, 0.5, - 8.0 );
	vec4 a = texelFetch( uTerraceA, i, 0 ) * 255.0;
	vec4 b = texelFetch( uTerraceA, i + ivec2( 1, 0 ), 0 ) * 255.0;
	vec4 c = texelFetch( uTerraceA, i + ivec2( 0, 1 ), 0 ) * 255.0;
	vec4 d = texelFetch( uTerraceA, i + ivec2( 1, 1 ), 0 ) * 255.0;
	vec4 l = ( vec4( a.r, b.r, c.r, d.r ) + 256.0 * vec4( a.g, b.g, c.g, d.g ) ) / 512.0;
	grad = vec2( mix( l.y - l.x, l.w - l.z, f.y ), mix( l.z - l.x, l.w - l.y, f.x ) ) * uTerraceFrame.z;
	vec2 rest = mix( mix( a.ba, b.ba, f.x ), mix( c.ba, d.ba, f.x ), f.y );
	return vec3( mix( mix( l.x, l.y, f.x ), mix( l.z, l.w, f.x ), f.y ), rest.x / 255.0, ( rest.y - 128.0 ) / 16.0 );
}

/** Number of the level a place lies on (x), and where in steps that level begins and ends (y, z). */
vec3 terraceStep( vec3 t ) {
	float pair = floor( t.x * 0.5 ) * 2.0;
	float middle = pair + 2.0 * t.y;
	return t.x < middle ? vec3( pair, pair, middle ) : vec3( pair + 1.0, middle, pair + 2.0 );
}

/** The field with this level number at a place: state, shade, height of a step, metres to the next cross bund. "solid": it is a mesh. */
vec4 terraceField( vec2 p, float number, out float solid ) {
	vec2 q = ( p - uTerraceFrame.xy ) * uTerraceFrame.z;
	ivec2 i = ivec2( floor( q ) );
	vec2 f = q - vec2( i );
	float parity = mod( number, 4.0 );
	vec4 best = vec4( 0.0 );
	float weight = - 1.0;
	float bund = 0.0;
	for ( int k = 0; k < 4; k ++ ) {
		ivec2 o = ivec2( k & 1, k >> 1 );
		vec4 v = texelFetch( uTerraceB, i + o, 0 ) * 255.0;
		vec2 g = mix( 1.0 - f, f, vec2( o ) );
		float w = g.x * g.y;
		bund += w * v.a;
		float bits = v.r + 0.5;
		if ( v.r < 0.5 ) continue;
		if ( abs( mod( floor( bits / 16.0 ), 4.0 ) - parity ) < 0.5 ) w += 2.0;
		if ( w > weight ) { weight = w; best = v; }
	}
	solid = mod( floor( ( best.r + 0.5 ) / 8.0 ), 2.0 );
	return vec4( floor( ( best.r + 0.5 ) / 64.0 ), best.g / 255.0, best.b / 100.0, bund / 17.0 * 0.35 );
}

/** Share of a pixel of width "w" that the band from "a" to "b" fills; the pattern repeats every 1.0. */
float terraceBand( float x, float a, float b, float w ) {
	w = max( w, 1e-4 );
	vec2 e = vec2( x + 0.5 * w, x - 0.5 * w );
	vec2 s = floor( e ) * ( b - a ) + clamp( e - floor( e ) - a, 0.0, b - a );
	return clamp( ( s.x - s.y ) / w, 0.0, 1.0 );
}
`;

const STEPS = /* glsl */ `
if ( uTerraceFrame.w > 0.5 ) {
	vec2 grad;
	vec3 here = terraceAt( P.xz, grad );
	if ( here.z > 0.0 ) {
		float solid;
		vec4 field = terraceField( P.xz, terraceStep( here ).x, solid );
		if ( solid > 0.5 ) discard;
		float slope = max( length( grad ), 0.004 );
		vec2 up = grad / slope;
		float H = max( field.z, 0.5 );
		float m = slope * H;
		float top = ${((CROP_HEIGHT[0] + CROP_HEIGHT[1]) / 2 - 0.06).toFixed(3)};
		// The line of sight, up to the plane through the outer edges of all crops.
		vec3 ray = - toEye;
		float ea = dot( ray.xz, up );
		float den = max( m * ea - ray.y, 0.02 );
		float back = min( ( 0.5 * H + top ) / den, 16.0 );
		vec2 Q = P.xz - ray.xz * back;
		vec2 grad2;
		vec3 there = terraceAt( Q, grad2 );
		if ( there.z < 0.2 ) { there = here; grad2 = grad; Q = P.xz; }
		float slope2 = max( length( grad2 ), 0.004 );
		vec3 level = terraceStep( there );
		float span = max( level.z - level.y, 0.05 );
		float W = span / slope2;
		float x = clamp( ( level.z - there.x ) / span, 0.0, 1.0 );
		// Width of a pixel in such steps.
		float pixel = ( abs( dot( grad, Px.xz ) ) + abs( dot( grad, Py.xz ) ) ) / span;
		float fine = 1.0 - smoothstep( 0.6, 1.5, pixel );
		// Riser: from the outer edge of the crop above down to the crop below. Its upper part are stalks and ears, the rest is the bund.
		float wall = ea > 0.0 ? clamp( m * ea / den, 0.0, 1.0 ) : 0.0;
		float skirt = ea > 0.0 ? min( wall, ${(0.6).toFixed(2)} * ea / ( den * W ) ) : 0.0;
		float green = terraceBand( x, skirt, wall, pixel );
		float stalks = terraceBand( x, 0.0, skirt, pixel );
		bool riser = x < wall;
		// Where the line ends: on the riser, or on the level at some distance from its outer edge.
		float go = riser ? x * W / max( ea, 0.02 ) : m * ( 1.0 - x ) * W / max( - ray.y, 0.02 );
		vec2 R = Q + ray.xz * min( go, 40.0 ) + ( riser ? up * 0.9 : vec2( 0.0 ) );
		float outer = clamp( ( 1.0 - x ) * W + ea * min( go, 40.0 ), 0.0, W );
		vec4 crop = terraceField( R, level.x + ( riser ? 1.0 : 0.0 ), solid );
		float spot = clamp( ( mottle + texture( uGroundColor, vec3( P.xz / 19.0, 1.0 ) ).a ) * 0.8 - 0.3, 0.0, 1.0 );
		vec3 rice = terraceCrop( crop.x, crop.y, spot );
		rice = mix( texture( uTerraceMean, ( P.xz - uTerraceFrame.xy ) * uTerraceFrame.z / vec2( textureSize( uTerraceA, 0 ) ) ).rgb, rice, fine );
		float gust = crop.x > 2.5 ? 0.0 : cropGust( R );
		float pool = terracePool( crop.x, crop.y, texture( uGroundColor, vec3( R / 11.0, 3.0 ) ).a, spot ) * fine;
		rice = mix( rice, vec3( 0.045, 0.036, 0.02 ), 0.86 * pool );
		rice *= 1.0 + 0.3 * ( gust - 0.18 );
		// Looking down onto a field one sees its bund behind the last plants, and between two fields of one level another.
		float down = ea < 0.0 ? clamp( 0.6 - 0.22 * ( - ea ) / max( - ray.y, 0.02 ), 0.14, 0.6 ) : 0.0;
		float rim = down > 0.0 ? terraceBand( outer / W, 0.0, min( down / W, 1.0 ), pixel ) : 0.0;
		float across = length( Px.xz ) + length( Py.xz );
		float dyke = riser ? 0.0 : ( 1.0 - smoothstep( 0.3, 0.3 + max( 0.35, across * 0.6 ), crop.w ) ) * min( 1.0, 0.8 / max( across, 0.01 ) ) * fine;
		green = clamp( green + max( rim, dyke ), 0.0, 1.0 );
		float tops = max( 0.0, 1.0 - green - stalks );
		vec3 grassy = terraceGrass( clamp( spot * 1.3 - 0.2, 0.0, 1.0 ) );
		grassy = mix( grassy, TERRACE_EARTH, 0.22 * smoothstep( 0.55, 0.75, 1.0 - spot ) );
		// The step above throws its shade onto the level when the sun stands behind it.
		float sunUp = dot( uLandSun.xz, up );
		float shadeTo = sunUp > 0.0 ? min( H * sunUp / max( uLandSun.y, 0.03 ), W ) / W : 0.0;
		float lit = mix( 1.0 - shadeTo, 1.0 - smoothstep( 1.0 - shadeTo - 0.04, 1.0 - shadeTo + 0.04, outer / W ), fine );
		// Close to the foot of the next step less of the sky is seen, and the stalks stand in their own shade.
		float deep = mix( 0.12, 0.5 * ( 1.0 - smoothstep( 0.0, min( 1.6 * H / W, 1.0 ), 1.0 - outer / W ) ), fine );
		vec3 flank = normalize( vec3( - up.x, 0.32, - up.y ) );
		float edge = smoothstep( 0.0, max( 0.5, across ), here.z );
		vec3 painted = rice * tops + rice * vec3( 0.92, 0.95, 0.84 ) * stalks + grassy * green;
		vec3 facing = normalize( vec3( 0.3 * uLandSun.x, 1.0, 0.3 * uLandSun.z ) * ( tops + 0.5 * max( rim, dyke ) ) + flank * ( stalks + green ) );
		vec2 rough2 = ( vec2( textureLod( uGroundRelief, vec3( P.xz / 7.0, 1.0 ), log2( max( across * 146.0, 1.0 ) ) ).xy ) * 2.0 - 1.0 ) * 0.35;
		facing = normalize( facing + vec3( rough2.x, 0.0, - rough2.y ) * ( 0.4 + 0.6 * tops ) * ( 1.0 - pool ) );
		color = mix( color, painted, edge );
		N = normalize( mix( N, facing, edge ) );
		bump *= 1.0 - edge;
		rough = mix( rough, mix( 0.86, 0.36, pool * tops ), edge );
		shine = mix( shine, mix( 0.35, 0.7, pool * tops ), edge );
		open = mix( open, 1.0 - 0.34 * green - 0.45 * stalks - deep * tops, edge );
		nearOpen = mix( nearOpen, 1.0, edge );
		farSun = mix( farSun, 1.0, edge );
		landSun *= mix( 1.0, mix( 1.0, lit, tops ), edge );
		landThrough = mix( landThrough, ( rice * ( tops * 0.5 + stalks * 1.1 ) + grassy * green * 0.5 ) * vec3( 1.0, 0.9, 0.55 ), edge );
	}
}
`;

/** For `terrain.ts`: draws the steps on the land after the place's own snippets. */
export function terraceShader(own: Omit<LandSnippets, 'uniforms'> = {}): LandSnippets {
  return {
    declarations: `${own.declarations ?? ''}\n${CROP_GUST}\n${TONES}\n${LOOKUP}`,
    cover: own.cover,
    surface: `${own.surface ?? ''}\n${STEPS}`,
    uniforms: async () => terraceUniforms,
  };
}

/** What the materials of the meshes take from the land: its textures, and which hill shades which place. */
export type LandUniforms = Record<string, IUniform>;

const LAND = /* glsl */ `
uniform sampler2DArray uLandCover;
uniform sampler2DArray uGroundColor;
uniform sampler2DArray uGroundRelief;
uniform vec4 uLevels[ 3 ];
uniform vec4 uTexel;
/** Light of the sky (x) and of the sun (y) that the hills let through. */
vec2 terraceLight( vec3 p ) {
	return texture( uLandCover, vec3( ( p.xz - uLevels[ 0 ].xy ) * uLevels[ 0 ].zw + uTexel.zw, 0.0 ) ).xy;
}
`;

/** Code common to both materials: light from the maps of the land, and light that comes through leaves. */
function dress(material: MeshStandardMaterial, land: LandUniforms, more: Record<string, IUniform>, vertex: { head: string; body: string }, fragment: { head: string; body: string }): void {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, terraceUniforms, cropWind, more);
    for (const key of ['uLandCover', 'uGroundColor', 'uGroundRelief', 'uLevels', 'uTexel', 'uLandSun']) shader.uniforms[key] = land[key];
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vSpot;\nvarying vec3 vUp;\nvarying float vRun;\nvarying vec4 vData;\nattribute vec4 aData;\nattribute float aRun;\n${vertex.head}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvSpot = transformed;\nvUp = normal;\nvRun = aRun;\nvData = aData;\n${vertex.body}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vSpot;
varying vec3 vUp;
varying float vRun;
varying vec4 vData;
vec3 leafNormal;
vec3 leafThrough;
float leafRough;
float leafOpen;
float leafSun;
/** 1 where water stands. */
float leafPool;
${LAND}\n${TONES}\n${fragment.head}`)
      .replace('#include <map_fragment>', `{
	vec3 P = vSpot;
	vec3 N = normalize( vUp );
	vec2 light = terraceLight( P );
	leafThrough = vec3( 0.0 );
	leafRough = 0.88;
	leafOpen = light.x;
	leafSun = light.y;
	leafPool = 0.0;
	vec3 color;
	${fragment.body}
	diffuseColor.rgb = color;
}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = leafRough;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize( ( viewMatrix * vec4( leafNormal, 0.0 ) ).xyz );')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n\tmaterial.specularColor *= mix( 0.4, 1.0, leafPool );\n\tmaterial.specularColorBlended *= mix( 0.4, 1.0, leafPool );\n\tmaterial.specularF90 = mix( 0.35, 1.0, leafPool );')
      .replace('#include <lights_fragment_begin>', ShaderChunk.lights_fragment_begin.replace(
        'getDirectionalLightInfo( directionalLight, directLight );',
        'getDirectionalLightInfo( directionalLight, directLight );\n\t\tdirectLight.color *= leafSun;',
      ))
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
	#if NUM_DIR_LIGHTS > 0
	{
		float lit = dot( geometryNormal, directLight.direction );
		float wrap = max( ( lit + 0.5 ) / 1.5, 0.0 ) - max( lit, 0.0 );
		float glow = pow( max( dot( - geometryViewDir, directLight.direction ), 0.0 ), 3.0 );
		reflectedLight.directDiffuse += directLight.color * leafThrough * RECIPROCAL_PI * ( 0.4 * wrap + 1.5 * glow * ( 0.35 + wrap ) );
	}
	#endif`)
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= computeMultiBounceOcclusion( leafOpen, material.diffuseContribution );\n\treflectedLight.indirectSpecular *= leafOpen * leafOpen;');
  };
}

/** Bunds and faces: grass over red earth. */
export function createBankMaterial(land: LandUniforms): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
  material.name = 'terrace banks';
  material.defines = { ...material.defines, OWN_SKY: '' };
  dress(material, land, {}, { head: '', body: '' }, {
    head: 'uniform vec4 uCropWind;\nuniform vec3 uLandSun;',
    body: /* glsl */ `
	float steep = 1.0 - smoothstep( 0.45, 0.8, N.y );
	vec2 flat1 = P.xz / 2.6;
	vec2 side = vec2( vRun, P.y * 1.05 ) / 2.6;
	vec4 grass = mix( texture( uGroundColor, vec3( flat1, 1.0 ) ), texture( uGroundColor, vec3( side, 1.0 ) ), steep );
	vec4 relief = mix( texture( uGroundRelief, vec3( flat1, 1.0 ) ), texture( uGroundRelief, vec3( side, 1.0 ) ), steep );
	vec3 mean = textureLod( uGroundColor, vec3( 0.5, 0.5, 1.0 ), 12.0 ).rgb;
	float big = texture( uGroundColor, vec3( P.xz / 31.0, 1.0 ) ).a;
	float mid = texture( uGroundColor, vec3( vec2( vRun, P.y * 1.4 ) / 9.0, 1.0 ) ).a;
	vec3 leaf = terraceGrass( clamp( big * 1.6 - 0.35 + ( mid - 0.5 ) * 0.6, 0.0, 1.0 ) ) * mix( vec3( 1.0 ), grass.rgb / mean, 0.75 ) * ( 0.55 + 0.9 * grass.a );
	// Clumps that hang over each other: bright and dry at their crowns, dark where the next one begins.
	float clump = texture( uGroundColor, vec3( vRun / 5.3, P.y / 2.9 + mid * 0.2, 1.0 ) ).a * 0.55 + texture( uGroundColor, vec3( vRun / 1.9, P.y / 1.3, 1.0 ) ).a * 0.45;
	leaf *= mix( 1.0, 0.55 + 0.95 * smoothstep( 0.3, 0.68, clump ), steep );
	leaf = mix( leaf, ${v3([0.25, 0.235, 0.075])} * ( 0.5 + 1.0 * grass.a ), steep * 0.55 * smoothstep( 0.52, 0.74, clump + 0.35 * ( big - 0.5 ) ) );
	// Faces turned from the sun are lit by the bright fields and the road across from them.
	leaf *= 1.0 + 0.85 * steep * smoothstep( 0.25, - 0.35, dot( N, uLandSun ) );
	vec4 soil = texture( uGroundColor, vec3( mix( flat1, side, steep ) * 0.8, 2.0 ) );
	vec3 soilMean = textureLod( uGroundColor, vec3( 0.5, 0.5, 2.0 ), 12.0 ).rgb;
	vec3 earth = TERRACE_EARTH * mix( vec3( 1.0 ), soil.rgb / soilMean, 0.8 ) * ( 1.0 - 0.45 * vData.z );
	float bare = 0.85 * smoothstep( 0.58, 0.84, vData.x + ( mid - 0.5 ) * 1.1 - ( grass.a - 0.5 ) * 0.5 + 0.12 * steep );
	color = mix( leaf, earth, bare );
	vec2 n = ( relief.xy * 2.0 - 1.0 ) * 1.2;
	vec3 along = normalize( cross( N, vec3( 0.0, 1.0, 0.0 ) ) + vec3( 1e-4 ) );
	vec3 rise = cross( along, N );
	leafNormal = normalize( N + mix( vec3( n.x, 0.0, - n.y ), along * n.x + rise * n.y, steep ) );
	leafOpen *= vData.y * ( 0.6 + 0.4 * relief.w );
	leafRough = mix( 0.85, 0.94, bare );
	if ( vData.z > 0.02 ) {
		// Water that runs down from a notch: dark, shining, always on the move.
		float ripple = texture( uGroundColor, vec3( vRun * 0.9, P.y * 0.35 + uCropWind.w * 0.55, 3.0 ) ).a;
		float film = smoothstep( 0.35, 0.75, vData.z + ( ripple - 0.5 ) * 0.5 );
		color *= 1.0 - 0.5 * smoothstep( 0.0, 0.5, vData.z );
		leafRough = mix( leafRough, 0.12, film );
		leafNormal = normalize( leafNormal + along * ( ripple - 0.5 ) * 0.9 * film );
	}
	leafThrough = leaf * vec3( 1.0, 1.05, 0.5 ) * ( 1.0 - bare ) * 0.8;
	if ( vData.w > 0.02 ) {
		// The narrow steps beside the road carry two rows of rice.
		float fade = 1.0 - smoothstep( 0.03, 0.14, fwidth( vRun ) );
		float stroke = mix( 0.5, texture( uGroundColor, vec3( vRun / 1.1, P.y * 0.16, 1.0 ) ).a * 0.6 + texture( uGroundColor, vec3( vRun / 0.31, P.y * 0.25, 1.0 ) ).a * 0.4, fade );
		vec3 ears = terraceCrop( 0.0, 0.62, clamp( big * 1.7 - 0.35, 0.0, 1.0 ) ) * ( 0.45 + 1.1 * mix( grass.a, stroke, 0.6 ) );
		float up = smoothstep( 0.25, 0.7, vData.w + ( stroke - 0.5 ) * 0.5 );
		color = mix( color, ears, up );
		leafNormal = normalize( mix( leafNormal, N + vec3( 0.0, 0.25, 0.0 ), 0.6 * up ) );
		leafThrough = mix( leafThrough, ears * vec3( 1.05, 0.92, 0.5 ), up );
	}`,
  });
  material.customProgramCacheKey = () => 'terrace-banks';
  return material;
}

/** Shadows of the crop. Between the plants near the road the skin lies low and must not shade them. */
export function createCropShadow(): MeshDepthMaterial {
  const material = new MeshDepthMaterial();
  material.name = 'terrace crop shadow';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uCropRise = cropWind.uCropRise;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aData;\nuniform vec4 uCropRise;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
	float bits = floor( aData.x * 255.0 / 32.0 + 0.5 );
	transformed.y -= step( 3.5, bits ) * aData.w * ${UP_UNIT.toFixed(2)} * ( 1.0 - uCropRise.x );`);
  };
  material.customProgramCacheKey = () => 'terrace-crop-shadow';
  return material;
}

export interface CropTextures { rice: Texture; riceNormal: Texture; stubble: Texture; stubbleNormal: Texture }

/** The crop as a closed skin: ears from above, rows with gaps between them, stalks at the rim. */
export function createCropMaterial(land: LandUniforms, t: CropTextures): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
  material.name = 'terrace crop';
  // It throws the shadow of the whole step, and the light would shine through its top from below.
  material.shadowSide = DoubleSide;
  material.defines = { ...material.defines, OWN_SKY: '' };
  const more = { uRice: { value: t.rice }, uRiceNormal: { value: t.riceNormal }, uStubble: { value: t.stubble }, uStubbleNormal: { value: t.stubbleNormal } };
  dress(material, land, more, {
    head: `${CROP_GUST}\nuniform vec4 uCropRise;\nvarying float vGust;`,
    body: /* glsl */ `
	// Between the plants close to the camera the skin lies low, and it rises where they end.
	float bits = floor( aData.x * 255.0 / 32.0 + 0.5 );
	float planted = step( 3.5, bits );
	float up = aData.w * ${UP_UNIT.toFixed(2)};
	float near = distance( transformed, cameraPosition );
	float share = mix( 1.0, mix( uCropRise.x, uCropRise.w, smoothstep( uCropRise.y, uCropRise.z, near ) ), planted );
	vGust = cropGust( transformed.xz );
	if ( mod( bits, 4.0 ) > 2.5 ) { share = 1.0; vGust = 0.0; }
	transformed.y -= up * ( 1.0 - share ) + vGust * up * 0.1;
	vSpot = transformed;
	vData = vec4( mod( bits, 4.0 ), aData.y, aData.z, up );`,
  }, {
    head: `${LOOKUP}\nuniform vec3 uLandSun;\nuniform float uTerraceShadow;\nuniform sampler2D uRice;\nuniform sampler2D uRiceNormal;\nuniform sampler2D uStubble;\nuniform sampler2D uStubbleNormal;\n${CROP_GUST}\nvarying float vGust;`,
    body: /* glsl */ `
	float state = floor( vData.x + 0.5 );
	float a = vData.z * PI;
	vec2 row = vec2( cos( a ), sin( a ) );
	float bend = texture( uGroundColor, vec3( P.xz / 41.0, 1.0 ) ).a;
	vec2 q = vec2( dot( P.xz, row ), dot( P.xz, vec2( - row.y, row.x ) ) );
	vec2 uv = q / 6.0 + vec2( 0.0, bend * 0.25 );
	float side = 1.0 - smoothstep( 0.3, 0.62, N.y );
	vec3 V = normalize( cameraPosition - P );
	float spot = clamp( bend * 1.7 - 0.35 + ( texture( uGroundColor, vec3( P.xz / 13.0, 1.0 ) ).a - 0.5 ) * 0.5, 0.0, 1.0 );
	vec3 tone = terraceCrop( state, vData.y, spot );
	vec3 tex, mean;
	vec2 n;
	if ( state > 2.5 ) {
		tex = texture( uStubble, uv ).rgb;
		mean = textureLod( uStubble, vec2( 0.5 ), 12.0 ).rgb;
		n = texture( uStubbleNormal, uv ).xy * 2.0 - 1.0;
	} else {
		tex = texture( uRice, uv ).rgb;
		mean = textureLod( uRice, vec2( 0.5 ), 12.0 ).rgb;
		n = texture( uRiceNormal, uv ).xy * 2.0 - 1.0;
	}
	float grain = dot( tex, vec3( 0.3, 0.6, 0.1 ) ) / dot( mean, vec3( 0.3, 0.6, 0.1 ) );
	// Rows of one planting stand higher or lower than the next, and here and there wind and rain have laid some down.
	float streak = texture( uGroundColor, vec3( q.x / 17.0 + bend, q.y / 2.3, 1.0 ) ).a - 0.5;
	float laid = state > 2.5 ? 0.0 : smoothstep( 0.64, 0.8, texture( uGroundColor, vec3( P.xz / 8.7, 3.0 ) ).a * 0.6 + bend * 0.5 );
	tone *= 1.0 + 0.42 * streak + 0.14 * laid;
	// At a low angle the ears hide the gaps between the rows.
	float low = 1.0 - smoothstep( 0.05, 0.5, abs( V.y ) );
	color = tone * mix( vec3( grain ), tex / mean, 0.6 );
	color = mix( color, tone * ( 0.75 + 0.35 * grain ), 0.55 * low );
	vec3 bump = vec3( row.x * n.x - row.y * n.y, 0.0, row.y * n.x + row.x * n.y ) * 0.8;
	bump.xz += vec2( - row.y, row.x ) * streak * 0.9 + vec2( 0.45, 0.2 ) * laid;
	if ( side > 0.0 && state < 2.5 ) {
		// Stalks: upright strokes, dark towards the foot, a gap between two plants here and there.
		float high = clamp( vData.w / 0.85, 0.0, 1.0 );
		float fade = 1.0 - smoothstep( 0.03, 0.14, fwidth( vRun ) );
		float s1 = texture( uGroundColor, vec3( vRun / 1.1, high * 0.13 + 0.2, 1.0 ) ).a;
		float s2 = texture( uGroundColor, vec3( vRun / 0.31, high * 0.21, 1.0 ) ).a;
		float stroke = mix( 0.5, s1 * 0.6 + s2 * 0.4, fade );
		vec3 stalk = mix( tone * vec3( 0.5, 0.62, 0.7 ), tone * vec3( 1.08, 1.02, 0.92 ), smoothstep( 0.15, 0.62, high ) );
		stalk *= 0.5 + 1.0 * stroke;
		color = mix( color, stalk, side );
		leafOpen *= mix( 1.0, 0.35 + 0.65 * smoothstep( 0.05, 0.8, high ), side );
		bump = mix( bump, vec3( 0.0, 0.2, 0.0 ), side );
	}
	vec2 grad;
	vec3 here = terraceAt( P.xz, grad );
	float slope = max( length( grad ), 0.004 );
	// Metres to the edge of the field above, and how high it stands over this one.
	float toFace = ( terraceStep( here ).z - here.x ) / slope;
	float rise = texelFetch( uTerraceB, ivec2( floor( ( P.xz - uTerraceFrame.xy ) * uTerraceFrame.z + 0.5 ) ), 0 ).b * 2.55 * ( here.y > 0.98 ? 2.0 : 1.0 );
	float over = max( rise + 0.1 - vData.w, 0.0 );
	leafOpen *= 1.0 - 0.6 * ( 1.0 - side ) * over / ( over + 0.7 ) * ( 1.0 - smoothstep( 0.0, 0.5 + 1.1 * over, toFace - ${LEAN.toFixed(2)} * rise ) );
	// Beyond the shadow map the step above still throws its shade onto the level.
	float beyond = smoothstep( 0.78, 0.98, distance( P, cameraPosition ) / uTerraceShadow );
	if ( beyond > 0.0 ) {
		float sunUp = dot( uLandSun.xz, grad / slope );
		float shaded = over * sunUp / max( uLandSun.y, 0.03 ) + ${LEAN.toFixed(2)} * rise - toFace;
		leafSun *= 1.0 - beyond * step( 0.0, sunUp ) * smoothstep( - 0.35, 0.35, shaded ) * ( 1.0 - 0.6 * side );
	}
	color *= 1.0 + 0.38 * ( vGust - 0.18 );
	leafPool = terracePool( state, vData.y, texture( uGroundColor, vec3( P.xz / 11.0, 3.0 ) ).a, bend ) * smoothstep( 0.35, 0.6, 1.25 - 0.45 * grain );
	color = mix( color, vec3( 0.045, 0.036, 0.02 ), 0.86 * leafPool );
	bump *= 1.0 - 0.93 * leafPool;
	// Ears stand upright: a low sun reaches more of them than of a flat sheet.
	leafNormal = normalize( N + bump + vec3( uLandSun.x, 0.0, uLandSun.z ) * ( state > 2.5 ? 0.0 : 0.3 * ( 1.0 - side ) ) );
	leafRough = mix( 0.84 - 0.12 * vGust, 0.07, leafPool );
	leafThrough = state > 2.5 ? vec3( 0.0 ) : color * vec3( 1.05, 0.92, 0.5 ) * mix( 0.6, 1.2, side );`,
  });
  material.customProgramCacheKey = () => 'terrace-crop';
  return material;
}
