/**
 * GLSL shared by the materials of the car. Every vertex carries `aInfo` = (look, occlusion, extra, extra) in 0..255:
 * a row of the look table or a lamp number, the baked ambient occlusion, and two values that each material defines.
 */
export const INFO_VERTEX_PARS = /* glsl */ `
#include <common>
attribute vec4 aInfo;
flat varying float vLook;
varying vec4 vPart;
`;

export const INFO_VERTEX = /* glsl */ `
#include <uv_vertex>
// What stands above these bits names a part that moves, see moves.ts.
vLook = mod( aInfo.x, 32.0 );
vPart = vec4( uv, aInfo.yz / 255.0 );
`;

export const INFO_FRAGMENT_PARS = /* glsl */ `
#include <common>
flat varying float vLook;
varying vec4 vPart;

/** Tangent and bitangent in view space from the texture coordinates, as three.js does it for normal maps. */
mat3 partFrame( vec3 eye, vec3 n, vec2 st ) {
	vec3 q0 = dFdx( eye );
	vec3 q1 = dFdy( eye );
	vec2 st0 = dFdx( st );
	vec2 st1 = dFdy( st );
	vec3 q1perp = cross( q1, n );
	vec3 q0perp = cross( n, q0 );
	vec3 t = q1perp * st0.x + q0perp * st1.x;
	vec3 b = q1perp * st0.y + q0perp * st1.y;
	float det = max( dot( t, t ), dot( b, b ) );
	float scale = det == 0.0 ? 0.0 : inversesqrt( det );
	return mat3( t * scale, b * scale, n );
}
`;

/**
 * Baked occlusion in place of the ambient occlusion map. Gaps that are finer than a shadow map texel also lose the
 * direct light, otherwise the sun shines into every shut line.
 */
export const OCCLUSION = /* glsl */ `
{
	float open = vPart.z;
	float slit = smoothstep( 0.02, 0.32, open );
	reflectedLight.directDiffuse *= slit;
	reflectedLight.directSpecular *= slit;
	reflectedLight.indirectDiffuse *= computeMultiBounceOcclusion( open, material.diffuseContribution );
	float facing = saturate( dot( geometryNormal, geometryViewDir ) );
	reflectedLight.indirectSpecular *= computeMultiBounceOcclusion( computeSpecularOcclusion( facing, open, material.roughness ), material.specularColorBlended );
	#ifdef USE_CLEARCOAT
		clearcoatSpecularDirect *= slit;
		clearcoatSpecularIndirect *= computeSpecularOcclusion( saturate( dot( geometryClearcoatNormal, geometryViewDir ) ), open, material.clearcoatRoughness );
	#endif
}
`;
