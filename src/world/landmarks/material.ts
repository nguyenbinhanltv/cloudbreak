import {
  Color,
  DataArrayTexture,
  DoubleSide,
  FrontSide,
  LinearFilter,
  LinearMipmapLinearFilter,
  MeshStandardMaterial,
  NoColorSpace,
  RGBAFormat,
  RepeatWrapping,
  SRGBColorSpace,
  UnsignedByteType,
  Vector4,
  type IUniform,
  type Texture,
} from 'three';
import type { AssetManager } from '../../core/AssetManager';
import { breathe } from '../../core/pace';
import { getNoiseTexture } from '../road/noise';
import { COMMON, type Surface, type SurfaceTable } from './surfaces';

/** Values shared by all landmark materials; change them once and everything follows. */
export interface LandmarkUniforms {
  [name: string]: IUniform;
  /** Seconds, for cloth in the wind. */
  uTime: IUniform<number>;
  /** 0 day .. 1 night: lamps behind the windows. */
  uNight: IUniform<number>;
  /** One over the exposure of the picture: lamps shine as bright in the photo whatever the light of the day. */
  uLamp: IUniform<number>;
  /** 0 dry .. 1 rained on. */
  uWet: IUniform<number>;
}

interface SurfaceArrays {
  /** What the layers are, in their order. */
  layers: readonly Surface[];
  /** rgb = colour (sRGB), a = cavity. */
  color: Texture;
  /** rg = normal, b = roughness, a = metalness or glow. */
  shape: Texture;
}

function pixels(texture: Texture, width: number, height: number): Uint8ClampedArray {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(texture.image as CanvasImageSource, 0, 0, width, height);
  return g.getImageData(0, 0, width, height).data;
}

function arrayTexture(data: Uint8Array<ArrayBuffer>, size: number, layers: number, srgb: boolean, anisotropy: number): DataArrayTexture {
  const t = new DataArrayTexture(data, size, size, layers);
  t.format = RGBAFormat;
  t.type = UnsignedByteType;
  t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = anisotropy;
  t.needsUpdate = true;
  return t;
}

type Pictures = readonly [albedo: Texture, normal: Texture, mask: Texture];

/** The three tall pictures of one set of layers, or null when one is missing or has another number of squares. */
async function loadSet(assets: AssetManager, folder: string, layers: number): Promise<Pictures | null> {
  const [albedo, normal, mask] = await Promise.all([
    assets.texture(`textures/${folder}/albedo.webp`, { srgb: true }),
    assets.texture(`textures/${folder}/normal.webp`),
    assets.texture(`textures/${folder}/mask.webp`),
  ]);
  const image = albedo?.image as { width: number; height: number } | undefined;
  return albedo && normal && mask && image && image.height === image.width * layers ? [albedo, normal, mask] : null;
}

/** The same two arrays from the compressed copies, which tools/ktx2.py has packed already. */
async function loadPacked(assets: AssetManager, anisotropy: number, folders: string[], layers: number): Promise<Pick<SurfaceArrays, 'color' | 'shape'> | null> {
  const [color, shape] = await Promise.all([
    assets.layers(folders.map((f) => `textures/${f}/layers_colour`), { srgb: true, anisotropy }),
    assets.layers(folders.map((f) => `textures/${f}/layers_shape`), { anisotropy }),
  ]);
  if (color?.image.depth === layers && shape?.image.depth === layers) return { color, shape };
  color?.dispose();
  shape?.dispose();
  return null;
}

/** Builds the two texture arrays from the tall pictures of every set, with flat colours where a picture is missing. */
export async function loadSurfaceArrays(assets: AssetManager, anisotropy: number, table: SurfaceTable = COMMON): Promise<SurfaceArrays> {
  const extra = table.sets.map((s) => ({ folder: s.folder, surfaces: s.layers }));
  const sets = [{ folder: 'landmarks', surfaces: COMMON.layers }, ...extra];
  const layers = table.layers.length;
  const packed = await loadPacked(assets, anisotropy, sets.map((s) => s.folder), layers);
  if (packed) return { layers: table.layers, ...packed };
  const loaded = await Promise.all(sets.map((s) => loadSet(assets, s.folder, s.surfaces.length)));
  const size = Math.max(4, ...loaded.map((p) => (p ? (p[0].image as { width: number }).width : 0)));
  const count = size * size;
  const color = new Uint8Array(count * layers * 4);
  const shape = new Uint8Array(count * layers * 4);
  let first = 0;
  for (const [set, { surfaces }] of sets.entries()) {
    const pictures = loaded[set];
    const o0 = first * count * 4;
    if (pictures) {
      const read: Uint8ClampedArray[] = [];
      for (const t of pictures) {
        await breathe();
        read.push(pixels(t, size, size * surfaces.length));
      }
      const [a, n, m] = read;
      for (let i = 0, o = o0; i < a.length; i += 4, o += 4) {
        if ((i & 0xfffff) === 0) await breathe();
        color[o] = a[i];
        color[o + 1] = a[i + 1];
        color[o + 2] = a[i + 2];
        color[o + 3] = m[i];
        shape[o] = n[i];
        shape[o + 1] = n[i + 1];
        shape[o + 2] = n[i + 2];
        shape[o + 3] = m[i + 1];
      }
      for (const t of pictures) t.dispose();
    } else {
      surfaces.forEach((s, layer) => {
        for (let i = 0; i < count; i++) {
          const o = o0 + (layer * count + i) * 4;
          const grain = 0.93 + 0.14 * (((i * 7919 + layer * 31) % 17) / 16);
          color[o] = s.flat[0] * grain;
          color[o + 1] = s.flat[1] * grain;
          color[o + 2] = s.flat[2] * grain;
          color[o + 3] = 235;
          shape[o] = shape[o + 1] = 128;
          shape[o + 2] = s.flat[3] * 255;
          shape[o + 3] = s.metal * 200;
        }
      });
    }
    first += surfaces.length;
  }
  return { layers: table.layers, color: arrayTexture(color, size, layers, true, anisotropy), shape: arrayTexture(shape, size, layers, false, anisotropy) };
}

export function createLandmarkUniforms(): LandmarkUniforms {
  return { uTime: { value: 0 }, uNight: { value: 0 }, uLamp: { value: 1 }, uWet: { value: 0.6 } };
}

/**
 * Windows, signs and painted numbers lie a few centimetres in front of their wall. Far away the depth buffer cannot tell
 * them apart, so pictures are tested as if they were a little nearer to the eye; on the screen nothing moves.
 */
const PULL_FORWARD = /* glsl */ `{
  vec4 nearer = projectionMatrix * vec4( mvPosition.xyz * 0.9985, 1.0 );
  gl_Position.z = nearer.z / nearer.w * gl_Position.w;
}
`;

const vertexDeclarations = (layers: number): string => /* glsl */ `
attribute vec4 aSurf;
uniform vec4 uSurface[ ${layers} ];
varying vec2 vTile;
varying vec2 vWear;
varying vec3 vSite;
flat varying vec4 vLayer;
flat varying vec2 vKind;
`;

const VERTEX_BODY = /* glsl */ `
vTile = uv;
vWear = aSurf.zw;
{
  int first = int( aSurf.x + 0.5 );
  int second = int( aSurf.y + 0.5 );
  vec4 a = uSurface[ first ];
  vec4 b = uSurface[ second ];
  vLayer = vec4( aSurf.xy, max( a.x, 0.01 ) / max( b.x, 0.01 ), a.x );
  vKind = a.yz;
  if ( a.x < 0.005 ) ${PULL_FORWARD}
  #ifdef MOVING
    vSite = transformed;
  #else
    vec4 site = vec4( transformed, 1.0 );
    #ifdef USE_BATCHING
      site = batchingMatrix * site;
    #endif
    #ifdef USE_INSTANCING
      site = instanceMatrix * site;
    #endif
    vSite = ( modelMatrix * site ).xyz;
  #endif
}
`;

const FRAGMENT_DECLARATIONS = /* glsl */ `
uniform sampler2DArray tSurfaceColor;
uniform sampler2DArray tSurfaceShape;
uniform sampler2D uNoise;
uniform float uNight;
uniform float uLamp;
uniform float uWet;
uniform float uDayGlow;
varying vec2 vTile;
varying vec2 vWear;
varying vec3 vSite;
flat varying vec4 vLayer;
flat varying vec2 vKind;
vec4 surfShape;
float surfCavity;
float surfMoss;
float surfAo;
vec3 surfColor;
`;

/**
 * One or two surfaces per triangle. Where two meet (plaster left on brick), the border follows noise and the relief of the
 * upper layer instead of fading. Moss and rain darkening come from the vertices and break up along the same noise.
 */
const FRAGMENT_COLOR = /* glsl */ `
{
  vec2 dx = dFdx( vTile );
  vec2 dy = dFdy( vTile );
  vec4 a = textureGrad( tSurfaceColor, vec3( vTile, vLayer.x ), dx, dy );
  surfShape = textureGrad( tSurfaceShape, vec3( vTile, vLayer.x ), dx, dy );
  vec2 wall = vec2( vSite.x + vSite.z * 0.83, vSite.y );
  vec4 broad = texture2D( uNoise, vec2( wall.x * 0.031, wall.y * 0.027 ) );
  vec4 close = texture2D( uNoise, vec2( wall.x * 0.19, wall.y * 0.17 ) + broad.rg * 0.3 );
  if ( vWear.x > 0.004 ) {
    vec2 uv2 = vTile * vLayer.z;
    vec4 b = textureGrad( tSurfaceColor, vec3( uv2, vLayer.y ), dx * vLayer.z, dy * vLayer.z );
    vec4 s = textureGrad( tSurfaceShape, vec3( uv2, vLayer.y ), dx * vLayer.z, dy * vLayer.z );
    float edge = vWear.x * 1.5 - 0.25 - ( close.r * 0.55 + close.g * 0.45 ) + ( b.a - 0.8 ) * 0.25;
    float t = smoothstep( - 0.05, 0.05, edge );
    float rim = smoothstep( - 0.16, - 0.02, edge ) * ( 1.0 - t );
    a = mix( a, b, t );
    a.rgb *= 1.0 - 0.5 * rim;
    surfShape = mix( surfShape, s, t );
  }
  surfCavity = a.a;
  // Tints are stored as square roots to keep dark colours clean in eight bits.
  vec3 tint = vColor.rgb * vColor.rgb;
  surfAo = vColor.a;
  surfColor = a.rgb * tint;
  if ( vLayer.w > 0.01 ) surfColor *= mix( vec3( 0.80, 0.80, 0.78 ), vec3( 1.13, 1.12, 1.10 ), broad.r );
  float grime = ( 1.0 - surfAo ) * 0.6 + ( 1.0 - surfCavity ) * 0.25;
  surfColor *= 1.0 - 0.34 * grime;
  surfMoss = 0.0;
  if ( vWear.y > 0.004 ) {
    float m = vWear.y * 1.35 - 0.30 - ( close.g * 0.6 + broad.g * 0.4 ) + ( 0.85 - surfCavity ) * 0.55;
    surfMoss = smoothstep( - 0.10, 0.16, m );
    vec3 moss = mix( vec3( 0.026, 0.033, 0.011 ), vec3( 0.105, 0.115, 0.042 ), close.r * 0.75 + 0.35 * surfCavity );
    surfColor = mix( surfColor, moss, surfMoss * 0.88 );
  }
  diffuseColor = vec4( surfColor, 1.0 );
}
`;

const FRAGMENT_NORMAL = /* glsl */ `
{
  vec3 q0 = dFdx( - vViewPosition );
  vec3 q1 = dFdy( - vViewPosition );
  vec2 st0 = dFdx( vTile );
  vec2 st1 = dFdy( vTile );
  vec3 q1p = cross( q1, normal );
  vec3 q0p = cross( normal, q0 );
  vec3 T = q1p * st0.x + q0p * st1.x;
  vec3 B = q1p * st0.y + q0p * st1.y;
  float det = max( dot( T, T ), dot( B, B ) );
  float scale = det == 0.0 ? 0.0 : inversesqrt( det );
  vec2 slope = ( surfShape.xy * 2.0 - 1.0 ) * ( 1.0 - 0.5 * surfMoss );
  vec3 mapN = vec3( slope, sqrt( max( 0.05, 1.0 - dot( slope, slope ) ) ) );
  normal = normalize( T * scale * mapN.x * faceDirection + B * scale * mapN.y * faceDirection + normal * mapN.z );
}
`;

const FRAGMENT_ROUGHNESS = /* glsl */ `
float roughnessFactor = mix( surfShape.b, 0.94, surfMoss );
{
  // Rain has just stopped: what faces the sky still shines a little, walls have dried.
  float up = inverseTransformDirection( normalize( vNormal ), viewMatrix ).y;
  float damp = uWet * smoothstep( 0.35, 0.9, up );
  diffuseColor.rgb *= 1.0 - 0.24 * damp;
  roughnessFactor *= 1.0 - 0.42 * damp;
}
`;

const FRAGMENT_AO = /* glsl */ `
{
  float ao = surfAo * mix( 1.0, surfCavity, 0.7 );
  vec3 c = material.diffuseContribution;
  vec3 k = 2.0404 * c - 0.3324;
  vec3 l = - 4.7951 * c + 0.6417;
  vec3 q = 2.7552 * c + 0.6903;
  reflectedLight.indirectDiffuse *= max( vec3( ao ), ( ( ao * k + l ) * ao + q ) * ao );
  reflectedLight.indirectSpecular *= smoothstep( 0.0, 0.85, ao );
  reflectedLight.directSpecular *= mix( 0.35, 1.0, ao );
}
`;

export interface LandmarkMaterialOptions {
  /** For trains and boats: noise sticks to the object instead of the world. */
  moving?: boolean;
  doubleSide?: boolean;
  /** Glow of lit windows by day (train), as it shows in the finished picture. */
  dayGlow?: number;
}

/** The one material of buildings, walls, poles, boats and the train. */
export function createLandmarkMaterial(arrays: SurfaceArrays, shared: LandmarkUniforms, o: LandmarkMaterialOptions = {}): MeshStandardMaterial {
  const table = arrays.layers.map((s) => new Vector4(s.tile, s.metal, s.glow, 0));
  const material = new MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 1, metalness: 0, side: o.doubleSide ? DoubleSide : FrontSide });
  material.name = `landmark${o.moving ? '-moving' : ''}`;
  if (o.moving) material.defines = { ...material.defines, MOVING: '' };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      tSurfaceColor: { value: arrays.color },
      tSurfaceShape: { value: arrays.shape },
      uSurface: { value: table },
      uNoise: { value: getNoiseTexture() },
      uDayGlow: { value: o.dayGlow ?? 0 },
      uNight: shared.uNight,
      uLamp: shared.uLamp,
      uWet: shared.uWet,
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${vertexDeclarations(table.length)}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n${VERTEX_BODY}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAGMENT_DECLARATIONS}`)
      .replace('#include <map_fragment>', FRAGMENT_COLOR)
      .replace('#include <color_fragment>', '')
      .replace('#include <roughnessmap_fragment>', FRAGMENT_ROUGHNESS)
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = surfShape.a * vKind.x * ( 1.0 - surfMoss );')
      .replace('#include <normal_fragment_maps>', FRAGMENT_NORMAL)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += surfColor * surfShape.a * vKind.y * uLamp * ( uDayGlow + uNight * vec3( 2.6, 1.7, 0.85 ) );')
      .replace('#include <aomap_fragment>', FRAGMENT_AO);
  };
  material.customProgramCacheKey = () => `landmark-${o.moving ? 1 : 0}-${table.length}`;
  return material;
}

/**
 * The three tall flags lie side by side in the picture (prints.json: x 1540, 1684, 1828, y 570, 140 x 560 pixels). On
 * their reverse, and on that of the name plate, the lettering is turned over in place, as on cloth that is printed on both sides.
 */
const PRINTED_BOTH_SIDES = /* glsl */ `#ifdef USE_MAP
  vec2 printUv = vMapUv;
  if ( ! gl_FrontFacing ) {
    vec2 q = vMapUv * 2048.0 - vec2( 1540.0, 570.0 );
    float flag = floor( q.x / 144.0 );
    q.x -= flag * 144.0;
    if ( flag >= 0.0 && flag < 3.0 && q.x > 28.0 && q.x < 106.0 && q.y > 84.0 && q.y < 421.0 ) printUv.x += ( 134.0 - 2.0 * q.x ) / 2048.0;
    // The name plate on the arch: 0, 1074, 1024 x 150.
    vec2 plate = vMapUv * 2048.0;
    if ( plate.x < 1024.0 && plate.y > 1074.0 && plate.y < 1224.0 ) printUv.x = 0.5 - vMapUv.x;
  }
  diffuseColor *= textureGrad( map, printUv, dFdx( vMapUv ), dFdy( vMapUv ) );
#endif`;

/** With a second sheet: the pictures of the place lie two units to the right of the common ones. */
const PRINTED_FROM_TWO_SHEETS = PRINTED_BOTH_SIDES.replace(
  '  diffuseColor *= textureGrad( map, printUv, dFdx( vMapUv ), dFdy( vMapUv ) );',
  /* glsl */ `  if ( vMapUv.x > 1.5 ) diffuseColor *= textureGrad( tPlaceSheet, vMapUv - vec2( 2.0, 0.0 ), dFdx( vMapUv ), dFdy( vMapUv ) );
  else diffuseColor *= textureGrad( map, printUv, dFdx( vMapUv ), dFdy( vMapUv ) );`,
);

/**
 * Printed and painted pictures: sign faces, banners, flags, netting, leaves. Same vertex layout as the landmark material,
 * but aSurf.x is how far the wind may move the vertex (metres) and aSurf.y its phase. `place` is the sheet of one place.
 */
export function createPrintMaterial(map: Texture | null, shared: LandmarkUniforms, anisotropy: number, place: Texture | null = null): MeshStandardMaterial {
  for (const sheet of [map, place]) {
    if (!sheet) continue;
    sheet.colorSpace = SRGBColorSpace;
    sheet.anisotropy = anisotropy;
  }
  const material = new MeshStandardMaterial({
    color: map ? new Color(1, 1, 1) : new Color(0.6, 0.55, 0.45),
    map,
    vertexColors: true,
    alphaTest: map ? 0.5 : 0,
    roughness: 0.62,
    metalness: 0,
    side: DoubleSide,
  });
  material.name = 'landmark-print';
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uTime: shared.uTime, uNight: shared.uNight, uLamp: shared.uLamp });
    if (place) shader.uniforms.tPlaceSheet = { value: place };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aSurf;\nuniform float uTime;\nvarying vec2 vCloth;')
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `#include <begin_vertex>
vCloth = aSurf.zw;
if ( aSurf.x > 0.001 ) {
  float w = aSurf.y * 6.2831853;
  float gust = 0.75 + 0.25 * sin( uTime * 0.7 + position.x * 0.05 );
  float swing = sin( uTime * 5.3 - w ) * 0.6 + sin( uTime * 8.9 - w * 1.9 + 1.3 ) * 0.28 + sin( uTime * 2.1 + w * 0.4 ) * 0.4;
  transformed += objectNormal * swing * gust * aSurf.x;
}`,
      )
      .replace('#include <project_vertex>', `#include <project_vertex>\n${PULL_FORWARD}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vCloth;\nuniform float uNight;\nuniform float uLamp;${place ? '\nuniform sampler2D tPlaceSheet;' : ''}`)
      .replace('#include <map_fragment>', place ? PRINTED_FROM_TWO_SHEETS : PRINTED_BOTH_SIDES)
      .replace('#include <color_fragment>', 'diffuseColor.rgb *= vColor.rgb * vColor.rgb;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix( roughness, 0.9, vCloth.x );')
      // Thin cloth and leaves pass some light from behind.
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * uNight * uLamp * vCloth.y * 2.5;')
      .replace(
        '#include <aomap_fragment>',
        /* glsl */ `
reflectedLight.indirectDiffuse *= vColor.a;
reflectedLight.indirectSpecular *= vColor.a;
#if NUM_DIR_LIGHTS > 0
  if ( vCloth.x > 0.0 ) {
    float back = saturate( - dot( normal, directionalLights[ 0 ].direction ) );
    #ifdef FOG_EXP2
      back *= airLandHere;
    #endif
    reflectedLight.directDiffuse += directionalLights[ 0 ].color * diffuseColor.rgb * RECIPROCAL_PI * back * vCloth.x * 0.6;
  }
#endif`,
      );
  };
  material.customProgramCacheKey = () => `landmark-print${place ? '-2' : ''}`;
  return material;
}
