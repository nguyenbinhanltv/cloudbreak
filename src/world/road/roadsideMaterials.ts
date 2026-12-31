import { Color, DoubleSide, MeshStandardMaterial, Vector2, Vector3, type Texture } from 'three';
import type { MasonryLook, Rgb } from '../plans/road';
import { packedOrm, type AsphaltTextures } from './asphaltMaterial';
import { num } from './glsl';
import { muralFragment } from './mural';
import { getNoiseTexture } from './noise';
import { SURFACES, type SurfaceName } from './surfaces';

/** How readily moss settles on it, 0..1. */
const MOSS = { concrete: 0.3, stone: 0.62, granite: 0.38, fieldstone: 0.34, earth: 0.3, retaining: 0.36, shoulder: 0.3 } as const;
export type RoadsidePart = keyof typeof MOSS;

/**
 * Drain holes of a tall concrete wall, one every two metres in rows above each other, some of them blocked or missing,
 * with the stain that each has drawn down the face. Works on faces with vertex alpha 1; UVs start 0.15 m below the road.
 */
const drains = (moss: number, stains: number, panels: boolean): string => /* glsl */ `
float drainWet = 0.0;
if (vColor.a > 0.5) {
  float up = vMetres.y - 0.15;
  vec2 cell = vec2(floor(vMetres.x / 2.0), floor((up + 1.05) / 1.15));
  float id = fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453);
  vec2 hole = vec2((fract(vMetres.x / 2.0) - 0.5) * 2.0 + (id - 0.5) * 0.12, up - cell.y * 1.15);
  float there = step(0.18, id) * step(0.5, cell.y) * step(cell.y, 2.5);
  float fw = max(fwidth(vMetres.x), 1e-4) * 0.75;
  float r = length(hole);
  // Below the pipe the water spreads and dries before the next one.
  float fall = max(-hole.y, 0.0);
  float wander = (texture2D(uNoise, vec2(cell.x * 0.31 + 0.2, vMetres.y / 3.0)).g - 0.5) * 0.16 * min(1.0, fall * 2.0);
  float spread = 0.055 + 0.12 * fall;
  float run = exp(-pow((hole.x + wander) / spread, 2.0)) * step(hole.y, 0.0) * (0.35 + 0.65 * fract(id * 7.3)) * there;
  run *= 1.0 - smoothstep(0.35 + 0.35 * fract(id * 3.7), 1.03, fall);
  run *= 0.55 + 0.9 * texture2D(uNoise, vec2(vMetres.x / 0.9, vMetres.y / 7.0)).g;
  drainWet = clamp(run, 0.0, 1.0);
  float lime = step(0.72, id) * drainWet;
  diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.045, 0.043, 0.036), vec3(0.036, 0.048, 0.018), ${num(moss)}), drainWet * ${num(0.55 + 0.4 * stains)} * (1.0 - lime));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.41, 0.37), lime * 0.5);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.24, 0.24, 0.225), (1.0 - smoothstep(0.052, 0.052 + fw, r)) * there);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.006), (1.0 - smoothstep(0.04, 0.04 + fw, r)) * there);
${panels ? /* glsl */ `  // Joints between the panels and the lifts of the formwork.
  float joint = abs(fract(vMetres.x / 3.0 + 0.5) - 0.5) * 3.0;
  float lift = abs(fract(vMetres.y / 1.25 + 0.5) - 0.5) * 1.25;
  float seam = max(1.0 - smoothstep(0.012, 0.012 + fw, joint), 0.55 * (1.0 - smoothstep(0.006, 0.006 + fw, lift)));
  diffuseColor.rgb *= 1.0 - 0.75 * seam;` : ''}
}
`;

/**
 * Concrete, stone and rock along the road. Vertex colour carries paint and baked shade; alpha carries how much
 * of the colour is paint (1) or bare material (0). UVs are metres. What tells one stone from another is numbers and pictures,
 * not code: all of a road share one program (two where some of the pictures are packed), as each one more is a wait before
 * the first race on a new machine. Tall walls have drains and a mural of their own.
 */
export function createRoadsideMaterial(part: RoadsidePart, surface: SurfaceName, textures: AsphaltTextures, look: MasonryLook = {}, tint?: Rgb): MeshStandardMaterial {
  const { moss: wet = 0.4, stains = 0.6, mossColour = [0.055, 0.075, 0.022] } = look;
  const { tile } = SURFACES[surface];
  const walled = part === 'retaining';
  const material = new MeshStandardMaterial({
    color: tint ? new Color(...tint) : 0xffffff,
    map: textures.albedo,
    normalMap: textures.normal,
    roughnessMap: textures.orm,
    normalScale: new Vector2(1, 1),
    roughness: 1,
    vertexColors: true,
  });
  const uniforms = {
    uTile: { value: tile },
    uMoss: { value: MOSS[part] * wet },
    uMossColour: { value: new Vector3(...mossColour) },
    uStains: { value: stains },
  };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, { uNoise: { value: getNoiseTexture() } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vMetres;\nvarying vec3 vSideWorld;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvMetres = uv;\nvSideWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vMetres;\nvarying vec3 vSideWorld;\nuniform sampler2D uNoise;\nuniform float uTile;\nuniform float uMoss;\nuniform vec3 uMossColour;\nuniform float uStains;')
      .replace(
        '#include <map_fragment>',
        /* glsl */ `
vec2 uvS = vMetres / uTile;
vec4 sideN = texture2D(uNoise, vMetres / 9.0);
vec4 sideF = texture2D(uNoise, vMetres / 2.3 + 0.4);
vec4 sideColour = texture2D(map, uvS);
vec4 sideRelief = texture2D(normalMap, uvS);
vec3 sideAlbedo = sideColour.rgb;
vec4 sideOrm = ${textures.packed ? packedOrm('sideColour', 'sideRelief') : 'texture2D(roughnessMap, uvS)'};
sideAlbedo *= mix(0.78, 1.18, sideN.r);
diffuseColor.rgb *= sideAlbedo;
`,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
float chip = smoothstep(0.30, 0.46, sideF.g * 0.7 + sideOrm.b * 0.35);
float painted = ${walled ? '0.0' : 'vColor.a * chip'};
vec3 bare = diffuseColor.rgb * mix(vec3(dot(vColor.rgb, vec3(0.333))), vColor.rgb, 1.0 - vColor.a);
diffuseColor.rgb = mix(bare, vColor.rgb * (0.82 + 0.3 * sideN.g), painted * 0.9);
// Damp streaks and moss: from the foot upwards, in the joints, and wherever the noise lets them settle.
float streak = smoothstep(0.52, 0.74, texture2D(uNoise, vec2(vMetres.x / 3.1, vMetres.y / 21.0)).r);
float mossy = smoothstep(0.42, 0.72, sideN.g * 0.65 + (1.0 - sideOrm.b) * 0.34) * uMoss * (1.0 - painted * 0.55);
diffuseColor.rgb *= 1.0 - 0.42 * uStains * streak;
diffuseColor.rgb = mix(diffuseColor.rgb, uMossColour * (0.6 + sideF.r), mossy);
${walled && look.mural ? muralFragment(look.mural) : ''}${walled ? drains(wet, stains, look.concreteWall === 'panels') : ''}diffuseColor.a = 1.0;
`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        /* glsl */ `
float roughnessFactor = roughness * sideOrm.g;
roughnessFactor = mix(roughnessFactor, 0.42, streak * 0.75 * uStains);
${walled ? `roughnessFactor = mix(roughnessFactor, 0.36, drainWet * ${num(0.6 * wet)});` : ''}
`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `
vec3 mapN = sideRelief.xyz * 2.0 - 1.0;${textures.packed ? '\nmapN.z = sqrt(max(0.0, 1.0 - dot(mapN.xy, mapN.xy)));' : ''}
mapN.xy *= normalScale;
normal = normalize(tbn * mapN);
`,
      )
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= sideOrm.r;\nreflectedLight.indirectSpecular *= sideOrm.r;');
  };
  material.customProgramCacheKey = () => `roadside${textures.packed ? '-p' : ''}${walled ? `-wall-${JSON.stringify([wet, stains, look.concreteWall, look.mural])}` : ''}`;
  return material;
}

export function createSteelMaterial(environmentTexture: Texture | null = null): MeshStandardMaterial {
  return new MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    metalness: 0.72,
    roughness: 0.46,
    side: DoubleSide,
    envMap: environmentTexture,
  });
}

/** Bamboo and timber of the fence: UVs already fit the picture, colour is only shade and tone. */
export function createFenceMaterial(textures: AsphaltTextures): MeshStandardMaterial {
  return new MeshStandardMaterial({ map: textures.albedo, normalMap: textures.normal, roughnessMap: textures.orm, roughness: 1, vertexColors: true, side: DoubleSide });
}

/** Grass and roots cut out of a picture along the top of a bank. */
export function createTurfMaterial(map: Texture | null, multisampled: boolean): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ map, roughness: 0.85, vertexColors: true, side: DoubleSide });
  if (!map) material.visible = false;
  else if (multisampled) material.alphaToCoverage = true;
  else material.alphaTest = 0.45;
  return material;
}
