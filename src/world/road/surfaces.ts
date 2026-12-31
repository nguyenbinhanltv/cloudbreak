import { DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RGBAFormat, RepeatWrapping, SRGBColorSpace, UnsignedByteType, type Texture } from 'three';
import type { AssetManager } from '../../core/AssetManager';
import type { TrackWorld } from '../../tracks/world';
import { groundOf } from '../shaders/terrainMaterial';
import type { AsphaltTextures } from './asphaltMaterial';
import { createRandom } from './noise';

export interface SurfaceSpec {
  /** Metres one repeat of the pictures covers. */
  tile: number;
  /** Average colour, sRGB 0..255: for the plain stand-in and for shaders that only want the variation around it. */
  mean: readonly [number, number, number];
}

/** Every tiling surface set in public/textures/surfaces that covers rock, ground or masonry. */
export const SURFACES = {
  asphalt: { tile: 4, mean: [105, 105, 103] },
  concrete: { tile: 3, mean: [125, 122, 114] },
  stonewall: { tile: 4, mean: [104, 102, 96] },
  granite: { tile: 8, mean: [105, 104, 99] },
  forestfloor: { tile: 4, mean: [74, 63, 38] },
  grass: { tile: 6, mean: [88, 94, 49] },
  sand: { tile: 6, mean: [199, 186, 160] },
  soil: { tile: 5, mean: [103, 82, 60] },
  /** Cold blue-grey karst with rain runnels. */
  limestone: { tile: 8, mean: [117, 121, 123] },
  /** Rounded, sun-baked granite, ochre to honey, with dark varnish. */
  honeygranite: { tile: 8, mean: [160, 133, 103] },
  /** Dark layered rock with rust and moss. */
  schist: { tile: 8, mean: [84, 84, 77] },
  redearth: { tile: 5, mean: [128, 86, 66] },
  /** Rust-brown needles, twigs, cones. */
  pinefloor: { tile: 4, mean: [107, 77, 55] },
  /** Wet humus, moss cushions, ferns. */
  cloudfloor: { tile: 4, mean: [63, 69, 36] },
  /** Straw-coloured tufts with sand between them. */
  drygrass: { tile: 6, mean: [161, 136, 88] },
  coralsand: { tile: 6, mean: [210, 199, 182] },
  /** Ripe rice from above; the rows run along u, 25 cm apart. */
  ricefield: { tile: 6, mean: [165, 131, 66] },
  /** The same rows after the harvest: stumps, straw, mud. */
  stubble: { tile: 6, mean: [140, 117, 76] },
  /** Low walls of field stones in light mortar. */
  fieldstone: { tile: 3, mean: [141, 134, 122] },
  /** No ground: strips of split bamboo and round timber, grain along u; see `FENCE` in lowBarriers.ts. */
  fence: { tile: 2, mean: [152, 135, 106] },
} as const satisfies Record<string, SurfaceSpec>;

export type SurfaceName = keyof typeof SURFACES;

/** Average linear colour of a surface set. */
export function surfaceMean(name: SurfaceName): [number, number, number] {
  const linear = (v: number): number => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const [r, g, b] = SURFACES[name].mean;
  return [linear(r / 255), linear(g / 255), linear(b / 255)];
}

/** The two packed pictures of a surface that the land of `world` wears and loads anyway. Null where compressed copies are not in use. */
export async function landPictures(assets: AssetManager, name: string, world: TrackWorld): Promise<{ colour: Texture; relief: Texture } | null> {
  if (!Object.values(groundOf(world.terrain)).some((layer) => layer.surface === name)) return null;
  const [colour, relief] = await Promise.all([
    assets.packed(`textures/surfaces/${name}_ground`, { srgb: true }), assets.packed(`textures/surfaces/${name}_relief`),
  ]);
  return colour && relief && { colour, relief };
}

/**
 * Texture set `textures/surfaces/<name>_{albedo,normal,orm}.webp`, or a plain generated stand-in when it is missing. What the
 * land of a `world` wears comes as its packed pictures if there are any.
 */
export async function loadSurface(assets: AssetManager, name: SurfaceName, world?: TrackWorld): Promise<AsphaltTextures> {
  const land = world ? await landPictures(assets, name, world) : null;
  if (land) return { albedo: land.colour, normal: land.relief, orm: land.relief, packed: true };
  const path = (map: string): string => `textures/surfaces/${name}_${map}.webp`;
  const [albedo, normal, orm] = await Promise.all([
    assets.texture(path('albedo'), { srgb: true }),
    assets.texture(path('normal')),
    assets.texture(path('orm')),
  ]);
  if (albedo && normal && orm) return { albedo, normal, orm };
  const plain = createPlainSurface(name);
  return { albedo: albedo ?? plain.albedo, normal: normal ?? plain.normal, orm: orm ?? plain.orm };
}

/** The three pictures of loadSurface sooner and for a short time, see AssetManager.early. Null when loadSurface is the way to go. */
export async function earlySurface(assets: AssetManager, name: SurfaceName): Promise<AsphaltTextures | null> {
  const maps = ['albedo', 'normal', 'orm'].map((map) => assets.early(`textures/surfaces/${name}_${map}.webp`, { srgb: map === 'albedo' }));
  const [albedo, normal, orm] = await Promise.all(maps);
  if (albedo && normal && orm) return { albedo, normal, orm };
  for (const t of [albedo, normal, orm]) t?.dispose();
  return null;
}

function createPlainSurface(name: SurfaceName): { albedo: DataTexture; normal: DataTexture; orm: DataTexture } {
  const size = 256;
  const random = createRandom(name.length * 977);
  const height = new Float32Array(size * size).map(() => random());
  // One wrap-around blur turns white noise into grains of about two texels.
  const soft = height.map((_, i) => {
    const x = i % size;
    const y = (i / size) | 0;
    let sum = 0;
    for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) sum += height[((y + oy + size) % size) * size + ((x + ox + size) % size)];
    return sum / 9;
  });
  const albedo = new Uint8Array(size * size * 4);
  const normal = new Uint8Array(size * size * 4);
  const orm = new Uint8Array(size * size * 4);
  const tint = SURFACES[name].mean;
  for (let i = 0; i < size * size; i++) {
    const x = i % size;
    const y = (i / size) | 0;
    const h = soft[i];
    const dx = soft[y * size + ((x + 1) % size)] - soft[y * size + ((x - 1 + size) % size)];
    const dy = soft[((y + 1) % size) * size + x] - soft[((y - 1 + size) % size) * size + x];
    const k = 0.72 + h * 0.56;
    albedo.set([tint[0] * k, tint[1] * k, tint[2] * k, 255], i * 4);
    normal.set([128 - dx * 260, 128 - dy * 260, 235, 255], i * 4);
    orm.set([200 + h * 55, 225, h * 255, 255], i * 4);
  }
  const make = (data: Uint8Array, srgb: boolean): DataTexture => {
    const t = new DataTexture(data as Uint8Array<ArrayBuffer>, size, size, RGBAFormat, UnsignedByteType);
    t.wrapS = t.wrapT = RepeatWrapping;
    t.minFilter = LinearMipmapLinearFilter;
    t.magFilter = LinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 8;
    t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
    t.needsUpdate = true;
    return t;
  };
  return { albedo: make(albedo, true), normal: make(normal, false), orm: make(orm, false) };
}
