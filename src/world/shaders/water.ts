import type { RGB, SeaPlan } from '../plans/water';
import { WATER_GROUND, WATER_PARS, WATER_TOOLS, num, sunOnWaves, vec } from './waterCommon';
import { reefParts } from './waterReef';

const LAGOON_PARS = /* glsl */ `uniform vec3 uLagoon;
uniform vec3 uMurk;           // light sent back by the lagoon itself
`;

/** Turns the layers of waves so that they run towards this azimuth; the tile itself runs west. */
function turner(towards: number): (x: number, y: number) => string {
  const a = (towards * Math.PI) / 180;
  const c = -Math.sin(a);
  const s = -Math.cos(a);
  const round = (v: number): number => Math.round(v * 1000) / 1000;
  return (x, y) => vec([round(x * c - y * s), round(x * s + y * c)]);
}

const NO_LAGOON = { bed: [0, 0, 0], slopes: [0, 0, 0] } satisfies Record<string, RGB>;

/** The sea of one plan. What a place chooses is compiled in, so nothing is paid for what it does not have. */
export function seaFragment(sea: SeaPlan): string {
  const turn = turner(sea.towards ?? 270);
  const [near, far] = sea.surf?.sand ?? [20, 82];
  const rock = sea.surf?.rock ?? 1;
  const lagoon = sea.lagoon ?? NO_LAGOON;
  const reef = sea.reef ? reefParts(sea.reef, sea.bed) : null;
  return /* glsl */ `${WATER_PARS}${LAGOON_PARS}${WATER_TOOLS}${reef?.pars ?? ''}
void main() {
${WATER_GROUND}	float sand = bed.z, calm = bed.w;

	// Wind reaches the water in patches: darker and rougher where it touches, bright and smooth in between.
	vec4 broad = texture( uFoam, ( p + uDrift * 0.6 ) / 3400.0 );
	vec4 mid = texture( uFoam, vec2( p.y - 0.4 * p.x, p.x + 0.4 * p.y ) / 1150.0 + uDrift.yx / 1900.0 );
	float gust = broad.b * 0.6 + mid.b * 0.4;
	float slick = smoothstep( 0.5, 1.0, mid.a * 0.65 + broad.a * 0.45 );
	float wind = uWind * mix( 0.72, 1.28, gust ) * mix( 1.0, 0.6, slick ) * mix( 1.0, 0.16, calm );

	vec2 slope = vec2( 0.0 );
	float rough = 0.0028 * wind;
	float swell = mix( 1.0, 0.1, calm ) * uWind;
	float ripple = addWaves( p, 27.0, uLoop.z, ${turn(0.819, 0.574)}, 0.098 * wind, foot, slope, rough );
	float crests = addWaves( p, 118.0, uLoop.y, ${turn(0.966, -0.259)}, 0.07 * mix( wind, swell, 0.5 ), foot, slope, rough );
	#if WATER > 0
		addWaves( p, 560.0, uLoop.x, ${turn(0.996, 0.087)}, 0.042 * swell, foot, slope, rough );
		addWaves( p, 6.1, uLoop.w, ${turn(0.574, -0.819)}, 0.085 * wind, foot, slope, rough );
	#else
		rough += 0.0085 * wind;
	#endif
	// Waves grow steeper and shorter where they feel the bottom, and die in the last metres.
	slope *= smoothstep( 0.0, 1.2, depth + 0.25 );

	vec3 n = normalize( vec3( - slope.x, 1.0, - slope.y ) );
	float facing = max( - dot( n, dir ), 0.015 );
	float sigma = sqrt( rough * 0.5 );

	vec3 sunlight = vec3( 0.0 );
	#if NUM_DIR_LIGHTS > 0
		sunlight = directionalLights[ 0 ].color * airSunlight( vec3( p.x, 0.0, p.y ) );
		#ifdef FOG_EXP2
			sunlight *= airLandSun( vec3( p.x, 0.0, p.y ) );
		#endif
	#endif
	float sunHeight = max( airSun.y, 0.0 );
	vec3 skylight = PI * textureLod( uSky, vec3( 0.0, 1.0, 0.0 ), uSkyLod ).rgb;
	vec3 light = ( sunlight * sunHeight + skylight ) * RECIPROCAL_PI;

	// ---- what the water mirrors
	float fresnel = 0.02 + 0.98 * pow( 1.0 - facing, 5.0 * exp( - 2.69 * sigma ) ) / ( 1.0 + 22.7 * pow( sigma, 1.5 ) );
	vec3 mirror = reflect( dir, n );
	// At a low angle only the sides that lean towards the eye are seen, and they mirror the sky higher up.
	mirror.y = abs( mirror.y ) + 2.4 * sigma * exp( - 2.0 * facing );
	mirror = normalize( mirror );
	float blur = sqrt( sqrt( rough ) );
	vec3 sky = textureLod( uSky, mirror, uSkyLod * blur * ( 2.0 - blur ) ).rgb;
	// Clouds would grey the blurred reflection; only the side of the sun keeps its warm colours.
	float sunward = smoothstep( 0.1, 0.95, dot( normalize( dir.xz ), normalize( airSun.xz ) ) );
	sky *= mix( ${vec(sea.mirror ?? [0.66, 0.9, 1.12])}, vec3( 1.0 ), max( sunward, calm * 0.6 ) );
	if ( calm > 0.0 ) {
		// The mountains round the lagoon stand on their heads in it.
		vec2 hill = texture( uHills, vec2( atan( mirror.z, mirror.x ) * 0.15915494, 0.5 ) ).rg;
		float soft = 0.03 + sigma * 1.6;
		float below = smoothstep( hill.x + soft, hill.x - soft, mirror.y / max( length( mirror.xz ), 1e-3 ) );
		vec3 slopes = airPerspective( ${vec(lagoon.slopes)} * light * 1.6, mirror * hill.y );
		sky = mix( sky, slopes, below * calm );
	}

	// ---- light that comes back out of the water
	vec3 k = mix( uClear + ${vec(sea.stirred ?? [0, 0, 0])} * sand * exp( - shore * 0.02 ), uLagoon, calm );
	float bent = sqrt( 1.0 - ( 1.0 - facing * facing ) * 0.5625 );
	vec3 through = exp( - k * depth * ( 1.05 + 1.0 / bent ) );
	vec3 bottom = vec3( 0.0 );
	if ( through.b > 0.004 ) {
		float ground = foamAt( p, 210.0 ).g;
		bottom = mix( ${vec(sea.bed.rock)}, ${vec(sea.bed.sand)}, clamp( sand + ( 1.0 - sand ) * smoothstep( 0.55, 0.9, ground ) * 0.7, 0.0, 1.0 ) );
		bottom *= mix( 1.0, 0.5 + 0.7 * ground, 0.6 );
		bottom = mix( bottom, ${vec(lagoon.bed)} * ( 0.7 + 0.5 * ground ), calm );
	}
	vec3 body = light * ( bottom * through + mix( uDeep * ( 0.85 + 0.3 * broad.g ), uMurk, calm ) * ( 1.0 - through ) );
${reef?.body ?? ''}
	vec3 color = body * ( 1.0 - fresnel ) + sky * fresnel;

${sunOnWaves(sea.glitter)}${reef?.veil ?? ''}
	// ---- foam
	float foam = 0.0;
	#if WATER > 0
		if ( shore < 130.0 && bed.x < 0.5 && calm < 0.99 ) {
			vec4 along = foamAt( p, 260.0 );
			// Surf on sand: crests run in, break at their own distance and drag a carpet of foam behind them.
			float wave = shore / 21.0 + uClock / 7.2 + along.g * 1.3;
			float crest = floor( wave ), behind = wave - crest;
			float reach = ${num(near)} + ${num(far - near)} * foamAt( p + crest * 122.0, 330.0 ).g;
			float broken = 1.0 - smoothstep( reach * 0.55, reach, shore );
			float surf = broken * smoothstep( 0.0, 0.05, behind ) * ( 1.15 * exp( - behind * 5.5 ) + 0.34 * exp( - behind * 1.6 ) );
			float wash = 1.4 + 1.6 * sin( uClock * 0.87 + along.r * 9.0 + p.x * 0.02 );
			surf = max( surf, smoothstep( 1.6, 0.0, abs( shore - wash ) ) * 0.9 );
			// Rocks: a restless white hem and torn patches that drift out.
			float beat = 0.62 + 0.38 * sin( uClock * 0.95 + along.g * 14.0 );
			float hem = 1.25 * exp( - shore / ( ${num(1.6 * rock)} + ${num(5.5 * rock)} * along.g * beat ) ) + ${num(0.5 * rock)} * exp( - shore / ${num(24 * rock)} ) * smoothstep( 0.45, 0.8, along.r + 0.3 * along.g );
			foam = mix( hem, surf, sand ) * ( 1.0 - calm );
		}
		// Whitecaps: the highest crests tip over where the wind is strongest.
		float tipping = crests * 0.75 + ripple * 0.3 + ( wind - 1.0 ) * 0.35;
		foam = max( foam, smoothstep( 0.62, 0.95, tipping ) * 0.9 * ( 1.0 - calm ) * smoothstep( 40.0, 160.0, shore ) );
		if ( foam > 0.004 ) {
			// Thin foam breaks up into lace, thick foam closes; far away only its share of the surface is left.
			float lace = foamAt( p + slope * 0.85 + uDrift * 0.14, 17.0 ).r;
			float fine = mix( lace, 0.45, smoothstep( 1.5, 9.0, foot ) );
			foam = min( foam * smoothstep( 0.92 - foam, 1.5 - foam, fine + 0.2 ), 1.0 );
			color = mix( color, light * vec3( 0.72, 0.74, 0.75 ), foam * 0.94 );
		}
	#endif

	// The water line melts into wet sand and rock instead of cutting them.
	float cover = max( ${reef ? 'veil' : 'smoothstep( 0.0, 0.4, depth )'}, foam );
	if ( cover < 0.004 ) discard;
	gl_FragColor = vec4( color, cover );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}
`;
}
