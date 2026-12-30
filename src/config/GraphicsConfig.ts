import type { QualityLevel } from '../core/types';

export interface GraphicsPreset {
  level: QualityLevel;
  /** Device pixel ratio is adapted between these two. */
  minPixelRatio: number;
  maxPixelRatio: number;
  msaa: 0 | 2 | 4;
  post: boolean;
  bloom: boolean;
  ambientOcclusion: boolean;
  motionBlur: boolean;
  /** Screen-space reflections on wet asphalt. */
  roadReflections: boolean;
  shadowMapSize: number;
  shadowDistance: number;
  anisotropy: number;
  /** Textures finer than this are scaled down when they are loaded. */
  textureSize: number;
  /** Takes the compressed copies of the textures (tools/ktx2.py): a quarter of the memory, a little less exact. */
  compressedTextures: boolean;
  /** Multiplies instance counts of grass, ferns and bushes; trees near the road are never removed. */
  floraDensity: number;
  /** Beyond this many metres trees become impostors. */
  treeMeshDistance: number;
  /** Multiplies mesh LOD switch distances. */
  lodScale: number;
  particles: number;
  /** 0 flat shading with normal maps, 1 waves and shore foam, 2 everything. */
  water: 0 | 1 | 2;
  /** Resolution of the baked sky, longest side. */
  skySize: number;
  envSize: number;
}

export const GRAPHICS: Record<QualityLevel, GraphicsPreset> = {
  low: {
    level: 'low', minPixelRatio: 0.6, maxPixelRatio: 1, msaa: 0, post: false, bloom: false,
    ambientOcclusion: false, motionBlur: false, roadReflections: false, shadowMapSize: 1024, shadowDistance: 45,
    anisotropy: 2, textureSize: 512, compressedTextures: true, floraDensity: 0.3, treeMeshDistance: 45, lodScale: 0.6, particles: 0.4, water: 0, skySize: 1024, envSize: 128,
  },
  medium: {
    level: 'medium', minPixelRatio: 0.75, maxPixelRatio: 1.25, msaa: 2, post: true, bloom: true,
    ambientOcclusion: false, motionBlur: true, roadReflections: false, shadowMapSize: 2048, shadowDistance: 80,
    anisotropy: 4, textureSize: 1024, compressedTextures: true, floraDensity: 0.6, treeMeshDistance: 75, lodScale: 0.8, particles: 0.7, water: 1, skySize: 2048, envSize: 256,
  },
  high: {
    level: 'high', minPixelRatio: 0.85, maxPixelRatio: 1.5, msaa: 4, post: true, bloom: true,
    ambientOcclusion: false, motionBlur: true, roadReflections: true, shadowMapSize: 3072, shadowDistance: 120,
    anisotropy: 8, textureSize: 2048, compressedTextures: false, floraDensity: 1, treeMeshDistance: 120, lodScale: 1, particles: 1, water: 2, skySize: 4096, envSize: 256,
  },
  ultra: {
    level: 'ultra', minPixelRatio: 1, maxPixelRatio: 2, msaa: 4, post: true, bloom: true,
    ambientOcclusion: true, motionBlur: true, roadReflections: true, shadowMapSize: 4096, shadowDistance: 160,
    anisotropy: 16, textureSize: 2048, compressedTextures: false, floraDensity: 1.3, treeMeshDistance: 170, lodScale: 1.3, particles: 1.3, water: 2, skySize: 4096, envSize: 512,
  },
};
