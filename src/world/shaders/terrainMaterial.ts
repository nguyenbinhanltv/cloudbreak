import { MeshStandardMaterial, ShaderChunk, Vector3, Vector4, type DataArrayTexture, type Texture } from 'three';
import type { GroundLayer, GroundName, TerrainPlan, Tint } from '../plans/terrain';

/** Order of the layers in the ground textures. The shader knows them by these numbers. */
export const GROUND_ORDER: readonly GroundName[] = ['floor', 'grass', 'soil', 'sand', 'rock'];

const GROUND: Record<GroundName, GroundLayer> = {
  floor: { surface: 'forestfloor', tile: 4 },
  grass: { surface: 'grass', tile: 6 },
  soil: { surface: 'soil', tile: 5 },
  sand: { surface: 'sand', tile: 6 },
  rock: { surface: 'granite', tile: 8 },
};

export const groundOf = (plan: TerrainPlan): Record<GroundName, GroundLayer> => ({ ...GROUND, ...plan.ground });

/** Texture set of the tree tops, side of its tile and height of its relief in metres. */
export const canopyOf = (plan: TerrainPlan): { surface: string; tile: number; height: number } => ({
  surface: plan.canopy?.surface ?? 'canopy', tile: plan.canopy?.tile ?? 64, height: plan.canopy?.height ?? 12,
});

export interface TerrainUniforms {
  /** Red, green: x and z of the ground normal. One layer per level. */
  uLandNormal: { value: DataArrayTexture | null };
  /** Two layers per level: (ambient light, sun, grass, vines) and (rock, sand, soil, running water); after them one more per
   *  level when the place has masks of its own. */
  uLandCover: { value: DataArrayTexture | null };
  /** Colour and height of the ground textures. */
  uGroundColor: { value: Texture | null };
  /** Normal x and y, roughness, occlusion. */
  uGroundRelief: { value: Texture | null };
  uCanopyColor: { value: Texture | null };
  uCanopyRelief: { value: Texture | null };
  /** Corner of each level and one over its size. */
  uLevels: { value: Vector4[] };
  /** Half a texel of the normal map and of the cover map. */
  uTexel: { value: Vector4 };
  uLandSun: { value: Vector3 };
  /** Distances between which the forest floor turns into thicket, and thicket into tree tops. */
  uLandRange: { value: Vector4 };
  /** 0 dry, 1 after rain. */
  uLandWet: { value: number };
}

export function createTerrainUniforms(): TerrainUniforms {
  return {
    uLandNormal: { value: null },
    uLandCover: { value: null },
    uGroundColor: { value: null },
    uGroundRelief: { value: null },
    uCanopyColor: { value: null },
    uCanopyRelief: { value: null },
    uLevels: { value: [new Vector4(), new Vector4(), new Vector4()] },
    uTexel: { value: new Vector4() },
    uLandSun: { value: new Vector3(0.8, 0.4, 0.2).normalize() },
    uLandRange: { value: new Vector4(84, 132, 860, 1090) },
    uLandWet: { value: 0.6 },
  };
}

const NONE: Tint = [1, 1, 1];
/** Numbers and colours as GLSL. */
const f = (n: number): string => (Number.isInteger(n) ? n.toFixed(1) : String(n));
const v = (t: Tint): string => (t[0] === t[1] && t[1] === t[2] ? f(t[0]) : `vec3( ${f(t[0])}, ${f(t[1])}, ${f(t[2])} )`);
const v3 = (t: Tint): string => `vec3( ${f(t[0])}, ${f(t[1])}, ${f(t[2])} )`;
const when = (condition: unknown, code: string): string => (condition ? code : '');

/** Colours of the given layers that their textures do not have by themselves. Floor and grass get their tint later. */
function tones(ground: Record<GroundName, GroundLayer>, layers: readonly number[]): string {
  return layers.map((layer) => {
    const { saturation = 1, tint = NONE } = ground[GROUND_ORDER[layer]];
    const plain = layer < 2 || tint.every((c) => c === 1);
    if (saturation === 1 && plain) return '';
    const color = saturation === 1 ? 'color.rgb' : `mix( vec3( landLuma( color.rgb ) ), color.rgb, ${f(saturation)} )`;
    return `if ( layer == ${layer}.0 ) color.rgb = ${color}${plain ? '' : ` * ${v3(tint)}`};`;
  }).filter(Boolean).join('\n\t\t');
}

const STREAKS = { tint: [0.4, 0.42, 0.38] as Tint, amount: 0.5 };
const streaksOf = (plan: TerrainPlan): { tint: Tint; amount: number } => plan.faces?.streaks ?? STREAKS;

/** Functions for the layers and folds of high rock faces. */
const JOINTS = /* glsl */ `
float landNoise( vec2 p ) {
	vec2 i = floor( p );
	vec2 t = p - i;
	t *= t * ( 3.0 - 2.0 * t );
	return mix( mix( landHash( i ), landHash( i + vec2( 1.0, 0.0 ) ), t.x ), mix( landHash( i + vec2( 0.0, 1.0 ) ), landHash( i + 1.0 ), t.x ), t.y );
}

/**
 * Slabs of uneven width side by side, about one for every whole number of q. x: how far into the slab, -1..1;
 * y: 1 in the joint to its neighbour; z: a number of its own, 0..1. "sharp" is the width of the joint, "pixel" that of a pixel.
 */
vec3 landJoint( float q, float seed, float sharp, float pixel ) {
	float i = floor( q );
	float edge = i + 0.6 * landHash( vec2( i, seed ) );
	float other;
	if ( q < edge ) {
		other = edge;
		i -= 1.0;
		edge = i + 0.6 * landHash( vec2( i, seed ) );
	} else other = i + 1.0 + 0.6 * landHash( vec2( i + 1.0, seed ) );
	float t = ( q - edge ) / ( other - edge );
	float w = sharp + pixel;
	return vec3( t * 2.0 - 1.0, max( 1.0 - smoothstep( 0.0, w, q - edge ), 1.0 - smoothstep( 0.0, w, other - q ) ) * sharp / w, landHash( vec2( i, seed + 7.7 ) ) );
}
`;

/** Layers, folds and stains, drawn into colour and slope of a face. Each has two sizes, so that a wall of 600 m has a scale. */
function wallCode(plan: TerrainPlan): string {
  const { beds, flutes, stains } = plan.faces ?? {};
  if (!beds && !flutes && !stains) return '';
  const lines: string[] = [];
  if (beds || flutes) lines.push('float pixel = length( gx ) + length( gy );');
  if (beds) {
    lines.push(`// Layers: overhanging below, rounded above, a dark joint in between. The big ones are cliffs of their own.
				vec2 bed = vec2( ${f(beds.size)}, ${f(beds.size * 6.5)} );
				vec2 up = ${beds.dip ? `( dot( p.xz, vec2( ${f(beds.dip[0])}, ${f(beds.dip[1])} ) ) - uv.y )` : '- uv.y'} / bed + ( landNoise( uv / vec2( 190.0, 75.0 ) ) - 0.5 ) * vec2( 5.0, 1.3 ) + ( c2.a - 0.5 ) * vec2( 1.2, 0.3 );
				vec3 b0 = landJoint( up.x, 3.0, 0.16, pixel / bed.x );
				vec3 b1 = landJoint( up.y, 5.0, 0.07, pixel / bed.y );
				float b0Seen = 1.0 - smoothstep( 0.2, 0.7, pixel / bed.x );
				float b1Seen = 1.0 - smoothstep( 0.2, 0.7, pixel / bed.y );
				s.y += ${f(beds.depth)} * ( b0Seen * ( b0.x * abs( b0.x ) + b0.z - 0.5 ) * 0.7 + b1Seen * ( b1.x * b1.x * b1.x + 0.8 * ( b1.z - 0.5 ) ) );
				// No joint runs along a whole mountain: it opens, closes, and another one takes over.
				float grooves = ${f(beds.depth)} * max(
					b0.y * b0Seen * smoothstep( 0.42, 0.72, landNoise( uv / bed.x * vec2( 0.11, 0.6 ) + 31.0 ) ),
					b1.y * b1Seen * smoothstep( 0.25, 0.7, landNoise( uv / bed.y * vec2( 0.21, 0.8 ) + 57.0 ) ) );
				color.rgb *= ( 1.0 - 0.6 * grooves ) * ( 1.0 + ${f(beds.depth)} * ( 0.5 * ( b1.z - 0.5 ) * b1Seen + 0.36 * ( b0.z - 0.5 ) * b0Seen ) );
				relief.w *= 1.0 - 0.6 * grooves;`);
  }
  if (flutes) {
    lines.push(`// Pillars and cracks: they start anew in every big layer and wander on their way down.
				vec2 fold = vec2( ${f(flutes.size)}, ${f(flutes.size * 6)} );
				float shifted = ${beds ? 'floor( up.y ) * 0.37' : '0.0'};
				vec2 along = uv.x / fold + ( landNoise( uv / vec2( 60.0, 140.0 ) + 9.0 ) - 0.5 ) * vec2( 4.0, 0.9 ) + ( c1.a - 0.5 ) * vec2( 0.7, 0.12 ) + vec2( shifted, 0.0 );
				vec3 p0 = landJoint( along.x, 11.0, 0.10, pixel / fold.x );
				vec3 p1 = landJoint( along.y, 13.0, 0.05, pixel / fold.y );
				float p0Seen = 1.0 - smoothstep( 0.2, 0.7, pixel / fold.x );
				float p1Seen = 1.0 - smoothstep( 0.2, 0.7, pixel / fold.y );
				float p0Open = p0Seen * smoothstep( 0.4, 0.75, landNoise( uv / fold.x * vec2( 0.3, 0.07 ) + 17.0 ) + 0.3 * ( p0.z - 0.5 ) );
				s.x -= ${f(flutes.depth)} * ( p0Open * p0.x * 0.8 + p0Seen * ( p0.z - 0.5 ) * 0.7 + p1Seen * ( p1.x * abs( p1.x ) + p1.z - 0.5 ) * 0.8 );
				float cracks = ${f(flutes.depth)} * max( p0.y * p0Open, p1.y * p1Seen * smoothstep( 0.3, 0.7, landNoise( uv / fold.y * vec2( 0.9, 0.25 ) + 43.0 ) ) );
				color.rgb *= ( 1.0 - 0.65 * cracks ) * ( 1.0 + ${f(flutes.depth)} * 0.4 * ( p1.z - 0.5 ) * p1Seen );
				relief.w *= 1.0 - 0.7 * cracks;`);
  }
  if (stains) {
    lines.push(`// Fresh and weathered faces.
				float old = landNoise( uv / vec2( 210.0, 130.0 ) + 3.0 ) * 0.65 + landNoise( uv / vec2( 38.0, 61.0 ) ) * 0.35;
				color.rgb *= mix( ${v3(stains[0])}, ${v3(stains[1])}, smoothstep( 0.36, 0.62, old + ( c2.a - 0.5 ) * 0.25 ) );`);
  }
  return `if ( layer == 4.0 ) {
				${lines.join('\n\t\t\t\t')}
			}`;
}

const declarations = (plan: TerrainPlan): string => /* glsl */ `
varying vec3 vLand;
uniform sampler2DArray uLandNormal;
uniform sampler2DArray uLandCover;
uniform sampler2DArray uGroundColor;
uniform sampler2DArray uGroundRelief;
uniform sampler2D uCanopyColor;
uniform sampler2D uCanopyRelief;
uniform vec4 uLevels[ 3 ];
uniform vec4 uTexel;
uniform vec3 uLandSun;
uniform vec4 uLandRange;
uniform float uLandWet;

// What the surface code hands to the light code.
vec3 landNormal;
float landRough;
float landLight;
float landSun;
float landShine;
vec3 landThrough;

float landHash( vec2 p ) {
	vec3 q = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) );
	q += dot( q, q.yzx + 33.33 );
	return fract( ( q.x + q.y ) * q.z );
}

/** Slopes d/dx, d/dz of a height field from its normal map: image up is north, which is -z. */
vec2 landSlope( vec2 xy, float limit ) {
	vec2 n = xy * 2.0 - 1.0;
	float up = sqrt( max( 1.0 - dot( n, n ), limit * limit ) );
	return vec2( - n.x, n.y ) / up;
}

/** Whole trees lean, not their leaves: the height is read about 1.5 m wide. */
const vec2 LAND_ROUND = vec2( 0.024, 0.0 );

struct Crowns {
	vec3 color;
	float height;
	vec2 slope;
	float rough;
	float open;
};

/**
 * Tree tops. The tile is laid out as overlapping patches, each turned and shifted at random. Where patches meet the
 * higher tree wins, so there is no cross-fading and no repetition. Unless "fine" is asked for, every place takes just one patch:
 * good enough for bushes and for trees that are only a few pixels wide. "lean" makes crowns stand up: metres by which a
 * look at a low angle shifts for a tree as high as the whole height range.
 */
Crowns landCrowns( vec2 p, vec2 dx, vec2 dy, float size, bool fine, float ragged, vec2 lean ) {
	vec2 uv = p / size;
	dx /= size;
	dy /= size;
	lean /= size;
	#ifdef LAND_SIMPLE
		uv += lean * ( textureGrad( uCanopyColor, uv, dx + LAND_ROUND.xy, dy + LAND_ROUND.yx ).a - 0.55 );
		vec4 flatColor = textureGrad( uCanopyColor, uv, dx, dy );
		vec4 flatRelief = textureGrad( uCanopyRelief, uv, dx, dy );
		return Crowns( flatColor.rgb, flatColor.a, landSlope( flatRelief.xy, 0.3 ), flatRelief.z, flatRelief.w );
	#else
	vec2 q = mat2( 1.0, 0.0, - 0.57735027, 1.15470054 ) * ( uv * LAND_PATCH );
	vec2 cell = floor( q );
	vec3 t = vec3( q - cell, 0.0 );
	t.z = 1.0 - t.x - t.y;
	float s = step( 0.0, - t.z );
	float f = 2.0 * s - 1.0;
	vec3 w = vec3( - t.z * f, s - t.y * f, s - t.x * f );
	vec2 corner[ 3 ];
	corner[ 0 ] = cell + vec2( s );
	corner[ 1 ] = cell + vec2( s, 1.0 - s );
	corner[ 2 ] = cell + vec2( 1.0 - s, s );
	Crowns c = Crowns( vec3( 0.0 ), 0.0, vec2( 0.0 ), 0.0, 0.0 );
	if ( ! fine ) {
		w.y += ragged * 0.35;
		w.z -= ragged * 0.35;
		vec2 one = w.x > w.y && w.x > w.z ? corner[ 0 ] : w.y > w.z ? corner[ 1 ] : corner[ 2 ];
		float a = landHash( one ) * 6.2832;
		mat2 r = mat2( cos( a ), sin( a ), - sin( a ), cos( a ) );
		vec2 place = r * uv + vec2( landHash( one + 17.3 ), landHash( one + 41.9 ) );
		if ( lean != vec2( 0.0 ) ) place += r * lean * ( textureGrad( uCanopyColor, place, r * dx + LAND_ROUND.xy, r * dy + LAND_ROUND.yx ).a - 0.55 );
		vec4 color = textureGrad( uCanopyColor, place, r * dx, r * dy );
		vec4 relief = textureGrad( uCanopyRelief, place, r * dx, r * dy );
		return Crowns( color.rgb, color.a, landSlope( relief.xy, 0.3 ) * r, relief.z, relief.w );
	}
	vec4 color[ 3 ];
	mat2 turn[ 3 ];
	vec2 at[ 3 ];
	vec3 sum = vec3( 0.0 );
	float least = 0.14 * max( w.x, max( w.y, w.z ) );
	for ( int i = 0; i < 3; i ++ ) {
		// Too far from this patch to win against the others.
		if ( w[ i ] < least ) continue;
		float a = landHash( corner[ i ] ) * 6.2832;
		turn[ i ] = mat2( cos( a ), sin( a ), - sin( a ), cos( a ) );
		at[ i ] = turn[ i ] * uv + vec2( landHash( corner[ i ] + 17.3 ), landHash( corner[ i ] + 41.9 ) );
		color[ i ] = textureGrad( uCanopyColor, at[ i ], turn[ i ] * dx, turn[ i ] * dy );
		float k = w[ i ] * w[ i ];
		sum[ i ] = k * k * exp2( color[ i ].a * 13.0 );
	}
	sum /= sum.x + sum.y + sum.z;
	float kept = 0.0;
	for ( int i = 0; i < 3; i ++ ) {
		if ( sum[ i ] == 0.0 ) continue;
		c.color += color[ i ].rgb * sum[ i ];
		c.height += color[ i ].a * sum[ i ];
		if ( sum[ i ] < 0.3 ) continue;
		vec4 r = textureGrad( uCanopyRelief, at[ i ], turn[ i ] * dx, turn[ i ] * dy );
		// Back from the turned tile to the ground: the transpose of the rotation.
		c.slope += ( landSlope( r.xy, 0.3 ) * turn[ i ] ) * sum[ i ];
		c.rough += r.z * sum[ i ];
		c.open += r.w * sum[ i ];
		kept += sum[ i ];
	}
	c.slope /= kept;
	c.rough /= kept;
	c.open /= kept;
	return c;
	#endif
}

float landLuma( vec3 c ) {
	return dot( c, vec3( 0.25, 0.65, 0.1 ) );
}

/** Mean colour of a ground texture: its smallest mip level. */
vec3 landMean( float layer ) {
	return textureLod( uGroundColor, vec3( 0.5, 0.5, layer ), 20.0 ).rgb;
}

${when(plan.faces?.beds || plan.faces?.flutes || plan.faces?.stains, JOINTS)}
/**
 * One ground texture at a place. Steep ground is textured from the side it faces. Rock and earth are built from three
 * sizes of the same texture, turned against each other, so that a face looks different from 5 m and from 500 m.
 */
void landLayer( float layer, float tile, vec3 p, vec3 dx, vec3 dy, vec3 n, float dither, out vec4 color, out vec4 relief, out vec3 bump ) {
	bool stone = layer == 4.0 || layer == 2.0;
	float side = abs( n.x ) / ( abs( n.x ) + abs( n.z ) + 1e-4 ) + dither * 0.3;
	bool steep = stone && n.y + dither * 0.12 < 0.84;
	bool east = side > 0.5;
	vec2 uv = p.xz;
	vec2 gx = dx.xz;
	vec2 gy = dy.xz;
	if ( steep ) {
		uv = east ? vec2( p.z, - p.y ) : vec2( p.x, - p.y );
		gx = east ? vec2( dx.z, - dx.y ) : vec2( dx.x, - dx.y );
		gy = east ? vec2( dy.z, - dy.y ) : vec2( dy.x, - dy.y );
	}
	color = textureGrad( uGroundColor, vec3( uv / tile, layer ), gx / tile, gy / tile );
	relief = textureGrad( uGroundRelief, vec3( uv / tile, layer ), gx / tile, gy / tile );
	vec2 s = landSlope( relief.xy, 0.3 );
	if ( stone ) {
		// The two larger sizes have nothing to do with each other, so the pattern of a whole face never repeats.
		const mat2 T = mat2( 0.848, 0.530, - 0.530, 0.848 );
		const mat2 U = mat2( 0.342, 0.940, - 0.940, 0.342 );
		float mid = tile * 5.3;
		float big = tile * 14.7;
		vec4 c1 = textureGrad( uGroundColor, vec3( T * uv / mid, layer ), T * gx / mid, T * gy / mid );
		vec4 r1 = textureGrad( uGroundRelief, vec3( T * uv / mid, layer ), T * gx / mid, T * gy / mid );
		vec4 c2 = textureGrad( uGroundColor, vec3( U * uv / big + 0.23, layer ), U * gx / big, U * gy / big );
		vec4 r2 = textureGrad( uGroundRelief, vec3( U * uv / big + 0.23, layer ), U * gx / big, U * gy / big );
		vec3 mean = landMean( layer );
		// From far away the smallest size would only draw a regular hatching.
		float coarse = smoothstep( 0.05, 0.36, length( gx ) + length( gy ) );
		color.rgb = mix( color.rgb, mean, coarse * 0.8 );
		color.rgb *= mix( vec3( 1.0 ), c1.rgb / mean, 0.7 ) * mix( vec3( 1.0 ), c2.rgb / mean, 0.6 ) * ( 0.60 + 0.42 * c1.a + 0.36 * c2.a );
		${tones(groundOf(plan), [2, 4])}
		s = s * 0.9 * ( 1.0 - 0.8 * coarse ) + ( landSlope( r1.xy, 0.3 ) * T ) + ( landSlope( r2.xy, 0.3 ) * U ) * ( 0.4 + 0.6 * coarse );
		relief.w *= ( 0.45 + 0.55 * r1.w ) * ( 0.6 + 0.4 * r2.w );
		if ( steep ) {
			// Water draws dark lines straight down a face: a blurred copy of the grain, stretched along the fall.
			vec2 q = vec2( 1.0 / 26.0, 1.0 / 240.0 );
			float line = textureGrad( uGroundColor, vec3( uv * q + 0.31, 1.0 ), max( abs( gx ), vec2( 0.55 ) ) * q * vec2( 1.0, 0.0 ), max( abs( gy ), vec2( 3.0 ) ) * q * vec2( 0.0, 1.0 ) ).a;
			float drawn = smoothstep( 0.53, 0.66, line + ( c2.a - 0.5 ) * 0.16 ) * ( layer == 4.0 ? ${f(streaksOf(plan).amount)} : ${f(streaksOf(plan).amount / 2)} );
			color.rgb *= mix( vec3( 1.0 ), ${v3(streaksOf(plan).tint)}, drawn );
			${wallCode(plan)}
		}
	}
	${tones(groundOf(plan), [0, 1, 3])}
	bump = steep ? - ( east ? vec3( 0.0, - s.y, s.x ) : vec3( s.x, - s.y, 0.0 ) ) : - vec3( s.x, 0.0, s.y ) * n.y;
}
`;

/** Runs in place of the albedo lookup and computes everything the later chunks need. */
function surface(plan: TerrainPlan, tideline: number, extra: boolean): string {
  const { floor, grass, soil, sand, rock } = groundOf(plan);
  const { tile, height } = canopyOf(plan);
  const look = plan.canopy ?? {};
  const red = f(look.red ?? 0.94);
  const undergrowth = look.undergrowth ?? 1;
  // Height above the water, counted in the reach of its waves.
  const above = tideline === 1 ? 'P.y' : `P.y * ${f(1 / tideline)}`;
  return /* glsl */ `
{
	vec3 P = vLand;
	vec3 Px = dFdx( P );
	vec3 Py = dFdy( P );
	vec3 toEye = cameraPosition - P;
	float far = length( toEye );
	toEye /= far;

	// The finest level that contains this place; the border is ragged so that it never shows as a line.
	vec4 wide = texture( uCanopyColor, P.xz / 1130.0 + 0.37 );
	vec2 rag = P.xz + ( wide.a - 0.5 ) * 50.0;
	int level = 2;
	for ( int i = 1; i >= 0; i -- ) {
		vec2 q = ( rag - uLevels[ i ].xy ) * uLevels[ i ].zw;
		if ( q.x > 0.02 && q.y > 0.012 && q.x < 0.98 && q.y < 0.988 ) level = i;
	}
	vec4 frame = uLevels[ level ];
	vec2 at = ( P.xz - frame.xy ) * frame.zw;
	vec2 atX = Px.xz * frame.zw;
	vec2 atY = Py.xz * frame.zw;
	vec2 nxz = textureGrad( uLandNormal, vec3( at + uTexel.xy, float( level ) ), atX, atY ).xy * 2.0 - 1.0;
	vec4 coverA = textureGrad( uLandCover, vec3( at + uTexel.zw, float( level * 2 ) ), atX, atY );
	vec4 coverB = textureGrad( uLandCover, vec3( at + uTexel.zw, float( level * 2 + 1 ) ), atX, atY );
	vec3 N = vec3( nxz.x, sqrt( max( 1.0 - dot( nxz, nxz ), 0.02 ) ), nxz.y );
	float steep = 1.0 - N.y;
	float grass = coverA.z;
	float vine = coverA.w;
	float rock = coverB.x;
	float sand = coverB.y;
	float soil = coverB.z;
	float flow = coverB.w;
	${when(extra, 'vec4 extra = textureGrad( uLandCover, vec3( at + uTexel.zw, float( 6 + level ) ), atX, atY );')}
	${when(plan.faces?.beds || plan.faces?.flutes, `// A wall that stands in the water has no beach on it.
	float upright = sand * ( 1.0 - smoothstep( 0.6, 0.8, N.y ) );
	sand -= upright;
	rock += upright;`)}
	${when(plan.shader?.cover, `${plan.shader?.cover}\n\tsteep = 1.0 - N.y;`)}
	float forest = max( 0.0, 1.0 - grass - rock - sand - soil );
	landLight = coverA.x;
	landSun = coverA.y;
	landThrough = vec3( 0.0 );

	// Broad patches of different forest: a very large, very soft copy of the same tile. Mean colour divided out.
	vec3 patchTint = clamp( wide.rgb / textureLod( uCanopyColor, vec2( 0.5 ), 20.0 ).rgb, 0.4, 2.2 );
	patchTint = mix( vec3( landLuma( patchTint ) ), patchTint, 0.45 );
	float mottle = texture( uGroundColor, vec3( P.xz / 47.0, 1.0 ) ).a;

	float edge = ( wide.a + mottle - 1.0 ) * 26.0;
	#ifdef LAND_FAR
		const float away = 1.0;
	#else
		float away = smoothstep( uLandRange.x, uLandRange.y, far + edge );
	#endif
	vec3 color = vec3( 0.0 );
	vec3 bump = vec3( 0.0 );
	float rough = 0.9;
	float open = 1.0;
	float shine = 0.5;
	float wet = uLandWet;

	// ---- close: litter, low plants, grass, earth, rock as one walks over them
	vec3 nearColor = vec3( 0.0 );
	vec3 nearBump = vec3( 0.0 );
	float nearRough = 0.9;
	float nearOpen = 1.0;
	vec3 nearThrough = vec3( 0.0 );
	float dither = wide.a + mottle - 1.0;
	#ifdef SNOW
		// How far leaves, stones and crowns stand up, 0..1: the highest ones look out of the snow.
		float nearHigh = 0.5;
		float farHigh = 0.5;
	#endif
	#ifndef LAND_FAR
	if ( away < 1.0 ) {
		float cut = smoothstep( 0.27, 0.42, steep + ( mottle - 0.5 ) * 0.14 );
		float scar = smoothstep( 0.60, 0.78, mottle + cut * 0.16 );
		float w[ 5 ];
		w[ 0 ] = forest + 0.02;
		w[ 1 ] = grass + forest * 0.30 * mottle;
		w[ 2 ] = soil + ( forest + grass ) * cut * scar * 0.9;
		w[ 3 ] = sand;
		w[ 4 ] = rock + ( forest + grass ) * cut * smoothstep( 0.66, 0.8, mottle + steep * 0.3 );
		// The two strongest, minus the third: this keeps the blend continuous while the pair changes.
		int a = 0;
		int b = 1;
		float wa = - 1.0;
		float wb = - 1.0;
		float wc = - 1.0;
		for ( int i = 0; i < 5; i ++ ) {
			if ( w[ i ] > wa ) { wc = wb; wb = wa; b = a; wa = w[ i ]; a = i; }
			else if ( w[ i ] > wb ) { wc = wb; wb = w[ i ]; b = i; }
			else if ( w[ i ] > wc ) { wc = w[ i ]; }
		}
		wa -= max( wc, 0.0 );
		wb -= max( wc, 0.0 );
		float tile[ 5 ];
		tile[ 0 ] = ${f(floor.tile)}; tile[ 1 ] = ${f(grass.tile)}; tile[ 2 ] = ${f(soil.tile)}; tile[ 3 ] = ${f(sand.tile)}; tile[ 4 ] = ${f(rock.tile)};
		vec4 c0, r0, c1, r1;
		vec3 b0, b1;
		landLayer( float( a ), tile[ a ], P, Px, Py, N, dither, c0, r0, b0 );
		landLayer( float( b ), tile[ b ], P, Px, Py, N, dither, c1, r1, b1 );
		// The higher grain covers the lower one.
		float share = wa / max( wa + wb, 1e-3 );
		float k = smoothstep( 0.35, 0.65, share + ( c0.a - c1.a ) * 0.55 * smoothstep( 0.0, 0.2, 1.0 - share ) );
		nearColor = mix( c1.rgb, c0.rgb, k );
		nearBump = mix( b1, b0, k );
		nearRough = mix( r1.z, r0.z, k );
		nearOpen = mix( r1.w, r0.w, k );
		float litter = a == 0 ? k : b == 0 ? 1.0 - k : 0.0;
		#ifdef SNOW
			nearHigh = mix( c1.a, c0.a, k );
		#endif
		float blades = a == 1 ? k : b == 1 ? 1.0 - k : 0.0;
		// Fallen leaves differ from spot to spot, dark where they stay wet.
		nearColor *= mix( vec3( 1.0 ), mix( ${v3(floor.spots ?? floor.tint ?? NONE)}, ${v3(floor.tint ?? NONE)}, mottle ), litter );
		nearColor *= mix( vec3( 1.0 ), ${v3(grass.tint ?? NONE)} * ( 0.62 + 0.8 * c0.a ), blades );
		// Knee-high plants close the ground a few steps away: the canopy tile once more, as small as bushes.
		float overgrown = ( litter + 0.6 * blades ) * smoothstep( 6.0, 30.0, far )${when(undergrowth !== 1, ` * ${f(undergrowth)}`)};
		if ( overgrown > 0.01 ) {
			Crowns herb = landCrowns( P.xz, Px.xz, Py.xz, 13.0, false, dither, vec2( 0.0 ) );
			overgrown *= smoothstep( 0.30, 0.52, herb.height * 0.6 + mottle * 0.4 + 0.10 );
			herb.color.r = min( herb.color.r, herb.color.g * ${red} );
			nearColor = mix( nearColor, herb.color * ${v3(look.undergrowthTint ?? NONE)}, overgrown );
			nearBump = mix( nearBump, - vec3( herb.slope.x, 0.0, herb.slope.y ) * N.y * 0.85, overgrown );
			nearRough = mix( nearRough, 0.8, overgrown );
			nearOpen = mix( nearOpen, herb.open, overgrown );
			#ifdef SNOW
				nearHigh = mix( nearHigh, herb.height, overgrown );
			#endif
		}
		float green = clamp( overgrown + 0.6 * blades, 0.0, 1.0 );
		nearColor *= mix( vec3( 1.0 ), patchTint, 0.3 * ( litter + blades ) ) * ( 0.74 + 0.5 * mottle );
		float damp = clamp( flow * 1.3 + forest * 0.25 * ( 1.0 - mottle ), 0.0, 1.0 ) * ( 1.0 - 0.7 * green );
		nearColor = mix( nearColor, nearColor * vec3( 0.52, 0.62, 0.46 ), damp * 0.8 );
		nearRough = mix( nearRough, nearRough * 0.66, damp * wet );
		nearColor *= 1.0 - 0.18 * wet * ( 1.0 - sand ) * ( 1.0 - green );
		nearThrough = nearColor * vec3( 1.0, 1.05, 0.5 ) * green;
	}
	#endif

	// ---- far: the forest from above, with clearings, slips and rock in between
	vec3 farColor = vec3( 0.0 );
	vec3 farBump = vec3( 0.0 );
	float farRough = 0.8;
	float farOpen = 1.0;
	float farSun = 1.0;
	if ( away > 0.0 ) {
		// Real trees stand here up to about a kilometre away. Below them grows a thicket: the same crowns, as small as
		// bushes. Where the trees end the crowns take their true size.
		float tops = smoothstep( uLandRange.z, uLandRange.w, far + edge * 3.0 );
		Crowns c;
		// A little sharper than the filter wants: crowns should stay countable as long as possible.
		if ( tops > 0.0 ) c = landCrowns( P.xz, Px.xz * 0.72, Py.xz * 0.72, ${f(tile)}, false, dither, toEye.xz * ( ${f(height)} * N.y / max( dot( toEye, N ), 0.3 ) ) );
		if ( tops < 1.0 ) {
			Crowns low = landCrowns( P.xz, Px.xz * 0.8, Py.xz * 0.8, 23.0, far < 420.0, dither, vec2( 0.0 ) );
			low.color *= 0.92;
			if ( tops > 0.0 ) {
				low.color = mix( low.color, c.color, tops );
				low.height = mix( low.height, c.height, tops );
				low.slope = mix( low.slope, c.slope, tops );
				low.rough = mix( low.rough, c.rough, tops );
				low.open = mix( low.open, c.open, tops );
			}
			c = low;
		}
		// Groups of trees take over when single crowns get lost.
		float groups = smoothstep( 500.0, 2600.0, far );
		const mat2 G = mat2( 0.82, 0.57, - 0.57, 0.82 );
		vec2 g = G * P.xz / 231.0;
		vec2 gx = G * Px.xz / 231.0;
		vec2 gy = G * Py.xz / 231.0;
		vec4 big = textureGrad( uCanopyColor, g, gx, gy );
		vec4 bigRelief = textureGrad( uCanopyRelief, g, gx, gy );
		vec2 bigSlope = landSlope( bigRelief.xy, 0.35 ) * G;
		vec2 slope = c.slope * mix( 0.8, 0.6, groups ) + bigSlope * mix( 0.08, 0.36, groups );
		float height = c.height + ( big.a - 0.54 ) * mix( 0.12, 0.5, groups );
		farOpen = c.open * mix( 1.0, 0.45 + 0.7 * bigRelief.w, groups );

		vec3 leaf = c.color;
		leaf.r = min( leaf.r, leaf.g * ${red} );
		vec3 trees = leaf * ${v(look.tint ?? NONE)} * mix( vec3( 1.0 ), patchTint, 0.55 ) * mix( 1.0, 0.62 + 0.7 * big.a, 0.35 + 0.4 * groups );
		// Wetter and darker in the ravines, drier on the noses.
		trees *= mix( ${v3(look.dry ?? NONE)}, ${v3(look.damp ?? NONE)}, clamp( flow * 1.4 + ( 1.0 - landLight ) * 0.8, 0.0, 1.0 ) );
		farRough = c.rough;

		// Vines cover whole groups of trees with one smooth, paler skin.
		float veil = smoothstep( 0.42, 0.62, vine + ( big.a - 0.5 ) * 0.5 + ( 0.5 - c.height ) * 0.3 );
		vec3 vines = ${v3(look.vines ?? [0.088, 0.128, 0.038])} * ( 0.45 + 1.0 * c.height ) * mix( vec3( 1.0 ), patchTint, 0.3 );
		trees = mix( trees, vines, veil * 0.8 );
		slope *= mix( 1.0, 0.72, veil );

		// Clearings: reeds and grass with dark bushes, never a lawn.
		float clearing = smoothstep( 0.42, 0.56, grass + ( 0.50 - height ) * 0.75 * smoothstep( 0.03, 0.25, grass ) + ( mottle - 0.5 ) * 0.2 );
		if ( clearing > 0.0 ) {
			vec4 blade = textureGrad( uGroundColor, vec3( G * P.xz / 19.0, 1.0 ), G * Px.xz / 19.0, G * Py.xz / 19.0 );
			Crowns bush = landCrowns( P.zx, Px.zx, Py.zx, 15.0, false, dither, vec2( 0.0 ) );
			float bushes = smoothstep( 0.48, 0.60, bush.height * 0.55 + big.a * 0.25 + mottle * 0.2 );
			vec3 reeds = blade.rgb * ${v3(look.clearing ?? NONE)} * ( 0.55 + 0.45 * mottle + 0.45 * blade.a ) * mix( vec3( 1.0 ), patchTint, 0.35 );
			bush.color.r = min( bush.color.r, bush.color.g * ${red} );
			vec3 meadow = mix( reeds * ( 0.5 + 0.9 * bush.height ), bush.color, 0.2 + 0.7 * bushes );
			trees = mix( trees, meadow, clearing );
			slope = mix( slope, bush.slope.yx * ( 0.4 + 0.35 * bushes ), clearing );
			farOpen = mix( farOpen, mix( 1.0, bush.open, 0.55 + 0.45 * bushes ), clearing );
			farRough = mix( farRough, 0.88, clearing );
			height = mix( height, 0.3 + 0.7 * bush.height, clearing );
		}
		farBump = - vec3( slope.x, 0.0, slope.y ) * N.y;
		farColor = trees;
		landThrough = trees * vec3( 1.0, 1.05, 0.5 ) * ( 1.0 - 0.5 * clearing );
		// A low sun reaches the tops only: measured on the height field of the tile for sun angles of 8 to 60 degrees.
		float graze = sqrt( clamp( dot( N, uLandSun ), 0.0, 1.0 ) );
		farSun = smoothstep( 0.52 - 0.5 * graze, 1.36 - 0.84 * graze, height );
		// Where real trees stand they keep the sun from most of the thicket.
		farSun *= mix( 1.0, 0.62, forest * ( 1.0 - tops ) * ( 1.0 - clearing ) );

		// Bare ground shows where the trees leave gaps.
		float bare = max( rock, max( soil, sand ) );
		// Bushes hold on to the ledges of a face: patches that are wider than high.
		bool east = abs( N.x ) > abs( N.z );
		vec2 ledge = vec2( 1.0 / 83.0, 1.0 / 37.0 );
		float hold = textureGrad( uGroundColor, vec3( ( east ? P.zy : P.xy ) * ledge, 1.0 ), ( east ? Px.zy : Px.xy ) * ledge, ( east ? Py.zy : Py.xy ) * ledge ).a;
		bare -= rock * smoothstep( 0.53, 0.64, hold * 0.8 + big.a * 0.2 ) * smoothstep( 6.0, 20.0, P.y ) * ${f(plan.faces?.bushes ?? 0.6)};
		float gap = smoothstep( 0.42, 0.56, bare + ( 0.5 - c.height ) * 0.9 * smoothstep( 0.02, 0.3, bare ) + ( mottle - 0.5 ) * 0.25 * bare );
		if ( gap > 0.0 ) {
			float layer = rock >= soil && rock >= sand ? 4.0 : soil >= sand ? 2.0 : 3.0;
			vec4 c0, r0;
			vec3 b0;
			landLayer( layer, layer == 4.0 ? ${f(rock.tile)} : ${f(soil.tile)}, P, Px, Py, N, dither, c0, r0, b0 );
			farColor = mix( farColor, c0.rgb, gap );
			farBump = mix( farBump, b0, gap );
			farRough = mix( farRough, r0.z, gap );
			farOpen = mix( farOpen, r0.w, gap );
			farSun = mix( farSun, 1.0, gap );
			landThrough *= 1.0 - gap;
			#ifdef SNOW
				height = mix( height, 0.5, gap );
			#endif
		}
		#ifdef SNOW
			farHigh = height;
		#endif
	}

	color = mix( nearColor, farColor, away );
	bump = mix( nearBump, farBump, away );
	rough = mix( nearRough, farRough, away );
	open = mix( nearOpen, farOpen, away );
	landThrough = mix( nearThrough, landThrough, away );
	shine = mix( 0.75, 0.42, away * ( 1.0 - max( rock, sand ) ) );

	${plan.shader?.surface ?? ''}
	${when(tideline > 0, `// Water wets the lowest rocks and the foot of the beaches.
	float tide = ${above} + ( mottle - 0.5 ) * 1.1;
	float splash = ( 1.0 - smoothstep( 0.35, 2.4, tide ) ) * rock;
	float swash = ( 1.0 - smoothstep( 0.05, 0.55, ${above} + ( mottle - 0.5 ) * 0.35 ) ) * sand;
	color *= mix( vec3( 1.0 ), vec3( 0.34, 0.36, 0.34 ), splash );
	color *= mix( vec3( 1.0 ), vec3( 0.52, 0.50, 0.47 ), swash );
	rough = mix( rough, 0.34, max( splash * 0.8, swash ) );
	shine = mix( shine, 1.0, max( splash, swash ) );`)}
	// Water runs over steep rock after the rain.
	float seep = rock * smoothstep( 0.3, 0.8, flow ) * wet;
	color *= 1.0 - 0.45 * seep;
	rough = mix( rough, 0.38, seep * 0.7 );

	#ifdef SNOW
	#define SNOW_OWN
	{
		// Steep ground holds snow on its ledges only, and less of it falls through a closed wood.
		// Whole mountains are coarser than the ground at the road: from afar their steep sides keep some of it.
		float coarse = 0.2 * smoothstep( 250.0, 1600.0, far );
		float holds = smoothstep( 0.52 - coarse, 0.76 - coarse, mix( N.y, normalize( N + bump ).y, 0.5 ) + ( mottle - 0.5 ) * 0.22 );
		float thick = snowDepth( P.y ) * holds * ( 0.75 + 0.5 * mottle ) * mix( 1.0, 0.8 + 0.2 * landLight, forest );
		float close = smoothstep( 0.0, 0.3, thick * 1.2 - nearHigh );
		// On a wood seen from above it lies on the crowns and leaves the gaps between them dark.
		float wood = smoothstep( 0.12, 0.62, thick * 1.05 + ( farHigh - 0.5 ) * 0.9 - 0.42 );
		float lies = mix( close, wood, away );
		color = mix( color, SNOW_WHITE * ( 0.93 + 0.1 * mottle ), lies );
		bump *= 1.0 - 0.7 * lies * ( 1.0 - 0.6 * away );
		rough = mix( rough, 0.86, lies );
		open = mix( open, 1.0, 0.6 * lies * ( 1.0 - away ) );
		nearOpen = mix( nearOpen, 1.0, lies );
		shine = mix( shine, 0.8, lies );
		landThrough *= 1.0 - lies;
	}
	#endif

	landNormal = normalize( N + bump );
	landRough = clamp( rough, 0.2, 1.0 );
	landLight *= open;
	landSun *= mix( mix( 0.45, 1.0, smoothstep( 0.1, 0.7, nearOpen ) ), farSun, away );
	landShine = shine * smoothstep( 0.1, 0.6, open );
	#ifdef USE_COLOR_ALPHA
		landLight *= vColor.r;
	#endif
	diffuseColor.rgb = color;
	diffuseColor.a = 1.0;
}
`;
}

export interface LandCode {
  declarations: string;
  surface: string;
  /** Uniforms of the place's own code. */
  uniforms: Record<string, { value: unknown }>;
  /** Differs whenever the code does. */
  key: string;
}

/** The ground shader of a place. `tideline` as in the plan, `extra` when the land has masks of the place's own. */
export function landCode(plan: TerrainPlan, tideline: number, extra: boolean, uniforms: LandCode['uniforms'] = {}): LandCode {
  const code = { declarations: declarations(plan) + (plan.shader?.declarations ?? ''), surface: surface(plan, tideline, extra) };
  let hash = 5381;
  for (const c of code.declarations + code.surface) hash = (Math.imul(hash, 33) ^ c.charCodeAt(0)) >>> 0;
  return { ...code, uniforms, key: hash.toString(36) };
}

/**
 * One material for everything between the road and the horizon. It reads the world position only, so any mesh that
 * lies on the land may wear it. Vertex colour (red) darkens the ambient light. With LAND_FAR defined it leaves out the
 * ground one walks on: for pieces of land that lie beyond `uLandRange.y` as a whole. `code` is asked for when the material
 * is drawn for the first time.
 */
export function createTerrainMaterial(uniforms: TerrainUniforms, code: () => LandCode, defines: Record<string, string> = {}): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, vertexColors: true });
  material.name = 'ground';
  material.defines = { ...material.defines, LAND_PATCH: '1.35', OWN_SKY: '', ...defines };
  material.onBeforeCompile = (shader) => {
    const { declarations, surface, uniforms: own } = code();
    Object.assign(shader.uniforms, uniforms, own);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLand;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvLand = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
    const lights = ShaderChunk.lights_fragment_begin.replace(
      'getDirectionalLightInfo( directionalLight, directLight );',
      'getDirectionalLightInfo( directionalLight, directLight );\n\t\tdirectLight.color *= landSun;',
    );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${declarations}`)
      .replace('#include <map_fragment>', () => surface)
      .replace('#include <color_fragment>', '')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = landRough;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize( ( viewMatrix * vec4( landNormal, 0.0 ) ).xyz );')
      .replace(
        '#include <lights_physical_fragment>',
        `#include <lights_physical_fragment>
	material.specularColor *= landShine;
	material.specularColorBlended *= landShine;
	material.specularF90 = landShine;`,
      )
      .replace('#include <lights_fragment_begin>', lights)
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
	#if NUM_DIR_LIGHTS > 0
	{
		// Leaves let light through: soft edges of the shade, and a glow when the sun stands behind the trees.
		float lit = dot( geometryNormal, directLight.direction );
		float wrap = max( ( lit + 0.45 ) / 1.45, 0.0 ) - max( lit, 0.0 );
		float glow = pow( max( dot( - geometryViewDir, directLight.direction ), 0.0 ), 4.0 );
		reflectedLight.directDiffuse += directLight.color * landThrough * RECIPROCAL_PI * ( 0.35 * wrap + 0.55 * glow * wrap );
	}
	#endif`,
      )
      .replace(
        '#include <aomap_fragment>',
        `reflectedLight.indirectDiffuse *= computeMultiBounceOcclusion( landLight, material.diffuseContribution );
	reflectedLight.indirectSpecular *= landLight * landLight;`,
      );
  };
  material.customProgramCacheKey = () => `terrain-${code().key}-${JSON.stringify(material.defines)}`;
  return material;
}
