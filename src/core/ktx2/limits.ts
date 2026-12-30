import type { GraphicsPreset } from '../../config/GraphicsConfig';
import type { TextureLimits } from '../AssetManager';
import { blockFamilies } from './formats';

export interface Device {
  /** The main way to point at something is a finger. */
  touch: boolean;
  /** Shorter side of the screen in CSS pixels. */
  side: number;
}

export function thisDevice(): Device {
  return { touch: window.matchMedia('(pointer: coarse)').matches, side: Math.min(screen.width, screen.height) };
}

interface Gl {
  capabilities: { getMaxAnisotropy(): number };
  extensions: { has(name: string): boolean };
}

/**
 * How large textures may be and whether the compressed copies are used: on Low and Medium, and on phones and tablets whatever
 * the preset is, for memory is what they lack. The picture on a phone is some 500 lines high; there a texture of 1024 pixels
 * looks like one of 512, which is a quarter of the download. Only who asks for High or Ultra on a phone gets the 1024.
 */
export function textureLimits(quality: GraphicsPreset, gl: Gl, device: Device = thisDevice()): TextureLimits {
  const phone = device.touch && device.side < 600;
  const most = phone ? (quality.compressedTextures ? 512 : 1024) : Infinity;
  return {
    anisotropy: Math.min(quality.anisotropy, gl.capabilities.getMaxAnisotropy()),
    textureSize: Math.min(quality.textureSize, most),
    blocks: quality.compressedTextures || device.touch ? blockFamilies(gl.extensions) : null,
  };
}
