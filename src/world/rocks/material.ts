import { MeshStandardMaterial, type Texture } from 'three';
import type { RockLook } from '../plans/rocks';
import { packedOrm, type AsphaltTextures } from '../road/asphaltMaterial';
import { num, vec3 } from '../road/glsl';
import { SURFACES, surfaceMean } from '../road/surfaces';

export interface RockUniforms {
  uTime: { value: number };
  uNoise: { value: Texture };
}

interface RockOptions {
  /** Pictures of the modelled faces of a cut; of hero rocks the relief and, as `mask`, the colour of the stone. */
  relief?: Texture | null;
  mask?: Texture | null;
  /** The rocks stand in water at y = 0. */
  tide?: boolean;
  /** Two projections instead of one, and water that glitters. */
  rich: boolean;
}

const GREY: RockLook['tint'] = [[0.8, 0.8, 0.8], [1.05, 1.05, 1.05]];
const MOSS = [[0.014, 0.017, 0.006], [0.043, 0.053, 0.014]] as const;

/**
 * The stone of a place: its tiling surface set projected in metres, with rust, moss, water streaks, earth under the crest
 * and seeping water as its look says. The rock cut adds its baked relief; loose rocks in water the band that it keeps wet.
 * Hero rocks bring normals and colours of their own; the surface set gives them their grain. What a look leaves out is left out of
 * the shader as well.
 */
export function createRockMaterial(kind: 'cliff' | 'loose' | 'hero', look: RockLook, stone: AsphaltTextures, uniforms: RockUniforms, o: RockOptions): MeshStandardMaterial {
  const { relief: detail = null, mask: detailMask = null, tide = false, rich } = o;
  const { rust, soil, streaks = 0.5, wet = 0 } = look;
  const [dark, light] = look.tint ?? GREY!;
  const moss = look.moss?.amount ? look.moss : null;
  const [mossShade, mossLight] = moss?.colours ?? MOSS;
  const { tile } = SURFACES[look.surface];
  const mean = surfaceMean(look.surface);
  const grain = Number((1 / mean[1]).toFixed(1));
  const material = new MeshStandardMaterial({ color: 0xffffff, map: stone.albedo, normalMap: stone.normal, roughnessMap: stone.orm, roughness: 1 });
  material.name = `rock-${kind}`;
  material.defines = { ...material.defines, ...(kind === 'cliff' ? { ROCK_CLIFF: '' } : kind === 'hero' ? { ROCK_HERO: '' } : {}), ...(detail && detailMask ? { ROCK_RELIEF: '' } : {}), ...(rich ? { ROCK_RICH: '' } : {}) };
  const orm = (at: 'A' | 'B' | 'D'): string => (stone.packed ? packedOrm(`colour${at}`, `relief${at}`) : `textureGrad(roughnessMap, uv${at}, dx${at}, dy${at})`);
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, { uRelief: { value: detail }, uReliefMask: { value: detailMask } });
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
#ifndef ROCK_HERO
attribute vec4 aMask;
varying vec4 vMask;
#endif
varying vec3 vRockP;
varying vec3 vRockN;
#ifdef ROCK_HERO
attribute vec2 aHero;
varying vec2 vHero;
varying vec3 vHeroX;
varying vec3 vHeroY;
#endif
#ifdef ROCK_CLIFF
attribute vec4 aCliff;
attribute vec2 aAtlas;
attribute vec2 aOut;
varying vec2 vAtlas;
varying vec2 vOut;
varying float vCrest;
#else
varying float vSeed;
#endif`,
      )
      .replace(
        '#include <project_vertex>',
        /* glsl */ `#include <project_vertex>
#ifndef ROCK_HERO
vMask = aMask;
#endif
#ifdef ROCK_CLIFF
// Frame of the cut: along the face, up, towards the road.
vRockP = vec3(aCliff.x, aCliff.y, -aCliff.z);
vRockN = vec3(dot(objectNormal.xz, vec2(-aOut.y, aOut.x)), objectNormal.y, -dot(objectNormal.xz, aOut));
vAtlas = aAtlas;
vOut = aOut;
vCrest = aCliff.w;
#else
vec4 rockWorld = vec4(transformed, 1.0);
vec3 rockNormal = objectNormal;
vSeed = 0.0;
#ifdef USE_BATCHING
rockWorld = batchingMatrix * rockWorld;
rockNormal = mat3(batchingMatrix) * rockNormal;
vSeed = fract(dot(batchingMatrix[3].xz, vec2(0.137, 0.271)));
#endif
vRockP = (modelMatrix * rockWorld).xyz;
vRockN = mat3(modelMatrix) * rockNormal;
#ifdef ROCK_HERO
vHero = aHero;
vHeroX = vec3(1.0, 0.0, 0.0);
vHeroY = vec3(0.0, 1.0, 0.0);
#ifdef USE_BATCHING
vHeroX = normalize(batchingMatrix[0].xyz);
vHeroY = normalize(batchingMatrix[1].xyz);
#endif
#endif
#endif`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
uniform sampler2D uNoise;
uniform float uTime;
#ifndef ROCK_HERO
varying vec4 vMask;
#endif
varying vec3 vRockP;
varying vec3 vRockN;
#ifdef ROCK_HERO
uniform sampler2D uRelief;
uniform sampler2D uReliefMask;
varying vec2 vHero;
varying vec3 vHeroX;
varying vec3 vHeroY;
#endif
#ifdef ROCK_CLIFF
uniform sampler2D uRelief;
uniform sampler2D uReliefMask;
varying vec2 vAtlas;
varying vec2 vOut;
varying float vCrest;
#else
varying float vSeed;
#endif
vec2 rockUv(vec3 p, int axis) { return axis == 0 ? p.zy : axis == 1 ? p.xz : p.xy; }
vec3 rockBump(vec2 n, int axis) { return axis == 0 ? vec3(0.0, n.y, n.x) : axis == 1 ? vec3(n.x, 0.0, n.y) : vec3(n.x, n.y, 0.0); }`,
      )
      .replace(
        '#include <map_fragment>',
        /* glsl */ `
#ifdef USE_COLOR_ALPHA
// A rock on its way to another level of detail, see crossfade.ts.
if (vColor.r < 0.999) {
  float grain = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))));
  if (vColor.r > 0.0 ? grain >= vColor.r : grain < -vColor.r) discard;
}
#endif
vec3 rockNg = normalize(vRockN);
vec3 rockN = rockNg;
#ifdef ROCK_HERO
vec3 heroRelief = texture2D(uRelief, vHero).rgb;
float rockAo = heroRelief.b;
float rockShelter = 0.35 + 0.6 * (1.0 - rockAo);
float rockRidge = 0.5;
{
  vec2 q = heroRelief.rg * 2.0 - 1.0;
  vec3 n = vec3(q.x, 1.0 - abs(q.x) - abs(q.y), q.y);
  if (n.y < 0.0) n.xz = (1.0 - abs(q.yx)) * vec2(q.x >= 0.0 ? 1.0 : -1.0, q.y >= 0.0 ? 1.0 : -1.0);
  rockN = normalize(n.x * vHeroX + n.y * vHeroY + n.z * cross(vHeroX, vHeroY));
}
#else
float rockAo = vMask.r;
float rockShelter = vMask.g;
float rockRidge = vMask.b;
#endif
#if defined(ROCK_CLIFF) && defined(ROCK_RELIEF)
{
  float front = smoothstep(0.38, 0.72, rockNg.z);
  rockN = normalize(mix(rockNg, texture2D(uRelief, vAtlas).xyz * 2.0 - 1.0, front));
  vec3 baked = texture2D(uReliefMask, vAtlas).rgb;
  rockAo = mix(rockAo, baked.r, front);
  rockRidge = mix(rockRidge, baked.g, front);
}
#endif
// The surface set on the two planes that face the surface best.
vec3 rockQ = vRockP / ${num(tile)};
#ifndef ROCK_CLIFF
rockQ += vSeed * vec3(7.3, 3.1, 5.7);
#endif
vec3 rockDx = dFdx(rockQ);
vec3 rockDy = dFdy(rockQ);
vec3 rockA = abs(rockNg);
int axisA = rockA.x > rockA.y && rockA.x > rockA.z ? 0 : rockA.y > rockA.z ? 1 : 2;
int axisC = rockA.x < rockA.y && rockA.x < rockA.z ? 0 : rockA.y < rockA.z ? 1 : 2;
if (axisC == axisA) axisC = (axisA + 1) % 3;
int axisB = 3 - axisA - axisC;
vec2 rockW = clamp((vec2(rockA[axisA], rockA[axisB]) - 0.5773) / 0.4227, 0.0, 1.0) + vec2(0.02, 0.0);
rockW /= rockW.x + rockW.y;
vec2 uvA = rockUv(rockQ, axisA);
vec2 dxA = rockUv(rockDx, axisA);
vec2 dyA = rockUv(rockDy, axisA);
vec4 colourA = textureGrad(map, uvA, dxA, dyA);
vec4 reliefA = textureGrad(normalMap, uvA, dxA, dyA);
vec3 stone = colourA.rgb;
vec3 stoneOrm = ${orm('A')}.rgb;
vec3 stoneBump = rockBump(reliefA.xy * 2.0 - 1.0, axisA);
#ifdef ROCK_RICH
if (rockW.y > 0.03) {
  vec2 uvB = rockUv(rockQ, axisB) + 0.37;
  vec2 dxB = rockUv(rockDx, axisB);
  vec2 dyB = rockUv(rockDy, axisB);
  vec4 colourB = textureGrad(map, uvB, dxB, dyB);
  vec4 reliefB = textureGrad(normalMap, uvB, dxB, dyB);
  stone = mix(stone, colourB.rgb, rockW.y);
  stoneOrm = mix(stoneOrm, ${orm('B')}.rgb, rockW.y);
  stoneBump = mix(stoneBump, rockBump(reliefB.xy * 2.0 - 1.0, axisB), rockW.y);
}
#endif
// The same stone again, three and a half times finer: grain and chips for the camera beside the wall.
float fineFade = 1.0 - smoothstep(0.004, 0.016, max(length(dxA), length(dyA)));
float grit = 0.5;
if (fineFade > 0.01) {
  vec2 uvD = uvA * 3.61 + 0.13;
  vec2 dxD = dxA * 3.61;
  vec2 dyD = dyA * 3.61;
  vec4 colourD = textureGrad(map, uvD, dxD, dyD);
  vec4 reliefD = textureGrad(normalMap, uvD, dxD, dyD);
  stoneBump += rockBump(reliefD.xy * 2.0 - 1.0, axisA) * 0.75 * fineFade;
  grit = mix(0.5, ${orm('D')}.b, fineFade);
  stone *= 1.0 + (colourD.g * ${num(grain)} - 1.0) * 0.55 * fineFade;
}
rockN = normalize(rockN + stoneBump * 1.15);
#ifdef ROCK_HERO
stone = texture2D(uReliefMask, vHero).rgb * mix(vec3(1.0), stone / ${vec3(mean)}, 0.85);
#endif

#ifdef ROCK_CLIFF
vec2 rockM = vRockP.xy;
#else
vec2 rockM = vec2(vRockP.x + vRockP.z * 0.62, vRockP.y + vRockP.z * 0.41 - vRockP.x * 0.23);
#endif
vec4 broad = texture2D(uNoise, rockM / 23.0);
vec4 mottle = texture2D(uNoise, rockM / 5.3 + 0.37);
float steep = 1.0 - smoothstep(0.35, 0.85, rockN.y);

stone *= mix(${vec3(dark)}, ${vec3(light)}, smoothstep(0.3, 0.7, broad.r));
${rust ? /* glsl */ `float rust = smoothstep(0.56, 0.78, mottle.r * 0.6 + broad.b * 0.35 + rockShelter * 0.12);
stone = mix(stone, stone * ${vec3(rust.tint)}, rust * ${num(rust.amount)});` : ''}
stone *= 1.0 + 0.55 * (rockRidge - 0.5);

float rockWet = 0.0;
float rockSeep = 0.0;
float rockMossGain = 0.0;
#ifdef ROCK_CLIFF
${soil ? /* glsl */ `// Rotted rock and earth under the crest and in the deepest joints.
float soil = smoothstep(1.3, -0.2, vCrest + (mottle.g - 0.5) * 2.6 + (broad.r - 0.5) * 2.4);
soil = max(soil, smoothstep(0.55, 0.9, rockShelter + (mottle.r - 0.5) * 0.5) * 0.45) * (0.55 + 0.45 * steep);
stone = mix(stone, ${vec3(soil.colour)} * (0.55 + stoneOrm.b * 0.75) * (0.8 + 0.4 * broad.g), soil * ${num(soil.amount)});` : ''}
// Water comes over the crest in narrow black streaks and out of the joints in broader seeps.
// Walls that face along the road need the depth as well, or the streaks lie flat on them.
float across = vRockP.x + vRockP.z * 0.8;
float streak = texture2D(uNoise, vec2(across / 4.1, vRockP.y / 31.0 + 0.2)).r * 0.75 + texture2D(uNoise, vec2(across / 1.7, vRockP.y / 19.0)).g * 0.25;
streak = smoothstep(0.47, 0.66, streak) * steep;
${wet ? /* glsl */ `float well = texture2D(uNoise, vec2(vRockP.x / 37.0, 0.31 + vRockP.y / 260.0)).r * 0.7 + texture2D(uNoise, vec2(vRockP.x / 6.1, 0.7 + vRockP.y / 74.0)).g * 0.3;
rockSeep = smoothstep(0.535, 0.62, well + (mottle.g - 0.5) * 0.08) * steep${wet === 1 ? '' : ` * ${num(wet)}`};` : ''}
${wet ? `rockWet = max(streak * ${num(0.6 * wet)}, rockSeep);` : ''}
stone *= 1.0 - ${num(0.7 * streaks)} * streak;
stone *= 1.0 - 0.45 * rockSeep;
float foot = smoothstep(3.0, 0.1, vRockP.y + (broad.g - 0.5) * 3.4);
rockMossGain = 0.05 + foot * (0.40 + 0.3 * rockShelter) + rockSeep * 0.16 + smoothstep(2.4, 0.0, vCrest) * 0.20;
#else
${tide ? /* glsl */ `// The sea keeps a band dark; just above it grow pale crusts, in it a film of brown-green weed.
float tide = vRockP.y - 0.9 - (broad.r - 0.5) * 1.6 - (mottle.g - 0.5) * 0.9;
float sea = smoothstep(1.2, 0.2, tide);
float coast = smoothstep(11.0, 5.0, vRockP.y);
stone = mix(stone, stone * vec3(0.98, 0.87, 0.81), coast);
stone = mix(stone, vec3(0.36, 0.34, 0.30), coast * smoothstep(0.5, 1.2, tide) * smoothstep(2.6, 1.4, tide) * smoothstep(0.48, 0.62, mottle.g) * 0.35);
stone = mix(stone, stone * vec3(0.30, 0.29, 0.26) + vec3(0.004, 0.007, 0.002) * smoothstep(0.0, -0.6, tide), sea);
rockWet = sea * 0.95;
rockMossGain = -1.2 * coast;` : 'float coast = 0.0;'}
float drip = smoothstep(0.52, 0.70, texture2D(uNoise, vec2(rockM.x / 2.9, vRockP.y / 17.0)).r) * steep;
stone *= 1.0 - ${num((kind === 'hero' ? 0.2 : 0.5) * streaks)} * drip * (1.0 - coast);
#endif

${moss ? /* glsl */ `// Moss cushions on everything that faces up, in the shelter of joints, and all over the foot.
float moss = smoothstep(0.30, 0.86, rockN.y) * 0.62 + rockShelter * 0.22 + rockMossGain + (mottle.r - 0.5) * 1.1 + (broad.g - 0.5) * 0.9 + (stoneOrm.b - 0.5) * 0.45 + (0.5 - grit) * 0.55 - (rockRidge - 0.5) * 0.5;
moss = smoothstep(${num(0.36 + (1 - moss.amount) * 0.7)}, ${num(0.58 + (1 - moss.amount) * 0.7)}, moss);
vec3 mossColour = mix(${vec3(mossShade)}, ${vec3(mossLight)}, clamp(0.12 + 0.9 * (grit - 0.2) + 0.6 * (mottle.b - 0.5) + 0.4 * rockN.y - 0.35 * rockWet, 0.0, 1.0));
stone = mix(stone, mossColour, moss * 0.94);` : 'float moss = 0.0;'}
rockWet *= 1.0 - (0.72 - 0.34 * rockSeep) * moss;
stone *= mix(0.60, 1.0, smoothstep(0.05, 0.75, rockAo));

// A thin film runs down the seeps and glitters.
#if defined(ROCK_CLIFF) && defined(ROCK_RICH)
if (rockSeep > 0.02) {
  vec2 flow = vec2((vRockP.x + vRockP.z * 0.8) * 1.3, vRockP.y * 0.24 + uTime * 0.07);
  float a = texture2D(uNoise, flow).g;
  vec2 ripple = vec2(texture2D(uNoise, flow + vec2(0.012, 0.0)).g - a, texture2D(uNoise, flow + vec2(0.0, 0.012)).g - a);
  // Water lies smooth over the grain of the stone and breaks the light in its own small waves.
  rockN = normalize(mix(rockN, rockNg, 0.35 * rockSeep) + vec3(ripple * 5.0 * rockSeep * (1.0 - 0.7 * moss), 0.0));
}
#endif
diffuseColor.rgb *= stone;
`,
      )
      .replace('#include <color_fragment>', '')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(mix(clamp(stoneOrm.g + 0.04, 0.0, 1.0), 0.95, moss), mix(0.24, 0.13, rockSeep), rockWet * 0.92);')
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `
#ifdef ROCK_CLIFF
vec3 rockWorldN = rockN.x * vec3(-vOut.y, 0.0, vOut.x) + rockN.y * vec3(0.0, 1.0, 0.0) - rockN.z * vec3(vOut.x, 0.0, vOut.y);
#else
vec3 rockWorldN = rockN;
#endif
normal = normalize((viewMatrix * vec4(rockWorldN, 0.0)).xyz);
`,
      )
      .replace(
        '#include <aomap_fragment>',
        /* glsl */ `
float rockOcclusion = rockAo * mix(1.0, stoneOrm.r, 0.8);
reflectedLight.indirectDiffuse *= rockOcclusion;
reflectedLight.indirectSpecular *= rockOcclusion * rockAo;
`,
      );
  };
  material.customProgramCacheKey = () => `rock-${kind}${stone.packed ? 'p' : ''}-${detail ? 1 : 0}-${rich ? 1 : 0}-${tide ? 1 : 0}-${JSON.stringify(look)}`;
  return material;
}
