import { DataTexture, Fog, ShaderChunk, type Texture, type Vector2, type Vector3, type Vector4 } from 'three';
import { FILM_NEUTRAL, FILM_TONE, filmMid } from '../effects/shaders/tone';
import type { ColorGrade } from '../config/WeatherPresets';
import { AIR_APPLY, AIR_FULL, AIR_STANDING, AIR_TEARS, FOG_PARS_FRAGMENT, FOG_PARS_VERTEX, FOG_VERTEX } from './shaders/air';
import { SNOW_LAY } from './shaders/snow';

let installed = false;

/**
 * Replaces the fog, tone mapping and shadow filter chunks of three.js, once and before any material compiles.
 * From then on every material with `fog: true` gets the aerial perspective of the `Air` found in `scene.fog`.
 *
 * ShaderMaterials join in the usual three.js way: `fog: true`, UniformsLib.fog merged into the uniforms, the four
 * fog chunks, and a vertex shader that defines `mvPosition`. Additive glows set `defines: { AIR_ADDITIVE: '' }`.
 */
export function installAtmosphere(): void {
  if (installed) return;
  installed = true;
  ShaderChunk.fog_pars_vertex = FOG_PARS_VERTEX;
  ShaderChunk.fog_vertex = FOG_VERTEX;
  ShaderChunk.fog_pars_fragment = FOG_PARS_FRAGMENT;
  ShaderChunk.fog_fragment = AIR_APPLY;

  ShaderChunk.tonemapping_pars_fragment = replaceOnce(
    ShaderChunk.tonemapping_pars_fragment,
    'vec3 CustomToneMapping( vec3 color ) { return color; }',
    `${FILM_TONE}\nvec3 CustomToneMapping( vec3 color ) { return filmGrade( color * toneMappingExposure, ${FILM_NEUTRAL} ); }`,
  );
  // A highlight on a tiny, badly bent triangle can come out as infinite or as no number at all. One such pixel would
  // black out the screen once the bloom spreads it. The test reads the bits, because compilers may drop isnan().
  ShaderChunk.tonemapping_fragment = /* glsl */ `
${AIR_APPLY}
	if ( any( equal( floatBitsToUint( gl_FragColor ) & 0x7f800000u, uvec4( 0x7f800000u ) ) ) ) gl_FragColor = vec4( 0.0, 0.0, 0.0, 1.0 );
	gl_FragColor.rgb = min( gl_FragColor.rgb, vec3( 500.0 ) );
#if defined( TONE_MAPPING )
	#ifdef AIR_READY
		gl_FragColor.rgb = filmGrade( gl_FragColor.rgb * toneMappingExposure, fogNear[ 11 ], fogNear[ 12 ], fogNear[ 13 ] );
	#else
		gl_FragColor.rgb = toneMapping( gl_FragColor.rgb );
	#endif
#endif
`;

  // Snow lies on a surface before it is lit. Only materials that define SNOW know of it, see shaders/snow.ts.
  ShaderChunk.lights_physical_fragment = `${SNOW_LAY}\n${ShaderChunk.lights_physical_fragment}`;

  // Moving cloud shadows on everything the sun lights.
  ShaderChunk.lights_fragment_begin = replaceOnce(
    ShaderChunk.lights_fragment_begin,
    'getDirectionalLightInfo( directionalLight, directLight );',
    `getDirectionalLightInfo( directionalLight, directLight );
		#ifdef AIR_READY
			directLight.color *= vAirSun;
			#ifdef FOG_EXP2
				#if defined( LAND_BY_VERTEX )
					airLandHere = vAirLand.x;
				#elif defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
					airLandHere = airLandSun( cameraPosition + vAirRay, receiveShadow ? airNearMap( vDirectionalShadowCoord[ 0 ] ) : 0.0 );
				#else
					airLandHere = airLandSun( cameraPosition + vAirRay );
				#endif
				directLight.color *= airLandHere;
			#endif
		#endif`,
  );
  // Among mountains a part of the sky is missing, and sunlit slopes shine into the shade. Materials that know themselves
  // how much sky they see set the define OWN_SKY.
  ShaderChunk.lights_fragment_end = /* glsl */ `
#if defined( AIR_READY ) && defined( FOG_EXP2 ) && defined( RE_IndirectDiffuse )
	{
		#ifdef LAND_BY_VERTEX
			vec4 landGathered = vAirGathered;
		#else
			vec4 landGathered = airLandGather( cameraPosition + vAirRay );
		#endif
		#ifndef OWN_SKY
			irradiance *= landGathered.w;
		#endif
		// A mountain that hides the sun also hides the warm sky round it.
		#if NUM_DIR_LIGHTS > 0
			vec3 landCool = mix( vec3( 1.0 ), fogNear[ 36 ].rgb, fogNear[ 24 ].w * ( 1.0 - airLandHere ) );
			irradiance *= landCool;
			#if defined( RE_IndirectSpecular )
				radiance *= landCool;
				#ifdef USE_CLEARCOAT
					// A deep blue sky on the clear coat would turn red paint pink.
					float coatBlue = smoothstep( 0.0, 0.3, ( clearcoatRadiance.b - clearcoatRadiance.r ) / ( clearcoatRadiance.b + clearcoatRadiance.r + 1e-5 ) );
					clearcoatRadiance = mix( clearcoatRadiance, vec3( dot( clearcoatRadiance, vec3( 0.2126, 0.7152, 0.0722 ) ) ), fogNear[ 27 ].w * coatBlue );
				#endif
				// The mirror image of that mountain, if the place asks for it. Dark rock in the light of the shade.
				float landMirror = fogNear[ 36 ].w * fogNear[ 24 ].w * ( 1.0 - airLandHere );
				#ifndef OWN_SKY
					if ( landMirror > 0.0 ) {
						vec3 landRock = 0.07 * irradiance;
						radiance = mix( radiance, landRock, landMirror * airLandHides( transformDirectionByInverseViewMatrix( reflect( - geometryViewDir, geometryNormal ), viewMatrix ) ) );
						#ifdef USE_CLEARCOAT
							clearcoatRadiance = mix( clearcoatRadiance, landRock, landMirror * airLandHides( transformDirectionByInverseViewMatrix( reflect( - geometryViewDir, geometryClearcoatNormal ), viewMatrix ) ) );
						#endif
					}
				#endif
			#endif
		#endif
		irradiance += airLandFill( landGathered, transformDirectionByInverseViewMatrix( geometryNormal, viewMatrix ) );
	}
#endif
${ShaderChunk.lights_fragment_end}`;

  // The stock filter rotates five taps per pixel, which leaves grain without temporal anti-aliasing.
  const start = ShaderChunk.shadowmap_pars_fragment.indexOf('float getShadow( sampler2DShadow');
  const end = ShaderChunk.shadowmap_pars_fragment.indexOf('#elif defined( SHADOWMAP_TYPE_VSM )', start);
  if (start < 0 || end < 0) throw new Error('atmosphere: shadow chunk of three.js has changed');
  ShaderChunk.shadowmap_pars_fragment =
    ShaderChunk.shadowmap_pars_fragment.slice(0, start) + SOFT_SHADOW + ShaderChunk.shadowmap_pars_fragment.slice(end);
}

/** Nine bilinear taps that add up to a smooth five-texel tent (Castaño), fading out towards the border of the map. */
const SOFT_SHADOW = /* glsl */ `float getShadow( sampler2DShadow shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord ) {

			vec3 c = shadowCoord.xyz / shadowCoord.w;
			vec2 rim = abs( c.xy * 2.0 - 1.0 );
			float fade = 1.0 - smoothstep( 0.78, 0.98, max( rim.x, rim.y ) );
			if ( fade <= 0.0 || c.z > 1.0 || c.z < 0.0 ) return 1.0;

			#ifdef USE_REVERSED_DEPTH_BUFFER
				c.z -= shadowBias;
			#else
				c.z += shadowBias;
			#endif

			vec2 texel = shadowRadius / shadowMapSize;
			vec2 uv = c.xy * shadowMapSize + 0.5;
			vec2 base = floor( uv );
			vec2 st = uv - base;
			base = ( base - 0.5 ) / shadowMapSize;

			vec3 uw = vec3( 4.0 - 3.0 * st.x, 7.0, 1.0 + 3.0 * st.x );
			vec3 vw = vec3( 4.0 - 3.0 * st.y, 7.0, 1.0 + 3.0 * st.y );
			vec3 u = vec3( ( 3.0 - 2.0 * st.x ) / uw.x - 2.0, ( 3.0 + st.x ) / uw.y, st.x / uw.z + 2.0 ) * texel.x;
			vec3 v = vec3( ( 3.0 - 2.0 * st.y ) / vw.x - 2.0, ( 3.0 + st.y ) / vw.y, st.y / vw.z + 2.0 ) * texel.y;

			float lit = 0.0;
			lit += uw.x * vw.x * texture( shadowMap, vec3( base + vec2( u.x, v.x ), c.z ) );
			lit += uw.y * vw.x * texture( shadowMap, vec3( base + vec2( u.y, v.x ), c.z ) );
			lit += uw.z * vw.x * texture( shadowMap, vec3( base + vec2( u.z, v.x ), c.z ) );
			lit += uw.x * vw.y * texture( shadowMap, vec3( base + vec2( u.x, v.y ), c.z ) );
			lit += uw.y * vw.y * texture( shadowMap, vec3( base + vec2( u.y, v.y ), c.z ) );
			lit += uw.z * vw.y * texture( shadowMap, vec3( base + vec2( u.z, v.y ), c.z ) );
			lit += uw.x * vw.z * texture( shadowMap, vec3( base + vec2( u.x, v.z ), c.z ) );
			lit += uw.y * vw.z * texture( shadowMap, vec3( base + vec2( u.y, v.z ), c.z ) );
			lit += uw.z * vw.z * texture( shadowMap, vec3( base + vec2( u.z, v.z ), c.z ) );
			return mix( 1.0, lit / 144.0, shadowIntensity * fade );

		}

	`;

function replaceOnce(source: string, find: string, by: string): string {
  if (!source.includes(find)) throw new Error(`atmosphere: three.js no longer contains "${find.slice(0, 60)}"`);
  return source.replace(find, () => by);
}

type Triple = readonly [number, number, number];

/** Stands in for maps this place does not have: no cloud. */
const NOTHING = new DataTexture(new Uint8Array(4), 1, 1);
NOTHING.needsUpdate = true;

/** What LandLight.ts finds out about shade; see AIR_LAND in shaders/air.ts. */
export interface LandShade {
  map: Texture;
  /** Corner and 1 / size of each level in metres, and its place in the map. */
  levels: readonly Vector4[];
  regions: readonly Vector4[];
  /** Metres between two texels. */
  cells: readonly number[];
  /** Compass direction of the sun, x and z, and how much a ray to it climbs a metre. */
  sun: Vector2;
  climb: number;
  /** Heights in the map count from here. */
  base: number;
  /** Metres towards the sun that are left to the shadow map of the car. */
  near: number;
  /** Looks along each ray through the air. */
  air: number;
  /** Where the light thrown back is known, corner and 1 / size; the two places in the map. */
  area: Vector4;
  fill: Vector4;
  second: Vector2;
  /** Radiance of a slope in full sun. */
  back: Triple;
  /** Colour of the light of the sky in the shade, relative to that in the sun. */
  cool: Triple;
  /** How much of the bright sky towards the sun the mountain hides in what mirrors it, 0..1. */
  mirror: number;
  /** How much of the blue the clear coat of the cars leaves out of its mirror image of the sky, 0..1. */
  coat: number;
  /** How much the missing sky counts, and how much of the haze is dark in the shade, 0..1. */
  sky: number;
  haze: number;
}

/** A bank of mist, in metres and radians clockwise from north. Sizes from the middle to the rim. */
export interface StandingMist {
  x: number;
  y: number;
  z: number;
  heading: number;
  length: number;
  width: number;
  height: number;
  density: number;
  /** A cloud with billows instead of smooth mist. */
  billows?: boolean;
}

/**
 * The state of the air, passed to all materials as `scene.fog`.
 *
 * three.js copies `fog.near` into the uniform `fogNear` of every material it draws. The patched chunks declare that
 * uniform as an array of vec4, so assigning the typed array here updates the whole scene at no extra cost.
 */
export class Air extends Fog {
  readonly data = new Float32Array(AIR_FULL * 4);
  private clouds: readonly Texture[] | null = null;
  private land: Texture | null = null;
  private wide = false;

  constructor() {
    super(0xffffff);
    (this as unknown as { near: Float32Array }).near = this.data;
    this.sight = Infinity;
    this.setGrade({ gain: [1, 1, 1], contrast: 1.28, saturation: 1, shadows: [1, 1, 1], highlights: [1, 1, 1] });
  }

  private put(row: number, rgb: Triple, w: number): void {
    this.data[row * 4] = rgb[0];
    this.data[row * 4 + 1] = rgb[1];
    this.data[row * 4 + 2] = rgb[2];
    this.data[row * 4 + 3] = w;
  }

  setSun(direction: Vector3): void {
    this.data[0] = direction.x;
    this.data[1] = direction.y;
    this.data[2] = direction.z;
  }

  set time(seconds: number) {
    this.data[3] = seconds;
  }

  /** `density` is the extinction per metre at sea level, `height` the scale height, `close` the distance that ends the view. */
  setHaze(o: { base: Triple; ray: Triple; mie: Triple; density: number; height: number; close: number; tint: Triple }): void {
    this.put(1, o.base, o.density);
    this.put(2, o.ray, 1 / o.height);
    this.put(3, o.mie, 1 / o.close);
    this.put(4, o.tint, this.data[19]);
  }

  /** Extinction of the haze per metre at sea level, for air that gets thicker on the way. */
  set haze(density: number) {
    this.data[7] = density;
  }

  /** Moving shadows of broken clouds: strength 0..1, patch size in metres, cover 0..1. */
  setCloudShade(strength: number, size: number, cover: number): void {
    this.data[19] = strength;
    this.data[42] = 1 / size;
    this.data[43] = 0.86 - 0.62 * cover;
  }

  driftCloudShade(x: number, z: number): void {
    this.data[40] = x * this.data[42];
    this.data[41] = z * this.data[42];
  }

  /** Mist around the camera. `density` per metre, `clear` metres stay free of it, `base` is the height it lies on. */
  setMist(color: Triple, sun: Triple, height: number, clear: number): void {
    this.put(5, color, this.data[23]);
    this.put(6, sun, 1 / height);
    this.data[29] = clear;
  }

  get mist(): number {
    return this.data[23];
  }

  set mist(density: number) {
    this.data[23] = density;
  }

  /** 0 while the camera sees the sun, 1 while land hides it and the air before that land lies in its shadow. */
  set sunHidden(amount: number) {
    this.data[39] = amount;
  }

  set mistBase(y: number) {
    this.data[28] = y;
  }

  /** A flat white layer whose top lies at `y`. Density 0 switches it off. */
  setDeck(color: Triple, sun: Triple, y: number, density: number, height: number): void {
    this.put(8, color, 1 / height);
    this.put(9, sun, this.data[39]);
    this.data[30] = y;
    this.data[31] = density;
  }

  /**
   * Clouds with relief (see CloudSea.ts), or null. Materials compiled while they are on read them, so switching them on
   * or off means compiling again.
   */
  setClouds(o: { views: readonly Texture[]; highest: number; top: number; depth: number; cover: number; density: number } | null): void {
    this.clouds = o?.views ?? null;
    this.data[105] = o ? 1 : 0;
    this.attach();
    if (!o) return;
    this.data[30] = o.highest;
    this.data[31] = 0;
    this.data[34] = o.cover;
    this.data[36] = o.top;
    this.data[37] = o.density;
    this.data[38] = o.depth;
  }

  /** The clouds as the next picture sees them, one of the `views` of CloudSea. */
  showClouds(views: readonly Texture[]): void {
    this.clouds = views;
    this.attach();
  }

  /** three.js knows two kinds of fog; the second one stands for an air that needs more than numbers. */
  private attach(): void {
    const fog = this as unknown as { isFogExp2: boolean; far: unknown };
    fog.isFogExp2 = this.clouds !== null || this.land !== null || this.wide;
    const [light, place] = this.clouds ?? [NOTHING, NOTHING];
    fog.far = fog.isFogExp2 ? [light, place, this.land ?? NOTHING] : 1000;
  }

  /** Where the shaders look for banks of mist, and how many they know. */
  get standing(): (typeof AIR_STANDING)['full' | 'small'] {
    return (this as unknown as { isFogExp2: boolean }).isFogExp2 ? AIR_STANDING.full : AIR_STANDING.small;
  }

  /** Room for several banks of mist that stands on the road. Like clouds and shade it has to be known before materials are compiled. */
  set banks(on: boolean) {
    this.wide = on;
    this.attach();
  }

  /** Shade of the land and light in it, see LandLight.ts, or null. */
  setLand(o: LandShade | null): void {
    const { data } = this;
    this.land = o?.map ?? null;
    data[99] = o ? 1 : 0;
    this.attach();
    if (!o) return;
    data.set([o.sun.x, o.sun.y, o.climb, o.base], 56);
    o.levels.forEach((v, k) => v.toArray(data, 60 + 4 * k));
    o.regions.forEach((v, k) => v.toArray(data, 72 + 4 * k));
    data.set([o.cells[0], o.cells[1], o.cells[2], o.near], 84);
    o.area.toArray(data, 88);
    o.fill.toArray(data, 92);
    data.set([o.second.x, o.second.y, o.sky], 96);
    this.put(25, o.back, 1 - o.haze);
    data[104] = o.air;
    this.put(36, o.cool, o.mirror);
    data[111] = o.coat;
  }

  /** The part of the light in the mist that is gone in the shade of the land. */
  setMistSun(sun: Triple): void {
    this.put(27, sun, this.data[111]);
  }

  /** Metres that can always be seen through mist, Infinity for no such limit. */
  set sight(metres: number) {
    // Three times the optical depth of one leaves 5 % of the contrast.
    this.data[107] = Math.min(1e3, 3 / metres || 1e3);
  }

  /** One of the nearest banks of mist on the road: middle on the ground, extinction in it, compass direction, half sizes. */
  setBank(index: number, b: StandingMist | null, density = b?.density ?? 0): void {
    if (index < this.standing.banks) this.egg(4 * this.standing.row + 8 * index, b, density);
  }

  clearBanks(): void {
    for (let i = 0; i < this.standing.banks; i++) this.setBank(i, null);
    for (let i = 0; i < AIR_TEARS; i++) this.setTear(i, null, 0);
  }

  /** What a car has torn out of these banks: `density` is taken away from theirs. */
  setTear(index: number, tear: Omit<StandingMist, 'density'> | null, density: number): void {
    this.egg(4 * this.standing.tears + 8 * index, tear, density);
  }

  /** Extinction of the banks at a place, per metre. Only of those that are drawn. */
  thickness(x: number, y: number, z: number): number {
    const { data } = this;
    let sum = 0;
    const { row, banks } = this.standing;
    for (let at = 4 * row; at < 4 * row + 8 * banks && data[at + 3] > 0; at += 8) {
      const dx = x - data[at];
      const dz = z - data[at + 2];
      const a = dx * data[at + 4] + dz * data[at + 5];
      const b = (dx * data[at + 5] - dz * data[at + 4]) * data[at + 6];
      const c = (y - data[at + 1]) * data[at + 7];
      sum += data[at + 3] * Math.max(0, 1 - a * a - b * b - c * c);
    }
    return sum;
  }

  private egg(at: number, b: Omit<StandingMist, 'density'> | null, density: number): void {
    const { data } = this;
    data[at + 3] = b ? density : 0;
    if (!b) return;
    data[at] = b.x;
    data[at + 1] = b.y;
    data[at + 2] = b.z;
    data[at + 4] = Math.sin(b.heading) / b.length;
    data[at + 5] = -Math.cos(b.heading) / b.length;
    // Only its square counts for the shape, so the sign is free to tell clouds from mist.
    data[at + 6] = (b.length / b.width) * ((b as StandingMist).billows ? -1 : 1);
    data[at + 7] = 1 / b.height;
  }

  /** Pixels of the picture that is drawn next, for looking up its clouds. */
  setPicture(width: number, height: number): void {
    this.data[32] = 1 / width;
    this.data[33] = 1 / height;
  }

  /** The grade for materials that are drawn straight to the screen (quality without post-processing). */
  setGrade(grade: ColorGrade): void {
    this.put(11, grade.gain, grade.contrast);
    this.put(12, grade.shadows, grade.saturation);
    this.put(13, grade.highlights, filmMid(grade.contrast));
  }
}
