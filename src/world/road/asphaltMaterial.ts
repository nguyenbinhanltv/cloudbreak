import { Color, Matrix4, MeshStandardMaterial, Vector2, type IUniform, type Texture } from 'three';
import type { EdgeLook, Rgb, RoadLook } from '../plans/road';
import { num, vec3 } from './glsl';
import { getNoiseTexture } from './noise';
import { SURFACES } from './surfaces';

export interface AsphaltTextures {
  albedo: Texture | null;
  normal: Texture | null;
  /** R occlusion, G roughness, B height. */
  orm: Texture | null;
  /**
   * True when these are the two packed pictures the land wears (tools/ktx2.py): `albedo` has the height in its alpha, `normal`
   * and `orm` are one and the same, with x and y of the normal, roughness, occlusion.
   */
  packed?: boolean;
}

/** GLSL: occlusion, roughness and height out of a packed pair. */
export const packedOrm = (colour: string, relief: string): string => `vec4(${relief}.ab, ${colour}.a, 1.0)`;

export interface AsphaltUniforms {
  uNoise: IUniform<Texture>;
  uWetness: IUniform<number>;
  /** Average albedo of the hillside and trees, seen in reflections where they hide the sky. */
  uHillside: IUniform<Color>;
  uShadowFade: IUniform<Vector2>;
  uSceneColor: IUniform<Texture | null>;
  uSceneDepth: IUniform<Texture | null>;
  uSceneMatrix: IUniform<Matrix4>;
  uSceneMatrixInv: IUniform<Matrix4>;
  uSceneOn: IUniform<number>;
}

const PARS_VERTEX = /* glsl */ `
attribute vec4 aRoad;
attribute vec4 aSite;
attribute vec2 aDir;
varying vec4 vRoad;
varying vec4 vSite;
varying vec2 vRoadUv;
varying vec3 vRoadWorld;
varying vec3 vRoadRight;
#ifdef SNOW
attribute float aSnow;
varying float vSnow;
#endif
`;

const MAIN_VERTEX = /* glsl */ `
#include <project_vertex>
vRoad = aRoad;
vSite = aSite;
vRoadUv = uv;
vRoadWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
vRoadRight = vec3(-aDir.y, 0.0, aDir.x);
#ifdef SNOW
vSnow = aSnow;
#endif
`;

const PARS_FRAGMENT = /* glsl */ `
varying vec4 vRoad;
varying vec4 vSite;
varying vec2 vRoadUv;
varying vec3 vRoadWorld;
varying vec3 vRoadRight;
uniform sampler2D uNoise;
uniform float uWetness;
uniform vec3 uHillside;
uniform vec2 uShadowFade;
#ifdef ROAD_SSR
uniform sampler2D uSceneColor;
uniform sampler2D uSceneDepth;
uniform mat4 uSceneMatrix;
uniform mat4 uSceneMatrixInv;
uniform float uSceneOn;
#endif

// Exact box filter of a stripe |x| < hw over a pixel footprint fw: crisp up close, stable far away.
float stripe(float x, float hw, float fw) {
  return (clamp(x + fw * 0.5, -hw, hw) - clamp(x - fw * 0.5, -hw, hw)) / fw;
}
// Box-filtered dashes: on for "len" out of every "period" metres.
float dashes(float s, float period, float len, float fw) {
  float a = (s - fw * 0.5) / period;
  float b = (s + fw * 0.5) / period;
  float duty = len / period;
  float ia = floor(a) * duty + min(fract(a), duty);
  float ib = floor(b) * duty + min(fract(b), duty);
  return (ib - ia) / (b - a);
}
float hash11(float n) { return fract(sin(n * 127.1 + 11.7) * 43758.5453); }

float gWet;
float gPuddle;
#ifdef SNOW
varying float vSnow;
// Share of the asphalt that lies under snow, how hard wheels have pressed it, and the slope of its surface.
float gSnow;
float gPacked;
vec2 gDrift;
#endif
vec4 gOrm;
`;

/** Edges of a road nobody has described: a little dry dirt. */
const DIRT: EdgeLook = { colour: [0.1, 0.09, 0.07] };

/** Fine dust: thin in the wheel paths and on fresh repairs, thick towards the edges and in every hollow of the grain. */
const dustFragment = (dust: { colour: Rgb; amount: number }): string => /* glsl */ `
float dusty = (0.45 + 0.75 * nMid.g + 0.5 * (1.0 - smoothstep(0.0, 1.8, edge)) - 0.45 * rut + 0.45 * (0.5 - gOrm.b)) * ${num(dust.amount)};
roadColor = mix(roadColor, ${vec3(dust.colour)} * (0.75 + 0.5 * nFine.g), clamp(dusty, 0.0, 1.0));
`;

/** Needles, leaves, sand or gravel lying on the asphalt: the relief of their own surface set decides which pieces are there. */
const litterFragment = (e: EdgeLook, o: { width: number; amount: number; shade: number; crown: number; packed: boolean }): string => /* glsl */ `
vec2 uvL = vec2(rD, rS + rD * 0.23) / ${num(SURFACES[e.surface!].tile)};
vec4 litterColour = texture2D(uLitter, uvL);
vec4 litterOrm = texture2D(uLitterOrm, uvL);${o.packed ? `
litterOrm = ${packedOrm('litterColour', 'litterOrm')};` : ''}
float litterBed = 1.0 - smoothstep(0.0, ${num(o.width)}, edge + (nMid.g - 0.5) * ${num(o.width * 1.1)} + (nFine.r - 0.5) * ${num(o.width * 0.7)});
${o.crown ? `litterBed = max(litterBed, ${num(o.crown)} * exp(-pow(rD / 0.5, 2.0)) * smoothstep(0.35, 0.6, nMid.r));` : ''}
litterBed *= (${num(1 - o.shade)} + ${num(o.shade)} * vSite.y) * ${num(o.amount)};
// Far away single pieces melt into an even cover.
float litterSharp = 1.0 - smoothstep(0.004, 0.05, fS);
float litter = mix(litterBed, smoothstep(0.0, 0.16, litterOrm.b - 1.0 + litterBed * 1.15), litterSharp);
roadColor = mix(roadColor, litterColour.rgb * ${vec3(e.colour)}, litter);
paint *= 1.0 - litter;
gOrm = mix(gOrm, litterOrm, litter);
`;

/**
 * Snow on the road: deep along the edges and on the crown of each lane, pressed flat and then worn through in the wheel
 * paths. Those stay the darkest thing in a white land, so the road can be read from far away.
 */
const SNOW_FRAGMENT = /* glsl */ `
#ifdef SNOW
#define SNOW_OWN
{
  float beside = abs(laneD) - 0.86;
  float track = exp(-beside * beside / 0.2);
  float verge = 1.0 - smoothstep(0.15, 1.7, edge + (nMid.g - 0.5) * 1.3);
  float level = vSnow * 1.5 - 0.5 + 0.75 * verge * smoothstep(0.0, 0.25, vSnow) - track * (1.0 - 0.45 * vSnow) + (nMid.r - 0.5) * 0.7 + (nFine.g - 0.5) * 0.3;
  gSnow = smoothstep(0.0, 0.3, level);
  gPacked = track * (1.0 - verge);
  vec2 uvN = vec2(rD, rS) / 5.7 + 0.11;
  float near = 1.0 - smoothstep(0.01, 0.08, fS);
  vec2 lumps = nFine.gg - vec2(texture2D(uNoise, uvN + vec2(0.012, 0.0)).g, texture2D(uNoise, uvN + vec2(0.0, 0.012)).g);
  // Up from the wheel path on both sides.
  gDrift = lumps * 1.6 * near - vec2(0.42 * track * beside * (laneD < 0.0 ? -1.0 : 1.0), 0.0);
  vec3 snow = mix(SNOW_WHITE * (0.92 + 0.12 * nFine.r), vec3(0.50, 0.54, 0.60) * (0.85 + 0.3 * nFine.g), gPacked * 0.8);
  roadColor = mix(roadColor, snow, gSnow);
  gWet *= 1.0 - gSnow;
  gPuddle *= 1.0 - gSnow;
  paint *= 1.0 - gSnow;
  gOrm.r = mix(gOrm.r, 1.0, gSnow);
}
#endif
`;

/** What the look leaves out is left out of the shader as well. */
function mapFragment(look: RoadLook, tile: number, packed: boolean): string {
  const { tint, patches = 0.3, patchTone = 0.74, cracks = 0.5, dust } = look.asphalt ?? {};
  const { centre = {}, edges = true, wear = 0.5 } = look.lines ?? {};
  const { colour = 'yellow' } = centre ?? {};
  const dirt = look.edge === undefined ? DIRT : look.edge;
  const { width = 1.5, amount = 0.65, shade = 0, crown = 0 } = dirt ?? {};
  return /* glsl */ `
float rD = vRoadUv.x;
float rS = vRoadUv.y;
float fD = max(fwidth(rD), 1e-4);
float fS = max(fwidth(rS), 1e-4);
vec4 nBroad = texture2D(uNoise, vec2(rD, rS) / 71.0);
vec4 nMid = texture2D(uNoise, vec2(rS, rD) / 19.0 + 0.37);
vec4 nFine = texture2D(uNoise, vec2(rD, rS) / 5.7 + 0.11);

// Two scales of the same surface, blended by broad noise, so the tile never shows.
float swap = smoothstep(0.42, 0.58, nMid.g);
vec2 uvA = vec2(rD, rS) / ${num(tile)};
vec2 uvB = vec2(rS, rD) / ${num(tile * 1.325)} + 0.21;
vec3 surf = mix(texture2D(map, uvA).rgb, texture2D(map, uvB).rgb, swap);
gOrm = mix(texture2D(roughnessMap, uvA), texture2D(roughnessMap, uvB), swap);

float tone = mix(0.8, 1.16, nBroad.r) * mix(0.93, 1.07, nMid.g);

// Repair patches: a fresh, darker rectangle every so often, with a tar joint.
float patchLen = 26.0;
float cell = floor(rS / patchLen);
float ph = hash11(cell);
float patchMask = 0.0;
float patchEdge = 0.0;
if (ph > ${num(1 - patches)}) {
  float c = (hash11(cell + 3.1) - 0.5) * 6.4;
  float w = 0.9 + hash11(cell + 7.7) * 1.7;
  float l0 = (hash11(cell + 5.3) * 0.5 + 0.08) * patchLen;
  float l = 2.4 + hash11(cell + 9.2) * 9.0;
  vec2 q = vec2(abs(rD - c) - w, abs(fract(rS / patchLen) * patchLen - l0 - l * 0.5) - l * 0.5);
  float box = max(q.x, q.y) + (nFine.g - 0.5) * 0.16;
  patchMask = 1.0 - smoothstep(-0.02, 0.02 + fD, box);
  patchEdge = 1.0 - smoothstep(0.02, 0.06 + fD, abs(box));
}
tone *= mix(1.0, ${num(patchTone)}, patchMask);

// Sealed cracks, gathered in tired areas and near the edges.
float edgeL = vRoad.x + rD;
float edgeR = vRoad.y - rD;
float edge = min(edgeL, edgeR);
float tired = smoothstep(${num(0.78 - 0.56 * cracks)}, ${num(1 - 0.56 * cracks)}, nBroad.g + (1.0 - smoothstep(0.0, 2.2, edge)) * 0.16);
float crack = texture2D(uNoise, vec2(rD, rS) / 13.0 + 0.63).a * tired * (1.0 - patchMask) * (1.0 - smoothstep(0.03, 0.16, fS));
tone *= 1.0 - 0.5 * crack;
tone *= 1.0 - 0.42 * patchEdge;

// Wheel paths: two per lane, polished and darkened by rubber.
float laneL = -vRoad.x * 0.5;
float laneR = vRoad.y * 0.5;
float laneD = rD < 0.0 ? rD - laneL : rD - laneR;
float rut = exp(-pow((abs(laneD) - 0.86) / 0.36, 2.0));
tone *= 1.0 - 0.15 * rut * (0.6 + 0.8 * nMid.r);

vec3 roadColor = surf * tone${tint ? ` * ${vec3(tint)}` : ''};${dust ? dustFragment(dust) : ''}

${dirt && !dirt.surface ? /* glsl */ `// Dirt creeps in from the shoulders.
float grime = (1.0 - smoothstep(0.0, ${num(width)}, edge + (nFine.r - 0.5) * ${num(width)})) * (${num(1 - shade)} + ${num(shade)} * vSite.y);
roadColor = mix(roadColor, ${vec3(dirt.colour)} * (0.7 + 0.8 * nFine.g), grime * ${num(amount)});` : ''}

// Paint: edge lines and centre line. Worn through to the stones by traffic.
float wear = smoothstep(${num(0.24 + (wear - 0.5) * 0.5)}, ${num(0.62 + (wear - 0.5) * 0.5)}, nFine.g * 0.62 + nMid.r * 0.42 + (1.0 - gOrm.b) * 0.12 - crack * 0.5);
float white = ${edges ? 'stripe(edgeL - 0.38, 0.075, fD) + stripe(edgeR - 0.38, 0.075, fD)' : '0.0'};
float mark = vRoad.z;
float solid = stripe(rD, 0.075, fD);
float doubled = stripe(rD - 0.13, 0.06, fD) + stripe(rD + 0.13, 0.06, fD);
float dashed = solid * dashes(rS, 9.0, 3.0, fS);
float yellow = ${centre ? 'mark < 0.5 ? dashed : mix(solid, doubled, clamp(mark - 1.0, 0.0, 1.0))' : '0.0'};
white *= mix(${num(1 - 0.9 * wear)}, 1.0, wear);
yellow *= mix(${num(1 - 0.8 * wear)}, 1.0, wear);
roadColor = mix(roadColor, vec3(0.62, 0.61, 0.57), clamp(white, 0.0, 1.0) * 0.92);
roadColor = mix(roadColor, ${vec3(colour === 'yellow' ? [0.66, 0.4, 0.055] : [0.62, 0.61, 0.57])}, clamp(yellow, 0.0, 1.0) * 0.92);
float paint = clamp(white + yellow, 0.0, 1.0);
${dirt?.surface ? litterFragment(dirt, { width, amount, shade, crown, packed }) : ''}
// Water left by the rain. Traffic dries the wheel paths first, so they run ahead as lighter bands; the crown of each
// lane, the gutters and the low spots stay dark, and only a few of them hold standing water.
float amount = clamp(vSite.x * uWetness, 0.0, 1.0);
#ifdef SNOW
// What the wheels have melted.
amount = max(amount, 0.62 * smoothstep(0.0, 0.3, vSnow));
#endif
float gutter = 1.0 - smoothstep(0.0, 1.7, edge + (nMid.g - 0.5) * 1.2);
float low = nBroad.b * 0.44 + nMid.r * 0.24 + gutter * 0.24 - rut * 0.17 + (1.0 - gOrm.b) * 0.1 + nFine.g * 0.08;
gWet = smoothstep(0.78 - amount, 1.24 - amount, low + 0.24);
gPuddle = smoothstep(1.23 - amount * 0.72, 1.28 - amount * 0.72, low + rut * 0.1 + 0.24) * smoothstep(0.12, 0.3, amount);
gWet = max(gWet, gPuddle);
roadColor *= mix(1.0, 0.5, gWet * (1.0 - 0.45 * paint));
roadColor *= mix(1.0, 0.82, gPuddle);
${SNOW_FRAGMENT}
diffuseColor.rgb *= roadColor;
`;
}

const ROUGHNESS_FRAGMENT = /* glsl */ `
float roughnessFactor = roughness * mix(gOrm.g, gOrm.g * 0.86, rut);
roughnessFactor = mix(roughnessFactor, 0.55, paint * 0.7);
roughnessFactor = mix(roughnessFactor, 0.34, gWet);
roughnessFactor = mix(roughnessFactor, 0.045, gPuddle);
#ifdef SNOW
roughnessFactor = mix(roughnessFactor, mix(0.9, 0.5, gPacked), gSnow);
#endif
`;

const NORMAL_FRAGMENT = /* glsl */ `
vec3 mapA = texture2D(normalMap, uvA).xyz * 2.0 - 1.0;
vec3 mapB = texture2D(normalMap, uvB).xyz * 2.0 - 1.0;
vec3 mapN = mix(mapA, vec3(mapB.y, mapB.x, mapB.z), swap);
mapN.xy *= normalScale * mix(1.0, 0.45, gWet) * mix(1.0, 0.04, gPuddle) * (1.0 - 0.5 * paint);
#ifdef SNOW
mapN = mix(mapN, vec3(gDrift, 1.0), gSnow);
#endif
normal = normalize(tbn * mapN);
`;

const LIGHTS_MAPS = /* glsl */ `
#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
{
  vec3 skylight = getIBLIrradiance( geometryNormal );
  // Trees and the hillside cover part of the sky.
  irradiance += skylight * vSite.z;
  // They are lit by the same sky and sun as everything else, so their mirror image darkens with the hour.
  vec3 hillside = skylight;
  #if NUM_DIR_LIGHTS > 0
    #ifdef FOG_EXP2
      hillside += directionalLights[ 0 ].color * ( 0.1 + 0.2 * vSite.w * airLandHere );
    #else
      hillside += directionalLights[ 0 ].color * ( 0.1 + 0.2 * vSite.w );
    #endif
  #endif
  hillside *= uHillside * RECIPROCAL_PI;
  vec3 rW = transformDirectionByInverseViewMatrix( reflect( - geometryViewDir, geometryNormal ), viewMatrix );
  vec3 sky = getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );
  // The horizon of what surrounds the road: high towards the mountain, low towards the sea, closed under the canopy.
  float uphill = clamp( dot( normalize( rW.xz + 1e-5 ), vRoadRight.xz ) * vRoad.w, -1.0, 1.0 );
  float horizon = mix( 0.05, 0.62, smoothstep( -0.35, 0.75, uphill ) ) + vSite.y * 0.55;
  float soft = 0.06 + material.roughness * 0.5;
  float open = smoothstep( horizon - soft, horizon + soft, rW.y );
  vec3 around = mix( hillside, sky, open );
  #ifdef ROAD_SSR
  if ( uSceneOn > 0.5 && material.roughness < 0.5 ) {
    vec4 hit = traceScene( vRoadWorld, rW, material.roughness );
    around = mix( around, hit.rgb, hit.a );
  }
  #endif
  radiance += around;
}
#endif
`;

const SSR = /* glsl */ `
#ifdef ROAD_SSR
float sceneViewZ( vec2 uv ) {
  vec4 ndc = vec4( vec3( uv, texture2D( uSceneDepth, uv ).x ) * 2.0 - 1.0, 1.0 );
  // Only the w row of the inverse view-projection is needed: its reciprocal is the distance along the view axis.
  return 1.0 / dot( vec4( uSceneMatrixInv[0].w, uSceneMatrixInv[1].w, uSceneMatrixInv[2].w, uSceneMatrixInv[3].w ), ndc );
}
// Marches the mirrored ray through last frame's picture. Returns colour and confidence. The steps are the same for
// every pixel: noise here would show as a ragged edge around everything that is mirrored.
vec4 traceScene( vec3 origin, vec3 dir, float rough ) {
  float jitter = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
  float t = 0.4;
  float stride = 0.36;
  float last = 0.0;
  for ( int i = 0; i < 24; i ++ ) {
    vec4 p = uSceneMatrix * vec4( origin + dir * t, 1.0 );
    if ( p.w < 0.1 ) break;
    vec2 uv = p.xy / p.w * 0.5 + 0.5;
    if ( uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0 ) break;
    float behind = p.w - sceneViewZ( uv );
    if ( behind > 0.04 ) {
      if ( behind < stride * 1.6 + 0.6 ) {
        // Close in on the surface between the last two steps.
        float a = last, b = t;
        for ( int k = 0; k < 5; k ++ ) {
          float m = ( a + b ) * 0.5;
          vec4 q = uSceneMatrix * vec4( origin + dir * m, 1.0 );
          vec2 quv = q.xy / q.w * 0.5 + 0.5;
          float gap = q.w - sceneViewZ( quv );
          if ( gap > 0.0 ) { b = m; uv = quv; behind = gap; } else a = m;
        }
        // A ray that slips behind an outline never touches it: its gap stays wide.
        float touch = 1.0 - smoothstep( 0.12, 0.45, behind / ( 1.0 + 0.02 * b ) );
        vec2 border = smoothstep( vec2( 0.0 ), vec2( 0.08 ), uv ) * ( 1.0 - smoothstep( vec2( 0.92 ), vec2( 1.0 ), uv ) );
        float fade = touch * border.x * border.y * ( 1.0 - smoothstep( 0.24, 0.56, rough ) ) * ( 1.0 - smoothstep( 90.0, 160.0, b ) );
        // A rough wet surface draws lights out into streaks: far along the view, a little across it. The further the
        // thing stands from the point that mirrors it, the longer the streak.
        vec4 hit = uSceneMatrix * vec4( origin + dir * b, 1.0 );
        float height = float( textureSize( uSceneColor, 0 ).y );
        float lobe = max( rough * rough * b / ( b + length( vViewPosition ) ), 4.0 / height );
        float lod = max( 0.0, log2( max( lobe * 0.22 * height, 0.5 ) ) );
        vec3 c = vec3( 0.0 );
        float on = 0.0;
        float all = 0.0;
        for ( int k = 0; k < 7; k ++ ) {
          float y = ( float( k ) + jitter ) / 3.5 - 1.0;
          vec2 q = uv + vec2( 0.0, y * lobe * 1.25 );
          float w = exp( - 2.6 * y * y );
          all += w;
          // Only what belongs to the thing that was hit; the share of it fades the outline as softly as the streak.
          w *= 1.0 - step( hit.w * 1.05 + 1.0, sceneViewZ( q ) );
          c += min( textureLod( uSceneColor, q, lod ).rgb, vec3( 12.0 ) ) * w;
          on += w;
        }
        return vec4( c / max( on, 1e-3 ), fade * smoothstep( 0.45, 0.95, on / all ) );
      }
    }
    last = t;
    stride *= 1.25;
    t += stride;
  }
  return vec4( 0.0 );
}
#endif
`;

const LIGHTS_END = /* glsl */ `
#include <lights_fragment_end>
{
  // Mountain shadow everywhere, plus a stand-in for tree shade beyond the reach of the shadow map.
  float far = smoothstep( uShadowFade.x, uShadowFade.y, vViewPosition.z );
  float dapple = mix( 1.0, 0.25 + 0.75 * smoothstep( 0.5, 0.72, nMid.b * 0.5 + nBroad.g * 0.5 ), vSite.y );
  float sunlit = vSite.w * mix( 1.0, dapple, far );
  reflectedLight.directDiffuse *= sunlit;
  reflectedLight.directSpecular *= sunlit;
  float cavity = mix( gOrm.r, 1.0, gPuddle );
  reflectedLight.indirectDiffuse *= cavity;
}
`;

export interface AsphaltMaterial extends MeshStandardMaterial {
  userData: { uniforms: AsphaltUniforms };
}

/**
 * Asphalt after rain. Geometry supplies
 *   uv      d, s in metres
 *   aRoad   half width left, half width right, centre line (0 dashed, 1 solid, 2 double), side of the mountain (-1 left … 1 right)
 *   aSite   wetness, canopy cover, visible sky fraction, sunlight past the mountains
 *   aDir    road direction, x and z
 *   aSnow   0..1 how much snow lies there; only read where the weather brings some
 */
export function createAsphaltMaterial(textures: AsphaltTextures, reflections: boolean, look: RoadLook = {}, litter: AsphaltTextures | null = null): AsphaltMaterial {
  const material = new MeshStandardMaterial({
    color: 0xffffff,
    roughness: 1,
    metalness: 0,
    map: textures.albedo,
    normalMap: textures.normal,
    roughnessMap: textures.orm,
    normalScale: new Vector2(0.9, 0.9),
  }) as AsphaltMaterial;
  const uniforms: AsphaltUniforms = {
    uNoise: { value: getNoiseTexture() },
    uWetness: { value: 1 },
    uHillside: { value: new Color(...(look.hillside ?? [0.13, 0.16, 0.1])) },
    uShadowFade: { value: new Vector2(85, 120) },
    uSceneColor: { value: null },
    uSceneDepth: { value: null },
    uSceneMatrix: { value: new Matrix4() },
    uSceneMatrixInv: { value: new Matrix4() },
    uSceneOn: { value: 0 },
  };
  material.userData.uniforms = uniforms;
  const map = mapFragment(look, SURFACES.asphalt.tile, !!litter?.packed);
  if (reflections) material.defines = { ...material.defines, ROAD_SSR: '' };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    if (litter) Object.assign(shader.uniforms, { uLitter: { value: litter.albedo }, uLitterOrm: { value: litter.orm } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${PARS_VERTEX}`)
      .replace('#include <project_vertex>', MAIN_VERTEX);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <normalmap_pars_fragment>', `#include <normalmap_pars_fragment>\n#define OWN_SKY\n${PARS_FRAGMENT}\n${litter ? 'uniform sampler2D uLitter;\nuniform sampler2D uLitterOrm;' : ''}\n${SSR}`)
      .replace('#include <map_fragment>', map)
      .replace('#include <roughnessmap_fragment>', ROUGHNESS_FRAGMENT)
      .replace('#include <normal_fragment_maps>', NORMAL_FRAGMENT)
      .replace('#include <lights_fragment_maps>', LIGHTS_MAPS)
      .replace('#include <lights_fragment_end>', LIGHTS_END);
  };
  material.customProgramCacheKey = () => `asphalt-${reflections ? 1 : 0}${litter?.packed ? 'p' : ''}-${JSON.stringify([look.asphalt, look.lines, look.edge])}`;
  return material;
}
