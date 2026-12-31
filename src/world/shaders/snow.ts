import type { Material, Object3D } from 'three';

/** Snow that has fallen on a place. It lies on everything that faces the sky, thinner further down. */
export interface SnowCover {
  /** How much lies high up and low down, 0..1: 1 hides the ground, 0.4 leaves grass and stones showing. */
  high: number;
  low: number;
  /** Heights between which it changes, metres. */
  from: number;
  to: number;
}

/** What it looks like by day, as GLSL. */
export const SNOW_COLOUR = 'vec3( 0.80, 0.83, 0.87 )';

/**
 * Functions for all lit materials that define SNOW; part of the haze chunk, so they are known in every `main`. Needs AIR_COMMON.
 * A material that lays its snow itself defines SNOW_OWN before `lights_physical_fragment`, all others get SNOW_LAY.
 */
export const SNOW_PARS = /* glsl */ `
#ifdef SNOW
	const vec3 SNOW_WHITE = ${SNOW_COLOUR};

	/** How much has fallen at this height, 0..1. */
	float snowDepth( float y ) {
		return mix( SNOW.y, SNOW.x, smoothstep( 0.0, 1.0, ( y - SNOW.z ) * SNOW.w ) );
	}

	/**
	 * Snow on leaves and twigs, for the plants and for their distant pictures alike: \`up\` is the height of the bent normal,
	 * \`open\` how freely the leaf lies.
	 */
	float leafSnow( vec3 at, float up, float open ) {
		float clump = airNoise( at.xz * 1.9 + at.y * 1.3 );
		return smoothstep( 0.30, 0.78, up * 0.62 + open * 0.42 + ( clump - 0.5 ) * 0.5 - ( 1.0 - snowDepth( at.y ) ) * 0.55 ) * 0.94;
	}
#endif
`;

/** Snow on whatever has no code of its own for it: walls, posts, roofs, rocks. */
export const SNOW_LAY = /* glsl */ `
#if defined( SNOW ) && ! defined( SNOW_OWN ) && defined( AIR_READY )
	{
		vec3 at = cameraPosition + vAirRay;
		float up = transformDirectionByInverseViewMatrix( normalize( nonPerturbedNormal * 0.6 + normal * 0.4 ), viewMatrix ).y;
		float clump = airNoise( at.xz * 2.7 + at.y * 1.7 ) * 0.6 + airNoise( at.xz * 11.0 + at.y * 7.0 ) * 0.4;
		float lies = smoothstep( 0.46, 0.70, up + ( clump - 0.5 ) * 0.42 - ( 1.0 - snowDepth( at.y ) ) * 0.4 );
		diffuseColor.rgb = mix( diffuseColor.rgb, SNOW_WHITE, lies );
		roughnessFactor = mix( roughnessFactor, 0.88, lies );
		metalnessFactor *= 1.0 - lies;
		normal = normalize( mix( normal, nonPerturbedNormal, 0.7 * lies ) );
	}
#endif
`;

const number = (n: number): string => (Number.isInteger(n) ? n.toFixed(1) : String(Number(n.toPrecision(5))));

/**
 * Lets it snow on everything that is in the scene now and has not said no with `userData.snowless`, before anything is drawn.
 * `spare` are materials that wait for their turn: land that comes near or goes far changes between two.
 */
export function laySnow(root: Object3D, spare: readonly Material[], { high, low, from, to }: SnowCover): void {
  const SNOW = `vec4( ${[high, low, from, 1 / (to - from)].map(number).join(', ')} )`;
  const all = new Set<Material>(spare);
  root.traverse((object) => {
    const { material } = object as { material?: Material | Material[] };
    for (const m of Array.isArray(material) ? material : material ? [material] : []) all.add(m);
  });
  for (const m of all) {
    if (m.userData.snowless || !(m as { isMeshStandardMaterial?: boolean }).isMeshStandardMaterial) continue;
    m.defines = { ...m.defines, SNOW };
    m.needsUpdate = true;
  }
}
