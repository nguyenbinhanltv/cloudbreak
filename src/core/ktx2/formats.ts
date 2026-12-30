import {
  RGBA_ASTC_4x4_Format, RGBA_BPTC_Format, RGBA_ETC2_EAC_Format, RGBA_S3TC_DXT5_Format, RGB_ETC2_Format, RGB_S3TC_DXT1_Format,
  type CompressedPixelFormat,
} from 'three';

/** Families of compressed textures a graphics card can read. */
export type BlockFamily = 'astc' | 'bptc' | 'etc2' | 's3tc';

/** What the worker is asked for: number of the format in the transcoder, and what three.js calls it. */
export interface BlockFormat {
  code: number;
  format: CompressedPixelFormat;
}

/** Without alpha, with alpha. */
const TARGETS: Record<BlockFamily, readonly [BlockFormat, BlockFormat]> = {
  astc: [{ code: 10, format: RGBA_ASTC_4x4_Format }, { code: 10, format: RGBA_ASTC_4x4_Format }],
  bptc: [{ code: 7, format: RGBA_BPTC_Format }, { code: 7, format: RGBA_BPTC_Format }],
  etc2: [{ code: 0, format: RGB_ETC2_Format }, { code: 1, format: RGBA_ETC2_EAC_Format }],
  s3tc: [{ code: 2, format: RGB_S3TC_DXT1_Format }, { code: 3, format: RGBA_S3TC_DXT5_Format }],
};

/**
 * The best family first, without and with alpha. ETC1S is made of ETC1 blocks, UASTC of ASTC blocks: those lose nothing on the
 * way. With alpha both take one byte per pixel everywhere, and both go the same way, so that the layers of one array texture
 * can come from files of either kind.
 */
const ORDER = {
  etc1s: [['etc2', 'bptc', 's3tc', 'astc'], ['astc', 'bptc', 'etc2', 's3tc']],
  uastc: [['astc', 'bptc', 'etc2', 's3tc'], ['astc', 'bptc', 'etc2', 's3tc']],
} as const satisfies Record<string, readonly [readonly BlockFamily[], readonly BlockFamily[]]>;

export type BlockTable = Record<'etc1s' | 'uastc', readonly [BlockFormat | null, BlockFormat | null]>;

/** For both kinds of file, without and with alpha, the format this graphics card gets. */
export function blockTable(families: ReadonlySet<BlockFamily>): BlockTable {
  const best = (kind: keyof typeof ORDER, alpha: 0 | 1): BlockFormat | null => {
    const family = ORDER[kind][alpha].find((f) => families.has(f));
    return family ? TARGETS[family][alpha] : null;
  };
  return { etc1s: [best('etc1s', 0), best('etc1s', 1)], uastc: [best('uastc', 0), best('uastc', 1)] };
}

interface Extensions {
  has(name: string): boolean;
}

/** Families the graphics card reads by itself. Without one of them WebP stays the better choice. */
export function blockFamilies(extensions: Extensions, agent: { platform: string; userAgent: string } = navigator): Set<BlockFamily> {
  const found = new Set<BlockFamily>();
  if (extensions.has('WEBGL_compressed_texture_astc')) found.add('astc');
  if (extensions.has('EXT_texture_compression_bptc')) found.add('bptc');
  if (extensions.has('WEBGL_compressed_texture_etc')) found.add('etc2');
  // Colours need the sRGB kinds as well.
  if (extensions.has('WEBGL_compressed_texture_s3tc') && extensions.has('WEBGL_compressed_texture_s3tc_srgb')) found.add('s3tc');
  // Linux on a computer reports formats that its driver unpacks again in main memory.
  if (/Linux/.test(agent.platform) && !/Android/.test(agent.userAgent) && found.has('bptc') && found.has('s3tc')) {
    found.delete('astc');
    found.delete('etc2');
  }
  return found;
}
