/**
 * Shaders that build the clouds once at load time.
 *
 *  1. NOISE   a small tileable 3D texture of billows
 *  2. FIELD   a volume of signed distances to deliberately placed clouds: clusters of turrets for towering cumulus,
 *             flat pads for the broken layer above the mountains. Placing shapes instead of thresholding noise is what
 *             gives real silhouettes, flat bases and clear gaps.
 *  3. MARCH   the view from the road, ray marched through that volume with the billows carved into its surface
 *
 * Units are kilometres; x and z are the axes of the world, the camera sits above the origin.
 */

/** Horizontal reach of the volume and the distance over which its cells start to widen. */
export const FIELD_REACH = 62;
export const FIELD_CORE = 14;
export const FIELD_LOW = 0.35;

const HASH = /* glsl */ `
uvec3 pcg( uvec3 v ) {
	v = v * 1664525u + 1013904223u;
	v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
	v ^= v >> 16u;
	v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
	return v;
}
vec3 random3( ivec3 p ) { return vec3( pcg( uvec3( p + 4096 ) ) ) * ( 1.0 / 4294967295.0 ); }
`;

export const NOISE_FRAGMENT = /* glsl */ `
varying vec2 vUv;
uniform float uSlice;
${HASH}

ivec3 wrap( ivec3 p, int period ) { return ( ( p % period ) + period ) % period; }

/** 1 at a feature point, 0 far away: round heads with sharp creases between them. */
float billow( vec3 uvw, int cells ) {
	vec3 p = uvw * float( cells );
	ivec3 i = ivec3( floor( p ) );
	vec3 f = p - vec3( i );
	float d = 9.0;
	for ( int z = - 1; z <= 1; z ++ ) for ( int y = - 1; y <= 1; y ++ ) for ( int x = - 1; x <= 1; x ++ ) {
		ivec3 o = ivec3( x, y, z );
		vec3 r = vec3( o ) + random3( wrap( i + o, cells ) + cells * 17 ) - f;
		d = min( d, dot( r, r ) );
	}
	return clamp( 1.0 - sqrt( d ), 0.0, 1.0 );
}

float value( vec3 uvw, int cells ) {
	vec3 p = uvw * float( cells );
	ivec3 i = ivec3( floor( p ) );
	vec3 f = p - vec3( i );
	f = f * f * f * ( f * ( f * 6.0 - 15.0 ) + 10.0 );
	float v = 0.0;
	for ( int k = 0; k < 8; k ++ ) {
		ivec3 o = ivec3( k & 1, ( k >> 1 ) & 1, k >> 2 );
		vec3 w = mix( 1.0 - f, f, vec3( o ) );
		v += w.x * w.y * w.z * random3( wrap( i + o, cells ) + cells * 31 ).x;
	}
	return v;
}

void main() {
	vec3 p = vec3( vUv, uSlice );
	float wisps = value( p, 5 ) * 0.5 + value( p, 11 ) * 0.27 + value( p, 23 ) * 0.15 + value( p, 41 ) * 0.08;
	gl_FragColor = vec4( billow( p, 4 ), billow( p, 8 ), billow( p, 17 ), wisps );
}
`;

export const FIELD_FRAGMENT = /* glsl */ `
varying vec2 vUv;
uniform float uSlice;
uniform float uTop;
uniform vec4 uTowers;   // amount, base, top, seed
uniform vec4 uSector;   // unit vector of the azimuth where towers gather, spread (radians), azimuth of the sun
uniform vec4 uDeck;     // cover, base, depth, soft
uniform vec4 uSpot;     // gap in the layer that lets the sun through: x, z, radius, strength
${HASH}

float random1( float n ) { return random3( ivec3( int( n * 8191.0 ), 7, 3 ) ).x; }

float noise2( vec2 p, int salt ) {
	vec2 i = floor( p );
	vec2 f = p - i;
	f = f * f * ( 3.0 - 2.0 * f );
	ivec3 c = ivec3( i, salt );
	return mix(
		mix( random3( c ).x, random3( c + ivec3( 1, 0, 0 ) ).x, f.x ),
		mix( random3( c + ivec3( 0, 1, 0 ) ).x, random3( c + ivec3( 1, 1, 0 ) ).x, f.x ), f.y );
}

float join( float a, float b, float k ) {
	float h = max( k - abs( a - b ), 0.0 ) / k;
	return min( a, b ) - h * h * k * 0.25;
}

/** One cumulus: turrets on a spiral, the tallest in the middle, melted together. */
float cumulus( vec3 p, vec2 centre, vec3 r, float radius, float height ) {
	vec2 offset = p.xz - centre;
	float away = length( offset );
	float reach = radius * 1.55 + 0.25;
	if ( away > reach + 1.2 ) return away - reach;
	float turn = r.x * 6.283;
	vec2 axis = vec2( cos( turn ), sin( turn ) );
	float stretch = mix( 1.0, 1.7, r.y );
	float d = 9.0;
	for ( int i = 0; i < 15; i ++ ) {
		float u = ( float( i ) + 0.5 ) / 15.0;
		float ring = sqrt( u );
		vec3 q = random3( ivec3( i, int( r.x * 9973.0 ), int( r.z * 9973.0 ) ) );
		float a = float( i ) * 2.39996 + r.z * 6.283 + ( q.z - 0.5 ) * 0.9;
		vec2 at = vec2( cos( a ), sin( a ) ) * ring * radius * 0.9;
		at = axis * dot( at, axis ) * stretch + ( at - axis * dot( at, axis ) );
		float width = radius * mix( 0.52, 0.23, ring ) * mix( 0.72, 1.28, q.x );
		float rise = height * ( 1.0 - 0.74 * pow( ring, 1.5 ) ) * mix( 0.68, 1.1, q.y );
		rise = max( rise - width, 0.04 );
		float t = clamp( ( p.y - uTowers.y ) / rise, 0.0, 1.0 );
		vec2 lean = vec2( 0.10, 0.05 ) * rise * t * t;
		vec3 v = vec3( offset - at - lean, p.y - uTowers.y - rise * t );
		d = join( d, length( v ) - width * mix( 1.08, 0.84, t ), width * 0.55 );
	}
	return d;
}

/** Distance and a typical size, which later scales the billows. */
vec2 towers( vec3 p ) {
	vec2 result = vec2( 9.0, 1.0 );
	for ( int layer = 0; layer < 2; layer ++ ) {
		float cell = layer == 0 ? 9.0 : 3.1;
		ivec2 g = ivec2( floor( p.xz / cell ) );
		for ( int y = - 1; y <= 1; y ++ ) for ( int x = - 1; x <= 1; x ++ ) {
			ivec2 id = g + ivec2( x, y );
			vec3 a = random3( ivec3( id, int( uTowers.w ) + layer * 57 ) );
			vec3 b = random3( ivec3( id, int( uTowers.w ) + layer * 57 + 900 ) );
			vec2 centre = ( vec2( id ) + 0.5 + ( a.xy - 0.5 ) * 0.72 ) * cell;
			float far = length( centre );
			vec2 heading = centre / max( far, 0.01 );
			float side = acos( clamp( dot( heading, uSector.xy ), - 1.0, 1.0 ) ) / uSector.z;
			float sector = mix( 0.22, 1.0, exp( - side * side ) );
			float bearing = atan( centre.x, - centre.y );
			float sun = abs( mod( bearing - uSector.w + 9.42478, 6.28319 ) - 3.14159 );
			float open = smoothstep( 0.16, 0.42, sun );
			float cluster = smoothstep( 0.28, 0.72, noise2( centre / 21.0 + 5.0, 11 ) );
			float chance = uTowers.x * sector * mix( 0.35, 1.25, cluster ) * smoothstep( 11.0, 18.0, far ) * ( 1.0 - smoothstep( 38.0, 52.0, far ) ) * open;
			if ( layer == 1 ) chance *= 0.75 * ( 1.0 - smoothstep( 26.0, 42.0, far ) );
			if ( a.z > chance ) continue;
			float vigour = pow( b.x, 1.8 ) * mix( 0.55, 1.0, sector );
			float radius = layer == 0 ? mix( 1.2, 3.4, vigour ) : mix( 0.45, 1.0, b.x );
			float height = layer == 0 ? mix( 1.3, uTowers.z - uTowers.y, vigour ) : radius * mix( 0.55, 1.2, b.y );
			float d = cumulus( p, centre, vec3( b.yz, a.x ), radius, height );
			if ( d < result.x + 0.4 ) result.y = mix( result.y, clamp( radius * 0.62, 0.22, 1.5 ), smoothstep( 0.4, - 0.4, d - result.x ) );
			result.x = join( result.x, d, 0.22 );
		}
	}
	// Condensation level: all bases are flat and at the same height.
	float floorGap = uTowers.y - p.y;
	result.x = - join( - result.x, - floorGap, 0.16 );
	return result;
}

/** Convection cells: 1 in the middle of a cell, 0 in the gaps between them. */
float cells( vec2 p, int salt ) {
	ivec2 i = ivec2( floor( p ) );
	vec2 f = p - vec2( i );
	float d = 9.0;
	for ( int y = - 1; y <= 1; y ++ ) for ( int x = - 1; x <= 1; x ++ ) {
		vec2 r = vec2( x, y ) + 0.1 + 0.8 * random3( ivec3( i + ivec2( x, y ), salt ) ).xy - f;
		d = min( d, dot( r, r ) );
	}
	return 1.0 - min( sqrt( d ), 1.0 );
}

/** The layer above the mountains: sheets of cells that thin out and tear open, flat below and lumpy above. */
vec2 deck( vec3 p ) {
	vec2 g = p.xz + vec2( noise2( p.xz / 3.1 + 11.0, 61 ), noise2( p.xz / 3.1 + 47.0, 67 ) ) * 1.9;
	float broad = noise2( g / 9.5 + 40.0, 23 ) * 0.62 + noise2( g / 4.1 + 90.0, 29 ) * 0.38;
	float lumps = cells( g / 2.3, 31 ) * 0.6 + cells( g / 1.05 + 7.0, 37 ) * 0.4;
	float amount = ( broad - 0.5 ) * 1.5 + ( lumps - 0.45 ) * 0.9;
	float far = length( p.xz );
	vec2 heading = p.xz / max( far, 0.01 );
	// Open sky where the towers stand, and a window for the sun that is long in the direction of the wind.
	float cover = uDeck.x - ( 1.0 - uDeck.x ) * 0.55 * smoothstep( 0.1, 0.9, dot( heading, uSector.xy ) ) * smoothstep( 2.5, 8.0, far );
	vec2 window = p.xz - uSpot.xy;
	window = vec2( dot( window, vec2( 0.944, - 0.33 ) ) / 2.4, dot( window, vec2( 0.33, 0.944 ) ) ) / uSpot.z;
	amount -= uSpot.w * exp( - dot( window, window ) ) + smoothstep( 34.0, 54.0, far );
	float s = clamp( ( amount + ( cover - 0.5 ) * 2.3 ) * 1.5, - 1.0, 1.0 );
	float half_ = uDeck.z * 0.5 * s;
	return vec2( abs( p.y - uDeck.y - half_ - uDeck.z * 0.22 * ( broad - 0.5 ) ) - half_, uDeck.z * 0.62 );
}

void main() {
	vec2 q = vUv * 2.0 - 1.0;
	float m = length( q );
	const float K = ${Math.asinh(FIELD_REACH / FIELD_CORE).toFixed(5)};
	vec2 ground = m > 1e-4 ? q / m * sinh( m * K ) * float( ${FIELD_CORE} ) : vec2( 0.0 );
	float altitude = mix( float( ${FIELD_LOW} ), uTop, pow( uSlice, 1.6 ) );
	vec3 p = vec3( ground.x, altitude, ground.y );
	vec2 a = uTowers.x > 0.0 ? towers( p ) : vec2( 9.0, 1.0 );
	vec2 b = uDeck.x > 0.0 ? deck( p ) : vec2( 9.0, 0.3 );
	vec2 both = a.x < b.x ? a : b;
	// The third value tells soft layer cloud (1) from crisp cumulus (0).
	gl_FragColor = vec4( clamp( both.x, - 2.0, 2.0 ), both.y, smoothstep( - 0.1, 0.1, a.x - b.x ), 1.0 );
}
`;

export const MARCH_FRAGMENT = /* glsl */ `
varying vec2 vUv;
uniform highp sampler3D uNoise;
uniform highp sampler3D uField;
uniform sampler2D uClear;
uniform float uTop;
uniform float uPower;       // how elevation is stretched over the rows
uniform float uPixel;       // angle of one texel of the panorama
uniform vec3 uSun;
uniform vec3 uSunLow;       // sunlight below and above the haze
uniform vec3 uSunHigh;
uniform vec3 uSkyLight;     // average radiance of the sky
uniform vec3 uGroundLight;  // light thrown back by the land
uniform vec4 uHaze;         // extinction per km rgb, scale height km
uniform vec3 uCloud;        // extinction per km, softness of layer cloud km, height of the flat bases km

const float EARTH = 6371.0;
const float PI = 3.14159265;
const float K = ${Math.asinh(FIELD_REACH / FIELD_CORE).toFixed(5)};

float altitudeOf( vec3 p ) { return p.y + dot( p.xz, p.xz ) / ( 2.0 * EARTH ); }

/** Distance to the smooth shapes, size of their billows, 1 for layer cloud. */
vec4 field( vec3 p, float altitude ) {
	float r = length( p.xz );
	vec2 q = p.xz / max( r, 1e-3 ) * asinh( r / float( ${FIELD_CORE} ) ) / K;
	float w = pow( clamp( ( altitude - float( ${FIELD_LOW} ) ) / ( uTop - float( ${FIELD_LOW} ) ), 0.0, 1.0 ), 1.0 / 1.6 );
	return textureLod( uField, vec3( q * 0.5 + 0.5, w ), 0.0 );
}

/** The explicit level keeps detail that a texel of the panorama cannot hold from turning into dots. */
vec4 billows( vec3 q, float period, float footprint ) {
	float cells = float( textureSize( uNoise, 0 ).x );
	return textureLod( uNoise, q / period, max( 0.0, log2( footprint * cells / period ) ) );
}

float crease;

/** Distance to the billowed surface, negative inside. */
float surface( vec3 p, float altitude, vec4 f, float footprint, bool fine ) {
	vec3 q = vec3( p.x, altitude * 1.05, p.z );
	float size = f.g;
	vec4 n = billows( q, 5.2, footprint );
	// Billows grow out of a cloud; away from it they fade, otherwise crumbs would float in the open sky.
	float hold = 1.0 - smoothstep( 0.12, mix( 0.5, 0.34, f.b ), f.r / size );
	float d = f.r + ( 0.47 - n.r * 0.6 - n.g * 0.4 ) * size * mix( 0.95, 0.8, f.b ) * hold;
	crease = n.g;
	if ( fine && d < size * 0.6 ) {
		vec4 m = billows( q.zxy + 0.41, 1.21, footprint );
		vec4 k = billows( q.yzx + 0.11, 0.29, footprint );
		float bumps = m.r * 0.5 + m.g * 0.32 + m.b * 0.18;
		float crisp = ( 0.45 - bumps ) * ( 0.1 + 0.32 * min( size, 0.85 ) ) + ( 0.45 - k.r * 0.6 - k.g * 0.4 ) * ( 0.035 + 0.06 * min( size, 0.7 ) );
		float torn = ( 0.5 - m.a ) * 0.62 * size + ( 0.47 - k.a * 0.6 - k.g * 0.4 ) * 0.2 * size;
		d += mix( crisp, torn, f.b ) * hold;
		crease = mix( crease, bumps, 0.6 );
	}
	// Cumulus starts where rising air condenses: the bases stay flat whatever the billows do.
	float base = uCloud.z - altitude + ( 0.5 - n.a ) * 0.12;
	return mix( max( d, base ), d, f.b );
}

/** Where a ray from the road reaches an altitude, over the curved earth. */
float reachOf( vec3 dir, float start, float altitude ) {
	float a = ( 1.0 - dir.y * dir.y ) / ( 2.0 * EARTH );
	float c = altitude - start;
	return 2.0 * c / max( dir.y + sqrt( max( dir.y * dir.y + 4.0 * a * c, 0.0 ) ), 1e-5 );
}

float layerDensity( float from, float rise, float height ) {
	float k = clamp( rise / height, - 30.0, 30.0 );
	return exp( - from / height ) * ( abs( k ) > 1e-3 ? ( 1.0 - exp( - k ) ) / k : 1.0 );
}

float phase( float nu, float g ) {
	float q = 1.0 + g * g - 2.0 * g * nu;
	return ( 1.0 - g * g ) / ( 4.0 * PI * q * sqrt( q ) );
}

vec3 clearSky( vec3 dir, float nu ) {
	float v = sqrt( asin( clamp( dir.y, 0.0, 1.0 ) ) * 2.0 / PI );
	vec2 level = normalize( dir.xz + vec2( 1e-5, 0.0 ) );
	float u = acos( clamp( dot( level, normalize( uSun.xz ) ), - 1.0, 1.0 ) ) / PI;
	vec2 size = vec2( textureSize( uClear, 0 ) );
	vec2 at = vec2( u * ( size.x * 0.5 - 1.0 ) + 0.5, v * ( size.y - 1.0 ) + 0.5 ) / size;
	return texture( uClear, at ).rgb + texture( uClear, at + vec2( 0.5, 0.0 ) ).rgb * phase( nu, 0.74 );
}

void main() {
	float azimuth = vUv.x * 2.0 * PI;
	float elevation = 0.5 * PI * pow( vUv.y, uPower );
	vec3 dir = vec3( cos( elevation ) * cos( azimuth ), sin( elevation ), cos( elevation ) * sin( azimuth ) );
	float nu = dot( dir, uSun );
	vec3 eye = vec3( 0.0, 0.17, 0.0 );

	float t = reachOf( dir, eye.y, float( ${FIELD_LOW} ) );
	float end = min( reachOf( dir, eye.y, uTop ), float( ${FIELD_REACH} ) );

	// Scattered light by order: every order spreads wider and is dimmed less by the cloud in front of it.
	vec3 lobes = vec3(
		mix( phase( nu, - 0.2 ), phase( nu, 0.82 ), 0.72 ),
		mix( phase( nu, - 0.12 ), phase( nu, 0.45 ), 0.7 ) * 1.5,
		0.0795775 * 2.4 );

	vec3 light = vec3( 0.0 );
	float through = 1.0, reached = 0.0, weight = 0.0, last = t;

	for ( int i = 0; i < 190 && t < end && through > 0.008; i ++ ) {
		vec3 p = eye + dir * t;
		float altitude = altitudeOf( p );
		vec4 f = field( p, altitude );
		float footprint = t * uPixel;
		float least = max( 0.012, footprint * 1.1 );
		float margin = f.r - f.g * 0.85;
		if ( margin > 0.0 ) {
			last = t;
			t += max( margin * 0.9, least );
			continue;
		}
		float d = surface( p, altitude, f, footprint, true );
		if ( d > 0.0 ) {
			last = t;
			t += max( d * 0.5, least );
			continue;
		}
		// Find the surface between the last point outside and this one, then walk in with growing steps.
		float inside = t;
		for ( int k = 0; k < 4; k ++ ) {
			float m = 0.5 * ( last + inside );
			p = eye + dir * m;
			altitude = altitudeOf( p );
			if ( surface( p, altitude, field( p, altitude ), footprint, true ) > 0.0 ) last = m; else inside = m;
		}
		t = inside;
		float stride = max( 0.014, footprint * 0.45 );
		for ( int k = 0; k < 22 && through > 0.008; k ++ ) {
			p = eye + dir * ( t + stride * 0.5 );
			altitude = altitudeOf( p );
			f = field( p, altitude );
			d = surface( p, altitude, f, footprint, true );
			float shade = crease;
			t += stride;
			if ( d > 0.0 ) break;
			float soft = max( mix( 0.05, uCloud.y, f.b ), footprint * 1.2 );
			float extinction = uCloud.x * smoothstep( 0.0, soft, - d ) * mix( 1.0, 0.7, f.b );

			float optical = 0.0;
			float walk = 0.0;
			float leg = 0.035 + footprint * 0.4;
			for ( int j = 0; j < 8; j ++ ) {
				vec3 s = p + uSun * ( walk + leg * 0.5 );
				float high = altitudeOf( s );
				if ( high > uTop ) break;
				vec4 g = field( s, high );
				float e = g.r - g.g * 0.85 > 0.0 ? 1.0 : surface( s, high, g, max( footprint, leg * 0.25 ), j < 3 );
				optical += smoothstep( 0.0, soft + leg * 0.5, - e ) * mix( 1.0, 0.8, g.b ) * leg;
				walk += leg;
				leg *= 1.75;
			}
			optical *= uCloud.x * 0.75;

			vec3 over = p + vec3( 0.0, 0.32, 0.0 );
			vec4 g = field( over, altitude + 0.32 );
			float open = clamp( 0.45 + g.r * 1.25, 0.0, 1.0 );
			vec3 sun = mix( uSunLow, uSunHigh, 1.0 - exp( - altitude / 2.2 ) );
			vec3 orders = lobes * exp( - optical * vec3( 1.0, 0.3, 0.07 ) );
			vec3 glow = sun * ( orders.x + orders.y + orders.z ) * ( 1.0 - 0.45 * exp( - optical * 3.0 ) );
			vec3 ambient = ( uSkyLight * mix( 0.22, 1.15, open ) + uGroundLight * mix( 1.0, 0.45, open ) ) * mix( 0.55, 1.35, shade );
			float gone = 1.0 - exp( - extinction * stride );
			light += through * gone * ( glow + ambient );
			reached += through * gone * t;
			weight += through * gone;
			through *= 1.0 - gone;
			stride = min( stride * 1.32, 0.3 );
		}
		last = t;
	}

	float alpha = 1.0 - through;
	if ( weight > 0.0 ) {
		// Haze between here and the cloud.
		float far = reached / weight;
		float rise = altitudeOf( eye + dir * far ) - eye.y;
		vec3 air = exp( - far * ( uHaze.rgb * layerDensity( eye.y, rise, uHaze.a ) + vec3( 0.0058, 0.0136, 0.0331 ) * layerDensity( eye.y, rise, 8.0 ) ) );
		light = light * air + clearSky( dir, nu ) * ( 1.0 - air ) * alpha;
	}
	gl_FragColor = vec4( light, alpha );
}
`;
