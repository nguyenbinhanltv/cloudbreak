import { Vector4, type IUniform } from 'three';

/**
 * The wind on the ripe fields: bands of a gust 25 m apart that run east over them at 5 m/s. Where one passes, the ears bend
 * over and show their pale side. Plants (`crops.ts`) and the skin of the fields (`terraceShader.ts`) read the same function, so
 * a wave runs on from one to the other.
 */
export interface CropWind {
  [name: string]: IUniform;
  /** xy: direction (world x, z), z: strength 0..1, w: seconds. */
  uCropWind: IUniform<Vector4>;
  /** x: height of the skin close to the camera as a share of the crop; y, z: distances between which it rises to its full height, and w: that height. */
  uCropRise: IUniform<Vector4>;
}

export const createCropWind = (): CropWind => ({
  uCropWind: { value: new Vector4(0.97, 0.24, 0.8, 0) },
  uCropRise: { value: new Vector4(0.3, 30, 62, 0.88) },
});

/** Metres between two crests and metres per second. */
const LENGTH = 25;
const SPEED = 5;

/** `cropGust( place )`: 0..1, how hard the wind presses on the crop at a place (world x, z) now. */
export const CROP_GUST = /* glsl */ `
uniform vec4 uCropWind;
float cropGust( vec2 at ) {
	vec2 along = uCropWind.xy;
	vec2 across = vec2( - along.y, along.x );
	float a = dot( at, along ), b = dot( at, across ), t = uCropWind.w;
	// Crests are neither straight nor endless: slow waves of other lengths bend them and let them come and go.
	float bend = 1.5 * sin( b * 0.071 + 0.6 * sin( a * 0.019 ) ) + 0.9 * sin( b * 0.173 + a * 0.031 + 1.7 ) + 0.45 * sin( b * 0.41 - a * 0.11 );
	float crest = 0.5 + 0.5 * sin( ( a - ${SPEED.toFixed(1)} * t ) * ${((Math.PI * 2) / LENGTH).toFixed(5)} + bend );
	float force = 0.5 + 0.28 * sin( a * 0.021 - t * 0.17 + b * 0.013 ) + 0.26 * sin( b * 0.037 + t * 0.11 - a * 0.009 );
	return clamp( crest * crest * crest * force, 0.0, 1.0 ) * uCropWind.z;
}
`;
