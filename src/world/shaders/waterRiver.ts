import type { RiverPlan } from '../plans/water';
import { WATER_GROUND, WATER_PARS, WATER_TOOLS, num, sunOnWaves, vec } from './waterCommon';
import { COURSE_TURN } from './waterCourse';

/** Height of the land from the two maps of the bed. Wants uNear, uNearArea, uFar and uFarArea. */
const LAND = /* glsl */ `
float landAt( vec2 p ) {
	vec2 uv = ( p - uNearArea.xy ) * uNearArea.zw;
	if ( all( greaterThan( uv, vec2( 0.0 ) ) ) && all( lessThan( uv, vec2( 1.0 ) ) ) ) return textureLod( uNear, uv, 0.0 ).r;
	return textureLod( uFar, ( p - uFarArea.xy ) * uFarArea.zw, 0.0 ).r;
}
`;

/** Still water between walls: jade from below, the walls and the strip of sky from above, lanes of wind along it. */
export function riverFragment(river: RiverPlan): string {
  const boats = river.boats?.length ?? 0;
  return /* glsl */ `${WATER_PARS}
uniform sampler2D uLight;     // share of the sun and of the sky that reaches the ground, same area as uNear
uniform sampler2D uCourse;    // cosine and sine of the way along the river, offset from its middle
uniform float uSkyPower;      // strength of the sky as a light
uniform float uRun;           // metres the current has gone, within a turn of the map
${boats ? `uniform vec4 uBoats[ ${boats} ];   // x, z and heading of every boat under way` : ''}
${WATER_TOOLS}${LAND}
/** The wall that a ray from the water meets: its colour, and in \`hidden\` how much of the sky it covers. */
vec3 wallIn( vec2 p, vec3 ray, float soft, vec3 sunlight, vec3 skylight, out float hidden ) {
	float t = 5.0, before = 0.0, last = 5.0, least = 1e3, where = 5.0;
	#if WATER > 1
		const int STEPS = 26; const float GROW = 1.28;
	#else
		const int STEPS = 14; const float GROW = 1.55;
	#endif
	for ( int i = 0; i < STEPS; i ++ ) {
		float over = ray.y * t - landAt( p + ray.xz * t );
		if ( over / t < least ) {
			least = over / t;
			where = over < 0.0 && i > 0 ? mix( before, t, last / max( last - over, 1e-3 ) ) : t;
		}
		if ( over < - soft * t ) break;
		last = over;
		before = t;
		t *= GROW;
	}
	hidden = smoothstep( soft, - soft, least );
	if ( hidden <= 0.0 ) return vec3( 0.0 );
	vec2 q = p + ray.xz * where;
	const float E = 9.0;
	vec3 n = normalize( vec3( landAt( q - vec2( E, 0.0 ) ) - landAt( q + vec2( E, 0.0 ) ), 2.0 * E, landAt( q - vec2( 0.0, E ) ) - landAt( q + vec2( 0.0, E ) ) ) );
	vec2 uv = ( q - uNearArea.xy ) * uNearArea.zw;
	vec2 open = all( greaterThan( uv, vec2( 0.0 ) ) ) && all( lessThan( uv, vec2( 1.0 ) ) ) ? textureLod( uLight, uv, 0.0 ).rg : vec2( 1.0 );
	// Strata and plants: enough to break up the colour, never sharper than still water shows them.
	float grain = textureLod( uFoam, vec2( q.x + q.y, ray.y * where * 2.2 ) / 310.0, 3.0 ).g;
	vec3 wall = mix( ${vec(river.walls.rock)}, ${vec(river.walls.green)}, smoothstep( 0.5, 0.78, n.y + 0.25 * grain - 0.12 ) ) * ( 0.65 + 0.7 * grain );
	wall *= RECIPROCAL_PI * ( sunlight * open.r * max( dot( n, airSun ), 0.0 ) + skylight * open.g * ( 0.6 + 0.4 * n.y ) );
	return airPerspective( wall, ray * where );
}

void main() {
${WATER_GROUND}
	vec2 open = inside > 0.0 ? mix( vec2( 1.0 ), texture( uLight, near ).rg, inside ) : vec2( 1.0 );
	#ifdef FOG_EXP2
		if ( airLandOn ) open.r = airLandLit( vec3( p.x, 0.0, p.y ), 0.0 );
	#endif

	// ---- the surface: lanes that the wind draws along the canyon, smooth water between them
	vec4 way = texture( uCourse, near );
	float along = atan( way.y, way.x ) * ${num(COURSE_TURN / (Math.PI * 2))} - uRun;
	float aside = way.z * ${num((river.width ?? 80) * 0.5)};
	#define laneAt( length, width ) textureGrad( uFoam, vec2( along / length, aside / width ), vec2( foot / length, 0.0 ), vec2( 0.0, foot / width ) )
	vec4 lanes = laneAt( ${num(COURSE_TURN)}, 150.0 );
	vec4 threads = laneAt( ${num(COURSE_TURN / 2)}, 61.0 );
	vec4 broad = texture( uFoam, ( p + uDrift * 0.4 ) / 1300.0 );
	float ruffled = smoothstep( 0.3, 0.85, lanes.a * 0.55 + threads.a * 0.3 + ( broad.b - 0.5 ) * 0.8 + 0.12 );
	float wind = uWind * mix( 0.3, 1.7, ruffled );
	vec2 slope = vec2( 0.0 );
	float rough = 0.0022 * wind;
	addWaves( p, 27.0, uLoop.z, vec2( 0.819, 0.574 ), 0.05 * wind, foot, slope, rough );
	#if WATER > 0
		addWaves( p, 6.1, uLoop.w, vec2( 0.574, - 0.819 ), 0.085 * wind, foot, slope, rough );
	#else
		rough += 0.007 * wind;
	#endif
	float churn = 0.0;
${boats ? /* glsl */ `	for ( int i = 0; i < ${boats}; i ++ ) {
		// The two arms of the wake open by a third of the way behind the boat, however fast it goes.
		vec4 boat = uBoats[ i ];
		vec2 off = p - boat.xy;
		float behind = - dot( off, boat.zw ), side = dot( off, vec2( - boat.w, boat.z ) );
		if ( behind < - 6.0 || behind > 420.0 ) continue;
		float reach = 0.7 + 0.022 * behind + 0.5 * foot;
		float arm = ( abs( side ) - 0.34 * behind - 1.6 ) / reach;
		float power = smoothstep( - 6.0, 4.0, behind ) * exp( - behind / 130.0 );
		float ridge = exp( - arm * arm ) * power;
		slope += normalize( vec2( - boat.w, boat.z ) * sign( side ) + boat.zw * 0.35 ) * ridge * 0.34 * sin( arm * 2.4 + 0.6 );
		rough += ridge * 0.02;
		churn += exp( - side * side / ( 1.6 + 0.04 * behind ) ) * step( 0.0, behind ) * exp( - behind / 55.0 ) + ridge * 0.5 * exp( - behind / 40.0 );
	}
` : ''}
	slope *= smoothstep( 0.0, 1.2, depth + 0.25 );
	vec3 n = normalize( vec3( - slope.x, 1.0, - slope.y ) );
	float facing = max( - dot( n, dir ), 0.015 );
	float sigma = sqrt( rough * 0.5 );

	vec3 sunlight = vec3( 0.0 );
	#if NUM_DIR_LIGHTS > 0
		sunlight = directionalLights[ 0 ].color * airSunlight( vec3( p.x, 0.0, p.y ) );
	#endif
	float sunHeight = max( airSun.y, 0.0 );
	vec3 skylight = PI * textureLod( uSky, vec3( 0.0, 1.0, 0.0 ), uSkyLod ).rgb * uSkyPower;
	#if NUM_HEMI_LIGHTS > 0
		skylight += hemisphereLights[ 0 ].skyColor;
	#endif

	// ---- what it mirrors: walls first, sky above them
	float fresnel = 0.02 + 0.98 * pow( 1.0 - facing, 5.0 * exp( - 2.69 * sigma ) ) / ( 1.0 + 22.7 * pow( sigma, 1.5 ) );
	vec3 mirror = reflect( dir, n );
	mirror.y = abs( mirror.y ) + 2.4 * sigma * exp( - 2.0 * facing );
	mirror = normalize( mirror );
	float blur = sqrt( sqrt( rough ) );
	vec3 sky = textureLod( uSky, mirror, uSkyLod * blur * ( 2.0 - blur ) ).rgb;
	float hidden;
	vec3 wall = wallIn( p, mirror, 0.012 + sigma * 1.5, sunlight, skylight, hidden );
	sky = mix( sky, wall, hidden );

	// ---- light that comes back out of the water
	float bent = sqrt( 1.0 - ( 1.0 - facing * facing ) * 0.5625 );
	vec3 through = exp( - uClear * depth * ( 1.05 + 1.0 / bent ) );
	// The sunny walls throw some of their light down into the shade.
	vec3 light = RECIPROCAL_PI * ( sunlight * ( sunHeight * open.r + 0.05 * ( 1.0 - open.g ) ) + skylight * open.g );
	// The minerals drift in long veils, and ruffled water looks a little paler than smooth.
	float cloudy = 0.45 * lanes.g + 0.3 * broad.g + 0.25 * ruffled;
	vec3 body = uDeep * mix( vec3( 0.72, 0.82, 0.86 ), vec3( 1.3, 1.16, 1.1 ), cloudy );
	body = light * ( ${vec(river.bed)} * ( 0.7 + 0.5 * threads.g ) * through + body * ( 1.0 - through ) );
	body = mix( body, light * vec3( 0.62, 0.7, 0.68 ), min( churn, 1.0 ) * smoothstep( 0.25, 0.7, threads.r + churn * 0.5 ) * 0.8 );

	vec3 color = body * ( 1.0 - fresnel ) + sky * fresnel;
	sunlight *= open.r;

${sunOnWaves(0.6)}
	float cover = smoothstep( 0.0, 0.4, depth );
	if ( cover < 0.004 ) discard;
	gl_FragColor = vec4( color, cover );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}
`;
}

/** Bakes what `uLight` holds: does the sun reach this place on the ground or the water, and how much of the sky. */
export const RIVER_LIGHT = /* glsl */ `
varying vec2 vUv;
uniform sampler2D uNear;
uniform sampler2D uFar;
uniform vec4 uNearArea;
uniform vec4 uFarArea;
uniform vec3 uSun;
${LAND}
void main() {
	vec2 p = uNearArea.xy + vUv / uNearArea.zw;
	float eye = max( landAt( p ), 0.0 ) + 1.5;
	float clear = 1.0;
	for ( float t = 9.0; t < 5000.0; t *= 1.2 ) clear = min( clear, ( eye + uSun.y * t - landAt( p + uSun.xz * t ) ) / t );
	float sky = 0.0;
	for ( int i = 0; i < 12; i ++ ) {
		float a = ( float( i ) + 0.5 ) * 0.5235988, highest = 0.0;
		vec2 way = vec2( cos( a ), sin( a ) );
		for ( float t = 14.0; t < 2600.0; t *= 1.6 ) highest = max( highest, ( landAt( p + way * t ) - eye ) / t );
		sky += 1.0 / ( 1.0 + highest * highest );
	}
	gl_FragColor = vec4( smoothstep( - 0.004, 0.018, clear ), sky / 12.0, 0.0, 1.0 );
}
`;
