/**
 * Film response and colour grade. The composite pass and the direct-to-screen path use the same code, so the image
 * keeps its look when post-processing is off.
 *
 * Each channel follows x^c / (x^c + k): a soft toe, a long shoulder that never clips. On its own that bends hues
 * (blue skies turn cyan, orange turns yellow), so part of the original hue is put back between the darkest and the
 * brightest channel. Input is exposed scene light, output is linear display light 0..1.
 */
export const FILM_TONE = /* glsl */ `
vec3 filmGrade( vec3 light, vec4 gain, vec4 shade, vec4 shine ) {
	vec3 x = max( light, 0.0 ) * gain.rgb;
	vec3 p = pow( x, vec3( gain.w ) );
	p /= p + shine.w;
	float lo = min( x.r, min( x.g, x.b ) );
	float hi = max( x.r, max( x.g, x.b ) );
	float a = min( p.r, min( p.g, p.b ) );
	float b = max( p.r, max( p.g, p.b ) );
	vec3 kept = a + ( b - a ) * ( x - lo ) / max( hi - lo, 1e-5 );
	vec3 c = mix( p, kept, 0.6 );
	float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
	c = mix( vec3( l ), c, shade.w );
	c *= mix( shade.rgb, shine.rgb, sqrt( l ) );
	return clamp( c, 0.0, 1.0 );
}
`;

/** Neutral values for materials that are drawn without air (menus, garage) straight to the screen. */
export const FILM_NEUTRAL = 'vec4( 1.0, 1.0, 1.0, 1.28 ), vec4( 1.0 ), vec4( 1.0, 1.0, 1.0, 0.507 )';

/** Constant of the curve that maps middle grey onto itself for a given contrast. */
export function filmMid(contrast: number): number {
  return Math.pow(0.18, contrast) * (1 / 0.18 - 1);
}
